// Paints what the coast has besides sand: sea cliffs, the pools the tide leaves on rocky shelves, and the bank of white mist far
// out. The ground of the shelves is in land.js, with all other ground.
import { clamp, mixColour, smooth } from '../lib/math.js';
import { TIDE } from './island.js';
import { cellKeys, spread } from './land.js';

const LONG = 24; // metres of coast in one piece of cliff

// A cliff is painted by its face, along the coast and up, not from above like other ground: seen from above a wall has no room
// for strokes. It is broken into blocks: each has a light of its own, a bright upper edge and a dark joint below.
export function cliffSource(scene, tiers) {
  const { island, paletteAt } = scene, pieces = [];
  /** @type {any[] | null} */ let from = null; let long = 0, before = null;
  for (const at of island.shoreline(1)) {
    const on = island.cliffAt(at.x, at.z) > 0.25;
    if (on && !from) { from = []; long = 0; pieces.push(from); }
    if (on) { long += before ? Math.hypot(at.x - before.x, at.z - before.z) : 0; from.push({ ...at, long, part: Math.floor(long / LONG) }); } else from = null;
    before = on ? at : null;
  }
  const keys = pieces.flatMap((cliff, i) => Array.from({ length: Math.ceil((cliff.at(-1).long + 1) / LONG) }, (_, j) => { const mine = cliff.filter((at) => at.part === j), middle = mine[mine.length >> 1]; return mine.length > 1 ? { key: `${i}/${j}`, i, j, x: middle.x, z: middle.z, mine } : null; }).filter(Boolean));
  const byKey = new Map(keys.map((key) => [key.key, key]));
  return {
    name: 'cliff',
    tiers: tiers.map((tier) => ({ ...tier, keys: (x, z, radius) => keys.filter((key) => Math.hypot(key.x - x, key.z - z) < radius + LONG).map(({ mine, ...key }) => key) })),
    paint(brush, tierAt, { key, i }) {
      const { mine, x: ox, z: oz } = byKey.get(key), tier = tiers[tierAt], { stroke: size, cover } = tier, { random } = brush, { sun, fine, patchNoise } = island, c = paletteAt(ox, oz), detail = size < 0.6;
      const first = mine[0].long, span = mine.at(-1).long - first + 1, wide = size * 0.5;
      // The shape of the wall, once for every metre along it: how far inland it reaches each height.
      const DEPTHS = 44, columns = mine.map((at) => { const l = Math.hypot(at.x, at.z), ux = -at.x / l, uz = -at.z / l, list = new Float32Array(DEPTHS); for (let k = 0; k < DEPTHS; k++) { const d = k * 0.6 - 3; list[k] = island.height(at.x + ux * d, at.z + uz * d); } return { at, ux, uz, list, top: Math.max(...list) }; });
      const wall = (along, h) => {
        const one = columns[Math.min(columns.length - 1, Math.max(0, Math.round(along / span * (columns.length - 1))))]; let k = 1; while (k < DEPTHS - 1 && one.list[k] < h) k++;
        const d = (k - 1 + clamp((h - one.list[k - 1]) / Math.max(0.01, one.list[k] - one.list[k - 1]))) * 0.6 - 3;
        return { x: one.at.x + one.ux * d, z: one.at.z + one.uz * d, ux: one.ux, uz: one.uz, top: one.top };
      };
      const high = Math.max(...columns.map(({ top }) => top)) + 1, n = Math.round(cover * span * high / (size * wide)), a0 = random(), b0 = random();
      for (let q = 0; q < n; q++) {
        const along = ((a0 + q * 0.7548776662466927) % 1) * span, h = ((b0 + q * 0.5698402909980532) % 1) * high - 0.8, at = wall(along, h);
        if (h > at.top - 0.15) continue;
        const { x, z } = at, g = island.normal(x, z, Math.max(0.8, size * 0.4)), steep = Math.hypot(g.x, g.z) || 1;
        // Blocks: rows of about 2.4 m, shifted against each other, each block turned and set back a little.
        const s = first + along + i * 71, row = Math.floor((h + 0.7 * fine(s * 0.13, h * 0.2)) / 2.4), block = Math.floor((s + 2.9 * row * row % 7 + 0.9 * fine(s * 0.3, row * 3)) / 4.2), low = (h + 0.7 * fine(s * 0.13, h * 0.2)) / 2.4 - row;
        const own = fine(block * 3.7 + 0.5, row * 5.3 + 0.5), turned = 0.75 * fine(block * 7.1 + 9, row * 2.9 + 4), cs = Math.cos(turned), sn = Math.sin(turned), out = 0.35 + 0.5 * own;
        const nx = (g.x / steep * cs - g.z / steep * sn), nz = (g.x / steep * sn + g.z / steep * cs), ny = 0.22 + 0.25 * Math.max(0, own), l = Math.hypot(nx, ny, nz), N = [nx / l, ny / l, nz / l];
        const lit = N[0] * sun.x + N[1] * sun.y + N[2] * sun.z, wet = 1 - smooth(0.2, 1.9, h + fine(s * 0.4, 3)), rim = smooth(at.top - 2.2, at.top - 0.4, h + fine(s * 0.6, 7) * 0.7);
        let light = clamp(0.42 + lit * 0.62 + own * 0.22 + fine(s * 0.5, h * 0.9) * 0.16), tone, flat = random() < 0.4;
        const edge = !tierAt ? 0 : low > 0.86 ? 0.34 : low < 0.1 ? -0.4 : 0; if (edge) { light = clamp(light + edge); flat = true; }
        tone = light > 0.5 ? mixColour(c.rock, c.rockSun, (light - 0.5) * 2) : mixColour(mixColour(c.rockShade, c.shadow, 0.3), c.rock, light * 2);
        tone = mixColour(tone, mixColour(c.rockDeep ?? c.shadowGreen, c.moss, 0.25 + 0.3 * random()), wet * 0.6);
        // Grass hangs over the edge, and grows where the wall has a ledge.
        const green = Math.max(rim * 0.9, patchNoise(s * 0.09 + 5, h * 0.22) > 0.42 && low > 0.6 ? 0.75 : 0);
        const X = x - ox + N[0] * out, Y = h, Z = z - oz + N[2] * out;
        if (random() < green && size < 4) {
          brush.colour(mixColour(random() < 0.5 ? c.grass : c.grassDeep, c.grassSun, random() * 0.5 * clamp(light + 0.3))).shift(random.bell() * 0.04, 0.01);
          brush.stroke(X + N[0] * 0.15, Y, Z + N[2] * 0.15, random.bell() * 0.25, -1, random.bell() * 0.25, ...N, size * (0.7 + 0.5 * random()), wide * 0.62, 1.35, random.bell() * size * 0.12); continue;
        }
        brush.colour(tone).shift(random.bell() * 0.035, random.bell() * 0.014);
        if (detail && random() < 0.5) { brush.shift(random() < 0.5 ? -0.16 : 0.12); brush.stroke(X + N[0] * 0.05, Y, Z + N[2] * 0.05, -N[2] + random.bell(), random.bell() * 1.4, N[0], ...N, size * 1.4, size * 0.09, 1.1, random.bell() * 0.08); continue; } // cracks and scratches
        if (flat) brush.stroke(X, Y, Z, -N[2], random.bell() * 0.12, N[0], ...N, size * (0.9 + 0.4 * random()), wide * (edge ? 0.55 : 1), 1.6);
        else { const tall = size * (0.8 + 0.4 * random()); brush.stroke(X, Math.min(Y, at.top - tall * 0.42), Z, random.bell() * 0.25, -1, random.bell() * 0.25, ...N, tall, wide * 1.15, 1.65); } // never over the edge
      }
      // Surf at its foot.
      if (size < 4) for (let q = 0; q < span * (detail ? 2.2 : 1.2); q++) { const at = wall(random() * span, 0.02), out = 0.5 + random() * random() * 2.6; brush.colour(mixColour(c.seaShallow, c.foam, 0.5 + 0.5 * random())); brush.stroke(at.x - ox - at.ux * out, 0.06, at.z - oz - at.uz * out, at.uz + random.bell() * 0.4, 0, -at.ux + random.bell() * 0.4, 0, 1, 0, 0.9 + random() * 1.3, 0.16 + 0.3 * random(), 1.05, random.bell() * 0.2); }
      return { x: ox, y: 0, z: oz };
    },
  };
}

