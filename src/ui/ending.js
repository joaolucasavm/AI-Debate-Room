// Gavel, effects, stamp and the verdict window.

import { T } from './strings.js';
import { md } from './md.js';
import { el } from './cast.js';
import { filesOf, readableOutput } from '../engine/files.js';

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const REST = 0;
const RAISED = -26;
const DOWN = 58;
const LIGHT_MS = 600;
const FINAL_MS = 1300;
const STAMP_MS = 1300;

let muted = false;
export const setMuted = (value) => { muted = value; };

function play(name) {
  if (muted) return;
  const sound = new Audio(`../../assets/effects/${name}.wav`);
  sound.play().catch(() => {});
}

let angle = REST;
async function swing(to, ms, easing) {
  const arm = document.querySelector('#judge .arm');
  const from = angle;
  angle = to;
  const move = arm.animate([{ transform: `rotate(${from}deg)` }, { transform: `rotate(${to}deg)` }], { duration: ms, easing, fill: 'forwards' });
  await move.finished;
}

function effect(name, ms) {
  const img = new Image();
  img.alt = '';
  img.src = `../../assets/effects/${name}.webp?${performance.now()}`; // a new address plays it from the first frame
  $('impact').append(img);
  setTimeout(() => img.remove(), ms);
}

async function strike(name, sound, ms) {
  await swing(RAISED, 250, 'ease-out');
  await swing(DOWN, 95, 'ease-in');
  $('judge').classList.add('shut');
  setTimeout(() => $('judge').classList.remove('shut'), 260);
  effect(name, ms);
  play(sound);
}

/** The short hit: tiebreak, remand and the first beat of the ending. */
export async function lightHit() {
  await strike('hit-light', 'hit-light', LIGHT_MS);
  await sleep(260);
}

export const restArm = () => swing(REST, 300, 'ease-in-out');

export async function runEnding(state, { judgeSays, celebrate }) {
  const reservations = state.result.reservations;
  if (!reservations) { judgeSays(T.approved); celebrate(); }
  await sleep(500);
  await lightHit();
  if (!reservations) {
    await strike(calm() ? 'hit-light' : 'hit-final', 'closed', calm() ? LIGHT_MS : FINAL_MS);
    $('flash').animate([{ opacity: 0.95 }, { opacity: 0 }], { duration: 420, easing: 'ease-out' });
    if (!calm()) {
      $('room').animate([[0, 0], [-9, 5], [8, -6], [-6, -4], [5, 4], [-2, 1], [0, 0]].map(([x, y]) => ({ transform: `translate(${x}px,${y}px)` })), { duration: 300 });
    }
    await sleep(calm() ? 200 : 420);
  }
  const stamp = $('stamp');
  stamp.classList.toggle('amber', Boolean(reservations));
  stamp.querySelector('strong').textContent = T.closed;
  stamp.querySelector('span').textContent = reservations ? T.reservations : T.agree;
  stamp.hidden = false;
  if (!calm()) await stamp.animate([{ scale: 2.2, opacity: 0 }, { scale: 0.92, opacity: 1, offset: 0.6 }, { scale: 1.05, offset: 0.8 }, { scale: 1 }], { duration: 360, easing: 'ease-out' }).finished;
  await sleep(STAMP_MS);
  restArm();
  showVerdict(state, true);
  await sleep(300);
  stamp.hidden = true;
}

export function showVerdict(state, animated) {
  const { output, reservations } = state.result;
  $('verdictTitle').textContent = T.verdict;
  $('verdictText').innerHTML = md(readableOutput(output));
  drawFiles(output);
  const warning = $('verdictWarning');
  warning.hidden = !reservations;
  warning.replaceChildren();
  if (reservations) {
    const title = document.createElement('strong');
    title.textContent = T.reservations;
    const summary = document.createElement('p');
    summary.textContent = reservations.summary;
    const list = document.createElement('ul');
    for (const q of reservations.quotes ?? []) {
      const item = document.createElement('li');
      item.textContent = `${T.quoteFrom(q.message)}: "${q.quote}" ${q.problem}`;
      list.append(item);
    }
    warning.append(title, summary, list);
  }
  $('shade').hidden = false;
  $('verdict').hidden = false;
  $('verdict').querySelector('.scroll').scrollTop = 0;
  $('copyButton').focus({ preventScroll: true });
  if (animated) {
    $('shade').animate([{ opacity: 0 }, { opacity: 0.55 }], { duration: 300 });
    if (!calm()) $('verdict').animate([{ transform: 'scale(.05)', opacity: 0 }, { transform: 'scale(1.03)', opacity: 1, offset: 0.75 }, { transform: 'scale(1)' }], { duration: 460, easing: 'cubic-bezier(.2,.8,.3,1)' });
  }
}

/** The list of created files, with where they are and the ways to take them. */
async function drawFiles(output) {
  const box = $('verdictFiles');
  box.hidden = !filesOf(output).length;
  box.replaceChildren();
  if (box.hidden) return;
  const content = el('div');
  box.append(content);
  content.append(el('strong', '', T.filesTitle), el('p', '', T.filesCreating));
  const r = await window.court.files();
  if (!content.isConnected) return; // another verdict was opened meanwhile
  const note = el('p', 'note');
  note.setAttribute('role', 'status');
  const button = (label, job) => {
    const b = el('button', '', label);
    b.addEventListener('click', async () => {
      const done = await job();
      if (!done.ok) note.textContent = done.message;
      else if (done.saved) note.textContent = T.savedTo(done.saved);
    });
    return b;
  };
  if (!r.ok) { content.replaceChildren(el('strong', '', T.filesTitle), el('p', '', T.fileFailed(r.message))); return; }
  const list = el('ul');
  r.files.forEach((f, i) => {
    const item = el('li');
    item.append(el('span', 'file', f.name), f.error ? el('span', 'failed', T.fileFailed(f.error)) : button(T.saveOne, () => window.court.saveFile(i)));
    list.append(item);
  });
  const buttons = el('div', 'buttons');
  const made = r.files.filter((f) => !f.error).length;
  if (made) buttons.append(button(T.openFolder, () => window.court.openResult()));
  if (made > 1) buttons.append(button(T.saveAll, () => window.court.saveAllFiles()));
  content.replaceChildren(el('strong', '', T.filesTitle), list, el('p', '', T.filesFolder), el('p', 'path', r.folder), buttons, note);
}

export function hideVerdict() {
  $('shade').hidden = true;
  $('verdict').hidden = true;
}
