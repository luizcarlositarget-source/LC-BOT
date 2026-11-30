import fs from 'fs';
import path from 'path';
import pino from 'pino';
import QRCode from 'qrcode';
import makeWASocket, {
  DisconnectReason, WASocket, downloadMediaMessage, fetchLatestBaileysVersion, getContentType,
  jidNormalizedUser, proto, useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import { config } from '../lib/config';
import { one, query } from '../lib/db';
import { emit } from '../lib/socket';

const sessions = new Map<number, WASocket>();
const logger = pino({ level: 'warn' });

export function getSession(id: number) {
  return sessions.get(id);
}

async function setStatus(id: number, status: string, extra: { qrcode?: string | null; number?: string | null } = {}) {
  await query('UPDATE whatsapps SET status=$1, qrcode=$2, number=COALESCE($3, number) WHERE id=$4',
    [status, extra.qrcode ?? null, extra.number ?? null, id]);
  const wa = await one('SELECT * FROM whatsapps WHERE id=$1', [id]);
  emit('whatsapp:update', wa);
}

function textOf(msg: proto.IWebMessageInfo): { body: string; mediaKind?: string } {
  const m = msg.message;
  if (!m) return { body: '' };
  const type = getContentType(m);
  switch (type) {
    case 'conversation': return { body: m.conversation || '' };
    case 'extendedTextMessage': return { body: m.extendedTextMessage?.text || '' };
    case 'imageMessage': return { body: m.imageMessage?.caption || '', mediaKind: 'image' };
    case 'videoMessage': return { body: m.videoMessage?.caption || '', mediaKind: 'video' };
    case 'audioMessage': return { body: '', mediaKind: 'audio' };
    case 'documentMessage': return { body: m.documentMessage?.fileName || '', mediaKind: 'document' };
    case 'stickerMessage': return { body: '', mediaKind: 'sticker' };
    case 'buttonsResponseMessage': return { body: m.buttonsResponseMessage?.selectedDisplayText || '' };
    case 'listResponseMessage': return { body: m.listResponseMessage?.title || '' };
    default: return { body: '' };
  }
}

async function saveMedia(msg: proto.IWebMessageInfo, kind: string) {
  try {
    const buffer = await downloadMediaMessage(msg as any, 'buffer', {});
    const ext = { image: 'jpg', video: 'mp4', audio: 'ogg', sticker: 'webp', document: 'bin' }[kind] || 'bin';
    const docName = msg.message?.documentMessage?.fileName;
    const file = `${Date.now()}-${msg.key.id}${docName ? '-' + docName.replace(/[^\w.-]/g, '_') : '.' + ext}`;
    fs.mkdirSync(config.uploadsDir, { recursive: true });
    fs.writeFileSync(path.join(config.uploadsDir, file), buffer as Buffer);
    return `/uploads/${file}`;
  } catch (e) {
    logger.warn({ e }, 'falha ao baixar mídia');
    return null;
  }
}

export async function startSession(id: number) {
  if (sessions.has(id)) return;
  const dir = path.join(config.sessionsDir, String(id));
  fs.mkdirSync(dir, { recursive: true });
  const { state, saveCreds } = await useMultiFileAuthState(dir);
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined as any }));

  const sock = makeWASocket({ auth: state, logger, version, printQRInTerminal: false, browser: ['LC BOT', 'Chrome', '1.0'] });
  sessions.set(id, sock);
  await setStatus(id, 'connecting');

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async ({ connection, qr, lastDisconnect }) => {
    if (qr) await setStatus(id, 'qrcode', { qrcode: await QRCode.toDataURL(qr) });
    if (connection === 'open') {
      const number = jidNormalizedUser(sock.user?.id || '').split('@')[0];
      await setStatus(id, 'connected', { number });
    }
    if (connection === 'close') {
      sessions.delete(id);
      const code = (lastDisconnect?.error as any)?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        fs.rmSync(dir, { recursive: true, force: true });
        await setStatus(id, 'disconnected');
      } else {
        await setStatus(id, 'connecting');
        setTimeout(() => startSession(id).catch(err => logger.error(err)), 3000);
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    const { handleIncoming } = await import('./inbound');
    for (const msg of messages) {
      try {
        const jid = msg.key.remoteJid || '';
        if (!jid || jid === 'status@broadcast' || msg.key.fromMe) continue;
        const isGroup = jid.endsWith('@g.us');
        const { body, mediaKind } = textOf(msg);
        if (!body && !mediaKind) continue;
        let name = msg.pushName || jid.split('@')[0];
        if (isGroup) {
          const meta = await sock.groupMetadata(jid).catch(() => undefined);
          name = meta?.subject || name;
        }
        const mediaUrl = mediaKind ? await saveMedia(msg, mediaKind) : null;
        await handleIncoming({
          whatsappId: id, number: jid.split('@')[0], name, isGroup,
          participantName: isGroup ? msg.pushName || undefined : undefined,
          body, mediaUrl, mediaType: mediaKind || null, waId: msg.key.id,
        });
      } catch (e) {
        logger.error(e, 'erro ao processar mensagem recebida');
      }
    }
  });

  sock.ev.on('messages.update', async updates => {
    const { updateAck } = await import('./inbound');
    for (const u of updates) {
      const status = u.update?.status;
      if (u.key.fromMe && u.key.id && typeof status === 'number') await updateAck(u.key.id, status);
    }
  });
}

export async function logoutSession(id: number) {
  const sock = sessions.get(id);
  if (sock) {
    await sock.logout().catch(() => undefined);
    sessions.delete(id);
  }
  fs.rmSync(path.join(config.sessionsDir, String(id)), { recursive: true, force: true });
  await setStatus(id, 'disconnected');
}

/** Ao subir o servidor, reconecta as sessões que já tinham login salvo. */
export async function restoreSessions() {
  const rows = await query('SELECT id FROM whatsapps');
  for (const r of rows) {
    if (fs.existsSync(path.join(config.sessionsDir, String(r.id), 'creds.json'))) {
      startSession(r.id).catch(e => logger.error(e));
    } else {
      await setStatus(r.id, 'disconnected');
    }
  }
}
