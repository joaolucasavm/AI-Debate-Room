import { T } from './strings.js';
import { el } from './cast.js';

const $ = (id) => document.getElementById(id);
let ctx = null;

export function initSettings(context) { ctx = context; }

export function confirmGemini() {
  return new Promise((done) => {
    const dialog = $('geminiDialog');
    let yes = false;
    $('geminiYes').onclick = async () => { yes = true; ctx.setSettings(await window.court.acceptGemini()); dialog.close(); };
    $('geminiNo').onclick = () => dialog.close();
    dialog.addEventListener('close', () => done(yes), { once: true });
    dialog.showModal();
  });
}

function choices(name, options, value, onPick) {
  const row = el('div', 'row');
  for (const [id, label] of options) {
    const wrap = el('label', 'choice');
    const input = el('input');
    input.type = 'radio';
    input.name = name;
    input.checked = id === value;
    input.addEventListener('change', () => onPick(id));
    wrap.append(input, document.createTextNode(label));
    row.append(wrap);
  }
  return row;
}

function aiCard(id) {
  const info = ctx.ais[id];
  const card = el('section', 'card');
  const mode = ctx.settings().auth[id];
  const note = el('p', 'ready');
  note.style.textAlign = 'left';
  const row = el('div', 'row');

  const report = (r) => {
    note.className = `ready ${r.ok ? '' : 'bad'}`;
    note.textContent = r.ok ? r.detail : [T.notReady[r.kind] ?? T.notReady.error, r.kind === 'auth' && mode === 'subscription' ? T.loginHow[id] : r.message].filter(Boolean).join('. ');
  };
  const recheck = async () => { note.className = 'ready'; note.textContent = T.checking; report(await ctx.check(id)); };

  card.append(el('h3', '', `${info.name} (${info.cli})`), choices(`auth-${id}`, [['subscription', T.subscription], ['key', T.apiKey]], mode, async (value) => {
    ctx.setSettings(await window.court.saveSettings({ auth: { [id]: value } }));
    card.replaceWith(aiCard(id));
  }));

  if (mode === 'key') {
    const keyRow = el('div', 'row');
    const input = el('input');
    input.type = 'password';
    input.autocomplete = 'off';
    input.placeholder = info.hasKey ? T.keySaved : T.keyEmpty;
    input.setAttribute('aria-label', T.apiKey);
    const save = el('button', '', T.saveKey);
    save.addEventListener('click', async () => {
      const r = await window.court.setKey(id, input.value);
      input.value = '';
      if (!r.ok) { report(r); return; }
      info.hasKey = true;
      card.replaceWith(aiCard(id));
    });
    keyRow.append(input, save);
    if (info.hasKey) {
      const remove = el('button', '', T.removeKey);
      remove.addEventListener('click', async () => { await window.court.clearKey(id); info.hasKey = false; card.replaceWith(aiCard(id)); });
      keyRow.append(remove);
    }
    card.append(keyRow);
  }

  const test = el('button', '', T.test);
  test.title = T.testHint;
  test.addEventListener('click', async () => {
    if (id === 'gemini' && mode === 'subscription' && !ctx.settings().geminiAccepted && !await confirmGemini()) return;
    test.disabled = true;
    note.className = 'ready';
    note.textContent = T.testing;
    report(await window.court.test(id));
    test.disabled = false;
    ctx.check(id);
  });
  row.append(test);
  card.append(note, row);
  recheck();
  return card;
}

export function openSettings() {
  const s = ctx.settings();
  const look = el('section', 'card');
  look.append(
    el('h3', '', T.themeTitle), choices('theme', T.themes, s.theme, (theme) => ctx.change({ theme })),
    ...(ctx.hasBrands ? [el('h3', '', T.castTitle), choices('cast', T.casts, s.cast, (cast) => ctx.change({ cast }))] : []),
    el('h3', '', T.soundTitle), choices('sound', T.sounds, s.muted ? 'off' : 'on', (v) => ctx.change({ muted: v === 'off' })),
  );
  const prompts = el('section', 'card');
  const row = el('div', 'row');
  const open = el('button', '', T.openPrompts);
  open.addEventListener('click', () => window.court.openPrompts());
  const restore = el('button', '', T.restorePrompts);
  const done = el('span');
  restore.addEventListener('click', async () => { await window.court.restorePrompts(); done.textContent = T.promptsRestored; });
  row.append(open, restore, done);
  prompts.append(el('h3', '', T.promptsTitle), el('p', '', T.promptsHint), row);
  $('settingsBody').replaceChildren(...Object.keys(ctx.ais).map(aiCard), look, prompts);
  $('settingsDialog').showModal();
}
