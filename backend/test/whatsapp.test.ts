import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serial } from '../src/lib/serial';
import { textOf, whoIs } from '../src/services/whatsapp';

const msg = (message: object) => ({ key: {}, message }) as Parameters<typeof textOf>[0];

test('lê mensagem temporária, localização e contato; ignora reação', () => {
  assert.equal(textOf(msg({ ephemeralMessage: { message: { extendedTextMessage: { text: 'oi' } } } })).body, 'oi');
  assert.match(textOf(msg({ locationMessage: { degreesLatitude: -3.7, degreesLongitude: -38.5 } })).body, /q=-3.7,-38.5/);
  assert.equal(textOf(msg({ contactMessage: { displayName: 'Ana', vcard: 'BEGIN:VCARD\nTEL;waid=1:+55 11 9\nEND' } })).body, 'Contato: Ana, +55 11 9');
  assert.equal(textOf(msg({ reactionMessage: { text: '👍' } })).body, '');
});

test('tipo desconhecido vira aviso em vez de sumir', () => {
  assert.match(textOf(msg({ orderMessage: {} })).body, /Veja no celular/);
});

test('conversa identificada por código usa o telefone quando o WhatsApp informa', () => {
  assert.deepEqual(whoIs({ remoteJid: '99@lid', senderPn: '5511@s.whatsapp.net' }), { number: '5511', lid: '99@lid', isGroup: false });
  assert.equal(whoIs({ remoteJid: '99@lid' }).number, '99@lid');
  assert.equal(whoIs({ remoteJid: '5511:3@s.whatsapp.net' }).number, '5511');
});

test('tarefas da mesma chave rodam em ordem, mesmo com erro no meio', async () => {
  const out: number[] = [];
  const job = (n: number, ms: number, fail = false) => serial('a', async () => { await new Promise(r => setTimeout(r, ms)); out.push(n); if (fail) throw new Error('x'); });
  await Promise.allSettled([job(1, 20), job(2, 5, true), job(3, 0)]);
  assert.deepEqual(out, [1, 2, 3]);
});
