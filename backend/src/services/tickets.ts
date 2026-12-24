import { one, query } from '../lib/db';
import { emit } from '../lib/socket';
import { getSettings } from '../lib/settings';
import { HttpError } from '../lib/http';
import { AuthUser } from '../lib/auth';
import { Reply, suggestReplies } from './suggest';
import { transport } from './transport';

export type TicketStatus = 'bot' | 'pending' | 'open' | 'paused' | 'closed';

const TICKET_SELECT = `
  SELECT t.*,
    json_build_object('id', c.id, 'name', c.name, 'number', c.number, 'avatar_url', c.avatar_url, 'is_group', c.is_group, 'email', c.email, 'notes', c.notes) AS contact,
    CASE WHEN u.id IS NULL THEN NULL ELSE json_build_object('id', u.id, 'name', u.name) END AS user,
    CASE WHEN q.id IS NULL THEN NULL ELSE json_build_object('id', q.id, 'name', q.name, 'color', q.color) END AS queue,
    CASE WHEN w.id IS NULL THEN NULL ELSE json_build_object('id', w.id, 'name', w.name) END AS whatsapp,
    COALESCE((SELECT json_agg(json_build_object('id', tg.id, 'name', tg.name, 'color', tg.color) ORDER BY tg.name)
              FROM ticket_tags tt JOIN tags tg ON tg.id = tt.tag_id WHERE tt.ticket_id = t.id), '[]') AS tags
  FROM tickets t
  JOIN contacts c ON c.id = t.contact_id
  LEFT JOIN users u ON u.id = t.user_id
  LEFT JOIN queues q ON q.id = t.queue_id
  LEFT JOIN whatsapps w ON w.id = t.whatsapp_id`;

export async function getTicket(id: number) {
  const t = await one(`${TICKET_SELECT} WHERE t.id = $1`, [id]);
  if (!t) throw new HttpError(404, 'Ticket não encontrado');
  return t;
}

/** Divisões da fila. "need" é quem espera a equipe; as outras não pedem ação agora. */
export type View = 'need' | 'bot' | 'waiting' | 'snoozed' | 'group' | 'all';
const VIEWS: Record<View, string> = {
  need: `t.waiting_since IS NOT NULL AND t.status IN ('pending','open') AND NOT c.is_group`,
  bot: `t.status = 'bot' AND NOT c.is_group`,
  waiting: `t.waiting_since IS NULL AND t.status IN ('pending','open') AND NOT c.is_group`,
  snoozed: `t.status = 'paused' AND NOT c.is_group`,
  group: `t.status <> 'closed' AND c.is_group`,
  all: 'true',
};

export interface TicketFilters {
  view?: View;
  status?: TicketStatus[];
  queueIds?: number[];
  userIds?: number[];
  tagIds?: number[];
  whatsappIds?: number[];
  from?: string;
  to?: string;
  search?: string;
  unreadOnly?: boolean;
  unansweredOnly?: boolean;
  isGroup?: boolean;
  showAll?: boolean;
  order?: 'asc' | 'desc';
  limit?: number;
  offset?: number;
}

