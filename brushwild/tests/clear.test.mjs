// Food can be seen and reached: nothing solid stands in it, as wide as that thing is painted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hash, hashText, rng } from '../src/lib/random.js';
import { Brush } from '../src/world/brush.js';
import { PLANTS } from '../src/world/plants.js';
import { makeScene } from '../src/world/scene.js';
import { loadCode } from '../src/world/zones.js';
import { files, read, zonesNow } from './life.mjs';

const foods = files['data/foods.json'], tuning = files['tuning.json'], quest = files['data/quest.json'], span = Math.hypot;
const zones = zonesNow.some(({ id }) => id === 'marsh') ? zonesNow : [...zonesNow, { id: 'marsh', ...read('data/zones/marsh.json') }]; await loadCode(zones);
const scene = (seed) => makeScene(hashText(seed), tuning.island, zones, quest);

test('every solid plant and rock says how wide it is painted, up to the height of your eyes', () => {
  // Where the strokes end that are painted between the ground and 1.8 m.
  const ends = (paint, variant) => {
    const list = [];
    class Ruler extends Brush {
      splat(x, y, z, ax, ay, az, ...rest) {
        for (const s of [-1.6, 1.6]) { const long = rest[3] * s, h = y + ay * long; if (h > 0 && h < 1.8) list.push(span(x + ax * long, z + az * long)); }
        super.splat(x, y, z, ax, ay, az, ...rest);
      }
    }
    paint(rng(hash(7, variant)), (n, { skin }) => new (skin ? Brush : Ruler)(rng(hash(8, variant)), n), variant); // the skin lies on the shape and adds nothing to it
    return list.sort((a, b) => a - b);
  };
  const known = new Map(); let n = 0;
  for (const zone of scene('wide').island.zones.list) for (const rule of zone.data.plants) {
    if (!rule.solid) { assert.ok(!rule.wide || rule.food, `${rule.kind} is wide, but not solid`); continue; }
    if (!known.has(rule.kind)) known.set(rule.kind, Math.max(...Array.from({ length: rule.variants ?? 1 }, (_, v) => { const all = ends({ ...PLANTS, ...zone.code.plants }[rule.kind], v); return all[Math.floor(all.length * 0.98)]; })));
    const paint = known.get(rule.kind); n++;
    if (rule.food) { // of these the trunk and the fruit count, and its thin roots or leaves may touch something
      const out = Math.max(...foods[rule.food].grows.at.map(([x, , z]) => span(x, z)));
      assert.ok(rule.wide >= out && rule.wide >= rule.solid, `${zone.id}, ${rule.name ?? rule.kind}: ${rule.wide} m, its fruit hangs ${out.toFixed(2)} m out`);
    } else assert.ok(rule.wide > paint - 0.06 && rule.wide < paint + 0.25, `${zone.id}, ${rule.name ?? rule.kind}: ${rule.wide} m, painted ${paint.toFixed(2)} m`);
  }
  assert.ok(n > 20);
});

test('no food grows inside a trunk, its roots, a rock or a bush: every food in every zone, on 30 islands', () => {
  const seen = {}; let pairs = 0;
  for (let n = 0; n < 30; n++) {
    const s = scene(`clear ${n}`);
    for (const food of s.foodPlants(foods)) {
      seen[food.of] = (seen[food.of] ?? 0) + 1;
      const fruits = food.high ? [] : food.fruits, own = Math.max(0.25, ...fruits.map((f) => span(f.x - food.x, f.z - food.z)));
      const look = (one) => {
        const gap = span(one.x - food.x, one.z - food.z); if (gap < 1e-6 || !one.rule.wide) return;
        pairs++; const name = `clear ${n}: ${food.id} and ${one.rule.name ?? one.kind} at ${one.x.toFixed(1)}, ${one.z.toFixed(1)}`;
        assert.ok(gap > one.rule.wide * one.size + own, `${name} are ${gap.toFixed(2)} m apart`);
        for (const f of fruits) assert.ok(span(f.x - one.x, f.z - one.z) > one.rule.wide * one.size, `${name}: a fruit is inside it`);
      };
      s.near(food.x, food.z, 7, look, s.tallIn); s.near(food.x, food.z, 7, look, s.lowIn);
      for (const totem of s.totems) for (const one of totem.solids) assert.ok(span(one.x - food.x, one.z - food.z) > one.wide + own, `clear ${n}: ${food.id} stands in a totem`);
    }
  }
  assert.deepEqual(Object.keys(seen).sort(), Object.keys(foods).filter((of) => foods[of].grows).sort(), 'every food was looked at');
  for (const of in seen) assert.ok(seen[of] > 300, `${of}: ${seen[of]}`);
  assert.ok(pairs > 10000);
});
