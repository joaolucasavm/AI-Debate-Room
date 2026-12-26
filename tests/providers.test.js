// The adapters run against fake .cmd programs: no network and no quota.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createClaude } from '../src/providers/claude.js';
import { createCodex } from '../src/providers/codex.js';
import { createGemini, parseModels, callSettings } from '../src/providers/gemini.js';
import { cleanEnv, explain, assertChoice, locate } from '../src/providers/spawn.js';

const root = mkdtempSync(path.join(os.tmpdir(), 'debate tests ção '));
const bin = path.join(root, 'bin');
const dir = path.join(root, 'sessão um');
const folder = path.join(root, 'pasta com espaço');
for (const d of [bin, path.join(dir, 'workspace'), folder]) mkdirSync(d, { recursive: true });
const script = path.join(import.meta.dirname, 'fixtures', 'fake-cli.mjs');
for (const name of ['claude', 'codex', 'agy']) writeFileSync(path.join(bin, `${name}.cmd`), `@"%FAKE_NODE%" "%FAKE_SCRIPT%" ${name} %*\r\n`);
process.env.FAKE_NODE = process.execPath;
process.env.FAKE_SCRIPT = script;

const plan = path.join(root, 'plan.json');
const logFile = path.join(root, 'log.jsonl');
// Only the fake programs are on the PATH, so a real CLI can never be called from here.
process.env.PATH = `${bin};${path.join(process.env.SystemRoot, 'System32')}`;
process.env.FAKE_CLI_PLAN = plan;
process.env.FAKE_CLI_LOG = logFile;
test.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));

