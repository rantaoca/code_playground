import test from 'node:test';
import assert from 'node:assert/strict';
import { Way } from '../src/animals/way.js';
import { eatingSpot } from '../src/animals/lure.js';
import { rng } from '../src/lib/random.js';
import { island, life, read } from './life.mjs';

const tuning = read('tuning.json'), boar = read('data/animals/boar.json'), { bait: B, flee: F } = tuning;
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const lay = (a, at, of = 'coconut') => a.live.lay({ kind: 'bait', of }, { ...at, y: a.scene.island.floor(at.x, at.z) }, 0, { mine: true });

test('a boar comes to coconut bait within its time, eats, lets you near, and goes shy again', () => {
  const came = [], ate = [], away = [];
  for (let n = 0; n < 14; n++) {
    const a = life(`lure ${n}`, undefined, {}, { herd: 'boar' }), { state, p, run, scene } = a, list = a.list.filter((me) => me.state.kind === 'boar'), random = rng(n);
    p.x = p.z = 999; run(1.5); // nobody around for a moment
    // Up to 60 m from the nearest boar, anywhere it can stand.
    const me = list[n % 3];
    let spot = null;
    for (let i = 0; !spot; i++) { const w = random() * 6.28, r = 12 + random() * (B.smells - 14); const x = me.at.x + Math.cos(w) * r, z = me.at.z + Math.sin(w) * r; if (me.mover.free(x, z, 0.5) || i > 400) spot = { x, z }; }
    a.go(spot.x, spot.z); state.clock += 1;
    const bait = lay(a, spot), begun = state.clock;
    assert.equal(bait.out, undefined);
    a.go(spot.x + 6, spot.z);
    const eats = () => list.find((one) => one.state.lure?.stage === 'eat');
    assert.ok(run(45, () => Boolean(eats())), `island ${n}: nobody came. ${list.map((one) => JSON.stringify(one.state.lure ?? {}))}`);
    const guest = eats(); came.push(state.clock - begun);
    assert.ok(far(guest.at, bait) < 0.9 * guest.size + B.reach, 'its snout is at the bait');
    assert.ok(guest.baited);
    // You walk right up to it, and it doesn't mind.
    p.health = 1e9;
    run(B.eats + 3, () => { Object.assign(p, { x: guest.at.x + 1.6, z: guest.at.z }); });
    assert.ok(!state.things.lying.includes(bait), 'the bait is gone'); ate.push(state.clock);
    assert.equal(guest.state.lure.stage, 'full');
    const { x, z } = guest.at;
    run(20, () => { Object.assign(p, { x: guest.at.x + 2, z: guest.at.z }); });
    assert.ok(far(guest.at, { x, z }) < 14 && guest.baited && !guest.fighting, `it stays: ${far(guest.at, { x, z }).toFixed(1)} m`);
    // Then it wanders off and is shy again.
    Object.assign(p, { x: guest.at.x + 2, z: guest.at.z });
    run(B.stays - 20 + 24);
    assert.ok(!guest.state.lure && !guest.baited, JSON.stringify(guest.state.lure)); away.push(far(guest.at, p));
    assert.equal(list.filter((one) => one.state.snubs || one.state.lies !== undefined).length, 0);
    assert.ok(scene);
  }
  console.log(`# from laying bait to the first bite, in seconds: ${came.map((s) => s.toFixed(0)).join(', ')}. Afterwards it is ${Math.min(...away).toFixed(0)} m away or more.`);
  assert.ok(Math.max(...came) <= 32 && came.filter((s) => s <= 30).length >= came.length - 1, 'within about 30 seconds');
});

test('one bait holds one boar, taking it away lets it go, and bait out of reach calls nobody', () => {
  const a = life('one each', undefined, {}, { herd: true }), { state, list, run, scene } = a, mover = a.core.get('animals').mover;
  a.go(list[0].at.x, list[0].at.z); a.p.x += 12; run(1);
  for (const me of list) { const spot = mover.spot(list[0].at.x + 6 * list.indexOf(me), list[0].at.z + 8); me.place(spot.x, spot.z, 0); }
  const bait = lay(a, mover.spot(list[0].at.x, list[0].at.z + 4));
  run(3);
  assert.equal(list.filter((me) => me.state.lure).length, 1);
  assert.equal(bait.by, list.find((me) => me.state.lure).state.id);
  state.things.lying.splice(state.things.lying.indexOf(bait), 1);
  run(1);
  assert.equal(list.filter((me) => me.state.lure || me.baited).length, 0);
  // Far out on the pond nobody can eat it.
  const { pond } = scene.island, wet = { x: pond.x, z: pond.z };
  assert.equal(eatingSpot(mover, wet, B.reach), null);
  a.go(wet.x, wet.z); a.press('drop', 0.1);
  const afloat = lay(a, wet);
  run(3); assert.equal(list.filter((me) => me.state.lure).length, 0); assert.ok(state.things.lying.includes(afloat));
});

