import { one, query } from '../lib/db';
import { getSettings } from '../lib/settings';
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
}

export function isWithinBusinessHours(s: Record<string, string>, now = new Date()) {
  if (s.businessHoursEnabled !== 'true') return true;
  const days = (s.businessDays || '').split(',').map(Number);
  if (!days.includes(now.getDay())) return false;
  const hm = now.getHours() * 60 + now.getMinutes();
  const toMin = (v: string) => { const [h, m] = v.split(':').map(Number); return h * 60 + (m || 0); };
  return hm >= toMin(s.businessHoursStart || '00:00') && hm < toMin(s.businessHoursEnd || '23:59');
}

export function buildMenu(greeting: string, queues: { name: string }[]) {
  return `${greeting}\n\n${queues.map((q, i) => `${i + 1} - ${q.name}`).join('\n')}`;
}

/** Processa uma mensagem recebida do cliente (WhatsApp real ou simulador). */
export async function handleIncoming(m: Incoming) {
  const isGroup = !!m.isGroup;
  const contact = await findOrCreateContact(m.number, m.name, isGroup);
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
    await query(`UPDATE tickets SET status='open' WHERE id=$1`, [ticket.id]);
  }

  if (created && !isGroup && !isWithinBusinessHours(s)) {
    await sendBotMessage(ticket.id, s.outOfHoursMessage);
  }

  if (ticket.status === 'bot') {
    const queues = await query('SELECT id, name FROM queues ORDER BY bot_order ASC, id ASC');
    const choice = Number(text);
    if (!created && Number.isInteger(choice) && choice >= 1 && choice <= queues.length) {
      const q = queues[choice - 1];
      await query(`UPDATE tickets SET queue_id=$1, status='pending' WHERE id=$2`, [q.id, ticket.id]);
      await sendBotMessage(ticket.id, s.transferMessage);
      await autoAssign(ticket.id);
    } else if (queues.length === 1 && created) {
      // Um único setor: não precisa de menu
      await query(`UPDATE tickets SET queue_id=$1, status='pending' WHERE id=$2`, [queues[0].id, ticket.id]);
      await autoAssign(ticket.id);
    } else {
      if (!created) await sendBotMessage(ticket.id, s.invalidOption);
      await sendBotMessage(ticket.id, buildMenu(s.greeting, queues));
    }
  }

  const fresh = await emitTicket(ticket.id);
  return { ticketId: ticket.id, status: fresh.status };
}

export async function updateAck(waId: string, ack: number) {
  const msg = await one('UPDATE messages SET ack=GREATEST(ack, $1) WHERE wa_id=$2 RETURNING id, ticket_id, ack', [ack, waId]);
  if (msg) {
    const { emit } = await import('../lib/socket');
    emit('message:ack', msg);
  }
}
