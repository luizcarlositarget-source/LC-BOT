import { Router } from 'express';
import { z } from 'zod';
import { requireRole } from '../lib/auth';
import { wrap } from '../lib/http';
import { parseOrFail } from '../services/company';
import { liveData, movableTickets } from '../services/live';
import { transferTicket } from '../services/tickets';

const r = Router();
r.use(requireRole('admin', 'supervisor'));

r.get('/', wrap(async (_req, res) => res.json(await liveData())));

r.post('/balance', wrap(async (req, res) => {
  const b = parseOrFail(z.object({ fromId: z.number(), toId: z.number(), ticketIds: z.array(z.number()).max(50) }), req.body);
  // Confere de novo: alguém pode ter começado a responder depois da sugestão
  const still = new Set((await movableTickets()).filter(t => t.user_id === b.fromId).map(t => t.id));
  const moved = b.ticketIds.filter(id => still.has(id));
  for (const id of moved) await transferTicket(id, null, b.toId, req.user!);
  res.json({ moved: moved.length });
}));

export default r;