test('if no boar is near the bait, one wanders in within a minute, from out of sight', () => {
  const times = [];
  for (let n = 0; n < 6; n++) for (const beaten of [false, true]) {
    const a = life(`lone ${n}`, undefined, {}, { herd: 'boar' }), { state, p, run, scene } = a, list = a.list.filter((me) => me.state.kind === 'boar'), { mover } = list[0], { start } = scene.island, random = rng(n);
    run(1);
    let spot = null; // somewhere open on the shore, far from where they are
    while (!spot) { const w = random() * 6.28, r = 120 + random() * 250, x = Math.cos(w) * r, z = Math.sin(w) * r; if (mover.free(x, z, 1) && Math.hypot(x - start.x * 0.75, z - start.z * 0.75) > B.smells + 5) spot = { x, z }; }
    for (const me of list) { const w = mover.spot(start.x * 0.75, start.z * 0.75, 1); me.place(w.x, w.z, 0); me.state.home = { ...w }; if (beaten) me.state.lies = tuning.animals.lies + tuning.animals.fades + 5; }
    a.go(spot.x, spot.z, n); p.x += 1;
    const seeds = list.map((me) => me.state.seed), bait = lay(a, spot), begun = state.clock;
    let shown = null;
    const old = list.map((me) => ({ ...me.at }));
    assert.ok(run(75, () => {
      list.forEach((me, i) => { if (!shown && far(me.at, old[i]) > 20) { shown = { far: far(me.at, p), ahead: Math.cos(p.yaw - Math.atan2(p.x - me.at.x, p.z - me.at.z)) }; } });
      return list.some((me) => me.state.lure?.stage === 'eat');
    }), `island ${n}: nobody came`);
    times.push(state.clock - begun);
    assert.ok(shown.far > B.unseen && (shown.ahead < 0.45 || shown.far > 40), `it appeared ${shown.far.toFixed(0)} m away, ${shown.ahead.toFixed(2)}`);
    if (beaten) assert.ok(list.some((me, i) => me.state.seed !== seeds[i]), 'a new one, not the beaten one');
    assert.ok(bait.by);
  }
  console.log(`# with nobody near, the first bite comes after ${times.map((s) => s.toFixed(0)).join(', ')} s`);
  assert.ok(Math.max(...times) < 60);
});

test('an animal that likes other bait lifts its head, turns away and leaves', () => {
  const plum = { ...read('data/foods.json').coconut, name: 'plum' }, a = life('plums', undefined, { 'data/foods.json': { ...read('data/foods.json'), plum } }, { herd: true }), { list, run, core } = a, mover = core.get('animals').mover;
  a.p.x = a.p.z = 999; run(1);
  const me = list[0], spot = mover.spot(me.at.x + 6, me.at.z), bait = lay(a, spot, 'plum');
  run(1); assert.equal(me.state.lure?.stage, 'scorn');
  run(20);
  assert.ok(far(me.at, bait) > 10, `${far(me.at, bait).toFixed(1)} m away`); assert.ok(!me.state.lure && !me.baited);
  assert.ok(a.state.things.lying.includes(bait), 'it just lies there'); assert.equal(bait.left, undefined);
  run(60); assert.ok(!me.state.lure, 'and it isn’t interested again');
});

// Hits a boar until it runs or gives up. Returns how each fight ended.
function fightOn(a, me, most = 40) {
  const { core, p, state, run } = a, ends = [], fight = core.get('fight');
  for (let i = 0; i < most && me.state.lies === undefined; i++) {
    const w = i * 0.7;
    Object.assign(p, { x: me.at.x + Math.sin(w) * 1.2, z: me.at.z + Math.cos(w) * 1.2, health: 1e9, yaw: 0 }); p.yaw = Math.atan2(p.x - me.at.x, p.z - me.at.z);
    if (!fight.now) fight.begin(me);
    const now = fight.now;
    if (!now) { run(0.5); continue; }
    if (now.phase === 'yield' || now.phase === 'beaten') { ends.push('yield'); return ends; }
    now.far = 1.2; now.enter('open'); now.left = 9; now.until = state.clock + 9; // it stands open
    now.strike({ next: 0, length: 0 });
    if (now.phase === 'flee') { run(0.7); ends.push(now.over); return ends; }
  }
  return ends;
}

