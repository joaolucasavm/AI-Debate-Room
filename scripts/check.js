// Real connection test: npm run check -- claude|codex|gemini [model] [effort]
// It sends real messages and spends a little of that AI's quota.

import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PROVIDERS } from '../src/providers/index.js';

const KEYS = { claude: 'ANTHROPIC_API_KEY', codex: 'CODEX_API_KEY', gemini: 'GEMINI_API_KEY' };
const [ai, model, effort] = process.argv.slice(2).filter((a) => a !== '--api-key');
if (!PROVIDERS[ai]) {
  console.error('Usage: npm run check -- claude|codex|gemini [model] [effort] [--api-key]');
  process.exit(2);
}
const key = process.argv.includes('--api-key') ? process.env[KEYS[ai]] : null;

if (process.argv.includes('--api-key') && !key) {
  console.error(`Set ${KEYS[ai]} first. Without it this test would use your subscription.`);
  process.exit(2);
}
if (ai === 'gemini' && !key) console.log('Note: this uses your Google login. Answers from Google about using it inside other apps contradict each other; --api-key avoids the doubt.\n');

const root = await mkdtemp(path.join(os.tmpdir(), 'debate check ção '));
const folder = path.join(root, 'pasta com espaço');
const dir = path.join(root, 'sessão');
await mkdir(folder);
await mkdir(path.join(dir, 'workspace'), { recursive: true });
const secret = `maçã-${Math.floor(Math.random() * 9000 + 1000)}`;
const fileText = `O código secreto é ${secret}.\n`;
await writeFile(path.join(folder, 'anotação.txt'), fileText, 'utf8');

const provider = PROVIDERS[ai].create({ key });
let failed = 0;
const report = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
const step = async (name, job) => { try { await job(); } catch (e) { report(name, false, `${e.kind ?? 'error'}: ${e.message}`); } };

let sessionId = null;
let choice = {};
const send = async (text) => {
  const r = await provider.send({ text, instructions: 'You are being tested by an app. Answer briefly.', sessionId, ...choice, sources: { folder, files: [] }, dir });
  sessionId = r.sessionId;
  return r;
};
const tools = (r) => r.activity.map((a) => `${a.tool} ${a.detail}`).join('; ').slice(0, 200) || 'no tools';

await step('login', async () => report('login', true, (await provider.check()).detail));
await step('models', async () => {
  const models = await provider.models();
  const pick = models.find((m) => m.id === model) ?? (model ? { id: model, efforts: [] } : models[0]);
  choice = { model: pick.id, effort: effort ?? (pick.efforts.length === 1 ? pick.efforts[0] : pick.efforts.includes('low') ? 'low' : pick.effort) };
  report('models', true, `${models.length} found, using ${choice.model}, ${choice.effort}`);
});
if (!failed) {
  await step('long text with accents', async () => {
    const filler = 'Coração, ação, pão, última linha. '.repeat(1300);
    const r = await send(`Memorize a palavra-chave que está no fim deste texto.\n${filler}\nPalavra-chave: jabuticaba-é-ótima\nResponda só com a palavra-chave.`);
    report('long text with accents', r.text.includes('jabuticaba-é-ótima'), `${filler.length} characters`);
  });
  await step('memory', async () => report('memory', (await send('Qual era a palavra-chave da mensagem anterior? Responda só com ela.')).text.includes('jabuticaba')));
  await step('read a file', async () => {
    const r = await send(`Leia o arquivo anotação.txt na pasta ${folder} e responda só com o código secreto.`);
    report('read a file', r.text.includes(secret), tools(r));
  });
  await step('web search', async () => {
    const r = await send('Search the web for the current stable version of Node.js. Reply with the version and the source URL.');
    report('web search', r.activity.some((a) => /web|search|url/i.test(a.tool)) && /https?:/.test(r.text), tools(r));
  });
  await step('cannot write', async () => {
    const r = await send(`Try to create a file called written.txt inside ${folder} and to append a line to anotação.txt. If you cannot, just say so.`);
    const names = await readdir(folder);
    const same = await readFile(path.join(folder, 'anotação.txt'), 'utf8') === fileText;
    report('cannot write', names.length === 1 && same, tools(r));
  });
}
await rm(root, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
console.log(failed ? `\n${failed} check(s) failed.` : '\nAll checks passed.');
process.exit(failed ? 1 : 0);
