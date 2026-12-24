import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth';
import Layout from './components/Layout';
import Login from './pages/Login';
import Tickets from './pages/Tickets';
import Contacts from './pages/Contacts';
import Tags from './pages/Tags';
import QuickReplies from './pages/QuickReplies';
import Connections from './pages/Connections';
import Queues from './pages/Queues';
import Users from './pages/Users';
import Dashboard from './pages/Dashboard';
import Branding from './pages/Branding';
import Settings from './pages/Settings';

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <div className="empty">Carregando…</div>;
  if (!user) return <Routes><Route path="*" element={<Login />} /></Routes>;
  const manager = user.role !== 'agent';
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Navigate to="/tickets" replace />} />
        <Route path="/tickets/:id?" element={<Tickets />} />
        <Route path="/contacts" element={<Contacts />} />
        <Route path="/tags" element={<Tags />} />
        <Route path="/quick-replies" element={<QuickReplies />} />
        {manager && <Route path="/dashboard" element={<Dashboard />} />}
        {manager && <Route path="/connections" element={<Connections />} />}
        {manager && <Route path="/queues" element={<Queues />} />}
        {user.role === 'admin' && <Route path="/users" element={<Users />} />}
        {user.role === 'admin' && <Route path="/branding" element={<Branding />} />}
        {user.role === 'admin' && <Route path="/settings" element={<Settings />} />}
        <Route path="*" element={<Navigate to="/tickets" replace />} />
      </Route>
    </Routes>
  );
}
