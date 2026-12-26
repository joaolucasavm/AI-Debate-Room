import { T } from './strings.js';
import { md } from './md.js';
import { splitBlock, findOutput } from '../engine/court-block.js';
import { deliveredText } from '../engine/messages.js';
import { readableOutput } from '../engine/files.js';
import { el, createCharacter, showBalloon, blinkLoop } from './cast.js';
import { lightHit, restArm, runEnding, showVerdict, hideVerdict } from './ending.js';

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

// Typing: fast, and even a very long message finishes in a few seconds. A click completes it.
const CHARS_PER_SECOND = 420;
const LONGEST_SECONDS = 8;

let ctx = null;      // { ais, poses, settings, onSettings, onHome }
let state = null;
let cast = {};
let shown = 0;       // messages already on the screen
let said = new Set(); // judge lines already said
let live = false;
let visit = 0;       // changes when another session is opened, so old loops stop
let pumping = false;
let ended = false;
let pausing = false;

export function initRoom(context) {
  ctx = context;
  const judge = $('judge');
  blinkLoop(judge, () => judge.classList.add('shut'), () => judge.classList.remove('shut'));

  const input = $('stepIn');
  input.placeholder = T.stepInPlaceholder;
  $('bar').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    window.court.intervene(text);
    input.value = '';
    grow();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('bar').requestSubmit(); }
  });
  const grow = () => { input.style.height = ''; if (input.scrollHeight > input.clientHeight + 2) input.style.height = `${input.scrollHeight + 6}px`; };
  input.addEventListener('input', grow);
  $('pauseButton').addEventListener('click', () => {
    if (['paused', 'stopped'].includes(state.phase)) return window.court.resume();
    pausing = true;
    drawBar();
    return window.court.pause();
  });
  $('stopButton').addEventListener('click', () => { $('stopButton').disabled = true; window.court.stop(); });
  $('viewVerdict').addEventListener('click', () => showVerdict(state, true));
  $('viewDebate').addEventListener('click', hideVerdict);
  $('againButton').addEventListener('click', () => ctx.onHome());
  $('newButton').addEventListener('click', () => ctx.onHome());
  $('copyButton').addEventListener('click', async () => { await window.court.copyVerdict(); confirmOn($('copyButton'), T.copied, T.copy); });
  $('saveButton').addEventListener('click', async () => { if (await window.court.saveVerdict()) confirmOn($('saveButton'), T.savedFile, T.saveFile); });
}

function confirmOn(button, done, normal) {
  button.textContent = done;
  setTimeout(() => { button.textContent = normal; }, 1500);
}

const nameOf = (who) => ctx.ais[state.config[who].ai].name;

export function drawCast() {
  if (!state) return;
  for (const who of ['A', 'B']) {
    const { ai, model, effort } = state.config[who];
    cast[who] = createCharacter({ ai, cast: ctx.settings().cast, poses: ctx.poses, name: ctx.ais[ai].name, detail: [model, effort].filter(Boolean).join(', ') });
    $(`side${who}`).replaceChildren(cast[who].node);
  }
}

export function openRoom(next, isLive) {
  visit++;
  state = next;
  live = isLive;
  shown = 0;
  said = new Set();
  ended = false;
  pumping = false;
  pausing = false;
  $('talk').replaceChildren();
  $('stamp').hidden = true;
  $('judge').classList.remove('reviewing');
  showBalloon($('judgeBalloon'), '');
  hideVerdict();
  drawCast();
  line(T.opening);
  if (isLive) judgeSays(T.opening);
  drawBar();
  pump();
}

export function leaveRoom() { visit++; state = null; }

export function onEvent(event) {
  if (!state || event.session !== state.id) return;
  if (event.type === 'state') {
    state = event.state;
    live = true;
    drawBar();
    pump();
  } else if (event.type === 'status') status(event.who, event.status);
}

