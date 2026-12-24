import fs from 'fs';
import path from 'path';
import pino from 'pino';
import QRCode from 'qrcode';
import makeWASocket, {
  DisconnectReason, WASocket, downloadMediaMessage, fetchLatestBaileysVersion, getContentType,
  jidNormalizedUser, normalizeMessageContent, proto, useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import { config } from '../lib/config';
import { one, query } from '../lib/db';
import { serial } from '../lib/serial';
import { emit } from '../lib/socket';
import { transport } from './transport';
import { handleIncoming, handleOwnFromPhone, updateAck } from './inbound';

const sessions = new Map<number, WASocket>();
const starting = new Set<number>();
const online = new Set<number>();
const failures = new Map<number, number>();
let stopping = false;
const logger = pino({ level: 'warn' });

/** Sessão pronta para enviar. Enquanto reconecta, não devolve nada. */
export function getSession(id: number) {
  return online.has(id) ? sessions.get(id) : undefined;
}

// Quando o celular do cliente não consegue abrir uma mensagem, o WhatsApp pede para reenviar.
// Sem isto o cliente fica vendo "Aguardando mensagem".
const sent = new Map<string, proto.IMessage>();
export function rememberSent(id: string, message: proto.IMessage) {
  sent.set(id, message);
  if (sent.size > 2000) sent.delete(sent.keys().next().value!);
}
async function findSent(id: string | null | undefined): Promise<proto.IMessage | undefined> {
  if (!id) return undefined;
  if (sent.has(id)) return sent.get(id);
  const m = await one('SELECT body FROM messages WHERE wa_id=$1 AND from_me AND media_url IS NULL', [id]);
  return m ? { conversation: m.body } : undefined;
}

async function setStatus(id: number, status: string, extra: { qrcode?: string | null; number?: string | null } = {}) {
  await query('UPDATE whatsapps SET status=$1, qrcode=$2, number=COALESCE($3, number) WHERE id=$4',
    [status, extra.qrcode ?? null, extra.number ?? null, id]);
  const wa = await one('SELECT * FROM whatsapps WHERE id=$1', [id]);
  emit('whatsapp:update', wa, 'managers'); // o QR code dá acesso ao número: nunca vai para consultores
}

// Não são mensagens de conversa: reações, edições, votos e avisos internos do protocolo
const SILENT = new Set(['protocolMessage', 'reactionMessage', 'encReactionMessage', 'pollUpdateMessage', 'keepInChatMessage', 'pinInChatMessage', 'messageContextInfo', 'albumMessage']);

export function textOf(msg: proto.IWebMessageInfo): { body: string; mediaKind?: string } {
  const m = normalizeMessageContent(msg.message);
  const type = m && getContentType(m);
  if (!m || !type || SILENT.has(type)) return { body: '' };
  switch (type) {
    case 'conversation': return { body: m.conversation || '' };
    case 'extendedTextMessage': return { body: m.extendedTextMessage?.text || '' };
    case 'imageMessage': return { body: m.imageMessage?.caption || '', mediaKind: 'image' };
    case 'videoMessage': return { body: m.videoMessage?.caption || '', mediaKind: 'video' };
    case 'audioMessage': return { body: '', mediaKind: 'audio' };
    case 'documentMessage': return { body: m.documentMessage?.caption || m.documentMessage?.fileName || '', mediaKind: 'document' };
    case 'stickerMessage': return { body: '', mediaKind: 'sticker' };
    case 'buttonsResponseMessage': return { body: m.buttonsResponseMessage?.selectedDisplayText || '' };
    case 'listResponseMessage': return { body: m.listResponseMessage?.title || '' };
    case 'locationMessage': return { body: `Localização: https://maps.google.com/?q=${m.locationMessage?.degreesLatitude},${m.locationMessage?.degreesLongitude}` };
    case 'contactMessage': {
      const phone = m.contactMessage?.vcard?.match(/TEL[^:]*:([^\r\n]+)/)?.[1];
      return { body: `Contato: ${[m.contactMessage?.displayName, phone].filter(Boolean).join(', ')}` };
    }
    // Melhor avisar do que o cliente escrever e ninguém saber
    default: return { body: '[Mensagem de um tipo que não aparece aqui. Veja no celular da empresa.]' };
  }
}

/** Telefone e código (lid) de quem está na conversa. */
export function whoIs(key: proto.IMessageKey & { senderPn?: string | null }) {
  const jid = key.remoteJid || '';
  const user = (j: string) => jidNormalizedUser(j).split('@')[0];
  if (jid.endsWith('@g.us')) return { number: jid.split('@')[0], lid: null, isGroup: true };
  if (!jid.endsWith('@lid')) return { number: user(jid), lid: null, isGroup: false };
  const lid = `${user(jid)}@lid`;
  return { number: !key.fromMe && key.senderPn ? user(key.senderPn) : lid, lid, isGroup: false };
}

async function saveMedia(sock: WASocket, msg: proto.IWebMessageInfo, kind: string) {
  try {
    const buffer = await downloadMediaMessage(msg as any, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage });
    const ext = { image: 'jpg', video: 'mp4', audio: 'ogg', sticker: 'webp', document: 'bin' }[kind] || 'bin';
    const docName = normalizeMessageContent(msg.message)?.documentMessage?.fileName;
    const file = `${Date.now()}-${msg.key.id}${docName ? '-' + docName.replace(/[^\w.-]/g, '_') : '.' + ext}`;
    fs.mkdirSync(config.uploadsDir, { recursive: true });
    fs.writeFileSync(path.join(config.uploadsDir, file), buffer as Buffer);
    return `/uploads/${file}`;
  } catch (e) {
    logger.warn({ e }, 'falha ao baixar mídia');
    return null;
  }
}