export async function listTickets(user: AuthUser, f: TicketFilters) {
  const where: string[] = [];
  const params: unknown[] = [];
  const p = (v: unknown) => { params.push(v); return `$${params.length}`; };

  if (f.view) where.push(`(${VIEWS[f.view] ?? VIEWS.all})`);
  if (f.status?.length) where.push(`t.status = ANY(${p(f.status)})`);
  if (f.queueIds?.length) where.push(`t.queue_id = ANY(${p(f.queueIds)})`);
  if (f.userIds?.length) where.push(`t.user_id = ANY(${p(f.userIds)})`);
  if (f.whatsappIds?.length) where.push(`t.whatsapp_id = ANY(${p(f.whatsappIds)})`);
  if (f.tagIds?.length) where.push(`EXISTS (SELECT 1 FROM ticket_tags tt WHERE tt.ticket_id = t.id AND tt.tag_id = ANY(${p(f.tagIds)}))`);
  if (f.from) where.push(`t.last_message_at >= ${p(f.from)}`);
  if (f.to) where.push(`t.last_message_at < (${p(f.to)}::date + 1)`);
  if (f.unreadOnly) where.push('t.unread_count > 0');
  if (f.unansweredOnly) where.push('t.last_from_me = false');
  if (f.isGroup !== undefined) where.push(`c.is_group = ${p(f.isGroup)}`);
  if (f.search) {
    const s = p(`%${f.search}%`);
    where.push(`(c.name ILIKE ${s} OR c.number ILIKE ${s} OR CAST(t.id AS TEXT) = ${p(f.search)}
      OR EXISTS (SELECT 1 FROM messages m WHERE m.ticket_id = t.id AND m.body ILIKE ${s}))`);
  }
  // Atendente vê os próprios tickets, os sem dono das suas filas, e todos se pedir showAll (supervisor/admin)
  if (user.role === 'agent' || !f.showAll) {
    where.push(`(t.user_id = ${p(user.id)} OR t.user_id IS NULL AND (t.queue_id IS NULL OR t.queue_id IN (SELECT queue_id FROM user_queues WHERE user_id = ${p(user.id)})
      OR NOT EXISTS (SELECT 1 FROM user_queues WHERE user_id = ${p(user.id)})))`);
  }
  const order = f.view === 'need' ? 't.waiting_since ASC' : `t.last_message_at ${f.order === 'asc' ? 'ASC' : 'DESC'}`;
  const sql = `${TICKET_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY ${order}, t.id LIMIT ${p(Math.min(f.limit || 50, 200))} OFFSET ${p(f.offset || 0)}`;
  return query(sql, params);
}

export async function countByView(user: AuthUser, showAll: boolean) {
  const params: unknown[] = [];
  let scope = 'true';
  if (user.role === 'agent' || !showAll) {
    params.push(user.id);
    scope = `(t.user_id = $1 OR t.user_id IS NULL AND (t.queue_id IS NULL OR t.queue_id IN (SELECT queue_id FROM user_queues WHERE user_id = $1)
      OR NOT EXISTS (SELECT 1 FROM user_queues WHERE user_id = $1)))`;
  }
  const cols = (Object.keys(VIEWS) as View[]).filter(v => v !== 'all').map(v => `COUNT(*) FILTER (WHERE ${VIEWS[v]})::int AS "${v}"`);
  return one(`SELECT ${cols.join(', ')} FROM tickets t JOIN contacts c ON c.id = t.contact_id WHERE t.status <> 'closed' AND ${scope}`, params);
}

/** Próxima conversa por ordem de espera; se não tiver dono, passa a ser de quem pediu. */
export async function nextTicket(user: AuthUser, exceptId: number | null) {
  const list = await listTickets(user, { view: 'need', limit: 200 });
  for (const t of list) {
    if (t.id === exceptId) continue;
    if (t.user_id === user.id) return t;
    // Condição no UPDATE: se outra pessoa pegou primeiro, segue para a próxima
    const got = t.user_id ? null : await one(`UPDATE tickets SET status='open', user_id=$1 WHERE id=$2 AND user_id IS NULL AND status='pending' RETURNING id`, [user.id, t.id]);
    if (got) return emitTicket(got.id);
  }
  return null;
}

export async function suggestionsFor(ticketId: number) {
  const t = await getTicket(ticketId);
  const last = await query(`SELECT body FROM messages WHERE ticket_id=$1 AND sender='contact' ORDER BY id DESC LIMIT 3`, [ticketId]);
  const text = [...last.map(m => m.body), ...t.collected.map((c: { value: string }) => c.value)].join(' ');
  return suggestReplies(text, await query<Reply>('SELECT id, shortcut, content, queue_id FROM quick_replies'), t.queue_id);
}

