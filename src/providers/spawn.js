// Opens the CLIs in the background: no visible terminal, text only through stdin, UTF-8 everywhere.

import { spawn, execFile } from 'node:child_process';
import { StringDecoder } from 'node:string_decoder';
import path from 'node:path';

export class ProviderError extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }
}

const system32 = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32');

/** Finds a CLI on the PATH (never in the current folder), preferring the .exe. */
export function locate(name) {
  return new Promise((resolve, reject) => {
    execFile(path.join(system32, 'where.exe'), [`$PATH:${name}`], { cwd: system32, windowsHide: true, encoding: 'buffer' }, (error, stdout) => {
      // where.exe answers in the console code page, so accents may break: search the PATH again by hand.
      const names = [...new Set(stdout.toString('latin1').split(/\r?\n/).filter(Boolean).map((l) => path.win32.basename(l).toLowerCase()))];
      const pick = names.find((n) => n.endsWith('.exe')) ?? names.find((n) => n.endsWith('.cmd'));
      if (!pick) return reject(new ProviderError('missing', `${name} was not found on this computer.`));
      resolve(pick);
    });
  }).then(async (file) => {
    const { existsSync } = await import('node:fs');
    const dirs = (process.env.PATH ?? '').split(';').map((d) => d.replace(/"/g, '').trim()).filter((d) => path.win32.isAbsolute(d));
    const dir = dirs.find((d) => existsSync(path.join(d, file)));
    if (!dir) throw new ProviderError('missing', `${name} was not found on this computer.`);
    return path.join(dir, file);
  });
}

// Every key and provider switch that could change who pays. Each AI gets back only its own key.
const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX',
  'CLAUDE_CODE_USE_FOUNDRY', 'CODEX_API_KEY', 'OPENAI_API_KEY', 'OPENAI_BASE_URL', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_GENAI_USE_VERTEXAI'];
// Set when the app itself is opened from inside Claude Code.
const NESTED = ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_CODE_EXECPATH', 'CLAUDE_EFFORT', 'ELECTRON_RUN_AS_NODE'];

const secrets = new Set();

/** Removes keys from any text that will be shown or saved. */
export function redact(text) {
  let clean = String(text);
  for (const s of secrets) clean = clean.replaceAll(s, '[key removed]');
  return clean.replace(/\b(sk-[\w-]{12,}|AIza[\w-]{20,}|gh[pousr]_\w{20,})/g, '[key removed]');
}

export function cleanEnv(own = {}) {
  Object.values(own).forEach((s) => secrets.add(s));
  const drop = new Set([...BILLING, ...NESTED]);
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !drop.has(k.toUpperCase())));
  return { ...env, ...own };
}

const live = new Set();

export function killTree(child) {
  if (!child?.pid || child.exitCode !== null) return;
  execFile(path.join(system32, 'taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {});
}

export function killAll() { for (const child of live) killTree(child); }

function quoteForCmd(arg) {
  if (/["%!^&|<>\r\n]/.test(arg)) throw new ProviderError('error', `This path or name has a character that cmd.exe cannot receive safely: ${arg}`);
  return /[\s()]/.test(arg) ? `"${arg}"` : arg;
}

/** Runs one process. `onStart` receives the child, `onLine` every stdout line. */
export function run(file, args, { cwd, env = cleanEnv(), stdin = '', onLine = () => {}, onStart = () => {} } = {}) {
  return new Promise((resolve, reject) => {
    const options = { cwd, env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] };
    let child;
    try {
      child = file.toLowerCase().endsWith('.cmd')
        ? spawn(path.join(system32, 'cmd.exe'), ['/d', '/s', '/c', `"${[file, ...args].map(quoteForCmd).join(' ')}"`], { ...options, windowsVerbatimArguments: true })
        : spawn(file, args, options);
    } catch (e) { reject(e); return; }
    live.add(child);
    onStart(child);
    let stdout = '';
    let stderr = '';
    let pending = '';
    const out = new StringDecoder('utf8');
    const err = new StringDecoder('utf8');
    child.stdout.on('data', (chunk) => {
      const text = out.write(chunk);
      stdout += text;
      const lines = (pending + text).split(/\r?\n/);
      pending = lines.pop();
      lines.forEach((l) => l.trim() && onLine(l));
    });
    child.stderr.on('data', (chunk) => { stderr += err.write(chunk); });
    child.stdin.on('error', () => {}); // the process may end before reading everything
    child.on('error', (e) => { live.delete(child); reject(new ProviderError('missing', e.message)); });
    child.on('close', (code) => {
      live.delete(child);
      if (pending.trim()) onLine(pending);
      resolve({ code, stdout, stderr });
    });
    child.stdin.end(stdin, 'utf8');
  });
}

/** Turns what a CLI printed into a cause the screen can explain. */
export function explain(text, fallback = 'error') {
  const t = redact(text);
  const kinds = [
    ['auth', /not logged in|log ?in again|please run \/login|authentication|unauthori[sz]ed|invalid api key|invalid x-api-key|oauth token|\b401\b|sign in/i],
    ['limit', /usage limit|usage credits|hit your (?:\w+ )?limit|limit reached|rate.?limit|quota|exhausted|too many requests|\b429\b|credit balance|billing|overloaded|\b529\b/i],
    ['network', /enotfound|econnrefused|econnreset|etimedout|eai_again|network|dns|unable to connect|connection (?:error|refused|reset)|failed to connect|stream disconnected|offline/i],
  ];
  const kind = kinds.find(([, re]) => re.test(t))?.[0] ?? fallback;
  return new ProviderError(kind, t.trim().slice(-1500) || 'The CLI ended without an answer.');
}

/** Shared by the adapters: runs a send, remembers the process and tells a cancel from a failure. */
export function createRunner() {
  let child = null;
  let canceled = false;
  return {
    async run(file, args, options) {
      canceled = false;
      const result = await run(file, args, { ...options, onStart: (c) => { child = c; } });
      child = null;
      if (canceled) throw new ProviderError('canceled', 'Canceled.');
      return result;
    },
    cancel() { canceled = true; killTree(child); },
  };
}

export const parseLine = (line) => { try { return JSON.parse(line); } catch { return null; } };

/** Stops when the CLI says that another model answered. A version date at the end does not count. */
export function assertServed(wanted, served) {
  const plain = (m) => m.replace(/\[.*\]$/, '').replace(/-\d{8}$/, '');
  for (const m of served) {
    const alias = !/\d/.test(wanted) && m.includes(`-${wanted}-`); // "opus" is the latest Opus
    if (plain(m) !== plain(wanted) && !alias) throw new ProviderError('model', `You chose ${wanted}, but ${m} answered.`);
  }
}

export const MODEL_NAME = /^[A-Za-z0-9][\w.:/@[\]-]*$/;

// A session file could be edited by hand, so its id must never look like an option.
const SESSION_ID = /^[A-Za-z0-9][\w-]*$/;

export function assertChoice(model, effort, efforts, sessionId = null) {
  if (sessionId !== null && !SESSION_ID.test(sessionId)) throw new ProviderError('error', 'This session has an invalid conversation id.');
  if (!MODEL_NAME.test(model ?? '')) throw new ProviderError('error', `Invalid model name: ${model}`);
  if (effort && !efforts.includes(effort)) throw new ProviderError('error', `Invalid effort: ${effort}`);
}
