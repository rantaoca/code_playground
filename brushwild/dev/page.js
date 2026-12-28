// The prompt box and the replay, in the page. Only dev.mjs hands this file out, so the public site never sees it.
// The other half of the box is dev/prompt.mjs.
//   T opens the box: say what should change. U undoes the last prompt. B goes back 5 seconds and plays them again.
import * as THREE from 'three';

const w = /** @type {any} */ (window), dev = w.brushwildDev, BACK = 5, EVERY = 0.5, EARLY = 4; // seconds, seconds, milliseconds
const GAME = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyE', 'KeyF', 'KeyQ', 'KeyR', 'KeyH', 'Enter']);
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
let core = null;

// === Going back ======================================================================================================
// The rules run in equal steps and all their dice come from seeds. So the state of a moment, together with what you pressed
// since, gives the same seconds again. The state is most of core.state, the animals, and the variables inside the rule
// modules, which dev.mjs opens up for this (openUp).
const ways = new Map(), LEFT_OUT = new Set(['figure', 'dressed', 'entry']); // of an animal: what it looks like is made again
const NOT_BACK = ['mode', 'settings', 'seed'], SHARED = { doing: 'things', taking: 'things', foe: 'animals', quest: 'quest', raised: 'quest', reads: 'quest', turning: 'player' };
const never = new WeakSet(); // what no rule ever changes: the data files, the island, the bodies of the animals
class Kept { constructor(of, how, data) { this.of = of; this.how = how; this.data = data; } }

const deep = (x) => { if (typeof x === 'object' && x && !never.has(x)) { never.add(x); for (const one of Object.values(x)) deep(one); } };
const flat = (x) => { if (typeof x === 'object' && x && !never.has(x)) { never.add(x); for (const one of Object.values(x)) if (typeof one === 'object' && one) never.add(one); } };

// Copies whatever it finds, once each, and remembers which object every copy is of.
const copier = () => {
  const known = new Map();
  const copy = (x) => {
    if (typeof x === 'function') return x.keep ? new Kept(x, 'dice', x.keep()) : x;
    if (typeof x !== 'object' || x === null || never.has(x)) return x;
    if (known.has(x)) return known.get(x);
    if (x.isObject3D || x.isMaterial || x.isTexture || x.dispose || x instanceof EventTarget || x instanceof WeakMap) return x;
    const kept = new Kept(x, 'object', null);
    known.set(x, kept);
    if (ArrayBuffer.isView(x)) { kept.how = 'numbers'; kept.data = /** @type {any} */ (x).slice(); }
    else if (Array.isArray(x)) { kept.how = 'list'; kept.data = x.map(copy); }
    else if (x instanceof Map) { kept.how = 'map'; kept.data = [...x].map(([k, v]) => [copy(k), copy(v)]); }
    else if (x instanceof Set) { kept.how = 'set'; kept.data = [...x].map(copy); }
    else { kept.data = {}; for (const key of Object.keys(x)) if (!LEFT_OUT.has(key)) kept.data[key] = copy(x[key]); }
    return kept;
  };
  return { copy, known };
};

// Pours copies back into their objects. After a module was replaced, its objects are new ones: then it fills those.
const pourer = () => {
  const done = new Map();
  const pour = (kept, now, swapped) => {
    if (!(kept instanceof Kept)) return (typeof kept === 'function' && typeof now === 'function') || (swapped && typeof kept === 'object' && kept && typeof now === 'object' && now) ? now : kept;
    if (done.has(kept)) return done.get(kept);
    const { of, how, data } = kept;
    if (how === 'dice') { const to = typeof now === 'function' && now.keep ? now : of; to.keep(data); return to; }
    const to = swapped && now && now.constructor?.name === of.constructor?.name ? now : of;
    done.set(kept, to);
    if (how === 'numbers') { if (to.length === data.length) to.set(data); }
    else if (how === 'list') { const old = [...to]; to.length = 0; data.forEach((one, i) => to.push(pour(one, old[i], swapped))); }
    else if (how === 'map') { const old = new Map(to); to.clear(); for (const [k, v] of data) to.set(pour(k, undefined, swapped), pour(v, old.get(k), swapped)); }
    else if (how === 'set') { to.clear(); for (const one of data) to.add(pour(one, undefined, swapped)); }
    else {
      const simple = Object.getPrototypeOf(to) === Object.prototype;
      for (const key of Object.keys(to)) if (!(key in data) && !LEFT_OUT.has(key)) { if (simple) delete to[key]; else if (!swapped) to[key] = undefined; }
      for (const key of Object.keys(data)) to[key] = pour(data[key], to[key], swapped || key === 'rig');
    }
    return to;
  };
  return { pour, done };
};