export async function findOrCreateContact(number: string, name: string, isGroup = false) {
  const existing = await one("SELECT * FROM contacts WHERE channel = 'whatsapp' AND number = $1", [number]);
  if (existing) {
    if (name && existing.name === existing.number && name !== number) {
      await query('UPDATE contacts SET name=$1 WHERE id=$2', [name, existing.id]);
      existing.name = name;
    }
    return existing;
  }
  return one('INSERT INTO contacts(name, number, is_group) VALUES ($1,$2,$3) RETURNING *', [name || number, number, isGroup]);
}

/** Ticket ativo do contato; senão cria um novo. */
export async function findOrCreateTicket(contactId: number, whatsappId: number | null, isGroup: boolean) {
  const active = await one(`SELECT * FROM tickets WHERE contact_id=$1 AND status <> 'closed' ORDER BY id DESC LIMIT 1`, [contactId]);
  if (active) return { ticket: active, created: false };
  const hasQueues = await one('SELECT id FROM queues LIMIT 1');
  const status: TicketStatus = !isGroup && hasQueues ? 'bot' : 'pending';
  const ticket = await one('INSERT INTO tickets(contact_id, whatsapp_id, status, queued_at) VALUES ($1,$2,$3, CASE WHEN $3=\'pending\' THEN now() END) RETURNING *', [contactId, whatsappId, status]);
  return { ticket, created: true };
}

export async function lastClosedAwaitingRating(contactId: number) {
  return one(`SELECT * FROM tickets WHERE contact_id=$1 AND status='closed' AND awaiting_rating=true ORDER BY id DESC LIMIT 1`, [contactId]);
}

interface SaveMessage {
  ticketId: number;
  body: string;
  sender: 'contact' | 'agent' | 'bot' | 'system';
  fromMe: boolean;
  userId?: number | null;
  mediaUrl?: string | null;
  mediaType?: string | null;
  isNote?: boolean;
  waId?: string | null;
}