test('each boar you win against counts once, let go or beaten, and the next fight knows it', () => {
  const { core, state, list, p, run } = life('won 1', undefined, {}, { herd: true }), fight = core.get('fight'), [one, two] = list.filter(({ state: { kind } }) => kind === 'boar');
  const finish = (me, how) => { Object.assign(p, { x: me.at.x + 1, z: me.at.z + 1, health: 100 }); run(0.5); assert.ok(fight.begin(me, { practice: false })); const { won } = fight.now; fight.now.end(how); run(0.1); return won; };
  assert.equal(finish(one, 'away'), 0); assert.equal(finish(one, 'lost'), 0); assert.deepEqual(state.won, {});
  assert.equal(finish(one, 'spared'), 0); assert.deepEqual(state.won, { boar: 1 }); finish(one, 'spared'); assert.deepEqual(state.won, { boar: 1 }, 'the same one again teaches them nothing');
  assert.equal(finish(two, 'beaten'), 1); assert.deepEqual(state.won, { boar: 2 }); core.each('stop');
});

test('without bait a boar breaks off exactly once, below half its health, and can always be found', () => {
  const ran = [], took = [];
  for (let n = 0; n < 12; n++) {
    const a = life(`flee ${n}`, undefined, {}, { herd: 'boar' }), { state, p, list, run, scene, core } = a, me = list[n % 3], mover = core.get('animals').mover;
    p.x = p.z = 999; run(1 + n * 3);
    assert.deepEqual(fightOn(a, me), ['fled']);
    const full = core.get('fight').now?.full, from = { ...me.state.flee.from }, begun = state.clock;
    assert.equal(core.shared.foe, null); assert.equal(full, undefined);
    assert.ok(me.health < 0.5 && me.state.health >= boar.fight.yields + 1, `${me.state.health} left`);
    const { health } = me.state;
    assert.ok(run(30, () => me.state.flee?.stage === 'spent'), `island ${n}: still running`);
    took.push(state.clock - begun);
    const { trail } = me.state, off = far(me.at, from);
    ran.push(off);
    assert.ok(off > 12 && off <= F.far + 1, `island ${n}: ran ${off.toFixed(1)} m`);
    assert.ok(mover.free(me.at.x, me.at.z, 0), 'on open ground');
    // The trail starts where you fought and ends where it stands, without a gap.
    assert.ok(Math.hypot(trail[0] - from.x, trail[1] - from.z) < 1.5 && Math.hypot(trail.at(-3) - me.at.x, trail.at(-2) - me.at.z) < 0.5);
    for (let i = 3; i < trail.length; i += 3) assert.ok(Math.hypot(trail[i] - trail[i - 3], trail[i + 1] - trail[i - 2]) < F.print + 0.4, 'no gap');
    // It waits there, however long you take, and you can walk there.
    Object.assign(p, { x: from.x, z: from.z });
    const { x, z } = me.at;
    if (far(p, me.at) < F.found + 2) continue;
    run(180);
    assert.ok(far(me.at, { x, z }) < 1 && me.state.trail === trail && me.state.health === health, 'it waits, and does not heal');
    const way = new Way((px, pz) => mover.free(px, pz, 0) || far({ x: px, z: pz }, from) < 2, p, me.at, { room: 0 });
    while (!way.work(1000));
    assert.ok(way.points, `island ${n}: you can't get there`);
    // You follow its trail.
    for (let i = 0; i < trail.length && me.state.trail; i += 3) { Object.assign(p, { x: trail[i], z: trail[i + 1] }); run(0.1); }
    assert.ok(!me.state.trail && !me.state.flee, 'found');
    // It never runs again.
    assert.deepEqual(fightOn(a, me), ['yield']);
    assert.equal(a.told.filter((t) => t.name === 'over' && t.detail === 'fled').length, 1);
    assert.ok(scene && list);
  }
  console.log(`# it runs ${Math.min(...ran).toFixed(0)} to ${Math.max(...ran).toFixed(0)} m, in ${Math.min(...took).toFixed(0)} to ${Math.max(...took).toFixed(0)} s`);
});