const herd = () => core.get('animals')?.list ?? [], kindOf = (me) => core.files[`data/animals/${me.state.kind}.json`];

// Everything the rules know at this moment.
const shoot = () => {
  const { state, shared } = core, { scene } = shared, { copy, known } = copier(), took = performance.now();
  for (const file of Object.values(core.files)) deep(file);
  for (const one of [core, shared, core.modules, ...[...core.modules.values()].map(({ live }) => live)]) never.add(one);
  flat(scene); for (const totem of scene.totems) flat(totem);
  for (const me of herd()) if (me.entry?.animal) flat(me.entry.animal);
  const shot = {
    ways: new Map(ways), known,
    state: Object.fromEntries(Object.keys(state).filter((key) => !NOT_BACK.includes(key)).map((key) => [key, copy(state[key])])),
    animals: herd().map((me) => ({ id: me.state.id, rig: Boolean(me.rig), kept: copy(me) })),
    shared: Object.fromEntries(Object.keys(SHARED).map((key) => [key, copy(shared[key])])),
    inside: Object.fromEntries([...ways].filter(([name]) => name !== 'input').map(([name, way]) => [name, Object.fromEntries(Object.entries(way.get()).map(([key, value]) => [key, copy(value)]))])),
    presses: (ways.get('input')?.get().presses?.list ?? []).map((press) => ({ ...press, time: press.time - core.lastDrawn })),
    lag: core.lag, frozen: core.frozen, pace: core.pace,
    past: { real: core.past.real.map((time) => time - core.lastDrawn), game: core.past.game.slice(), cost: core.past.cost.slice(), n: core.past.n }, took: 0,
  };
  shot.took = performance.now() - took;
  return shot;
};

