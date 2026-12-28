// The marsh: its pools, its firm ways and its trees, on several islands.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hashText } from '../src/lib/random.js';
import { makeMover } from '../src/animals/mover.js';
import { makeWalker, newPlayer } from '../src/player/walk.js';
import { shoreFrom } from '../src/survive/shore.js';
import { makeScene } from '../src/world/scene.js';
import { loadCode } from '../src/world/zones.js';
import { files, read } from './life.mjs';

const tuning = files['tuning.json'], zones = ['shore', 'meadow', 'jungle', 'marsh'].map((id) => ({ id, ...read(`data/zones/${id}.json`) }));
await loadCode(zones);
const SEEDS = ['perf', '1', '2', '3', 'bot', 'live'], scenes = new Map(SEEDS.map((seed) => [seed, makeScene(hashText(seed), tuning.island, zones, files['data/quest.json'])]));
const each = (check) => { for (const [seed, scene] of scenes) check(scene, scene.island, scene.island.zones.list[3], seed); };
const inside = (zone, test, step = 7) => { for (let x = -420; x <= 420; x += step) for (let z = -420; z <= 420; z += step) if (zone.share(x, z) > 0.98) test(x, z); };

test('it is flat and wide: open water, slow mud and firm ground, and you see which is which', () => each((scene, island, zone, seed) => {
  const { ground } = zone, count = { water: 0, mud: 0, firm: 0, reeds: 0, all: 0 }, low = [], high = [], mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  inside(zone, (x, z) => {
    const depth = island.waterAt(x, z) - island.floor(x, z), mud = island.zones.mud(x, z); count.all++;
    if (depth > 0.02) count.water++; else if (mud > 0.5) count.mud++; else count.firm++;
    if (ground.hidden(x, z) > 0.6) count.reeds++;
    if (depth < 0.02 && zone.share(x, z) > 0.999 && island.pondEdge(x, z) > 26 && Math.hypot(x, z) > 95) { assert.ok(island.floor(x, z) - ground.level < 2, `${seed}: flat, but ${(island.floor(x, z) - ground.level).toFixed(1)} m high at ${x}, ${z}`); const lie = mud > 0.9 ? low : mud < 0.05 && ground.trod(x, z) < 0.05 ? high : null; lie?.push(island.floor(x, z) - ground.level); }
    const slow = island.zones.slow(x, z); assert.ok(slow > 0.5 && slow <= 1.0001 && (slow < 0.8 ? mud > 0.2 || depth > 0 : true), `${seed}: only mud slows you, ${slow}`);
  });
  assert.ok(mean(low) < 0.2 && mean(high) > mean(low) + 0.35, `${seed}: mud lies ${mean(low).toFixed(2)} m above the water, firm ground ${mean(high).toFixed(2)}`);
  const share = (what) => count[what] / count.all, text = `${seed}: ${Object.entries(count).map(([k, n]) => `${k} ${(n / count.all * 100).toFixed(0)}%`).join(', ')}`;
  assert.ok(share('water') > 0.16 && share('water') < 0.4, text); assert.ok(share('mud') > 0.2 && share('mud') < 0.5, text); assert.ok(share('firm') > 0.25, text); assert.ok(share('reeds') > 0.05 && share('reeds') < 0.35, text);
}));

test('trails stay dry and firm, also where they cross water, and nothing solid stands on them', () => each((scene, island, zone, seed) => {
  const { ground } = zone;
  for (const trail of island.trails) for (const { x, z } of trail) {
    if (zone.share(x, z) < 0.5) continue;
    assert.ok(island.waterAt(x, z) - island.floor(x, z) < 0.02, `${seed}: wet at ${x.toFixed(0)}, ${z.toFixed(0)}`); assert.ok(island.zones.mud(x, z) < 0.15, `${seed}: mud on a trail`);
    if (Math.hypot(x - ground.totem.x, z - ground.totem.z) > 5) scene.solids(x, z, 4, (plant, wide) => { const gap = Math.hypot(plant.x - x, plant.z - z) - wide; assert.ok(gap > 0.45, `${seed}: ${plant.kind} ${gap.toFixed(2)} m from the middle of a trail`); });
  }
}));

