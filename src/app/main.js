import { app, BrowserWindow, ipcMain, dialog, shell, clipboard, Menu } from 'electron';
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Debate, newDebate } from '../engine/debate.js';
import { PROVIDERS } from '../providers/index.js';
import { createFake } from '../providers/fake.js';
import { killAll } from '../providers/spawn.js';
import { createKeys } from './keys.js';
import { createSessions } from './sessions.js';
import { deliver, copyAll, copyOne } from './delivery.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const demoArg = process.argv.find((a) => a === '--demo' || a.startsWith('--demo='));
const demo = demoArg ? JSON.parse(readFileSync(path.join(root, 'tests', 'fixtures', `${demoArg.split('=')[1] ?? 'demo'}.json`), 'utf8')) : null;

if (process.env.DEBATE_USER_DATA) app.setPath('userData', process.env.DEBATE_USER_DATA);
else if (demo) app.setPath('userData', path.join(app.getPath('appData'), 'AI Debate Room Demo'));
app.setAppUserModelId('room.debate.ai');

const data = app.getPath('userData');
const file = (...parts) => path.join(data, ...parts);
mkdirSync(file('prompts'), { recursive: true });

// ---- Settings, keys, prompts ----

// The brand logos are not published. A local build that has the pictures in assets/cast-brands offers them.
const poses = Object.fromEntries(['cast-brands', 'cast-original'].map((cast) => {
  try { return [cast, readdirSync(path.join(root, 'assets', cast)).filter((f) => f.endsWith('.png'))]; } catch { return [cast, []]; }
}));
const hasBrands = poses['cast-brands'].length > 0;

const DEFAULTS = {
  theme: 'cream', muted: false, cast: hasBrands ? 'brands' : 'original', geminiAccepted: false,
  auth: { claude: 'subscription', codex: 'subscription', gemini: 'subscription' },
  last: null,
};
let settings = { ...DEFAULTS };
try { settings = { ...DEFAULTS, ...JSON.parse(readFileSync(file('settings.json'), 'utf8')) }; } catch { /* first run */ }
if (!hasBrands) settings.cast = 'original';
const saveSettings = () => writeFileSync(file('settings.json'), JSON.stringify(settings, null, 2), 'utf8');

const keys = createKeys(file('keys.json'));
const sessions = createSessions(file('sessions'), (ai) => PROVIDERS[ai]?.name ?? ai);

const PROMPTS = ['participant.md', 'judge.md'];
function copyPrompts(force) {
  for (const name of PROMPTS) if (force || !existsSync(file('prompts', name))) writeFileSync(file('prompts', name), readFileSync(path.join(root, 'prompts', name)));
}
copyPrompts(false);
const prompt = (name) => readFileSync(file('prompts', name), 'utf8').trim();

// ---- AIs ----

const fail = (kind, message) => Object.assign(new Error(message), { kind });

function provider(ai) {
  if (!PROVIDERS[ai]) throw fail('error', `Unknown AI: ${ai}`);
  if (demo) return createFake({ who: ai, replies: {} });
  const byKey = settings.auth[ai] === 'key';
  const key = byKey ? keys.get(ai) : null;
  if (byKey && !key) throw fail('auth', 'No API key is saved.');
  // Nothing of the Antigravity CLI runs on a subscription before the user accepts the notice.
  if (ai === 'gemini' && !byKey && !settings.geminiAccepted) throw fail('confirm', 'Gemini by subscription needs your confirmation first.');
  return PROVIDERS[ai].create({ key });
}

const safely = async (job) => { try { return { ok: true, ...(await job()) }; } catch (e) { return { ok: false, kind: e.kind ?? 'error', message: e.message }; } };

// ---- The files of the result ----