// The water in the tide pools: so clear that you see the rock below, dark at the rim and with bits of sky on it.
export function tideSource(scene, tiers) {
  const { island, paletteAt } = scene, keys = island.shelves.map((shelf, i) => ({ key: `${i}`, i, j: 0, x: shelf.x, z: shelf.z }));
  return {
    name: 'tide',
    tiers: tiers.map((tier) => ({ ...tier, water: true, keys: (x, z, radius) => keys.filter((key) => Math.hypot(x - key.x, z - key.z) < radius + 20) })),
    paint(brush, tier, { i }) {
      const shelf = island.shelves[i], c = paletteAt(shelf.x, shelf.z), { stroke: size, cover } = tiers[tier], { random } = brush, { right } = island;
      for (const pool of shelf.pools) {
        const span = pool.radius * 2.8;
        spread(brush, span, Math.round(cover * span * span / (size * size * 0.3)), (px, pz) => {
          const x = pool.x + px - span / 2, z = pool.z + pz - span / 2, p = island.tideEdge(x, z);
          if (p > -0.02 - size * 0.06 || p < -9 || Math.hypot(x - pool.x, z - pool.z) > pool.radius * 1.35) return;
          const ripple = island.fine(x * 0.9, z * 1.6);
          let tone = mixColour(c.seaShallow, c.sea, clamp(0.15 + ripple * 0.5 + smooth(0, 2, -p) * 0.5)); if (random() < 0.16) tone = mixColour(tone, c.foam, 0.75); else if (p > -0.35) tone = mixColour(tone, c.seaDeep, 0.4);
          const lean = random.bell() * 0.3;
          brush.colour(tone).shift(random.bell() * 0.02).stroke(x - shelf.x, 0, z - shelf.z, right.x + lean, 0, right.z + lean, 0, 1, 0, size * (0.7 + 0.6 * random()), size * 0.3, tier ? 0.62 : 0.95);
        });
      }
      return { x: shelf.x, y: TIDE, z: shelf.z };
    },
  };
}

