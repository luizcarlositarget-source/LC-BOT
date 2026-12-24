import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth';
import Layout from './components/Layout';
import SettingsLayout from './components/SettingsLayout';
import Bot from './pages/Bot';
import Branding from './pages/Branding';
import Connections from './pages/Connections';
import Contacts from './pages/Contacts';
import Dashboard from './pages/Dashboard';
import Live from './pages/Live';
import Login from './pages/Login';
import QuickReplies from './pages/QuickReplies';
import Settings from './pages/Settings';
import Tags from './pages/Tags';
import Tickets from './pages/Tickets';
import Users from './pages/Users';

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <div className="empty">Carregando…</div>;
  if (!user) return <Routes><Route path="*" element={<Login />} /></Routes>;
  const manager = user.role !== 'agent';
  const admin = user.role === 'admin';
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/tickets/:id?" element={<Tickets />} />
        <Route path="/contacts" element={<Contacts />} />
        {manager && <Route path="/bot" element={<Bot />} />}
        {manager && <Route path="/live" element={<Live />} />}
        {manager && <Route path="/reports" element={<Dashboard />} />}
        <Route element={<SettingsLayout />}>
          <Route path="/quick-replies" element={<QuickReplies />} />
          <Route path="/tags" element={<Tags />} />
          {manager && <Route path="/connections" element={<Connections />} />}
          {admin && <Route path="/users" element={<Users />} />}
          {admin && <Route path="/branding" element={<Branding />} />}
          {admin && <Route path="/settings" element={<Settings />} />}
        </Route>
        <Route path="*" element={<Navigate to="/tickets" replace />} />
      </Route>
    </Routes>
  );
}