/** Prints a page in a hidden window that has no scripts, no network and no permissions. */
async function toPdf(html) {
  const page = file(`pdf-${process.pid}.html`);
  const hidden = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false } });
  try {
    writeFileSync(page, html, 'utf8');
    await hidden.loadFile(page);
    return await hidden.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { top: 0.8, bottom: 0.8, left: 0.8, right: 0.8 } });
  } finally {
    hidden.destroy();
    rmSync(page, { force: true });
  }
}

const resultFolder = (s) => path.join(sessions.dirOf(s.id), 'result');
let delivering = Promise.resolve([]);
/** One at a time, so the screen can ask while the files are still being written. */
function deliverFiles(s) {
  if (!s?.result) return Promise.resolve([]);
  delivering = delivering.catch(() => {}).then(() => deliver(resultFolder(s), s.result.output, { toPdf }));
  return delivering;
}

// ---- The current debate ----

let win = null;
let debate = null;
const tell = (event) => { if (win && !win.isDestroyed()) win.webContents.send('court:event', event); };

function attach(state, reopened) {
  const dir = sessions.dirOf(state.id);
  const fakes = {};
  debate = new Debate(state, {
    reopened,
    save: (s) => { sessions.save(s); if (s.result) deliverFiles(s).catch(() => {}); },
    emit: (event) => tell({ session: state.id, ...event }),
    random: demo ? () => 0 : Math.random,
    call: ({ who, signal, ...rest }) => {
      const { ai, model, effort } = state.config[who];
      const p = demo ? (fakes[who] ??= createFake({ who, replies: demo.replies, delay: demo.delay ?? 1200 })) : provider(ai);
      signal.addEventListener('abort', () => p.cancel(), { once: true });
      return p.send({ ...rest, model, effort, sources: state.sources, dir, name: who });
    },
  });
  return debate;
}

const running = () => Boolean(debate?.running);

