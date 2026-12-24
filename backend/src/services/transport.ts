import { config } from '../lib/config';
import type { proto } from '@whiskeysockets/baileys';
import { HttpError } from '../lib/http';
import { getSession, rememberSent } from './whatsapp';

const OFFLINE = 'O WhatsApp está desconectado ou reconectando. A mensagem não foi enviada; tente de novo em instantes.';

async function deliver(send: () => Promise<proto.IWebMessageInfo | undefined>) {
  try {
    const m = await send();
    if (m?.key?.id && m.message) rememberSent(m.key.id, m.message);
    return m?.key?.id ?? null;
  } catch (e) {
    console.error('falha ao enviar pelo WhatsApp', e);
    throw new HttpError(502, 'O WhatsApp não aceitou a mensagem. Tente de novo em instantes.');
  }
}

function jidFor(number: string, isGroup: boolean) {
  return number.includes('@') ? number : `${number}@${isGroup ? 'g.us' : 's.whatsapp.net'}`;
}

/** Camada de envio. Usa a sessão do WhatsApp; sem sessão, só funciona no modo simulador. */
export const transport = {
  async sendText(whatsappId: number | null, number: string, isGroup: boolean, text: string): Promise<string | null> {
    const sock = whatsappId ? getSession(whatsappId) : undefined;
    if (!sock) {
      if (config.enableSimulator) return null;
      throw new HttpError(409, OFFLINE);
    }
    return deliver(() => sock.sendMessage(jidFor(number, isGroup), { text }));
  },

  async sendMedia(whatsappId: number | null, number: string, isGroup: boolean, filePath: string, mime: string, fileName: string, caption?: string): Promise<string | null> {
    const sock = whatsappId ? getSession(whatsappId) : undefined;
    if (!sock) {
      if (config.enableSimulator) return null;
      throw new HttpError(409, OFFLINE);
    }
    const jid = jidFor(number, isGroup);
    let content: any;
    if (mime.startsWith('image/')) content = { image: { url: filePath }, caption };
    else if (mime.startsWith('video/')) content = { video: { url: filePath }, caption };
    else if (mime.startsWith('audio/')) content = { audio: { url: filePath }, mimetype: mime, ptt: mime.includes('ogg') };
    else content = { document: { url: filePath }, mimetype: mime, fileName, caption };
    return deliver(() => sock.sendMessage(jid, content));
  },
};
