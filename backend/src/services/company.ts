import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { one, pool, query } from '../lib/db';
import { HttpError } from '../lib/http';
import { questionSchema } from './bot';

const MAX_IMAGE = 500 * 1024;
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Cor inválida');
const image = z.string()
  .regex(/^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/, 'Imagem inválida: use PNG, JPG, WebP ou SVG')
  .refine(v => v.length * 0.75 <= MAX_IMAGE + 100, 'Imagem muito grande: o limite é 500 KB');

export const brandingSchema = z.object({
  companyName: z.string().trim().max(60, 'Nome muito longo: o limite é 60 letras').nullable().default(null).transform(v => v || null),
  primaryColor: color.nullable().default(null),
  accentColor: color.nullable().default(null),
  logo: image.nullable().default(null),
  symbol: image.nullable().default(null),
});
export type Branding = z.infer<typeof brandingSchema>;

/** Arquivo de personalização: tudo o que muda de uma empresa para outra, sem dados de clientes. */
export const packSchema = z.object({
  tipo: z.literal('lcbot-empresa'),
  versao: z.literal(1),
  marca: brandingSchema,
  configuracoes: z.record(z.string()).default({}),
  setores: z.array(z.object({ name: z.string().trim().min(1), color, questions: z.array(questionSchema).max(10).optional() })).default([]),
  tags: z.array(z.object({ name: z.string().trim().min(1), color })).default([]),
  respostas: z.array(z.object({
    shortcut: z.string().trim().min(1), content: z.string().min(1), setor: z.string().nullish(),
  })).default([]),
});
export type CompanyPack = z.infer<typeof packSchema>;

export function parseOrFail<S extends z.ZodTypeAny>(schema: S, data: unknown, prefix = ''): z.output<S> {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  const i = r.error.issues[0];
  throw new HttpError(400, `${prefix}${i.message}${i.path.length ? ` (${i.path.join('.')})` : ''}`);
}

export async function getBranding(): Promise<Branding> {
  const b = await one('SELECT * FROM branding WHERE id=1');
  return {
    companyName: b?.company_name ?? null, primaryColor: b?.primary_color ?? null, accentColor: b?.accent_color ?? null,
    logo: b?.logo ?? null, symbol: b?.symbol ?? null,
  };
}

const SAVE_BRANDING = `INSERT INTO branding(id, company_name, primary_color, accent_color, logo, symbol) VALUES (1,$1,$2,$3,$4,$5)
  ON CONFLICT (id) DO UPDATE SET company_name=$1, primary_color=$2, accent_color=$3, logo=$4, symbol=$5`;
const brandingParams = (b: Branding) => [b.companyName, b.primaryColor, b.accentColor, b.logo, b.symbol];

export async function saveBranding(b: Branding) {
  await query(SAVE_BRANDING, brandingParams(b));
}

export async function exportPack(): Promise<CompanyPack> {
  const settings = await query('SELECT key, value FROM settings ORDER BY key');
  return {
    tipo: 'lcbot-empresa',
    versao: 1,
    marca: await getBranding(),
    configuracoes: Object.fromEntries(settings.map(s => [s.key, s.value])),
    setores: await query('SELECT name, color, questions FROM queues ORDER BY bot_order, id'),
    tags: await query('SELECT name, color FROM tags ORDER BY id'),
    respostas: await query('SELECT qr.shortcut, qr.content, q.name AS setor FROM quick_replies qr LEFT JOIN queues q ON q.id=qr.queue_id ORDER BY qr.id'),
  };
}

/**
 * Aplica a personalização. Marca e configurações são substituídas; setores, tags e respostas
 * com o mesmo nome são atualizados e os demais são acrescentados. Nada é apagado.
 */
export async function applyPack(p: CompanyPack) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query(SAVE_BRANDING, brandingParams(p.marca));
    // Só chaves que o sistema conhece
    for (const [k, v] of Object.entries(p.configuracoes)) await db.query('UPDATE settings SET value=$2 WHERE key=$1', [k, v]);
    for (const [i, s] of p.setores.entries()) {
      const u = await db.query('UPDATE queues SET color=$2, bot_order=$3, questions=COALESCE($4, questions) WHERE name=$1', [s.name, s.color, i + 1, s.questions ? JSON.stringify(s.questions) : null]);
      if (!u.rowCount) await db.query('INSERT INTO queues(name, color, bot_order, questions) VALUES ($1,$2,$3,$4)', [s.name, s.color, i + 1, JSON.stringify(s.questions ?? [])]);
    }
    for (const t of p.tags) await db.query('INSERT INTO tags(name, color) VALUES ($1,$2) ON CONFLICT (name) DO UPDATE SET color=$2', [t.name, t.color]);
    for (const r of p.respostas) {
      const queue = (await db.query('SELECT id FROM queues WHERE name=$1 LIMIT 1', [r.setor ?? null])).rows[0]?.id ?? null;
      const u = await db.query('UPDATE quick_replies SET content=$2, queue_id=$3 WHERE shortcut=$1', [r.shortcut, r.content, queue]);
      if (!u.rowCount) await db.query('INSERT INTO quick_replies(shortcut, content, queue_id) VALUES ($1,$2,$3)', [r.shortcut, r.content, queue]);
    }
    await db.query('COMMIT');
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally {
    db.release();
  }
}

/** Lê backend/empresas/<nome>.json */
export function readPackFile(name: string): CompanyPack {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`EMPRESA inválida: "${name}". Use só letras minúsculas, números e hífen.`);
  const file = path.join(__dirname, '..', '..', 'empresas', `${name}.json`);
  if (!fs.existsSync(file)) throw new Error(`Não existe personalização em empresas/${name}.json`);
  return parseOrFail(packSchema, JSON.parse(fs.readFileSync(file, 'utf8')), `empresas/${name}.json: `);
}
