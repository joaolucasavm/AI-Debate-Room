// One folder per session: debate.json, transcript.md, verdict.md, result/ (files of the result) and workspace/ (where the CLIs run).

import { mkdirSync, readFileSync, writeFileSync, renameSync, readdirSync, copyFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { deliveredText } from '../engine/messages.js';
import { readableOutput } from '../engine/files.js';

const ID = /^[\w-]+$/;

export function createSessions(root, nameOf) {
  mkdirSync(root, { recursive: true });
  const dirOf = (id) => {
    if (!ID.test(id)) throw new Error('Invalid session.');
    return path.join(root, id);
  };

  function label(s, who) {
    if (who === 'user') return 'User';
    const c = s.config[who];
    return `${who === 'judge' ? 'Judge' : `Side ${who}`} (${nameOf(c.ai)}, ${c.model}${c.effort ? `, ${c.effort}` : ''})`;
  }

  function verdictMarkdown(s) {
    if (!s.result) return '';
    const { reservations } = s.result;
    const output = readableOutput(s.result.output);
    if (!reservations) return `${output}\n`;
    const list = (reservations.quotes ?? []).map((q) => `> - Message ${q.message}: "${q.quote.replace(/\s+/g, ' ')}" ${q.problem.replace(/\s+/g, ' ')}`);
    return [`> **With reservations.** ${reservations.summary.replace(/\s+/g, ' ')}`, ...(list.length ? ['>', ...list] : []), '', output, ''].join('\n');
  }

  function transcriptMarkdown(s) {
    const head = `# AI Debate Room\n\n- Date: ${s.createdAt}\n- ${label(s, 'A')}\n- ${label(s, 'B')}\n- ${label(s, 'judge')}\n\n## The case\n\n${s.caseText}\n`;
    return [head, ...s.messages.map((m) => `## ${m.n}. ${label(s, m.from)}\n\n${deliveredText(m)}\n`)].join('\n');
  }

  function write(file, text) {
    writeFileSync(`${file}.tmp`, text, 'utf8');
    renameSync(`${file}.tmp`, file);
  }

  return {
    dirOf,
    create(files) {
      const id = `${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}-${Math.random().toString(36).slice(2, 6)}`;
      const target = path.join(dirOf(id), 'workspace', 'files');
      mkdirSync(target, { recursive: true });
      const copies = files.map((from) => {
        const { name, ext } = path.parse(from);
        let to = path.join(target, name + ext);
        for (let i = 2; existsSync(to); i++) to = path.join(target, `${name} (${i})${ext}`);
        copyFileSync(from, to);
        return to;
      });
      return { id, files: copies };
    },
    save(s) {
      const dir = dirOf(s.id);
      write(path.join(dir, 'debate.json'), JSON.stringify(s, null, 1));
      write(path.join(dir, 'transcript.md'), transcriptMarkdown(s));
      if (s.result) write(path.join(dir, 'verdict.md'), verdictMarkdown(s));
    },
    load: (id) => JSON.parse(readFileSync(path.join(dirOf(id), 'debate.json'), 'utf8')),
    list() {
      const all = [];
      for (const id of readdirSync(root)) {
        try {
          const s = this.load(id);
          all.push({ id, createdAt: s.createdAt, title: s.caseText.split('\n')[0].slice(0, 140), phase: s.phase, reservations: Boolean(s.result?.reservations), sides: [s.config.A.ai, s.config.B.ai] });
        } catch { /* a folder without a readable session is skipped */ }
      }
      return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    verdictMarkdown,
  };
}
