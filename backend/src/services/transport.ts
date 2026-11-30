import { config } from '../lib/config';
import { HttpError } from '../lib/http';
import { getSession } from './whatsapp';

function jidFor(number: string, isGroup: boolean) {
  return number.includes('@') ? number : `${number}@${isGroup ? 'g.us' : 's.whatsapp.net'}`;
}

/** Camada de envio. Usa a sessão do WhatsApp; sem sessão, só funciona no modo simulador. */
export const transport = {
  async sendText(whatsappId: number | null, number: string, isGroup: boolean, text: string): Promise<string | null> {
    const sock = whatsappId ? getSession(whatsappId) : undefined;
    if (!sock) {
      if (config.enableSimulator) return null;
      throw new HttpError(409, 'A conexão do WhatsApp deste atendimento está desconectada');
    }
    const sent = await sock.sendMessage(jidFor(number, isGroup), { text });
    return sent?.key?.id ?? null;
  },

  async sendMedia(whatsappId: number | null, number: string, isGroup: boolean, filePath: string, mime: string, fileName: string, caption?: string): Promise<string | null> {
    const sock = whatsappId ? getSession(whatsappId) : undefined;
    if (!sock) {
      if (config.enableSimulator) return null;
      throw new HttpError(409, 'A conexão do WhatsApp deste atendimento está desconectada');
    }
    const jid = jidFor(number, isGroup);
    let content: any;
    if (mime.startsWith('image/')) content = { image: { url: filePath }, caption };
    else if (mime.startsWith('video/')) content = { video: { url: filePath }, caption };
    else if (mime.startsWith('audio/')) content = { audio: { url: filePath }, mimetype: mime, ptt: mime.includes('ogg') };
    else content = { document: { url: filePath }, mimetype: mime, fileName, caption };
    const sent = await sock.sendMessage(jid, content);
    return sent?.key?.id ?? null;
  },
};
