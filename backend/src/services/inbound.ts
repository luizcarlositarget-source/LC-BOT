import { one, query } from '../lib/db';
import { serial } from '../lib/serial';
import { getSettings } from '../lib/settings';
import { emit, emitTo } from '../lib/socket';
import { audience } from './access';
import { BotQueue, BotTexts, botTurn } from './bot';
import {
  autoAssign, emitTicket, findOrCreateContact, findOrCreateTicket, lastClosedAwaitingRating,
  saveMessage, sendBotMessage,
} from './tickets';

export interface Incoming {
  whatsappId: number | null;
  number: string;
  name: string;
  isGroup?: boolean;
  participantName?: string;
  body: string;
  mediaUrl?: string | null;
  mediaType?: string | null;
  waId?: string | null;
  /** Código que o WhatsApp usa no lugar do telefone em algumas conversas. */
  lid?: string | null;
}

export function isWithinBusinessHours(s: Record<string, string>, now = new Date()) {
  if (s.businessHoursEnabled !== 'true') return true;
  const days = (s.businessDays || '').split(',').map(Number);
  if (!days.includes(now.getDay())) return false;
  const hm = now.getHours() * 60 + now.getMinutes();
  const toMin = (v: string) => { const [h, m] = v.split(':').map(Number); return h * 60 + (m || 0); };
  return hm >= toMin(s.businessHoursStart || '00:00') && hm < toMin(s.businessHoursEnd || '23:59');
}

// Mensagens seguidas do mesmo contato são tratadas uma de cada vez, para o robô não pular nem repetir pergunta
export const handleIncoming = (m: Incoming) => serial(`cliente:${m.number}`, () => processIncoming(m));

/** Processa uma mensagem recebida do cliente (WhatsApp real ou simulador). */
async function processIncoming(m: Incoming) {
  // Depois de uma reconexão o WhatsApp pode entregar de novo o que já foi gravado
  if (m.waId && await one('SELECT 1 FROM messages WHERE wa_id=$1', [m.waId])) return { repeated: true };
  const isGroup = !!m.isGroup;
  const contact = await findOrCreateContact(m.number, m.name, isGroup, m.lid);
  const s = await getSettings();
  const text = (m.body || '').trim();

  // Resposta à pesquisa de satisfação de um atendimento já encerrado
  const rated = await lastClosedAwaitingRating(contact.id);
  if (rated) {
    await query('UPDATE tickets SET awaiting_rating=false WHERE id=$1', [rated.id]);
    if (/^[1-5]$/.test(text)) {
      await query('UPDATE tickets SET rating=$1 WHERE id=$2', [Number(text), rated.id]);
      await saveMessage({ ticketId: rated.id, body: text, sender: 'contact', fromMe: false, waId: m.waId });
      await sendBotMessage(rated.id, s.ratingThanks, 'system');
      await query('UPDATE tickets SET unread_count=0 WHERE id=$1', [rated.id]);
      await emitTicket(rated.id);
      return { ticketId: rated.id, rated: true };
    }
  }

  const { ticket, created } = await findOrCreateTicket(contact.id, m.whatsappId, isGroup);
  const body = isGroup && m.participantName ? `${m.participantName}: ${m.body}` : m.body;
  await saveMessage({ ticketId: ticket.id, body, sender: 'contact', fromMe: false, mediaUrl: m.mediaUrl, mediaType: m.mediaType, waId: m.waId });

  if (ticket.status === 'paused') {
    await query(`UPDATE tickets SET status=CASE WHEN user_id IS NULL THEN 'pending' ELSE 'open' END, snooze_until=NULL WHERE id=$1`, [ticket.id]);
  }

  if (created && !isGroup && !isWithinBusinessHours(s)) {
    await sendBotMessage(ticket.id, s.outOfHoursMessage);
  }

  if (ticket.status === 'bot') {
    const queues = await query<BotQueue>('SELECT id, name, questions FROM queues ORDER BY bot_order ASC, id ASC');
    const turn = queues.length
      ? botTurn({ state: { queueId: ticket.queue_id, collected: ticket.collected }, text, hasMedia: !!m.mediaUrl, first: created }, queues, s as unknown as BotTexts)
      : { messages: [], state: { queueId: null, collected: [] }, done: true };
    // Grava antes de enviar: se o WhatsApp falhar no envio, a resposta do cliente não se perde
    await query(`UPDATE tickets SET queue_id=$2, collected=$3 WHERE id=$1`, [ticket.id, turn.state.queueId, JSON.stringify(turn.state.collected)]);
    if (turn.done) await query(`UPDATE tickets SET status='pending', waiting_since=now(), queued_at=now() WHERE id=$1`, [ticket.id]);
    for (const msg of turn.messages) await sendBotMessage(ticket.id, msg);
    if (turn.done) await autoAssign(ticket.id);
  }

  const fresh = await emitTicket(ticket.id);
  // Som e aviso só para quem precisa agir: o responsável ou, sem responsável, o setor
  if (!isGroup && fresh.waiting_since && fresh.status !== 'bot') {
    emitTo(fresh.user ? [fresh.user.id] : await audience(ticket.id), 'ticket:alert', { id: ticket.id, name: fresh.contact.name, body: body.slice(0, 80) });
  }
  return { ticketId: ticket.id, status: fresh.status };
}

/** Situação segundo o WhatsApp: 0 erro, 1 enviando, 2 enviada, 3 entregue, 4 lida, 5 ouvida. */
export async function updateAck(waId: string, ack: number) {
  const msg = await one('UPDATE messages SET ack=CASE WHEN $1=0 AND ack < 2 THEN -2 ELSE GREATEST(ack, $1) END WHERE wa_id=$2 RETURNING id, ticket_id, ack', [ack, waId]);
  if (msg) {
    emit('message:ack', msg);
  }
}

/** Alguém respondeu direto pelo celular da empresa: registra, e o cliente deixa de esperar. */
export const handleOwnFromPhone = (m: Incoming) => serial(`cliente:${m.number}`, async () => {
  if (m.waId && await one('SELECT 1 FROM messages WHERE wa_id=$1', [m.waId])) return;
  const t = await one(`SELECT t.id, t.status FROM tickets t JOIN contacts c ON c.id=t.contact_id
    WHERE c.channel='whatsapp' AND (c.number=$1 OR c.lid=$2) AND t.status <> 'closed'`, [m.number, m.lid ?? null]);
  if (!t) return;
  await saveMessage({ ticketId: t.id, body: m.body, sender: 'agent', fromMe: true, mediaUrl: m.mediaUrl, mediaType: m.mediaType, waId: m.waId, ack: 2 });
  if (t.status === 'bot') await query(`UPDATE tickets SET status='pending', queued_at=COALESCE(queued_at, now()) WHERE id=$1`, [t.id]); // o robô para de perguntar
  await emitTicket(t.id);
});
