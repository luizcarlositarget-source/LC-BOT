import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth';
import { getSocket } from '../socket';
import { applyTheme, initialTheme } from '../theme';
import { useBrand } from '../brand';
import Avatar from './Avatar';
import BrandMark from './BrandMark';
import Icon from './Icon';
import InternalChat from './InternalChat';

export default function Layout() {
  const { user, logout } = useAuth();
  const brand = useBrand();
  const [theme, setTheme] = useState(initialTheme());
  const [chatOpen, setChatOpen] = useState(false);
  const [unreadInternal, setUnreadInternal] = useState(0);

  useEffect(() => {
    const s = getSocket();
    const onInternal = (m: { from_user_id: number }) => { if (m.from_user_id !== user?.id) setUnreadInternal(n => n + 1); };
    s.on('internal:new', onInternal);
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => undefined);
    return () => { s.off('internal:new', onInternal); };
  }, [user?.id]);

  const toggleTheme = () => { const t = theme === 'dark' ? 'light' : 'dark'; setTheme(t); applyTheme(t); };
  const manager = user!.role !== 'agent';
  const link = (to: string, icon: string, label: string) => (
    <NavLink to={to} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} title={label}>
      <Icon name={icon} /> <span className="label">{label}</span>
    </NavLink>
  );

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><BrandMark /><div className="brand-name">LC BOT{brand.companyName && <small>{brand.companyName}</small>}</div></div>
        {link('/tickets', 'chat', 'Atendimentos')}
        {link('/contacts', 'contact', 'Contatos')}
        {link('/quick-replies', 'bolt', 'Respostas rápidas')}
        {link('/tags', 'tag', 'Tags')}
        {manager && <div className="nav-sep" />}
        {manager && link('/dashboard', 'chart', 'Painel')}
        {manager && link('/queues', 'layers', 'Setores')}
        {manager && link('/connections', 'phone', 'Conexões')}
        {user!.role === 'admin' && link('/users', 'users', 'Usuários')}
        {user!.role === 'admin' && link('/branding', 'brush', 'Personalização')}
        {user!.role === 'admin' && link('/settings', 'gear', 'Configurações')}
        <div className="sidebar-foot">
          <button className="nav-link btn ghost" style={{ justifyContent: 'flex-start' }} onClick={() => { setChatOpen(true); setUnreadInternal(0); }}>
            <Icon name="users" /> <span className="label">Chat interno</span> {unreadInternal > 0 && <span className="badge">{unreadInternal}</span>}
          </button>
          <button className="nav-link btn ghost" style={{ justifyContent: 'flex-start' }} onClick={toggleTheme}>
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} /> <span className="label">{theme === 'dark' ? 'Tema claro' : 'Tema escuro'}</span>
          </button>
          <div className="me">
            <Avatar name={user!.name} size={30} />
            <div className="label grow"><div style={{ color: '#fff' }}>{user!.name}</div><div className="small">{{ admin: 'Administrador', supervisor: 'Supervisor', agent: 'Atendente' }[user!.role]}</div></div>
            <button className="icon-btn" title="Sair" onClick={logout}><Icon name="logout" /></button>
          </div>
        </div>
      </aside>
      <main className="main"><Outlet /></main>
      {chatOpen && <InternalChat onClose={() => setChatOpen(false)} />}
    </div>
  );
}
