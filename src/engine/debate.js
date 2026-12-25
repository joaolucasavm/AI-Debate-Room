// The debate engine. It knows nothing about the screen, the network or the CLIs:
// it receives `call` (talks to an AI), `save` (stores the state) and `emit` (tells the screen).

import { splitBlock, findOutput, checkSideBlock, checkReviewBlock, checkTiebreakBlock, findFakeQuote } from './court-block.js';
import { otherSide, deliveredText, openingText, turnText, reviewText, tiebreakText, blockRequest, rulesRequest } from './messages.js';

// Suggested defaults. The owner can change them here.
export const RULES = {
  deadlockAfter: 3,        // messages in a row that change nothing
  userDecidesAtTiebreak: 3, // this tiebreak pauses and asks the user
  reservationsAtRemand: 2, // this remand closes the session with reservations
  pickFirst: (random) => (random() < 0.5 ? 'A' : 'B'),
};

const ACTIVE = ['opening', 'debate', 'tiebreak', 'review'];

export class DebateError extends Error {
  constructor(kind, message, extra = {}) {
    super(message);
    this.kind = kind;
    Object.assign(this, extra);
  }
}

export function newDebate({ id, caseText, sources, config, prompts, now = new Date().toISOString() }) {
  return {
    id, createdAt: now, caseText, sources: sources ?? { folder: null, files: [] }, config, prompts,
    phase: 'opening', resumePhase: null, pause: null,
    messages: [], outputs: [], current: null, approvals: { A: null, B: null }, objections: [],
    cursor: { A: 0, B: 0 }, early: { A: [], B: [] }, sessions: { A: null, B: null }, partial: { A: null, B: null },
    turn: null, stale: 0, tiebreaks: 0, remands: 0, result: null,
  };
}

export class Debate {
  constructor(state, { call, save = () => {}, emit = () => {}, random = Math.random, reopened = false }) {
    this.s = state;
    this.deps = { call, save, emit, random };
    this.running = null;
    this.abort = null;
    this.stopping = false;
    this.pausing = false;
    // Reopened in the middle of a phase: nothing is running, so wait for Resume.
    if (reopened && ACTIVE.includes(state.phase)) this.#pause('reopened', '');
  }

  #key() { return Math.floor(this.deps.random() * 0xffffff).toString(16).padStart(6, '0'); }
  #commit() { this.deps.save(this.s); this.deps.emit({ type: 'state', state: this.s }); }