test('a baited boar never runs from the fight that follows, at any stage of its meal', () => {
  for (const stage of ['come', 'wary', 'eat', 'full']) {
    const a = life(`baited ${stage}`, undefined, {}, { herd: true }), { p, list, run, core } = a, mover = core.get('animals').mover;
    p.x = p.z = 999; run(1);
    lay(a, mover.spot(list[0].at.x + 22, list[0].at.z));
    const at = () => list.find((me) => me.state.lure?.stage === stage);
    assert.ok(run(60, () => Boolean(at())), stage);
    const me = at();
    assert.deepEqual(fightOn(a, me), ['yield'], stage);
    assert.ok(!me.state.fled && !me.state.trail);
  }
});

test('a beaten boar leaves its leather and meat once, where it lay, and a new one can come later', () => {
  const a = life('loot', undefined, {}, { herd: true }), { state, p, list, run } = a, me = list[0], { lies, fades, back } = tuning.animals;
  run(1); me.state.baited = 1e9; Object.assign(p, { x: me.at.x + 1.2, z: me.at.z });
  fightOn(a, me); a.core.get('fight').now.strike({});
  // The last blow. After at most 1.5 s its loot can be picked up, right when it begins to fade, and soon it is gone.
  const blow = state.clock, { x, z } = me.at;
  assert.ok(run(4, () => state.things.lying.length === 2)); const after = state.clock - blow;
  assert.ok(after < 1.5, `loot after ${after.toFixed(2)} s`); assert.ok(me.rig.gone < 0.1); assert.equal(state.tally.beaten, 1);
  const [spot] = state.things.lying; Object.assign(p, { x: spot.x + 0.7, z: spot.z, yaw: Math.PI / 2, pitch: -0.8 }); run(0.06);
  assert.equal(a.live.near?.what, 'lying'); a.press('touch', 1); assert.ok(state.hands.left, 'and picked up'); a.press('drop', 1);
  run(lies + fades); assert.equal(me.rig?.gone ?? 1, 1, 'gone');
  console.log(`# loot ${after.toFixed(2)} s after the last blow, gone after ${(after + fades).toFixed(1)} s`);
  assert.deepEqual(state.things.lying.map((one) => one.kind).sort(), ['leather', 'meat']);
  for (const one of state.things.lying) { assert.ok(far(one, { x, z }) < 2.2 && one.of === 'boar'); }
  p.x = p.z = 999; run(back + 5);
  assert.equal(state.things.lying.length, 2, 'only once'); assert.equal(me.state.lies, undefined); assert.ok(!me.state.gave && !me.state.fled);
});

test('nothing in the game says what bait a boar likes', () => {
  // Only the animal's file may name it, and that is never shown.
  const { coconut } = read('data/foods.json'), things = read('data/things.json');
  for (const line of [coconut.says, things.bait.use, things.bait.name]) assert.ok(!/boar|animal|lure/i.test(line), line);
  assert.equal(boar.bait, 'coconut'); assert.ok(island('x'));
});

test('you can run after it, but you only catch it where it stops, and swings at its back start nothing', () => {
  const gaps = [];
  for (let n = 0; n < 8; n++) {
    const a = life(`chase ${n}`, undefined, {}, { herd: 'boar' }), { p, list, run, core, state, scene } = a, me = list[n % 3];
    p.x = p.z = 999; run(1.5);
    a.go(me.at.x + 2, me.at.z); me.state.health = 2.9; me.flee();
    let most = 0, t = 0;
    const got = run(20, () => {
      const dx = me.at.x - p.x, dz = me.at.z - p.z, far = Math.hypot(dx, dz), go = Math.min(far, tuning.walk.run / 120);
      p.x += dx / far * go; p.z += dz / far * go; p.y = scene.island.floor(p.x, p.z); p.yaw = Math.atan2(-dx, -dz); t += 1 / 120; most = Math.max(most, far);
      if (Math.floor(t * 120) % 40 === 0) core.emit('strike', { x: 1, y: 0 });
      return me.state.flee?.stage !== 'run';
    });
    assert.ok(got, `island ${n}: it is still running`); assert.equal(state.tally.fled, 0); gaps.push(most);
    assert.ok(!core.get('fight').now || me.state.flee === undefined);
  }
  console.log(`# running right behind it, it gets up to ${gaps.map((g) => g.toFixed(0)).join(', ')} m ahead`);
});
