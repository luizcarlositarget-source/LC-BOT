import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { one, query } from '../lib/db';
import { requireRole } from '../lib/auth';
import { HttpError, wrap } from '../lib/http';
import { getSettings, setSettings } from '../lib/settings';
import { emit } from '../lib/socket';
import { startTicketForContact } from '../services/tickets';

const r = Router();
const admin = requireRole('admin');
const manager = requireRole('admin', 'supervisor');

/* ---------- Usuários ---------- */
r.get('/users', wrap(async (_req, res) => {
  res.json(await query(`SELECT u.id, u.name, u.email, u.role, u.online,
    COALESCE((SELECT json_agg(queue_id) FROM user_queues WHERE user_id=u.id), '[]') AS queue_ids
    FROM users u ORDER BY u.name`));
}));
r.post('/users', admin, wrap(async (req, res) => {
  const { name, email, password, role = 'agent', queueIds = [] } = req.body;
  if (!name || !email || !password) throw new HttpError(400, 'Nome, e-mail e senha são obrigatórios');
  const u = await one('INSERT INTO users(name, email, password_hash, role) VALUES ($1,$2,$3,$4) RETURNING id',
    [name, email, await bcrypt.hash(password, 10), role]);
  for (const q of queueIds) await query('INSERT INTO user_queues VALUES ($1,$2)', [u.id, q]);
  res.status(201).json(u);
}));
r.put('/users/:id', admin, wrap(async (req, res) => {
  const id = Number(req.params.id);
  const { name, email, password, role, queueIds } = req.body;
  await query('UPDATE users SET name=COALESCE($1,name), email=COALESCE($2,email), role=COALESCE($3,role) WHERE id=$4', [name, email, role, id]);
  if (password) await query('UPDATE users SET password_hash=$1 WHERE id=$2', [await bcrypt.hash(password, 10), id]);
  if (Array.isArray(queueIds)) {
    await query('DELETE FROM user_queues WHERE user_id=$1', [id]);
    for (const q of queueIds) await query('INSERT INTO user_queues VALUES ($1,$2)', [id, q]);
  }
  res.json({ ok: true });
}));
r.delete('/users/:id', admin, wrap(async (req, res) => {
  if (Number(req.params.id) === req.user!.id) throw new HttpError(400, 'Você não pode excluir a si mesmo');
  await query('DELETE FROM users WHERE id=$1', [req.params.id]);
  res.json({ ok: true });
}));

/* ---------- Setores (filas) ---------- */
r.get('/queues', wrap(async (_req, res) => res.json(await query('SELECT * FROM queues ORDER BY bot_order, id'))));
r.post('/queues', manager, wrap(async (req, res) => {
  const { name, color, bot_order = 0 } = req.body;
  if (!name) throw new HttpError(400, 'Informe o nome do setor');
  res.status(201).json(await one('INSERT INTO queues(name, color, bot_order) VALUES ($1,COALESCE($2,\'#0f766e\'),$3) RETURNING *', [name, color, bot_order]));
}));
r.put('/queues/:id', manager, wrap(async (req, res) => {
  const { name, color, bot_order } = req.body;
  res.json(await one('UPDATE queues SET name=COALESCE($1,name), color=COALESCE($2,color), bot_order=COALESCE($3,bot_order) WHERE id=$4 RETURNING *', [name, color, bot_order, req.params.id]));
}));
r.delete('/queues/:id', manager, wrap(async (req, res) => { await query('DELETE FROM queues WHERE id=$1', [req.params.id]); res.json({ ok: true }); }));

/* ---------- Contatos ---------- */
r.get('/contacts', wrap(async (req, res) => {
  const search = String(req.query.search || '');
  const tagId = req.query.tagId ? Number(req.query.tagId) : null;
  const page = Math.max(1, Number(req.query.page || 1));
  const params: unknown[] = [`%${search}%`];
  let where = '(c.name ILIKE $1 OR c.number ILIKE $1 OR c.email ILIKE $1)';
  if (tagId) { params.push(tagId); where += ` AND EXISTS (SELECT 1 FROM contact_tags ct WHERE ct.contact_id=c.id AND ct.tag_id=$${params.length})`; }
  const total = await one(`SELECT COUNT(*)::int AS n FROM contacts c WHERE ${where}`, params);
  params.push((page - 1) * 50);
  const rows = await query(`SELECT c.*,
    COALESCE((SELECT json_agg(json_build_object('id',t.id,'name',t.name,'color',t.color)) FROM contact_tags ct JOIN tags t ON t.id=ct.tag_id WHERE ct.contact_id=c.id), '[]') AS tags,
    (SELECT u.name FROM tickets tk JOIN users u ON u.id=tk.user_id WHERE tk.contact_id=c.id ORDER BY tk.id DESC LIMIT 1) AS last_agent
    FROM contacts c WHERE ${where} ORDER BY c.name LIMIT 50 OFFSET $${params.length}`, params);
  res.json({ total: total!.n, rows });
}));
r.post('/contacts', wrap(async (req, res) => {
  const { name, number, email, tagIds = [] } = req.body;
  const digits = String(number || '').replace(/\D/g, '');
  if (!name || digits.length < 10) throw new HttpError(400, 'Informe nome e número com DDD');
  const c = await one('INSERT INTO contacts(name, number, email) VALUES ($1,$2,$3) RETURNING *', [name, digits, email || null])
    .catch(() => { throw new HttpError(409, 'Já existe um contato com esse número'); });
  for (const t of tagIds) await query('INSERT INTO contact_tags VALUES ($1,$2) ON CONFLICT DO NOTHING', [c.id, t]);
  res.status(201).json(c);
}));
r.put('/contacts/:id', wrap(async (req, res) => {
  const { name, email, notes, tagIds } = req.body;
  const c = await one('UPDATE contacts SET name=COALESCE($1,name), email=COALESCE($2,email), notes=COALESCE($3,notes) WHERE id=$4 RETURNING *', [name, email, notes, req.params.id]);
  if (Array.isArray(tagIds)) {
    await query('DELETE FROM contact_tags WHERE contact_id=$1', [req.params.id]);
    for (const t of tagIds) await query('INSERT INTO contact_tags VALUES ($1,$2)', [req.params.id, t]);
  }
  res.json(c);
}));
r.delete('/contacts/:id', manager, wrap(async (req, res) => { await query('DELETE FROM contacts WHERE id=$1', [req.params.id]); res.json({ ok: true }); }));
r.post('/contacts/:id/ticket', wrap(async (req, res) => {
  res.json(await startTicketForContact(Number(req.params.id), req.user!, req.body?.whatsappId));
}));
r.get('/contacts/:id/tickets', wrap(async (req, res) => {
  res.json(await query(`SELECT t.id, t.status, t.created_at, t.closed_at, t.rating, u.name AS user_name, q.name AS queue_name
    FROM tickets t LEFT JOIN users u ON u.id=t.user_id LEFT JOIN queues q ON q.id=t.queue_id WHERE t.contact_id=$1 ORDER BY t.id DESC`, [req.params.id]));
}));

