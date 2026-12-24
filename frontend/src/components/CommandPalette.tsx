import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, Contact, STATUS_LABEL, Ticket } from '../api';
import { useAuth } from '../auth';
import { takeNext } from '../next';
import Icon from './Icon';

interface Item { key: string; icon: string; title: string; hint?: string; run: () => void | Promise<void> }
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export default function CommandPalette({ onClose, onTheme, onTeamChat }: { onClose: () => void; onTheme: () => void; onTeamChat: () => void }) {
  const nav = useNavigate();
  const { user } = useAuth();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const [err, setErr] = useState('');
  const [found, setFound] = useState<{ tickets: Ticket[]; contacts: Contact[] }>({ tickets: [], contacts: [] });

  useEffect(() => {
    setSel(0);
    const s = q.trim();
    if (s.length < 2) { setFound({ tickets: [], contacts: [] }); return; }
    let live = true;
    const t = setTimeout(async () => {
      const e = encodeURIComponent(s);
      const [tickets, contacts] = await Promise.all([api<Ticket[]>(`/tickets?view=all&limit=6${user!.role === 'agent' ? '' : '&showAll=true'}&search=${e}`), api(`/contacts?search=${e}`)]).catch(() => [[], { rows: [] }] as any);
      if (live) setFound({ tickets, contacts: contacts.rows.slice(0, 4) });
    }, 200);
    return () => { live = false; clearTimeout(t); };
  }, [q, user]);

  const items = useMemo<Item[]>(() => {
    const manager = user!.role !== 'agent';
    const admin = user!.role === 'admin';
    const go = (path: string) => () => nav(path);
    const actions: Item[] = [
      { key: 'next', icon: 'check', title: 'Atender o próximo', run: async () => { const t = await takeNext(); if (!t) throw new Error('Ninguém está esperando agora.'); nav(`/tickets/${t.id}`); } },
      { key: 'new', icon: 'plus', title: 'Começar uma conversa nova', run: go('/tickets?new=1') },
      { key: 'chat', icon: 'users', title: 'Abrir o chat da equipe', run: onTeamChat },
      { key: 'theme', icon: 'moon', title: 'Trocar entre tema claro e escuro', run: onTheme },
      { key: 'c', icon: 'contact', title: 'Ir para Contatos', run: go('/contacts') },
      ...(manager ? [
        { key: 'b', icon: 'robot', title: 'Montar o robô e os setores', run: go('/bot') },
        { key: 'l', icon: 'pulse', title: 'Ver o painel ao vivo', run: go('/live') },
        { key: 'r', icon: 'chart', title: 'Ver o relatório', run: go('/reports') },
        { key: 'w', icon: 'phone', title: 'Conectar o WhatsApp', run: go('/connections') },
      ] : []),
      { key: 'q', icon: 'bolt', title: 'Editar respostas rápidas', run: go('/quick-replies') },
      { key: 't', icon: 'tag', title: 'Editar tags', run: go('/tags') },
      ...(admin ? [
        { key: 'u', icon: 'users', title: 'Gerenciar a equipe', run: go('/users') },
        { key: 'm', icon: 'brush', title: 'Mudar a marca da empresa', run: go('/branding') },
        { key: 's', icon: 'gear', title: 'Mudar horário, avaliação e encerramento', run: go('/settings') },
      ] : []),
    ];
    const s = norm(q.trim());
    return [
      ...found.tickets.map(t => ({ key: `t${t.id}`, icon: 'chat', title: t.contact.name, hint: `${STATUS_LABEL[t.status]}${t.last_message ? `: ${t.last_message}` : ''}`, run: go(`/tickets/${t.id}`) })),
      ...found.contacts.map(c => ({ key: `c${c.id}`, icon: 'contact', title: `Escrever para ${c.name}`, hint: c.is_group ? 'Grupo' : `+${c.number}`, run: async () => { const t = await api<Ticket>(`/contacts/${c.id}/ticket`, { body: {} }); nav(`/tickets/${t.id}`); } })),
      ...actions.filter(a => !s || norm(a.title).includes(s)),
    ];
  }, [q, found, user, nav, onTheme, onTeamChat]);

  const run = async (i?: Item) => {
    if (!i) return;
    setErr('');
    try { await i.run(); onClose(); } catch (e: any) { setErr(e.message); }
  };

  return (
    <div className="overlay top" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Buscar ou fazer qualquer coisa">
        <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Nome, número, texto da conversa ou o que você quer fazer"
          role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={items[sel] && `p-${items[sel].key}`}
          onKeyDown={e => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel(s => Math.min(s + 1, items.length - 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(s => Math.max(s - 1, 0)); }
            else if (e.key === 'Enter') { e.preventDefault(); run(items[sel]); }
            else if (e.key === 'Escape') onClose();
          }} />
        {err && <div className="error" role="alert" style={{ padding: '0 20px' }}>{err}</div>}
        <div className="palette-list" id="palette-list" role="listbox">
          {items.map((i, n) => (
            <button key={i.key} id={`p-${i.key}`} role="option" aria-selected={n === sel} tabIndex={-1} className={n === sel ? 'sel' : ''} onMouseMove={() => setSel(n)} onClick={() => run(i)}
              ref={el => { if (n === sel) el?.scrollIntoView({ block: 'nearest' }); }}>
              <Icon name={i.icon} /><span className="grow"><span>{i.title}</span>{i.hint && <small>{i.hint}</small>}</span>
            </button>
          ))}
          {items.length === 0 && <div className="empty">Nada encontrado.</div>}
        </div>
      </div>
    </div>
  );
}
