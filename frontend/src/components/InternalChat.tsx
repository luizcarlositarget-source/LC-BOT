import { useEffect, useRef, useState } from 'react';
import { api, fmtTime, User } from '../api';
import { useAuth } from '../auth';
import { getSocket } from '../socket';
import Icon from './Icon';

interface IMsg { id: number; from_user_id: number; to_user_id: number | null; from_name: string; body: string; created_at: string }

export default function InternalChat({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const [msgs, setMsgs] = useState<IMsg[]>([]);
  const [users, setUsers] = useState<(User & { online: boolean })[]>([]);
  const [to, setTo] = useState<number | ''>('');
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api<IMsg[]>('/internal-chat').then(r => setMsgs(r.reverse()));
    api('/users').then(setUsers);
    const s = getSocket();
    const on = (m: IMsg) => setMsgs(prev => prev.some(x => x.id === m.id) ? prev : [...prev, m]);
    s.on('internal:new', on);
    return () => { s.off('internal:new', on); };
  }, []);
  useEffect(() => end.current?.scrollIntoView(), [msgs]);

  const send = async () => {
    if (!text.trim()) return;
    const m = await api<IMsg>('/internal-chat', { body: { body: text, toUserId: to || null } });
    setMsgs(prev => prev.some(x => x.id === m.id) ? prev : [...prev, m]);
    setText('');
  };

  return (
    <div className="drawer">
      <div className="drawer-head"><strong>Chat da equipe</strong><button className="icon-btn" aria-label="Fechar" onClick={onClose}><Icon name="close" /></button></div>
      <div className="msgs" style={{ padding: 12 }}>
        {msgs.length === 0 && <div className="empty">Nenhuma mensagem ainda.</div>}
        {msgs.map(m => (
          <div key={m.id} className={`bubble${m.from_user_id === user!.id ? ' out' : ''}`}>
            <div className="who">{m.from_name}{m.to_user_id ? ' (privado)' : ''}</div>
            {m.body}
            <div className="time">{fmtTime(m.created_at)}</div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <div className="composer">
        <select className="select" style={{ marginBottom: 6 }} value={to} onChange={e => setTo(e.target.value ? Number(e.target.value) : '')}>
          <option value="">Todos da equipe</option>
          {users.filter(u => u.id !== user!.id).map(u => <option key={u.id} value={u.id}>{u.name}{u.online ? ' (disponível)' : ''}</option>)}
        </select>
        <div className="composer-bar">
          <textarea rows={1} value={text} placeholder="Mensagem para a equipe" onChange={e => setText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
          <button className="send" aria-label="Enviar" onClick={send}><Icon name="send" /></button>
        </div>
      </div>
    </div>
  );
}
