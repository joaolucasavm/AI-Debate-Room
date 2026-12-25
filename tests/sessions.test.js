import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createSessions } from '../src/app/sessions.js';
import { newDebate } from '../src/engine/debate.js';

const root = mkdtempSync(path.join(os.tmpdir(), 'debate sessions ção '));
test.after(() => rmSync(root, { recursive: true, force: true }));
const sessions = createSessions(path.join(root, 'sessions'), (ai) => ai.toUpperCase());
const seat = { ai: 'claude', model: 'm', effort: 'low' };
const make = (id, extra = {}) => ({ ...newDebate({ id, caseText: 'Ação?\nmore', config: { A: seat, B: seat, judge: seat }, prompts: {} }), ...extra });

test('loose files are copied, even with the same name', () => {
  const from = ['um', 'dois'].map((d) => { mkdirSync(path.join(root, d)); const f = path.join(root, d, 'anotação.txt'); writeFileSync(f, d); return f; });
  const { files } = sessions.create(from);
  assert.deepEqual(files.map((f) => readFileSync(f, 'utf8')), ['um', 'dois']);
  assert.notEqual(files[0], files[1]);
});

test('a session is saved, listed and loaded again', () => {
  const { id } = sessions.create([]);
  const s = make(id, { messages: [{ n: 1, from: 'A', text: 'Olá, ação.', corrections: [], notices: [] }] });
  sessions.save(s);
  assert.deepEqual(sessions.load(id), JSON.parse(JSON.stringify(s)));
  assert.equal(sessions.list()[0].title, 'Ação?');
  assert.match(readFileSync(path.join(sessions.dirOf(id), 'transcript.md'), 'utf8'), /Side A \(CLAUDE, m, low\)[\s\S]*Olá, ação\./);
});

test('the verdict carries the reservations at the top', () => {
  const plain = make('a', { result: { version: 1, output: '# Done', reservations: null } });
  assert.equal(sessions.verdictMarkdown(plain), '# Done\n');
  const held = make('b', { result: { version: 1, output: '# Done', reservations: { summary: 'Too fast.', quotes: [{ message: 3, quote: 'ok', problem: 'Why?' }] } } });
  assert.match(sessions.verdictMarkdown(held), /^> \*\*With reservations\.\*\* Too fast\.[\s\S]*Message 3[\s\S]*# Done/);
});

test('a session id cannot leave the sessions folder', () => {
  for (const bad of ['..', '../x', 'a/b', 'a\\b', '']) assert.throws(() => sessions.dirOf(bad));
});
