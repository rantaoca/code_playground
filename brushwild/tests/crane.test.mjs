// The crane in its marsh: it flies without sliding or floating, keeps out of trunks and deep water, warns before it fights, and is
// quicker than a toad's tongue.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hashText } from '../src/lib/random.js';
import { buildAnimal } from '../src/animals/build.js';
import { rigFor } from '../src/animals/kinds.js';
import { fly, takeOff } from '../src/animals/flight.js';
import { makeScene } from '../src/world/scene.js';
import { loadCode } from '../src/world/zones.js';
import { files, life, read, scenes } from './life.mjs';

const ZONES = ['shore', 'meadow', 'jungle', 'marsh'].map((id) => ({ id, ...read(`data/zones/${id}.json`) }));
await loadCode(ZONES);
const SEEDS = ['1', '2', '3', 'bot', 'live'], span = Math.hypot, kind = read('data/animals/crane.json'), crane = buildAnimal(kind, 7), STEP = 1 / 120, flat = () => 0;
for (const seed of SEEDS) scenes.set(`crane ${seed}`, makeScene(hashText(seed), files['tuning.json'].island, ZONES, files['data/quest.json']));
const start = (seed) => { const g = life(`crane ${seed}`, undefined, {}, { herd: 'crane toad' }), animals = g.core.get('animals'), { island } = g.scene; return { ...g, animals, island, cranes: animals.list.filter((me) => me.state.kind === 'crane'), toads: animals.list.filter((me) => me.state.kind === 'toad'), depth: (x, z) => island.waterAt(x, z) - island.floor(x, z) }; };
const beside = (g, me, far, from = 0) => { for (let i = 0; i < 400; i++) { const w = from + i * 2.4, r = far + i * 0.02, x = me.at.x + Math.cos(w) * r, z = me.at.z + Math.sin(w) * r; if (me.mover.free(x, z, 0.5) && g.depth(x, z) < 0.15) return { x, z }; } throw new Error('nowhere to stand'); };
// Turns you to a place and walks there, around what is in the way.
const walker = ({ p, input }) => { let left = 0, side = 1, tries = 0, last = { x: p.x, z: p.z }, n = 0; return (x, z, pace = 1) => {
  const dx = p.x - x, dz = p.z - z, far = span(dx, dz);
  if (++n % 40 === 0) { const moved = span(p.x - last.x, p.z - last.z); last = { x: p.x, z: p.z }; if (moved < 0.12 && pace && left <= 0) { side = -side; left = 90 + 60 * tries++; } }
  p.yaw = Math.atan2(dx, dz) + (left-- > 0 ? side * 1.45 : 0); input.z = far > 0.3 ? pace : 0; return far;
}; };
const all = (rig) => { const out = new Float32Array(rig.bones.length * 12); rig.write(out); return out; };

test('its wings fold along its body, and open wide', () => {
  const rig = rigFor(crane, kind, 1), at = { x: 0, z: 0, yaw: 0, speed: 0, turn: 0, up: 0 }; rig.place(0, 0, 0, flat); for (let i = 0; i < 60; i++) rig.update(1 / 60, at, flat);
  // How wide all of it is, from the middle of each disc.
  const wide = () => { const out = all(rig), [d] = crane.discs, xs = []; for (let i = 0; i < d.length; i += 24) { const w = (d[i + 14] % 64) * 12; xs.push(out[w] * d[i] + out[w + 1] * d[i + 1] + out[w + 2] * d[i + 2] + out[w + 3]); } return Math.max(...xs) - Math.min(...xs); };
  const folded = wide(); assert.ok(folded < 0.95, `folded ${folded.toFixed(2)} m wide`);
  rig.play('glide'); for (let i = 0; i < 90; i++) { rig.step(1 / 60); rig.update(1 / 60, { ...at, up: 3, speed: 8 }, flat); } const open = wide(); assert.ok(open > 2, `open ${open.toFixed(2)} m wide`);
});

