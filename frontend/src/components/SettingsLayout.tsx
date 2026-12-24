import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth';
import Icon from './Icon';

export default function SettingsLayout() {
  const { user } = useAuth();
  const admin = user!.role === 'admin';
  const manager = user!.role !== 'agent';
  const link = (to: string, icon: string, label: string) => <NavLink to={to}><Icon name={icon} /> {label}</NavLink>;
  return (
    <div className="with-sub">
      <nav className="subnav" aria-label="Ajustes">
        {link('/quick-replies', 'bolt', 'Respostas rápidas')}
        {link('/tags', 'tag', 'Tags')}
        {manager && link('/connections', 'phone', 'WhatsApp')}
        {admin && link('/users', 'users', 'Equipe')}
        {admin && link('/branding', 'brush', 'Marca da empresa')}
        {admin && link('/settings', 'gear', 'Atendimento')}
      </nav>
      <Outlet />
    </div>
  );
}