const restore = (shot, base) => {
  const { state, shared } = core, swapped = (name) => ways.get(name) !== shot.ways.get(name), fightOf = () => ways.get('fight')?.get() ?? {};
  const seeds = new Map(herd().map((me) => [me, me.state.seed])), was = fightOf();
  const all = () => {
    const { pour, done } = pourer(), list = herd(), now = new Map(list.map((me) => [me.state.id, me]));
    for (const key of Object.keys(state)) if (!NOT_BACK.includes(key) && !(key in shot.state)) delete state[key];
    for (const [key, kept] of Object.entries(shot.state)) state[key] = pour(kept, state[key], false);
    const back = shot.animals.map(({ id, kept }) => pour(kept, now.get(id), swapped('animals')));
    for (const me of list) if (!back.includes(me)) me.undress();
    list.length = 0; list.push(...back);
    for (const [name, vars] of Object.entries(shot.inside)) {
      const way = ways.get(name), live = way.get();
      way.set(Object.fromEntries(Object.entries(live).map(([key, value]) => [key, key in vars ? pour(vars[key], value, swapped(name)) : value])));
    }
    for (const [key, name] of Object.entries(SHARED)) shared[key] = pour(shot.shared[key], shared[key], swapped(name));
    return done;
  };
  const done = all(), kept = shot.inside.fight?.fight, foe = kept instanceof Kept ? done.get(shot.inside.fight.foe) : null;
  // The rest of the game hears that a fight is over or has begun, and only then everything gets its old value.
  if (was.fight && was.fight !== fightOf().fight) core.emit('fight', { name: 'end', detail: 'gone', foe: was.foe });
  if (foe && swapped('fight')) { ways.get('fight').set({ ...fightOf(), fight: null, foe: null, fallen: null }); core.get('fight').begin(foe); all(); }
  else if (foe && was.fight !== fightOf().fight) { core.emit('fight', { name: 'begin', detail: fightOf().fight, foe }); all(); }
  // What was edited since counts from here on.
  const { fight } = fightOf();
  if (fight) { fight.tuning = core.tuning; fight.kind = kindOf(fightOf().foe) ?? fight.kind; }
  for (const me of herd()) {
    if (me.rig) { const { act } = me.rig, { moves } = me.rig.kind = kindOf(me); if (act) act.move = moves[act.name] ?? act.move; } // not the movement it is in the middle of now
    if (seeds.has(me) && seeds.get(me) !== me.state.seed) me.entry = null; // another animal had taken its place
    if (me.state.trail) me.state.trail = [...me.state.trail]; // so it is painted anew
  }
  const { presses } = ways.get('input')?.get() ?? {};
  if (presses) presses.list = shot.presses.map((press) => ({ ...press, time: press.time + base }));
  Object.assign(core, { lag: shot.lag, frozen: shot.frozen, pace: shot.pace, lastDrawn: base, lastTime: base });
  Object.assign(core.past, { real: shot.past.real.map((time) => time + base), game: shot.past.game.slice(), cost: shot.past.cost.slice(), n: shot.past.n });
  core.emit('pace');
  if (fight?.waiting) core.emit('fight', { name: 'wait', detail: fight.waiting, foe: fightOf().foe });
};

// --- The tape: what you did in each picture, and a copy of the state now and then ---
const empty = () => ({ t: 0, off: 0, frames: [], shots: [] });
let tape = empty(), older = null, events = [], held = new Set(), current = null, used = 0, feeding = false, playing = null, plain = null;

const wrap = (input) => {
  const animals = core.get('animals');
  if (animals) animals.wakes ??= (me) => { if (playing && current) return Boolean(current.woke?.includes(me.state.id)); current?.woke.push(me.state.id); return true; };
  if (!input || input.taped) return;
  input.taped = true;
  const { press, hold, holding, takeTurn, step } = input;
  Object.assign(input, {
    press(action, time = core.now(), more = null) {
      if (!feeding && core.state.mode === 'play') { takeOver(); const now = core.now(); events.push({ action, time: time <= now + 1 && time > now - 1000 ? time : now, more }); }
      press(action, time, more);
    },
    hold(action, yes) { if (yes) held.add(action); else held.delete(action); hold(action, yes); },
    holding: (action) => (playing && current ? current.down.includes(action) : holding(action)),
    takeTurn(out) {
      takeTurn(out);
      if (playing && current) [out.x, out.y] = current.turns[used++] ?? [0, 0]; else current?.turns.push([out.x, out.y]);
      return out;
    },
    step() { step(); if (playing && current) { input.x = current.x; input.z = current.z; } else if (current) { current.x = input.x; current.z = input.z; } },
  });
};

// One picture and its steps, with your hands on the controls or, given, with those of the tape.
const run = (now, given) => {
  wrap(core.get('input'));
  current = given ?? { d: core.lastDrawn ? Math.min(100, Math.max(0, now - core.lastDrawn)) : 1000 / 60, x: 0, z: 0, turns: [], woke: [], down: [...held], events: events.map((one) => (one.skip ? one : { ...one, time: one.time - now })) };
  used = 0;
  if (given) {
    const own = Object.getOwnPropertyDescriptor(core, 'now');
    feeding = true;
    for (const { skip, action, time, more } of given.events) if (skip) core.emit('skip'); else { core.now = () => now + time; core.get('input').press(action, now + time, more); }
    feeding = false;
    if (own) Object.defineProperty(core, 'now', own); else delete core.now;
    core.beat = core.rest - 1; // this one counts, whatever the picture rate is now
  } else events = [];
  const mine = current;
  plain.call(core, now);
  current = null;
  if (core.state.mode !== 'play') return;
  tape.frames.push(mine); tape.t += mine.d / 1000;
  const last = tape.shots.at(-1);
  if (events.length || (last && tape.t - last.t < EVERY)) return;
  tape.shots.push({ t: tape.t, n: tape.off + tape.frames.length, shot: shoot() });
  while (tape.shots.length > 1 && tape.t - tape.shots[1].t >= BACK) tape.shots.shift();
  const gone = tape.shots[0].n - tape.off;
  tape.frames.splice(0, gone); tape.off += gone;
};

