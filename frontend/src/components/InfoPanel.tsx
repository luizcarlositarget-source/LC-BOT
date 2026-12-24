import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, STATUS_LABEL, Status, Tag, Ticket } from '../api';
import { getSocket } from '../socket';
import Icon from './Icon';

interface Hist { id: number; status: Status; created_at: string; rating: number | null; user_name: string | null; queue_name: string | null }

export default function InfoPanel({ ticketId, onClose }: { ticketId: number; onClose: () => void }) {
  const nav = useNavigate();
  const [t, setT] = useState<Ticket | null>(null);
  const [hist, setHist] = useState<Hist[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [form, setForm] = useState({ name: '', email: '', notes: '' });
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api<Ticket>(`/tickets/${ticketId}`).then(x => {
      setT(x);
      setForm({ name: x.contact.name, email: x.contact.email || '', notes: x.contact.notes || '' });
      api<Hist[]>(`/contacts/${x.contact.id}/tickets`).then(h => setHist(h.filter(i => i.id !== ticketId)));
    }).catch(() => undefined);
    api<Tag[]>('/tags').then(setTags);
    const s = getSocket();
    const on = (x: Ticket) => { if (x.id === ticketId) setT(x); };
    s.on('ticket:update', on);
    return () => { s.off('ticket:update', on); };
  }, [ticketId]);
  if (!t) return <aside className="info" />;

  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); setMsg(ok); } catch (e: any) { setMsg(e.message); } };
  const toggle = (id: number) => {
    const ids = t.tags.some(x => x.id === id) ? t.tags.filter(x => x.id !== id).map(x => x.id) : [...t.tags.map(x => x.id), id];
    run(async () => setT(await api<Ticket>(`/tickets/${ticketId}/tags`, { method: 'PUT', body: { tagIds: ids } })), '');
  };
  const free = tags.filter(x => !t.tags.some(y => y.id === x.id));

  return (
    <aside className="info" aria-label="O que já sabemos">
      <div className="row"><h2 className="grow">O que já sabemos</h2><button className="icon-btn only-small" aria-label="Fechar" onClick={onClose}><Icon name="close" /></button></div>
      <dl>
        {t.collected.map((c, i) => <div key={i}><dt>{c.label}</dt><dd>{c.value}</dd></div>)}
        {!t.contact.is_group && <div><dt>WhatsApp</dt><dd>+{t.contact.number}</dd></div>}
        {t.contact.email && <div><dt>E-mail</dt><dd>{t.contact.email}</dd></div>}
        {t.contact.notes && <div><dt>Observações</dt><dd>{t.contact.notes}</dd></div>}
      </dl>
      <section>
        <h3>Tags</h3>
        <div className="chips">
          {t.tags.map(x => <button key={x.id} className="chip" style={{ background: x.color }} aria-label={`Tirar a tag ${x.name}`} onClick={() => toggle(x.id)}>{x.name} <Icon name="close" size={12} /></button>)}
          {free.length > 0 && <select className="select sm" aria-label="Adicionar tag" value="" onChange={e => toggle(Number(e.target.value))}><option value="">Adicionar tag</option>{free.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}
          {tags.length === 0 && <span className="muted">Cadastre tags em Ajustes.</span>}
        </div>
      </section>
      <section>
        <h3><label htmlFor="team-note">Nota só para a equipe</label></h3>
        <textarea id="team-note" className="textarea" placeholder="O cliente não vê" value={note} onChange={e => setNote(e.target.value)} />
        <button className="btn" disabled={!note.trim()} onClick={() => run(async () => { await api(`/tickets/${ticketId}/notes`, { body: { body: note } }); setNote(''); }, 'Nota guardada na conversa.')}>Guardar nota</button>
      </section>
      <section>
        <h3>Conversas anteriores</h3>
        {hist.length === 0 && <p className="muted">Esta é a primeira conversa.</p>}
        {hist.slice(0, 8).map(h => (
          <button key={h.id} className="hist" onClick={() => nav(`/tickets/${h.id}`)}>
            <b>{new Date(h.created_at).toLocaleDateString('pt-BR')}{h.queue_name ? `, ${h.queue_name}` : ''}</b>
            <span className="muted">{[STATUS_LABEL[h.status], h.user_name && `com ${h.user_name}`, h.rating && `nota ${h.rating}`].filter(Boolean).join(', ')}</span>
          </button>
        ))}
      </section>
      <details>
        <summary>Editar contato</summary>
        <div className="field"><label htmlFor="cn">Nome</label><input id="cn" className="input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
        <div className="field"><label htmlFor="ce">E-mail</label><input id="ce" className="input" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></div>
        <div className="field"><label htmlFor="co">Observações</label><textarea id="co" className="textarea" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></div>
        <button className="btn" onClick={() => run(async () => { await api(`/contacts/${t.contact.id}`, { method: 'PUT', body: form }); setT({ ...t, contact: { ...t.contact, ...form } }); }, 'Contato salvo.')}>Salvar contato</button>
      </details>
      {msg && <p role="status" className="ok">{msg}</p>}
    </aside>
  );
}
