import { Router } from 'express';
import { z } from 'zod';
import { requireRole } from '../lib/auth';
import { pool, query } from '../lib/db';
import { wrap } from '../lib/http';
import { getSettings } from '../lib/settings';
import { BotQueue, botTurn, questionSchema } from '../services/bot';
import { parseOrFail } from '../services/company';

const r = Router();
r.use(requireRole('admin', 'supervisor'));

const text = z.string().trim().min(1, 'Nenhuma fala do robô pode ficar vazia').max(2000);
const texts = { greeting: text, invalidOption: text, transferMessage: text };
const queue = z.object({
  id: z.number().int().optional(),
  name: z.string().trim().min(1, 'Dê um nome para o setor').max(60),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  questions: z.array(questionSchema).max(10),
});
const saveSchema = z.object({ ...texts, queues: z.array(queue), removedIds: z.array(z.number().int()).default([]) });
const testSchema = z.object({
  ...texts, queues: z.array(queue), text: z.string().max(2000), first: z.boolean(),
  state: z.object({ queueId: z.number().nullable(), collected: z.array(z.object({ label: z.string(), value: z.string() })) }),
});

async function load() {
  const s = await getSettings();
  return {
    greeting: s.greeting, invalidOption: s.invalidOption, transferMessage: s.transferMessage,
    queues: await query('SELECT id, name, color, questions FROM queues ORDER BY bot_order, id'),
  };
}

r.get('/', wrap(async (_req, res) => res.json(await load())));

r.put('/', wrap(async (req, res) => {
  const b = parseOrFail(saveSchema, req.body);
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    for (const k of ['greeting', 'invalidOption', 'transferMessage'] as const) {
      await db.query('INSERT INTO settings(key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=$2', [k, b[k]]);
    }
    if (b.removedIds.length) await db.query('DELETE FROM queues WHERE id = ANY($1)', [b.removedIds]);
    for (const [i, q] of b.queues.entries()) {
      const p = [q.name, q.color, i + 1, JSON.stringify(q.questions)];
      if (q.id) await db.query('UPDATE queues SET name=$1, color=$2, bot_order=$3, questions=$4 WHERE id=$5', [...p, q.id]);
      else await db.query('INSERT INTO queues(name, color, bot_order, questions) VALUES ($1,$2,$3,$4)', p);
    }
    await db.query('COMMIT');
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally {
    db.release();
  }
  res.json(await load());
}));

/** Conversa de teste com o rascunho da tela: não grava nada nem envia mensagem. */
r.post('/test', wrap(async (req, res) => {
  const b = parseOrFail(testSchema, req.body);
  // Setores ainda não salvos não têm id: usa a posição
  const queues: BotQueue[] = b.queues.map((q, i) => ({ id: i + 1, name: q.name, questions: q.questions }));
  if (!queues.length) return res.json({ messages: [], state: b.state, done: true });
  res.json(botTurn({ state: b.state, text: b.text, first: b.first }, queues, b));
}));

export default r;
