import test from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../src/lib/random.js';
import { makeWalker, newPlayer } from '../src/player/walk.js';
import { restingPlace } from '../src/survive/ground.js';
import { burning } from '../src/world/fittings.js';
import { BODY } from '../src/world/inside.js';
import { makeScene } from '../src/world/scene.js';
import { makeStudio } from '../src/world/studio.js';
import { island, read, zonesNow } from './life.mjs';

const tuning = read('tuning.json'), quest = read('data/quest.json'), zones = zonesNow;
const four = { ...quest, floors: [1, 2, 3, 4].map(() => quest.floors[0]) }; // the whole temple, as later steps will have it
const open = (inside, yes = true) => { inside.way.open = true; for (const gate of inside.gates) gate.open = yes; };

// Walks a player from place to place, each in the temple's own directions.
function walker(scene) {
  const { inside } = scene, walk = makeWalker(scene, () => tuning), p = newPlayer(scene.island), t = { most: 0 };
  const put = (u, v, room = null) => { const { x, z } = inside.world(u, v); Object.assign(p, { x, z, room, y: room ? inside.floorAt(room, x, z) : scene.island.floor(x, z), vx: 0, vz: 0 }); };
  const to = (u, v, most = 20) => {
    for (let time = 0; time < most; time += 1 / 120) {
      const goal = inside.world(u, v), d = Math.hypot(goal.x - p.x, goal.z - p.z), before = p.y;
      if (d < 0.25) return true;
      p.yaw = Math.atan2(p.x - goal.x, p.z - goal.z);
      walk.step(p, 1 / 120, { x: 0, z: Math.min(1, d) }, null);
      t.most = Math.max(t.most, Math.abs(p.y - before) * 120);
    }
    return false;
  };
  return { p, walk, put, to, t };
}

test('you walk from the land into the temple, down every stair and out again, without a jump', () => {
  for (const [name, data] of /** @type {[string, any][]} */ ([['one floor', quest], ['four floors', four]])) for (const seed of [1, 2, 3]) {
    const scene = makeScene(seed, tuning.island, zones, data), { inside } = scene, { p, put, to, t } = walker(scene);
    // Closed, the door holds you a body's width off, and on both sides of it you don't get into the stone either.
    inside.way.open = false; for (const u of [0, 1.2, -1.2, 2.6, -3]) { put(u, 42); assert.equal(to(u * 0.8, 36, 3), false); const at = inside.local(p.x, p.z); assert.ok(p.room === null && at.v > inside.temple.porch.out + 0.45, `${name}: ${at.v.toFixed(2)} at the closed door`); }
    open(inside); put(0, 42);
    assert.ok(to(0, 36), `${name}: in through the door`); assert.equal(p.room, 'door');
    assert.ok(to(2.4, 29) && p.room === 'hall'); assert.ok(to(1.8, 20) && to(0, 19) && p.room === 'hall', 'round the altar');
    const { spaces } = inside, way = [];
    for (const one of spaces.filter((s) => s.kind === 'stairs')) {
      const down = one.y0 < one.y1, from = down ? one.v1 : one.v0, end = down ? one.v0 : one.v1, dir = down ? -1 : 1;
      assert.ok(to(one.lane * 0.8, from - dir * 2.4) && to(one.lane, from - dir * 1.2), `${name}: to ${one.name}`);
      assert.ok(to(one.lane, (from + end) / 2) && p.room === one.name, `${name}: on ${one.name}`);
      assert.ok(to(one.lane, end + dir * 1.2) && p.room === inside.names[one.k + 1], `${name}: down ${one.name}, in ${p.room}`);
      const room = inside.byName.get(p.room); assert.ok(Math.abs(p.y - room.y0) < 0.05);
      way.push([one.lane, end + dir * 1.2], [one.lane, (from + end) / 2], [one.lane, from - dir * 1.2], [one.lane * 0.8, from - dir * 2.4]);
      const wall = inside.spots.walls.find((w) => w.room === p.room);
      if (wall) assert.ok(to(0, wall.v + wall.face * 3) && Math.abs(inside.local(p.x, p.z).v - wall.v) < 3.4, 'up to the writing');
    }
    assert.equal(p.room, 'machine'); assert.ok(t.most < 6, `up and down at most ${t.most.toFixed(1)} m/s`);
    for (let i = way.length - 4; i >= 0; i -= 4) for (const [u, v] of way.slice(i, i + 4)) assert.ok(to(u, v), `${name}: back up`);
    assert.equal(p.room, 'hall'); assert.ok(to(-2.2, 20) && to(-2, 29) && to(0, 34) && to(0, 41)); assert.equal(p.room, null);
    assert.ok(Math.abs(p.y - scene.island.floor(p.x, p.z)) < 0.05);
  }
});

