import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hashText } from '../src/lib/random.js';
import { toHalf } from '../src/lib/pack.js';
import { modelLayers } from '../src/world/model.js';
import { makeWalker, newPlayer } from '../src/player/walk.js';
import { makeScene } from '../src/world/scene.js';
import { makeStudio } from '../src/world/studio.js';

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const tuning = read('tuning.json'), quest = read('data/quest.json'), zones = read('data/zones.json').map((name) => read(`data/zones/${name}.json`));
const studio = (seed) => makeStudio(hashText(seed), tuning.island, zones, tuning.layers, quest);
const scene = (seed) => makeScene(hashText(seed), tuning.island, zones, quest);
const SEEDS = Array.from({ length: 16 }, (_, i) => `island ${i}`);

// Everything near one place, as one number.
const print = (s, x, z) => {
  let sum = 0;
  const add = (list) => { for (const n of list) sum = (Math.imul(sum, 31) + (n | 0)) | 0; };
  for (const [name, source] of Object.entries(s.sources)) source.tiers.forEach((tier, t) => { for (const key of tier.keys(x, z, 12)) add(s.patch(name, t, key).words); });
  for (const p of s.plants([[Math.floor(x / 16), Math.floor(z / 16)]])) add([p.x * 1000, p.z * 1000, p.yaw * 1000, p.size * 1000]);
  return sum;
};

test('the same seed makes the same island, whatever order places are visited in', () => {
  const a = studio('one'), b = studio('one'), places = [[60, 20], [-40, 70], [10, -90]];
  const forwards = places.map(([x, z]) => print(a, x, z)), backwards = [...places].reverse().map(([x, z]) => print(b, x, z)).reverse();
  assert.deepEqual(forwards, backwards);
  assert.notDeepEqual(forwards, places.map(([x, z]) => print(studio('two'), x, z)));
});

test('every island has a beach to wake on, a knife ahead, a pond in sight and the temple in the middle', () => {
  for (const seed of SEEDS) {
    const { island, plantsIn } = scene(seed), { start, knife, pond, temple } = island, high = island.height(start.x, start.z);
    assert.ok(island.inland(start.x, start.z) > 8 && high > 0.8 && high < 4, `${seed}: starts on a low, dry beach`);
    const ahead = -((knife.x - start.x) * island.out.x + (knife.z - start.z) * island.out.z);
    assert.ok(ahead > 4 && Math.hypot(knife.x - start.x, knife.z - start.z) < 6, `${seed}: the knife is straight ahead`);
    assert.ok(Math.hypot(pond.x - start.x, pond.z - start.z) < 40, `${seed}: the pond is near`);
    assert.ok(Math.abs(temple.roof + temple.shrineTall - temple.base - 60) < 1, 'the temple is 60 m tall');
    for (let i = -20; i < 20; i++) for (let j = -20; j < 20; j++) for (const p of plantsIn(i, j)) if (p.rule.tall) assert.ok(p.size * 11 < 25, `${seed}: a tree is too tall`);
  }
});

test('the path can be walked from the beach to the temple on every island', () => {
  for (const seed of SEEDS) {
    const s = scene(seed), { island } = s, walker = makeWalker(s, () => tuning), p = newPlayer(island);
    let next = 1, time = 0;
    while (next < island.path.length && time < 60) {
      const goal = island.path[next];
      if (Math.hypot(goal.x - p.x, goal.z - p.z) < 1.2) { next++; continue; }
      p.yaw = Math.atan2(-(goal.x - p.x), -(goal.z - p.z));
      walker.step(p, 1 / 120, { x: 0, z: 1 }, null);
      time += 1 / 120;
    }
    assert.equal(next, island.path.length, `${seed}: stuck at point ${next} of ${island.path.length}`);
    assert.ok(p.depth < 0.3, `${seed}: the path stays dry`);
  }
});

// Runs along a path. Returns the point it got stuck at, or the length of the path, the deepest water on the way and the steepest climb.
const follow = (s, path, seconds) => {
  const { island } = s, walker = makeWalker(s, () => tuning), p = newPlayer(island); let next = 1, time = 0, deep = 0;
  Object.assign(p, { ...path[0], y: island.floor(path[0].x, path[0].z) });
  while (next < path.length && time < seconds) {
    const goal = path[next];
    if (Math.hypot(goal.x - p.x, goal.z - p.z) < 1.2) { next++; continue; }
    p.yaw = Math.atan2(-(goal.x - p.x), -(goal.z - p.z));
    walker.step(p, 1 / 120, { x: 0, z: 1 }, null);
    time += 1 / 120; deep = Math.max(deep, p.depth);
  }
  return { next, time, deep };
};

