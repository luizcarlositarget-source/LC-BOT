import { useEffect, useState } from 'react';
import { api, Tag } from '../api';
import Icon from '../components/Icon';
import Modal from '../components/Modal';

export default function Tags() {
  const [rows, setRows] = useState<Tag[]>([]);
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Partial<Tag> | null>(null);
  const [err, setErr] = useState('');
  const load = () => api('/tags').then(setRows);
  useEffect(() => { load(); }, []);
  const save = async () => {
    setErr('');
    try {
      if (edit!.id) await api(`/tags/${edit!.id}`, { method: 'PUT', body: edit });
      else await api('/tags', { body: edit });
      setEdit(null); load();
    } catch (e: any) { setErr(e.message); }
  };
  const del = async (t: Tag) => { if (confirm(`Excluir a tag "${t.name}"?`)) { await api(`/tags/${t.id}`, { method: 'DELETE' }); load(); } };
  const list = rows.filter(r => r.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="page">
      <div className="page-head">
        <h1>Tags</h1>
        <div className="row">
          <input className="input" style={{ width: 220 }} placeholder="Pesquisar" value={q} onChange={e => setQ(e.target.value)} />
          <button className="btn primary" onClick={() => setEdit({ name: '', color: '#6366f1' })}><Icon name="plus" size={14} /> Nova tag</button>
        </div>
      </div>
      <div className="card">
        <table className="table">
          <thead><tr><th>Nome</th><th>Contatos</th><th style={{ width: 90 }}>Ações</th></tr></thead>
          <tbody>{list.map(t => (
            <tr key={t.id}>
              <td><span className="chip" style={{ background: t.color }}>{t.name}</span></td>
              <td>{t.contacts}</td>
              <td><button className="icon-btn" onClick={() => setEdit(t)}><Icon name="edit" /></button><button className="icon-btn" onClick={() => del(t)}><Icon name="trash" /></button></td>
            </tr>
          ))}</tbody>
        </table>
        {list.length === 0 && <div className="empty">Nenhuma tag.</div>}
      </div>
      {edit && (
        <Modal title={edit.id ? 'Editar tag' : 'Nova tag'} onClose={() => setEdit(null)} actions={<><button className="btn ghost" onClick={() => setEdit(null)}>Cancelar</button><button className="btn primary" onClick={save}>Salvar</button></>}>
          <div className="row">
            <div className="field grow"><label>Nome</label><input className="input" value={edit.name || ''} onChange={e => setEdit({ ...edit, name: e.target.value })} /></div>
            <div className="field"><label>Cor</label><input type="color" value={edit.color || '#6366f1'} onChange={e => setEdit({ ...edit, color: e.target.value })} style={{ height: 38, width: 56, border: 0, background: 'none' }} /></div>
          </div>
          {err && <div className="error">{err}</div>}
        </Modal>
      )}
    </div>
  );
}
