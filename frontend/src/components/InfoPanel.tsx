import { useEffect, useState } from 'react';
import { api, STATUS_LABEL, Status, Ticket } from '../api';
import Avatar from './Avatar';
import { useNavigate } from 'react-router-dom';
import { getSocket } from '../socket';

interface Hist { id: number; status: Status; created_at: string; closed_at: string | null; rating: number | null; user_name: string | null; queue_name: string | null }

export default function InfoPanel({ ticketId }: { ticketId: number }) {
  const nav = useNavigate();
  const [t, setT] = useState<Ticket | null>(null);
  const [hist, setHist] = useState<Hist[]>([]);
  const [form, setForm] = useState({ name: '', email: '', notes: '' });
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api<Ticket>(`/tickets/${ticketId}`).then(x => {
      setT(x);
      setForm({ name: x.contact.name, email: x.contact.email || '', notes: x.contact.notes || '' });
      api<Hist[]>(`/contacts/${x.contact.id}/tickets`).then(setHist);
    });
    const s = getSocket();
    const on = (x: Ticket) => {
      if (x.id !== ticketId) return;
      setT(x);
      api<Hist[]>(`/contacts/${x.contact.id}/tickets`).then(setHist);
    };
    s.on('ticket:update', on);
    return () => { s.off('ticket:update', on); };
  }, [ticketId]);

  if (!t) return <aside className="info" />;
  const save = async () => {
    await api(`/contacts/${t.contact.id}`, { method: 'PUT', body: form });
    setSaved(true); setTimeout(() => setSaved(false), 1500);
  };
  const ratings = hist.filter(h => h.rating);
  return (
    <aside className="info">
      <div style={{ textAlign: 'center' }}>
        <div style={{ display: 'inline-block' }}><Avatar name={t.contact.name} url={t.contact.avatar_url} size={64} /></div>
        <div style={{ fontWeight: 700, marginTop: 8 }}>{t.contact.name}</div>
        <div className="muted small">{t.contact.is_group ? 'Grupo' : `+${t.contact.number}`}</div>
        {t.whatsapp && <div className="muted small">via {t.whatsapp.name}</div>}
      </div>
      <h3>Dados do contato</h3>
      <div className="field"><label>Nome</label><input className="input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
      <div className="field"><label>E-mail</label><input className="input" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></div>
      <div className="field"><label>Observações</label><textarea className="textarea" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} placeholder="Ex.: prefere ser atendido à tarde" /></div>
      <button className="btn sm" onClick={save}>{saved ? 'Salvo ✓' : 'Salvar contato'}</button>

      {ratings.length > 0 && <>
        <h3>Avaliações</h3>
        <div>{'★'.repeat(Math.round(ratings.reduce((a, h) => a + (h.rating || 0), 0) / ratings.length))} <span className="muted small">média de {ratings.length} avaliação(ões)</span></div>
      </>}

      <h3>Atendimentos anteriores</h3>
      {hist.map(h => (
        <div key={h.id} className="hist" style={{ cursor: 'pointer', fontWeight: h.id === ticketId ? 700 : 400 }} onClick={() => nav(`/tickets/${h.id}`)}>
          #{h.id} · {STATUS_LABEL[h.status]} {h.rating ? `· ${'★'.repeat(h.rating)}` : ''}
          <div className="muted small">{new Date(h.created_at).toLocaleDateString('pt-BR')} · {h.queue_name || 'sem setor'} · {h.user_name || 'sem atendente'}</div>
        </div>
      ))}
    </aside>
  );
}
