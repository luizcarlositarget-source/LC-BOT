import { useEffect, useState } from 'react';
import { api, Queue, User } from '../api';
import Icon from '../components/Icon';
import Modal from '../components/Modal';

type U = User & { online: boolean; queue_ids: number[] };
const ROLE = { admin: 'Administrador', supervisor: 'Supervisor', agent: 'Atendente' };

export default function Users() {
  const [rows, setRows] = useState<U[]>([]);
  const [queues, setQueues] = useState<Queue[]>([]);
  const [edit, setEdit] = useState<(Partial<U> & { password?: string }) | null>(null);
  const [err, setErr] = useState('');
  const load = () => api('/users').then(setRows);
  useEffect(() => { load(); api('/queues').then(setQueues); }, []);
  const save = async () => {
    setErr('');
    const body = { name: edit!.name, email: edit!.email, role: edit!.role, password: edit!.password || undefined, queueIds: edit!.queue_ids || [] };
    try {
      if (edit!.id) await api(`/users/${edit!.id}`, { method: 'PUT', body });
      else await api('/users', { body });
      setEdit(null); load();
    } catch (e: any) { setErr(e.message); }
  };
  const del = async (u: U) => { if (confirm(`Excluir o usuário "${u.name}"?`)) { try { await api(`/users/${u.id}`, { method: 'DELETE' }); load(); } catch (e: any) { alert(e.message); } } };
  return (
    <div className="page">
      <div className="page-head">
        <h1>Usuários</h1>
        <button className="btn primary" onClick={() => setEdit({ name: '', email: '', role: 'agent', queue_ids: [] })}><Icon name="plus" size={14} /> Novo usuário</button>
      </div>
      <div className="card">
        <table className="table">
          <thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Setores</th><th>Status</th><th style={{ width: 90 }}>Ações</th></tr></thead>
          <tbody>{rows.map(u => (
            <tr key={u.id}>
              <td>{u.name}</td><td>{u.email}</td><td>{ROLE[u.role]}</td>
              <td>{u.queue_ids.length ? queues.filter(q => u.queue_ids.includes(q.id)).map(q => <span key={q.id} className="chip" style={{ background: q.color, marginRight: 4 }}>{q.name}</span>) : <span className="muted">Todos</span>}</td>
              <td><span className="row small"><span className="dot" style={{ background: u.online ? '#16a34a' : '#94a3b8' }} />{u.online ? 'online' : 'offline'}</span></td>
              <td><button className="icon-btn" onClick={() => setEdit(u)}><Icon name="edit" /></button><button className="icon-btn" onClick={() => del(u)}><Icon name="trash" /></button></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {edit && (
        <Modal title={edit.id ? 'Editar usuário' : 'Novo usuário'} onClose={() => setEdit(null)} actions={<><button className="btn ghost" onClick={() => setEdit(null)}>Cancelar</button><button className="btn primary" onClick={save}>Salvar</button></>}>
          <div className="field"><label>Nome</label><input className="input" value={edit.name || ''} onChange={e => setEdit({ ...edit, name: e.target.value })} /></div>
          <div className="field"><label>E-mail</label><input className="input" type="email" value={edit.email || ''} onChange={e => setEdit({ ...edit, email: e.target.value })} /></div>
          <div className="field"><label>{edit.id ? 'Nova senha (deixe em branco para manter)' : 'Senha'}</label><input className="input" type="password" autoComplete="new-password" value={edit.password || ''} onChange={e => setEdit({ ...edit, password: e.target.value })} /></div>
          <div className="field"><label>Perfil</label>
            <select className="select" value={edit.role} onChange={e => setEdit({ ...edit, role: e.target.value as U['role'] })}>
              {Object.entries(ROLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="field"><label>Setores (nenhum = vê todos)</label>
            <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
              {queues.map(q => {
                const on = edit.queue_ids?.includes(q.id);
                return <button type="button" key={q.id} className={`subtab${on ? ' active' : ''}`} onClick={() => setEdit({ ...edit, queue_ids: on ? edit.queue_ids!.filter(x => x !== q.id) : [...(edit.queue_ids || []), q.id] })}>{q.name}</button>;
              })}
            </div>
          </div>
          {err && <div className="error">{err}</div>}
        </Modal>
      )}
    </div>
  );
}
