// The totems: one stone pillar of about 4 m in every zone that has one, in a spot you remember. The zone's file says where:
//   "totem": { "around": how far along the coast from where you wake, in radians, away from the pond
//              "inland": metres from the water, "gate": "arch" for a natural arch of rock over it }
// The letter and the notches are cut into the side that faces you when you come from there.
import { clamp, hex, mix, mixColour, smooth } from '../lib/math.js';
import { GLYPHS } from '../quest/glyphs.js';
import { notches } from '../quest/rules.js';

export const TALL = 4.1, LETTER = { wide: 0.78, tall: 1.02, y: 2.05 };
const HALF = (t) => mix(0.56, 0.44, t); // half as wide as this, t from its foot to its top
const ARCH = { half: 3.7, tall: 6.4 };

// The lines of a letter on the front, from the middle of the totem's foot: [across, up], in the order they are cut.
export const letterLines = (letter) => (GLYPHS[letter] ?? []).map((line) => line.map(([x, y]) => [(x - 0.5) * LETTER.wide, LETTER.y + (y - 0.5) * LETTER.tall]));

export function totemsOf(island, zones, word = '') {
  const with_ = zones.filter((zone) => zone.totem), order = notches(island.seed, with_.length);
  return with_.map((zone, i) => {
    const { around, inland, gate } = zone.totem, { out, right, start, side } = island, c = Math.cos(around), s = -side * Math.sin(around), ux = out.x * c + right.x * s, uz = out.z * c + right.z * s;
    const far = island.coast(ux, uz) - inland, x = ux * far, z = uz * far, l = Math.hypot(start.x - x, start.z - z), face = { x: (start.x - x) / l, z: (start.z - z) / l }, across = { x: face.z, z: -face.x };
    const y = Math.min(island.height(x, z), island.height(x + face.x * 0.5, z + face.z * 0.5)) - 0.05;
    const legs = gate === 'arch' ? [-1, 1].map((way) => { const lx = x + across.x * way * ARCH.half, lz = z + across.z * way * ARCH.half; return { x: lx, z: lz, wide: 1.25, y: island.height(lx, lz) }; }) : [];
    return {
      zone: zone.name, x, y, z, face, across, notch: order[i], letter: word[order[i] - 1] ?? '', gate, i,
      solids: [{ x, z, wide: 0.62 }, ...legs], legs,
      // No plants close to it, none tall where they would hide it, and none on the way through the arch.
      clear(px, pz, rule) {
        const dx = px - x, dz = pz - z, d = Math.hypot(dx, dz);
        if (d > 26) return false;
        const ahead = dx * face.x + dz * face.z, wide = Math.abs(dx * across.x + dz * across.z);
        return d < (rule.solid ? 6.5 : 1.3) || (Boolean(rule.tall || rule.solid) && ahead > -2 && wide < 3 + ahead * 0.35) || legs.some((leg) => Math.hypot(px - leg.x, pz - leg.z) < 1.5 + (rule.solid ? 1 : 0));
      },
      // The shade of the arch and the pillar on the ground.
      shade(px, pz) {
        const dx = px - x, dz = pz - z;
        if (dx * dx + dz * dz > 170) return 0;
        const { sun } = island; let dark = 0;
        const under = (at, high, wide) => { const k = high / sun.y, ex = px - at.x + sun.x * k, ez = pz - at.z + sun.z * k; dark = Math.max(dark, 0.85 * (1 - smooth(wide * 0.7, wide * 1.25, Math.hypot(ex, ez)))); };
        for (let h = 0.2; h < TALL; h += 0.7) under({ x, z }, h, 0.6);
        for (const leg of legs) for (let h = 0.2; h < 4; h += 0.9) under(leg, h, 1.25);
        if (legs.length) for (let k = 0; k <= 8; k++) { const a = k / 8 * Math.PI; under({ x: x + across.x * Math.cos(a) * ARCH.half * 0.9, z: z + across.z * Math.cos(a) * ARCH.half * 0.9 }, 4 + Math.sin(a) * 2.6, 1); }
        return dark;
      },
    };
  });
}

