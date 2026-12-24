import { FormEvent, useState } from 'react';
import { useAuth } from '../auth';
import { useBrand } from '../brand';
import BrandMark from '../components/BrandMark';

export default function Login() {
  const { login } = useAuth();
  const brand = useBrand();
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
        {brand.logo && <div className="brand-plate"><img className="brand-logo" src={brand.logo} alt={brand.companyName || 'Logo da empresa'} /></div>}
        <div className="row" style={{ marginBottom: 20 }}>
          {!brand.logo && <BrandMark large />}
          <div><div style={{ fontWeight: 700, fontSize: 18 }}>LC BOT</div><div className="muted small">Central de atendimento{brand.companyName && ` · ${brand.companyName}`}</div></div>
        </div>
        <div className="field"><label>E-mail</label><input className="input" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required /></div>
        <div className="field"><label>Senha</label><input className="input" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required /></div>
        {err && <div className="error">{err}</div>}
        <button className="btn primary" style={{ width: '100%', marginTop: 8 }} disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </div>
  );
}
