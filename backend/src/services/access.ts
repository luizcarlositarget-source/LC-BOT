import { AuthUser } from '../lib/auth';
import { one, query } from '../lib/db';
import { HttpError } from '../lib/http';

/**
 * Quem pode abrir um atendimento "t": administrador e supervisor, o responsável, e os consultores do setor.
 * Sem setor definido (no atendimento ou no consultor), vale para todos.
 */
export const canSee = (userId: string, role: string) => `(${role} <> 'agent' OR t.user_id = ${userId} OR t.queue_id IS NULL
  OR EXISTS (SELECT 1 FROM user_queues uq WHERE uq.user_id = ${userId} AND uq.queue_id = t.queue_id)
  OR NOT EXISTS (SELECT 1 FROM user_queues uq WHERE uq.user_id = ${userId}))`;

export async function assertAccess(user: AuthUser, ticketId: number) {
  const t = await one(`SELECT ${canSee('$2::int', '$3::text')} AS ok FROM tickets t WHERE t.id = $1`, [ticketId, user.id, user.role]);
  if (!t) throw new HttpError(404, 'Ticket não encontrado');
  if (!t.ok) throw new HttpError(403, 'Esta conversa é de outro setor');
}

/** Ids de quem deve receber avisos em tempo real deste atendimento. */
export async function audience(ticketId: number): Promise<number[]> {
  const rows = await query(`SELECT u.id FROM users u JOIN tickets t ON t.id = $1 WHERE ${canSee('u.id', 'u.role')}`, [ticketId]);
  return rows.map(r => r.id);
}
