// The deer: how it notices you and gets away, the trail it leaves, what holds it, and its fight.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hashText } from '../src/lib/random.js';
import { Way } from '../src/animals/way.js';
import { makeScene } from '../src/world/scene.js';
import { loadCode } from '../src/world/zones.js';
import { files, life, read, scenes } from './life.mjs';

const ZONES = ['shore', 'meadow', 'jungle'].map((id) => ({ id, ...read(`data/zones/${id}.json`) })), foods = files['data/foods.json'];
await loadCode(ZONES);
const SEEDS = ['1', '2', '3', 'bot', 'live'], span = Math.hypot;
for (const seed of SEEDS) scenes.set(`deer ${seed}`, makeScene(hashText(seed), files['tuning.json'].island, ZONES, files['data/quest.json']));
const start = (seed) => { const g = life(`deer ${seed}`, undefined, { 'data/foods.json': foods }, { herd: 'deer panther' }), animals = g.core.get('animals'); return { ...g, animals, deer: animals.list.filter((me) => me.state.kind === 'deer') }; };
// A free place so many metres from an animal, from where you can see it if possible.
const beside = (me, far, { clear = true, from = 0 } = {}) => { for (let i = 0; i < 200; i++) { const w = from + i * 2.4, r = far + i * 0.02, x = me.at.x + Math.cos(w) * r, z = me.at.z + Math.sin(w) * r; if (me.mover.free(x, z, 0.5) && (!clear || i > 120 || sees(me.mover, x, z, me.at.x, me.at.z))) return { x, z }; } throw new Error('no free place'); };
const sees = (mover, ax, az, bx, bz) => { const n = Math.ceil(span(bx - ax, bz - az) / 0.7); for (let i = 1; i < n; i++) if (!mover.free(ax + (bx - ax) * i / n, az + (bz - az) * i / n, 0.15)) return false; return true; };
// Turns you to a place and walks there, around what is in the way. Returns how far it is.
const walker = ({ p, input }) => { let stuck = 0, side = 1, last = { x: p.x, z: p.z }, n = 0; return (x, z, pace = 1) => {
  const dx = p.x - x, dz = p.z - z, far = span(dx, dz); if (++n % 30 === 0) { const moved = span(p.x - last.x, p.z - last.z); stuck = moved < 0.25 && pace ? stuck + 1 : Math.max(0, stuck - 1); if (stuck === 1) side = -side; last = { x: p.x, z: p.z }; }
  p.yaw = Math.atan2(dx, dz) + (stuck ? side * 1.1 : 0); input.z = far > 0.3 ? pace : 0; return far;
}; };

test('it lifts its head and looks at you before it runs, is faster than you, and settles further on in its zone', () => {
  for (const seed of SEEDS) {
    const g = start(seed), { deer, p, run, go, scene, state, told } = g, { zones } = scene.island; assert.ok(deer.length >= 4);
    let seen = 0; g.core.on('notice', () => { seen++; });
    for (const me of deer) {
      const born = { ...me.state.born }; assert.equal(zones.at(born.x, born.z), 2);
      for (let round = 0; round < 3; round++) {
        const at = beside(me, 22); go(at.x, at.z); const to = walker(g), was = seen; let t = 0, looks = null, runs = null, from = null, least = 1e9;
        const done = run(60, () => {
          t += 1 / 120; if (me.state.flee && runs === null) { runs = t; from = { x: me.at.x, z: me.at.z }; }
          if (runs === null) { to(me.at.x, me.at.z); if (me.state.doing === 'alert') looks ??= t; } else { to(me.at.x, me.at.z); least = Math.min(least, t - runs > 2 ? span(me.at.x - p.x, me.at.z - p.z) : 1e9); }
          return runs !== null && !me.state.flee;
        });
        g.input.z = 0; const name = `deer ${seed}, ${me.state.id}, ${round}`;
        if (told.at(-1)?.name === 'begin' || me.fighting) { assert.ok(run(90, () => !me.fighting && !me.state.flee), `${name}: it never settled`); continue; } // you had it in a corner
        assert.ok(done, `${name}: it got away`); assert.ok(runs - looks > 0.5 && runs - looks < 3, `${name}: it looked for ${(runs - looks).toFixed(1)} s first`); assert.ok(seen > was);
        const far = span(me.at.x - from.x, me.at.z - from.z), home = span(me.at.x - born.x, me.at.z - born.z);
        assert.ok(far > 25 && far < 150, `${name}: ${far.toFixed(0)} m`); assert.ok(home < 150, `${name}: ${home.toFixed(0)} m from where it was born`);
        assert.ok(span(me.at.x - p.x, me.at.z - p.z) > 14, `${name}: out of your reach`); assert.equal(zones.at(me.at.x, me.at.z), 2); assert.ok(me.mover.free(me.at.x, me.at.z, 0.2));
        assert.ok(me.state.trail.length > 30 && !state.animals[me.state.id].lies);
      }
    }
  }
});