const answers = (list) => { writeFileSync(plan, JSON.stringify(list)); writeFileSync(logFile, ''); };
const calls = () => readFileSync(logFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const LONG = `Ação "citada" & %PATH% ^ | <b>\n${'coração '.repeat(6000)}fim`;
const base = { text: LONG, instructions: 'REGRAS', effort: 'low', dir, sources: { folder, files: [] } };

const claudeOk = [
  { type: 'system', subtype: 'init', session_id: 'c-1' },
  { type: 'assistant', message: { content: [{ type: 'text', text: 'Vou ler.' }, { type: 'tool_use', name: 'Read', input: { file_path: 'a.md' } }] } },
  { type: 'assistant', parent_tool_use_id: 'x', message: { content: [{ type: 'text', text: 'inner' }] } },
  { type: 'assistant', message: { content: [{ type: 'text', text: 'Pronto, ação.' }] } },
  { type: 'result', is_error: false, result: 'Pronto, ação.', session_id: 'c-1' },
];

test('claude: read-only tools, text only through stdin, own session', async () => {
  answers([{ name: 'claude', when: ['-p'], stdout: claudeOk }]);
  const seen = [];
  const r = await createClaude().send({ ...base, model: 'opus', name: 'A', onStatus: (s) => seen.push(s) });
  assert.deepEqual([r.text, r.sessionId], ['Vou ler.\n\nPronto, ação.', 'c-1']);
  assert.deepEqual(r.activity, [{ tool: 'Read', detail: 'a.md' }]);
  assert.ok(seen.includes('reading'));
  const [c] = calls();
  assert.equal(c.stdin, LONG);
  assert.ok(!c.args.join(' ').includes('coração'));
  assert.equal(c.args[c.args.indexOf('--tools') + 1], 'Read,Grep,Glob,WebSearch,WebFetch');
  for (const flag of ['--restricted', '--safe-mode', '--strict-mcp-config', '--session-id']) assert.ok(c.args.includes(flag), flag);
  assert.equal(c.args[c.args.indexOf('--add-dir') + 1], folder);
  assert.equal(path.basename(c.cwd), 'workspace');
  assert.equal(readFileSync(path.join(dir, 'instructions-A.md'), 'utf8'), 'REGRAS');
});

test('claude: resumes by id', async () => {
  answers([{ name: 'claude', when: ['--resume'], stdout: claudeOk }]);
  await createClaude().send({ ...base, model: 'opus', sessionId: 'c-1' });
  const [c] = calls();
  assert.equal(c.args[c.args.indexOf('--resume') + 1], 'c-1');
  assert.ok(!c.args.includes('--session-id'));
});

test('claude: login and error causes', async () => {
  answers([{ name: 'claude', when: ['auth'], stdout: '{"loggedIn":false}', code: 1 }, { name: 'claude', when: ['-p'], stdout: [{ type: 'result', is_error: true, result: "You've hit your usage limit" }], code: 1 }]);
  await assert.rejects(createClaude().check(), { kind: 'auth' });
  await assert.rejects(createClaude().send({ ...base, model: 'opus' }), { kind: 'limit' });
});

const codexOk = [
  { type: 'thread.started', thread_id: 't-1' },
  { type: 'item.completed', item: { type: 'web_search', query: 'node' } },
  { type: 'item.completed', item: { type: 'agent_message', text: 'Olá, ação.' } },
  { type: 'turn.completed' },
];
const features = { name: 'codex', when: ['features'], stdout: 'apps stable true\nhooks stable true\nshell_tool stable true\nunified_exec stable true\nmemories removed false\n' };

test('codex: read-only sandbox on the first message and on resume', async () => {
  answers([features, { name: 'codex', when: ['exec'], stdout: codexOk }]);
  const first = await createCodex().send({ ...base, model: 'gpt-x' });
  assert.deepEqual([first.text, first.sessionId], ['Olá, ação.', 't-1']);
  await createCodex().send({ ...base, model: 'gpt-x', sessionId: 't-1' });
  const [one, two] = calls().filter((c) => c.args[0] === 'exec');
  assert.equal(one.args[one.args.indexOf('-s') + 1], 'read-only');
  assert.ok(two.args.includes('resume') && two.args.includes('sandbox_mode=read-only') && two.args.includes('t-1'));
  for (const c of [one, two]) {
    assert.ok(c.args.includes('--ignore-user-config') && c.args.includes('include_environment_context=false'));
    assert.ok(c.args.includes('apps') && c.args.includes('hooks'));
    assert.ok(c.args.includes('--ignore-rules') && c.args.includes('shell_environment_policy.inherit=core'));
    assert.ok(!c.args.some((a) => /danger|bypass|workspace-write/.test(a)));
  }
  assert.ok(one.stdin.startsWith('REGRAS') && one.stdin.endsWith(LONG));
  assert.match(one.stdin, /Commands that only list, read or search the sources are allowed/, 'the prompt forbids commands, but Codex reads through them');
  assert.equal(first.sent, one.stdin, 'View raw shows exactly what was sent');
  assert.equal(two.stdin, LONG);
});

test('codex: no commands at all without sources', async () => {
  answers([features, { name: 'codex', when: ['exec'], stdout: codexOk }]);
  await createCodex().send({ ...base, model: 'gpt-x', sources: null });
  assert.ok(calls().find((c) => c.args[0] === 'exec').args.includes('shell_tool'));
});

test('codex: a failed turn is an error, and only listed models show', async () => {
  answers([features, { name: 'codex', when: ['exec'], stdout: [{ type: 'turn.failed', error: { message: '401 Unauthorized' } }], code: 1 },
    { name: 'codex', when: ['debug'], stdout: JSON.stringify({ models: [{ slug: 'a', visibility: 'list', supported_reasoning_levels: [{ effort: 'high' }] }, { slug: 'b', visibility: 'hide' }] }) }]);
  await assert.rejects(createCodex().send({ ...base, model: 'gpt-x' }), { kind: 'auth' });
  assert.deepEqual((await createCodex().models()).map((m) => m.id), ['a']);
});

const geminiOk = [
  { event: 'init', conversation_id: 'g-1', init: {} },
  { event: 'step_update', step_update: { step_index: 1, state: 'DONE', step_type: 'tool', tool_info: { name: 'read_file', parameters: { path: 'a.md' } } } },
  { event: 'step_update', step_update: { step_index: 2, state: 'ACTIVE', step_type: 'agent_response', text_delta: 'Olá, ' } },
  { event: 'step_update', step_update: { step_index: 2, state: 'DONE', step_type: 'agent_response', text_delta: 'ação.' } },
  { event: 'result', result: { conversation_id: 'g-1', status: 'SUCCESS', response: 'Olá, ação.' } },
];

test('gemini: message as JSON through stdin, writing and commands denied', async () => {
  answers([{ name: 'agy', when: ['--mode'], stdout: geminiOk }]);
  const r = await createGemini({ key: 'k-gemini' }).send({ ...base, model: 'gemini-x-medium', effort: 'medium', name: 'B' });
  assert.deepEqual([r.text, r.sessionId, r.activity[0].tool], ['Olá, ação.', 'g-1', 'read_file']);
  const [c] = calls();
  assert.equal(JSON.parse(c.stdin).message.content, `REGRAS\n\n${LONG}`);
  assert.equal(c.args[c.args.indexOf('--mode') + 1], 'plan');
  assert.ok(!c.args.includes('--add-dir'), 'agy runs the hooks of an added folder');
  assert.ok(!JSON.parse(readFileSync(path.join(dir, 'gemini-settings-B.json'), 'utf8')).trustedWorkspaces.includes(folder));
  assert.ok(!c.args.includes('-p') && !c.args.includes('--effort') && !c.args.includes('--dangerously-skip-permissions'));
  const settings = readFileSync(path.join(dir, 'gemini-settings-B.json'), 'utf8');
  assert.ok(!settings.includes('k-gemini'), 'the key is never written to disk');
  const { permissions, modelProvider } = JSON.parse(settings);
  assert.equal(modelProvider, 'gemini');
  assert.ok(permissions.deny.includes('write_file(*)') && permissions.deny.includes('command(*)'));
  assert.equal(callSettings({ workspace: 'w' }).modelProvider, undefined);
});

test('gemini: a refused run is an error even with exit code 0; old versions are refused', async () => {
  answers([{ name: 'agy', when: ['--mode'], stdout: [{ event: 'result', result: { status: 'ERROR', error: 'quota exhausted' } }], code: 0 }, { name: 'agy', when: ['--version'], stdout: '1.2.15' }]);
  await assert.rejects(createGemini().send({ ...base, model: 'gemini-x' }), { kind: 'limit' });
  await assert.rejects(createGemini().check(), { kind: 'missing' });
  assert.deepEqual(parseModels('gemini-x-high   X (High)\n').map((m) => [m.id, m.effort]), [['gemini-x-high', 'high']]);
});

test('gemini: one call at a time, even on both sides', async () => {
  answers([{ name: 'agy', when: ['--mode'], stdout: geminiOk, delay: 400 }]);
  await Promise.all(['A', 'B'].map((name) => createGemini().send({ ...base, model: 'gemini-x', name })));
  const [one, two] = calls();
  assert.ok(two.at - one.at >= 400, 'the second starts after the first ends');
});

test('the model that answered must be the one chosen', async () => {
  const from = (model) => [{ type: 'assistant', message: { model, content: [{ type: 'text', text: 'ok' }] } }, { type: 'result', is_error: false, session_id: 'c' }];
  const ask = async (chosen, served) => { answers([{ name: 'claude', when: ['-p'], stdout: from(served) }]); return createClaude().send({ ...base, model: chosen }); };
  assert.equal((await ask('claude-sonnet-5-5', 'claude-sonnet-5-5')).model, 'claude-sonnet-5-5');
  assert.equal((await ask('claude-haiku-4-5', 'claude-haiku-4-5-20251001')).model, 'claude-haiku-4-5-20251001');
  assert.equal((await ask('opus', 'claude-opus-5-6')).model, 'claude-opus-5-6');
  await assert.rejects(ask('claude-sonnet-5-5', 'claude-sonnet-5-6'), { kind: 'model' });
  await assert.rejects(ask('claude-opus-5', 'claude-opus-5-6'), { kind: 'model' });
  answers([{ name: 'agy', when: ['--mode'], stdout: [{ event: 'init', init: { model: 'claude-opus-5-5-high' } }, ...geminiOk.slice(1)] }]);
  await assert.rejects(createGemini().send({ ...base, model: 'gemini-x' }), { kind: 'model' });
});

test('each list shows exact versions of its own brand', async () => {
  const claude = await createClaude().models();
  assert.ok(claude.some((m) => m.label === 'Sonnet 5.5') && claude.every((m) => /^claude-\w+-\d/.test(m.id)));
  assert.deepEqual(parseModels('gemini-x-low  X\nclaude-opus-5-5-high  Opus\n').map((m) => m.id), ['gemini-x-low']);
});

test('keys: each AI gets only its own, and a subscription gets none', async () => {
  Object.assign(process.env, { ANTHROPIC_API_KEY: 'env-a', CODEX_API_KEY: 'env-c', OPENAI_API_KEY: 'env-o', GEMINI_API_KEY: 'env-g' });
  try {
    answers([features, { name: 'claude', when: ['-p'], stdout: claudeOk }, { name: 'codex', when: ['exec'], stdout: codexOk }, { name: 'agy', when: ['--mode'], stdout: geminiOk }]);
    const names = ['ANTHROPIC_API_KEY', 'CODEX_API_KEY', 'OPENAI_API_KEY', 'GEMINI_API_KEY'];
    for (const [create, own] of [[createClaude, 0], [createCodex, 1], [createGemini, 3]]) {
      for (const key of [null, 'my-key']) {
        writeFileSync(logFile, '');
        await create({ key }).send({ ...base, model: 'x-low' });
        const c = calls().at(-1);
        assert.deepEqual(names.map((n) => c.env[n]), names.map((_, i) => (key && i === own ? key : undefined)));
        assert.ok(!c.args.join(' ').includes('my-key'));
      }
    }
  } finally { for (const n of ['ANTHROPIC_API_KEY', 'CODEX_API_KEY', 'OPENAI_API_KEY', 'GEMINI_API_KEY']) delete process.env[n]; }
  assert.equal(cleanEnv().ANTHROPIC_API_KEY, undefined);
});

test('cancel ends the process and says so', async () => {
  answers([{ name: 'claude', when: ['-p'], hang: true }]);
  const p = createClaude();
  const sending = assert.rejects(p.send({ ...base, model: 'opus' }), { kind: 'canceled' });
  while (!calls().length) await new Promise((f) => setTimeout(f, 50));
  p.cancel();
  await sending;
});

test('names that could reach a command line are refused', async () => {
  for (const bad of ['a b', '--x', 'a&calc', 'a"b', '', undefined]) assert.throws(() => assertChoice(bad, 'low', ['low']));
  assert.throws(() => assertChoice('ok', 'evil', ['low']));
  answers([{ name: 'claude', when: ['-p'], stdout: claudeOk }]);
  await assert.rejects(createClaude().send({ ...base, model: 'opus', sources: { folder: `${folder}%PATH%&calc` } }));
  assert.equal(calls().length, 0);
});

test('an edited session cannot turn its id into an option', async () => {
  answers([features]);
  for (const create of [createClaude, createCodex, createGemini]) {
    await assert.rejects(create().send({ ...base, model: 'm', sessionId: '--dangerously-bypass-approvals-and-sandbox' }), /invalid conversation id/);
  }
  assert.equal(calls().length, 0);
});

test('a login billed by use is not taken for a subscription', async () => {
  answers([{ name: 'codex', when: ['login'], stdout: 'Logged in using an API key - sk-***' }, { name: 'claude', when: ['auth'], stdout: '{"loggedIn":true,"authMethod":"console"}' }]);
  await assert.rejects(createCodex().check(), { kind: 'billing' });
  await assert.rejects(createClaude().check(), { kind: 'billing' });
  answers([{ name: 'codex', when: ['login'], stdout: 'Logged in using ChatGPT' }, { name: 'claude', when: ['auth'], stdout: '{"loggedIn":true,"authMethod":"claude.ai"}' }]);
  assert.ok((await createCodex().check()).ok && (await createClaude().check()).ok);
});

test('keys never reach an error message', async () => {
  answers([{ name: 'claude', when: ['-p'], stdout: '', stderr: 'invalid api key odd-secret-1 and sk-abcdefghijklmnop', code: 1 }]);
  await assert.rejects(createClaude({ key: 'odd-secret-1' }).send({ ...base, model: 'opus' }), (e) => e.kind === 'auth' && !/odd-secret|abcdefgh/.test(e.message));
});

test('a missing CLI and the cause of each error are explained', async () => {
  await assert.rejects(locate('not-a-real-cli'), { kind: 'missing' });
  assert.equal(explain('getaddrinfo ENOTFOUND api').kind, 'network');
  assert.equal(explain('Please run /login').kind, 'auth');
  assert.equal(explain('429 Too Many Requests').kind, 'limit');
  assert.equal(explain('boom').kind, 'error');
  assert.ok(existsSync(bin));
});
