import { useEffect, useMemo, useRef, useState } from 'react';
import { api, mediaUrl, Message, Queue, STATUS_LABEL, Tag, Ticket, User } from '../api';
import { useAuth } from '../auth';
import { getSocket } from '../socket';
import Avatar from './Avatar';
import Icon from './Icon';
import Modal from './Modal';

interface QuickReply { id: number; shortcut: string; content: string }

const ACK = ['🕓', '✓', '✓✓', '✓✓', '✓✓'];

function Media({ m }: { m: Message }) {
  if (!m.media_url) return null;
  const src = mediaUrl(m.media_url);
  const t = m.media_type || '';
  if (t.startsWith('image') || t === 'sticker') return <img src={src} alt="imagem" />;
  if (t.startsWith('video')) return <video src={src} controls />;
  if (t.startsWith('audio')) return <audio src={src} controls />;
  return <a href={src} target="_blank" rel="noreferrer"><Icon name="download" size={14} /> Abrir arquivo</a>;
}

export default function ChatPanel({ ticketId, onBack, onToggleInfo }: { ticketId: number; onBack: () => void; onToggleInfo: () => void }) {
  const { user } = useAuth();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [msgs, setMsgs] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [noteMode, setNoteMode] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [replies, setReplies] = useState<QuickReply[]>([]);
  const [sel, setSel] = useState(0);
  const [allTags, setAllTags] = useState<Tag[]>([]);
  const [showTransfer, setShowTransfer] = useState(false);
  const [history, setHistory] = useState(false);
  const [err, setErr] = useState('');
  const [sending, setSending] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api<Ticket>(`/tickets/${ticketId}`).then(setTicket).catch(e => setErr(e.message));
    api<Tag[]>('/tags').then(setAllTags);
    api<QuickReply[]>('/quick-replies').then(setReplies);
    api(`/tickets/${ticketId}/read`, { body: {} }).catch(() => undefined);
    const s = getSocket();
    s.emit('ticket:join', ticketId);
    const onMsg = (m: Message) => {
      if (m.ticket_id !== ticketId) return;
      setMsgs(prev => prev.some(x => x.id === m.id) ? prev : [...prev, m]);
      if (m.sender === 'contact') api(`/tickets/${ticketId}/read`, { body: {} }).catch(() => undefined);
    };
    const onTicket = (t: Ticket) => { if (t.id === ticketId) setTicket(t); };
    const onAck = (a: { id: number; ack: number }) => setMsgs(prev => prev.map(m => m.id === a.id ? { ...m, ack: a.ack } : m));
    s.on('message:new', onMsg); s.on('ticket:update', onTicket); s.on('message:ack', onAck);
    return () => { s.emit('ticket:leave', ticketId); s.off('message:new', onMsg); s.off('ticket:update', onTicket); s.off('message:ack', onAck); };
  }, [ticketId]);

  useEffect(() => { api<Message[]>(`/tickets/${ticketId}/messages${history ? '?history=true' : ''}`).then(setMsgs); }, [ticketId, history]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs.length]);

  const slash = text.startsWith('/') && !text.includes('\n') ? text.slice(1).toLowerCase() : null;
  const matches = useMemo(() => slash === null ? [] :
    replies.filter(r => r.shortcut.toLowerCase().includes(slash) || r.content.toLowerCase().includes(slash)).slice(0, 8), [slash, replies]);

  const act = async (path: string, body: unknown = {}) => {
    setErr('');
    try { setTicket(await api<Ticket>(`/tickets/${ticketId}/${path}`, { body })); } catch (e: any) { setErr(e.message); }
  };

  const send = async () => {
    if (sending || (!text.trim() && !file)) return;
    setErr(''); setSending(true);
    try {
      if (noteMode) {
        await api(`/tickets/${ticketId}/notes`, { body: { body: text } });
      } else {
        const fd = new FormData();
        fd.append('body', text);
        if (file) fd.append('file', file);
        await api(`/tickets/${ticketId}/messages`, { form: fd });
      }
      setText(''); setFile(null);
    } catch (e: any) { setErr(e.message); } finally { setSending(false); }
  };

  const toggleTag = (tag: Tag) => {
    if (!ticket) return;
    const ids = ticket.tags.some(t => t.id === tag.id) ? ticket.tags.filter(t => t.id !== tag.id).map(t => t.id) : [...ticket.tags.map(t => t.id), tag.id];
    api<Ticket>(`/tickets/${ticketId}/tags`, { method: 'PUT', body: { tagIds: ids } }).then(setTicket);
  };

  if (!ticket) return <section className="chat"><div className="empty">{err || 'Carregando…'}</div></section>;

  const mine = ticket.user?.id === user!.id;
  const canWrite = ticket.status === 'open' && (mine || user!.role !== 'agent') || noteMode;
  let lastDay = '';

  return (
    <section className="chat">
      <div className="chat-head">
        <button className="icon-btn" onClick={onBack} title="Voltar"><Icon name="back" /></button>
        <Avatar name={ticket.contact.name} url={ticket.contact.avatar_url} />
        <div className="grow">
          <div style={{ fontWeight: 700 }}>{ticket.contact.name} <span className="muted small">#{ticket.id}</span></div>
          <div className="small muted">
            {STATUS_LABEL[ticket.status]}{ticket.queue ? ` · ${ticket.queue.name}` : ''}{ticket.user ? ` · ${ticket.user.name}` : ' · sem atendente'}
          </div>
        </div>
        {(ticket.status === 'pending' || ticket.status === 'bot' || (ticket.status === 'open' && !mine)) && (
          <button className="btn primary sm" onClick={() => act('accept')}><Icon name="check" size={14} /> {ticket.status === 'open' ? 'Assumir' : 'Aceitar'}</button>
        )}
        {ticket.status !== 'closed' && <>
          <button className="btn sm" onClick={() => setShowTransfer(true)} title="Transferir"><Icon name="swap" size={14} /> Transferir</button>
          {ticket.status !== 'paused' && <button className="btn sm" onClick={() => act('pause')} title="Pausar"><Icon name="pause" size={14} /> Pausar</button>}
          <button className="btn sm" onClick={() => act('close')} title="Resolver"><Icon name="check" size={14} /> Resolver</button>
        </>}
        {ticket.status === 'closed' && <button className="btn sm" onClick={() => act('reopen')}><Icon name="undo" size={14} /> Reabrir</button>}
        <button className={`icon-btn`} title={history ? 'Mostrar só este atendimento' : 'Mostrar histórico completo do contato'} onClick={() => setHistory(h => !h)} style={history ? { color: 'var(--primary)' } : undefined}><Icon name="history" /></button>
        <button className="icon-btn" title="Detalhes do contato" onClick={onToggleInfo}><Icon name="info" /></button>
      </div>
      <div className="chat-tags">
        <span className="small muted">Tags:</span>
        {allTags.map(t => {
          const on = ticket.tags.some(x => x.id === t.id);
          return <button key={t.id} className="chip" onClick={() => toggleTag(t)} style={on ? { background: t.color, border: 0, cursor: 'pointer' } : { background: 'transparent', color: 'var(--muted)', border: `1px dashed ${t.color}`, cursor: 'pointer' }}>{t.name}</button>;
        })}
        {allTags.length === 0 && <span className="small muted">cadastre tags na tela de Tags</span>}
      </div>
      <div className="msgs">
        {msgs.map(m => {
          const day = new Date(m.created_at).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });
          const showDay = day !== lastDay; lastDay = day;
          const cls = m.is_note ? (m.sender === 'system' ? 'bubble system' : 'bubble note') : m.sender === 'system' && !m.from_me ? 'bubble system' : m.from_me ? 'bubble out' : 'bubble';
          return (
            <div key={m.id} style={{ display: 'contents' }}>
              {showDay && <div className="day">{day}</div>}
              <div className={cls}>
                {m.is_note && m.sender !== 'system' && <div className="who">📝 Nota interna · {m.user_name}</div>}
                {!m.is_note && m.from_me && <div className="who">{m.sender === 'agent' ? m.user_name : m.sender === 'bot' ? 'Bot' : 'Sistema'}</div>}
                {history && m.ticket_id !== ticketId && <div className="small muted">atendimento #{m.ticket_id}</div>}
                <Media m={m} />
                {m.body}
                <div className="time">{new Date(m.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} {m.from_me && !m.is_note ? ACK[m.ack] || '' : ''}</div>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      {err && <div className="error" style={{ padding: '0 14px' }}>{err}</div>}
      {canWrite ? (
        <div className={`composer${noteMode ? ' note-mode' : ''}`}>
          {matches.length > 0 && (
            <div className="qr-pop">
              {matches.map((r, i) => (
                <div key={r.id} className={i === sel ? 'sel' : ''} onMouseDown={e => { e.preventDefault(); setText(r.content); }}>
                  <strong>/{r.shortcut}</strong> <span className="muted small">{r.content.slice(0, 90)}</span>
                </div>
              ))}
            </div>
          )}
          {file && <div className="small" style={{ marginBottom: 6 }}>📎 {file.name} <button className="btn ghost sm" onClick={() => setFile(null)}>remover</button></div>}
          <div className="composer-bar">
            <button className="icon-btn" title="Anexar arquivo" disabled={noteMode} onClick={() => fileRef.current?.click()}><Icon name="clip" /></button>
            <input ref={fileRef} type="file" hidden onChange={e => setFile(e.target.files?.[0] || null)} />
            <button className="icon-btn" title={noteMode ? 'Voltar para mensagem ao cliente' : 'Escrever nota interna (o cliente não vê)'} onClick={() => setNoteMode(n => !n)} style={noteMode ? { color: 'var(--accent)' } : undefined}><Icon name="note" /></button>
            <textarea
              rows={1} value={text}
              placeholder={noteMode ? 'Nota interna, só a equipe vê' : 'Digite uma mensagem. Use / para respostas rápidas'}
              onChange={e => { setText(e.target.value); setSel(0); }}
              onKeyDown={e => {
                if (matches.length) {
                  if (e.key === 'ArrowDown') { e.preventDefault(); setSel(s => Math.min(s + 1, matches.length - 1)); return; }
                  if (e.key === 'ArrowUp') { e.preventDefault(); setSel(s => Math.max(s - 1, 0)); return; }
                  if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); setText(matches[sel].content); return; }
                }
                if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
              }}
            />
            <button className="btn primary" onClick={send} disabled={sending} title="Enviar"><Icon name="send" /></button>
          </div>
        </div>
      ) : (
        <div className="locked">
          {ticket.status === 'closed' ? 'Atendimento resolvido. Reabra para enviar mensagens.' : 'Aceite este atendimento para responder.'}
          {' '}<button className="btn ghost sm" onClick={() => setNoteMode(true)}>Escrever nota interna</button>
        </div>
      )}
      {showTransfer && <TransferModal ticket={ticket} onClose={() => setShowTransfer(false)} onDone={t => { setTicket(t); setShowTransfer(false); }} />}
    </section>
  );
}

function TransferModal({ ticket, onClose, onDone }: { ticket: Ticket; onClose: () => void; onDone: (t: Ticket) => void }) {
  const [queues, setQueues] = useState<Queue[]>([]);
  const [users, setUsers] = useState<(User & { online: boolean; queue_ids: number[] })[]>([]);
  const [queueId, setQueueId] = useState<number | ''>(ticket.queue?.id || '');
  const [userId, setUserId] = useState<number | ''>('');
  const [err, setErr] = useState('');
  useEffect(() => { api('/queues').then(setQueues); api('/users').then(setUsers); }, []);
  const visible = users.filter(u => !queueId || u.queue_ids.length === 0 || u.queue_ids.includes(Number(queueId)));
  const go = async () => {
    try { onDone(await api<Ticket>(`/tickets/${ticket.id}/transfer`, { body: { queueId: queueId || null, userId: userId || null } })); } catch (e: any) { setErr(e.message); }
  };
  return (
    <Modal title="Transferir atendimento" onClose={onClose} actions={<><button className="btn ghost" onClick={onClose}>Cancelar</button><button className="btn primary" onClick={go}>Transferir</button></>}>
      <div className="field"><label>Setor</label>
        <select className="select" value={queueId} onChange={e => { setQueueId(e.target.value ? Number(e.target.value) : ''); setUserId(''); }}>
          <option value="">Manter setor atual</option>
          {queues.map(q => <option key={q.id} value={q.id}>{q.name}</option>)}
        </select>
      </div>
      <div className="field"><label>Atendente (opcional)</label>
        <select className="select" value={userId} onChange={e => setUserId(e.target.value ? Number(e.target.value) : '')}>
          <option value="">Deixar na fila do setor</option>
          {visible.map(u => <option key={u.id} value={u.id}>{u.name}{u.online ? ' • online' : ''}</option>)}
        </select>
      </div>
      {err && <div className="error">{err}</div>}
    </Modal>
  );
}
