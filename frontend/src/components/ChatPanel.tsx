import { useEffect, useMemo, useRef, useState } from 'react';
import { api, mediaUrl, Message, Queue, STATUS_LABEL, Ticket, User } from '../api';
import { useAuth } from '../auth';
import { getSocket } from '../socket';
import Icon from './Icon';
import Modal from './Modal';

interface QuickReply { id: number; shortcut: string; content: string }

const ACK: Record<number, string> = { [-2]: 'não foi entregue', [-1]: 'sai quando o WhatsApp voltar', 0: 'enviando', 1: 'enviando', 2: 'enviada', 3: 'entregue', 4: 'lida', 5: 'ouvida' };
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`; // randomUUID não existe em http na rede local

function Media({ m }: { m: Message }) {
  if (!m.media_url) return null;
  const src = mediaUrl(m.media_url);
  const t = m.media_type || '';
  if (t.startsWith('image') || t === 'sticker') return <img src={src} alt="imagem" />;
  if (t.startsWith('video')) return <video src={src} controls />;
  if (t.startsWith('audio')) return <audio src={src} controls />;
  return <a href={src} target="_blank" rel="noreferrer"><Icon name="download" size={14} /> Abrir arquivo</a>;
}

export default function ChatPanel({ ticketId, infoOpen, onBack, onToggleInfo }: { ticketId: number; infoOpen: boolean; onBack: () => void; onToggleInfo: () => void }) {
  const { user } = useAuth();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [msgs, setMsgs] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [replies, setReplies] = useState<QuickReply[]>([]);
  const [sel, setSel] = useState(0);
  const [tips, setTips] = useState<QuickReply[]>([]);
  const [snooze, setSnooze] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
  const [history, setHistory] = useState(false);
  const [err, setErr] = useState('');
  const [sending, setSending] = useState(false);
  const [gone, setGone] = useState(false);
  // Repetir o mesmo envio depois de uma queda usa o mesmo id e não duplica; mudar o texto troca o id
  const sendId = useRef(newId());
  useEffect(() => { sendId.current = newId(); }, [text, file]);
  const end = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const load = () => api<Ticket>(`/tickets/${ticketId}`).then(setTicket).catch(e => setErr(e.message));
    load();
    api<QuickReply[]>('/quick-replies').then(setReplies);
    api(`/tickets/${ticketId}/read`, { body: {} }).catch(() => undefined);
    const s = getSocket();
    const onMsg = (m: Message) => {
      if (m.ticket_id !== ticketId) return;
      setMsgs(prev => prev.some(x => x.id === m.id) ? prev : [...prev, m]);
      if (m.sender === 'contact') api(`/tickets/${ticketId}/read`, { body: {} }).catch(() => undefined);
    };
    const onTicket = (t: Ticket) => { if (t.id === ticketId) { setTicket(t); setGone(false); } };
    const onAck = (a: { id: number; ack: number }) => setMsgs(prev => prev.map(m => m.id === a.id ? { ...m, ack: a.ack } : m));
    const onGone = (t: { id: number }) => { if (t.id === ticketId) setGone(true); };
    s.on('connect', load); s.on('ticket:gone', onGone);
    s.on('message:new', onMsg); s.on('ticket:update', onTicket); s.on('message:ack', onAck);
    return () => { s.off('connect', load); s.off('ticket:gone', onGone); s.off('message:new', onMsg); s.off('ticket:update', onTicket); s.off('message:ack', onAck); };
  }, [ticketId]);

  useEffect(() => {
    let live = true;
    const load = () => api<Message[]>(`/tickets/${ticketId}/messages${history ? '?history=true' : ''}`).then(list => {
      if (!live) return;
      // O que chegou pelo tempo real enquanto a lista vinha não pode sumir
      setMsgs(prev => { const last = list[list.length - 1]?.id ?? 0; return [...list, ...prev.filter(m => m.ticket_id === ticketId && m.id > last)]; });
    }).catch(e => { if (live) setErr(e.message); });
    load();
    const s = getSocket();
    s.on('connect', load); // a internet caiu e voltou: busca o que chegou nesse meio-tempo
    return () => { live = false; s.off('connect', load); };
  }, [ticketId, history]);
  useEffect(() => { const b = boxRef.current; if (b) { b.style.height = 'auto'; b.style.height = `${Math.min(b.scrollHeight, 160)}px`; } }, [text]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs.length]);

  const lastFromContact = [...msgs].reverse().find(m => m.sender === 'contact')?.id;
  useEffect(() => { api<QuickReply[]>(`/tickets/${ticketId}/suggestions`).then(setTips).catch(() => setTips([])); }, [ticketId, lastFromContact, ticket?.queue?.id]);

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
      const fd = new FormData();
      fd.append('body', text);
      if (file) fd.append('file', file);
      fd.append('clientId', sendId.current);
      await api(`/tickets/${ticketId}/messages`, { form: fd });
      setText(''); setFile(null);
    } catch (e: any) { setErr(e.message); } finally { setSending(false); }
  };

  if (gone) return <section className="chat blank"><div className="empty"><Icon name="swap" size={40} /><p>Esta conversa passou para outro setor.</p><button className="btn" onClick={onBack}>Voltar para a fila</button></div></section>;
  if (!ticket) return <section className="chat"><div className="empty">{err || 'Carregando…'}</div></section>;

  const mine = ticket.user?.id === user!.id;
  const others = !!ticket.user && !mine;
  const canWrite = ticket.status !== 'closed' && (!others || user!.role !== 'agent');
  const withTeam = ticket.status === 'open' || ticket.status === 'pending' || ticket.status === 'paused';
  const first = ticket.contact.name.split(' ')[0];
  const where = [STATUS_LABEL[ticket.status], ticket.queue?.name, others ? `com ${ticket.user!.name}` : mine ? 'com você' : null].filter(Boolean).join(', ');
  const insert = (t: string) => { setText(t); boxRef.current?.focus(); };
  let lastDay = '';

  return (
    <section className="chat" aria-label={`Conversa com ${ticket.contact.name}`}>
      <div className="chat-head">
        <button className="icon-btn only-small" onClick={onBack} aria-label="Voltar para a fila"><Icon name="back" /></button>
        <div className="grow chat-title"><h2>{ticket.contact.name}</h2><span className="muted">{where}</span></div>
        <div className="chat-actions">
          {others && ticket.status !== 'closed' && <button className="btn" onClick={() => act('accept')}>Assumir</button>}
          {withTeam && <button className="btn" onClick={() => setSnooze(true)}><Icon name="clock" /> <span>Lembrar depois</span></button>}
          {ticket.status !== 'closed' && <button className="btn" onClick={() => setShowTransfer(true)}><Icon name="swap" /> <span>Passar</span></button>}
          {ticket.status !== 'closed' ? <button className="btn done" onClick={() => act('close')}><Icon name="check" /> <span>Resolver</span></button>
            : <button className="btn primary" onClick={() => act('reopen')}><Icon name="undo" /> <span>Reabrir</span></button>}
          <button className="icon-btn" aria-pressed={history} title={history ? 'Mostrar só esta conversa' : 'Mostrar conversas anteriores'} aria-label="Conversas anteriores" onClick={() => setHistory(h => !h)}><Icon name="history" /></button>
          <button className="icon-btn" aria-pressed={infoOpen} aria-label="O que já sabemos" onClick={onToggleInfo}><Icon name="info" /></button>
        </div>
      </div>
      <div className="msgs">
        {msgs.map(m => {
          const day = new Date(m.created_at).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });
          const showDay = day !== lastDay; lastDay = day;
          const cls = m.is_note ? (m.sender === 'system' ? 'bubble system' : 'bubble note') : m.sender === 'system' && !m.from_me ? 'bubble system' : m.from_me ? (m.sender === 'agent' ? 'bubble out' : 'bubble bot') : 'bubble';
          return (
            <div key={m.id} style={{ display: 'contents' }}>
              {showDay && <div className="day">{day}</div>}
              <div className={cls}>
                {m.is_note && m.sender !== 'system' && <div className="who">Nota de {m.user_name}, o cliente não vê</div>}
                {!m.is_note && m.from_me && <div className="who">{m.sender === 'agent' ? m.user_name : m.sender === 'bot' ? 'Robô' : 'Mensagem automática'}</div>}
                {history && m.ticket_id !== ticketId && <div className="small muted">conversa {m.ticket_id}</div>}
                <Media m={m} />
                {m.body}
                <div className="time">{new Date(m.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}{m.from_me && !m.is_note && ACK[m.ack] ? `, ${ACK[m.ack]}` : ''}</div>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      {err && <div className="error" role="alert" style={{ padding: '0 32px' }}>{err}</div>}
      {canWrite ? (
        <div className="composer">
          {matches.length > 0 && (
            <div className="qr-pop">
              {matches.map((r, i) => (
                <div key={r.id} className={i === sel ? 'sel' : ''} onMouseDown={e => { e.preventDefault(); insert(r.content); }}>
                  <strong>/{r.shortcut}</strong> <span className="muted">{r.content.slice(0, 90)}</span>
                </div>
              ))}
            </div>
          )}
          {tips.length > 0 && !text && <div className="chips tips"><span>Sugestões</span>{tips.map(r => <button key={r.id} className="pill" title={r.content} onClick={() => insert(r.content)}>{r.content.split('\n')[0]}</button>)}</div>}
          {file && <div className="file"><Icon name="clip" size={16} /> {file.name} <button className="btn ghost sm" onClick={() => setFile(null)}>Tirar</button></div>}
          <div className="write">
            <button className="icon-btn" aria-label="Anexar arquivo" onClick={() => fileRef.current?.click()}><Icon name="clip" /></button>
            <input ref={fileRef} type="file" hidden onChange={e => { setFile(e.target.files?.[0] || null); e.target.value = ''; }} />
            <textarea
              ref={boxRef} rows={1} value={text} aria-label={`Mensagem para ${ticket.contact.name}`}
              placeholder={`Escreva para ${first} ou digite / para respostas rápidas`}
              onChange={e => { setText(e.target.value); setSel(0); }}
              onKeyDown={e => {
                if (matches.length) {
                  if (e.key === 'ArrowDown') { e.preventDefault(); setSel(s => Math.min(s + 1, matches.length - 1)); return; }
                  if (e.key === 'ArrowUp') { e.preventDefault(); setSel(s => Math.max(s - 1, 0)); return; }
                  if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); insert(matches[sel].content); return; }
                }
                if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
              }}
            />
            <button className="send" onClick={send} disabled={sending} aria-label="Enviar"><Icon name="send" /></button>
          </div>
        </div>
      ) : (
        <div className="locked">{ticket.status === 'closed' ? 'Conversa resolvida. Reabra para escrever.' : `${ticket.user!.name} está atendendo. Clique em Assumir para responder.`}</div>
      )}
      {snooze && <SnoozeModal name={first} onClose={() => setSnooze(false)} onPick={async until => { setSnooze(false); await act('snooze', { until }); }} />}
      {showTransfer && <TransferModal ticket={ticket} onClose={() => setShowTransfer(false)} onDone={t => { setTicket(t); setShowTransfer(false); }} />}
    </section>
  );
}

function SnoozeModal({ name, onClose, onPick }: { name: string; onClose: () => void; onPick: (until: string | null) => void }) {
  const [custom, setCustom] = useState('');
  const at = (h: number, days: number) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(h, 0, 0, 0); return d.toISOString(); };
  return (
    <Modal title="Lembrar depois" onClose={onClose}>
      <p className="muted" style={{ marginTop: 0 }}>A conversa sai da fila e volta na hora escolhida. Se {name} escrever antes, ela volta na hora.</p>
      <div className="stack">
        <button className="btn lg" onClick={() => onPick(new Date(Date.now() + 36e5).toISOString())}>Daqui a 1 hora</button>
        <button className="btn lg" onClick={() => onPick(new Date(Date.now() + 3 * 36e5).toISOString())}>Daqui a 3 horas</button>
        <button className="btn lg" onClick={() => onPick(at(9, 1))}>Amanhã às 9 h</button>
        <button className="btn lg" onClick={() => onPick(null)}>Só quando {name} escrever</button>
      </div>
      <div className="field" style={{ marginTop: 16 }}><label htmlFor="when">Outro dia e hora</label>
        <div className="row"><input id="when" className="input" type="datetime-local" value={custom} onChange={e => setCustom(e.target.value)} /><button className="btn primary" disabled={!custom} onClick={() => onPick(new Date(custom).toISOString())}>Lembrar</button></div>
      </div>
    </Modal>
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
    <Modal title="Passar a conversa" onClose={onClose} actions={<><button className="btn ghost" onClick={onClose}>Cancelar</button><button className="btn primary" onClick={go}>Passar</button></>}>
      <div className="field"><label>Setor</label>
        <select className="select" value={queueId} onChange={e => { setQueueId(e.target.value ? Number(e.target.value) : ''); setUserId(''); }}>
          <option value="">Manter setor atual</option>
          {queues.map(q => <option key={q.id} value={q.id}>{q.name}</option>)}
        </select>
      </div>
      <div className="field"><label>Atendente (opcional)</label>
        <select className="select" value={userId} onChange={e => setUserId(e.target.value ? Number(e.target.value) : '')}>
          <option value="">Deixar na fila do setor</option>
          {visible.map(u => <option key={u.id} value={u.id}>{u.name}{u.online ? ' (disponível)' : ''}</option>)}
        </select>
      </div>
      {err && <div className="error">{err}</div>}
    </Modal>
  );
}