test('stand still far enough away, and it calms down again', () => {
  let calm = 0, tries = 0;
  for (const seed of SEEDS) {
    const { deer, p, run, go } = start(seed);
    for (const me of deer.slice(0, 3)) {
      const at = beside(me, 9); go(at.x, at.z); Object.assign(me.state, { heed: 2, doing: 'stand', left: 3 }); p.yaw = Math.atan2(p.x - me.at.x, p.z - me.at.z); run(0.1); assert.equal(me.state.doing, 'alert'); tries++;
      run(7); if (!me.state.flee && !me.state.trail) calm++;
    }
  }
  assert.ok(calm > tries * 0.8, `${calm} of ${tries}`);
});

// A bot that knows nothing but what hangs in the air: it goes from one dab of colour to the next one it can see.
test('whoever follows only the trail finds it, on every island', (t) => {
  const times = [];
  for (const seed of SEEDS) {
    const g = start(seed), { deer, p, run, go } = g;
    for (const me of deer) {
      const at = beside(me, 15); go(at.x, at.z); me.flee(); run(25, () => !me.state.flee); const signs = [], { trail } = me.state, long = trail.length / 3; assert.ok(!me.state.flee);
      for (let i = 0; i < long; i++) { signs.push({ x: trail[i * 3], z: trail[i * 3 + 1], air: i % 2 === 1, i }); if (i) assert.ok(span(trail[i * 3] - trail[i * 3 - 3], trail[i * 3 + 1] - trail[i * 3 - 2]) < 2.2); }
      const to = walker(g), done = new Set(); let goal = signs[0], way = null, wait = 0, time = 0, last = { x: p.x, z: p.z };
      const found = run(90, () => {
        time += 1 / 120;
        if (span(me.at.x - p.x, me.at.z - p.z) < 15) return true;
        for (const one of signs) if (span(one.x - p.x, one.z - p.z) < 1.6) done.add(one);
        if ((wait -= 1 / 120) < 0 || done.has(goal)) {
          wait = 0.25; way = { x: p.x - last.x, z: p.z - last.z }; last = { x: p.x, z: p.z }; const l = span(way.x, way.z) || 1;
          // Prints only show close by. Of what hangs in the air it takes the nearest that doesn't lead back.
          let least = 1e9; for (const one of signs) { const dx = one.x - p.x, dz = one.z - p.z, far = span(dx, dz); if (done.has(one) || far > (one.air ? 13 : 4) || !sees(me.mover, p.x, p.z, one.x, one.z)) continue; const score = far - 3 * (dx * way.x + dz * way.z) / (far * l || 1); if (score < least) { least = score; goal = one; } }
        }
        to(goal.x, goal.z);
      });
      g.input.z = 0; assert.ok(found, `deer ${seed}, ${me.state.id}: lost after ${done.size} of ${long} signs, ${span(me.at.x - p.x, me.at.z - p.z).toFixed(0)} m away`); times.push(time);
    }
  }
  t.diagnostic(`following a trail takes ${Math.min(...times).toFixed(0)} to ${Math.max(...times).toFixed(0)} s`);
});

test('without bait a blow only makes it run, and it can never be beaten that way', () => {
  const { deer, p, run, go, state, core, told } = start('2'), [me] = deer; let hits = 0;
  for (let n = 0; n < 16; n++) {
    run(12, () => !me.state.flee && !me.fighting); const at = { x: me.at.x + Math.sin(me.at.yaw) * 1.5, z: me.at.z + Math.cos(me.at.yaw) * 1.5 }; go(at.x, at.z, me.at.yaw); Object.assign(me.state, { heed: 0, doing: 'graze', left: 3 }); p.yaw = Math.atan2(p.x - me.at.x, p.z - me.at.z);
    const was = told.length; core.emit('strike', {}); run(1.5); if (told.slice(was).some(({ name }) => name === 'hit')) hits++;
    assert.ok(!me.fighting, 'it doesn’t stay'); assert.ok(me.state.flee || me.state.trail, 'it runs');
  }
  assert.ok(hits > 10 && me.state.health > 1 && me.state.lies === undefined && !state.won.deer && state.player.health > 0, `${hits} hits, ${me.state.health}`);
});

