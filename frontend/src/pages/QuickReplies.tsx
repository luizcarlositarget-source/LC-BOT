import { useEffect, useRef, useState } from 'react';
import { api, Queue } from '../api';
import Icon from '../components/Icon';
import Modal from '../components/Modal';

interface QR { id: number; shortcut: string; content: string; queue_id: number | null; queue_name: string | null }

export default function QuickReplies() {
  const [rows, setRows] = useState<QR[]>([]);
  const [queues, setQueues] = useState<Queue[]>([]);
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Partial<QR> | null>(null);
  const [err, setErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const load = () => api('/quick-replies').then(setRows);
  useEffect(() => { load(); api('/queues').then(setQueues); }, []);
  const save = async () => {
    setErr('');
    try {
      if (edit!.id) await api(`/quick-replies/${edit!.id}`, { method: 'PUT', body: edit });
      else await api('/quick-replies', { body: edit });
      setEdit(null); load();
    } catch (e: any) { setErr(e.message); }
  };
  const del = async (r: QR) => { if (confirm(`Excluir "/${r.shortcut}"?`)) { await api(`/quick-replies/${r.id}`, { method: 'DELETE' }); load(); } };
  const exportJson = () => {
    const blob = new Blob([JSON.stringify(rows.map(r => ({ shortcut: r.shortcut, content: r.content })), null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'respostas-rapidas.json'; a.click();
  };
  const importJson = async (f: File) => {
    try { await api('/quick-replies/import', { body: JSON.parse(await f.text()) }); load(); } catch { alert('Arquivo inválido. Use o formato exportado pelo LC BOT.'); }
  };
  const list = rows.filter(r => (r.shortcut + r.content).toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="page">
      <div className="page-head">
        <h1>Respostas rápidas</h1>
        <div className="row">
          <input className="input" style={{ width: 220 }} placeholder="Pesquisar" value={q} onChange={e => setQ(e.target.value)} />
          <button className="btn" onClick={exportJson}><Icon name="download" size={14} /> Exportar</button>
          <button className="btn" onClick={() => fileRef.current?.click()}><Icon name="upload" size={14} /> Importar</button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={e => e.target.files?.[0] && importJson(e.target.files[0])} />
          <button className="btn primary" onClick={() => setEdit({ shortcut: '', content: '' })}><Icon name="plus" size={14} /> Adicionar</button>
        </div>
      </div>
      <p className="muted">No chat, digite <strong>/</strong> seguido do atalho ou de parte do texto para inserir a resposta.</p>
      <div className="card">
        <table className="table">
          <thead><tr><th>Atalho</th><th>Conteúdo</th><th>Setor</th><th style={{ width: 90 }}>Ações</th></tr></thead>
          <tbody>{list.map(r => (
            <tr key={r.id}>
              <td><strong>/{r.shortcut}</strong></td>
              <td style={{ maxWidth: 520, whiteSpace: 'pre-wrap' }}>{r.content}</td>
              <td>{r.queue_name || <span className="muted">Todos</span>}</td>
              <td><button className="icon-btn" onClick={() => setEdit(r)}><Icon name="edit" /></button><button className="icon-btn" onClick={() => del(r)}><Icon name="trash" /></button></td>
            </tr>
          ))}</tbody>
        </table>
        {list.length === 0 && <div className="empty">Nenhuma resposta cadastrada.</div>}
      </div>
      {edit && (
        <Modal title={edit.id ? 'Editar resposta' : 'Nova resposta'} onClose={() => setEdit(null)} actions={<><button className="btn ghost" onClick={() => setEdit(null)}>Cancelar</button><button className="btn primary" onClick={save}>Salvar</button></>}>
          <div className="field"><label>Atalho</label><input className="input" placeholder="ex.: boas-vindas" value={edit.shortcut || ''} onChange={e => setEdit({ ...edit, shortcut: e.target.value.replace(/\s/g, '-') })} /></div>
          <div className="field"><label>Conteúdo</label><textarea className="textarea" rows={6} value={edit.content || ''} onChange={e => setEdit({ ...edit, content: e.target.value })} /></div>
          <div className="field"><label>Setor</label>
            <select className="select" value={edit.queue_id || ''} onChange={e => setEdit({ ...edit, queue_id: e.target.value ? Number(e.target.value) : null })}>
              <option value="">Todos os setores</option>{queues.map(q => <option key={q.id} value={q.id}>{q.name}</option>)}
            </select>
          </div>
          {err && <div className="error">{err}</div>}
        </Modal>
      )}
    </div>
  );
}
