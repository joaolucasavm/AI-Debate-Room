import { T } from './strings.js';
import { el, createCharacter } from './cast.js';

const $ = (id) => document.getElementById(id);
const SEATS = ['A', 'judge', 'B'];
const AIS = ['claude', 'codex', 'gemini'];
const CUSTOM = '__custom';

let ctx = null;
const seats = {};
const ready = {};   // per AI: { ok, kind, message }
const models = {};  // per AI: list or null
const sources = { folder: null, files: [] };
let judgeChosen = false; // once the user picks the judge, the app stops suggesting

export function initHome(context) {
  ctx = context;
  const last = ctx.settings().last;
  const first = ctx.demo?.config ?? last ?? { A: { ai: 'claude' }, B: { ai: 'codex' }, judge: { ai: 'gemini' } };
  judgeChosen = Boolean(first.judgeChosen);
  for (const who of SEATS) seats[who] = makeSeat(who, first[who]);
  $('seats').replaceChildren(...SEATS.map((who) => seats[who].node));

  $('addFolder').addEventListener('click', async () => { sources.folder = (await window.court.pickFolder()) ?? sources.folder; drawSources(); });
  $('addFiles').addEventListener('click', async () => { sources.files = [...new Set([...sources.files, ...await window.court.pickFiles()])]; drawSources(); });
  $('startButton').addEventListener('click', start);
  $('pastButton').addEventListener('click', showPast);
  if (ctx.demo) $('caseText').value = ctx.demo.caseText;
  refresh();
}

function makeSeat(who, choice) {
  const node = el('section', 'seat');
  const portrait = el('div', 'portrait');
  const field = (label, control) => {
    const row = el('div', 'field');
    const name = el('label', '', label);
    control.id = `${who}-${label}`;
    name.htmlFor = control.id;
    row.append(name, control);
    return row;
  };
  const ai = el('select');
  for (const id of AIS) ai.append(new Option(ctx.ais[id].name, id));
  ai.value = choice.ai;
  const model = el('select');
  const custom = el('input');
  custom.placeholder = T.modelPlaceholder;
  custom.setAttribute('aria-label', T.modelPlaceholder);
  custom.hidden = true;
  const effort = el('select');
  const note = el('p', 'ready');
  const modelRow = field(T.model, model);
  modelRow.append(custom);
  node.append(el('h2', '', T.seatTitle[who]), portrait, field(T.ai, ai), modelRow, field(T.effort, effort), note);

  const seat = { node, portrait, ai, model, custom, effort, note, wanted: choice };
  ai.addEventListener('change', () => {
    seat.wanted = { ai: ai.value };
    if (who === 'judge') judgeChosen = true;
    else suggestJudge();
    draw(who);
  });
  model.addEventListener('change', () => { drawModelExtras(seat); });
  return seat;
}

/** The judge is, by default, the AI that is not debating. */
function suggestJudge() {
  if (judgeChosen) return;
  const free = AIS.filter((id) => id !== seats.A.ai.value && id !== seats.B.ai.value);
  const best = free.find((id) => ready[id]?.ok) ?? free[0];
  if (seats.judge.ai.value !== best) { seats.judge.ai.value = best; seats.judge.wanted = { ai: best }; draw('judge'); }
}

export function refresh() {
  for (const id of AIS) check(id);
  SEATS.forEach(draw);
}

export async function check(id) {
  ready[id] = null;
  models[id] = null;
  drawAll(id);
  ready[id] = await window.court.status(id);
  if (ready[id].ok || ready[id].kind === 'auth') {
    const list = await window.court.models(id);
    models[id] = list.ok ? list.models : [];
    if (!list.ok && ready[id].ok) ready[id] = list;
  } else models[id] = [];
  drawAll(id);
  return ready[id];
}

const drawAll = (id) => SEATS.filter((who) => seats[who]?.ai.value === id).forEach(draw);

