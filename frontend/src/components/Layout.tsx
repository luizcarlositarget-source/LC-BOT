import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { initials } from '../api';
import { useAuth } from '../auth';
import { useBrand } from '../brand';
import { getSocket } from '../socket';
import { applyTheme, initialTheme } from '../theme';
import BrandMark from './BrandMark';
import CommandPalette from './CommandPalette';
import Icon from './Icon';
import InternalChat from './InternalChat';

const SETTINGS = ['/quick-replies', '/tags', '/connections', '/users', '/branding', '/settings'];
const ROLE = { admin: 'Administrador', supervisor: 'Supervisor', agent: 'Atendente' };

export default function Layout() {
  const { user, logout } = useAuth();
  const brand = useBrand();
  const { pathname } = useLocation();
  const [theme, setTheme] = useState(initialTheme());
  const [chatOpen, setChatOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [palette, setPalette] = useState(false);
  const [offline, setOffline] = useState(false);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const s = getSocket();
    const onInternal = (m: { from_user_id: number }) => { if (m.from_user_id !== user?.id) setUnread(n => n + 1); };
    s.on('internal:new', onInternal);
    let wait: ReturnType<typeof setTimeout> | undefined;
    const up = () => { clearTimeout(wait); setOffline(false); };
    const down = () => { clearTimeout(wait); wait = setTimeout(() => setOffline(true), 2000); };
    s.on('connect', up); s.on('disconnect', down);
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => undefined);
    return () => { clearTimeout(wait); s.off('internal:new', onInternal); s.off('connect', up); s.off('disconnect', down); };
  }, [user?.id]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(p => !p); }
      if (e.key === 'Escape') setMenu(false);
    };
    const out = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false); };
    window.addEventListener('keydown', key);
    window.addEventListener('mousedown', out);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('mousedown', out); };
  }, []);

  const toggleTheme = () => { const t = theme === 'dark' ? 'light' : 'dark'; setTheme(t); applyTheme(t); };
  const openChat = () => { setChatOpen(true); setUnread(0); setMenu(false); };
  const manager = user!.role !== 'agent';
  const link = (to: string, icon: string, label: string, active = pathname.startsWith(to)) => (
    <NavLink to={to} className={active ? 'on' : ''}><Icon name={icon} /><span>{label}</span></NavLink>
  );

  return (
    <div className={`shell${/^\/tickets\/\d/.test(pathname) ? ' in-chat' : ''}`}>
      {offline && <div className="offline" role="alert">Sem conexão com o sistema. Tentando voltar sozinho; o que você escreveu continua na tela.</div>}
      <header className="bar">
        <div className="brand"><BrandMark /><div className="brand-name">LC BOT{brand.companyName && <small>{brand.companyName}</small>}</div></div>
        <nav className="nav" aria-label="Principal">
          {link('/tickets', 'chat', 'Conversas')}
          {link('/contacts', 'contact', 'Contatos')}
          {manager && link('/bot', 'robot', 'Robô')}
          {manager && link('/live', 'pulse', 'Ao vivo', ['/live', '/reports'].includes(pathname))}
          {link('/quick-replies', 'gear', 'Ajustes', SETTINGS.includes(pathname))}
        </nav>
        <button className="find" onClick={() => setPalette(true)} aria-label="Buscar ou fazer qualquer coisa"><Icon name="search" /><span>Buscar ou fazer qualquer coisa</span><kbd>Ctrl K</kbd></button>
        <div className="me" ref={menuRef}>
          <button className="me-btn" aria-label={`Menu de ${user!.name}`} aria-expanded={menu} onClick={() => setMenu(m => !m)}>{initials(user!.name)}{unread > 0 && <span className="badge">{unread}</span>}</button>
          {menu && (
            <div className="menu">
              <div className="menu-head"><strong>{user!.name}</strong><span className="muted">{ROLE[user!.role]}</span></div>
              <button onClick={openChat}><Icon name="users" /> Chat da equipe{unread > 0 && <span className="badge">{unread}</span>}</button>
              <button onClick={toggleTheme}><Icon name={theme === 'dark' ? 'sun' : 'moon'} /> {theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'}</button>
              <button onClick={logout}><Icon name="logout" /> Sair</button>
            </div>
          )}
        </div>
      </header>
      <main className="main"><Outlet /></main>
      {palette && <CommandPalette onClose={() => setPalette(false)} onTheme={toggleTheme} onTeamChat={openChat} />}
      {chatOpen && <InternalChat onClose={() => setChatOpen(false)} />}
    </div>
  );
}