/* ---------- Tags ---------- */
r.get('/tags', wrap(async (_req, res) => {
  res.json(await query(`SELECT t.*, (SELECT COUNT(*)::int FROM contact_tags ct WHERE ct.tag_id=t.id) AS contacts FROM tags t ORDER BY t.name`));
}));
r.post('/tags', wrap(async (req, res) => {
  if (!req.body.name) throw new HttpError(400, 'Informe o nome da tag');
  res.status(201).json(await one('INSERT INTO tags(name, color) VALUES ($1, COALESCE($2,\'#6366f1\')) RETURNING *', [req.body.name, req.body.color])
    .catch(() => { throw new HttpError(409, 'Já existe uma tag com esse nome'); }));
}));
r.put('/tags/:id', wrap(async (req, res) => {
  res.json(await one('UPDATE tags SET name=COALESCE($1,name), color=COALESCE($2,color) WHERE id=$3 RETURNING *', [req.body.name, req.body.color, req.params.id]));
}));
r.delete('/tags/:id', wrap(async (req, res) => { await query('DELETE FROM tags WHERE id=$1', [req.params.id]); res.json({ ok: true }); }));

/* ---------- Respostas rápidas ---------- */
r.get('/quick-replies', wrap(async (_req, res) => {
  res.json(await query('SELECT qr.*, q.name AS queue_name FROM quick_replies qr LEFT JOIN queues q ON q.id=qr.queue_id ORDER BY qr.shortcut'));
}));
r.post('/quick-replies', wrap(async (req, res) => {
  const { shortcut, content, queue_id } = req.body;
  if (!shortcut || !content) throw new HttpError(400, 'Informe atalho e conteúdo');
  res.status(201).json(await one('INSERT INTO quick_replies(shortcut, content, queue_id) VALUES ($1,$2,$3) RETURNING *', [shortcut, content, queue_id || null]));
}));
r.post('/quick-replies/import', wrap(async (req, res) => {
  const items = Array.isArray(req.body) ? req.body : [];
  for (const i of items) if (i.shortcut && i.content) await query('INSERT INTO quick_replies(shortcut, content) VALUES ($1,$2)', [i.shortcut, i.content]);
  res.json({ imported: items.length });
}));
r.put('/quick-replies/:id', wrap(async (req, res) => {
  const { shortcut, content, queue_id } = req.body;
  res.json(await one('UPDATE quick_replies SET shortcut=COALESCE($1,shortcut), content=COALESCE($2,content), queue_id=$3 WHERE id=$4 RETURNING *', [shortcut, content, queue_id || null, req.params.id]));
}));
r.delete('/quick-replies/:id', wrap(async (req, res) => { await query('DELETE FROM quick_replies WHERE id=$1', [req.params.id]); res.json({ ok: true }); }));

/* ---------- Configurações ---------- */
r.get('/settings', wrap(async (_req, res) => res.json(await getSettings())));
r.put('/settings', admin, wrap(async (req, res) => { await setSettings(req.body || {}); res.json(await getSettings()); }));

/* ---------- Chat interno ---------- */
r.get('/internal-chat', wrap(async (req, res) => {
  res.json(await query(`SELECT m.*, u.name AS from_name FROM internal_messages m JOIN users u ON u.id=m.from_user_id
    WHERE m.to_user_id IS NULL OR m.to_user_id=$1 OR m.from_user_id=$1 ORDER BY m.id DESC LIMIT 100`, [req.user!.id]));
}));
r.post('/internal-chat', wrap(async (req, res) => {
  if (!req.body.body) throw new HttpError(400, 'Mensagem vazia');
  const m = await one('INSERT INTO internal_messages(from_user_id, to_user_id, body) VALUES ($1,$2,$3) RETURNING *', [req.user!.id, req.body.toUserId || null, req.body.body]);
  const full = { ...m, from_name: req.user!.name };
  if (m.to_user_id) { emit('internal:new', full, `user:${m.to_user_id}`); emit('internal:new', full, `user:${req.user!.id}`); }
  else emit('internal:new', full);
  res.status(201).json(full);
}));

export default r;
