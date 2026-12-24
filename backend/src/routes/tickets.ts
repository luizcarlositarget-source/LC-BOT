import { randomUUID } from 'crypto';
import { Router } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { config } from '../lib/config';
import { HttpError, wrap } from '../lib/http';
import { assertAccess } from '../services/access';
import * as T from '../services/tickets';

const r = Router();
fs.mkdirSync(config.uploadsDir, { recursive: true });
const upload = multer({
  storage: multer.diskStorage({
    destination: config.uploadsDir,
    filename: (_req, file, cb) => cb(null, `${Date.now()}-${randomUUID().slice(0, 8)}-${file.originalname.replace(/[^\w.-]/g, '_')}`),
  }),
  limits: { fileSize: 32 * 1024 * 1024 },
});

const ids = (v: unknown) => (v ? String(v).split(',').map(Number).filter(Boolean) : undefined);
const bool = (v: unknown) => v === 'true' || v === '1';

// Toda rota de um atendimento passa por aqui: consultor não abre conversa de outro setor
r.param('id', (req, _res, next, id) => { assertAccess(req.user!, Number(id) || 0).then(() => next(), next); });

r.get('/', wrap(async (req, res) => {
  const q = req.query;
  res.json(await T.listTickets(req.user!, {
    view: q.view as T.View | undefined,
    status: q.status ? (String(q.status).split(',') as T.TicketStatus[]) : undefined,
    queueIds: ids(q.queueIds), userIds: ids(q.userIds), tagIds: ids(q.tagIds), whatsappIds: ids(q.whatsappIds),
    from: q.from as string | undefined, to: q.to as string | undefined, search: q.search as string | undefined,
    unreadOnly: bool(q.unreadOnly), unansweredOnly: bool(q.unansweredOnly),
    isGroup: q.isGroup === undefined ? undefined : bool(q.isGroup),
    showAll: bool(q.showAll), order: q.order === 'asc' ? 'asc' : 'desc',
    limit: Number(q.limit || 50), offset: Number(q.offset || 0),
  }));
}));

r.get('/counts', wrap(async (req, res) => res.json(await T.countByView(req.user!, bool(req.query.showAll)))));

r.post('/next', wrap(async (req, res) => res.json(await T.nextTicket(req.user!, Number(req.body?.exceptId) || null))));

r.get('/:id', wrap(async (req, res) => res.json(await T.getTicket(Number(req.params.id)))));

r.get('/:id/messages', wrap(async (req, res) => res.json(await T.listMessages(Number(req.params.id), bool(req.query.history), req.user!))));

r.get('/:id/suggestions', wrap(async (req, res) => res.json(await T.suggestionsFor(Number(req.params.id)))));

r.post('/:id/messages', upload.single('file'), wrap(async (req, res) => {
  const body = String(req.body?.body || '');
  const f = req.file;
  if (!body && !f) throw new HttpError(400, 'Mensagem vazia');
  const media = f ? { url: `/uploads/${f.filename}`, path: path.join(config.uploadsDir, f.filename), type: f.mimetype, name: Buffer.from(f.originalname, 'latin1').toString('utf8') } : undefined;
  res.status(201).json(await T.sendAgentMessage(Number(req.params.id), req.user!, body, media, req.body?.clientId ? String(req.body.clientId) : undefined));
}));

r.post('/:id/notes', wrap(async (req, res) => {
  if (!req.body?.body) throw new HttpError(400, 'Nota vazia');
  res.status(201).json(await T.addNote(Number(req.params.id), req.user!, req.body.body));
}));

r.post('/:id/accept', wrap(async (req, res) => res.json(await T.acceptTicket(Number(req.params.id), req.user!))));
r.post('/:id/snooze', wrap(async (req, res) => res.json(await T.snoozeTicket(Number(req.params.id), req.body?.until || null))));
r.post('/:id/close', wrap(async (req, res) => res.json(await T.closeTicket(Number(req.params.id), { silent: !!req.body?.silent }))));
r.post('/:id/reopen', wrap(async (req, res) => res.json(await T.reopenTicket(Number(req.params.id), req.user!))));
r.post('/:id/read', wrap(async (req, res) => res.json(await T.markRead(Number(req.params.id)))));
r.post('/:id/transfer', wrap(async (req, res) => {
  const { queueId = null, userId = null } = req.body || {};
  if (!queueId && !userId) throw new HttpError(400, 'Escolha um setor ou atendente');
  res.json(await T.transferTicket(Number(req.params.id), queueId, userId, req.user!));
}));
r.put('/:id/tags', wrap(async (req, res) => res.json(await T.setTicketTags(Number(req.params.id), req.body?.tagIds || []))));

export default r;
