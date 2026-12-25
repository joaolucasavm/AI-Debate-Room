import { T } from './strings.js';
import { initHome, refresh, check, draw } from './home.js';
import { initRoom, openRoom, leaveRoom, onEvent, drawCast } from './room.js';
import { initSettings, openSettings, confirmGemini } from './settings.js';
import { setMuted } from './ending.js';

const $ = (id) => document.getElementById(id);
document.querySelectorAll('[data-t]').forEach((n) => { n.textContent = T[n.dataset.t]; });
document.querySelectorAll('[data-hint]').forEach((n) => { n.placeholder = T[n.dataset.hint]; });

const boot = await window.court.boot();
let settings = boot.settings;

function applySettings(next) {
  settings = next;
  document.body.className = settings.theme;
  $('themeButton').textContent = settings.theme === 'cream' ? T.toHolo : T.toCream;
  $('themeButton').title = T.theme;
  $('muteButton').textContent = settings.muted ? T.soundOff : T.soundOn;
  $('muteButton').title = settings.muted ? T.unmute : T.mute;
  setMuted(settings.muted);
}

async function change(part) {
  applySettings(await window.court.saveSettings(part));
  if (part.cast) { ['A', 'B'].forEach(draw); drawCast(); }
}

function goHome() {
  leaveRoom();
  $('room').hidden = true;
  $('homeButton').hidden = true;
  $('home').hidden = false;
  if (!boot.demo) refresh();
}

function goRoom(state, live) {
  $('home').hidden = true;
  $('room').hidden = false;
  openRoom(state, live);
}

const ctx = {
  ais: boot.ais, poses: boot.poses, hasBrands: boot.hasBrands, demo: boot.demo,
  settings: () => settings, setSettings: applySettings, change, check, confirmGemini,
  onSettings: openSettings, onHome: goHome, onRoom: goRoom,
};

applySettings(settings);
initSettings(ctx);
initRoom(ctx);
initHome(ctx);
window.court.onEvent(onEvent);
$('homeButton').addEventListener('click', goHome);
$('settingsButton').addEventListener('click', openSettings);
$('themeButton').addEventListener('click', () => change({ theme: settings.theme === 'cream' ? 'holo' : 'cream' }));
$('muteButton').addEventListener('click', () => change({ muted: !settings.muted }));
document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
$('home').hidden = false;

if (boot.demo) {
  const r = await window.court.start({ caseText: boot.demo.caseText, config: boot.demo.config, folder: null, files: [] });
  if (r.ok) goRoom(r.state, true);
}
