// Starts the game: loads the data files and shaders, sets up the core and plugs in the modules.
import animals from './animals/animals.js';
import trail from './animals/trail.js';
import { Core, newState } from './core.js';
import fight from './fight/fights.js';
import input from './input/input.js';
import look from './look/look.js';
import marks from './look/marks.js';
import { countMemory } from './memory.js';
import hands from './player/hands.js';
import player from './player/player.js';
import { Quality } from './quality.js';
import map from './quest/map.js';
import quest from './quest/quest.js';
import scenery from './quest/scenery.js';
import save, { makeSaves } from './save.js';
import sound from './sound/sound.js';
import show from './survive/show.js';
import things from './survive/things.js';
import ask from './ui/ask.js';
import teach from './ui/teach.js';
import ui from './ui/ui.js';
import world from './world/world.js';

const SHADERS = ['paint', 'splat.frag', 'screen.vert', 'sky', 'paper', 'figure.vert', 'figure.frag', 'skin.vert', 'skin.frag', 'ink', 'star', 'marks', 'sheet', 'carved', 'glow', 'cut', 'stone', 'line'].map((name) => `src/look/shaders/${name}.glsl`);

const query = new URLSearchParams(location.search), oops = document.getElementById('oops');
const store = {
  get(name) { try { return JSON.parse(localStorage.getItem(`brushwild:${name}`)); } catch { return null; } },
  set(name, value) { try { localStorage.setItem(`brushwild:${name}`, JSON.stringify(value)); } catch { /* Private mode: play without saving. */ } },
};

let shown = 0;
function showError(error, where = '') {
  console.error(where, error);
  if (shown++ > 5) return;
  oops.hidden = false;
  oops.textContent = `Something broke${where ? ` in ${where}` : ''}. The last working version keeps running.\n${error?.message ?? error}`;
}

async function load(path) {
  const answer = await fetch(new URL(`../${path}`, import.meta.url));
  if (!answer.ok) throw new Error(`${path} could not be loaded (${answer.status})`);
  return path.endsWith('.json') ? answer.json() : answer.text();
}

async function begin() {
  const files = Object.fromEntries(await Promise.all(['tuning.json', 'data/zones.json', 'data/foods.json', 'data/things.json', 'data/quest.json', ...SHADERS].map(async (path) => [path, await load(path)])));
  await Promise.all(files['data/zones.json'].map(async (name) => {
    const zone = files[`data/zones/${name}.json`] = await load(`data/zones/${name}.json`);
    await Promise.all((zone.animals ?? []).map(async ({ kind }) => { files[`data/animals/${kind}.json`] ??= await load(`data/animals/${kind}.json`); }));
  }));

  // The local dev server can hand over the place you were in before the page reloaded.
  const kept = /** @type {any} */ (globalThis).brushwildPlace, saves = makeSaves(store), seed = query.get('seed') ?? saves.seed ?? store.get('seed') ?? String(Math.floor(Math.random() * 1e6));
  const state = kept ?? newState(seed);
  if (!kept) Object.assign(state.settings, store.get('settings'));
  store.set('seed', state.seed);
  if (!kept && !query.has('test')) saves.restore(state, files);
  const core = new Core({ files, state, onError: showError }), { shared } = core, { tuning } = core;
  Object.assign(globalThis, { brushwild: core });
  core.drawing = !(/** @type {any} */ (globalThis).brushwildQuiet); // the checks load everything before they draw

  const phone = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches || Math.min(screen.width, screen.height) < 500;
  const plan = tuning.quality[phone ? 'phone' : 'computer'], ratio = Math.min(devicePixelRatio || 1, plan.levels[0].scale);
  shared.device = { phone, maxRatio: ratio, memory: phone ? { capacity: 2.1e6, drawn: 1e6, copies: 24576 } : { capacity: 3.2e6, drawn: 2.1e6, copies: 24576 } };

  // If the last visit ended without closing properly, the page probably ran out of memory: start one level lower.
  const last = store.get('quality'), crashed = store.get('open') === true;
  const quality = shared.quality = new Quality({ ...plan, start: (last ?? plan.start) + (crashed ? 1 : 0), patience: tuning.quality.patience });
  if (query.has('quality')) { quality.level = Math.min(plan.levels.length, Math.max(1, Number(query.get('quality')))) - 1; quality.held = true; }
  quality.detail = Math.min(1, Math.sqrt(quality.now.splats / 300000));
  shared.detail = quality.detail;
  shared.memory = () => countMemory({ gl: shared.renderer.getContext(), workers: core.get('world')?.workers ?? 0, sounds: core.get('sound')?.bytes ?? 0 });
  core.on('beat', (ms) => {
    if (state.mode !== 'play' || !quality.beat(ms)) return;
    core.rest = quality.rest;
    store.set('quality', quality.level);
  });
  shared.work = 0; shared.saves = saves;
  const test = query.get('test'), jump = test === 'quest' && ['localhost', '127.0.0.1'].includes(location.hostname);
  shared.test = test === 'quest' ? null : test; // the zoo and other test pages bring their own animals
  if (jump) shared.saves = null;
  core.on('worked', (ms) => { shared.work += (ms - shared.work) * 0.05; });

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  shared.stillness = motion.matches;
  motion.addEventListener('change', () => { shared.stillness = motion.matches; });
  core.on('settings', () => store.set('settings', state.settings));

  for (const module of [look, input, world, player, things, quest, hands, map, scenery, show, animals, trail, fight, marks, sound, ui, ask, teach, save]) core.use(module);
  if (query.has('debug')) core.use((await import('./ui/debug.js')).default);
  if (shared.test === 'perf') core.use((await import('./ui/perf.js')).default);
  if (shared.test === 'zoo') core.use((await import('./ui/zoo.js')).default);
  if (shared.test === 'rhythm') core.use((await import('./ui/rhythm.js')).default);
  if (jump) core.use((await import('./ui/jump.js')).default);
  if (shared.test === 'charge') core.use((await import('./ui/charge.js')).default);

  addEventListener('resize', () => core.each('resize'));
  // Out of sight: stop everything, and come back to the pause menu.
  const hide = () => { store.set('open', false); if (state.mode === 'play') core.setMode('pause'); core.halt(); };
  const back = () => { store.set('open', true); core.halt(); core.lastTime = core.lastDrawn = 0; core.run(); };
  document.addEventListener('visibilitychange', () => (document.hidden ? hide() : back()));
  addEventListener('pagehide', hide);
  addEventListener('pageshow', (event) => { if (event.persisted) back(); });

  // If the phone takes the graphics card away, build everything again and carry on from the same place.
  const canvas = document.querySelector('canvas');
  canvas.addEventListener('webglcontextlost', (event) => { event.preventDefault(); if (state.mode === 'play') core.setMode('pause'); core.halt(); });
  canvas.addEventListener('webglcontextrestored', () => { core.use(core.modules.get('look').module); core.halt(); core.run(); });

  addEventListener('error', (event) => { if (event.error) showError(event.error); });
  addEventListener('unhandledrejection', (event) => showError(event.reason));
  store.set('open', true);
  if (!document.hidden) core.run();
}

begin().catch((error) => {
  showError(error);
  if (!document.createElement('canvas').getContext('webgl2')) oops.textContent = 'This browser can’t draw the island: it needs WebGL 2. Try a newer browser.';
});