const play = (now) => {
  const it = playing, { drawing } = core;
  if (it.at === null) { restore(it.shot, now); it.at = now; }
  for (let one; playing === it && (one = it.frames[it.i]) && it.at + one.d <= now + EARLY;) {
    const next = it.frames[it.i + 1];
    it.at += one.d; it.i++;
    core.drawing = drawing && !(next && it.at + next.d <= now + EARLY); // when it has to catch up, only the last one is drawn
    try { run(it.at, one); } finally { core.drawing = drawing; }
  }
  if (playing === it && it.i >= it.frames.length) { playing = null; say('Your turn.', 2); }
};
const takeOver = () => { if (playing) { playing = null; say('Your turn.', 2); } };

const goBack = async () => {
  if (!core?.ready) return;
  let from = playing;
  if (!from) {
    const source = tape.shots.length && (tape.t - tape.shots[0].t >= 2 || !older) ? tape : older, first = source?.shots[0];
    if (!first) { say('Nothing to go back to yet. Play for a few seconds first.', 4); return; }
    from = { shot: first.shot, frames: source.frames.slice(first.n - source.off) };
  }
  // A changed animal is built anew, which takes a moment.
  const built = () => from.shot.animals.every(({ id, rig }) => { const me = rig && herd().find((one) => one.state.id === id); return !me || (me.rig && me.entry?.kind === kindOf(me)); });
  if (!built()) { if (core.state.mode === 'play') core.setMode('prompt'); say('One moment…', 5); for (let n = 0; n < 80 && !built(); n++) await wait(50); }
  hide();
  core.setMode('play');
  /** @type {any} */ (document.activeElement)?.blur?.();
  older = tape.t >= 2 ? tape : older; tape = empty(); events = [];
  playing = { shot: from.shot, frames: from.frames, i: 0, at: null };
  say(`Playing the last ${Math.max(1, Math.round(from.frames.reduce((sum, one) => sum + one.d, 0) / 1000))} seconds again. Press anything to take over.`, 60);
};

