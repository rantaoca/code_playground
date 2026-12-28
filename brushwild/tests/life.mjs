// You on a real island with a knife, without a screen, for the tests. With { herd: true } its animals live there too, and
// they fight. { herd: 'deer panther' } leaves the other kinds asleep, as the game does with those far away: a test about some
// kinds takes half the time without the rest. With { story: true } the quest runs as well.
import { readdirSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import animals from '../src/animals/animals.js';
import { buildAnimal } from '../src/animals/build.js';
import { Core, newState, STEP } from '../src/core.js';
import fight from '../src/fight/fights.js';
import { hashText } from '../src/lib/random.js';
import player from '../src/player/player.js';
import quest from '../src/quest/quest.js';
import things from '../src/survive/things.js';
import { rescue } from '../src/world/rescue.js';
import { makeScene } from '../src/world/scene.js';
import { loadCode } from '../src/world/zones.js';

export const text = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'), read = (path) => JSON.parse(text(path));
const ZONES = read('data/zones.json').map((id) => `data/zones/${id}.json`);
export const zonesNow = read('data/zones.json').map((id) => ({ id, ...read(`data/zones/${id}.json`) })); await loadCode(zonesNow);
const JSONS = ['tuning.json', 'data/zones.json', ...ZONES, 'data/foods.json', 'data/things.json', 'data/quest.json', ...readdirSync(new URL('../data/animals/', import.meta.url)).map((name) => `data/animals/${name}`)], SKIN = ['src/look/shaders/skin.vert.glsl', 'src/look/shaders/skin.frag.glsl'];
export const files = { ...Object.fromEntries(JSONS.map((path) => [path, read(path)])), ...Object.fromEntries(SKIN.map((path) => [path, text(path)])) };
export const scenes = new Map();
const made = new Map();
export const island = (seed) => { if (!scenes.has(seed)) scenes.set(seed, makeScene(hashText(String(seed)), files['tuning.json'].island, zonesNow, files['data/quest.json'])); return scenes.get(seed); };

export function life(seed = 'life', state = newState(seed), more = {}, { herd = false, start = true, story = false } = {}) {
  const core = new Core({ files: { ...files, ...more }, state, onError: (e) => { throw e; } }), { shared } = core, said = [], did = [], told = [], down = new Set(), input = { x: 0, z: 0, take: () => null, hold(action, yes) { if (yes) down.add(action); else down.delete(action); }, holding: (action) => down.has(action) };
  Object.assign(shared, { scene: island(seed), using: 'keys', stillness: false }); rescue(state, shared.scene);
  if (herd) Object.assign(shared, { painter: { uniforms: { lane: { value: {} }, shadeCount: { value: 0 } } }, figures: new THREE.Scene(), prepare: async () => {} });
  core.use({ name: 'world', order: 1, start: () => ({
    ask({ kind, seed: one }, done) { const key = `${kind.name}/${one}`; if (!made.has(key)) made.set(key, buildAnimal(kind, one, { drawn: false })); done(made.get(key)); return true; },
  }) });
  core.use({ name: 'input', order: 10, start: () => input }); core.use(player); core.use(things); if (story) core.use(quest);
  if (story && !herd) { shared.painter = { uniforms: { lane: { value: {} } } }; core.use({ name: 'animals', order: 35, start: () => ({ list: [], mover: null }) }); core.use(fight); } // falling and waking
  if (herd) { core.use(animals); core.use(fight); state.settings.practised = true; }
  if (start) { state.things.knife.taken = true; state.hands.right = 'knife'; }
  state.mode = 'play'; state.awake = true;
  core.on('say', (line) => said.push(line)); core.on('did', (one) => did.push(one)); core.on('fight', (one) => told.push(one));
  const p = state.player, live = core.get('things'), list = core.get('animals')?.list ?? [];
  const wake = () => { for (const me of list) { me.far = Math.hypot(me.at.x - p.x, me.at.z - p.z); if (!me.rig && (herd === true || herd.includes(me.state.kind))) me.wake(); } };
  let n = 0;
  const run = (seconds, each) => { for (let t = 0; t < seconds; t += STEP) { if (n++ % 12 === 0) wake(); state.clock += STEP; core.each('step', STEP); if (each?.() === true) return true; } return false; };
  const press = (action, seconds = 4) => { core.emit('press', action); run(seconds); };
  const go = (x, z, yaw = p.yaw) => { Object.assign(p, { x, z, yaw, y: shared.scene.island.floor(x, z), vx: 0, vz: 0 }); run(0.1); };
  // Stands in front of the nearest ripe fruit of a low palm, or of whatever hangs on the palms in this test, or of another food.
  const toFood = (n = 0, of = '') => { const palm = live.plants.some((one) => one.of === 'coconut') ? 'coconut' : live.plants[0].of; const plant = live.plants.filter((one) => !one.high && one.of === (of || palm) && one.fruits.some((_, i) => live.grown(`${one.id}/${i}`) >= 1)).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[n]; const [f] = plant.fruits; if (of) go(f.x + (f.x - plant.x) * 1.2, f.z + (f.z - plant.z) * 1.2, Math.atan2(f.x - plant.x, f.z - plant.z)); else go(plant.x + 1.2, plant.z, Math.PI / 2); return plant; };
  return { core, state, p, live, said, did, told, run, press, go, toFood, input, list, scene: shared.scene };
}
