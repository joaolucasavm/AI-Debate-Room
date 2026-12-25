import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { locate, run, cleanEnv, createRunner, explain, parseLine, assertChoice, assertServed, ProviderError } from './spawn.js';

const TOOLS = 'Read,Grep,Glob,WebSearch,WebFetch'; // no editing, no commands
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
// Exact versions, so the choice never moves to another model by itself. Source: Anthropic's model status page.
const MODELS = ['opus-5-6', 'opus-5-5', 'opus-5', 'opus-4-8', 'opus-4-7', 'opus-4-6', 'sonnet-5-6', 'sonnet-5-5', 'sonnet-5', 'sonnet-4-6',
  'haiku-5-5', 'haiku-4-5', 'fable-5-2', 'fable-5-1', 'fable-5'];
const label = (m) => m.replace(/^(\w)(\w+)-(\d+)(?:-(\d+))?$/, (_, a, b, x, y) => `${a.toUpperCase()}${b} ${x}${y ? `.${y}` : ''}`);
const STATUS = { WebSearch: 'searching', WebFetch: 'searching', Read: 'reading', Grep: 'reading', Glob: 'reading' };

export function createClaude({ key = null } = {}) {
  const runner = createRunner();
  const env = () => cleanEnv(key ? { ANTHROPIC_API_KEY: key } : {});
  return {
    async check() {
      const file = await locate('claude');
      if (key) return { ok: true, detail: 'API key saved' };
      const { stdout, stderr } = await run(file, ['auth', 'status'], { env: env() });
      let status = null;
      try { status = JSON.parse(stdout); } catch { /* explained below */ }
      if (!status) throw explain(stderr || stdout);
      if (!status.loggedIn) throw new ProviderError('auth', 'Claude Code is not logged in.');
      if (/console|api.?key/i.test(status.authMethod ?? '')) throw new ProviderError('billing', 'Claude Code is logged in with an account that is billed by use.');
      return { ok: true, detail: 'Logged in' };
    },

    async models() {
      return MODELS.map((m) => ({ id: `claude-${m}`, label: label(m), efforts: EFFORTS, effort: 'high' }));
    },

    /** `dir` is the session folder; the CLI works in its `workspace` subfolder, away from the transcript. */
    async send({ text, instructions = '', sessionId = null, model, effort, sources, dir, name = 'claude', onStatus = () => {} }) {
      assertChoice(model, effort, EFFORTS, sessionId);
      const file = await locate('claude');
      const promptFile = path.join(dir, `instructions-${name}.md`);
      await writeFile(promptFile, instructions, 'utf8');
      const id = sessionId ?? randomUUID();
      const args = ['-p', '--restricted', '--safe-mode', '--strict-mcp-config',
        '--tools', TOOLS, '--allowedTools', TOOLS, '--model', model];
      if (effort) args.push('--effort', effort);
      args.push('--append-system-prompt-file', promptFile);
      if (sources?.folder) args.push('--add-dir', sources.folder);
      args.push(sessionId ? '--resume' : '--session-id', id, '--output-format', 'stream-json', '--verbose');

      const texts = [];
      const activity = [];
      const served = new Set();
      let result = null;
      onStatus('thinking');
      const { code, stderr, stdout } = await runner.run(file, args, {
        cwd: path.join(dir, 'workspace'), env: env(), stdin: text,
        onLine(line) {
          const e = parseLine(line);
          if (e?.type === 'result') result = e;
          if (e?.type !== 'assistant' || e.parent_tool_use_id) return;
          if (e.message?.model && e.message.model !== '<synthetic>') served.add(e.message.model);
          for (const c of e.message?.content ?? []) {
            if (c.type === 'text' && c.text.trim()) { texts.push(c.text); onStatus('thinking'); }
            if (c.type === 'tool_use') {
              const i = c.input ?? {};
              activity.push({ tool: c.name, detail: String(i.query ?? i.url ?? i.file_path ?? i.pattern ?? '') });
              onStatus(STATUS[c.name] ?? 'thinking');
            }
          }
        },
      });
      if (!result || result.is_error || code !== 0) throw explain(result?.result || result?.errors?.join('\n') || stderr || stdout);
      assertServed(model, served);
      const full = texts.join('\n\n') || result.result;
      if (!full?.trim()) throw new ProviderError('error', 'Claude Code ended without an answer.');
      return { text: full, sessionId: result.session_id ?? id, activity, model: [...served].join(', ') || null };
    },

    cancel: runner.cancel,
  };
}