test('a firm way leads from the beach and from the temple to the totem, and out of every pool', () => each((scene, island, zone, seed) => {
  const { ground } = zone, G = 1.5, key = (i, j) => (i + 2000) * 4096 + j + 2000, { climb, step, radius } = tuning.body, d = ground.door(), goal = { x: ground.totem.x + Math.cos(d) * 3, z: ground.totem.z + Math.sin(d) * 3 };
  const reach = (free, from) => {
    const start = [Math.round(goal.x / G), Math.round(goal.z / G)], seen = new Set([key(...start)]), list = [start], found = from.map(() => false);
    for (let k = 0; k < list.length && found.includes(false); k++) {
      const [i, j] = list[k], x = i * G, z = j * G, y = island.floor(x, z);
      from.forEach((one, n) => { if (Math.hypot(one.x - x, one.z - z) < 3) found[n] = true; });
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const id = key(i + a, j + b), px = x + a * G, pz = z + b * G; if (seen.has(id) || !free(px, pz) || Math.abs(island.floor(px, pz) - y) > G * climb + step) continue; seen.add(id); list.push([i + a, j + b]); }
    }
    return found;
  };
  const open = (x, z) => { let yes = island.inland(x, z) > (island.cliffAt(x, z) < 0.3 ? 2 : 14); if (yes) scene.solids(x, z, 3, (plant, wide) => { if (Math.hypot(plant.x - x, plant.z - z) < wide + radius) yes = false; }); return yes; };
  assert.deepEqual(reach((x, z) => open(x, z) && island.waterAt(x, z) - island.floor(x, z) < 0.25 && island.zones.mud(x, z) < 0.5, [island.start, island.temple.world(0, island.temple.foot + 3)]), [true, true], `${seed}: dry-shod from the beach, from the temple`);
  const pools = []; for (let i = -18; i <= 18; i++) for (let j = -18; j <= 18; j++) { const pool = ground.poolIn(i, j); if (pool) pools.push(pool); }
  assert.ok(pools.length > 35, `${seed}: ${pools.length} pools`);
  const out = reach((x, z) => zone.share(x, z) > 0.4 && open(x, z), pools), shut = pools.filter((_, i) => !out[i]); assert.equal(shut.length, 0, `${seed}: no way out of the pool at ${shut.map((p) => `${p.x.toFixed(0)}, ${p.z.toFixed(0)}`)}`);
}));

test('no pool is alone, each is deep in the middle, and you can drink from its edge', () => each((scene, island, { ground }, seed) => {
  let ok = 0, n = 0;
  for (let i = -18; i <= 18; i++) for (let j = -18; j <= 18; j++) {
    const pool = ground.poolIn(i, j); if (!pool) continue;
    assert.ok(ground.poolsNear(pool.x, pool.z, pool.radius + 21).length > 1, `${seed}: a pool alone`);
    if (island.pathGap(pool.x, pool.z) > 4) assert.ok(island.waterAt(pool.x, pool.z) - island.floor(pool.x, pool.z) > 1.5, `${seed}: deep enough to dive`);
    for (const w of [0, 1.6, 3.1, 4.7]) { const x = pool.x + Math.cos(w) * (pool.radius + 2), z = pool.z + Math.sin(w) * (pool.radius + 2), gap = island.fresh(x, z); if (gap < 0.6 || gap > 2.6) continue; n++; const to = shoreFrom(scene, tuning.body, { x, z }, tuning.survive.drink.edge); if (to && island.fresh(to.x, to.z) < tuning.survive.drink.edge + 0.1) ok++; }
  }
  assert.ok(n > 60 && ok / n > 0.9, `${seed}: ${ok} of ${n} places to drink`);
  const dens = Array.from({ length: 6 }, (_, k) => ground.den(k)); assert.equal(new Set(dens).size, 6); for (const den of dens) assert.ok(ground.poolsNear(den.x, den.z, 26).length > 2, `${seed}: others close by`);
  for (const { x, z } of dens.slice(1, 4)) assert.ok(Math.hypot(x, z) < 160, `${seed}: a toad ${Math.hypot(x, z).toFixed(0)} m from the temple`); // the quest needs three
}));

