import { test } from 'node:test';
import assert from 'node:assert/strict';
import { brandingSchema, packSchema, parseOrFail, readPackFile } from '../src/services/company';

test('personalização modelo é válida, sem marca de empresa, e as respostas apontam para setores existentes', () => {
  const p = readPackFile('modelo');
  assert.equal(p.marca.companyName, null);
  const setores = p.setores.map(s => s.name);
  for (const r of p.respostas) if (r.setor) assert.ok(setores.includes(r.setor), r.shortcut);
});

test('nome de empresa não sai da pasta empresas', () => {
  assert.throws(() => readPackFile('../package'), /EMPRESA inválida/);
  assert.throws(() => readPackFile('nao-existe'), /Não existe personalização/);
});

test('marca recusa cor e imagem inválidas', () => {
  assert.equal(brandingSchema.safeParse({ primaryColor: 'red;}' }).success, false);
  assert.equal(brandingSchema.safeParse({ logo: 'https://exemplo.com/logo.png' }).success, false);
  assert.equal(brandingSchema.safeParse({ logo: `data:image/png;base64,${'A'.repeat(800_000)}` }).success, false);
  assert.equal(parseOrFail(brandingSchema, { companyName: '  ' }).companyName, null);
});

test('arquivo que não é do LC BOT é recusado', () => {
  assert.throws(() => parseOrFail(packSchema, { a: 1 }, 'inválido: '), /inválido/);
});
