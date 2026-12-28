// The jungle: its streams, its paths and its trees, on several islands.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hashText } from '../src/lib/random.js';
import { makeMover } from '../src/animals/mover.js';
import { shoreFrom } from '../src/survive/shore.js';
import { makeScene } from '../src/world/scene.js';
import { loadCode } from '../src/world/zones.js';
import { files, read } from './life.mjs';

const tuning = files['tuning.json'], spec = { id: 'jungle', ...read('data/zones/jungle.json') };
await loadCode([spec]);
const SEEDS = ['perf', '1', '2', '3', 'bot', 'live'], ZONES = [{ id: 'shore', ...files['data/zones/shore.json'] }, { id: 'meadow', ...files['data/zones/meadow.json'] }, spec];
const scenes = new Map(SEEDS.map((seed) => [seed, makeScene(hashText(seed), tuning.island, ZONES, files['data/quest.json'])]));
const each = (check) => { for (const [seed, scene] of scenes) check(scene, scene.island, scene.island.zones.list[2], seed); };

test('streams run downhill from the falls and from springs to the sea', () => each((scene, island, { ground }, seed) => {
  assert.ok(ground.streams.length >= 2, `${seed}: ${ground.streams.length} streams`);
  for (const [n, list] of ground.streams.entries()) {
    for (let i = 1; i < list.length; i++) assert.ok(list[i].low <= list[i - 1].low + 1e-9, `${seed}: water never runs up`);
    const end = list.at(-1), joins = ground.streams.some((other, k) => k !== n && other.some((p) => Math.hypot(p.x - end.x, p.z - end.z) < 5));
    assert.ok(joins || island.inland(end.x, end.z) < 0, `${seed}: stream ${n} ends ${island.inland(end.x, end.z).toFixed(0)} m before the sea`);
    for (const { x, z } of list) if (island.inland(x, z) > 14 && ground.poolEdge(x, z) > 1) { const deep = island.waterAt(x, z) - island.floor(x, z); assert.ok(deep < 0.75, `${seed}: you can wade through it, ${deep.toFixed(2)} m`); assert.ok(deep > 0.02 || island.pathGap(x, z) < 1.6, `${seed}: it is dry, ${deep.toFixed(2)} m`); }
  }
}));

test('you can drink from streams and from the pool under the falls', () => each((scene, island, { ground }, seed) => {
  let ok = 0, n = 0;
  for (const at of [ground.poolAt, ...ground.streams.flatMap((list) => list.filter((_, i) => i % 6 === 3))]) {
    if (island.inland(at.x, at.z) < 20) continue;
    for (const w of [0, 1.6, 3.1, 4.7]) {
      const x = at.x + Math.cos(w) * 3.4, z = at.z + Math.sin(w) * 3.4, gap = island.fresh(x, z); if (gap < 0.6 || gap > 2.6 || ground.rise(x, z) > 0) continue;
      n++; const to = shoreFrom(scene, tuning.body, { x, z }, tuning.survive.drink.edge); if (to && island.fresh(to.x, to.z) < tuning.survive.drink.edge + 0.1) ok++;
    }
  }
  assert.ok(n > 10 && ok / n > 0.9, `${seed}: ${ok} of ${n} places`);
}));

test('paths, fords and the place before the totem are clear, and only what is made for it grows in the water', () => each((scene, island, zone, seed) => {
  const { ground } = zone, clear = (x, z, room) => { scene.solids(x, z, 4, (plant, wide) => { const gap = Math.hypot(plant.x - x, plant.z - z) - wide; assert.ok(gap > room, `${seed}: ${plant.kind} stands ${gap.toFixed(2)} m from ${x.toFixed(0)}, ${z.toFixed(0)}`); }); };
  for (const trail of island.trails) for (const { x, z } of trail) if (zone.share(x, z) > 0.5) clear(x, z, 0.35);
  const { x, z } = ground.totem; for (let a = 1.6; a < 5; a += 0.4) clear(x + ground.face.x * a, z + ground.face.z * a, 0.3);
  for (const list of ground.streams) for (const { x: a, z: b } of list) scene.near(a, b, 1, (plant) => { if (plant.kind !== 'step' && plant.rule.solid && Math.hypot(plant.x - a, plant.z - b) < 1) assert.fail(`${seed}: a ${plant.kind} in the stream`); });
}));