function status(who, value) {
  if (who === 'judge') {
    $('judge').classList.toggle('reviewing', value !== 'idle');
    // "Order in the court!" and "The court will review..." come first.
    if (value !== 'idle') setTimeout(() => state && $('judge').classList.contains('reviewing') && showBalloon($('judgeBalloon'), value === 'thinking' ? T.status.reviewing : T.status[value]), value === 'thinking' ? 2600 : 0);
  } else if (value !== 'idle') cast[who]?.say(T.status[value]);
}

const judgeSays = (text) => showBalloon($('judgeBalloon'), text);

// ---- The bar and the recess card ----

function drawBar() {
  const { phase } = state;
  const resting = ['paused', 'stopped'].includes(phase);
  if (resting || phase === 'closed') pausing = false;
  // While the last words are still being typed, the ending has not happened yet.
  $('bar').hidden = phase === 'closed';
  $('closedBar').hidden = !(phase === 'closed' && (ended || !live));
  $('pauseButton').textContent = resting ? T.resume : pausing ? T.pausing : T.pause;
  $('pauseButton').disabled = pausing;
  $('stopButton').hidden = resting;
  $('stopButton').disabled = false;
  $('homeButton').hidden = !(resting || (phase === 'closed' && (ended || !live)));
}

function drawRecess() {
  $('talk').querySelector('.recess')?.remove();
  if (!['paused', 'stopped'].includes(state.phase)) return;
  const kind = state.phase === 'stopped' ? 'stopped' : state.pause.kind;
  const [title, text] = kind === 'stopped' ? T.stopped : T.paused[kind] ?? T.paused.error;
  const card = el('section', 'recess');
  card.setAttribute('role', 'alert');
  const who = state.pause?.who;
  card.append(el('h3', '', who ? `${title}: ${T.sideName[who]} (${nameOf(who)})` : title), el('p', '', text));
  const detail = [state.pause?.message, state.pause?.raw].filter(Boolean).join('\n\n');
  if (detail) {
    const box = el('details');
    box.append(el('summary', '', T.details), el('pre', 'plain', detail));
    card.append(box);
  }
  const buttons = el('div', 'buttons');
  const calm = ['stopped', 'user', 'reopened', 'decision'].includes(kind);
  const go = el('button', 'main', calm ? T.resume : T.retry);
  go.addEventListener('click', () => { go.disabled = true; window.court.resume(); });
  buttons.append(go);
  if (['auth', 'missing', 'confirm'].includes(kind)) {
    const open = el('button', '', T.openSettings);
    open.addEventListener('click', () => ctx.onSettings());
    buttons.append(open);
  }
  card.append(buttons);
  add(card);
}

// ---- The conversation ----

function add(node) {
  const talk = $('talk');
  const atEnd = talk.scrollHeight - talk.scrollTop - talk.clientHeight < 40;
  talk.append(node);
  if (atEnd || !live) talk.scrollTop = talk.scrollHeight;
}

const line = (text) => add(el('p', 'line', text));

/** Says a judge line once, at the point of the record where it belongs. */
function announce(kind, at) {
  const key = `${kind}${at}`;
  if (said.has(key)) return;
  said.add(key);
  line(T[kind]);
  if (live) judgeSays(T[kind]);
}

// Shows messages one after the other, in order of arrival, then whatever the phase asks for.
async function pump() {
  if (pumping) return;
  pumping = true;
  const mine = visit;
  const here = () => mine === visit;
  while (here() && shown < state.messages.length) {
    $('talk').querySelector('.recess')?.remove();
    const m = state.messages[shown];
    if (m.kind) announce(m.kind, shown);
    shown++;
    const animated = live;
    const { box, text, badge } = messageBox(m);
    if (!animated) { box.append(...badge); add(box); if (sentBack(m)) line(T.remanded); continue; }
    if (m.kind) {
      $('judge').classList.remove('reviewing');
      if (m.kind === 'tiebreak' || sentBack(m)) {
        await lightHit();
        if (!here()) return;
        restArm();
      }
      if (m.kind === 'tiebreak' && m.block.rulings.length) judgeSays(T[m.block.rulings[0].ruling]);
      if (sentBack(m)) { judgeSays(T.remanded); line(T.remanded); }
    }
    box.append(...badge);
    add(box);
    if (m.from !== 'user') {
      cast[m.from]?.set('talking');
      await type(box, text, here);
      if (!here()) return;
      cast[m.from]?.set('idle');
      await sleep(250);
    }
  }
  if (!here()) return;
  pumping = false;
  if (state.phase === 'tiebreak' || state.phase === 'review') announce(state.phase, shown);
  drawRecess();
  if (state.phase !== 'closed' || ended) return;
  ended = true;
  if (live) {
    await runEnding(state, { judgeSays, celebrate: () => ['A', 'B'].forEach((who) => cast[who].set('happy')) });
    if (!here()) { hideVerdict(); return; }
  } else showVerdict(state, false);
  drawBar();
  if (live) setTimeout(() => here() && ['A', 'B'].forEach((who) => cast[who].set('idle')), 4000);
}

