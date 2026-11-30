import { useEffect, useState } from 'react';
import { api } from '../api';

const DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export default function Settings() {
  const [s, setS] = useState<Record<string, string> | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => { api('/settings').then(setS); }, []);
  if (!s) return <div className="page"><div className="empty">Carregando…</div></div>;
  const set = (k: string, v: string) => setS({ ...s, [k]: v });
  const bool = (k: string, label: string) => (
    <label className="switch" style={{ marginBottom: 12 }}><input type="checkbox" checked={s[k] === 'true'} onChange={e => set(k, String(e.target.checked))} /> {label}</label>
  );
  const text = (k: string, label: string, rows = 2) => (
    <div className="field"><label>{label}</label><textarea className="textarea" style={{ minHeight: rows * 28 }} value={s[k] || ''} onChange={e => set(k, e.target.value)} /></div>
  );
  const days = (s.businessDays || '').split(',').filter(Boolean).map(Number);
  const save = async () => { setS(await api('/settings', { method: 'PUT', body: s })); setSaved(true); setTimeout(() => setSaved(false), 2000); };

  return (
    <div className="page">
      <div className="page-head"><h1>Configurações</h1><button className="btn primary" onClick={save}>{saved ? 'Salvo ✓' : 'Salvar'}</button></div>
      <div className="grid2">
        <div className="card" style={{ padding: 16 }}>
          <h3 style={{ marginTop: 0 }}>Bot de entrada</h3>
          {text('greeting', 'Saudação (os setores são listados logo abaixo)', 3)}
          {text('transferMessage', 'Mensagem ao escolher o setor')}
          {text('invalidOption', 'Mensagem de opção inválida')}
          {bool('autoAssign', 'Distribuir automaticamente para o atendente online com menos atendimentos')}
          {bool('signMessages', 'Assinar mensagens com o nome do atendente')}
        </div>
        <div className="card" style={{ padding: 16 }}>
          <h3 style={{ marginTop: 0 }}>Encerramento e avaliação</h3>
          <div className="field"><label>Encerrar por inatividade após (minutos, 0 = nunca)</label><input className="input" type="number" min={0} value={s.inactivityMinutes} onChange={e => set('inactivityMinutes', e.target.value)} /></div>
          {text('inactivityMessage', 'Mensagem de encerramento por inatividade')}
          {bool('ratingEnabled', 'Pedir avaliação de 1 a 5 ao resolver')}
          {text('ratingMessage', 'Mensagem da avaliação')}
          {text('ratingThanks', 'Agradecimento pela avaliação')}
          <div className="field"><label>Alerta de SLA: cliente sem resposta há mais de (minutos)</label><input className="input" type="number" min={1} value={s.slaMinutes} onChange={e => set('slaMinutes', e.target.value)} /></div>
        </div>
        <div className="card" style={{ padding: 16 }}>
          <h3 style={{ marginTop: 0 }}>Horário de atendimento</h3>
          {bool('businessHoursEnabled', 'Avisar o cliente quando escrever fora do horário')}
          <div className="row">
            <div className="field grow"><label>Início</label><input className="input" type="time" value={s.businessHoursStart} onChange={e => set('businessHoursStart', e.target.value)} /></div>
            <div className="field grow"><label>Fim</label><input className="input" type="time" value={s.businessHoursEnd} onChange={e => set('businessHoursEnd', e.target.value)} /></div>
          </div>
          <div className="field"><label>Dias</label>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              {DAYS.map((d, i) => {
                const on = days.includes(i);
                return <button key={d} type="button" className={`subtab${on ? ' active' : ''}`} onClick={() => set('businessDays', (on ? days.filter(x => x !== i) : [...days, i]).sort().join(','))}>{d}</button>;
              })}
            </div>
          </div>
          {text('outOfHoursMessage', 'Mensagem fora do horário')}
        </div>
      </div>
    </div>
  );
}
