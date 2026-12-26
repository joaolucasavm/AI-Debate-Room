import path from 'node:path';
import { locate, run, cleanEnv, createRunner, explain, parseLine, assertChoice, ProviderError } from './spawn.js';

const EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent'];

// Read-only still lets Codex use connected apps, browsers and hooks, so those are switched off.
const OFF = ['apps', 'plugins', 'remote_plugin', 'computer_use', 'browser_use', 'browser_use_external', 'browser_use_full_cdp_access',
  'in_app_browser', 'image_generation', 'hooks', 'memories', 'goals'];
// Codex reads files through shell commands in a read-only sandbox. Without sources it does not need them.
const SHELL = ['shell_tool', 'unified_exec'];

// The participant prompt forbids running commands, and Codex took that as forbidding its only way to read.
// On Windows, PowerShell 5 garbles accents when its output is captured; `type` passes UTF-8 through untouched.
const READING_NOTE = `App note for reading the sources: here you read files through shell commands, in a read-only sandbox. Commands that only list, read or search the sources are allowed and expected; the rule against running commands is about everything else. Text files are UTF-8. Show them with \`cmd /c type '<path>'\` and search them with \`findstr /s /n\`. Get-Content breaks accented letters here.`;

let known = null;
async function offFlags(file, env, hasSources) {
  if (!known) {
    const { stdout } = await run(file, ['features', 'list'], { env });
    known = new Set(stdout.split(/\r?\n/).filter((l) => !/\sremoved\s/.test(l)).map((l) => l.trim().split(/\s+/)[0]));
  }
  return [...OFF, ...(hasSources ? [] : SHELL)].filter((f) => known.has(f)).flatMap((f) => ['--disable', f]);
}

export function createCodex({ key = null } = {}) {
  const runner = createRunner();
  const env = () => cleanEnv(key ? { CODEX_API_KEY: key } : {});
  return {
    async check() {
      const file = await locate('codex');
      if (key) return { ok: true, detail: 'API key saved' };
      const { code, stdout, stderr } = await run(file, ['login', 'status'], { env: env() });
      if (code !== 0) throw new ProviderError('auth', 'Codex is not logged in.');
      if (/api key/i.test(stdout + stderr)) throw new ProviderError('billing', 'Codex is logged in with an API key, which is billed by use.');
      return { ok: true, detail: 'Logged in' };
    },

    async models() {
      const file = await locate('codex');
      const { stdout, stderr } = await run(file, ['debug', 'models'], { env: env() });
      let list = null;
      try { list = JSON.parse(stdout).models; } catch { throw explain(stderr || stdout); }
      return list.filter((m) => m.visibility === 'list').map((m) => {
        const efforts = (m.supported_reasoning_levels ?? []).map((l) => l.effort).filter((e) => EFFORTS.includes(e));
        return { id: m.slug, label: m.slug, efforts, effort: efforts.includes('high') ? 'high' : m.default_reasoning_level };
      });
    },

    async send({ text, instructions = '', sessionId = null, model, effort, sources, dir, onStatus = () => {} }) {
      assertChoice(model, effort, EFFORTS, sessionId);
      const file = await locate('codex');
      const cwd = path.join(dir, 'workspace');
      const hasSources = Boolean(sources?.folder || sources?.files?.length);
      const stdin = sessionId ? text : [instructions, hasSources && READING_NOTE, text].filter(Boolean).join('\n\n');
      const common = ['--json', '--skip-git-repo-check', '--ignore-user-config', '--web-search', 'live', '-m', model];
      if (effort) common.push('--effort', effort);
      common.push(...await offFlags(file, env(), hasSources));
      // --ignore-user-config also drops the Windows sandbox choice, and without one Codex refuses even to read.
      common.push('-c', 'approval_policy=never', '-c', 'windows.sandbox=unelevated');
      // Rules the user approved in Codex could run commands outside the sandbox, so none is loaded.
      // Commands also start without the user's variables, where other keys may be.
      common.push('--ignore-rules', '-c', 'shell_environment_policy.inherit=core');
      // The time zone and the user name in these made smaller models ignore the language of the case.
      common.push('-c', 'include_environment_context=false', '-c', 'skills.include_instructions=false');
      // `resume` has no -s, so the sandbox is set again through -c.
      const args = sessionId
        ? ['exec', 'resume', ...common, '-c', 'sandbox_mode=read-only', sessionId, '-']
        : ['exec', ...common, '--no-subagents', '-s', 'read-only', '-C', cwd, '-'];

      const texts = [];
      const activity = [];
      let id = sessionId;
      let failure = null;
      let finished = false;
      onStatus('thinking');
      const { code, stderr, stdout } = await runner.run(file, args, {
        cwd, env: env(), stdin,
        onLine(line) {
          const e = parseLine(line);
          if (!e) return;
          if (e.type === 'thread.started') id = e.thread_id;
          if (e.type === 'turn.completed') finished = true;
          if (e.type === 'turn.failed') failure = e.error?.message ?? 'The turn failed.';
          if (e.type === 'error') failure ??= e.message;
          const item = e.item;
          if (!item) return;
          if (item.type === 'web_search') onStatus('searching');
          else if (item.type === 'command_execution') onStatus('reading');
          else onStatus('thinking');
          if (e.type !== 'item.completed') return;
          if (item.type === 'agent_message' && item.text?.trim()) texts.push(item.text);
          if (item.type === 'web_search') activity.push({ tool: 'web search', detail: String(item.query || item.action?.url || '') });
          if (item.type === 'command_execution') activity.push({ tool: 'read command', detail: String(item.command ?? '') });
        },
      });
      if (!finished || code !== 0) throw explain(failure || stderr || stdout);
      if (!texts.length) throw new ProviderError('error', 'Codex ended without an answer.');
      return { text: texts.join('\n\n'), sessionId: id, activity, sent: stdin };
    },

    cancel: runner.cancel,
  };
}