// The second remand closes the session, so nothing goes back to the floor.
const sentBack = (m) => m.block?.verdict === 'remanded' && !(state.phase === 'closed' && m.n === state.messages.length);

function markdownBlock(text, className = 'md') {
  const node = el('div', className);
  node.innerHTML = md(text); // sanitized in markdown.js
  return node;
}

/** The complete message: free text, the output in its frame and the court block as a card. */
function messageBox(m) {
  const kind = m.from === 'judge' ? 'judge-box' : m.from;
  const box = el('article', `box ${kind}`);
  box.append(el('b', 'name', m.from === 'user' ? T.user : m.from === 'judge' ? T.judge : nameOf(m.from)));
  const raw = el('button', 'link raw', T.viewRaw);
  raw.type = 'button';
  raw.addEventListener('click', (e) => { e.stopPropagation(); showRaw(m); });
  const text = el('div', 'text');
  text.append(raw);
  box.append(text);
  if (m.from === 'user') {
    text.append(markdownBlock(m.text), el('p', 'line', T.sentToBoth));
    return { box, text, badge: [] };
  }

  const { body } = splitBlock(m.text);
  const { output } = findOutput(body);
  if (output) {
    const from = body.lastIndexOf(output);
    const before = body.slice(0, from).replace(/<output>\s*$/, '').trim();
    const after = body.slice(from + output.length).replace(/^\s*<\/output>/, '').trim();
    if (before) text.append(markdownBlock(before));
    const frame = el('div', 'output');
    frame.append(el('span', 'tag', m.version ? T.outputVersion(m.version) : T.outputPlain), markdownBlock(readableOutput(output)));
    text.append(frame);
    if (after) text.append(markdownBlock(after));
  } else if (body) text.append(markdownBlock(body));
  for (const c of m.corrections ?? []) {
    const extra = splitBlock(c.reply).body;
    if (extra) text.append(markdownBlock(extra));
  }
  text.append(courtCard(m));
  return { box, text, badge: badges(m) };
}

function badges(m) {
  const make = (text, className = '') => [el('span', `badge ${className}`, text)];
  if (m.kind === 'tiebreak') {
    const rulings = new Set(m.block.rulings.map((r) => r.ruling));
    return rulings.size === 1 ? make(T[[...rulings][0]], 'dark') : [];
  }
  const events = m.events ?? [];
  if (events.some((e) => e.status === 'open')) return make(T.objection);
  if (events.length) return make(T[events[0].status], 'good');
  return [];
}