export function totemSource(scene, tiers) {
  const { totems, island, palette: c } = scene, { sun, fine } = island;
  const pieces = totems.flatMap((totem) => ['pillar', ...(totem.legs.length ? ['arch'] : [])].map((what, n) => ({ what, i: totem.i, j: n, key: `${totem.i}/${what}`, x: totem.x, z: totem.z })));
  const last = tiers.length - 1; // the light in the letter: only src/quest/scenery.js asks for it
  return {
    name: 'totem',
    tiers: tiers.map((tier, t) => ({ ...tier, keys: (x, z, radius) => (t === last ? [] : pieces.filter((one) => Math.hypot(one.x - x, one.z - z) < radius + 8)) })),
    lightKey: (totem) => ({ ...pieces.find((one) => one.i === totem.i && one.what === 'pillar') }),
    lightTier: last,
    paint(brush, tierAt, { i, what }) {
      const totem = totems[i], { face: f, across: s } = totem, { random } = brush, detail = tierAt === 2, coarse = tierAt === 0;
      const dir = (a, y, o) => [s.x * a + f.x * o, y, s.z * a + f.z * o], at = { x: totem.x, y: totem.y, z: totem.z };
      const stone = (a, y, o, n, more = 0, green = 0) => {
        const w = dir(...n), lit = clamp(0.45 + (w[0] * sun.x + w[1] * sun.y + w[2] * sun.z) * 0.55 + fine((a + o) * 0.9 + i * 9, y * 0.8) * 0.2 + more);
        let tone = lit > 0.5 ? mixColour(c.rock, c.rockSun, (lit - 0.5) * 2) : mixColour(mixColour(c.rockShade, c.shadow, 0.25), c.rock, lit * 2);
        if (green > 0) tone = mixColour(tone, mixColour(c.grassCool, c.moss, lit), green);
        return brush.colour(tone).shift(random.bell() * 0.035, random.bell() * 0.014);
      };

      if (what === 'arch') {
        // A bridge of rock: rounds of strokes along it, each following flat, broken faces.
        const rounds = coarse ? 13 : detail ? 60 : 30, around = coarse ? 7 : detail ? 9 : 13;
        for (let k = 0; k < rounds; k++) {
          const t = (k + 0.5 + (detail ? random.bell() * 0.4 : 0)) / rounds, w = t * Math.PI, foot = Math.abs(Math.cos(w)) ** 3, leg = totem.legs[w < Math.PI / 2 ? 1 : 0], ground = (leg.y - totem.y) * foot - 0.5 * foot;
          const cx = Math.cos(w) * ARCH.half * (1 + 0.1 * Math.sin(w * 2)), cy = ground + Math.sin(w) ** 0.72 * (ARCH.tall - 0.7), tx = -Math.sin(w), ty = Math.cos(w) * 1.3, tl = Math.hypot(tx, ty), thick = mix(0.85, 1.4, Math.abs(Math.cos(w)) ** 1.5);
          for (let q = 0; q < around; q++) {
            if (detail && random() < 0.35) continue;
            const v = (q + (k % 2) * 0.5) / around * Math.PI * 2, nr = Math.cos(v), nf = Math.sin(v), ra = ty / tl * nr, ry = -tx / tl * nr;
            const lump = 1 + 0.24 * fine(k / rounds * 11 + i * 5, q / around * 4) + 0.16 * fine(cx * 1.4 + nf * 2, cy * 1.3 + nr), r = thick * lump, a = cx + ra * r, y = cy + ry * r, o = nf * r * 0.92;
            const n = [ra + 0.4 * fine(a * 1.1, y * 1.3), ry + 0.12, nf + 0.4 * fine(o * 1.2 + 9, y)], l = Math.hypot(...n), nn = n.map((x) => x / l), up = nn[1];
            const low = 1 - smooth(0.2, 1.1, y), size = coarse ? 1.75 : detail ? 0.42 : 0.86;
            stone(a, y, o, nn, detail ? random.bell() * 0.17 : random.bell() * 0.05, up > 0.45 && random() < 0.6 ? 0.75 : low > 0.5 && random() < 0.5 ? 0.45 : 0);
            const lie = random() < 0.62; // some strokes follow the rock, some the cracks across it
            const d = lie ? dir(tx / tl, ty / tl, random.bell() * 0.3) : dir(-nf * ra, -nf * ry + 0.2, nr);
            brush.stroke(...dir(a, y, o), ...d, ...dir(...nn), size * (0.85 + 0.4 * random()), size * (detail ? 0.22 : 0.72), coarse ? 1.7 : 1.45, detail ? random.bell() * 0.04 : 0);
          }
          if (!coarse && !detail && k % 3 === 0 && Math.sin(w) > 0.5) for (let q = 0; q < 2; q++) { // grass and creepers on its back
            const a = cx + random.bell() * 0.5, y = cy + thick * 1.05, o = random.bell() * 0.6;
            brush.colour(mixColour(c.grass, c.grassDeep, random())).shift(random.bell() * 0.05, 0.01); brush.stroke(...dir(a, y + 0.1, o), 0.1, 1, 0.1, ...dir(0, 0.3, 1), 0.55, 0.5, 1.25);
            brush.colour(mixColour(c.grassSun, c.grassDeep, random())); brush.stroke(...dir(a, y - 0.55, o > 0 ? thick : -thick), random.bell() * 0.2, -1, 0, ...dir(0, 0.1, o > 0 ? 1 : -1), 0.9 + random() * 0.8, 0.22, 1.2, random.bell() * 0.1);
          }
        }
        return at;
      }

      const line = (points, paint) => { for (let k = 1; k < points.length; k++) { const [a0, y0] = points[k - 1], [a1, y1] = points[k], long = Math.hypot(a1 - a0, y1 - y0), parts = Math.max(1, Math.round(long / 0.34)); for (let p = 0; p < parts; p++) paint(mix(a0, a1, (p + 0.5) / parts), mix(y0, y1, (p + 0.5) / parts), (a1 - a0) / long, (y1 - y0) / long, long / parts); } };
      const front = (y) => HALF(clamp(y / TALL)) + 0.012, lines = letterLines(totem.letter), cuts = Array.from({ length: totem.notch }, (_, k) => 1.24 - (k - (totem.notch - 1) / 2) * 0.17);
      if (tierAt === last) { // light runs along the letter, then the notches
        for (const points of lines) line(points, (a, y, da, dy, long) => { brush.colour([1, 0.97, 0.84], 0.04); brush.block(...dir(a, y, front(y) + 0.028), ...dir(da, dy, 0), ...dir(0, 0, 1), long * 1.14, 0.085, 1.9); brush.colour([0.98, 0.93, 0.72]); brush.stroke(...dir(a, y, front(y) + 0.035), ...dir(da, dy, 0), ...dir(0, 0, 1), long * 1.7, 0.34, 0.16); });
        for (const y of cuts) { brush.colour([1, 0.97, 0.84], 0.04); brush.block(...dir(0, y, front(y) + 0.028), ...dir(1, 0, 0), ...dir(0, 0, 1), 0.36, 0.06, 1.9); }
        return at;
      }
      // The pillar: blocks on top of each other, the upper ones a little narrower, each with a rim.
      const blocks = [[-0.3, 0.55, 0.13], [0.55, 1.42, 0], [1.42, 2.68, 0.02], [2.68, 3.3, -0.02], [3.3, 3.62, 0.1], [3.62, TALL, -0.08]];
      const sides = [[[1, 0], [0, 1]], [[1, 0], [0, -1]], [[0, 1], [1, 0]], [[0, 1], [-1, 0]]];
      for (const [y0, y1, more] of blocks) for (const [[ea, eo], [na, no]] of sides) {
        const half = HALF(clamp((y0 + y1) / 2 / TALL)) + more, rows = coarse ? 1 : detail ? 3 : 2, columns = coarse ? 1 : detail ? 4 : 2, high = (y1 - y0) / rows, long = half * 2 / columns;
        for (let r = 0; r < rows; r++) for (let q = 0; q < columns; q++) {
          const y = y0 + high * (r + 0.5), e = -half + long * (q + 0.5), a = ea * e + na * half, o = eo * e + no * half, low = 1 - smooth(0.1, 1, y), n = [na, 0.04, no];
          if (!detail) { stone(a, y, o, n, random.bell() * 0.04 + (r === rows - 1 ? 0.05 : -0.03), low > 0.4 && random() < 0.4 ? 0.45 : 0); brush.block(...dir(a, y, o), ...dir(ea, 0, eo), ...dir(na, 0, no), long * 1.03, high * 1.03, 1.85); continue; }
          if (no > 0.5 && y > 1 && y < 2.68) { if (random() < 0.4) { stone(a, y, o, n, random.bell() * 0.08); brush.stroke(...dir(a, y, o + 0.004), ...dir(ea, random.bell() * 0.2, eo), ...dir(na, 0, no), long * 0.9, 0.12, 0.5); } continue; } // quiet stone around the letter
          stone(a, y, o, n, random.bell() * 0.16, random() < 0.25 + low * 0.5 ? 0.7 : 0); brush.stroke(...dir(a + na * 0.01, y, o + no * 0.01), ...dir(ea, random.bell() * 0.3, eo), ...dir(na, 0, no), long * (0.7 + 0.6 * random()), high * 0.35, 0.95, random.bell() * 0.03);
        }
        // The joint below each block, and the lit edge above it.
        if (coarse) continue;
        const parts = 3; for (let q = 0; q < parts; q++) { const e = -half + half * 2 * (q + 0.5) / parts, a = ea * e + na * (half + 0.012), o = eo * e + no * (half + 0.012); stone(a, y0, o, [na, -0.3, no], -0.32); brush.stroke(...dir(a, y0 + 0.02, o), ...dir(ea, 0, eo), ...dir(na, 0, no), half * 0.8, 0.06, 1.3); stone(a, y1, o, [na, 0.7, no], 0.22); brush.stroke(...dir(a, y1 - 0.04, o), ...dir(ea, 0, eo), ...dir(na, 0, no), half * 0.8, 0.05, 1.2); }
      }
      // Its flat top, the ledges, and the waves of the shore around the narrow band.
      for (const [y, half] of [[TALL, HALF(1) - 0.08], [3.62, HALF(0.9) + 0.1], [0.55, HALF(0.1) + 0.13]]) for (let q = 0; q < 4; q++) { const a = (q % 2 - 0.5) * half, o = (Math.floor(q / 2) - 0.5) * half; stone(a, y, o, [0, 1, 0], 0.12, q === 1 ? 0.6 : 0); brush.block(...dir(a, y, o), ...dir(1, 0, 0), 0, 1, 0, half * 1.05, half * 1.05, 1.8); }
      if (!coarse) for (const [[ea, eo], [na, no]] of sides) for (let q = 0; q < 5; q++) for (const [y, bend] of [[2.86, 0.07], [3.08, -0.07]]) {
        const half = HALF(0.72) - 0.02, e = -half + half * 2 * (q + 0.5) / 5, a = ea * e + na * (half + 0.016), o = eo * e + no * (half + 0.016);
        stone(a, y, o, [na, 0, no], -0.36); brush.stroke(...dir(a, y, o), ...dir(ea, 0, eo), ...dir(na, 0, no), 0.25, 0.055, 1.5, bend); stone(a, y, o, [na, 0.6, no], 0.2); brush.stroke(...dir(a + na * 0.004, y - 0.04, o + no * 0.004), ...dir(ea, 0, eo), ...dir(na, 0, no), 0.23, 0.03, 1.2, bend);
      }
      // The letter and its notches: a deep dark cut, with light on its lower edge.
      const dark = hex('#4a4257');
      for (const points of lines) line(points, (a, y, da, dy, long) => {
        const y2 = front(y);
        if (!detail) { brush.colour(dark).shift(random.bell() * 0.02); brush.block(...dir(a, y, y2 + 0.012), ...dir(da, dy, 0), ...dir(0, 0, 1), long * 1.16, coarse ? 0.17 : 0.125, 1.95); } else { stone(a, y, y2, [0, 0.5, 1], 0.3); const nx = dy > 0 ? dy : -dy, ny = dy > 0 ? -da : da; brush.stroke(...dir(a + (ny > 0 ? -nx : nx) * 0.07, y - Math.abs(ny) * 0.07, y2 + 0.014), ...dir(da, dy, 0), ...dir(0, 0, 1), long * 1.1, 0.028, 1.3); }
      });
      for (const y of cuts) { if (!detail) { brush.colour(dark); brush.block(...dir(0, y, front(y) + 0.012), ...dir(1, 0, 0), ...dir(0, 0, 1), 0.38, coarse ? 0.1 : 0.085, 1.95); } else { stone(0, y, 0.5, [0, 0.5, 1], 0.3); brush.stroke(...dir(0, y - 0.05, front(y) + 0.014), ...dir(1, 0, 0), ...dir(0, 0, 1), 0.38, 0.026, 1.3); } }
      return at;
    },
  };
}