test('closed slabs hold, and nobody ever ends up in a wall or gets stuck', () => {
  const scene = island('inside'), { inside } = scene, random = rng(4), { p, walk, put, to } = walker(scene);
  open(inside, false); put(0, 19, 'hall'); assert.equal(to(0, 12, 4), false); assert.equal(p.room, 'hall');
  for (const all of [false, true]) {
    open(inside, all);
    for (let n = 0; n < 60; n++) {
      const room = all ? random.pick(inside.names) : 'hall', one = inside.byName.get(room);
      let u, v; do { u = random.range(one.u0, one.u1); v = random.range(one.v0, one.v1); } while (!inside.stand(u, v, one.y0));
      put(u, v, room);
      for (let k = 0; k < 6; k++) {
        p.yaw = random() * 7; const { x, z } = p; let far = 0;
        for (let i = 0; i < 200; i++) {
          walk.step(p, 1 / 120, { x: random.bell() * 0.4, z: 1 }, random() < 0.01 ? { x: 1, z: 0 } : null);
          if (p.room) { const at = inside.local(p.x, p.z); assert.ok(inside.stand(at.u, at.v, inside.floorAt(p.room, p.x, p.z), BODY - 0.01), `in a wall of ${p.room}`); }
          far = Math.max(far, Math.hypot(p.x - x, p.z - z));
        }
        if (far < 0.2) { p.yaw += Math.PI; for (let i = 0; i < 120; i++) walk.step(p, 1 / 120, { x: 0, z: 1 }, null); assert.ok(Math.hypot(p.x - x, p.z - z) > 0.8, `stuck in ${p.room}`); }
      }
    }
  }
});

test('what you drop inside lies on the floor of that room, where you can reach it', () => {
  const scene = island('inside'), { inside } = scene, random = rng(8); open(inside);
  for (let n = 0; n < 400; n++) {
    const space = random.pick(inside.spaces); let u, v, y;
    do { u = random.range(space.u0, space.u1); v = random.range(space.v0, space.v1); y = inside.floorIn(space, v); } while (inside.stand(u, v, y)?.name !== space.name || (space.name === 'door' && v > 38));
    const { x, z } = inside.world(u, v), at = restingPlace(scene, { x, y, z, room: space.name }, random() * 7);
    assert.ok(at.room && inside.has(at.room)); assert.ok(Math.hypot(at.x - x, at.z - z) < 0.9 && Math.abs(at.y - y) < 0.8, `${space.name}: ${at.y - y}`);
    assert.ok(Math.abs(inside.floorAt(at.room, at.x, at.z) - at.y) < 1e-6);
  }
  open(inside, false);
});

test('walls, floors, frames and the altar are solid, end at their edges, and never lie on top of each other', () => {
  const studio = makeStudio(5, tuning.island, zones, tuning.layers, quest), { inside } = studio.scene; let corners = 0;
  for (const name of ['porch', ...inside.spaces.map((space) => space.name)]) {
    const { faces: f, lines: l } = studio.stones(name); assert.deepEqual(f.lit, studio.stones(name).faces.lit); corners += f.position.length / 3;
    assert.ok([f.position, f.normal, f.lit, f.at, f.cell, l.position, l.side].every((list) => list.every(Number.isFinite)), name);
    const at = (i) => { const { u, v } = inside.local(f.position[i * 3], f.position[i * 3 + 2]); return [u, v, f.position[i * 3 + 1]]; }, lanes = new Map();
    const less = (a, b) => a.map((x, k) => x - b[k]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    for (let i = 0; i < f.index.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => at(f.index[i + k])), full = cross(less(b, a), less(c, a)), area = Math.hypot(...full), way = full.map((x) => x / area), d = dot(a, way); assert.ok(area > 1e-6, name);
      const key = way.map((x) => (Math.abs(x) < 0.005 ? 0 : x).toFixed(2)).join(); if (!lanes.has(key)) lanes.set(key, []); lanes.get(key).push({ a, b, c, way, d, mid: a.map((x, k) => (x + b[k] + c[k]) / 3) }); const last = lanes.get(key).at(-1); last.r = Math.max(...[a, b, c].map((p) => Math.hypot(...less(p, last.mid)))) + 1e-6;
    }
    // Two surfaces that face the same way in the same place, less than 4 mm apart, would flicker.
    const inIt = (p, { a, b, c, way }) => [[a, b], [b, c], [c, a]].map(([q, r]) => dot(cross(less(r, q), less(p, q)), way)).every((x, _, all) => x * Math.sign(all[0]) > 1e-4); let twice = null;
    for (const list of lanes.values()) { list.sort((a, b) => a.d - b.d); list.forEach((one, i) => { for (let k = i + 1; k < list.length && list[k].d - one.d < 0.004; k++) { const far = Math.hypot(list[k].mid[0] - one.mid[0], list[k].mid[1] - one.mid[1], list[k].mid[2] - one.mid[2]); if ((far < one.r && inIt(list[k].mid, one)) || (far < list[k].r && inIt(one.mid, list[k]))) twice ??= one; } }); }
    assert.equal(twice, null, `${name}: two surfaces in one place, at ${twice?.mid.map((x) => x.toFixed(2))}, facing ${twice?.way.map((x) => x.toFixed(1))}`);
    // The way in ends at the threshold.
    if (name === 'door') for (let i = 0; i < f.position.length / 3; i++) assert.ok(at(i)[1] < inside.temple.porch.out + 0.001, 'the floor stops at the threshold');
  }
  console.log(`# corners of all painted stone: ${corners}`);
});

