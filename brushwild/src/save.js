// Keeps your game in this browser: the seed of the island plus what has changed on it. Every 10 seconds, whenever
// something important happened (core.emit('changed')), and when the game pauses or the page goes out of sight.
// pack() and unpack() know no browser, so the tests can try broken and old saves. Nothing in a save is trusted: each value
// is checked by itself, so one bad value costs only itself, and what is missing gets what a new game would have.
//   To save something new: add it to pack() and to unpack(). Old saves then simply don't have it. Raise VERSION only if
//   the meaning of something changes, or the shape of the island, and turn older saves into the new form at the top of unpack().
//   state.from is then the version it was, and world/rescue.js moves whatever no longer stands at a sensible place.
import { clamp } from './lib/math.js';
import { newQuest, questBook, settle } from './quest/rules.js';
import { effectOf } from './survive/rules.js';

export const VERSION = 3, EVERY = 10, KEPT = 3; // islands to remember

const round = (x, n = 100) => Math.round(x * n) / n;
const isNumber = (x) => typeof x === 'number' && Number.isFinite(x), isObject = (x) => typeof x === 'object' && x !== null && !Array.isArray(x);
const number = (x, low, high, otherwise) => (isNumber(x) ? clamp(x, low, high) : otherwise);
const FAR = 2000, place = (one) => isObject(one) && isNumber(one.x) && isNumber(one.z) && Math.abs(one.x) < FAR && Math.abs(one.z) < FAR;

const ANIMAL = ['id', 'kind', 'seed', 'x', 'z', 'yaw', 'home', 'born', 'roam', 'health', 'balance', 'temper', 'spared', 'lies', 'gave', 'fled', 'flee', 'trail', 'age', 'baited', 'snubs'];
const LYING = ['id', 'kind', 'of', 'yaw', 'x', 'z', 'room', 'mine', 'left', 'out'];
// Numbers to the centimetre, and the many of a trail to 10 cm, so a save stays small.
const short = (x) => (isNumber(x) ? round(x) : place(x) ? { ...x, x: round(x.x), z: round(x.z) } : Array.isArray(x) ? x.map((n) => (isNumber(n) ? round(n, 10) : n)) : x);
const some = (one, names) => Object.fromEntries(names.filter((name) => one[name] !== undefined).map((name) => [name, short(one[name])]));

const text = (x) => typeof x === 'string' && x.length < 40, roomOf = (one) => (text(one.room) ? { room: one.room } : {}); // the temple says whether there is such a room
const seedOf = (data) => (typeof data.seed === 'string' || typeof data.seed === 'number' ? String(data.seed) : null);

export function pack(state) {
  const { player: p, things, hands, tally, known, animals } = state;
  return {
    v: VERSION, seed: state.seed, clock: round(state.clock),
    player: { x: round(p.x), z: round(p.z), ...(p.room ? { room: p.room } : {}), yaw: round(p.yaw), pitch: round(p.pitch), health: round(p.health), water: round(p.water), ...(p.effect ? { effect: { of: p.effect.of, left: round(p.effect.left) } } : {}) },
    hands: { right: hands.right, left: hands.left && { kind: hands.left.kind, of: hands.left.of } },
    things: { knife: Boolean(things.knife?.taken), lying: (things.lying ?? []).map((one) => some(one, LYING)), picked: { ...things.picked } },
    animals: Object.fromEntries(Object.entries(animals ?? {}).map(([id, me]) => [id, some(me, ANIMAL)])),
    won: { ...state.won }, tally: { ...tally }, known: { ...known }, quest: structuredClone(state.quest),
  };
}