test('mud slows you and water too, but what makes you wade well makes up for both', () => {
  const scene = scenes.get('1'), { island } = scene, { ground } = island.zones.list[3], walker = makeWalker(scene, () => tuning), run = (at, effect) => {
    const p = { ...newPlayer(island), ...at, y: island.floor(at.x, at.z), effect }; p.vx = p.vz = 0;
    for (let i = 0; i < 90; i++) walker.step(p, 1 / 120, { x: 0, z: -1 }, null);
    return Math.hypot(p.x - at.x, p.z - at.z);
  };
  let mud = null, firm = null, wide = null;
  inside(island.zones.list[3], (x, z) => { const all = (test) => [0, 1, 2, 3, 4, 5].every((i) => test(x, z - i)) && !ground.stilts().at(x, z).length; let clear = true; scene.solids(x, z - 2, 6, () => { clear = false; }); if (!clear) return; if (!mud && all((a, b) => island.zones.mud(a, b) > 0.95 && ground.spot(a, b).edge > 0.6)) mud = { x, z, yaw: 0 }; if (!firm && all((a, b) => island.zones.mud(a, b) < 0.02 && ground.spot(a, b).edge > 1)) firm = { x, z, yaw: 0 }; if (!wide && all((a, b) => ground.spot(a, b).edge < -5)) wide = { x, z, yaw: 0 }; }, 3);
  const [a, b, c] = [run(firm, null), run(mud, null), run(wide, null)], wades = { wades: true };
  assert.ok(b < a * 0.7 && b > a * 0.4, `mud: ${b.toFixed(1)} m instead of ${a.toFixed(1)}`); assert.ok(c < a * 0.7, `swimming: ${c.toFixed(1)}`);
  assert.ok(run(mud, wades) > a * 0.9 && run(wide, wades) > a * 0.8, 'waders');
});

test('from its trails you see the top of the temple almost everywhere', () => {
  let open = 0, all = 0;
  each((scene, island, zone) => {
    for (const trail of island.trails) for (const { x, z } of trail) {
      if (zone.share(x, z) < 0.95) continue; all++;
      const r = Math.hypot(x, z), eyes = island.floor(x, z) + 1.6, top = 48, ux = -x / r, uz = -z / r; let sees = true;
      for (let t = 1; t < r - 30 && sees; t += 1.5) { const y = eyes + (top - eyes) * t / r; if (y > island.floor(x, z) + 26) break; scene.near(x + ux * t, z + uz * t, 6, (plant) => { const far = Math.hypot(plant.x - x - ux * t, plant.z - z - uz * t); if (plant.kind === 'stilt' ? (y > plant.y + 7 * plant.size && y < plant.y + 13 * plant.size && far < 2.4) || (y > plant.y + 3 && far < 0.5) : plant.kind === 'reedbed' && y < plant.y + 1.7 * plant.size && far < 0.4) sees = false; }); }
      if (sees) open++;
    }
  });
  assert.ok(open / all > 0.6, `${open} of ${all} places on trails`);
});

test('land animals keep to the land', () => each((scene, island, zone, seed) => {
  const mover = makeMover(scene), { ground } = zone;
  for (let n = 0; n < 6; n++) { const { x, z } = ground.den(n); assert.equal(mover.free(x, z), false); const at = mover.spot(x, z, 0.6, 'land', 3); assert.ok(island.zones.wet(at.x, at.z) > 0.2, seed); }
}));
