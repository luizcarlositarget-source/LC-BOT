import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, fmtTime, minutesSince, Queue, Tag, Ticket, User, waitParts } from '../api';
import { useAuth } from '../auth';
import Avatar from '../components/Avatar';
import ChatPanel from '../components/ChatPanel';
import Icon from '../components/Icon';
import InfoPanel from '../components/InfoPanel';
import Modal from '../components/Modal';
import { takeNext } from '../next';
import { getSocket } from '../socket';

type View = 'need' | 'bot' | 'waiting' | 'snoozed' | 'group' | 'all';
const OTHER: { view: View; label: string; empty: string }[] = [
  { view: 'bot', label: 'O robô está atendendo', empty: 'O robô não está em nenhuma conversa agora.' },
  { view: 'waiting', label: 'Esperando o cliente responder', empty: 'Nenhuma conversa esperando o cliente.' },
  { view: 'snoozed', label: 'Voltam mais tarde', empty: 'Nenhuma conversa para lembrar.' },
  { view: 'group', label: 'Grupos', empty: 'Nenhum grupo com conversa aberta.' },
  { view: 'all', label: 'Histórico', empty: 'Nenhuma conversa encontrada.' },
];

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
    o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.15); o.onended = () => ctx.close();
  } catch { /* ignore */ }
}

export default function Tickets() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const ticketId = id ? Number(id) : null;
  const [view, setView] = useState<View>('need');
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [counts, setCounts] = useState<Partial<Record<View, number>>>({});
  const [team, setTeam] = useState(false);
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [showFilters, setShowFilters] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showInfo, setShowInfo] = useState(() => window.innerWidth > 1180);
  const [sla, setSla] = useState(15);
  const [sound, setSound] = useState(() => localStorage.getItem('lcbot.sound') !== 'off');
  const [note, setNote] = useState('');
  const activeRef = useRef<number | null>(null);
  activeRef.current = ticketId;

  const filterCount = useMemo(() => Object.entries(filters).filter(([k, v]) => k !== 'order' && (Array.isArray(v) ? v.length : !!v)).length, [filters]);

  const load = useCallback(async () => {
    const p = new URLSearchParams({ view, order: filters.order, limit: '100' });
    if (team) p.set('showAll', 'true');
    for (const k of ['queueIds', 'userIds', 'tagIds', 'whatsappIds'] as const) if (filters[k].length) p.set(k, filters[k].join(','));
    if (filters.from) p.set('from', filters.from);
    if (filters.to) p.set('to', filters.to);
    if (filters.unreadOnly) p.set('unreadOnly', 'true');
    if (filters.unansweredOnly) p.set('unansweredOnly', 'true');
    return Promise.all([api<Ticket[]>(`/tickets?${p}`), api(`/tickets/counts${team ? '?showAll=true' : ''}`)]);
  }, [view, team, filters]);

  const refresh = useRef<() => void>(() => undefined);
  useEffect(() => {
    let live = true;
    const go = () => load().then(([l, c]) => { if (live) { setTickets(l); setCounts(c); } }).catch(() => undefined);
    refresh.current = go;
    go();
    return () => { live = false; };
  }, [load]);
  useEffect(() => { api('/settings').then(s => setSla(Number(s.slaMinutes || 15))).catch(() => undefined); }, []);
  useEffect(() => { localStorage.setItem('lcbot.sound', sound ? 'on' : 'off'); }, [sound]);
  useEffect(() => { if (params.get('new')) { setShowNew(true); setParams({}, { replace: true }); } }, [params, setParams]);

  // tempo real
  useEffect(() => {
    const s = getSocket();
    let timer: ReturnType<typeof setTimeout> | undefined;
    // No máximo uma atualização por segundo, sem adiar quando há muito movimento
    const soon = () => { timer ??= setTimeout(() => { timer = undefined; refresh.current(); }, 700 + Math.random() * 500); };
    const onAlert = (a: { id: number; name: string; body: string }) => {
      if (a.id === activeRef.current && !document.hidden) return;
      if (sound) beep();
      if ('Notification' in window && Notification.permission === 'granted' && document.hidden) new Notification(a.name, { body: a.body });
    };
    s.on('connect', soon);
    s.on('ticket:changed', soon);
    s.on('ticket:alert', onAlert);
    const tick = setInterval(soon, 30_000); // os minutos de espera andam sozinhos
    return () => { s.off('connect', soon); s.off('ticket:changed', soon); s.off('ticket:alert', onAlert); clearInterval(tick); clearTimeout(timer); };
  }, [sound]);

  const change = (v: View) => { setView(v); setTickets(null); setNote(''); };
  const next = async () => {
    setNote('');
    try {
      const t = await takeNext(ticketId);
      if (t) nav(`/tickets/${t.id}`);
      else setNote('Não há outra conversa esperando você.');
    } catch (e: any) { setNote(e.message); }
  };

  const need = counts.need ?? 0;
  const other = OTHER.find(o => o.view === view);
  const title = other ? other.label : need === 0 ? 'Ninguém está esperando' : `${need} ${need === 1 ? 'pessoa espera' : 'pessoas esperam'} ${team ? 'a equipe' : 'você'}`;

  return (
    <div className={`desk${ticketId && showInfo ? ' with-info' : ''}${ticketId ? ' has-ticket' : ''}`}>
      <section className="queue" aria-label="Fila">
        <div className="queue-head">
          {other && <button className="btn ghost back" onClick={() => change('need')}><Icon name="back" /> Quem espera</button>}
          <h1>{title}</h1>
          {!other && need > 0 && <p>Quem espera há mais tempo vem primeiro.</p>}
          <div className="row queue-tools">
            <button className="pill" onClick={() => setShowNew(true)}><Icon name="plus" size={16} /> Nova</button>
            <button className="pill" onClick={() => setShowFilters(true)}><Icon name="filter" size={16} /> Filtrar{filterCount > 0 && <span className="badge">{filterCount}</span>}</button>
            <button className="pill icon" aria-pressed={sound} title={sound ? 'Som ligado' : 'Som desligado'} aria-label="Som de aviso" onClick={() => setSound(v => !v)}><Icon name={sound ? 'bell' : 'mute'} size={16} /></button>
          </div>
          {user!.role !== 'agent' && (
            <div className="seg" role="group" aria-label="De quem">
              <button className={team ? '' : 'active'} aria-pressed={!team} onClick={() => setTeam(false)}>Minhas e livres</button>
              <button className={team ? 'active' : ''} aria-pressed={team} onClick={() => setTeam(true)}>Toda a equipe</button>
            </div>
          )}
        </div>
        <div className="queue-list">
          {tickets?.map(t => <Row key={t.id} t={t} active={t.id === ticketId} sla={sla} urgent={view === 'need'} showOwner={team} onOpen={() => nav(`/tickets/${t.id}`)} />)}
          {tickets?.length === 0 && <div className="empty">{filterCount > 0 ? 'Nenhuma conversa com esses filtros.' : other ? other.empty : 'Tudo respondido. Novas conversas aparecem aqui.'}</div>}
          {!other && (
            <div className="calm">
              <h2>Sem precisar de você agora</h2>
              {OTHER.map(o => <button key={o.view} onClick={() => change(o.view)}><span>{o.label}</span>{o.view !== 'all' && <b>{counts[o.view] ?? 0}</b>}</button>)}
            </div>
          )}
        </div>
        <div className="queue-foot">
          {note && <p role="status">{note}</p>}
          <button className="btn primary lg" onClick={next}>Atender o próximo</button>
        </div>
      </section>

      {ticketId ? (
        <ChatPanel key={ticketId} ticketId={ticketId} infoOpen={showInfo} onBack={() => nav('/tickets')} onToggleInfo={() => setShowInfo(v => !v)} />
      ) : (
        <section className="chat blank"><div className="empty"><Icon name="chat" size={40} /><p>Escolha uma conversa ou clique em “Atender o próximo”.</p></div></section>
      )}
      {ticketId && showInfo && <InfoPanel key={`i${ticketId}`} ticketId={ticketId} onClose={() => setShowInfo(false)} />}

      {showFilters && <FiltersModal value={filters} onClose={() => setShowFilters(false)} onApply={f => { setFilters(f); setShowFilters(false); }} />}
      {showNew && <NewTicketModal onClose={() => setShowNew(false)} onCreated={t => { setShowNew(false); nav(`/tickets/${t.id}`); }} />}
    </div>
  );
}

