import { useEffect, useState } from 'react';
import { api, Queue } from '../api';
import Icon from '../components/Icon';
import Modal from '../components/Modal';

export default function Queues() {
  const [rows, setRows] = useState<Queue[]>([]);
  const [edit, setEdit] = useState<Partial<Queue> | null>(null);
  const [err, setErr] = useState('');
  const load = () => api('/queues').then(setRows);
  useEffect(() => { load(); }, []);
  const save = async () => {
    setErr('');
    try {
      if (edit!.id) await api(`/queues/${edit!.id}`, { method: 'PUT', body: edit });
      else await api('/queues', { body: edit });
      setEdit(null); load();
    } catch (e: any) { setErr(e.message); }
  };
  const del = async (q: Queue) => { if (confirm(`Excluir o setor "${q.name}"?`)) { await api(`/queues/${q.id}`, { method: 'DELETE' }); load(); } };
  return (
    <div className="page">
      <div className="page-head">
        <h1>Setores</h1>
        <button className="btn primary" onClick={() => setEdit({ name: '', color: '#0f766e', bot_order: rows.length + 1 })}><Icon name="plus" size={14} /> Novo setor</button>
      </div>
      <p className="muted">Os setores aparecem como opções numeradas no menu do bot, na ordem abaixo. Com um único setor, o bot pula o menu.</p>
      <div className="card">
        <table className="table">
          <thead><tr><th>Opção no bot</th><th>Setor</th><th style={{ width: 90 }}>Ações</th></tr></thead>
          <tbody>{rows.map((q, i) => (
            <tr key={q.id}>
              <td>{i + 1}</td>
              <td><span className="chip" style={{ background: q.color }}>{q.name}</span></td>
              <td><button className="icon-btn" onClick={() => setEdit(q)}><Icon name="edit" /></button><button className="icon-btn" onClick={() => del(q)}><Icon name="trash" /></button></td>
            </tr>
          ))}</tbody>
        </table>
        {rows.length === 0 && <div className="empty">Sem setores: as conversas vão direto para "Aguardando", sem menu.</div>}
      </div>
      {edit && (
        <Modal title={edit.id ? 'Editar setor' : 'Novo setor'} onClose={() => setEdit(null)} actions={<><button className="btn ghost" onClick={() => setEdit(null)}>Cancelar</button><button className="btn primary" onClick={save}>Salvar</button></>}>
          <div className="row">
            <div className="field grow"><label>Nome</label><input className="input" value={edit.name || ''} onChange={e => setEdit({ ...edit, name: e.target.value })} /></div>
            <div className="field"><label>Ordem</label><input className="input" type="number" style={{ width: 80 }} value={edit.bot_order ?? 0} onChange={e => setEdit({ ...edit, bot_order: Number(e.target.value) })} /></div>
            <div className="field"><label>Cor</label><input type="color" value={edit.color || '#0f766e'} onChange={e => setEdit({ ...edit, color: e.target.value })} style={{ height: 38, width: 56, border: 0, background: 'none' }} /></div>
          </div>
          {err && <div className="error">{err}</div>}
        </Modal>
      )}
    </div>
  );
}
