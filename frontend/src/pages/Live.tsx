import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, fmtMin } from '../api';
import LiveTabs from '../components/LiveTabs';
import { takeNext } from '../next';
import { getSocket } from '../socket';

interface Data {
  slaMinutes: number; capacity: number;
  waiting: { id: number; name: string; queue_name: string | null; minutes: number }[];
  today: { resolved: number; first_response_min: number | null; rating: number | null };
  byQueue: { name: string; minutes: number }[];
  agents: { id: number; name: string; online: boolean; open: number }[];
  suggestion: { from: { id: number; name: string }; to: { id: number; name: string }; ticketIds: number[] } | null;
}
const talks = (n: number) => `${n} ${n === 1 ? 'conversa' : 'conversas'}`;

export default function Live() {
  const nav = useNavigate();
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(() => api<Data>('/live').then(setD).catch(e => setErr(e.message)), []);
  useEffect(() => {
    load();
    const s = getSocket();
    let t: ReturnType<typeof setTimeout> | undefined;
    const soon = () => { t ??= setTimeout(() => { t = undefined; load(); }, 1000); };
    s.on('ticket:update', soon); s.on('user:status', soon);
    const tick = setInterval(load, 30_000);
    return () => { s.off('ticket:update', soon); s.off('user:status', soon); clearInterval(tick); clearTimeout(t); };
  }, [load]);
  if (!d) return <div className="page"><div className="empty">{err || 'Carregando…'}</div></div>;

  const run = async (fn: () => Promise<void>) => { setErr(''); try { await fn(); } catch (e: any) { setErr(e.message); } };
  const attend = () => run(async () => { const t = await takeNext(); if (t) nav(`/tickets/${t.id}`); else setErr('Nenhuma conversa livre para você agora. As que esperam já têm responsável.'); });
  const balance = () => run(async () => {
    const s = d.suggestion!;
    await api('/live/balance', { body: { fromId: s.from.id, toId: s.to.id, ticketIds: s.ticketIds } });
    await load();
  });
  const load_ = (a: Data['agents'][number]) => !a.online ? ['ausente', 'off'] : a.open >= d.capacity ? ['no limite', 'full'] : a.open >= d.capacity / 2 ? ['ocupado', 'busy'] : ['livre', 'free'];
  const n = d.waiting.length;
  const first = d.waiting[0];
  const max = Math.max(d.slaMinutes, ...d.byQueue.map(q => q.minutes));
  const s = d.suggestion;

  return (
    <div className="page live">
      <div className="page-head"><LiveTabs /></div>
      <div className="live-grid">
        <section className="live-main">
          <div className="huge">{n}</div>
          <h1>{n === 0 ? 'ninguém esperando resposta' : n === 1 ? 'pessoa esperando resposta' : 'pessoas esperando resposta'}</h1>
          {first && <p>A mais antiga espera há {fmtMin(first.minutes)}{first.queue_name ? `, no setor ${first.queue_name}` : ''}.</p>}
          {n > 0 && <div><button className="btn brand lg" onClick={attend}>Atender agora</button></div>}
          {err && <p role="alert">{err}</p>}
          <ul className="live-wait">{d.waiting.slice(0, 5).map(w => <li key={w.id}><Link to={`/tickets/${w.id}`}>{w.name}</Link><span>{fmtMin(w.minutes)}</span></li>)}</ul>
          <div className="live-nums">
            <div><b>{d.today.resolved}</b>resolvidas hoje</div>
            <div><b>{fmtMin(d.today.first_response_min)}</b>até a primeira resposta</div>
            <div><b>{d.today.rating?.toLocaleString('pt-BR') ?? '—'}</b>nota média de 5</div>
          </div>
        </section>
        <section className="live-side">
          {s && (
            <div className="live-tip">
              <div className="grow"><h2>{s.from.name} está com muitas conversas</h2><p>{s.to.name} tem menos conversas abertas. Quer passar {talks(s.ticketIds.length)} que ainda não {s.ticketIds.length === 1 ? 'foi respondida' : 'foram respondidas'}?</p></div>
              <button className="btn primary lg" onClick={balance}>Passar {talks(s.ticketIds.length)}</button>
            </div>
          )}
          <div>
            <h2>Tempo até a primeira resposta, hoje</h2>
            {d.byQueue.length === 0 && <p>Ainda não houve respostas hoje.</p>}
            <div className="live-bars">{d.byQueue.map(q => <div key={q.name}><span>{q.name}</span><i><i style={{ width: `${Math.max(2, (q.minutes / (max || 1)) * 100)}%` }} /></i><b>{fmtMin(q.minutes)}</b></div>)}</div>
          </div>
          <div>
            <h2>Quem está atendendo</h2>
            <ul className="live-team">{d.agents.map(a => { const [label, cls] = load_(a); return <li key={a.id}><i className={cls} /><strong>{a.name}</strong><span>{talks(a.open)}</span><span>{label}</span></li>; })}</ul>
          </div>
        </section>
      </div>
    </div>
  );
}