const DAYS_BACK = 3;

/** Mensagens que chegaram. "append" traz também o que foi recebido enquanto o sistema estava desligado. */
export function receive(id: number, sock: WASocket, messages: proto.IWebMessageInfo[], type: string) {
  const oldest = Date.now() / 1000 - DAYS_BACK * 86400;
  return Promise.all(messages.map(msg => {
    const jid = msg.key?.remoteJid || '';
    if (!jid || jid === 'status@broadcast' || jid.endsWith('@broadcast') || jid.endsWith('@newsletter')) return;
    if (type !== 'notify' && (msg.key.fromMe || Number(msg.messageTimestamp || 0) < oldest)) return;
    // Uma por vez em cada conversa, contando o download de arquivos; conversas diferentes não se esperam
    return serial(`wa:${jid}`, () => receiveOne(id, sock, msg)).catch(e => logger.error(e, 'mensagem recebida não foi gravada'));
  }));
}

async function receiveOne(id: number, sock: WASocket, msg: proto.IWebMessageInfo) {
  const { body, mediaKind } = textOf(msg);
  if (!body && !mediaKind) return;
  const who = whoIs(msg.key);
  let name = msg.key.fromMe ? '' : msg.pushName || who.number;
  if (who.isGroup) name = (await sock.groupMetadata(msg.key.remoteJid!).catch(() => undefined))?.subject || name;
  const mediaUrl = mediaKind ? await saveMedia(sock, msg, mediaKind) : null;
  const m = {
    ...who, whatsappId: id, name, waId: msg.key.id,
    participantName: who.isGroup ? msg.pushName || undefined : undefined,
    body: mediaKind && !mediaUrl ? [body, '[O arquivo não pôde ser baixado. Veja no celular da empresa.]'].filter(Boolean).join('\n') : body,
    mediaUrl, mediaType: mediaKind || null,
  };
  // Se o banco estiver reiniciando, insiste em vez de perder a mensagem
  for (let i = 0; ; i++) {
    try {
      return await (msg.key.fromMe ? handleOwnFromPhone(m) : handleIncoming(m));
    } catch (e) {
      if (i === 5) throw e;
      await new Promise(r => setTimeout(r, 1000 * 2 ** i));
    }
  }
}