test('a flight ends exactly where it should, with its feet on the ground in the very step it stops, whatever its size', () => {
  for (const size of [0.72, 1, 1.45]) for (const far of [5, 14, 45]) {
    const ground = (x, z) => 0.4 * Math.sin(x * 0.3) + 0.2 * Math.cos(z * 0.2), rig = rigFor(crane, kind, size), at = { x: 0, z: 0, yaw: 0.8, speed: 0, turn: 0, up: 0, over: 'land' }, said = [];
    const me = { at, size, rig, entry: { kind }, ground, flight: null, stop() {}, play: (name, how) => rig.play(name, how) }, to = { x: far * 0.8, z: -far * 0.6 }; rig.place(0, 0, 0.8, ground);
    takeOff(me, to, { high: Math.min(9, 2.4 + far * 0.2), speed: 8.5, bow: 0.5 }); let top = 0, seconds = 0, fast = 0, last = { ...at }, low = null; const name = `size ${size}, ${far} m`;
    while (me.flight && seconds < 60) {
      last = { x: at.x, z: at.z, up: at.up, yaw: at.yaw }; fly(me, STEP, (what) => said.push(what)); rig.step(STEP); rig.update(STEP, { ...at }, ground); seconds += STEP; top = Math.max(top, at.up); fast = Math.max(fast, span(at.x - last.x, at.z - last.z) / STEP);
      assert.ok(at.up >= -1e-9 && Math.abs(at.up - last.up) / STEP < 9 && Math.abs(at.yaw - last.yaw) / STEP < 6.5, `${name}: ${at.up} m up, from ${last.up}, turns ${(Math.abs(at.yaw - last.yaw) / STEP).toFixed(1)}`); assert.ok(all(rig).every(Number.isFinite), name);
      // It never touches the ground while it moves: whoever is lower than a hand's breadth hardly moves any more.
      if (at.up > 0 && at.up < 0.08 && seconds > 1.5) { low ??= seconds; assert.ok(at.speed < 1.6 * Math.sqrt(size), `${name}: slides at ${at.speed.toFixed(2)} m/s, ${at.up.toFixed(2)} m up`); }
    }
    assert.ok(!me.flight && at.x === to.x && at.z === to.z && at.up === 0 && at.over === 'land', name); assert.ok(top > 1.4 && fast < 12, `${name}: ${top.toFixed(1)} m high, ${fast.toFixed(1)} m/s`); assert.equal(said.at(-1), 'lands'); assert.ok(said.filter((what) => what === 'flap').length >= 1, name);
    assert.ok(seconds - (low ?? seconds) < 0.8, `${name}: floats for ${(seconds - low).toFixed(2)} s`);
    for (let i = 0; i < 90; i++) { rig.step(STEP); rig.update(STEP, { ...at }, ground); } for (const leg of rig.legs) assert.ok(Math.abs(leg.y - ground(leg.x, leg.z)) < 0.02, `${name}: its feet stand on the ground`);
  }
});

test('all day it wades, fishes and flies, and it is never inside a trunk or in deep water', (t) => {
  const moves = new Map(), flights = [];
  for (const seed of SEEDS.slice(0, 3)) {
    const g = start(seed), { cranes, p, run, go, depth, island } = g; assert.equal(cranes.length, 3); const at = beside(g, cranes[0], 26); go(at.x, at.z); let flying = new Map();
    run(150, () => {
      p.health = p.water = 100;
      for (const me of cranes) {
        const name = me.rig?.act?.name; if (name && me.was !== name) moves.set(name, (moves.get(name) ?? 0) + 1); me.was = name;
        if (me.flight) flying.set(me, Math.max(flying.get(me) ?? 0, me.at.up)); else { if (flying.has(me)) { flights.push(flying.get(me)); flying.delete(me); } assert.ok(depth(me.at.x, me.at.z) < 0.75, `${seed}: ${depth(me.at.x, me.at.z).toFixed(2)} m of water, ${me.state.doing}`); }
        assert.ok(!me.fighting && me.state.health === undefined, `${seed}: nobody touches it from 26 m`);
      }
    });
    for (const me of cranes) if (!me.flight) assert.ok(me.mover.free(me.at.x, me.at.z, 0.2) && island.inland(me.at.x, me.at.z) > 0, `${seed}: ${me.state.doing}`);
  }
  assert.ok(flights.length >= 8 && Math.max(...flights) > 5, `${flights.length} flights, up to ${Math.max(0, ...flights).toFixed(1)} m`); for (const name of ['still', 'spear', 'gulpdown', 'preen', 'takeoff', 'land']) assert.ok(moves.get(name) > 0, `never does ${name}: ${JSON.stringify([...moves])}`);
  t.diagnostic(`${flights.length} flights in 22 minutes, up to ${Math.max(...flights).toFixed(0)} m high. ${[...moves].map(([name, n]) => `${name} ${n}`).join(', ')}`);
});