function Row({ t, active, sla, urgent, showOwner, onOpen }: { t: Ticket; active: boolean; sla: number; urgent: boolean; showOwner: boolean; onOpen: () => void }) {
  const min = minutesSince(t.waiting_since);
  const [n, unit] = waitParts(min);
  const level = min >= sla ? 'late' : min >= sla / 2 ? 'soon' : '';
  const about = t.collected.map(c => c.value).join(', ') || t.last_message || 'Sem mensagens';
  const small = [t.queue?.name, showOwner && (t.user?.name ?? 'sem responsável'), !urgent && t.status === 'closed' && 'resolvida', t.snooze_until && `volta ${fmtTime(t.snooze_until)}`].filter(Boolean).join(', ');
  return (
    <button className={`qrow${active ? ' active' : ''}`} aria-current={active || undefined} onClick={onOpen}>
      {urgent ? <span className={`wait ${level}`}><b>{n}</b>{unit}</span> : <Avatar name={t.contact.name} url={t.contact.avatar_url} size={44} />}
      <span className="grow">
        <span className="qname"><b>{t.contact.name}</b>{!urgent && <small>{fmtTime(t.last_message_at)}</small>}</span>
        <span className="qabout">{urgent ? about : t.last_message || about}</span>
        {(small || t.tags.length > 0) && <span className="qmeta">{small}{t.tags.slice(0, 2).map(g => <i key={g.id} style={{ background: g.color }}>{g.name}</i>)}</span>}
      </span>
      {t.unread_count > 0 && <span className="badge" aria-label={`${t.unread_count} não lidas`}>{t.unread_count}</span>}
    </button>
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
    <Modal title="Começar uma conversa" onClose={onClose}>
      <div className="field"><label>Buscar contato</label><input className="input" autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Nome ou número" /></div>
      <div className="card" style={{ maxHeight: 220, overflow: 'auto', boxShadow: 'none' }}>
        {rows.map(c => (
          <button key={c.id} className="qrow" onClick={() => start(c.id)}>
            <Avatar name={c.name} size={36} /><span className="grow"><span className="qname"><b>{c.name}</b></span><span className="qabout">{c.number}</span></span>
          </button>
        ))}
        {rows.length === 0 && <div className="empty small">Nenhum contato encontrado.</div>}
      </div>
      <h3 style={{ marginTop: 16 }}>Ou cadastre um contato novo</h3>
      <div className="row">
        <input className="input" placeholder="Nome" value={name} onChange={e => setName(e.target.value)} />
        <input className="input" placeholder="Número com DDD (ex. 5585999999999)" value={number} onChange={e => setNumber(e.target.value)} />
        <button className="btn primary" onClick={createAndStart} disabled={!name || !number}>Iniciar</button>
      </div>
      {err && <div className="error">{err}</div>}
    </Modal>
  );
}