// === The box =========================================================================================================
const place = document.createElement('div');
place.innerHTML = `<style>
  #dev .card { right: 18px; top: 18px; width: min(460px, calc(100% - 36px)); max-height: calc(100% - 36px); font-size: 16px; user-select: text; -webkit-user-select: text; }
  #dev h2 { border-color: var(--ink); }
  #dev p { margin: 12px 0; color: var(--soft); white-space: pre-wrap; overflow-wrap: anywhere; }
  #dev textarea { display: block; width: 100%; min-height: 84px; padding: 10px 12px; border: 2px solid var(--ink); border-radius: 0; background: var(--paper); color: var(--ink); font: inherit; resize: vertical; }
  #dev textarea:focus-visible { outline: 3px solid var(--ink); outline-offset: 2px; }
  #dev .log { max-height: 220px; overflow: auto; border-left: 2px solid var(--line); padding-left: 14px; margin: 14px 0; }
  #dev .log p { margin: 0 0 6px; color: var(--ink); } #dev .log .note { color: var(--soft); font-size: 14px; }
  #dev .end { color: var(--ink); font-weight: 600; }
  #dev pre { margin: 12px 0; padding: 10px 12px; max-height: 140px; overflow: auto; border: 2px solid var(--ink); font: 14px/1.45 ui-monospace, Menlo, Consolas, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }
  #dev .row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 14px; } #dev :is(.main, .wide) { grid-column: 1 / -1; }
  #dev button { padding: 0 12px; } #dev button:disabled { color: var(--soft); border-color: var(--line); cursor: default; }
  #dev-line { position: absolute; left: 50%; bottom: 22px; transform: translateX(-50%); max-width: min(720px, calc(100% - 36px)); padding: 10px 16px; background: #0a0a0a; color: #fff; font-size: 16px; pointer-events: none; }
  body:has(#dev:not([hidden])) :is(#oops, #dev-line, #debug) { display: none; }
</style>
<section id="dev" aria-label="Change the game" hidden><div class="card">
  <h2>Change the game</h2>
  <p class="at"></p>
  <textarea aria-label="What should change?" placeholder="What should change?" maxlength="8000"></textarea>
  <div class="log" role="log" hidden></div>
  <p class="end" role="status" hidden></p>
  <pre hidden></pre>
  <div class="row">
    <button class="main" data-do="send">Send</button>
    <button data-do="stop">Stop</button><button data-do="undo">Undo</button>
    <button data-do="back">Back 5 seconds</button><button data-do="new">New conversation</button>
    <button class="wide" data-do="close">Close</button>
  </div>
</div></section>
<div id="dev-line" role="status" hidden></div>`;
document.body.append(place);
const $ = (what) => /** @type {any} */ (place.querySelector(what)), box = $('#dev'), words = $('textarea'), line = $('#dev-line'), oops = /** @type {HTMLElement} */ (document.getElementById('oops'));
let from = 'play', at = null, picture = '', sure = '', answer = '', timer = 0, sending = false;

// One sentence at the bottom while the box is closed.
function say(text, seconds) {
  clearTimeout(timer); answer = box.hidden ? '' : text;
  line.textContent = text; line.hidden = !text;
  if (text) timer = window.setTimeout(() => { line.hidden = true; }, seconds * 1000);
  show();
}

