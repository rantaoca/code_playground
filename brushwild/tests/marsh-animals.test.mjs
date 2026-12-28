// The giant toad in its marsh: how it notices you and gets away through the water, the trail it leaves, what holds it, and its fight.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hashText } from '../src/lib/random.js';
import { makeScene } from '../src/world/scene.js';
import { loadCode } from '../src/world/zones.js';
import { files, life, read, scenes } from './life.mjs';

const ZONES = ['shore', 'meadow', 'jungle', 'marsh'].map((id) => ({ id, ...read(`data/zones/${id}.json`) }));
await loadCode(ZONES);
const SEEDS = ['1', '2', '3', 'bot', 'live'], span = Math.hypot;
for (const seed of SEEDS) scenes.set(`toad ${seed}`, makeScene(hashText(seed), files['tuning.json'].island, ZONES, files['data/quest.json']));
const start = (seed, kind = 'toad') => { const g = life(`toad ${seed}`, undefined, {}, { herd: 'toad crane' }), animals = g.core.get('animals'), { island } = g.scene; return { ...g, animals, island, mine: animals.list.filter((me) => me.state.kind === kind), depth: (x, z) => island.waterAt(x, z) - island.floor(x, z) }; };
// A place on firm ground so many metres from an animal, with nothing but water and reeds between you.
const beside = (g, me, far, from = 0) => { for (let i = 0; i < 400; i++) { const w = from + i * 2.4, r = far + i * 0.02, x = me.at.x + Math.cos(w) * r, z = me.at.z + Math.sin(w) * r; if (me.mover.free(x, z, 0.5) && g.depth(x, z) < 0.15) return { x, z }; } throw new Error('nowhere to stand'); };
// Turns you to a place and walks there, around what is in the way and through the water. Returns how far it is.
const walker = ({ p, input }) => { let left = 0, side = 1, tries = 0, last = { x: p.x, z: p.z }, n = 0; return (x, z, pace = 1) => {
  const dx = p.x - x, dz = p.z - z, far = span(dx, dz);
  if (++n % 40 === 0) { const moved = span(p.x - last.x, p.z - last.z); last = { x: p.x, z: p.z }; if (moved < 0.2 && pace && left <= 0) { side = -side; left = 90 + 60 * tries++; } else if (left <= 0) tries = Math.max(0, tries - 0.25); }
  p.yaw = Math.atan2(dx, dz) + (left-- > 0 ? side * 1.45 : 0); input.z = far > 0.3 ? pace : 0; return far;
}; };

test('without bait it dives as soon as it notices you, and settles in another pool of its zone', (t) => {
  const looks = [], fars = [];
  for (const seed of SEEDS) {
    const g = start(seed), { mine, p, run, go, island, state } = g; assert.ok(mine.length >= 4, `${mine.length} toads`);
    for (const me of mine) for (let round = 0; round < 2; round++) {
      run(1); const at = beside(g, me, 21, round); go(at.x, at.z); const to = walker(g), name = `${seed}, ${me.state.id}, ${round}`; let time = 0, notices = null, dives = null, from = null;
      const done = run(80, () => { time += 1 / 120; if (me.state.flee) notices ??= time; if (dives === null && me.low === 'under') { dives = time; from = { x: me.at.x, z: me.at.z }; } if (notices === null || time < notices + 3) to(me.at.x, me.at.z); else g.input.z = 0; p.health = p.water = 100; return notices !== null && !me.state.flee; });
      g.input.z = 0; assert.ok(done && !me.fighting, `${name}: it got away ${JSON.stringify([notices, dives, me.state.flee?.stage])}`); assert.ok(notices !== null && dives !== null, `${name}: it dived`); looks.push(dives - notices);
      const { x, z } = me.at, far = span(x - from.x, z - from.z); fars.push(far); assert.ok(far > 8, `${name}: only ${far.toFixed(0)} m`); assert.equal(island.zones.at(x, z), 3, name); assert.ok(g.depth(x, z) > 0.8, `${name}: settled in ${g.depth(x, z).toFixed(2)} m of water`);
      assert.ok(me.state.trail?.length > 9, name); assert.ok(!state.animals[me.state.id].lies);
      // From firm ground you can get close to where it is.
      let near = 1e9; for (let w = 0; w < 6.28; w += 0.2) for (let r = 0; r < 9; r += 0.5) { const [a, b] = [x + Math.cos(w) * r, z + Math.sin(w) * r]; if (r < near && g.depth(a, b) < 0.3 && me.mover.free(a, b, 0.4)) near = r; } assert.ok(near < 9, `${name}: too far out`);
    }
  }
  looks.sort((a, b) => a - b); assert.ok(looks[Math.floor(looks.length * 0.9)] < 4, `it is in the water ${looks.at(-1).toFixed(1)} s after it noticed you`);
  t.diagnostic(`from noticing you to diving ${looks[0].toFixed(1)} to ${looks.at(-1).toFixed(1)} s, then ${Math.min(...fars).toFixed(0)} to ${Math.max(...fars).toFixed(0)} m`);
});