test('trails lead to water and to the totem, you can run along all of them, and a pond is never far', () => {
  for (const seed of SEEDS) {
    const s = scene(seed), { island, totems } = s;
    for (const trail of island.trails) {
      const { next, deep } = follow(s, trail, 200), far = trail.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - trail[i].x, p.z - trail[i].z), 0);
      assert.equal(next, trail.length, `${seed}: stuck at point ${next} of ${trail.length}, ${JSON.stringify(trail[next])}`); assert.ok(deep < 0.3, `${seed}: a trail under water, ${deep}`); assert.ok(far < 400);
    }
    for (const pool of island.pools) assert.ok(island.trails.some((trail) => trail.some((p) => Math.hypot(p.x - pool.x, p.z - pool.z) < pool.radius + 8)), `${seed}: no trail leads to a pond`);
    for (const totem of totems) assert.ok(island.trails.some((trail) => trail.some((p) => Math.hypot(p.x - totem.x, p.z - totem.z) < 12)), `${seed}: no trail leads to the totem`);
    for (let x = -470; x < 470; x += 15) for (let z = -470; z < 470; z += 15) if (island.inland(x, z) > 0) { let near = 1e9; for (const pool of island.pools) near = Math.min(near, Math.hypot(pool.x - x, pool.z - z) - pool.radius); assert.ok(near < 150, `${seed}: ${near} m to the next pond`); }
  }
});

test('only small plants, which show near you, leave solid things and shade alone', () => {
  for (const zone of zones) for (const rule of zone.plants) assert.ok(!rule.near || (!rule.solid && !rule.shade), `${zone.name}: ${rule.kind}`);
});

test('walls stop you, and you can always walk away from them', () => {
  const s = scene('walls'), { island } = s, walker = makeWalker(s, () => tuning);
  for (let k = 0; k < 24; k++) {
    const p = newPlayer(island), a = k / 24 * Math.PI * 2;
    // Run at the temple from every side.
    p.x = Math.cos(a) * 62; p.z = Math.sin(a) * 62; p.y = island.floor(p.x, p.z); p.yaw = Math.atan2(p.x, p.z);
    for (let i = 0; i < 1200; i++) walker.step(p, 1 / 120, { x: 0, z: 1 }, null);
    assert.ok(p.y < island.temple.roof + 1, 'nobody ends up on top of the shrine');
    const { x, z } = p;
    p.yaw += Math.PI;
    for (let i = 0; i < 360; i++) walker.step(p, 1 / 120, { x: 0, z: 1 }, null);
    assert.ok(Math.hypot(p.x - x, p.z - z) > 3, `stuck after running in from side ${k}`);
  }
});

test('swimming far out leads into mist and back to the shore', () => {
  const s = scene('mist'), { island } = s, walker = makeWalker(s, () => tuning), p = newPlayer(island);
  p.yaw += Math.PI;
  let whitest = 0;
  for (let i = 0; i < 120 * 60 && !p.turned; i++) { walker.step(p, 1 / 120, { x: 0, z: 1 }, null); whitest = Math.max(whitest, p.veil); }
  assert.equal(p.turned, 1);
  assert.ok(whitest >= 1, 'it is all white when you are turned round');
  const before = island.inland(p.x, p.z);
  for (let i = 0; i < 240; i++) walker.step(p, 1 / 120, { x: 0, z: 1 }, null);
  assert.ok(island.inland(p.x, p.z) > before + 2, 'swimming on now leads to the shore');
});

test('a dodge is a quick step to the side, or back when no direction is given', () => {
  const s = scene('dodge'), { island } = s, walker = makeWalker(s, () => tuning);
  for (const [way, right, ahead] of [[{ x: 1, z: 0 }, 1, 0], [{ x: -1, z: 0 }, -1, 0], [{ x: 0, z: 0 }, 0, -1]]) {
    const p = newPlayer(island), { x, z } = p, cos = Math.cos(p.yaw), sin = Math.sin(p.yaw);
    assert.equal(walker.step(p, 1 / 120, { x: 0, z: 0 }, way), true);
    for (let i = 0; i < 0.3 * 120; i++) walker.step(p, 1 / 120, { x: 0, z: 0 }, null);
    const dx = p.x - x, dz = p.z - z, toRight = dx * cos - dz * sin, toAhead = -dx * sin - dz * cos;
    assert.ok(toRight * right + toAhead * ahead > 2.2, `moved ${toRight.toFixed(2)} right, ${toAhead.toFixed(2)} ahead`);
  }
});

test('small numbers survive being packed for the graphics card', () => {
  assert.equal(toHalf(1), 0x3c00);
  assert.equal(toHalf(-2), 0xc000);
  assert.equal(toHalf(0), 0);
});

test('a model from a file stands on the ground, 1 m tall, with its largest splats showing from furthest away', () => {
  const splats = Array.from({ length: 800 }, (_, i) => [5 + (i % 7), 10 + i / 100, -3, 0.1 + (i % 50) / 100, 0.1, 0.01, 0, 0, 0, 1, 0.2, 0.6, 0.3, 0.9]);
  const [far, near] = modelLayers(splats);
  assert.deepEqual([far.patch.count, near.patch.count], [500, 300]);
  assert.ok(far.reach > near.reach && far.patch.radius < 2.5);
  const width = (words, i) => words[i * 4 + 3] & 255;
  assert.ok(width(far.patch.words, 0) > width(near.patch.words, 299));
  assert.deepEqual(modelLayers([]), []);
});
