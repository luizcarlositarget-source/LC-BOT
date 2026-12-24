export interface User { id: number; name: string; email?: string; role: 'admin' | 'supervisor' | 'agent' }
export interface Tag { id: number; name: string; color: string; contacts?: number }
export interface Queue { id: number; name: string; color: string; bot_order: number }
export interface Contact { id: number; name: string; number: string; email?: string | null; avatar_url?: string | null; is_group: boolean; notes?: string | null; tags?: Tag[]; last_agent?: string | null }
export type Status = 'bot' | 'pending' | 'open' | 'paused' | 'closed';
export interface Ticket {
  id: number; status: Status; unread_count: number; last_message: string | null; last_message_at: string;
  last_customer_message_at: string | null; last_from_me: boolean; rating: number | null; created_at: string;
  contact: Contact; user: { id: number; name: string } | null; queue: { id: number; name: string; color: string } | null;
  whatsapp: { id: number; name: string } | null; tags: Tag[];
  waiting_since: string | null; snooze_until: string | null; collected: { label: string; value: string }[];
}
export interface Message {
  id: number; ticket_id: number; from_me: boolean; sender: 'contact' | 'agent' | 'bot' | 'system'; user_name: string | null;
  body: string; media_url: string | null; media_type: string | null; is_note: boolean; ack: number; created_at: string;
}

const TOKEN_KEY = 'lcbot.token';
export const getToken = () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };
export const setToken = (t: string | null) => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ } };

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.authorization = `Bearer ${token}`;
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) { headers['content-type'] = 'application/json'; body = JSON.stringify(opts.body); }
  const res = await fetch(`/api${path}`, { method: opts.method || (body ? 'POST' : 'GET'), headers, body });
  if (res.status === 401 && !path.startsWith('/auth/login')) {
    setToken(null);
    window.location.href = '/login';
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Erro na requisição');
  return data as T;
}

export const mediaUrl = (u: string) => `${u}?token=${encodeURIComponent(getToken() || '')}`;

export const STATUS_LABEL: Record<Status, string> = {
  bot: 'Com o robô', pending: 'Na fila', open: 'Em atendimento', paused: 'Volta mais tarde', closed: 'Resolvida',
};

export function fmtTime(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

export function minutesSince(iso: string | null) {
  return iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 60000) : 0;
}

/** 12 min, 3 h, 2 dias: [número, unidade] */
export function waitParts(min: number): [string, string] {
  if (min < 60) return [String(min), 'min'];
  if (min < 48 * 60) return [String(Math.floor(min / 60)), 'h'];
  return [String(Math.floor(min / 1440)), 'dias'];
}
export const fmtMin = (m: number | null | undefined) => m == null ? '—' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(s => s[0]).join('').toUpperCase() || '?';
}