const flushing = new Set<number>();
/** Envia as mensagens automáticas que esperavam a conexão voltar. As de mais de 2 horas já perderam o sentido. */
export async function flushPending() {
  for (const id of online) {
    if (flushing.has(id)) continue;
    flushing.add(id);
    try {
      const rows = await query(`SELECT m.id, m.body, c.number, c.is_group FROM messages m JOIN tickets t ON t.id=m.ticket_id JOIN contacts c ON c.id=t.contact_id
        WHERE m.ack=-1 AND t.whatsapp_id=$1 AND m.created_at > now() - interval '2 hours' ORDER BY m.id`, [id]);
      for (const r of rows) {
        const waId = await transport.sendText(id, r.number, r.is_group, r.body);
        const msg = await one('UPDATE messages SET ack=0, wa_id=$2 WHERE id=$1 RETURNING id, ticket_id, ack', [r.id, waId]);
        emit('message:ack', msg);
      }
    } catch (e) {
      logger.warn({ e }, 'reenvio interrompido; tenta de novo em um minuto');
    } finally {
      flushing.delete(id);
    }
  }
}

export async function startSession(id: number) {
  if (stopping || sessions.has(id) || starting.has(id)) return;
  starting.add(id);
  try {
    await connect(id);
  } finally {
    starting.delete(id);
  }
}

async function connect(id: number) {
  const dir = path.join(config.sessionsDir, String(id));
  fs.mkdirSync(dir, { recursive: true });
  const { state, saveCreds } = await useMultiFileAuthState(dir);
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined as any }));

  const sock = makeWASocket({
    auth: state, logger, version, printQRInTerminal: false, browser: ['LC BOT', 'Chrome', '1.0'],
    markOnlineOnConnect: false, // o celular da empresa continua recebendo notificações
    getMessage: key => findSent(key.id),
  });
  sessions.set(id, sock);
  await setStatus(id, 'connecting');

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async ({ connection, qr, lastDisconnect }) => {
    if (qr) await setStatus(id, 'qrcode', { qrcode: await QRCode.toDataURL(qr) });
    if (connection === 'open') {
      online.add(id);
      failures.delete(id);
      const number = jidNormalizedUser(sock.user?.id || '').split('@')[0];
      await setStatus(id, 'connected', { number });
      await flushPending();
    }
    if (connection === 'close') {
      online.delete(id);
      if (sessions.get(id) === sock) sessions.delete(id);
      if (stopping) return;
      const code = (lastDisconnect?.error as any)?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        fs.rmSync(dir, { recursive: true, force: true });
        await setStatus(id, 'disconnected');
      } else {
        // Espera um pouco mais a cada falha seguida, até 1 minuto
        const n = failures.get(id) ?? 0;
        failures.set(id, n + 1);
        const retry = (ms: number) => setTimeout(() => startSession(id).catch(err => { logger.error(err); retry(30_000); }), ms);
        retry(Math.min(2000 * 2 ** n, 60_000));
        await setStatus(id, 'connecting');
      }
    }
  });

  sock.ev.on('messages.upsert', ({ messages, type }) => { receive(id, sock, messages, type); });

  sock.ev.on('messages.update', async updates => {
    for (const u of updates) {
      const status = u.update?.status;
      if (u.key.fromMe && u.key.id && typeof status === 'number') await updateAck(u.key.id, status);
    }
  });
}

/** Desliga sem desconectar o aparelho: ao voltar, não precisa ler o QR code de novo. */
export function stopSessions() {
  stopping = true;
  online.clear();
  for (const s of sessions.values()) s.end(undefined);
}

export async function logoutSession(id: number) {
  const sock = sessions.get(id);
  if (sock) {
    online.delete(id);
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