const ask = async (what, body = {}) => {
  try {
    const res = await fetch(`/dev-prompt/${what}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Brushwild-Key': dev.key }, body: JSON.stringify(body) });
    return { ok: res.ok, ...await res.json() }; // what has changed comes through /dev-events, always in the right order
  } catch { return { ok: false, text: 'dev.mjs doesn’t answer. Is it still running?' }; }
};

function show() {
  const { status } = dev, { running = false, lines = [], end = null, back = null, talk = false, stale = false, tool = true } = status ?? {};
  $('.at').textContent = at ? `Pointing at: ${at.name}${at.files.length ? `\n${at.files.join(', ')}` : ''}` : '';
  $('.log').hidden = !lines.length && !running;
  $('.log').replaceChildren(...lines.map(({ who, text }) => Object.assign(document.createElement('p'), { className: who === 'note' ? 'note' : '', textContent: text })), ...(running ? [Object.assign(document.createElement('p'), { className: 'note', textContent: `At work for ${Math.round((Date.now() - status.since) / 1000)} s…` })] : []));
  $('.log').scrollTop = 1e6;
  const text = stale ? 'dev.mjs was started again. Reload the page.' : !tool ? 'dev.mjs was started without a tool.' : answer || (running ? '' : end?.text ?? '');
  $('.end').hidden = !text; $('.end').textContent = text;
  $('pre').hidden = oops.hidden || running; $('pre').textContent = oops.textContent;
  for (const [what, off] of Object.entries({ send: running || sending || stale || !tool, stop: !running, undo: running || !back, new: running || !talk })) $(`[data-do=${what}]`).disabled = off;
  $('[data-do=undo]').title = back ? `Takes back “${back}”` : '';
}

// What the tool says while the box is closed.
let before = false;
const news = () => {
  const { running, lines, end } = dev.status ?? {};
  if (running) { answer = ''; if (box.hidden) say(`At work: ${lines.at(-1)?.text.split('\n')[0].slice(0, 90) ?? 'reading'}`, 600); }
  else if (before) {
    if (end?.how !== 'done' && !words.value) words.value = dev.status.words; // so you can send it again
    if (box.hidden) say(`${end?.text.split('\n')[0].slice(0, 160) ?? ''} ${end?.changed ? 'B goes back 5 seconds, U undoes it, ' : ''}T opens the box.`, 10);
  }
  before = running;
  show();
};
document.addEventListener('brushwild-status', news);
new MutationObserver(() => { if (!oops.hidden && box.hidden && dev.status?.end?.changed) say('That broke something. U undoes it, T shows what.', 12); show(); }).observe(oops, { attributes: true, childList: true });
setInterval(() => { if (dev.status?.running && !box.hidden) show(); }, 1000);

function hide() { box.hidden = true; answer = ''; }
const open = () => {
  if (!box.hidden) return;
  at = null; picture = ''; from = core?.ready ? core.state.mode : 'title';
  if (core?.ready) try { at = pointed(); picture = photo(); } catch (error) { console.warn(error); }
  box.hidden = false; line.hidden = true; sure = answer = '';
  if (core?.ready) core.setMode('prompt');
  show(); words.focus();
};
const close = (to) => { hide(); words.blur(); if (core?.ready) core.setMode(from === 'title' ? 'title' : to); if (dev.status?.running) news(); };

const act = {
  async send() {
    const text = words.value.trim();
    if (!text || dev.status?.running || sending) { words.focus(); return; }
    sending = true; sure = ''; answer = ''; show();
    const got = await ask('send', { words: text, at, now: facts(), picture });
    sending = false;
    if (got.ok) words.value = ''; else answer = got.text;
    show();
  },
  async stop() { const got = await ask('stop'); answer = got.text; show(); },
  async undo() { const got = await ask('undo', { sure }); sure = got.sure ?? ''; say(got.text, 8); },
  back() { goBack(); },
  async new() { const got = await ask('new'); answer = got.text; show(); },
  close() { close('play'); },
};
box.addEventListener('click', (event) => { const what = event.target.closest?.('[data-do]')?.dataset.do; if (what) act[what](); });

// A change can break the game so much that it doesn't even start. The keys and the box still work then.
addEventListener('error', (event) => {
  if (core?.ready || !oops.hidden) return;
  oops.hidden = false; oops.textContent = `The game didn’t start. U undoes the last prompt.\n${event.message ?? `${/** @type {any} */ (event.target)?.src ?? 'A file'} could not be loaded.`}`;
}, true);

// Hears every key first. While the box is open, none of them reaches the game.
addEventListener('keydown', (event) => {
  const { code, repeat, target } = event, bare = !(event.ctrlKey || event.metaKey || event.altKey || event.shiftKey), typing = /** @type {any} */ (target)?.matches?.('textarea, select, input:not([type=range], [type=checkbox])');
  if (!box.hidden) {
    event.stopPropagation();
    if (code === 'Escape') { event.preventDefault(); close('pause'); return; }
    if (target === words && code === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); if (!repeat) act.send(); return; }
  } else if (playing && GAME.has(code) && !repeat) takeOver();
  if (typing || !bare || repeat || (core && !['play', 'pause', 'title', 'prompt'].includes(core.state.mode))) return;
  const what = { KeyT: () => (box.hidden ? open() : words.focus()), KeyU: act.undo, KeyB: goBack }[code];
  if (what) { event.preventDefault(); event.stopPropagation(); what(); }
}, true);
addEventListener('keyup', (event) => { if (!box.hidden) event.stopPropagation(); }, true);
for (const name of ['mousedown', 'touchstart']) addEventListener(name, (event) => { if (!box.contains(/** @type {Node} */ (event.target))) takeOver(); }, { capture: true, passive: true });

// --- What you point at, what is going on, and a picture of it ---
const ray = new THREE.Raycaster();
function pointed() {
  const { shared, state } = core, { scene, camera } = shared, { island } = scene, p = state.player;
  if (!p || !camera) return null;
  camera.updateMatrixWorld();
  ray.setFromCamera(new THREE.Vector2(0, 0), camera);
  const { origin: o, direction: d } = ray.ray, zoneAt = (x, z) => { const { list } = island.zones, id = list[island.zones.several ? island.zones.pick(x, z) : 0]?.id ?? list[0].id; return `data/zones/${id}.json`; };
  // What stands behind everything else: the temple, water, the ground or the sky. Nothing further away counts.
  const back = p.room ? { name: `${p.room}, inside the temple`, files: ['src/world/inside.js', 'src/world/chamber.js', 'data/quest.json'] } : { name: 'the sky', files: ['src/look/shaders/sky.glsl', 'tuning.json'] };
  let far = p.room ? 30 : 80;
  if (!p.room) for (let t = 0.5; t < far; t += 0.25) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t, floor = island.floor(x, z), water = island.waterAt(x, z);
    if (island.temple.top(x, z) > y) Object.assign(back, { name: 'the temple', files: ['src/world/temple.js', 'data/quest.json'] });
    else if (water > y && water > floor) Object.assign(back, { name: island.inland(x, z) > 0 ? 'the pond' : 'the sea', files: [zoneAt(x, z), 'src/world/island.js'] });
    else if (floor > y) Object.assign(back, { name: 'the ground', files: [zoneAt(x, z), 'src/world/land.js'] });
    else continue;
    far = t + 1; break;
  }
  // Something about as large as a ball of this size. You mostly look through grass and flowers (low), so they come last.
  const best = { high: null, low: null }, reach = { high: far, low: far };
  const offer = (x, y, z, r, name, files, rank = 'high') => {
    const along = (x - o.x) * d.x + (y - o.y) * d.y + (z - o.z) * d.z, off = Math.hypot(o.x + d.x * along - x, o.y + d.y * along - y, o.z + d.z * along - z);
    if (along > 0.2 && off < r + along * 0.01 && along + off < reach[rank]) { reach[rank] = along + off; best[rank] = { name, files }; }
  };
  for (const me of herd()) offer(me.at.x, (me.rig?.y ?? island.floor(me.at.x, me.at.z)) + 0.5 * me.size, me.at.z, 0.65 * me.size, `${me.state.kind} (${me.state.id})`, [`data/animals/${me.state.kind}.json`, `src/animals/behave/${kindOf(me)?.behaves}.js`, `src/animals/plans/${kindOf(me)?.plan}.js`]);
  for (const one of state.things.lying ?? []) offer(one.x, one.y + 0.1, one.z, 0.25, `${one.of ? `${one.of} ` : ''}${one.kind} on the ground`, ['data/things.json', 'data/foods.json']);
  const { knife } = state.things;
  if (knife && !knife.taken && knife.x !== undefined) offer(knife.x, (knife.y ?? island.floor(knife.x, knife.z)) + 0.1, knife.z, 0.35, 'the knife', ['src/survive/things.js']);
  if (!p.room) {
    for (const plant of core.get('things')?.plants ?? []) for (const fruit of plant.fruits) offer(fruit.x, fruit.y, fruit.z, 0.2, plant.of, ['data/foods.json']);
    scene.near(p.x, p.z, 45, ({ kind, size: k, x, y, z, rule }) => {
      const files = [zoneAt(x, z), kind.includes('palm') ? 'src/world/palm.js' : 'src/world/plants.js'];
      if (rule.tall) for (let up = 0.5; up < 6; up += 0.8) offer(x, y + up * k, z, up > 4 ? 1.5 * k : 0.4 * k, kind, files);
      else offer(x, y + 0.35 * k, z, 0.45 * k, kind, files, rule.solid ? 'high' : 'low');
    });
    for (const totem of scene.totems) for (let up = 0.5; up < 5; up += 0.9) offer(totem.x, totem.y + up, totem.z, 0.8, 'totem', ['data/quest.json', 'src/world/totem.js']);
  }
  return best.high ?? (back.name === 'the ground' ? best.low : null) ?? back;
}

const answers = [];
function facts() {
  if (!core?.ready) return `- the game didn’t start: ${oops.textContent}`;
  const { state, shared } = core, p = state.player, n = (x) => Math.round(x * 100) / 100, fight = core.get('fight')?.now;
  if (!p) return '';
  return [
    `- ${from === 'play' ? 'playing' : `in the ${from} menu`}, ${n(state.clock)} s of game time, island ${state.seed}, controls: ${shared.using}`,
    `- at x ${n(p.x)}, z ${n(p.z)}, looking ${n(p.yaw)}, ${n(p.pitch)}${p.room ? `, in the temple: ${p.room}` : ''}, speed ${n(Math.hypot(p.vx ?? 0, p.vz ?? 0))} m/s`,
    `- health ${n(p.health)}, water ${n(p.water ?? 0)}, right hand: ${state.hands.right ?? 'empty'}, left hand: ${state.hands.left?.kind ?? 'empty'}`,
    ...(fight ? [`- in a fight with a ${shared.foe?.state.kind} (size ${n(shared.foe?.size ?? 1)}): ${fight.phase}, health ${n(fight.health)} of ${n(fight.full)}`] : []),
    ...(answers.length ? [`- last answers in fights: ${answers.map(({ did, ask, how, ms }) => `${did ?? ask} ${how}${ms === null || ms === undefined ? '' : ` (${ms} ms from the strike)`}`).join(', ')}`] : []),
    `- animals near: ${herd().filter((me) => me.far < 60).map((me) => `${me.state.kind} ${Math.round(me.far)} m, ${me.state.lies !== undefined ? 'beaten' : me.state.doing}`).join('; ') || 'none'}`,
    ...(oops.hidden ? [] : [`- the game reports: ${oops.textContent?.slice(0, 600)}`]),
  ].join('\n');
}

// The picture as it is now, without the menus. A canvas can only be read right after it was drawn.
function photo() {
  const canvas = /** @type {HTMLCanvasElement} */ (document.querySelector('canvas')), { rest, beat } = core, k = Math.min(1, 1280 / canvas.width), small = document.createElement('canvas');
  if (!core.drawing) return '';
  core.rest = 1; plain.call(core, core.lastDrawn); Object.assign(core, { rest, beat });
  small.width = Math.round(canvas.width * k); small.height = Math.round(canvas.height * k);
  small.getContext('2d').drawImage(canvas, 0, 0, small.width, small.height);
  return small.toDataURL('image/jpeg', 0.8);
}

// === Plugging in =====================================================================================================
// Rule modules call this as they start, before the first picture.
w.brushwildInside = (name, way) => {
  ways.set(name, way);
  if (core) return;
  core = w.brushwild; plain = core.frame;
  // Times are rounded to 1/1024 ms, so that differences between them are exact and come out the same later on.
  core.frame = (now) => {
    now = Math.round(now * 1024) / 1024;
    if (playing) play(now); else if (core.state.mode === 'play' && (core.beat + 1) % core.rest === 0) run(now, null); else plain.call(core, now);
  };
  core.onError = (error, where) => { console.warn(where, error); oops.hidden = false; oops.textContent = `Something broke in ${where}. The last working version keeps running.\n${error?.message ?? error}`; };
  core.on('mode', (mode) => {
    held.clear(); events = []; playing = null;
    if (mode === 'play') { if (tape.t >= 2) older = tape; tape = empty(); }
  });
  core.on('skip', () => { if (!feeding && core.state.mode === 'play') events.push({ skip: true }); });
  core.on('fight', ({ name, detail }) => { if (name === 'judged' && !answers.includes(detail)) { answers.push(detail); if (answers.length > 5) answers.shift(); } });
};
// For the checks.
Object.defineProperties(dev, { goBack: { value: goBack }, pointed: { value: pointed }, playing: { get: () => Boolean(playing) }, tape: { get: () => tape } });