// The quest from a save. Saves from before there was one start it anew. What doesn't fit the data files goes in settle().
function questOf(was) {
  const quest = newQuest(), wants = isObject(was) ? was : {}, list = (name, good) => (Array.isArray(wants[name]) ? [...new Set(wants[name].filter(good))].slice(0, 20) : []);
  const whole = (x) => Number.isInteger(x) && x > 0 && x < 20;
  for (const name of /** @type {const} */ (['letters', 'word', 'seen', 'read'])) quest[name] = list(name, whole);
  for (const name of /** @type {const} */ (['left', 'niche', 'sockets'])) quest[name] = list(name, text);
  for (const name of /** @type {const} */ (['misses', 'wrong'])) for (const [key, n] of Object.entries(isObject(wants[name]) ? wants[name] : {}).slice(0, 20)) if (text(key) && Number.isInteger(n) && n > 0) quest[name][key] = Math.min(n, 1000);
  if (Array.isArray(wants.given)) quest.given = wants.given.slice(0, 20).map((n) => (Number.isInteger(n) ? clamp(n, 0, 1000) : 0));
  for (const name of /** @type {const} */ (['looked', 'open', 'laid', 'ended'])) quest[name] = wants[name] === true;
  return quest;
}

// Fills a new state with what was saved. files are the game's data files. False if this is no save for this island: then
// the state is as new as it was.
export function unpack(data, state, files) {
  if (!isObject(data) || !isNumber(data.v) || data.v > VERSION || data.v < 1 || seedOf(data) !== String(state.seed)) return false;
  const foods = files['data/foods.json'], things = files['data/things.json'], { hands = {}, things: was = {}, tally, known } = data, p = isObject(data.player) ? data.player : {};
  // Food and bait must be of a food that still exists. Other things only of a kind that does.
  const thing = (one) => (isObject(one) && typeof one.of === 'string' && (one.kind === 'food' || one.kind === 'bait' ? Object.hasOwn(foods, one.of) : typeof one.kind === 'string' && Object.hasOwn(things, one.kind)) ? { kind: one.kind, of: one.of } : null);

  if (data.v < VERSION) state.from = data.v;
  state.clock = number(data.clock, 0, 1e8, 0);
  state.awake = true;
  const { wake } = files['tuning.json'].survive, health = number(p.health, 0, 100, 100), water = number(p.water, 0, 100, 100);
  // Saved in the moment you fell: you wake on the beach, as you would have. The player module knows where that is.
  // Without a good place you start on the beach too, but as well as you were.
  state.player = health > 0 ? { ...(place(p) ? { x: p.x, z: p.z, ...roomOf(p), yaw: number(p.yaw, -1e4, 1e4, 0), pitch: number(p.pitch, -1.35, 1.35, 0) } : {}), health, water } : { health: wake.health, water: Math.max(water, wake.water) };
  if (health > 0 && isObject(p.effect) && text(p.effect.of) && Object.hasOwn(foods, p.effect.of) && isNumber(p.effect.left)) { const effect = effectOf(p.effect.of, foods, files['tuning.json'].survive.effect); if (effect) state.player.effect = { ...effect, left: clamp(p.effect.left, 1, effect.lasts) }; }
  const armed = isObject(was) && (was.knife === true || (isObject(hands) && hands.right === 'knife'));
  if (armed) state.hands.right = 'knife';
  state.hands.left = isObject(hands) ? thing(hands.left) : null;

  const lying = [], ids = new Set();
  for (const one of isObject(was) && Array.isArray(was.lying) ? was.lying : []) {
    const what = thing(one);
    if (!what || !place(one) || !isNumber(one.id) || ids.has(one.id)) continue;
    ids.add(one.id);
    lying.push({ id: one.id, ...what, x: one.x, z: one.z, ...roomOf(one), yaw: number(one.yaw, -1e4, 1e4, 0), ...(one.mine === true ? { mine: true } : {}), ...(one.out === true ? { out: true } : {}), ...(isNumber(one.left) ? { left: clamp(one.left, 0.05, 1) } : {}) });
  }
  const picked = Object.fromEntries(Object.entries(isObject(was) && isObject(was.picked) ? was.picked : {}).filter(([, when]) => isNumber(when) && when <= state.clock));
  state.things = { lying, picked, next: Math.max(0, ...ids) + 1 };

  if (isObject(data.animals)) {
    state.animals = {};
    for (const [id, me] of Object.entries(data.animals)) {
      if (!place(me) || !place(me.home) || !isNumber(me.seed) || !files[`data/animals/${me.kind}.json`]) continue;
      const at = ({ x, z }) => ({ x, z }), one = state.animals[id] = /** @type {Record<string, any>} */ ({ id, kind: me.kind, seed: me.seed >>> 0, x: me.x, z: me.z, yaw: number(me.yaw, -1e4, 1e4, 0), home: at(me.home), born: at(place(me.born) ? me.born : me.home), roam: number(me.roam, 1, 200, 9), doing: 'stand', left: 2, bored: 8 });
      for (const [name, high] of /** @type {[string, number][]} */ ([['health', 1e4], ['balance', 100], ['temper', 100], ['lies', 1e6], ['baited', 1e9], ['snubs', 1e9]])) if (isNumber(me[name])) one[name] = clamp(me[name], 0, high);
      for (const name of ['spared', 'gave', 'fled']) if (me[name] === true) one[name] = true;
      const trail = Array.isArray(me.trail) && me.trail.length % 3 === 0 && me.trail.length < 900 && me.trail.every((x) => isNumber(x) && Math.abs(x) < FAR) ? [...me.trail] : null;
      if (isObject(me.flee) && trail && place(me.flee.from ?? me.home)) {
        one.trail = trail;
        one.flee = me.flee.stage === 'spent' && trail.length ? { stage: 'spent', t: 0, yaw: number(me.flee.yaw, -1e4, 1e4, 0) } : { stage: 'run', t: number(me.flee.t, 0, 40, 0), from: at(me.flee.from ?? me.home) };
      } else if (trail && files[`data/animals/${me.kind}.json`].fight?.shy) { one.trail = trail; one.age = number(me.age, 0, 1e4, 0); } // where a shy one has settled
    }
  }
  if (isObject(tally)) for (const name in state.tally) state.tally[name] = number(tally[name], 0, 1e6, 0);
  // Before fights were counted for each kind, there was only one.
  const { won } = data; for (const name of Object.keys(isObject(won) ? won : {})) if (Object.hasOwn(files, `data/animals/${name}.json`)) state.won[name] = number(won[name], 0, 1e6, 0);
  if (won === undefined) state.won.boar = state.tally.beaten + state.tally.spared;
  if (health <= 0) state.tally.woken++;
  state.quest = questOf(data.quest);
  settle(state, questBook(files));
  state.known = Object.fromEntries([...Object.keys(foods), 'shell'].filter((name) => isObject(known) && known[name] === true).map((name) => [name, true]));
  return true;
}

