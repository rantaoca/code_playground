// Starts the game: loads the data files and shaders, sets up the core and plugs in the modules.
// The libraries are most of the download and only modules.js needs them. So nothing here may import three.js or Spark: then
// the workers can paint the first land while those are still on their way.
import { Core, newState } from './core.js';
import { early, FILES, load } from './early.js';
import { countMemory } from './memory.js';
import { Quality } from './quality.js';
import { makeSaves } from './save.js';
import { rescue } from './world/rescue.js';
import { makeSupply, zonesOf } from './world/supply.js';
import { loadGround } from './world/zones.js';

const modules = import('./modules.js');
modules.catch(() => {}); // begin() waits for it and reports what goes wrong
const SHADERS = ['paint', 'splat.frag', 'screen.vert', 'sky', 'paper', 'figure.vert', 'figure.frag', 'skin.vert', 'skin.frag', 'ink', 'star', 'marks', 'sheet', 'carved', 'glow', 'cut', 'stone', 'line', 'tube'].map((name) => `src/look/shaders/${name}.glsl`);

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

const breath = () => new Promise((done) => { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => { port1.close(); done(null); }; port2.postMessage(0); });

async function begin() {
  const get = async (paths) => Object.fromEntries(await Promise.all(paths.map(async (path) => [path, await load(path)])));
  const shaders = get(SHADERS), files = await get(FILES); shaders.catch(() => {});
  // For the checks, on this computer only: also shows a zone that isn't finished yet.
  const local = ['localhost', '127.0.0.1'].includes(location.hostname), also = local && query.get('also');
  if (also && !files['data/zones.json'].includes(also)) files['data/zones.json'].push(also);
  await Promise.all(files['data/zones.json'].map(async (name) => {
    const zone = files[`data/zones/${name}.json`] = await load(`data/zones/${name}.json`), kinds = new Set((zone.animals ?? []).map(({ kind }) => `data/animals/${kind}.json`));
    await Promise.all([...kinds].map(async (path) => { files[path] = await load(path); }));
  }));
  await loadGround(zonesOf(files));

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
  shared.supply = makeSupply({ files, seed: state.seed, onError: showError, workers: early.workers });
  rescue(state, shared.supply.scene);
  shared.supply.feed(state.player?.x === undefined ? shared.supply.scene.island.start : state.player, Math.max(quality.detail, 0.8));
  shared.memory = () => countMemory({ gl: shared.renderer.getContext(), workers: core.get('world')?.workers ?? 0, sounds: core.get('sound')?.bytes ?? 0 });
  core.on('beat', (ms) => {
    quality.may = state.mode === 'play' && !core.get('fight')?.now;
    if (!(state.mode === 'play' ? quality.beat(ms) : quality.hush())) return;
    core.rest = quality.rest;
    store.set('quality', quality.level);
  });
  shared.work = 0; shared.saves = saves;
  const test = query.get('test'), jump = test === 'quest' && local;
  shared.test = test === 'quest' ? null : test; // the zoo and other test pages bring their own animals
  if (jump) shared.saves = null;
  core.on('worked', (ms) => { shared.work += (ms - shared.work) * 0.05; });

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  shared.stillness = motion.matches;
  motion.addEventListener('change', () => { shared.stillness = motion.matches; });
  core.on('settings', () => store.set('settings', state.settings));

  Object.assign(files, await shaders);
  // Between two modules the page takes in what the workers have made, and hands out more: they never sit idle meanwhile.
  for (const module of (await modules).default) { core.use(module); await breath(); }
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
