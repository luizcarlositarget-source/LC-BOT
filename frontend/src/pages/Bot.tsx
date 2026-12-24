import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import Icon from '../components/Icon';

interface Question { label: string; text: string }
interface Sector { id?: number; key: string; name: string; color: string; questions: Question[] }
interface Draft { greeting: string; invalidOption: string; transferMessage: string; queues: Sector[] }
interface TestState { queueId: number | null; collected: { label: string; value: string }[] }

const COLORS = ['#0e7490', '#b45309', '#3b1fa3', '#15803d', '#be185d', '#475569'];
let seq = 0;
const newKey = () => `n${++seq}`;
const fromServer = (d: any): Draft => ({ ...d, queues: d.queues.map((q: any) => ({ ...q, key: `q${q.id}` })) });
const move = <T,>(list: T[], from: number, to: number) => { const l = [...list]; l.splice(to, 0, l.splice(from, 1)[0]); return l; };

/** Campo que cresce com o texto. */
function Area({ value, onChange, label, big }: { value: string; onChange: (v: string) => void; label: string; big?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const e = ref.current!; e.style.height = 'auto'; e.style.height = `${e.scrollHeight + 2}px`; }, [value]);
  return <textarea ref={ref} rows={1} className={`say${big ? ' big' : ''}`} aria-label={label} value={value} onChange={e => onChange(e.target.value)} />;
}