export function draw(who) {
  const seat = seats[who];
  const id = seat.ai.value;
  if (who === 'judge') {
    const judge = el('div', 'judge');
    for (const part of ['body', 'bench', 'arm']) { const img = el('img'); img.src = `../../assets/judge/${part}.png`; img.alt = ''; judge.append(img); }
    seat.portrait.replaceChildren(judge);
  } else {
    seat.portrait.replaceChildren(createCharacter({ ai: id, cast: ctx.settings().cast, poses: ctx.poses }).node);
  }

  const list = models[id];
  seat.model.replaceChildren();
  if (ctx.demo) {
    seat.model.append(new Option(seat.wanted.model ?? 'recorded'));
  } else if (!list) seat.model.append(new Option(T.loadingModels, ''));
  else {
    for (const m of list) seat.model.append(new Option(m.label, m.id));
    if (id === 'claude') seat.model.append(new Option(T.otherModel, CUSTOM));
    if (!seat.model.options.length) seat.model.append(new Option(T.noModels, ''));
    const wanted = seat.wanted.model;
    // Older choices were names such as "opus", which meant the latest version.
    const same = wanted && (list.find((m) => m.id === wanted) ?? (id === 'claude' && !/\d/.test(wanted) && list.find((m) => m.id.includes(`-${wanted}-`))));
    if (same) seat.model.value = same.id;
    else if (wanted && id === 'claude') { seat.model.value = CUSTOM; seat.custom.value = wanted; }
  }
  seat.model.disabled = !list?.length;
  drawModelExtras(seat);

  const r = ready[id];
  seat.note.className = `ready ${r && !r.ok ? 'bad' : ''}`;
  seat.note.textContent = !r ? T.checking : r.ok ? r.detail : T.notReady[r.kind] ?? T.notReady.error;
  if (r && !r.ok) {
    const fix = el('button', 'link', T.openSettings);
    fix.addEventListener('click', () => ctx.onSettings());
    seat.note.append(fix);
  }
}

function drawModelExtras(seat) {
  const id = seat.ai.value;
  seat.custom.hidden = seat.model.value !== CUSTOM;
  const m = models[id]?.find((x) => x.id === seat.model.value) ?? models[id]?.[0];
  const efforts = ctx.demo ? [seat.wanted.effort ?? 'high'] : m?.efforts ?? [];
  const keep = seat.effort.value || seat.wanted.effort;
  seat.effort.replaceChildren(...(efforts.length ? efforts.map((e) => new Option(e, e)) : [new Option(T.noEffort, '')]));
  const pick = [keep, seat.wanted.effort, m?.effort].find((e) => efforts.includes(e));
  if (pick) seat.effort.value = pick;
  seat.effort.disabled = efforts.length < 2;
}

function drawSources() {
  const chip = (text, remove) => {
    const c = el('span', 'chip', text);
    const x = el('button', 'link', T.remove);
    x.addEventListener('click', () => { remove(); drawSources(); });
    c.append(x);
    return c;
  };
  $('sourceList').replaceChildren(
    ...(sources.folder ? [chip(sources.folder, () => { sources.folder = null; })] : []),
    ...sources.files.map((f) => chip(f.split(/[\\/]/).pop(), () => { sources.files = sources.files.filter((x) => x !== f); })),
  );
}

async function start() {
  const problem = (text) => { $('startProblem').textContent = text; };
  problem('');
  const caseText = $('caseText').value;
  if (!caseText.trim()) { problem(T.emptyCase); $('caseText').focus(); return; }
  const config = { judgeChosen };
  for (const who of SEATS) {
    const s = seats[who];
    const model = s.model.value === CUSTOM ? s.custom.value.trim() : s.model.value;
    config[who] = { ai: s.ai.value, model, effort: s.effort.value };
  }
  const used = [...new Set(SEATS.map((who) => config[who].ai))];
  if (used.includes('gemini') && ready.gemini?.kind === 'confirm') {
    if (!await ctx.confirmGemini()) return;
    await check('gemini');
    if (ready.gemini.ok) { problem(T.geminiReady); return; } // the models have just loaded: let the user choose
  }
  const bad = used.filter((id) => !ready[id]?.ok);
  if (bad.length) { problem(T.aiNotReady(bad.map((id) => ctx.ais[id].name).join(', '))); return; }
  if (SEATS.some((who) => !config[who].model)) { problem(T.noModel); return; }

  $('startButton').disabled = true;
  const r = await window.court.start({ caseText, config, folder: sources.folder, files: sources.files });
  $('startButton').disabled = false;
  if (!r.ok) { problem(r.message); return; }
  if (!ctx.demo) $('caseText').value = '';
  sources.folder = null;
  sources.files = [];
  drawSources();
  ctx.onRoom(r.state, true);
}

async function showPast() {
  const list = await window.court.sessions();
  const items = list.map((s) => {
    const b = el('button', 'session');
    const when = new Date(s.createdAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
    b.append(el('b', '', s.title), el('small', '', s.reservations ? T.reservations : T.phase[s.phase]),
      el('small', '', `${when} · ${s.sides.map((id) => ctx.ais[id]?.name ?? id).join(' vs ')}`));
    b.addEventListener('click', async () => {
      const r = await window.court.open(s.id);
      if (!r.ok) { b.append(el('small', 'problem', r.message)); return; }
      $('pastDialog').close();
      ctx.onRoom(r.state, false);
    });
    return b;
  });
  $('pastBody').replaceChildren(...(items.length ? items : [el('p', '', T.noSessions)]));
  $('pastDialog').showModal();
}