function courtCard(m) {
  const card = el('div', 'court');
  const row = (state, label, text, reason) => {
    const p = el('p');
    p.append(el('span', `state ${state}`, label), document.createTextNode(text));
    if (reason) p.append(document.createElement('br'), el('em', '', reason));
    card.append(p);
  };
  const b = m.block;
  if (m.kind === 'review') {
    row(b.verdict, T.verdicts[b.verdict], b.summary);
    for (const q of b.quotes ?? []) row('', T.quoteFrom(q.message), `"${q.quote}"`, q.problem);
  } else if (m.kind === 'tiebreak') {
    for (const r of b.rulings) row(r.ruling, `${r.objection} ${T[r.ruling]}`, r.reason);
    if (b.prefer_output) row('', T.prefers(b.prefer_output), '');
  } else {
    // Exactly what the block says, including entries the app refused.
    for (const o of b.objections) {
      const known = state.objections.find((x) => x.id === o.id);
      row(o.status, `${o.id} ${o.status === 'open' ? T.openStatus : T[o.status]}`, o.text || known?.text || '', o.reason);
    }
    if (!b.objections.length) card.append(el('p', '', T.noObjections));
    if (b.approve !== null) row('approved', T.approves(b.approve), '');
    else if (m.version) row('approved', T.approves(m.version), '');
    else card.append(el('p', '', T.noApproval));
  }
  if (m.corrections?.length) card.append(el('p', 'note', T.corrected));
  for (const n of m.notices ?? []) card.append(el('p', 'note', n));
  return card;
}

/** Reveals the finished message letter by letter. Purely visual. */
function type(box, text, here) {
  const nodes = [];
  const walk = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) if (!walk.currentNode.parentElement.closest('.raw')) nodes.push([walk.currentNode, walk.currentNode.data]);
  const total = nodes.reduce((sum, [, t]) => sum + t.length, 0);
  const perMs = Math.max(CHARS_PER_SECOND, total / LONGEST_SECONDS) / 1000;
  const elements = [...text.querySelectorAll('*')].filter((e) => !e.closest('.raw'));
  elements.forEach((e) => e.classList.add('unborn'));
  nodes.forEach(([n]) => { n.data = ''; });
  box.classList.add('typing');
  const talk = $('talk');

  return new Promise((done) => {
    let i = 0;
    let used = 0;
    let budget = 0;
    let last = performance.now();
    const finish = () => {
      box.removeEventListener('click', finish);
      i = nodes.length;
      const atEnd = talk.scrollHeight - talk.scrollTop - talk.clientHeight < 40;
      nodes.forEach(([n, t]) => { n.data = t; });
      elements.forEach((e) => e.classList.remove('unborn'));
      box.classList.remove('typing');
      if (atEnd) talk.scrollTop = talk.scrollHeight;
      done();
    };
    box.addEventListener('click', finish);
    const frame = (now) => {
      if (i >= nodes.length) { if (box.classList.contains('typing')) finish(); return; }
      if (!here()) { finish(); return; }
      budget += (now - last) * perMs;
      last = now;
      const atEnd = talk.scrollHeight - talk.scrollTop - talk.clientHeight < 40;
      while (budget >= 1 && i < nodes.length) {
        const [n, t] = nodes[i];
        if (used === 0) for (let e = n.parentElement; e && e !== text; e = e.parentElement) e.classList.remove('unborn');
        const take = Math.min(Math.floor(budget), t.length - used);
        used += take;
        budget -= take;
        n.data = t.slice(0, used);
        if (used >= t.length) { i++; used = 0; }
      }
      if (atEnd) talk.scrollTop = talk.scrollHeight;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}

function showRaw(m) {
  $('rawTitle').textContent = T.rawTitle(m.n);
  const parts = [];
  const part = (title, text) => { const s = el('section'); s.append(el('h3', '', title), el('pre', 'plain', text)); parts.push(s); };
  part(m.from === 'user' ? T.user : T.rawReceived, m.text);
  for (const c of m.corrections ?? []) { part(T.rawCorrectionSent, c.sent); part(T.rawCorrectionReply, c.reply); }
  if (m.notices?.length) part(T.rawNotes, deliveredText({ ...m, text: '', corrections: [] }).trim());
  if (m.from !== 'user') part(T.rawModel, m.model ?? T.rawModelUnknown(state.config[m.from].model));
  if (m.from !== 'user') part(T.rawTools, m.activity?.length ? m.activity.map((a) => `${a.tool}: ${a.detail}`).join('\n') : T.rawNoTools);
  part(T.rawSent, m.sent ?? T.rawNothingSent);
  $('rawBody').replaceChildren(...parts);
  $('rawDialog').showModal();
  $('rawBody').scrollTop = 0;
}