// The saves of the last few islands, newest first. store has get(name) and set(name, value) and never throws.
export function makeSaves(store) {
  const read = () => { const all = store.get('saves'); return Array.isArray(all) ? all.filter(isObject) : []; };
  return {
    // The island you played last.
    get seed() { const [last] = read(); return last ? seedOf(last) : null; },
    // Puts the save of this island into a new state. True if there was a good one. A bad one is set aside, never in the way.
    restore(state, files) {
      const all = read(), data = all.find((one) => seedOf(one) === String(state.seed));
      if (!data) return false;
      const fresh = structuredClone(state);
      try { if (unpack(data, state, files)) return true; } catch (error) { console.warn('This save could not be read.', error); }
      for (const name in state) delete state[name];
      Object.assign(state, fresh);
      store.set('oldsave', data); store.set('saves', all.filter((one) => one !== data));
      return false;
    },
    write(state) { const data = pack(state); store.set('saves', [data, ...read().filter((one) => seedOf(one) !== String(state.seed))].slice(0, KEPT)); },
  };
}

export default {
  name: 'save',
  order: 98,
  after: ['things', 'animals'],
  start(core) {
    const { state, shared } = core;
    let wait = EVERY, soon = false;
    const save = () => { soon = false; wait = EVERY; if (shared.saves && state.awake && !shared.test && state.player) shared.saves.write(state); };
    const undo = [core.on('changed', () => { soon = true; }), core.on('mode', (mode) => { if (mode !== 'play') save(); })];
    return {
      save,
      frame(dt) { if (state.mode !== 'play') return; wait -= dt; if (soon || wait <= 0) save(); },
      stop() { for (const run of undo) run(); },
    };
  },
};