  #pause(kind, message, extra = {}) {
    this.s.resumePhase = ACTIVE.includes(this.s.phase) ? this.s.phase : this.s.resumePhase;
    this.s.phase = 'paused';
    this.s.pause = { kind, message, ...extra };
  }

  // ---- What the user can do ----

  start() { return this.running ?? (this.running = this.#loop().finally(() => { this.running = null; })); }

  async resume() {
    if (this.running) { this.pausing = false; this.#commit(); return this.running; }
    if (!['paused', 'stopped'].includes(this.s.phase)) return undefined;
    this.s.phase = this.s.resumePhase;
    this.s.resumePhase = null;
    this.s.pause = null;
    this.#commit();
    return this.start();
  }

  pause() { if (this.running) this.pausing = true; }

  async stop() {
    if (this.s.phase === 'closed') return;
    this.stopping = true;
    this.abort?.abort();
    await this.running;
    this.stopping = false;
    if (this.s.phase === 'closed') return;
    if (ACTIVE.includes(this.s.phase)) this.s.resumePhase = this.s.phase;
    this.s.phase = 'stopped';
    this.s.pause = null;
    this.#commit();
  }

  /** The user steps in: goes to both sides on their next delivery and cancels approvals. */
  async intervene(text) {
    if (this.s.phase === 'closed' || !text.trim()) return undefined;
    this.#push({ from: 'user', text: text.trim() });
    this.s.approvals = { A: null, B: null };
    this.s.stale = 0;
    const judging = ['review', 'tiebreak'];
    if (judging.includes(this.s.resumePhase)) this.s.resumePhase = 'debate';
    if (judging.includes(this.s.phase)) {
      if (this.s.phase === 'tiebreak') this.s.tiebreaks--;
      this.s.phase = 'debate';
      this.abort?.abort();
    }
    this.#commit();
    if (this.s.phase === 'paused' && this.s.pause?.kind === 'decision') return this.resume();
    return undefined;
  }

  // ---- The loop ----

  async #loop() {
    this.pausing = false;
    while (ACTIVE.includes(this.s.phase) && !this.stopping) {
      const phase = this.s.phase;
      this.abort = new AbortController();
      try {
        await this[phase](); // opening, debate, tiebreak or review
      } catch (e) {
        if (this.stopping) break;
        if (this.s.phase !== phase) continue; // the user stepped in and moved the session on
        this.#pause(e.kind ?? 'error', e.message ?? String(e), { who: e.who, raw: e.raw });
      }
      if (this.pausing && ACTIVE.includes(this.s.phase)) this.#pause('user', '');
      this.pausing = false;
      if (!this.stopping) this.#commit();
    }
  }

  async #ask(who, instructions, text, sessionId) {
    const { signal } = this.abort;
    try {
      const reply = await this.deps.call({
        who, instructions, text, sessionId, signal,
        onStatus: (status) => this.deps.emit({ type: 'status', who, status }),
      });
      if (signal.aborted) throw new DebateError('canceled', 'Canceled.');
      return reply;
    } catch (e) {
      e.who ??= who;
      throw e;
    } finally {
      this.deps.emit({ type: 'status', who, status: 'idle' });
    }
  }

  #push(message) {
    const m = { n: this.s.messages.length + 1, at: new Date().toISOString(), ...message };
    this.s.messages.push(m);
    return m;
  }

  async opening() {
    const missing = ['A', 'B'].filter((side) => !this.s.messages.some((m) => m.from === side));
    this.#commit();
    const done = await Promise.allSettled(missing.map((side) => this.#speak(side, true)));
    const failed = done.find((d) => d.status === 'rejected');
    if (failed) throw failed.reason;
    this.s.turn = RULES.pickFirst(this.deps.random);
    this.s.phase = 'debate';
  }

  async debate() {
    const side = this.s.turn;
    this.deps.emit({ type: 'status', who: otherSide(side), status: 'waiting' });
    await this.#speak(side, false);
    this.s.turn = otherSide(side);
    if (this.#agreed()) this.s.phase = 'review';
    else if (this.s.stale >= RULES.deadlockAfter) this.#deadlock();
  }

  #agreed() {
    const { approvals, current } = this.s;
    return current !== null && approvals.A === current && approvals.B === current;
  }

  #deadlock() {
    this.s.stale = 0;
    this.s.tiebreaks++;
    if (this.s.tiebreaks >= RULES.userDecidesAtTiebreak) this.#pause('decision', '');
    else this.s.phase = 'tiebreak';
  }

  // ---- One message from a side ----

  async #speak(side, opening) {
    const s = this.s;
    // A reply that arrived but could not be read is kept, so Retry asks only for the block.
    let p = s.partial[side];
    if (!p) {
      const cut = s.messages.length;
      const early = opening ? s.messages.filter((m) => m.from === 'user').map((m) => m.n) : null;
      const text = opening ? openingText(s, side) : turnText(s, side, this.#key());
      const reply = await this.#ask(side, s.prompts.participant, text, s.sessions[side]);
      s.sessions[side] = reply.sessionId;
      p = {
        text: reply.text, activity: reply.activity ?? [], model: reply.model ?? null, corrections: [], cut, early,
        sent: reply.sent ?? (opening ? `${s.prompts.participant}\n\n${text}` : text),
      };
      s.partial[side] = p;
      this.deps.save(s);
    }

    const { block, output, notices } = await this.#readSide(side, p, opening);

    const m = this.#push({
      from: side, opening, text: p.text, sent: p.sent, corrections: p.corrections,
      activity: p.activity, model: p.model ?? null, notices, block, events: [], version: null,
    });
    s.partial[side] = null;
    if (opening) s.early[side] = p.early;
    else s.cursor[side] = p.cut;
    this.#apply(side, m, block, output);

    // The user stepped in while this was being written: it cannot count as approval.
    if (s.messages.some((x) => x.from === 'user' && x.n > p.cut) && (s.approvals[side] !== null)) {
      s.approvals[side] = null;
      m.notices.push('The user stepped in while this was being written, so its approval does not count.');
    }
    // In the debate the loop saves after the turn has moved, so a crash never repeats a speaker.
    if (opening) this.#commit();
  }

  async #correct(who, p, instructions, sessionId, request) {
    const reply = await this.#ask(who, instructions, request, sessionId);
    p.corrections.push({ sent: request, reply: reply.text });
    p.activity.push(...(reply.activity ?? []));
    return reply;
  }

  async #readSide(side, p, opening) {
    const s = this.s;
    const { output, error: outputError } = findOutput(splitBlock(p.text).body);
    const notices = outputError ? [`${outputError} No new version was created.`] : [];
    if (opening && output) notices.push('An opening cannot create a version, because it was written before seeing the other side.');
    const usable = opening ? null : output;
    let askedBlock = false;
    let askedRules = false;
    for (;;) {
      const last = p.corrections.length ? p.corrections[p.corrections.length - 1].reply : p.text;
      const { json, error } = splitBlock(last);
      const invalid = error ?? checkSideBlock(json);
      if (!invalid) {
        const problems = this.#violations(side, json, usable, opening);
        if (!problems.length || askedRules) {
          return { block: json, output: usable, notices: [...notices, ...problems.map((x) => `Refused: ${x}`)] };
        }
        askedRules = true;
        const reply = await this.#correct(side, p, s.prompts.participant, s.sessions[side], rulesRequest(problems));
        s.sessions[side] = reply.sessionId;
      } else {
        if (askedBlock) {
          throw new DebateError('protocol', invalid, { who: side, raw: [p.text, ...p.corrections.map((c) => c.reply)].join('\n\n---\n\n') });
        }
        askedBlock = true;
        const reply = await this.#correct(side, p, s.prompts.participant, s.sessions[side], blockRequest(invalid));
        s.sessions[side] = reply.sessionId;
      }
      this.deps.save(s);
    }
  }

  /** Why the app would refuse one entry of the block, or null. */
  #entryProblem(side, entry) {
    const known = this.s.objections.find((o) => o.id === entry.id);
    if (entry.id[0] !== side) {
      return known && known.status === entry.status ? null : `Only side ${entry.id[0]} can change objection ${entry.id}.`;
    }
    if (!known) {
      if (entry.status !== 'open') return `Objection ${entry.id} was never raised, so it cannot be ${entry.status}.`;
      return entry.text?.trim() ? null : `New objection ${entry.id} needs a "text".`;
    }
    if (known.status === entry.status) return null;
    if (known.ruling) return `The judge already ruled on ${entry.id}. Follow the ruling.`;
    if (entry.status !== 'open' && !entry.reason?.trim()) return `Closing ${entry.id} needs a "reason".`;
    return null;
  }

  #violations(side, block, output, opening) {
    const problems = block.objections.map((e) => this.#entryProblem(side, e)).filter(Boolean);
    if (opening) return problems;
    const open = this.#openAfter(side, block);
    const versions = this.s.outputs.length + (output ? 1 : 0);
    if (block.approve !== null && block.approve > versions) problems.push(`Version v${block.approve} does not exist.`);
    if (open.length && (block.approve !== null || output)) {
      problems.push(`${output ? 'Writing an output counts as approving it' : `You approved v${block.approve}`}, but your own objection ${open.join(', ')} is still open. Close it with a reason or do not approve.`);
    }
    if (!output && block.approve !== null && block.approve === this.s.current && this.#currentOutput()?.struck) {
      problems.push(`The judge sustained an objection against v${block.approve}. Write a corrected version.`);
    }
    return problems;
  }

  #currentOutput() { return this.s.outputs.find((o) => o.v === this.s.current); }

  #openAfter(side, block) {
    const status = new Map(this.s.objections.filter((o) => o.id[0] === side).map((o) => [o.id, o.status]));
    for (const e of block.objections) if (!this.#entryProblem(side, e) && e.id[0] === side) status.set(e.id, e.status);
    return [...status].filter(([, st]) => st === 'open').map(([id]) => id);
  }

  #apply(side, m, block, output) {
    const s = this.s;
    let changed = false;
    for (const e of block.objections) {
      if (this.#entryProblem(side, e) || e.id[0] !== side) continue;
      const known = s.objections.find((o) => o.id === e.id);
      const text = e.text?.trim() ?? '';
      if (!known) {
        s.objections.push({ id: e.id, status: 'open', text, reason: '', message: m.n, restated: [], ruling: null });
        m.events.push({ id: e.id, status: 'open', text });
        changed = true;
        continue;
      }
      if (text && e.status === 'open' && text !== known.text && known.restated.at(-1)?.text !== text) known.restated.push({ message: m.n, text });
      if (known.status !== e.status) {
        known.status = e.status;
        known.reason = e.reason?.trim() ?? '';
        m.events.push({ id: e.id, status: e.status, text: known.text, reason: known.reason });
        changed = true;
      }
    }

    const open = s.objections.some((o) => o.id[0] === side && o.status === 'open');
    const current = this.#currentOutput();
    if (output && current && !current.struck && current.text === output) {
      if (!open) s.approvals[side] = current.v;
      m.notices.push(`This output is identical to v${current.v}, so it counts as approval of v${current.v}, not as a new version.`);
    } else if (output) {
      const v = s.outputs.length + 1;
      s.outputs.push({ v, author: side, text: output, message: m.n, struck: false });
      s.current = v;
      s.approvals = { A: null, B: null, [side]: open ? null : v };
      m.version = v;
      changed = true;
    } else if (block.approve !== null && !m.opening) {
      if (block.approve !== s.current) {
        if (block.approve <= s.outputs.length) m.notices.push(`v${block.approve} is not the current version, so this approval does not count. The current version is v${s.current}.`);
      } else if (!open && !current.struck) s.approvals[side] = s.current;
    }
    if (block.approve !== null && m.opening) m.notices.push('There was nothing to approve in an opening.');
    if (open) s.approvals[side] = null;
    if (!m.opening) s.stale = changed ? 0 : s.stale + 1;
  }

  // ---- The judge ----

  async #judge(text, check) {
    const s = this.s;
    let reply = await this.#ask('judge', s.prompts.judge, text, null);
    const p = { text: reply.text, sent: reply.sent ?? `${s.prompts.judge}\n\n${text}`, corrections: [], activity: reply.activity ?? [], model: reply.model ?? null };
    let askedBlock = false;
    let askedRules = false;
    for (;;) {
      const { json, error } = splitBlock(reply.text);
      const problem = error ? { block: error } : check(json);
      if (!problem) return { ...p, block: json };
      const isBlock = Boolean(problem.block);
      if (isBlock ? askedBlock : askedRules) {
        throw new DebateError('judge', problem.block ?? problem.rule, { who: 'judge', raw: [p.text, ...p.corrections.map((c) => c.reply)].join('\n\n---\n\n') });
      }
      if (isBlock) askedBlock = true; else askedRules = true;
      reply = await this.#correct('judge', p, s.prompts.judge, reply.sessionId, isBlock ? blockRequest(problem.block) : rulesRequest([problem.rule]));
    }
  }

  async tiebreak() {
    const s = this.s;
    this.#commit();
    const openIds = s.objections.filter((o) => o.status === 'open').map((o) => o.id);
    const versions = s.outputs.map((o) => o.v);
    const reply = await this.#judge(tiebreakText(s, this.#key()), (json) => {
      const problem = checkTiebreakBlock(json, openIds, versions);
      return problem ? { block: problem } : null;
    });
    const m = this.#push({ from: 'judge', kind: 'tiebreak', notices: [], ...reply });
    s.approvals = { A: null, B: null };
    const current = this.#currentOutput();
    for (const r of reply.block.rulings) {
      const o = s.objections.find((x) => x.id === r.objection);
      Object.assign(o, { status: r.ruling, reason: r.reason, ruling: { message: m.n, ruling: r.ruling } });
      // The side that objected was right, so the other side's version cannot stand as it is.
      if (r.ruling === 'sustained' && current && current.author !== o.id[0]) current.struck = true;
    }
    const preferred = s.outputs.find((o) => o.v === (reply.block.prefer_output ?? null));
    if (preferred) { s.current = preferred.v; preferred.struck = false; }
    s.stale = 0;
    s.phase = 'debate';
  }

  async review() {
    const s = this.s;
    this.#commit();
    const reply = await this.#judge(reviewText(s, this.#key()), (json) => {
      const invalid = checkReviewBlock(json);
      if (invalid) return { block: invalid };
      if (json.verdict === 'approved') return null;
      const fake = findFakeQuote(json.quotes, (n) => { const m = s.messages[n - 1]; return m ? deliveredText(m) : null; });
      return fake ? { rule: `Message ${fake.message} does not contain this quote: "${fake.quote}". Copy the passage exactly and check the message number.` } : null;
    });
    this.#push({ from: 'judge', kind: 'review', notices: [], ...reply });
    const output = this.#currentOutput();
    if (reply.block.verdict === 'approved') return this.#close(output, null);
    s.remands++;
    if (s.remands >= RULES.reservationsAtRemand) return this.#close(output, { summary: reply.block.summary, quotes: reply.block.quotes });
    s.approvals = { A: null, B: null };
    s.stale = 0;
    s.phase = 'debate';
    return undefined;
  }

  #close(output, reservations) {
    this.s.result = { version: output.v, output: output.text, reservations };
    this.s.phase = 'closed';
  }
}
