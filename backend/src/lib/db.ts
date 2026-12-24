import fs from 'fs';
import path from 'path';
import { Pool, QueryResultRow } from 'pg';
import { config } from './config';

export const pool = new Pool({ connectionString: config.databaseUrl, max: 20 });
// Sem isto, um reinício do banco derruba o processo inteiro
pool.on('error', e => console.error('conexão com o banco perdida', e.message));

export async function query<T extends QueryResultRow = any>(text: string, params: unknown[] = []): Promise<T[]> {
  const res = await pool.query<T>(text, params);
  return res.rows;
}

export async function one<T extends QueryResultRow = any>(text: string, params: unknown[] = []): Promise<T | undefined> {
  const rows = await query<T>(text, params);
  return rows[0];
}

export async function migrate() {
  const dir = path.join(__dirname, '..', '..', 'sql');
  await pool.query('CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, run_at TIMESTAMPTZ DEFAULT now())');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
  for (const f of files) {
    const done = await one('SELECT name FROM _migrations WHERE name=$1', [f]);
    if (done) continue;
    await pool.query(fs.readFileSync(path.join(dir, f), 'utf8'));
    await pool.query('INSERT INTO _migrations(name) VALUES ($1)', [f]);
    console.log(`migração aplicada: ${f}`);
  }
}
