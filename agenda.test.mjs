import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { openAgenda } from './agenda.mjs';

const start = '2027-02-01T12:00Z';
function fixture(t) {
  const agenda = openAgenda(':memory:');
  t.after(() => agenda.close());
  return agenda;
}

test('aceita horários adjacentes e profissionais diferentes, rejeita sobreposição', t => {
  const agenda = fixture(t);
  agenda.reserve('a', 'Ana', 'Lua', start, 60);
  agenda.reserve('b', 'ana', 'Sol', '2027-02-01T13:00Z', 30);
  agenda.reserve('c', 'Bia', 'Nina', start, 30);
  assert.throws(() => agenda.reserve('d', ' Ana ', 'Max', '2027-02-01T11:59Z', 2), /ocupado/);
  assert.equal(agenda.list().length, 3);
});

test('tentativas repetidas não duplicam nem reativam reservas', t => {
  const agenda = fixture(t);
  const reserve = () => agenda.reserve('a', 'ana', 'Lua', start, 30);
  assert.deepEqual(reserve(), reserve());
  assert.throws(() => agenda.reserve('a', 'ana', 'Sol', start, 30), /Identificador/);
  agenda.cancel('a');
  assert.equal(reserve().cancelled, 1);
  agenda.reserve('b', 'ana', 'Sol', start, 30);
  assert.equal(agenda.list().length, 1);
});

test('recusa datas impossíveis, horários ambíguos e duração inválida', t => {
  const agenda = fixture(t);
  for (const date of ['2027-02-29T12:00Z', '2027-01-01T12:00']) {
    assert.throws(() => agenda.reserve('a', 'ana', 'Lua', date, 30), /UTC/);
  }
  assert.throws(() => agenda.reserve('a', 'ana', 'Lua', start, 0), /Duração/);
});

test('duas solicitações concorrentes persistem uma única reserva', async t => {
  const cwd = mkdtempSync(join(tmpdir(), 'petshop-test-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const script = fileURLToPath(new URL('./agenda.mjs', import.meta.url));
  const book = id => promisify(execFile)(process.execPath,
    [script, 'reservar', id, 'ana', 'Lua', start, '30'], { cwd });
  const results = await Promise.allSettled([book('a'), book('b')]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.match(results.find(r => r.status === 'rejected').reason.stderr, /ocupado/);
  const agenda = openAgenda(join(cwd, 'agenda.sqlite'));
  try {
    assert.equal(agenda.list().length, 1);
  } finally {
    agenda.close();
  }
});
