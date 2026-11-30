import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Data {
  slaMinutes: number;
  totals: { total: number; closed: number; waiting: number; open: number; avg_first_response_min: number | null; avg_duration_min: number | null; avg_rating: string | null; ratings: number; sla_breached: number };
  byDay: { day: string; n: number }[];
  byQueue: { name: string; color: string; n: number }[];
  byAgent: { name: string; n: number; avg_first_response_min: number | null; avg_rating: string | null }[];
  waitingNow: { id: number; name: string; minutes: number }[];
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const fmtMin = (m: number | null) => m === null || m === undefined ? '—' : m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${m % 60}min`;

function Bars({ rows }: { rows: { label: string; n: number; color?: string }[] }) {
  const max = Math.max(1, ...rows.map(r => r.n));
  if (!rows.length) return <div className="empty small">Sem dados no período.</div>;
  return (
    <div className="bars">
      {rows.map(r => (
        <div className="bar-row" key={r.label}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.label}</span>
          <div className="bar-track"><div className="bar-fill" style={{ width: `${(r.n / max) * 100}%`, background: r.color }} /></div>
          <span style={{ textAlign: 'right' }}>{r.n}</span>
        </div>
      ))}
    </div>
  );
}

export default function Dashboard() {
  const [from, setFrom] = useState(iso(new Date(Date.now() - 6 * 864e5)));
  const [to, setTo] = useState(iso(new Date()));
  const [d, setD] = useState<Data | null>(null);
  useEffect(() => { api<Data>(`/dashboard?from=${from}&to=${to}`).then(setD); }, [from, to]);
  if (!d) return <div className="page"><div className="empty">Carregando…</div></div>;
  const t = d.totals;
  const stats: [string, string][] = [
    ['Atendimentos no período', String(t.total)],
    ['Resolvidos', String(t.closed)],
    ['Aguardando agora', String(t.waiting)],
    ['Em atendimento', String(t.open)],
    ['Tempo médio da 1ª resposta', fmtMin(t.avg_first_response_min)],
    ['Duração média', fmtMin(t.avg_duration_min)],
    ['Nota média', t.avg_rating ? `${t.avg_rating} ★ (${t.ratings})` : '—'],
    [`Fora do SLA (> ${d.slaMinutes} min)`, String(t.sla_breached)],
  ];
  return (
    <div className="page">
      <div className="page-head">
        <h1>Painel</h1>
        <div className="row">
          <input className="input" type="date" value={from} onChange={e => setFrom(e.target.value)} />
          <span className="muted">até</span>
          <input className="input" type="date" value={to} onChange={e => setTo(e.target.value)} />
        </div>
      </div>
      <div className="stats">
        {stats.map(([l, v]) => <div className="card stat" key={l}><div className="v">{v}</div><div className="l">{l}</div></div>)}
      </div>
      <div className="grid2">
        <div className="card" style={{ padding: 16 }}><h3 style={{ marginTop: 0 }}>Atendimentos por dia</h3><Bars rows={d.byDay.map(r => ({ label: new Date(r.day + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }), n: r.n }))} /></div>
        <div className="card" style={{ padding: 16 }}><h3 style={{ marginTop: 0 }}>Por setor</h3><Bars rows={d.byQueue.map(r => ({ label: r.name, n: r.n, color: r.color }))} /></div>
        <div className="card" style={{ padding: 16 }}>
          <h3 style={{ marginTop: 0 }}>Por atendente</h3>
          <table className="table">
            <thead><tr><th>Atendente</th><th>Atend.</th><th>1ª resposta</th><th>Nota</th></tr></thead>
            <tbody>{d.byAgent.map(a => <tr key={a.name}><td>{a.name}</td><td>{a.n}</td><td>{fmtMin(a.avg_first_response_min)}</td><td>{a.avg_rating ? `${a.avg_rating} ★` : '—'}</td></tr>)}</tbody>
          </table>
          {d.byAgent.length === 0 && <div className="empty small">Sem dados no período.</div>}
        </div>
        <div className="card" style={{ padding: 16 }}>
          <h3 style={{ marginTop: 0 }}>Clientes esperando resposta há mais de {d.slaMinutes} min</h3>
          {d.waitingNow.map(w => <div key={w.id} className="hist"><Link to={`/tickets/${w.id}`}>#{w.id} {w.name}</Link> <span className="sla">⏱ {fmtMin(w.minutes)}</span></div>)}
          {d.waitingNow.length === 0 && <div className="empty small">Ninguém esperando além do limite. 👍</div>}
        </div>
      </div>
    </div>
  );
}