export default function Bot() {
  const [d, setD] = useState<Draft | null>(null);
  const [removed, setRemoved] = useState<number[]>([]);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const drag = useRef<{ sector: string; i: number } | null>(null);

  useEffect(() => { api('/bot').then(x => setD(fromServer(x))).catch(e => setErr(e.message)); }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  if (!d) return <div className="page"><div className="empty">{err || 'Carregando…'}</div></div>;

  const edit = (p: Partial<Draft>) => { setD({ ...d, ...p }); setDirty(true); setMsg(''); };
  const sector = (key: string, p: Partial<Sector>) => edit({ queues: d.queues.map(q => q.key === key ? { ...q, ...p } : q) });
  const removeSector = (q: Sector) => {
    if (!confirm(`Tirar o setor "${q.name}"? As conversas dele continuam, mas ficam sem setor.`)) return;
    if (q.id) setRemoved(r => [...r, q.id!]);
    edit({ queues: d.queues.filter(x => x.key !== q.key) });
  };
  const publish = async () => {
    setErr(''); setMsg('');
    try {
      setD(fromServer(await api('/bot', { method: 'PUT', body: { ...d, removedIds: removed } })));
      setRemoved([]); setDirty(false); setMsg('Pronto, o robô já está usando essas falas.');
    } catch (e: any) { setErr(e.message); }
  };

  return (
    <div className="bot-page">
      <section className="bot-flow">
        <div className="page-head">
          <div className="grow"><h1>Monte o robô como uma conversa</h1><p className="muted">Clique em qualquer fala para mudar. Arraste as perguntas para trocar a ordem.</p></div>
          <button className="btn primary lg" disabled={!dirty} onClick={publish}>{dirty ? 'Publicar mudanças' : 'Tudo publicado'}</button>
        </div>
        {err && <div className="error" role="alert">{err}</div>}
        {msg && <div role="status" className="ok">{msg}</div>}
        <div className="bot-start">
          <div className="step"><strong>Boas-vindas</strong><Area big label="Boas-vindas" value={d.greeting} onChange={v => edit({ greeting: v })} /></div>
          <div className="step"><strong>Quando não entende a escolha</strong><Area label="Quando não entende" value={d.invalidOption} onChange={v => edit({ invalidOption: v })} /></div>
        </div>
        <div className="bot-branches">
          {d.queues.map((q, qi) => (
            <div className="branch" key={q.key}>
              <div className="step sector" style={{ borderTopColor: q.color }}>
                <div className="row">
                  <span className="num">{qi + 1}</span>
                  <input className="grow" aria-label="Nome do setor" value={q.name} onChange={e => sector(q.key, { name: e.target.value })} />
                  <input type="color" aria-label={`Cor de ${q.name}`} value={q.color} onChange={e => sector(q.key, { color: e.target.value })} />
                </div>
                <div className="row step-tools">
                  <button className="icon-btn" aria-label={`Mover ${q.name} para antes`} disabled={qi === 0} onClick={() => edit({ queues: move(d.queues, qi, qi - 1) })}><Icon name="back" /></button>
                  <button className="icon-btn flip" aria-label={`Mover ${q.name} para depois`} disabled={qi === d.queues.length - 1} onClick={() => edit({ queues: move(d.queues, qi, qi + 1) })}><Icon name="back" /></button>
                  <span className="grow" />
                  <button className="icon-btn" aria-label={`Tirar o setor ${q.name}`} onClick={() => removeSector(q)}><Icon name="trash" /></button>
                </div>
              </div>
              {q.questions.map((x, i) => {
                const set = (p: Partial<Question>) => sector(q.key, { questions: q.questions.map((y, n) => n === i ? { ...y, ...p } : y) });
                return (
                  <div className="step linked" key={i} draggable
                    onDragStart={e => { if ((e.target as HTMLElement).tagName !== 'DIV') return; drag.current = { sector: q.key, i }; e.dataTransfer.effectAllowed = 'move'; }}
                    onDragOver={e => { if (drag.current?.sector === q.key) e.preventDefault(); }}
                    onDrop={e => { e.preventDefault(); if (drag.current?.sector === q.key) sector(q.key, { questions: move(q.questions, drag.current.i, i) }); drag.current = null; }}>
                    <strong>Pergunta</strong>
                    <Area label={`Pergunta ${i + 1} de ${q.name}`} value={x.text} onChange={v => set({ text: v })} />
                    <label className="tag-as">Aparece para a equipe como <input value={x.label} maxLength={40} onChange={e => set({ label: e.target.value })} /></label>
                    <div className="row step-tools">
                      <button className="icon-btn" aria-label="Mover para cima" disabled={i === 0} onClick={() => sector(q.key, { questions: move(q.questions, i, i - 1) })}><Icon name="up" /></button>
                      <button className="icon-btn" aria-label="Mover para baixo" disabled={i === q.questions.length - 1} onClick={() => sector(q.key, { questions: move(q.questions, i, i + 1) })}><Icon name="down" /></button>
                      <span className="grow" />
                      <button className="icon-btn" aria-label="Tirar esta pergunta" onClick={() => sector(q.key, { questions: q.questions.filter((_, n) => n !== i) })}><Icon name="trash" /></button>
                    </div>
                  </div>
                );
              })}
              {q.questions.length < 10 && <button className="add-step linked" onClick={() => sector(q.key, { questions: [...q.questions, { label: 'Resposta', text: '' }] })}><Icon name="plus" /> Adicionar pergunta</button>}
              <div className="step end linked"><strong>Passa para {q.name || 'a equipe'}</strong><p>A equipe recebe a conversa com as respostas prontas.</p></div>
            </div>
          ))}
          <button className="add-step sector-add" onClick={() => edit({ queues: [...d.queues, { key: newKey(), name: 'Novo setor', color: COLORS[d.queues.length % COLORS.length], questions: [] }] })}><Icon name="plus" /> Adicionar setor</button>
        </div>
        <div className="bot-start"><div className="step end"><strong>Ao passar para a equipe, o robô diz</strong><Area label="Ao passar para a equipe" value={d.transferMessage} onChange={v => edit({ transferMessage: v })} /></div></div>
      </section>
      <BotTest draft={d} />
    </div>
  );
}

function BotTest({ draft }: { draft: Draft }) {
  const [lines, setLines] = useState<{ me: boolean; text: string }[]>([]);
  const [state, setState] = useState<TestState>({ queueId: null, collected: [] });
  const [done, setDone] = useState(false);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const started = lines.length > 0;
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [lines]);

  const say = useCallback(async (t: string) => {
    if (!t.trim()) return;
    setErr('');
    try {
      const r = await api('/bot/test', { body: { ...draft, text: t, first: !started, state } });
      setLines(l => [...l, { me: true, text: t }, ...r.messages.map((m: string) => ({ me: false, text: m }))]);
      setState(r.state); setDone(r.done); setText('');
    } catch (e: any) { setErr(e.message); }
  }, [draft, started, state]);
  const restart = () => { setLines([]); setState({ queueId: null, collected: [] }); setDone(false); setErr(''); };

  return (
    <aside className="bot-test" aria-label="Testar o robô">
      <h2>Teste antes de publicar</h2>
      <p className="muted">Converse como se fosse o cliente. Nada é enviado de verdade.</p>
      <div className="bot-lines" aria-live="polite">
        {lines.map((l, i) => <div key={i} className={`bubble${l.me ? ' out' : ' bot'}`}>{l.text}</div>)}
        {done && <div className="got"><strong>A equipe recebe</strong>{state.collected.length === 0 ? <p>A conversa, sem perguntas respondidas.</p> : <dl>{state.collected.map((c, i) => <div key={i}><dt>{c.label}</dt><dd>{c.value}</dd></div>)}</dl>}</div>}
        <div ref={end} />
      </div>
      {err && <div className="error" role="alert">{err}</div>}
      {!started ? <button className="btn lg" onClick={() => say('Oi')}>Começar com “Oi”</button>
        : done ? <button className="btn lg" onClick={restart}>Começar de novo</button>
          : <>
            {state.queueId === null && draft.queues.length > 1 && <div className="chips">{draft.queues.map((q, i) => <button key={q.key} className="pill" onClick={() => say(String(i + 1))}>{i + 1} {q.name}</button>)}</div>}
            <form className="write" onSubmit={e => { e.preventDefault(); say(text); }}>
              <input aria-label="Mensagem de teste" value={text} onChange={e => setText(e.target.value)} placeholder="Escreva como cliente" />
              <button className="send" aria-label="Enviar"><Icon name="send" /></button>
            </form>
            <button className="btn ghost" onClick={restart}>Começar de novo</button>
          </>}
    </aside>
  );
}
