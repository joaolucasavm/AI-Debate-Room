// Characters: which picture each AI uses, poses, blinking and status balloons.

const ORIGINAL = { claude: 'spark', codex: 'boombox', gemini: 'sprout' };
const BRANDS = { claude: 'claude', codex: 'gpt', gemini: 'gemini' };
const BALLOON_MS = 3000;

export const el = (tag, className = '', text = null) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== null) node.textContent = text;
  return node;
};

export function showBalloon(balloon, text, ms = BALLOON_MS) {
  clearTimeout(balloon.timer);
  if (!text) { balloon.classList.remove('on'); return; }
  balloon.textContent = text;
  balloon.classList.add('on');
  balloon.timer = setTimeout(() => balloon.classList.remove('on'), ms);
}

/** Blinks every 4 to 6 seconds while the element is on the page. */
export function blinkLoop(node, shut, open) {
  const next = () => setTimeout(() => {
    if (!node.isConnected) return;
    shut();
    setTimeout(() => { open(); next(); }, 150);
  }, 4000 + Math.random() * 2000);
  next();
}

export function createCharacter({ ai, cast, poses, name, detail }) {
  const original = cast === 'original';
  const folder = original ? 'cast-original' : 'cast-brands';
  const base = (original ? ORIGINAL : BRANDS)[ai];
  const files = poses[folder];
  // Only the poses that exist are used; one picture plus movement is enough.
  const pick = (pose) => [`${base}-${pose}.png`].find((f) => files.includes(f));
  const url = (f) => `../../assets/${folder}/${f}`;
  const idle = pick('idle') ?? `${base}.png`;

  const stage = el('div', `stage ${ai}`);
  const figure = el('div', 'figure');
  const actor = el('div', `actor ${original ? 'original' : ''}`);
  const img = el('img', original ? '' : `face-${ai}`);
  img.alt = '';
  img.src = url(idle);
  const balloon = el('div', 'balloon');
  balloon.setAttribute('role', 'status');
  actor.append(img, balloon);
  figure.append(actor);
  stage.append(el('div', 'pad'), figure);
  if (name) {
    const who = el('div', 'who', name);
    who.append(el('small', '', detail));
    stage.append(who);
  }
  for (const pose of ['talk', 'blink', 'happy']) if (pick(pose)) new Image().src = url(pick(pose)); // preload

  let mood = 'idle';
  let mouth = null;
  const show = (pose) => { img.src = url(pick(pose) ?? idle); };
  if (pick('blink')) blinkLoop(img, () => mood === 'idle' && show('blink'), () => mood === 'idle' && show('idle'));

  return {
    node: stage,
    say: (text) => showBalloon(balloon, text),
    set(next) {
      if (next === mood) return;
      mood = next;
      clearInterval(mouth);
      stage.classList.toggle('talking', next === 'talking');
      stage.classList.toggle('happy', next === 'happy');
      show(next === 'happy' ? 'happy' : 'idle');
      if (next === 'talking' && pick('talk')) {
        let open = false;
        mouth = setInterval(() => { open = !open; show(open ? 'talk' : 'idle'); }, 170);
      }
    },
  };
}
