import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { applyBrand, Brand, DEFAULT_COLORS, useBrand } from '../brand';
import Icon from '../components/Icon';

const MAX_IMAGE = 500 * 1024;
const readImage = (f: File) => new Promise<string>((ok, fail) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result));
  r.onerror = () => fail(new Error('Não foi possível ler a imagem.'));
  r.readAsDataURL(f);
});

export default function Branding() {
  const current = useBrand();
  const saved = useRef(current);
  const [b, setB] = useState<Brand>(current);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const packRef = useRef<HTMLInputElement>(null);

  // Mostra a mudança na hora; ao sair sem salvar, volta para a marca salva
  const change = (patch: Partial<Brand>) => { const n = { ...b, ...patch }; setB(n); applyBrand(n); setMsg(''); };
  useEffect(() => () => applyBrand(saved.current), []);

  const run = async (fn: () => Promise<string>) => {
    setBusy(true); setErr(''); setMsg('');
    try { setMsg(await fn()); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const accept = (n: Brand) => { saved.current = n; setB(n); applyBrand(n); };
  const save = () => run(async () => { accept(await api<Brand>('/company/branding', { method: 'PUT', body: b })); return 'Personalização salva.'; });
  const pick = (key: 'logo' | 'symbol', f?: File) => f && run(async () => {
    if (f.size > MAX_IMAGE) throw new Error('Imagem muito grande: o limite é 500 KB.');
    change({ [key]: await readImage(f) });
    return '';
  });
  const download = () => run(async () => {
    const pack = await api('/company/pack');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' }));
    a.download = `lcbot-${(saved.current.companyName || 'padrao').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.json`;
    a.click();
    return '';
  });
  const upload = (f?: File) => f && run(async () => {
    let pack: unknown;
    try { pack = JSON.parse(await f.text()); } catch { throw new Error('Este arquivo não é uma personalização do LC BOT.'); }
    if (!confirm('Aplicar esta personalização? A marca, as configurações e os textos do bot serão substituídos. Setores, tags e respostas rápidas de mesmo nome serão atualizados e os outros serão mantidos.')) return '';
    accept(await api<Brand>('/company/pack', { body: pack }));
    return 'Personalização aplicada.';
  });

  const imageField = (key: 'logo' | 'symbol', label: string, hint: string) => (
    <div className="field">
      <label htmlFor={`img-${key}`}>{label}</label>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        {b[key] && <div className="brand-plate" style={{ margin: 0, border: '1px solid var(--border)' }}><img src={b[key]!} alt="" style={{ display: 'block', maxHeight: 48, maxWidth: 180 }} /></div>}
        <input id={`img-${key}`} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={e => { pick(key, e.target.files?.[0]); e.target.value = ''; }} />
        {b[key] && <button type="button" className="btn sm" onClick={() => change({ [key]: null })}>Remover</button>}
      </div>
      <span className="muted small">{hint}</span>
    </div>
  );
  const colorField = (key: 'primaryColor' | 'accentColor', label: string, fallback: string) => (
    <div className="field grow">
      <label htmlFor={key}>{label}</label>
      <div className="row">
        <input id={key} type="color" value={b[key] || fallback} onChange={e => change({ [key]: e.target.value })} style={{ height: 38, width: 56, border: 0, background: 'none' }} />
        <span className="muted small">{b[key] || 'padrão'}</span>
      </div>
    </div>
  );

  return (
    <div className="page">
      <div className="page-head"><h1>Marca da empresa</h1><button className="btn primary" disabled={busy} onClick={save}>Salvar</button></div>
      {err && <div className="error" role="alert">{err}</div>}
      {msg && <div className="small" role="status" style={{ marginBottom: 12 }}>{msg}</div>}
      <div className="grid2">
        <div className="card" style={{ padding: 16 }}>
          <h3 style={{ marginTop: 0 }}>Nome, logo e cores</h3>
          <div className="field"><label htmlFor="companyName">Nome da empresa</label><input id="companyName" className="input" maxLength={60} value={b.companyName || ''} onChange={e => change({ companyName: e.target.value || null })} placeholder="Aparece abaixo de LC BOT" /></div>
          {imageField('logo', 'Logo', 'Aparece na tela de login. PNG, JPG, WebP ou SVG de até 500 KB.')}
          {imageField('symbol', 'Símbolo', 'Imagem quadrada para o menu e a aba do navegador.')}
          <div className="row" style={{ alignItems: 'flex-start' }}>
            {colorField('primaryColor', 'Cor principal', DEFAULT_COLORS.primary)}
            {colorField('accentColor', 'Cor de destaque', DEFAULT_COLORS.accent)}
          </div>
          {(b.primaryColor || b.accentColor) && <button type="button" className="btn sm" onClick={() => change({ primaryColor: null, accentColor: null })}>Voltar às cores do LC BOT</button>}
        </div>
        <div className="card" style={{ padding: 16 }}>
          <h3 style={{ marginTop: 0 }}>Arquivo de personalização</h3>
          <p className="muted" style={{ marginTop: 0 }}>Guarda a marca, as configurações, os textos do bot, os setores, as tags e as respostas rápidas. Use para montar a versão de outra empresa. Não inclui conversas, contatos nem usuários.</p>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <button className="btn" disabled={busy} onClick={download}><Icon name="download" size={14} /> Baixar personalização</button>
            <button className="btn" disabled={busy} onClick={() => packRef.current?.click()}><Icon name="upload" size={14} /> Carregar arquivo</button>
            <input ref={packRef} type="file" accept="application/json,.json" hidden onChange={e => { upload(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
        </div>
      </div>
    </div>
  );
}
