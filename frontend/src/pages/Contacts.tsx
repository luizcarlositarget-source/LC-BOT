import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, Contact, Tag, Ticket } from '../api';
import Avatar from '../components/Avatar';
import Icon from '../components/Icon';
import Modal from '../components/Modal';

export default function Contacts() {
  const nav = useNavigate();
  const [rows, setRows] = useState<Contact[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [tagId, setTagId] = useState('');
  const [tags, setTags] = useState<Tag[]>([]);
  const [edit, setEdit] = useState<Partial<Contact> & { tagIds?: number[] } | null>(null);
  const [err, setErr] = useState('');

  const load = () => api(`/contacts?search=${encodeURIComponent(search)}&page=${page}${tagId ? `&tagId=${tagId}` : ''}`).then(r => { setRows(r.rows); setTotal(r.total); });
  useEffect(() => { load(); }, [search, page, tagId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { api('/tags').then(setTags); }, []);

  const save = async () => {
    setErr('');
    try {
      if (edit!.id) await api(`/contacts/${edit!.id}`, { method: 'PUT', body: { name: edit!.name, email: edit!.email, tagIds: edit!.tagIds } });
      else await api('/contacts', { body: { name: edit!.name, number: edit!.number, email: edit!.email, tagIds: edit!.tagIds } });
      setEdit(null); load();
    } catch (e: any) { setErr(e.message); }
  };
  const talk = async (c: Contact) => {
    try { const t = await api<Ticket>(`/contacts/${c.id}/ticket`, { body: {} }); nav(`/tickets/${t.id}`); } catch (e: any) { alert(e.message); }
  };
  const exportCsv = () => {
    const lines = [['Nome', 'Número', 'E-mail', 'Tags'], ...rows.map(c => [c.name, c.number, c.email || '', (c.tags || []).map(t => t.name).join('|')])];
    const blob = new Blob([lines.map(l => l.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'contatos.csv'; a.click();
  };

  return (
    <div className="page">
      <div className="page-head">
        <h1>Contatos <span className="muted small">({total})</span></h1>
        <div className="row">
          <input className="input" style={{ width: 240 }} placeholder="Buscar nome, número ou e-mail" value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} />
          <select className="select" style={{ width: 160 }} value={tagId} onChange={e => { setTagId(e.target.value); setPage(1); }}>
            <option value="">Todas as tags</option>
            {tags.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <button className="btn" onClick={exportCsv}><Icon name="download" size={14} /> Exportar</button>
          <button className="btn primary" onClick={() => setEdit({ name: '', number: '', email: '', tagIds: [] })}><Icon name="plus" size={14} /> Adicionar</button>
        </div>
      </div>
      <div className="card" style={{ overflowX: 'auto' }}>
        <table className="table">
          <thead><tr><th /><th>Nome</th><th>Número</th><th>Último atendente</th><th>E-mail</th><th>Tags</th><th style={{ width: 90 }}>Ações</th></tr></thead>
          <tbody>
            {rows.map(c => (
              <tr key={c.id}>
                <td style={{ width: 50 }}><Avatar name={c.name} url={c.avatar_url} size={32} /></td>
                <td>{c.name}{c.is_group && <span className="chip outline" style={{ marginLeft: 6 }}>grupo</span>}</td>
                <td>{c.is_group ? '—' : `+${c.number}`}</td>
                <td>{c.last_agent || <span className="muted">—</span>}</td>
                <td>{c.email || <span className="muted">—</span>}</td>
                <td>{(c.tags || []).map(t => <span key={t.id} className="chip" style={{ background: t.color, marginRight: 4 }}>{t.name}</span>)}</td>
                <td>
                  <button className="icon-btn" title="Abrir conversa" onClick={() => talk(c)}><Icon name="chat" /></button>
                  <button className="icon-btn" title="Editar" onClick={() => setEdit({ ...c, tagIds: (c.tags || []).map(t => t.id) })}><Icon name="edit" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <div className="empty">Nenhum contato.</div>}
      </div>
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
        <button className="btn sm" disabled={page === 1} onClick={() => setPage(p => p - 1)}>Anterior</button>
        <span className="small muted">Página {page} de {Math.max(1, Math.ceil(total / 50))}</span>
        <button className="btn sm" disabled={page * 50 >= total} onClick={() => setPage(p => p + 1)}>Próxima</button>
      </div>

      {edit && (
        <Modal title={edit.id ? 'Editar contato' : 'Novo contato'} onClose={() => setEdit(null)} actions={<><button className="btn ghost" onClick={() => setEdit(null)}>Cancelar</button><button className="btn primary" onClick={save}>Salvar</button></>}>
          <div className="field"><label>Nome</label><input className="input" value={edit.name || ''} onChange={e => setEdit({ ...edit, name: e.target.value })} /></div>
          {!edit.id && <div className="field"><label>Número com DDI e DDD</label><input className="input" placeholder="5585999999999" value={edit.number || ''} onChange={e => setEdit({ ...edit, number: e.target.value })} /></div>}
          <div className="field"><label>E-mail</label><input className="input" value={edit.email || ''} onChange={e => setEdit({ ...edit, email: e.target.value })} /></div>
          <div className="field"><label>Tags</label>
            <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
              {tags.map(t => {
                const on = edit.tagIds?.includes(t.id);
                return <button type="button" key={t.id} className="chip" style={on ? { background: t.color, border: 0, cursor: 'pointer' } : { background: 'transparent', color: 'var(--muted)', border: `1px dashed ${t.color}`, cursor: 'pointer' }}
                  onClick={() => setEdit({ ...edit, tagIds: on ? edit.tagIds!.filter(x => x !== t.id) : [...(edit.tagIds || []), t.id] })}>{t.name}</button>;
              })}
            </div>
          </div>
          {err && <div className="error">{err}</div>}
        </Modal>
      )}
    </div>
  );
}
