import { one, query } from '../lib/db';
import { getSettings } from '../lib/settings';

export interface Agent { id: number; name: string; online: boolean; open: number; queue_ids: number[] }
export interface Movable { id: number; user_id: number; queue_id: number | null }
export interface Balance { from: { id: number; name: string }; to: { id: number; name: string }; ticketIds: number[] }

/**
 * Sugere passar conversas de quem está mais cheio para quem está mais livre.
 * Só considera quem está online e conversas que ninguém começou a responder.
 */
export function suggestBalance(agents: Agent[], movable: Movable[]): Balance | null {
  const online = agents.filter(a => a.online).sort((a, b) => b.open - a.open);
  for (const from of online) {
    for (const to of [...online].reverse()) {
      const diff = from.open - to.open;
      if (diff < 3) break;
      const ids = movable
        .filter(t => t.user_id === from.id && (!to.queue_ids.length || t.queue_id === null || to.queue_ids.includes(t.queue_id)))
        .slice(0, Math.floor(diff / 2)).map(t => t.id);
      if (ids.length) return { from: { id: from.id, name: from.name }, to: { id: to.id, name: to.name }, ticketIds: ids };
    }
  }
  return null;
}

export const FIRST_RESPONSE = `EXTRACT(EPOCH FROM t.first_response_at - COALESCE(t.queued_at, t.created_at))`;
const NEED = `t.waiting_since IS NOT NULL AND t.status IN ('pending','open') AND NOT c.is_group`;

export async function movableTickets() {
  return query<Movable>(`SELECT t.id, t.user_id, t.queue_id FROM tickets t JOIN contacts c ON c.id=t.contact_id
    WHERE ${NEED} AND t.status='open' AND t.user_id IS NOT NULL AND t.first_response_at IS NULL ORDER BY t.waiting_since`);
}

export async function liveData() {
  const s = await getSettings();
  const [waiting, today, byQueue, agents, movable] = await Promise.all([
    query(`SELECT t.id, c.name, q.name AS queue_name, FLOOR(EXTRACT(EPOCH FROM now() - t.waiting_since) / 60)::int AS minutes
      FROM tickets t JOIN contacts c ON c.id=t.contact_id LEFT JOIN queues q ON q.id=t.queue_id WHERE ${NEED} ORDER BY t.waiting_since`),
    one(`SELECT COUNT(*) FILTER (WHERE t.closed_at >= date_trunc('day', now()))::int AS resolved,
        ROUND(AVG(${FIRST_RESPONSE}) FILTER (WHERE t.first_response_at >= date_trunc('day', now())) / 60)::int AS first_response_min,
        ROUND(AVG(t.rating) FILTER (WHERE t.closed_at >= date_trunc('day', now()))::numeric, 1)::float AS rating
      FROM tickets t`),
    query(`SELECT q.name, ROUND(AVG(${FIRST_RESPONSE}) / 60)::int AS minutes FROM tickets t JOIN queues q ON q.id=t.queue_id
      WHERE t.first_response_at >= date_trunc('day', now()) GROUP BY q.id, q.name ORDER BY 2 DESC`),
    query<Agent>(`SELECT u.id, u.name, u.online, (SELECT COUNT(*)::int FROM tickets t WHERE t.user_id=u.id AND t.status='open') AS open,
        COALESCE((SELECT json_agg(queue_id) FROM user_queues WHERE user_id=u.id), '[]') AS queue_ids
      FROM users u ORDER BY u.online DESC, 4 DESC, u.name`),
    movableTickets(),
  ]);
  return {
    slaMinutes: Number(s.slaMinutes || 15), capacity: Number(s.agentCapacity || 8),
    waiting, today, byQueue, agents, suggestion: suggestBalance(agents, movable),
  };
}
