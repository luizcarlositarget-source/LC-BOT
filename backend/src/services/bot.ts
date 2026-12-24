import { z } from 'zod';

/** Regras do robô, sem banco nem WhatsApp: o atendimento real e o teste da tela usam a mesma função. */
export const questionSchema = z.object({
  label: z.string().trim().min(1, 'Dê um nome curto para a resposta').max(40),
  text: z.string().trim().min(1, 'Escreva a pergunta').max(500),
});
export type Question = z.infer<typeof questionSchema>;
export interface BotQueue { id: number; name: string; questions: Question[] }
export interface BotTexts { greeting: string; invalidOption: string; transferMessage: string }
export interface BotState { queueId: number | null; collected: { label: string; value: string }[] }
export interface BotTurn { messages: string[]; state: BotState; done: boolean }

export function buildMenu(greeting: string, queues: { name: string }[]) {
  return `${greeting}\n\n${queues.map((q, i) => `${i + 1} - ${q.name}`).join('\n')}`;
}

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Aceita o número da opção ou o nome do setor ("2", "financeiro", "quero o financeiro"). */
export function pickQueue(text: string, queues: BotQueue[]) {
  const t = norm(text);
  const n = t.match(/^(\d+)[.)]?$/);
  if (n) return queues[Number(n[1]) - 1];
  const words = ` ${t.replace(/[^a-z0-9]+/g, ' ')} `;
  const hits = queues.filter(q => words.includes(` ${norm(q.name).replace(/[^a-z0-9]+/g, ' ').trim()} `));
  return hits.length === 1 ? hits[0] : undefined;
}

export function botTurn(input: { state: BotState; text: string; hasMedia?: boolean; first: boolean }, queues: BotQueue[], t: BotTexts): BotTurn {
  const { state, first } = input;
  const text = input.text.trim();
  const queue = queues.find(q => q.id === state.queueId);

  if (!queue) {
    const enter = (q: BotQueue, intro?: string): BotTurn => {
      const next = { queueId: q.id, collected: [] };
      if (q.questions.length) return { messages: [intro ? `${intro}\n\n${q.questions[0].text}` : q.questions[0].text], state: next, done: false };
      // Setor único sem perguntas: entra direto na fila, sem conversa do robô
      return { messages: intro ? [] : [t.transferMessage], state: next, done: true };
    };
    if (first) {
      if (queues.length === 1) return enter(queues[0], t.greeting);
      return { messages: [buildMenu(t.greeting, queues)], state: { queueId: null, collected: [] }, done: false };
    }
    const chosen = pickQueue(text, queues);
    if (chosen) return enter(chosen);
    return { messages: [buildMenu(t.invalidOption, queues)], state: { queueId: null, collected: [] }, done: false };
  }

  const q = queue.questions[state.collected.length];
  const value = text || (input.hasMedia ? 'Enviou um arquivo' : '');
  const collected = q && value ? [...state.collected, { label: q.label, value }] : state.collected;
  const next = queue.questions[collected.length];
  if (next) return { messages: [next.text], state: { queueId: queue.id, collected }, done: false };
  return { messages: [t.transferMessage], state: { queueId: queue.id, collected }, done: true };
}
