import { useEffect, useState } from 'react';
import { api } from '../api';
import Icon from '../components/Icon';
import Modal from '../components/Modal';
import { getSocket } from '../socket';

interface WA { id: number; name: string; status: string; qrcode: string | null; number: string | null; is_default: boolean }
const LABEL: Record<string, [string, string]> = {
  connected: ['Conectado', '#16a34a'], qrcode: ['Aguardando leitura do QR code', '#f59e0b'],
  connecting: ['Conectando…', '#0ea5e9'], disconnected: ['Desconectado', '#dc2626'],
};

export default function Connections() {
  const [rows, setRows] = useState<WA[]>([]);
  const [qr, setQr] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [adding, setAdding] = useState(false);
  const load = () => api('/whatsapps').then(setRows);
  useEffect(() => {
    load();
    const s = getSocket();
    const on = (w: WA) => setRows(prev => prev.map(x => x.id === w.id ? w : x));
    s.on('whatsapp:update', on);
    return () => { s.off('whatsapp:update', on); };
  }, []);
  const add = async () => { await api('/whatsapps', { body: { name } }); setName(''); setAdding(false); load(); };
  const start = async (w: WA) => { await api(`/whatsapps/${w.id}/start`, { body: {} }); setQr(w.id); };
  const logout = async (w: WA) => { if (confirm(`Desconectar "${w.name}"? Será preciso ler o QR code de novo.`)) await api(`/whatsapps/${w.id}/logout`, { body: {} }); };
  const del = async (w: WA) => { if (confirm(`Excluir a conexão "${w.name}"?`)) { await api(`/whatsapps/${w.id}`, { method: 'DELETE' }); load(); } };
  const makeDefault = async (w: WA) => { await api(`/whatsapps/${w.id}`, { method: 'PUT', body: { is_default: true } }); load(); };
  const current = rows.find(r => r.id === qr);

  return (
    <div className="page">
      <div className="page-head">
        <h1>Conexões WhatsApp</h1>
        <button className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" size={14} /> Nova conexão</button>
      </div>
      <div className="grid2">
        {rows.map(w => {
          const [label, color] = LABEL[w.status] || [w.status, '#64748b'];
          return (
            <div key={w.id} className="card" style={{ padding: 16 }}>
              <div className="row">
                <div className="grow"><strong>{w.name}</strong> {w.is_default && <span className="chip outline">padrão</span>}
                  <div className="small muted">{w.number ? `+${w.number}` : 'sem número'}</div></div>
                <span className="row small"><span className="dot" style={{ background: color }} /> {label}</span>
              </div>
              <div className="row" style={{ marginTop: 14, flexWrap: 'wrap' }}>
                {w.status === 'disconnected' && <button className="btn primary sm" onClick={() => start(w)}>Conectar (QR code)</button>}
                {w.status === 'qrcode' && <button className="btn primary sm" onClick={() => setQr(w.id)}>Ver QR code</button>}
                {w.status !== 'disconnected' && <button className="btn sm" onClick={() => logout(w)}>Desconectar</button>}
                {!w.is_default && <button className="btn sm" onClick={() => makeDefault(w)}>Tornar padrão</button>}
                <button className="btn sm danger" onClick={() => del(w)}>Excluir</button>
              </div>
            </div>
          );
        })}
      </div>
      {rows.length === 0 && <div className="empty">Nenhuma conexão. Crie uma e leia o QR code com o WhatsApp do celular.</div>}

      {adding && (
        <Modal title="Nova conexão" onClose={() => setAdding(false)} actions={<><button className="btn ghost" onClick={() => setAdding(false)}>Cancelar</button><button className="btn primary" disabled={!name} onClick={add}>Criar</button></>}>
          <div className="field"><label>Nome</label><input className="input" autoFocus placeholder="ex.: Suporte" value={name} onChange={e => setName(e.target.value)} /></div>
        </Modal>
      )}
      {current && (
        <Modal title={`Conectar ${current.name}`} onClose={() => setQr(null)} actions={<button className="btn" onClick={() => setQr(null)}>Fechar</button>}>
          {current.status === 'connected' ? <div className="empty">✅ Conectado como +{current.number}</div>
            : current.qrcode ? (
              <div style={{ textAlign: 'center' }}>
                <img src={current.qrcode} alt="QR code" style={{ width: 260, height: 260, background: '#fff', padding: 8, borderRadius: 8 }} />
                <p className="muted small">No celular: WhatsApp → Aparelhos conectados → Conectar um aparelho, e aponte para este código.</p>
              </div>
            ) : <div className="empty">Gerando QR code…</div>}
        </Modal>
      )}
    </div>
  );
}
