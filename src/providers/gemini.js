// Gemini through the Antigravity CLI. Written from the official documentation
// (antigravity.google/docs/cli/headless and /reference) and checked with `npm run check -- gemini`.

import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { locate, run, cleanEnv, createRunner, explain, parseLine, assertChoice, assertServed, ProviderError } from './spawn.js';

const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const OLDEST = [1, 2, 16]; // older versions could lose the answer when the output was redirected
const slash = (p) => p.replace(/\\/g, '/');

// One call at a time, even with Gemini on both sides.
let queue = Promise.resolve();
function inTurn(job) {
  const mine = queue.then(job);
  queue = mine.catch(() => {});
  return mine;
}

export function parseModels(stdout) {
  const rows = stdout.split(/\r?\n/).map((l) => /^\s*([a-z0-9][\w.-]*)(?:\s{2,}|\t|\s*$)(.*)$/.exec(l)).filter((m) => m && /^gemini-/.test(m[1])); // Antigravity also offers other brands; this seat is Gemini only
  return rows.map(([, id, label]) => {
    const fixed = EFFORTS.find((e) => id.endsWith(`-${e}`)); // e.g. gemini-4-neon-medium
    return { id, label: label.trim() || id, efforts: fixed ? [fixed] : EFFORTS, effort: fixed ?? 'high' };
  });
}

/** Settings for this call only: `--settings` is never saved to disk by the CLI. */
export function callSettings({ workspace, folder, apiKey }) {
  const readable = [workspace, folder].filter(Boolean).map((p) => `read_file(${slash(p)})`);
  return {
    ...(apiKey ? { modelProvider: 'gemini' } : {}),
    trustedWorkspaces: [workspace],
    permissions: {
      allow: [...readable, 'read_url(*)'],
      deny: ['write_file(*)', 'command(*)', 'execute_url(*)', 'download_url(*)', 'mcp(*)'],
    },
  };
}

export function createGemini({ key = null } = {}) {
  const runner = createRunner();
  let waiting = 0;
  let dropped = false;
  const env = () => cleanEnv(key ? { GEMINI_API_KEY: key } : {});

  async function version(file) {
    const { stdout, stderr } = await run(file, ['--version'], { env: env() });
    const found = /(\d+)\.(\d+)\.(\d+)/.exec(stdout + stderr);
    if (!found) throw explain(stderr || stdout);
    const v = found.slice(1).map(Number);
    const diff = v.map((n, i) => n - OLDEST[i]).find((d) => d !== 0) ?? 0;
    if (diff < 0) throw new ProviderError('missing', `Antigravity CLI ${found[0]} is too old. Update it to ${OLDEST.join('.')} or newer.`);
    return found[0];
  }

  async function models() {
    const file = await locate('agy');
    const { code, stdout, stderr } = await run(file, ['models'], { env: env() });
    const list = parseModels(stdout);
    if (code !== 0 || !list.length) throw explain(stderr || stdout);
    return list;
  }

  return {
    async check() {
      const v = await version(await locate('agy'));
      if (!key) await models(); // fails when the login is missing
      return { ok: true, detail: key ? 'API key saved' : `Antigravity CLI ${v}` };
    },

    models,

    async send(options) {
      dropped = false;
      waiting++;
      try {
        return await inTurn(() => {
          if (dropped) throw new ProviderError('canceled', 'Canceled.');
          return sendNow(options);
        });
      } finally { waiting--; }
    },

    cancel() { if (waiting) dropped = true; runner.cancel(); },
  };

  async function sendNow({ text, instructions = '', sessionId = null, model, effort, sources, dir, name = 'gemini', onStatus = () => {} }) {
    assertChoice(model, effort, EFFORTS, sessionId);
    const file = await locate('agy');
    const workspace = path.join(dir, 'workspace');
    const settings = path.join(dir, `gemini-settings-${name}.json`);
    await writeFile(settings, JSON.stringify(callSettings({ workspace, folder: sources?.folder, apiKey: Boolean(key) }), null, 2), 'utf8');
    const args = ['--input-format', 'stream-json', '--output-format', 'stream-json', '--disable-slash-commands', '--mode', 'plan',
      '--settings', settings, '--model', model];
    if (effort && !model.endsWith(`-${effort}`)) args.push('--effort', effort);
    // Never --add-dir: agy runs the hooks of any workspace folder (.agents/hooks.json) as commands, even without trust.
    // The source folder is only readable, through the permissions above.
    if (sessionId) args.push('--conversation', sessionId);
    const content = sessionId ? text : `${instructions}\n\n${text}`;

    const steps = new Map();
    const activity = [];
    let id = sessionId;
    let result = null;
    let served = null;
    onStatus('thinking');
    const { stderr, stdout } = await runner.run(file, args, {
      cwd: workspace, env: env(), stdin: `${JSON.stringify({ event: 'user', message: { content } })}\n`,
      onLine(line) {
        const e = parseLine(line);
        if (!e) return;
        if (e.event === 'init') served = e.init?.model ?? null;
        if (e.conversation_id) id = e.conversation_id;
        if (e.event === 'result') { result = e.result; id = result?.conversation_id ?? id; }
        const step = e.event === 'step_update' ? e.step_update : null;
        if (!step) return;
        if (step.step_type === 'agent_response' && step.text_delta) {
          steps.set(step.step_index, (steps.get(step.step_index) ?? '') + step.text_delta);
        }
        if (step.step_type === 'tool') {
          const tool = step.tool_info?.name ?? step.tool_name ?? 'tool';
          onStatus(/search_web|web|url|browser/i.test(tool) ? 'searching' : 'reading');
          if (step.state === 'DONE') {
            const detail = Object.values(step.tool_info?.parameters ?? {}).find((v) => typeof v === 'string') ?? '';
            activity.push({ tool, detail: step.tool_info?.error ? `${detail} (failed)` : detail });
          }
        } else onStatus('thinking');
      },
    });
    // A refused tool can still end with exit code 0, so the status decides.
    if (result?.status !== 'SUCCESS') throw explain([result?.error?.message ?? result?.error, stderr.trim()].filter(Boolean).join('\n') || stdout);
    if (served) assertServed(model, [served]);
    const streamed = [...steps.values()].join('\n\n').trim();
    const response = (result.response ?? '').trim();
    const full = !response || streamed.includes(response) ? streamed : response;
    if (!full) throw new ProviderError('error', stderr.trim() || 'Antigravity ended without an answer.');
    return { text: full, sessionId: id, activity, model: served };
  }
}