export async function saveMessage(m: SaveMessage) {
  const msg = await one(`INSERT INTO messages(ticket_id, wa_id, from_me, sender, user_id, body, media_url, media_type, is_note)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [m.ticketId, m.waId || null, m.fromMe, m.sender, m.userId || null, m.body, m.mediaUrl || null, m.mediaType || null, !!m.isNote]);
  if (!m.isNote) {
    const preview = m.body || (m.mediaType ? `[${m.mediaType}]` : '');
    if (m.sender === 'contact') {
      await query(`UPDATE tickets SET last_message=$1, last_message_at=now(), last_customer_message_at=now(), last_from_me=false,
        waiting_since=COALESCE(waiting_since, now()), unread_count = unread_count + 1 WHERE id=$2`, [preview, m.ticketId]);
    } else {
      await query(`UPDATE tickets SET last_message=$1, last_message_at=now(), last_from_me=true${m.sender === 'agent' ? ', waiting_since=NULL' : ''} WHERE id=$2`, [preview, m.ticketId]);
    }
  }
  const full = await one(`SELECT m.*, u.name AS user_name FROM messages m LEFT JOIN users u ON u.id = m.user_id WHERE m.id=$1`, [msg.id]);
  emit('message:new', full);
  return full;
}

export async function listMessages(ticketId: number, contactHistory = false) {
  if (contactHistory) {
    return query(`SELECT m.*, u.name AS user_name FROM messages m LEFT JOIN users u ON u.id = m.user_id
      WHERE m.ticket_id IN (SELECT id FROM tickets WHERE contact_id = (SELECT contact_id FROM tickets WHERE id=$1))
      ORDER BY m.created_at ASC, m.id ASC`, [ticketId]);
  }
  return query(`SELECT m.*, u.name AS user_name FROM messages m LEFT JOIN users u ON u.id = m.user_id
    WHERE m.ticket_id=$1 ORDER BY m.created_at ASC, m.id ASC`, [ticketId]);
}

export async function emitTicket(id: number) {
  const t = await getTicket(id);
  emit('ticket:update', t);
  return t;
}

/** Envia texto ao cliente (bot ou sistema) e grava no histórico. */
export async function sendBotMessage(ticketId: number, body: string, sender: 'bot' | 'system' = 'bot') {
  const t = await getTicket(ticketId);
  const waId = await transport.sendText(t.whatsapp_id, t.contact.number, t.contact.is_group, body);
  return saveMessage({ ticketId, body, sender, fromMe: true, waId });
}

export async function sendAgentMessage(ticketId: number, user: AuthUser, body: string, media?: { url: string; path: string; type: string; name: string }) {
  const t = await getTicket(ticketId);
  if (t.status === 'closed') throw new HttpError(409, 'Reabra o atendimento para enviar mensagens');
  // Quem responde primeiro fica com a conversa
  await query('UPDATE tickets SET user_id=$1 WHERE id=$2 AND user_id IS NULL', [user.id, ticketId]);
  const owner = (await getTicket(ticketId)).user;
  if (user.role === 'agent' && owner?.id !== user.id) throw new HttpError(409, `${owner?.name} já está atendendo esta conversa`);
  const s = await getSettings();
  const outgoing = s.signMessages === 'true' && body ? `*${user.name}:*\n${body}` : body;
  let waId: string | null;
  if (media) waId = await transport.sendMedia(t.whatsapp_id, t.contact.number, t.contact.is_group, media.path, media.type, media.name, outgoing);
  else waId = await transport.sendText(t.whatsapp_id, t.contact.number, t.contact.is_group, outgoing);

  await query(`UPDATE tickets SET status='open', snooze_until=NULL, first_response_at=COALESCE(first_response_at, now()) WHERE id=$1`, [ticketId]);

  const msg = await saveMessage({ ticketId, body, sender: 'agent', fromMe: true, userId: user.id, mediaUrl: media?.url, mediaType: media?.type, waId });
  await emitTicket(ticketId);
  return msg;
}

export async function addNote(ticketId: number, user: AuthUser, body: string) {
  const msg = await saveMessage({ ticketId, body, sender: 'agent', fromMe: true, userId: user.id, isNote: true });
  return msg;
}

export async function acceptTicket(ticketId: number, user: AuthUser) {
  await query(`UPDATE tickets SET status='open', user_id=$1, snooze_until=NULL, queued_at=COALESCE(queued_at, now()) WHERE id=$2`, [user.id, ticketId]);
  return emitTicket(ticketId);
}

export async function transferTicket(ticketId: number, queueId: number | null, userId: number | null, by: AuthUser) {
  const t = await getTicket(ticketId);
  const status = userId ? 'open' : 'pending';
  await query('UPDATE tickets SET queue_id=$1, user_id=$2, status=$3, snooze_until=NULL, waiting_since=COALESCE(waiting_since, now()), queued_at=COALESCE(queued_at, now()) WHERE id=$4', [queueId ?? t.queue_id, userId, status, ticketId]);
  const target = userId ? (await one('SELECT name FROM users WHERE id=$1', [userId]))?.name : null;
  const q = queueId ? (await one('SELECT name FROM queues WHERE id=$1', [queueId]))?.name : null;
  await saveMessage({ ticketId, body: `${by.name} transferiu o atendimento${q ? ` para o setor ${q}` : ''}${target ? ` para ${target}` : ''}.`, sender: 'system', fromMe: true, isNote: true });
  if (!userId && queueId) await autoAssign(ticketId);
  return emitTicket(ticketId);
}

/** Tira da fila até a data escolhida (ou até o cliente escrever). */
export async function snoozeTicket(ticketId: number, until: string | null) {
  const d = until ? new Date(until) : null;
  if (d && !(d.getTime() > Date.now())) throw new HttpError(400, 'Escolha um horário no futuro');
  const r = await one(`UPDATE tickets SET status='paused', waiting_since=NULL, snooze_until=$2 WHERE id=$1 AND status IN ('pending','open','paused') RETURNING id`, [ticketId, d]);
  if (!r) throw new HttpError(409, 'Só dá para adiar conversas que já estão com a equipe');
  return emitTicket(ticketId);
}

/** Devolve à fila as conversas cuja hora de lembrar chegou. */
export async function wakeSnoozed() {
  const rows = await query(`UPDATE tickets SET status=CASE WHEN user_id IS NULL THEN 'pending' ELSE 'open' END, waiting_since=now(), snooze_until=NULL
    WHERE status='paused' AND snooze_until <= now() RETURNING id`);
  for (const r of rows) await emitTicket(r.id);
  return rows.length;
}

export async function closeTicket(ticketId: number, opts: { silent?: boolean; reason?: string } = {}) {
  const t = await getTicket(ticketId);
  const s = await getSettings();
  if (opts.reason) await sendBotMessage(ticketId, opts.reason, 'system');
  const askRating = !opts.silent && !opts.reason && s.ratingEnabled === 'true' && !t.contact.is_group && t.user_id;
  if (askRating) await sendBotMessage(ticketId, s.ratingMessage, 'system');
  await query(`UPDATE tickets SET status='closed', closed_at=now(), unread_count=0, waiting_since=NULL, snooze_until=NULL, awaiting_rating=$1 WHERE id=$2`, [!!askRating, ticketId]);
  return emitTicket(ticketId);
}

export async function reopenTicket(ticketId: number, user: AuthUser) {
  const t = await getTicket(ticketId);
  const other = await one(`SELECT id FROM tickets WHERE contact_id=$1 AND status <> 'closed' AND id <> $2`, [t.contact.id, ticketId]);
  if (other) throw new HttpError(409, `Este contato já tem o atendimento #${other.id} aberto`);
  await query(`UPDATE tickets SET status='open', user_id=$1, closed_at=NULL, awaiting_rating=false, waiting_since=NULL WHERE id=$2`, [user.id, ticketId]);
  return emitTicket(ticketId);
}

export async function markRead(ticketId: number) {
  await query('UPDATE tickets SET unread_count=0 WHERE id=$1', [ticketId]);
  return emitTicket(ticketId);
}

export async function setTicketTags(ticketId: number, tagIds: number[]) {
  await query('DELETE FROM ticket_tags WHERE ticket_id=$1', [ticketId]);
  for (const id of tagIds) await query('INSERT INTO ticket_tags(ticket_id, tag_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [ticketId, id]);
  // também marca o contato, para aparecer na tela de contatos/tags
  const t = await getTicket(ticketId);
  for (const id of tagIds) await query('INSERT INTO contact_tags(contact_id, tag_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [t.contact.id, id]);
  return emitTicket(ticketId);
}

/** Distribuição automática: atendente online da fila com menos tickets abertos. */
export async function autoAssign(ticketId: number) {
  const s = await getSettings();
  if (s.autoAssign !== 'true') return;
  const t = await getTicket(ticketId);
  if (!t.queue_id || t.user_id) return;
  const u = await one(`SELECT u.id FROM users u JOIN user_queues uq ON uq.user_id = u.id AND uq.queue_id = $1
    WHERE u.online = true
    ORDER BY (SELECT COUNT(*) FROM tickets x WHERE x.user_id = u.id AND x.status = 'open') ASC, u.id ASC LIMIT 1`, [t.queue_id]);
  if (u) await query(`UPDATE tickets SET user_id=$1, status='open' WHERE id=$2`, [u.id, ticketId]);
}

export async function startTicketForContact(contactId: number, user: AuthUser, whatsappId?: number | null) {
  const active = await one(`SELECT id, user_id FROM tickets WHERE contact_id=$1 AND status <> 'closed' ORDER BY id DESC LIMIT 1`, [contactId]);
  if (active) {
    if (active.user_id && active.user_id !== user.id) throw new HttpError(409, `Contato já está em atendimento (#${active.id})`);
    await query(`UPDATE tickets SET status='open', user_id=$1 WHERE id=$2`, [user.id, active.id]);
    return emitTicket(active.id);
  }
  const wa = whatsappId ?? (await one('SELECT id FROM whatsapps ORDER BY is_default DESC, id ASC LIMIT 1'))?.id ?? null;
  const t = await one(`INSERT INTO tickets(contact_id, whatsapp_id, user_id, status) VALUES ($1,$2,$3,'open') RETURNING id`, [contactId, wa, user.id]);
  return emitTicket(t.id);
}