test('you can walk from the beach and from the temple to the totem', () => each((scene, island, { ground }, seed) => {
  const G = 1.2, key = (i, j) => (i + 2000) * 4096 + j + 2000, goal = { x: ground.totem.x + ground.face.x * 2.4, z: ground.totem.z + ground.face.z * 2.4 };
  const seen = new Set([key(Math.round(goal.x / G), Math.round(goal.z / G))]), list = [[Math.round(goal.x / G), Math.round(goal.z / G)]], { climb, step, radius } = tuning.body;
  const from = [island.start, island.temple.world(0, island.temple.foot + 3)], found = from.map(() => false);
  const free = (x, z) => { let yes = island.inland(x, z) > 2 && island.cliffAt(x, z) < 0.3 && island.pondEdge(x, z) > -1; if (yes) scene.solids(x, z, 3, (plant, wide) => { if (Math.hypot(plant.x - x, plant.z - z) < wide + radius) yes = false; }); return yes; };
  for (let k = 0; k < list.length && found.includes(false); k++) {
    const [i, j] = list[k], x = i * G, z = j * G, y = island.floor(x, z);
    from.forEach((one, n) => { if (Math.hypot(one.x - x, one.z - z) < 3) found[n] = true; });
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const id = key(i + a, j + b), px = x + a * G, pz = z + b * G; if (seen.has(id) || !free(px, pz) || Math.abs(island.floor(px, pz) - y) > G * climb + step) continue; seen.add(id); list.push([i + a, j + b]); }
  }
  assert.deepEqual(found, [true, true], `${seed}: from the beach, from the temple`);
}));

test('gaps in the trees show the top of the temple often enough to find your way', () => {
  let open = 0, all = 0;
  each((scene, island, zone) => {
    for (const trail of island.trails) for (const { x, z } of trail) {
      if (zone.share(x, z) < 0.95) continue; all++;
      const r = Math.hypot(x, z), eyes = island.floor(x, z) + 1.6, top = 48, ux = -x / r, uz = -z / r; let sees = true;
      for (let t = 1; t < r - 30 && sees; t += 1.5) { const y = eyes + (top - eyes) * t / r; if (y > island.floor(x, z) + 26) break; scene.near(x + ux * t, z + uz * t, 3, (plant) => { if (Math.hypot(plant.x - x - ux * t, plant.z - z - uz * t) < (y < plant.y + 6 ? 0.5 : 2.6) && plant.rule.tall && plant.y + plant.rule.tall * plant.size > y && (plant.rule.crown ? plant.y + plant.rule.tall * plant.size * 0.45 < y : true)) sees = false; }); }
      if (sees) open++;
    }
  });
  assert.ok(open / all > 0.08, `${open} of ${all} places on paths`);
});

test('land animals cross its streams, but not the pool, and never settle in the water', () => each((scene, island, zone, seed) => {
  const mover = makeMover(scene), { ground } = zone; let crossed = 0, tried = 0;
  assert.equal(mover.free(ground.poolAt.x, ground.poolAt.z), false);
  for (const list of ground.streams) for (let i = 4; i < list.length; i += 4) { const { x, z } = list[i]; if (island.inland(x, z) < 14 || zone.share(x, z) < 0.9 || ground.poolEdge(x, z) < 3) continue; tried++; if (mover.free(x, z, 0.4, 'land', 2)) crossed++; const at = mover.spot(x, z, 0.6, 'land', 2); assert.ok(island.zones.wet(at.x, at.z) > 0.2, seed); }
  assert.ok(crossed / tried > 0.7, `${seed}: ${crossed} of ${tried}`);
}));