const api = {
  boot() {
    const ais = Object.fromEntries(Object.entries(PROVIDERS).map(([id, p]) => [id, { name: p.name, cli: p.cli, hasKey: keys.has(id) }]));
    return { settings, ais, poses, hasBrands, demo: demo ? { config: demo.config, caseText: demo.caseText } : null };
  },
  status: (ai) => safely(() => provider(ai).check()),
  models: (ai) => safely(async () => ({ models: await provider(ai).models() })),

  /** One short real message, the only way to know that a login or key works. */
  test: (ai) => safely(async () => {
    const p = provider(ai);
    await p.check();
    const last = settings.last?.[['A', 'B', 'judge'].find((who) => settings.last?.[who]?.ai === ai)];
    const list = await p.models();
    const pick = last ?? { model: list[0].id, effort: list[0].efforts.includes('low') ? 'low' : list[0].effort };
    const dir = file('connection-test');
    mkdirSync(path.join(dir, 'workspace'), { recursive: true });
    const { text, model } = await p.send({ text: 'Reply with only the word OK.', model: pick.model, effort: pick.effort, sources: null, dir, name: ai });
    return { detail: `${model ?? pick.model} answered: ${text.trim().slice(0, 80)}` };
  }),

  saveSettings(change) {
    if (['cream', 'holo'].includes(change.theme)) settings.theme = change.theme;
    if (change.cast === 'original' || (change.cast === 'brands' && hasBrands)) settings.cast = change.cast;
    if (typeof change.muted === 'boolean') settings.muted = change.muted;
    if (change.last) settings.last = change.last;
    for (const [ai, mode] of Object.entries(change.auth ?? {})) if (PROVIDERS[ai] && ['subscription', 'key'].includes(mode)) settings.auth = { ...settings.auth, [ai]: mode };
    saveSettings();
    return settings;
  },
  setKey: (ai, key) => safely(() => {
    if (!PROVIDERS[ai] || typeof key !== 'string' || !/^\S{8,}$/.test(key.trim())) throw fail('error', 'This does not look like an API key.');
    keys.set(ai, key.trim());
    return {};
  }),
  clearKey(ai) { keys.clear(ai); },
  acceptGemini() { settings.geminiAccepted = true; saveSettings(); return settings; },

  async pickFolder() {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  },
  async pickFiles() {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'] });
    return r.canceled ? [] : r.filePaths;
  },

  start: ({ caseText, config, folder, files }) => safely(() => {
    if (running()) throw fail('error', 'A debate is already running.');
    if (!caseText?.trim()) throw fail('error', 'Write the case first.');
    for (const who of ['A', 'B', 'judge']) provider(config[who].ai);
    if (folder && !statSync(folder).isDirectory()) throw fail('error', 'The folder was not found.');
    const made = sessions.create(files ?? []);
    if (!demo) { settings.last = config; saveSettings(); }
    const state = newDebate({
      id: made.id, caseText: caseText.trim(), config, sources: { folder: folder || null, files: made.files },
      prompts: { participant: prompt('participant.md'), judge: prompt('judge.md') },
    });
    sessions.save(state);
    attach(state, false).start();
    return { state };
  }),
  open: (id) => safely(() => {
    if (running()) throw fail('error', 'A debate is already running.');
    const d = attach(sessions.load(id), true);
    return { state: d.s };
  }),
  sessions: () => sessions.list(),

  intervene: (text) => { debate?.intervene(String(text)); },
  pause: () => { debate?.pause(); },
  stop: () => debate?.stop(),
  resume: () => { debate?.resume(); },

  copyVerdict() { clipboard.writeText(sessions.verdictMarkdown(debate.s)); },
  async saveVerdict() {
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), 'verdict.md'), filters: [{ name: 'Markdown', extensions: ['md'] }] });
    if (r.canceled) return false;
    writeFileSync(r.filePath, sessions.verdictMarkdown(debate.s), 'utf8');
    return true;
  },
  files: () => safely(async () => ({ folder: resultFolder(debate.s), files: await deliverFiles(debate.s) })),
  openResult: () => safely(async () => {
    const problem = await shell.openPath(resultFolder(debate.s));
    if (problem) throw fail('error', problem);
    return {};
  }),
  saveFile: (index) => safely(async () => {
    const found = (await deliverFiles(debate.s))[index];
    if (!found || found.error) throw fail('error', found?.error ?? 'The file was not found.');
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), path.basename(found.path)) });
    if (r.canceled) return { saved: null };
    copyOne(found.path, r.filePath);
    return { saved: r.filePath };
  }),
  saveAllFiles: () => safely(async () => {
    const { s } = debate;
    await deliverFiles(s);
    const r = await dialog.showOpenDialog(win, { defaultPath: app.getPath('downloads'), properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled) return { saved: null };
    return { saved: copyAll(resultFolder(s), r.filePaths[0], s.id) };
  }),
  openPrompts: () => shell.openPath(file('prompts')),
  restorePrompts: () => copyPrompts(true),
};

// ---- Window ----

const openLink = (url) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); };

function createWindow() {
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({
    width: 1280, height: 760, minWidth: 960, minHeight: 600, show: false,
    title: 'AI Debate Room', icon: path.join(root, 'assets', 'icon.png'),
    backgroundColor: settings.theme === 'holo' ? '#100e20' : '#fbe9cf',
    webPreferences: { preload: path.join(root, 'src', 'app', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.webContents.setWindowOpenHandler(({ url }) => { openLink(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => { e.preventDefault(); openLink(e.url); });
  win.webContents.session.setPermissionRequestHandler((_wc, _permission, answer) => answer(false));
  win.on('closed', () => { win = null; });
  win.loadFile(path.join(root, 'src', 'ui', 'index.html'));
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  for (const [name, handler] of Object.entries(api)) {
    ipcMain.handle(`court:${name}`, (event, ...args) => {
      if (event.senderFrame !== win?.webContents.mainFrame) throw new Error('Refused.');
      return handler(...args);
    });
  }
  app.whenReady().then(createWindow);
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', killAll);
}