test('its own bait brings it, and holds it for a fight to the end. Any other sends it away', () => {
  for (const seed of SEEDS) {
    const g = start(seed), { deer, p, run, go, core, live, scene, told } = g, me = deer[1], at = beside(me, 30), lay = (of) => { const spot = beside(me, 26, { from: 1 }); return live.lay({ kind: 'bait', of }, { ...spot, y: scene.island.floor(spot.x, spot.z) }, 0, { mine: true }); };
    go(at.x, at.z); const near = beside(me, 8, { from: 2 }); live.lay({ kind: 'bait', of: 'coconut' }, { ...near, y: scene.island.floor(near.x, near.z) }, 0, { mine: true });
    assert.ok(run(4, () => me.state.lure?.stage === 'scorn'), 'coconut is nothing for it'); run(14); assert.notEqual(me.state.lure?.stage, 'eat');
    if (me.state.trail) { delete me.state.trail; } let time = 0; lay('nightfig');
    const eater = () => deer.find((one) => ['eat', 'full'].includes(one.state.lure?.stage)); assert.ok(run(45, () => { time += 1 / 120; return Boolean(eater()); }), `${seed}: it comes and eats`); assert.ok(time < 32, `${time.toFixed(0)} s`);
    const one = eater(), to = beside(one, 2.4); go(to.x, to.z); p.yaw = Math.atan2(p.x - one.at.x, p.z - one.at.z); run(1); assert.ok(!one.state.flee, 'it lets you near');
    core.emit('strike', {}); if (!one.fighting) core.get('fight').begin(one); run(0.2); assert.ok(one.fighting);
    p.health = 1e6; let n = 0; const over = run(150, () => { if (!one.fighting) return true; p.yaw = Math.atan2(p.x - one.at.x, p.z - one.at.z); g.input.z = span(p.x - one.at.x, p.z - one.at.z) > 1.7 ? 0.6 : 0; if (n++ % 40 === 0) core.get('fight').now?.strike({}); return false; }); g.input.z = 0;
    assert.ok(over && !one.state.flee && one.state.lies !== undefined, `${seed}: it stays until it is beaten: ${JSON.stringify([over, one.state.health, one.size, one.state.flee, one.state.lies, told.map(({ name }) => name).slice(-12)])}`); run(3);
    assert.ok(core.state.things.lying.some((thing) => thing.kind === 'meat' && thing.of === 'deer'), 'and leaves its meat');
  }
});

test('you can always walk away from its fight: it only trots after you', () => {
  for (const seed of SEEDS) {
    const g = start(seed), { deer, p, run, go, core } = g, me = deer[1], at = beside(me, 2.6), to = walker(g), { island } = g.scene; go(at.x, at.z);
    core.emit('strike', {}); core.get('fight').begin(me); run(2.5); assert.ok(me.fighting); p.health = 100; let time = 0;
    const left = run(40, () => { time += 1 / 120; to(island.start.x, island.start.z); return !me.fighting; }); g.input.z = 0;
    assert.ok(left && time < 25, `${seed}: it lets go after ${time.toFixed(0)} s`); assert.ok(p.health > 40, `${seed}: ${p.health.toFixed(0)} health left`);
  }
});

test('no animal walks up the rock of the falls, and from its top there is a way down', () => {
  for (const seed of SEEDS) {
    const { deer: [me], scene } = start(seed), { island } = scene, { ground } = island.zones.list[2], { free } = me.mover; let walls = 0;
    for (let a = -30; a <= 6; a += 0.5) for (let b = -26; b <= 26; b += 0.5) {
      const { x, z } = ground.spot(a, b), up = span(island.height(x + 0.5, z) - island.height(x - 0.5, z), island.height(x, z + 0.5) - island.height(x, z - 0.5));
      if (up > 3) { walls++; assert.ok(!free(x, z, 0.3), `${seed}: ${a}, ${b} is as steep as ${up.toFixed(1)}`); }
    }
    assert.ok(walls > 100, 'there is a wall of rock');
    const top = ground.spot(-22, 0), way = new Way(free, me.mover.spot(top.x, top.z), me.state.home, { most: 9000 }); while (!way.done) way.work(2000);
    assert.ok(way.points, `${seed}: a way down`);
  }
});

test('it calms down if you vanish into the temple while it looks at you', () => {
  const errors = [], g = start('1'), { deer: [me], p, run, go, core } = g, at = beside(me, 9), to = walker(g); core.onError = (error, name) => errors.push(`${name}: ${error.message}`); go(at.x, at.z);
  assert.ok(run(20, () => { to(me.at.x, me.at.z, 0.6); return me.state.doing === 'alert'; }), 'it looks up'); g.input.z = 0;
  const inside = g.scene.inside.world(0, g.scene.inside.byName.get('hall').v0 + 3); Object.assign(p, { ...inside, room: 'hall', y: g.scene.inside.byName.get('hall').y0 }); run(3);
  assert.deepEqual(errors, []); assert.notEqual(me.state.doing, 'alert'); assert.ok(!me.state.flee);
});

test('cornered, it kicks once and is off again', () => {
  const { deer, p, run, go, core, told } = start('3'), [me] = deer, at = beside(me, 3); go(at.x, at.z); p.health = 1e6;
  me.flee(); core.emit('cornered', me); assert.ok(me.fighting, 'it turns on you');
  run(25, () => { p.yaw = Math.atan2(p.x - me.at.x, p.z - me.at.z); return !me.fighting; });
  assert.ok(told.filter(({ name }) => name === 'pattern').length <= 1 && told.some(({ name }) => name === 'strike'), 'one pattern'); assert.ok(me.state.flee || me.state.trail);
});
