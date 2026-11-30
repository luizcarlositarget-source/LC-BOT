import { FormEvent, useState } from 'react';
import { useAuth } from '../auth';

export default function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { await login(email, password); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="login-wrap">
      <form className="card login" onSubmit={submit}>
        <div className="row" style={{ marginBottom: 20 }}>
          <div className="brand-mark" style={{ width: 40, height: 40, borderRadius: 10, background: 'var(--primary)', color: 'var(--primary-text)', display: 'grid', placeItems: 'center', fontWeight: 700 }}>LC</div>
          <div><div style={{ fontWeight: 700, fontSize: 18 }}>LC BOT</div><div className="muted small">Central de atendimento</div></div>
        </div>
        <div className="field"><label>E-mail</label><input className="input" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required /></div>
        <div className="field"><label>Senha</label><input className="input" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required /></div>
        {err && <div className="error">{err}</div>}
        <button className="btn primary" style={{ width: '100%', marginTop: 8 }} disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </div>
  );
}
