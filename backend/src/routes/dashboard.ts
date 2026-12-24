import { Router } from 'express';
import { query, one } from '../lib/db';
import { wrap } from '../lib/http';
import { getSettings } from '../lib/settings';

const r = Router();

/** Métricas do período (padrão: últimos 7 dias). */
r.get('/', wrap(async (req, res) => {
  const from = String(req.query.from || new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10));
  const to = String(req.query.to || new Date().toISOString().slice(0, 10));
  const p = [from, to];
  const range = `t.created_at >= $1::date AND t.created_at < $2::date + 1`;
  const sla = Number((await getSettings()).slaMinutes || 15);

  const totals = await one(`SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE status='closed')::int AS closed,
      COUNT(*) FILTER (WHERE status IN ('pending','bot'))::int AS waiting,
      COUNT(*) FILTER (WHERE status='open')::int AS open,
      ROUND(AVG(EXTRACT(EPOCH FROM first_response_at - COALESCE(queued_at, created_at)))/60)::int AS avg_first_response_min,
      ROUND(AVG(EXTRACT(EPOCH FROM closed_at - created_at)) FILTER (WHERE closed_at IS NOT NULL)/60)::int AS avg_duration_min,
      ROUND(AVG(rating)::numeric, 2) AS avg_rating,
      COUNT(rating)::int AS ratings,
      COUNT(*) FILTER (WHERE first_response_at IS NOT NULL AND first_response_at - COALESCE(queued_at, created_at) > ($3 || ' minutes')::interval)::int AS sla_breached
    FROM tickets t WHERE ${range}`, [...p, String(sla)]);

  const byDay = await query(`SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day, COUNT(*)::int AS n
    FROM tickets t WHERE ${range} GROUP BY 1 ORDER BY 1`, p);
  const byQueue = await query(`SELECT COALESCE(q.name, 'Sem setor') AS name, COALESCE(q.color, '#94a3b8') AS color, COUNT(*)::int AS n
    FROM tickets t LEFT JOIN queues q ON q.id=t.queue_id WHERE ${range} GROUP BY 1,2 ORDER BY 3 DESC`, p);
  const byAgent = await query(`SELECT u.name, COUNT(*)::int AS n,
      ROUND(AVG(EXTRACT(EPOCH FROM t.first_response_at - COALESCE(t.queued_at, t.created_at)))/60)::int AS avg_first_response_min,
      ROUND(AVG(t.rating)::numeric, 2) AS avg_rating
    FROM tickets t JOIN users u ON u.id=t.user_id WHERE ${range} GROUP BY u.name ORDER BY 2 DESC`, p);
  const waitingNow = await query(`SELECT t.id, c.name, EXTRACT(EPOCH FROM now() - t.waiting_since)::int / 60 AS minutes
    FROM tickets t JOIN contacts c ON c.id=t.contact_id
    WHERE t.status IN ('pending','open') AND NOT c.is_group AND t.waiting_since < now() - ($1 || ' minutes')::interval
    ORDER BY t.waiting_since ASC LIMIT 10`, [String(sla)]);

  res.json({ from, to, slaMinutes: sla, totals, byDay, byQueue, byAgent, waitingNow });
}));

export default r;