// Flashing light can harm. Whatever the clock says, the tube never flashes more than three times within a second.
test('the tube on floor 3 burns most of the time, stutters now and then, and never flashes more than three times in a second', () => {
  const flashes = []; let down = false, before = 1, lit = 0, least = 1; const n = 3600 * 60;
  for (let i = 0; i < n; i++) { const now = burning(i / 60); assert.ok(now >= 0 && now <= 1); lit += now / n; least = Math.min(least, now); if (now < before - 0.005 && !down) { down = true; flashes.push(i / 60); } else if (now > before + 0.005) down = false; before = now; }
  const most = flashes.reduce((most, at, i) => { let k = i; while (k < flashes.length && flashes[k] - at < 1) k++; return Math.max(most, k - i); }, 0);
  assert.ok(most <= 3, `${most} flashes within a second`); assert.ok(lit > 0.8 && least < 0.1 && flashes.length > 600, `${lit.toFixed(2)} ${least.toFixed(2)} ${flashes.length}`); assert.equal(burning(77.7), burning(77.7));
  console.log(`# the tube in an hour: ${flashes.length} flashes, at most ${most} within a second, ${(lit * 100).toFixed(0)}% as bright as it could be`);
});

test('the rooms are painted the same every time, within a budget, and only what you can see is asked for', () => {
  const studio = makeStudio(5, tuning.island, zones, tuning.layers, quest), { chamber } = studio.sources, { inside } = studio.scene; let all = 0;
  assert.equal(chamber.tiers[0].keys(0, 0, 1e4, null).length, 0, 'nothing for the beach');
  for (const room of inside.spaces) {
    let splats = 0;
    chamber.tiers.forEach((tier, t) => { for (const key of tier.keys(0, 0, 1e4, new Set([room.name]))) { structuredClone(key); const { count, words, at } = studio.patch('chamber', t, key); splats += count; assert.ok(Number.isFinite(at.x + at.y + at.z)); assert.ok(words.every((w) => Number.isInteger(w))); } });
    all += splats; assert.ok(splats < 130000, `${room.name}: ${splats}`);
  }
  console.log(`# splats for all rooms: ${all}`);
  const key = chamber.tiers[0].keys(0, 0, 1e4, new Set(['hall']))[0], again = makeStudio(5, tuning.island, zones, tuning.layers, quest);
  assert.deepEqual(studio.patch('chamber', 0, key).words, again.patch('chamber', 0, key).words);
  assert.ok(!inside.sees('hall').has('floor 1')); open(inside); assert.ok(inside.sees('hall').has('floor 1') && !inside.sees('hall').has('machine')); open(inside, false);
});

test('every island has its totem on the shore, on dry even ground, away from cliffs and free of plants', () => {
  for (let n = 0; n < 24; n++) {
    const scene = makeScene(n * 77 + 1, tuning.island, zones, quest), { totems, island: land } = scene, [totem] = totems, d = land.inland(totem.x, totem.z), far = Math.hypot(totem.x - land.start.x, totem.z - land.start.z);
    assert.ok(d > 8 && d < 14 && totem.y > 0.8, `${d} from the water, ${totem.y} high`); assert.deepEqual(totems.map((one) => one.notch).sort(), totems.map((_, i) => i + 1)); for (const one of totems) assert.equal(one.letter, quest.word[one.notch - 1]);
    assert.ok(far > 50 && far < 110, `${far} m from the start`); assert.ok(land.cliffAt(totem.x, totem.z) < 0.1);
    scene.near(totem.x, totem.z, 6, (plant) => { if (plant.rule.solid) assert.ok(Math.hypot(plant.x - totem.x, plant.z - totem.z) > 4, `${plant.kind} in the way`); });
    // You can stand before it and touch it.
    const walk = makeWalker(scene, () => tuning), p = newPlayer(land); p.x = totem.x + totem.face.x * 9; p.z = totem.z + totem.face.z * 9; p.y = land.floor(p.x, p.z); p.yaw = Math.atan2(p.x - totem.x, p.z - totem.z);
    for (let i = 0; i < 600; i++) walk.step(p, 1 / 120, { x: 0, z: 1 }, null);
    assert.ok(Math.hypot(p.x - totem.x, p.z - totem.z) < 1.3, `island ${n}: ${Math.hypot(p.x - totem.x, p.z - totem.z)} away`);
  }
});
