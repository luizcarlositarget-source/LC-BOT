import { query } from '../lib/db';
import { getSettings } from '../lib/settings';
import { flushPending } from './whatsapp';
import { closeTicket, wakeSnoozed } from './tickets';

/** Encerra quando o cliente parou de responder há mais de N minutos. Quem espera a equipe nunca é encerrado. */
export async function closeInactiveTickets() {
  const s = await getSettings();
  const minutes = Number(s.inactivityMinutes || 0);
  if (!minutes) return 0;
  const rows = await query(`SELECT t.id FROM tickets t JOIN contacts c ON c.id = t.contact_id
    WHERE (t.status = 'bot' OR t.status = 'open' AND t.waiting_since IS NULL) AND c.is_group = false
      AND t.last_message_at < now() - ($1 || ' minutes')::interval`, [String(minutes)]);
  for (const r of rows) await closeTicket(r.id, { reason: s.inactivityMessage }).catch(e => console.error('encerrar', r.id, e));
  return rows.length;
}

export function startJobs() {
  setInterval(() => wakeSnoozed().catch(e => console.error('job lembretes', e)), 30_000);
  setInterval(() => flushPending().catch(e => console.error('job reenvio', e)), 60_000);
  setInterval(() => closeInactiveTickets().catch(e => console.error('job inatividade', e)), 60_000);
}