test('whoever follows only its trail finds it: rings and clouds on the water, prints where it crossed land', (t) => {
  const times = [];
  for (const seed of SEEDS) {
    const g = start(seed), { mine, p, run, go } = g;
    for (const me of mine.slice(0, 4)) {
      const at = beside(g, me, 14); go(at.x, at.z); me.flee(); run(60, () => !me.state.flee); assert.ok(!me.state.flee, `${seed}: it settled`);
      const { trail } = me.state, signs = []; for (let i = 0; i < trail.length; i += 3) signs.push({ x: trail[i], z: trail[i + 1] });
      const to = walker(g), done = new Set(); let goal = signs[0], wait = 0, time = 0;
      const found = run(120, () => {
        time += 1 / 120; p.health = p.water = 100; if (span(me.at.x - p.x, me.at.z - p.z) < 13) return true;
        for (const one of signs) if (span(one.x - p.x, one.z - p.z) < 2.6) done.add(one);
        // It takes the nearest sign it hasn't been at, of those it can see from where it stands.
        if ((wait -= 1 / 120) < 0) { wait = 0.25; let least = 1e9; for (const one of signs) { const far = span(one.x - p.x, one.z - p.z); if (!done.has(one) && far < 15 && far < least) { least = far; goal = one; } } }
        to(goal.x, goal.z); return false;
      });
      g.input.z = 0; assert.ok(found, `${seed}, ${me.state.id}: lost after ${done.size} of ${signs.length} signs, ${span(me.at.x - p.x, me.at.z - p.z).toFixed(0)} m away`); times.push(time);
    }
  }
  t.diagnostic(`following it takes ${Math.min(...times).toFixed(0)} to ${Math.max(...times).toFixed(0)} s`);
});

test('without bait a blow only makes it dive, and it can never be beaten that way', () => {
  const g = start('2'), { mine: [me], p, run, go, state, core, told } = g; let hits = 0;
  for (let n = 0; n < 14; n++) {
    run(40, () => !me.state.flee && !me.fighting); const at = me.mover.spot(me.at.x + Math.sin(me.at.yaw) * 1.6, me.at.z + Math.cos(me.at.yaw) * 1.6); go(at.x, at.z, 0); p.yaw = Math.atan2(p.x - me.at.x, p.z - me.at.z); p.health = p.water = 100;
    const was = told.length; core.emit('strike', {}); run(1.5); if (told.slice(was).some(({ name }) => name === 'hit')) hits++;
    assert.ok(!me.fighting, 'it doesn’t stay'); assert.ok(me.state.flee || me.state.trail, 'it gets away');
  }
  assert.ok(me.state.health > 1 && me.state.lies === undefined && !state.won.toad, `${hits} hits, ${me.state.health} health`);
});

test('bait from a mooncap brings it out of the water and holds it for a fight to the end, which changes halfway. Any other is nothing to it', () => {
  for (const seed of SEEDS) {
    const g = start(seed), { mine, p, run, go, core, live, island, told } = g, me = mine[1], at = beside(g, me, 24), lay = (of, far, from) => { const spot = beside(g, me, far, from); return live.lay({ kind: 'bait', of }, { ...spot, y: island.floor(spot.x, spot.z) }, 0, { mine: true }); };
    go(at.x, at.z); lay('nightfig', 7, 2); run(8); assert.notEqual(me.state.lure?.stage, 'eat', `${seed}: a night fig`); if (me.state.flee) run(60, () => !me.state.flee); delete me.state.trail;
    lay('mooncap', 13, 1); let time = 0; const eater = () => mine.find((one) => ['eat', 'full'].includes(one.state.lure?.stage)); assert.ok(run(60, () => { time += 1 / 120; return Boolean(eater()); }), `${seed}: it comes and eats`); assert.ok(time < 40, `${time.toFixed(0)} s`);
    const one = eater(), to = beside(g, one, 2.6); go(to.x, to.z); p.yaw = Math.atan2(p.x - one.at.x, p.z - one.at.z); run(1); assert.ok(!one.state.flee, 'it lets you near'); assert.ok(one.low === null, 'it is out of the water');
    core.emit('strike', {}); if (!one.fighting) core.get('fight').begin(one); run(0.2); assert.ok(one.fighting); p.health = 1e6; let n = 0;
    const over = run(200, () => { if (!one.fighting) return true; p.water = 100; p.yaw = Math.atan2(p.x - one.at.x, p.z - one.at.z); g.input.z = span(p.x - one.at.x, p.z - one.at.z) > 1.9 ? 0.7 : 0; if (n++ % 40 === 0) core.get('fight').now?.strike({}); return false; }); g.input.z = 0;
    assert.ok(over && !one.state.flee && one.state.lies !== undefined, `${seed}: it stays until it is beaten: ${JSON.stringify([over, one.state.health, one.state.flee, told.map(({ name }) => name).slice(-12)])}`);
    assert.ok(told.some(({ name }) => name === 'turn'), 'it changed halfway'); run(3);
    // What it leaves lies where you can pick it up.
    const meat = core.state.things.lying.find((thing) => thing.kind === 'meat' && thing.of === 'toad'); assert.ok(meat, 'it leaves its meat'); go(meat.x, meat.z); run(2); go(p.x, p.z);
    let got = false; for (let w = 0; w < 6.28 && !got; w += 0.5) { go(meat.x + Math.cos(w) * 0.8, meat.z + Math.sin(w) * 0.8); p.yaw = Math.atan2(p.x - meat.x, p.z - meat.z); p.pitch = -0.9; run(0.2); if (live.near?.what === 'lying') { core.emit('press', 'touch'); run(1); got = core.state.hands.left !== null; } } assert.ok(got, `${seed}: you can pick it up`);
  }
});

test('you can always walk away from its fight', () => {
  for (const seed of SEEDS) {
    const g = start(seed), { mine, p, run, go, core, island } = g, me = mine[1], at = beside(g, me, 2.8), to = walker(g); go(at.x, at.z); me.state.baited = core.state.clock + 60;
    core.get('fight').begin(me); run(2.5); assert.ok(me.fighting); p.health = p.water = 100; let time = 0;
    const left = run(40, () => { time += 1 / 120; to(island.start.x, island.start.z); return !me.fighting; }); g.input.z = 0;
    assert.ok(left && time < 32, `${seed}: it lets go after ${time.toFixed(0)} s`); assert.ok(p.health > 25, `${seed}: ${p.health.toFixed(0)} health left`);
  }
});