test('it warns you first: step back and it goes on fishing, stay and it fights, and it only fights when you are ready', () => {
  for (const seed of SEEDS) for (const [stays, calms] of [[false, 30], [true, 30], [true, -20]]) {
    const g = start(seed), { cranes: [me], p, run, go, core, told } = g; run(1); if (calms > 0) { const off = beside(g, me, 40); go(off.x, off.z); me.state.stays = 99; run(files['tuning.json'].stalk.wakes + 4); } const at = beside(g, me, 9.5, stays ? 1 : 0); go(at.x, at.z); me.state.stays = 60; const to = walker(g); let warned = null, fought = null, flew = null, time = 0;
    const name = `${seed}, ${stays ? 'stays' : 'steps back'}${calms < 0 ? ', but busy' : ''}`;
    run(30, () => {
      time += STEP; p.health = p.water = 100; if (calms < 0 && !me.fighting) core.emit('hunt', { what: 'hunted', me }); if (me.state.doing === 'warn') warned ??= time; if (me.fighting) fought ??= time; if (me.flight) flew ??= time;
      p.yaw = Math.atan2(p.x - me.at.x, p.z - me.at.z); const far = span(p.x - me.at.x, p.z - me.at.z); if (warned === null && far > 5.9) to(me.at.x, me.at.z, 0.5); else g.input.z = warned === null ? 0 : stays ? (far > 3.6 ? 0.4 : 0) : -0.8; return fought !== null || flew !== null || (!stays && warned !== null && time > warned + 9);
    });
    g.input.z = 0;
    if (calms < 0) { assert.ok(flew !== null && fought === null, `${name}: it flies off ${JSON.stringify([warned, fought, flew])}`); continue; }
    assert.ok(warned !== null, `${name}: it warns ${JSON.stringify([warned, fought, flew, me.state.doing, span(p.x - me.at.x, p.z - me.at.z)])}`); if (!stays) assert.ok(fought === null && flew === null, `${name}: ${JSON.stringify([warned, fought, flew])}`); else assert.ok(fought !== null && fought - warned > 1.4, `${name}: ${JSON.stringify([warned, fought, flew, told.at(-1)?.name])}`);
  }
});

test('it comes down beside a toad that waits for a fish, and takes the fish from under its nose', (t) => {
  let seen = 0; const times = [];
  for (const seed of SEEDS) {
    const g = start(seed), { cranes, toads, p, run, go, core, depth } = g; let fish = []; core.on('fish', (one) => { const { prey } = g.cranes[0]; if (prey && (one.me === g.cranes[0] || one.x === prey.x)) fish.push(one); }); run(2);
    for (const toad of toads) {
      if (depth(toad.at.x, toad.at.z) > 0.3 || toad.state.flee) continue; const at = beside(g, toad, 19), [me] = cranes; go(at.x, at.z); let time = 0, met = false, tongue = 0; fish = [];
      Object.assign(toad.state, { doing: 'sit', left: 30 }); const done = run(110, () => { p.health = p.water = 100; if (!me.prey) { if (met) return true; if (toad.state.doing === 'sit') toad.state.left = 9; if (!me.flight) Object.assign(me.state, { stays: -1, doing: 'stand', left: 0 }); return false; } if (me.prey.toad !== toad) { me.prey = null; me.flight = null; me.place(me.state.home.x, me.state.home.z, 0); return false; } met = true; time += STEP; tongue = Math.max(tongue, toad.tongue); return false; });
      if (!met) continue; seen++; times.push(time); const name = `${seed}, ${toad.state.id}`; assert.ok(done, `${name} ${time.toFixed(0)} s, ${met}, ${me.prey?.stage} ${me.prey?.t}`);
      const how = fish.map((one) => one.how); assert.ok(how.includes('near') && how.indexOf('jumps') > 0 && how.indexOf('caught') > how.indexOf('jumps'), `${name}: ${how}`); assert.ok(tongue > 1 && tongue < 6.5, `${name}: a tongue ${tongue.toFixed(1)} m long`); assert.ok(toad.tongue === 0 && toad.state.doing === 'sit' && me.flight, `${name}: then each goes its way`);
      break;
    }
  }
  assert.ok(seen >= 4, `seen on ${seen} of ${SEEDS.length} islands`); t.diagnostic(`on ${seen} of ${SEEDS.length} islands, ${Math.min(...times).toFixed(0)} to ${Math.max(...times).toFixed(0)} s from take-off to the end`);
});

test('in the air no blow reaches it, a reload finds it where it was going to land, and one you spared flies away', () => {
  const g = start('2'), { cranes: [me], p, run, go, core, state } = g; run(1); const at = beside(g, me, 3); go(at.x, at.z); core.get('fight').begin(me); const f = core.get('fight').now; assert.ok(f);
  const spot = me.mover.spot(me.at.x, me.at.z); assert.ok(spot); takeOff(me, spot, { high: 3 }); for (let i = 0; i < 400 && me.at.up < 1.5; i++) { p.health = p.water = 100; run(0.02); }
  assert.ok(me.at.up > 1.4, `${me.at.up}`); go(me.at.x, me.at.z + 0.5); const before = me.state.health; core.emit('strike', {}); assert.equal(me.state.health, before);
  const { to } = me.flight; assert.deepEqual([state.animals[me.state.id].x, state.animals[me.state.id].z], [to.x, to.z]); assert.equal(JSON.stringify(me.state).includes('flight'), false);
});
