import { Router } from 'express';
import { one, query } from '../lib/db';
import { requireRole } from '../lib/auth';
import { HttpError, wrap } from '../lib/http';
import { logoutSession, startSession } from '../services/whatsapp';

const r = Router();
const manager = requireRole('admin', 'supervisor');

r.get('/', wrap(async (_req, res) => res.json(await query('SELECT * FROM whatsapps ORDER BY id'))));
r.post('/', manager, wrap(async (req, res) => {
  if (!req.body?.name) throw new HttpError(400, 'Dê um nome para a conexão');
  const first = !(await one('SELECT id FROM whatsapps LIMIT 1'));
  res.status(201).json(await one('INSERT INTO whatsapps(name, is_default) VALUES ($1,$2) RETURNING *', [req.body.name, first]));
}));
r.put('/:id', manager, wrap(async (req, res) => {
  if (req.body?.is_default) await query('UPDATE whatsapps SET is_default=false');
  res.json(await one('UPDATE whatsapps SET name=COALESCE($1,name), is_default=COALESCE($2,is_default) WHERE id=$3 RETURNING *', [req.body?.name, req.body?.is_default, req.params.id]));
}));
r.post('/:id/start', manager, wrap(async (req, res) => { await startSession(Number(req.params.id)); res.json({ ok: true }); }));
r.post('/:id/logout', manager, wrap(async (req, res) => { await logoutSession(Number(req.params.id)); res.json({ ok: true }); }));
r.delete('/:id', manager, wrap(async (req, res) => {
  await logoutSession(Number(req.params.id));
  await query('DELETE FROM whatsapps WHERE id=$1', [req.params.id]);
  res.json({ ok: true });
}));

export default r;
