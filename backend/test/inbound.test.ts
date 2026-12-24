import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMenu } from '../src/services/bot';
import { isWithinBusinessHours } from '../src/services/inbound';

test('menu lista setores numerados', () => {
  assert.equal(buildMenu('Olá!', [{ name: 'Suporte' }, { name: 'Financeiro' }]), 'Olá!\n\n1 - Suporte\n2 - Financeiro');
});

test('horário de atendimento', () => {
  const s = { businessHoursEnabled: 'true', businessHoursStart: '08:00', businessHoursEnd: '18:00', businessDays: '1,2,3,4,5' };
  assert.equal(isWithinBusinessHours(s, new Date(2026, 10, 30, 9, 0)), true);   // segunda 09:00
  assert.equal(isWithinBusinessHours(s, new Date(2026, 10, 30, 19, 0)), false); // segunda 19:00
  assert.equal(isWithinBusinessHours(s, new Date(2026, 10, 29, 10, 0)), false); // domingo
  assert.equal(isWithinBusinessHours({ businessHoursEnabled: 'false' }, new Date(2026, 10, 29, 3, 0)), true);
});
