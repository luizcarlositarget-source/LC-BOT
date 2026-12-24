import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BotQueue, BotState, botTurn } from '../src/services/bot';
import { suggestBalance } from '../src/services/live';
import { suggestReplies } from '../src/services/suggest';

const texts = { greeting: 'Olá!', invalidOption: 'Não entendi.', transferMessage: 'Já vai.' };
const queues: BotQueue[] = [
  { id: 7, name: 'Suporte', questions: [{ label: 'Evento', text: 'Qual evento?' }, { label: 'Problema', text: 'O que houve?' }] },
  { id: 9, name: 'Financeiro', questions: [] },
];
const zero: BotState = { queueId: null, collected: [] };
const say = (state: BotState, text: string, hasMedia = false, qs = queues) => botTurn({ state, text, hasMedia, first: false }, qs, texts);

test('robô: menu, perguntas na ordem e entrega à equipe com as respostas', () => {
  const a = botTurn({ state: zero, text: 'oi', first: true }, queues, texts);
  assert.deepEqual(a.messages, ['Olá!\n\n1 - Suporte\n2 - Financeiro']);
  const b = say(a.state, 'preciso do suporte, por favor');
  assert.deepEqual([b.messages, b.done], [['Qual evento?'], false]);
  const c = say(b.state, 'Congresso X');
  assert.deepEqual(c.messages, ['O que houve?']);
  const d = say(c.state, '', true);
  assert.deepEqual([d.messages, d.done], [['Já vai.'], true]);
  assert.deepEqual(d.state, { queueId: 7, collected: [{ label: 'Evento', value: 'Congresso X' }, { label: 'Problema', value: 'Enviou um arquivo' }] });
});

test('robô: opção inválida, setor sem perguntas e setor único', () => {
  assert.match(say(zero, '9').messages[0], /^Não entendi/);
  assert.match(say(zero, 'suporte ou financeiro?').messages[0], /^Não entendi/);
  assert.deepEqual([say(zero, '2').messages, say(zero, '2').done], [['Já vai.'], true]);
  const first = (qs: BotQueue[]) => botTurn({ state: zero, text: 'oi', first: true }, qs, texts);
  assert.deepEqual(first([queues[0]]).messages, ['Olá!\n\nQual evento?']);
  assert.deepEqual([first([queues[1]]).messages, first([queues[1]]).done], [[], true]);
});

test('robô: pergunta apagada no meio da conversa não trava o cliente', () => {
  assert.equal(say({ queueId: 9, collected: [{ label: 'x', value: 'y' }] }, 'oi').done, true);
});

test('sugestões usam as palavras do cliente e respeitam o setor', () => {
  const rs = [
    { id: 1, shortcut: 'certificado', content: 'Vou verificar o seu certificado.', queue_id: 7 },
    { id: 2, shortcut: 'pagamento', content: 'Vou verificar o pagamento.', queue_id: 9 },
    { id: 3, shortcut: 'ola', content: 'Olá!', queue_id: null },
  ];
  assert.deepEqual(suggestReplies('Não consigo abrir meus certificados', rs, 7).map(r => r.id), [1]);
  assert.deepEqual(suggestReplies('pagamento', rs, 7), []);
});

test('redistribuição só sugere quando ajuda e respeita setor e presença', () => {
  const ag = (id: number, open: number, online = true, queue_ids: number[] = []) => ({ id, name: `A${id}`, open, online, queue_ids });
  const mv = [1, 2, 3].map(id => ({ id, user_id: 1, queue_id: 7 }));
  assert.deepEqual(suggestBalance([ag(1, 8), ag(2, 4)], mv)?.ticketIds, [1, 2]);
  assert.equal(suggestBalance([ag(1, 5), ag(2, 4)], mv), null);
  assert.equal(suggestBalance([ag(1, 8), ag(2, 0, false)], mv), null);
  assert.equal(suggestBalance([ag(1, 8), ag(2, 0, true, [9])], mv), null);
});