// White mist lies on the water all round the island, and drifts along slowly. Whoever swims into it comes back (walk.js).
export function mistSource(scene, { cell, from, to, tall, ...tier }) {
  const { island } = scene;
  return {
    name: 'mist',
    tiers: [{ ...tier, keys: cellKeys(cell, (x, z, r) => { const d = -island.inland(x, z); return d > from - r && d < to + r; }) }],
    paint(brush, _tier, { i, j, x: ox, z: oz }) {
      const { random } = brush, l = Math.hypot(ox, oz), ux = ox / l, uz = oz / l;
      for (let q = 0; q < cell * cell / 150; q++) {
        const x = (i + random()) * cell, z = (j + random()) * cell, d = -island.inland(x, z); if (d < from || d > to) continue;
        const deep = (d - from) / (to - from), long = 26 + 34 * random(), high = tall * (0.25 + 0.75 * random()) * (0.45 + 0.55 * deep);
        brush.colour([0.96, 0.975, 0.965]).shift(random.bell() * 0.012, random.bell() * 0.006);
        brush.stroke(x - ox, high * 0.42 - 0.6, z - oz, -uz, 0.02 * random.bell(), ux, -ux, 0.12, -uz, long, high * 1.25, 0.75 + 0.5 * deep, 0, 1.5 * random());
      }
      return { x: ox, y: 0, z: oz, flow: { way: [-uz * 46, 0, ux * 46], speed: 1 / 95 } };
    },
  };
}
