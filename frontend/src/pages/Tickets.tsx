import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, fmtTime, minutesSince, Queue, Status, Tag, Ticket, User } from '../api';
import { useAuth } from '../auth';
import Avatar from '../components/Avatar';
import ChatPanel from '../components/ChatPanel';
import Icon from '../components/Icon';
import InfoPanel from '../components/InfoPanel';
import Modal from '../components/Modal';
import { getSocket } from '../socket';

type MainTab = 'inbox' | 'paused' | 'closed' | 'search';
type SubTab = 'open' | 'pending' | 'bot' | 'group';

export interface Filters {
  queueIds: number[]; userIds: number[]; tagIds: number[]; whatsappIds: number[];
  from: string; to: string; unreadOnly: boolean; unansweredOnly: boolean; order: 'desc' | 'asc';
}
const EMPTY: Filters = { queueIds: [], userIds: [], tagIds: [], whatsappIds: [], from: '', to: '', unreadOnly: false, unansweredOnly: false, order: 'desc' };

function beep() {
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.frequency.value = 880; g.gain.value = 0.08;
    o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.15);
  } catch { /* ignore */ }
}

export default function Tickets() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user } = useAuth();
  const ticketId = id ? Number(id) : null;
  const [tab, setTab] = useState<MainTab>('inbox');
  const [sub, setSub] = useState<SubTab>('open');
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [showAll, setShowAll] = useState(false);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [showFilters, setShowFilters] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showInfo, setShowInfo] = useState(true);
  const [sla, setSla] = useState(15);
  const [soundOn, setSoundOn] = useState(true);
  const activeRef = useRef<number | null>(null);
  activeRef.current = ticketId;

  const filterCount = useMemo(() => Object.entries(filters).filter(([k, v]) => k !== 'order' && (Array.isArray(v) ? v.length : !!v)).length, [filters]);

  const load = useCallback(async () => {
    const p = new URLSearchParams();
    if (tab === 'inbox') {
      if (sub === 'group') { p.set('isGroup', 'true'); p.set('status', 'bot,pending,open'); }
      else { p.set('isGroup', 'false'); p.set('status', sub); }
    } else if (tab === 'paused') p.set('status', 'paused');
    else if (tab === 'closed') p.set('status', 'closed');
    if (tab === 'search' && search.trim()) p.set('search', search.trim());
    if (showAll) p.set('showAll', 'true');
    if (filters.queueIds.length) p.set('queueIds', filters.queueIds.join(','));
    if (filters.userIds.length) p.set('userIds', filters.userIds.join(','));
    if (filters.tagIds.length) p.set('tagIds', filters.tagIds.join(','));
    if (filters.whatsappIds.length) p.set('whatsappIds', filters.whatsappIds.join(','));
    if (filters.from) p.set('from', filters.from);
    if (filters.to) p.set('to', filters.to);
    if (filters.unreadOnly) p.set('unreadOnly', 'true');
    if (filters.unansweredOnly) p.set('unansweredOnly', 'true');
    p.set('order', filters.order);
    if (tab === 'search' && !search.trim() && filterCount === 0) { setTickets([]); return; }
    const [list, c] = await Promise.all([api<Ticket[]>(`/tickets?${p}`), api(`/tickets/counts${showAll ? '?showAll=true' : ''}`)]);
    setTickets(list); setCounts(c);
  }, [tab, sub, search, showAll, filters, filterCount]);

  useEffect(() => { load().catch(() => undefined); }, [load]);
  useEffect(() => { api('/settings').then(s => { setSla(Number(s.slaMinutes || 15)); }).catch(() => undefined); }, []);

  // tempo real
  useEffect(() => {
    const s = getSocket();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => load().catch(() => undefined), 250); };
    const onMsg = (m: { ticket_id: number; sender: string; body: string }) => {
      refresh();
      if (m.sender === 'contact' && m.ticket_id !== activeRef.current) {
        if (soundOn) beep();
        if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
          new Notification('Nova mensagem', { body: m.body.slice(0, 80) });
        }
      }
    };
    s.on('ticket:update', refresh);
    s.on('message:new', onMsg);
    const tick = setInterval(refresh, 60_000); // atualiza indicadores de SLA
    return () => { s.off('ticket:update', refresh); s.off('message:new', onMsg); clearInterval(tick); clearTimeout(timer); };
  }, [load, soundOn]);

  const subtabs: { key: SubTab; label: string; n: number }[] = [
    { key: 'open', label: 'Atendendo', n: counts.open || 0 },
    { key: 'pending', label: 'Aguardando', n: counts.pending || 0 },
    { key: 'bot', label: 'No bot', n: counts.bot || 0 },
    { key: 'group', label: 'Grupos', n: counts.group || 0 },
  ];

  return (
    <div className={`desk${ticketId && showInfo ? ' with-info' : ''}${ticketId ? ' has-ticket' : ''}`}>
      <section className="tlist">
        <div className="tabs">
          {([['inbox', 'inbox', 'Entrada'], ['paused', 'pause', 'Pausados'], ['closed', 'check', 'Resolvidos'], ['search', 'search', 'Busca']] as const).map(([k, ic, label]) => (
            <button key={k} className={`tab${tab === k ? ' active' : ''}`} onClick={() => setTab(k)}><Icon name={ic} size={16} /> {label}</button>
          ))}
        </div>
        {tab === 'inbox' && (
          <div className="subtabs">
            {subtabs.map(s => (
              <button key={s.key} className={`subtab${sub === s.key ? ' active' : ''}`} onClick={() => setSub(s.key)}>
                {s.label} {s.n > 0 && <span className="badge">{s.n}</span>}
              </button>
            ))}
          </div>
        )}
        {tab === 'search' && (
          <div style={{ padding: '8px 10px' }}>
            <input className="input" autoFocus placeholder="Nome, número, nº do ticket ou texto da conversa" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
        )}
        <div className="tools" style={{ paddingTop: tab === 'inbox' || tab === 'search' ? 0 : 8 }}>
          <button className="btn primary sm" onClick={() => setShowNew(true)}><Icon name="plus" size={14} /> Novo</button>
          {user!.role !== 'agent' && (
            <label className="switch small" title="Ver atendimentos de todos os atendentes">
              <input type="checkbox" checked={showAll} onChange={e => setShowAll(e.target.checked)} /> Todos
            </label>
          )}
          <label className="switch small" title="Som de notificação">
            <input type="checkbox" checked={soundOn} onChange={e => setSoundOn(e.target.checked)} /> Som
          </label>
          <div className="grow" />
          <button className="btn sm" onClick={() => setShowFilters(true)}><Icon name="filter" size={14} /> Filtros{filterCount > 0 && <span className="badge">{filterCount}</span>}</button>
        </div>
        <div className="titems">
          {tickets.length === 0 && <div className="empty">{tab === 'search' && !search ? 'Digite para buscar.' : 'Nenhum atendimento aqui.'}</div>}
          {tickets.map(t => {
            const waiting = !t.last_from_me && ['pending', 'open'].includes(t.status) ? minutesSince(t.last_customer_message_at) : 0;
            return (
              <div key={t.id} className={`titem${t.id === ticketId ? ' active' : ''}`} onClick={() => nav(`/tickets/${t.id}`)}>
                <span className="stripe" style={{ background: t.queue?.color || 'transparent' }} />
                <Avatar name={t.contact.name} url={t.contact.avatar_url} />
                <div className="grow">
                  <div className="meta">
                    <span className="name">{t.contact.name}</span>
                    <span className="small muted">{fmtTime(t.last_message_at)}</span>
                  </div>
                  <div className="meta">
                    <span className="preview">{t.last_from_me ? '✓ ' : ''}{t.last_message || '—'}</span>
                    {t.unread_count > 0 && <span className="badge">{t.unread_count}</span>}
                  </div>
                  <div className="row" style={{ gap: 4, marginTop: 4, flexWrap: 'wrap' }}>
                    <span className="small muted">#{t.id}</span>
                    {t.queue && <span className="chip" style={{ background: t.queue.color }}>{t.queue.name}</span>}
                    {t.user && <span className="chip outline">{t.user.name}</span>}
                    {t.tags.slice(0, 2).map(g => <span key={g.id} className="chip" style={{ background: g.color }}>{g.name}</span>)}
                    {waiting >= sla && <span className="sla">⏱ {waiting} min sem resposta</span>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {ticketId ? (
        <ChatPanel key={ticketId} ticketId={ticketId} onBack={() => nav('/tickets')} onToggleInfo={() => setShowInfo(v => !v)} />
      ) : (
        <section className="chat" style={{ display: 'grid', placeItems: 'center' }}>
          <div className="empty"><Icon name="chat" size={40} /><p>Selecione um atendimento para começar.</p></div>
        </section>
      )}
      {ticketId && showInfo && <InfoPanel key={`i${ticketId}`} ticketId={ticketId} />}

      {showFilters && <FiltersModal value={filters} onClose={() => setShowFilters(false)} onApply={f => { setFilters(f); setShowFilters(false); }} />}
      {showNew && <NewTicketModal onClose={() => setShowNew(false)} onCreated={t => { setShowNew(false); setTab('inbox'); setSub('open'); nav(`/tickets/${t.id}`); }} />}
    </div>
  );
}

function MultiSelect<T extends { id: number; name: string }>({ label, items, value, onChange }: { label: string; items: T[]; value: number[]; onChange: (v: number[]) => void }) {
  return (
    <div className="field">
      <label>{label}</label>
      <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
        {items.length === 0 && <span className="small muted">Nenhum cadastrado</span>}
        {items.map(i => {
          const on = value.includes(i.id);
          return <button type="button" key={i.id} className={`subtab${on ? ' active' : ''}`} onClick={() => onChange(on ? value.filter(x => x !== i.id) : [...value, i.id])}>{i.name}</button>;
        })}
      </div>
    </div>
  );
}

function FiltersModal({ value, onClose, onApply }: { value: Filters; onClose: () => void; onApply: (f: Filters) => void }) {
  const [f, setF] = useState(value);
  const [queues, setQueues] = useState<Queue[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [was, setWas] = useState<{ id: number; name: string }[]>([]);
  useEffect(() => {
    api('/queues').then(setQueues); api('/users').then(setUsers); api('/tags').then(setTags); api('/whatsapps').then(setWas).catch(() => setWas([]));
  }, []);
  return (
    <Modal title="Filtros" onClose={onClose} wide actions={<>
      <button className="btn ghost" onClick={() => onApply(EMPTY)}>Limpar</button>
      <button className="btn primary" onClick={() => onApply(f)}>Aplicar</button>
    </>}>
      <MultiSelect label="Setores" items={queues} value={f.queueIds} onChange={v => setF({ ...f, queueIds: v })} />
      <MultiSelect label="Atendentes" items={users} value={f.userIds} onChange={v => setF({ ...f, userIds: v })} />
      <MultiSelect label="Tags" items={tags} value={f.tagIds} onChange={v => setF({ ...f, tagIds: v })} />
      <MultiSelect label="Conexões" items={was} value={f.whatsappIds} onChange={v => setF({ ...f, whatsappIds: v })} />
      <div className="row">
        <div className="field grow"><label>De</label><input className="input" type="date" value={f.from} onChange={e => setF({ ...f, from: e.target.value })} /></div>
        <div className="field grow"><label>Até</label><input className="input" type="date" value={f.to} onChange={e => setF({ ...f, to: e.target.value })} /></div>
        <div className="field grow"><label>Ordem</label>
          <select className="select" value={f.order} onChange={e => setF({ ...f, order: e.target.value as 'asc' | 'desc' })}>
            <option value="desc">Mais recentes primeiro</option><option value="asc">Mais antigos primeiro</option>
          </select>
        </div>
      </div>
      <div className="row" style={{ gap: 20 }}>
        <label className="switch"><input type="checkbox" checked={f.unreadOnly} onChange={e => setF({ ...f, unreadOnly: e.target.checked })} /> Só não lidas</label>
        <label className="switch"><input type="checkbox" checked={f.unansweredOnly} onChange={e => setF({ ...f, unansweredOnly: e.target.checked })} /> Só não respondidas</label>
      </div>
    </Modal>
  );
}

function NewTicketModal({ onClose, onCreated }: { onClose: () => void; onCreated: (t: Ticket) => void }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<{ id: number; name: string; number: string }[]>([]);
  const [name, setName] = useState('');
  const [number, setNumber] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { api(`/contacts?search=${encodeURIComponent(q)}`).then(r => setRows(r.rows.slice(0, 8))); }, [q]);
  const start = async (contactId: number) => {
    try { onCreated(await api<Ticket>(`/contacts/${contactId}/ticket`, { body: {} })); } catch (e: any) { setErr(e.message); }
  };
  const createAndStart = async () => {
    try { const c = await api('/contacts', { body: { name, number } }); await start(c.id); } catch (e: any) { setErr(e.message); }
  };
  return (
    <Modal title="Novo atendimento" onClose={onClose}>
      <div className="field"><label>Buscar contato</label><input className="input" autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Nome ou número" /></div>
      <div className="card" style={{ maxHeight: 220, overflow: 'auto', boxShadow: 'none' }}>
        {rows.map(c => (
          <div key={c.id} className="titem" onClick={() => start(c.id)}>
            <Avatar name={c.name} size={30} /><div className="grow"><div className="name">{c.name}</div><div className="small muted">{c.number}</div></div>
          </div>
        ))}
        {rows.length === 0 && <div className="empty small">Nenhum contato encontrado.</div>}
      </div>
      <h3 className="small muted" style={{ marginTop: 16 }}>OU CADASTRE UM NOVO</h3>
      <div className="row">
        <input className="input" placeholder="Nome" value={name} onChange={e => setName(e.target.value)} />
        <input className="input" placeholder="Número com DDD (ex. 5585999999999)" value={number} onChange={e => setNumber(e.target.value)} />
        <button className="btn primary" onClick={createAndStart} disabled={!name || !number}>Iniciar</button>
      </div>
      {err && <div className="error">{err}</div>}
    </Modal>
  );
}

export type { Status };
