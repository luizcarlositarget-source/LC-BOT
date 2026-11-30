import { query } from './db';

export async function getSettings(): Promise<Record<string, string>> {
  const rows = await query<{ key: string; value: string }>('SELECT key, value FROM settings');
  return Object.fromEntries(rows.map(r => [r.key, r.value]));
}

export async function getSetting(key: string, fallback = ''): Promise<string> {
  const s = await getSettings();
  return s[key] ?? fallback;
}

export async function setSettings(values: Record<string, string>) {
  for (const [k, v] of Object.entries(values)) {
    await query('INSERT INTO settings(key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value', [k, String(v)]);
  }
}
