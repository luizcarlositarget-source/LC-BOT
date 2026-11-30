import { Router } from 'express';
import { HttpError, wrap } from '../lib/http';
import { handleIncoming } from '../services/inbound';
import { closeInactiveTickets } from '../services/jobs';

/** Simulador: finge que um cliente mandou mensagem no WhatsApp. Só para testes. */
const r = Router();
r.post('/simulate', wrap(async (req, res) => {
  const { number, name, body, isGroup, whatsappId = null } = req.body || {};
  if (!number || !body) throw new HttpError(400, 'Informe number e body');
  res.json(await handleIncoming({ whatsappId, number: String(number).replace(/\D/g, ''), name: name || String(number), body, isGroup: !!isGroup }));
}));
r.post('/run-inactivity', wrap(async (_req, res) => res.json({ closed: await closeInactiveTickets() })));
export default r;
