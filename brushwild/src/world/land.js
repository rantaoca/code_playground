// Paints the ground, the sea and the pond. Each has several layers of strokes, like a watercolour:
// broad washes everywhere, and finer strokes on top that only exist near you.
import { clamp, mix, mixColour, smooth } from '../lib/math.js';
import { PLANT_CELL } from './island.js';

// Where the ground ends above a steep place, a stroke that reaches up that far slides down, or seen from below or behind it would
// stand over the edge like a ghost. Gives the way it slides.
export function underEdge(island, x, y, z, n, up) {
  const l = Math.hypot(n.x, n.z), over = l > 0.3 ? y + l * up - island.height(x - n.x / l * n.y * up, z - n.z / l * n.y * up) : 0, s = Math.max(0, over) / Math.max(l, 0.3);
  return [n.x / (l || 1) * n.y * s, -l * s, n.z / (l || 1) * n.y * s];
}

// Spreads n points evenly over a square cell. Any first part of the list is spread evenly too,
// so leaving out the last strokes thins a layer without leaving holes.
export function spread(brush, cell, n, visit) {
  const a = brush.random(), b = brush.random();
  for (let i = 0; i < n; i++) visit(((a + i * 0.7548776662466927) % 1) * cell, ((b + i * 0.5698402909980532) % 1) * cell, i);
}

// Which cells of a layer there are within a distance. limit(x, z, half) says whether a cell is needed at all.
export const cellKeys = (cell, limit) => (x, z, radius) => {
  const keys = [], reach = radius + cell * 0.71;
  for (let i = Math.floor((x - reach) / cell); i <= (x + reach) / cell; i++) for (let j = Math.floor((z - reach) / cell); j <= (z + reach) / cell; j++) {
    const cx = (i + 0.5) * cell, cz = (j + 0.5) * cell;
    if (Math.hypot(cx - x, cz - z) < reach && limit(cx, cz, cell * 0.71)) keys.push({ key: `${i},${j}`, i, j, x: cx, z: cz });
  }
  return keys;
};

// What the water of a tide pool looks like, by how far its edge is: clear and pale over the rock at the rim, deep in the middle.
export const poolTone = (c, p) => { const deep = smooth(0.2, 2.3, -p); return mixColour(mixColour(c.seaShallow, c.sea, clamp(0.3 + deep * 1.4)), c.seaDeep, clamp(deep * 1.25 - 0.35)); };

const PLAIN = {}; // a zone's file may say "cover": { "grass": 0 to 1, how much of its grass grows, "rock": 0 to 1, how much of it is bare rock }

export function landSource(scene, tiers) {
  const { island, paletteAt, shade } = scene;
  const { temple, zones } = island;
  return {
    name: 'land',
    tiers: tiers.map((t) => ({ ...t, keys: cellKeys(t.cell, (x, z, r) => island.inland(x, z) > -r - 6 && Math.hypot(x, z) > temple.wide * 0.6 - r) })),
    paint(brush, tier, { i, j, x: ox, z: oz }) {
      const { cell, stroke: size, cover, blades } = tiers[tier], width = size * 0.34, normal = { x: 0, y: 1, z: 0 };
      const oy = island.height(ox, oz), random = brush.random, spot = /** @type {any} */ ({});
      spread(brush, cell, Math.round(cover * cell * cell / (size * width)), (px, pz) => {
        const x = i * cell + px, z = j * cell + pz, d = island.inland(x, z);
        if (d < -4.5) return;
        const zone = zones.list[zones.pick(x, z)], c = paletteAt(x, z), { grass: grows = 1, rock: stony = 0 } = zone.data.cover ?? PLAIN;
        const at = temple.local(x, z), wall = Math.max(Math.abs(at.u), Math.abs(at.v));
        if (wall < temple.wide - size * 0.3) return;
        const y = island.height(x, z), n = island.normal(x, z, Math.max(0.35, size * 0.25), normal), slope = 1 - n.y;
        const p = island.pondEdge(x, z);
        if (p < -1.2) return;
        const fine = island.fine(x * 0.35, z * 0.35), broad = island.patchNoise(x * 0.05, z * 0.05), gap = island.pathGap(x, z);
        const cliff = island.cliffAt(x, z), shelf = island.onRock(x, z, d);
        if (cliff > 0.3 && slope > 0.32 && d > -3 && d < 22) return; // the face of a cliff: coast.js
        const dark = size < 6 ? shade(x, z) : 0;
        const light = (n.x * island.sun.x + n.y * island.sun.y + n.z * island.sun.z) - island.sun.y;
        const paved = 1 - smooth(-3, 3.5, wall - temple.foot + fine * 2);
        const near = wall < temple.foot + 12 ? temple.local(x, z) : null, step = near ? (1 - smooth(2, 2.8, Math.abs(near.u) + fine * 0.6)) * (1 - smooth(temple.porch.out + 4, temple.porch.out + 7, near.v + fine)) * smooth(temple.porch.out - 2, temple.porch.out - 1, near.v) : 0; // bare ground before the door
        // A zone may paint its own ground. at: the place, both in the world and in this piece, the way the ground faces (n), the stroke's
        // size and direction, how tall its blades are, how much light and shade falls on it, and how much of it is paved.
        const soil = zone.ground.soil, wet = zones.wet(x, z);
        if (soil && d > 12) {
          const l = slope < 0.004 ? Math.hypot(x, z) || 1 : 1, wob = (random() - 0.5) * 1.3, cw = Math.cos(wob), sw = Math.sin(wob), ax = slope < 0.004 ? -z / l : -n.z, az = slope < 0.004 ? x / l : n.x;
          spot.island = island; spot.x = x; spot.y = y; spot.z = z; spot.X = x - ox; spot.Y = y - oy; spot.Z = z - oz; spot.n = n; spot.slope = slope; spot.size = size; spot.width = width; spot.long = size * (0.8 + 0.45 * random()); spot.blades = blades; spot.light = light; spot.dark = dark; spot.fine = fine; spot.paved = Math.max(paved, step);
          spot.dx = ax * cw - az * sw; spot.dz = ax * sw + az * cw; spot.wet = Math.min(wet, p); spot.gap = gap;
          if (soil(brush, spot, c)) return;
        }
        const path = Math.max(d > 7 ? (1 - smooth(1.05, 1.9, gap + fine * 0.55)) : 0, paved, step);
        const grass = smooth(19, 30, d + cliff * 14 + fine * 6 + broad * 5) * (1 - path) * smooth(0.1, 1.1, Math.min(p, wet) + fine * 0.5) * grows;
        const rocky = Math.max(smooth(0.22, 0.4, slope), cliff * (1 - smooth(5, 9, d + fine * 3)), stony * (1 - path), shelf ? 1 : 0);

        // Strokes on slopes and beaches run level, along the contour.
        let dx = -n.z, dz = n.x;
        if (slope < 0.004) { const l = Math.hypot(x, z) || 1; dx = -z / l; dz = x / l; }
        const wobble = (random() - 0.5) * (d < 12 ? 0.5 : 1.3), cw = Math.cos(wobble), sw = Math.sin(wobble);
        [dx, dz] = [dx * cw - dz * sw, dx * sw + dz * cw];
        const X = x - ox, Y = y - oy, Z = z - oz, long = size * (0.8 + 0.45 * random());

        if (blades && (rocky > 0.4 || random() > grass || path > 0.3)) return;
        if (random() < rocky) {
          let tone = mixColour(light > 0.02 ? c.rockSun : c.rock, c.rockShade, clamp(0.25 - light * 1.6 + fine * 0.3));
          if (shelf) { // a shelf: its fine strokes are in shelf.js, and here lies only what is under them, dark, and the bed of the pools in the colour of their water
            if (size < 1.5) return;
            const edge = island.tideEdge(x, z);
            if (edge < -0.2 && size < 9) tone = poolTone(c, Math.min(edge, -1)); else tone = mixColour(mixColour(c.rockShade, c.rock, clamp(0.4 + fine * 0.6 + light * 2)), c.shadow, size < 3 ? 0.35 : 0.16);
            const short = size < 9 && edge > -0.2 ? clamp((edge + 0.5) / (long * 0.7), 0.3, 1) : 1; // no end of it lies over the water
            brush.colour(tone).shift(random.bell() * 0.03).stroke(X, Y - (size < 3 ? 0.14 : 0.05), Z, dx, 0, dz, n.x, n.y, n.z, long * 0.7 * short, size < 3 ? width * (1 + 0.8 * smooth(1.6, 2.6, edge) * smooth(0.05, 0.015, slope)) : width, 1.4); // wide enough to meet, but not over the water, and not standing up like fins on a slope
            return;
          }
          brush.colour(random() < 0.16 ? mixColour(tone, c.moss, 0.55) : tone).shift(random.bell() * 0.05, random.bell() * 0.02);
          const falls = random() < 0.62, slid = underEdge(island, x, y, z, n, falls ? long * 0.8 : width), a = X + slid[0], b = Y + slid[1], e = Z + slid[2]; // down the face, with some level ledges
          if (falls) brush.stroke(a, b, e, n.x * n.y, -(n.x * n.x + n.z * n.z) - 0.01, n.z * n.y, n.x, n.y, n.z, long * 0.8, width * 1.25, 1.35);
          else brush.stroke(a, b, e, dx, 0, dz, n.x, n.y, n.z, long, width, 1.3);
          return;
        }
        if (random() < grass) {
          const lush = clamp(0.5 + broad * 0.7 + fine * 0.35), mood = random();
          let tone = mixColour(mixColour(c.grassSun, c.grass, clamp(lush * 1.5)), c.grassDeep, clamp((lush - 0.45) * 1.1));
          if (mood < 0.12) tone = mixColour(tone, c.straw, 0.6);
          else if (mood > 0.86) tone = mixColour(tone, c.grassCool, 0.6);
          tone = mixColour(tone, c.shadowGreen, dark * 0.62);
          brush.colour(tone).shift(light * 0.5 + random.bell() * 0.05, random.bell() * 0.025 + 0.01 * (1 - dark));
          if (blades) brush.tuft(X, Y, Z, blades * (0.7 + 0.6 * random()), width, size * 0.5);
          else brush.stroke(X, Y, Z, dx, 0, dz, n.x, n.y, n.z, long, width * 1.15, 1.3);
          return;
        }
        let tone;
        if (path > 0.5 && d > 14) tone = mixColour(c.earth, c.earthShade, clamp(0.3 + fine * 0.7));
        else {
          tone = mixColour(c.sand, c.sandWarm, clamp(0.35 + broad * 0.6 + fine * 0.5));
          tone = mixColour(c.wetSand, tone, smooth(1.2, 6.5, d + fine * 1.2));
          if (d < 1.5) tone = mixColour(tone, c.seaShallow, 0.35);
          if (random() < 0.14) tone = mixColour(tone, c.sandShade, 0.55);
          else if (random() < 0.12 && d > 5) tone = mixColour(tone, c.shell, 0.6);
        }
        if (Math.min(p, wet) < 1.2) tone = mixColour(tone, c.earthShade, 0.55);
        if (p < 0.15) tone = mixColour(tone, mixColour(c.pond, c.pondDeep, 0.4), 0.85 * smooth(0.15, -0.35, p)); // under water, or dirt shows between its strokes
        tone = mixColour(tone, c.shadow, dark * 0.5);
        brush.colour(tone).shift(light * 0.55 + random.bell() * 0.02, random.bell() * 0.012);
        if (size < 0.7 && random() < 0.2) { // Pebbles and specks near your feet.
          brush.shift(random() < 0.5 ? -0.13 : 0.05).dab(X, Y + 0.012, Z, n.x, n.y, n.z, 0.05 + 0.07 * random(), 1.3);
          return;
        }
        brush.stroke(X, Y, Z, dx, 0, dz, n.x, n.y, n.z, long * 1.15, width, 1.25, random.bell() * size * 0.12);
      });
      return { x: ox, y: oy, z: oz };
    },
  };
}

// Woods far away: each tree is a few wide strokes, and a bush or rock is one. Nearer than `inner` the real plants take over.
export function woodsSource(scene, tiers) {
  const { island, paletteAt } = scene, looks = Object.assign({}, FAR, ...island.zones.list.map((zone) => zone.code.far));
  return {
    name: 'woods',
    tiers: tiers.map((tier) => ({ ...tier, keys: cellKeys(tier.cell, (x, z, r) => island.inland(x, z) > -r) })),
    paint(brush, tier, { i, j, x: ox, z: oz }) {
      const { cell, tall } = tiers[tier], n = cell / PLANT_CELL, plants = tall ? scene.tallIn : scene.lowIn, oy = island.height(ox, oz), { random } = brush, { sun } = island, along = [island.right.x, 0, island.right.z];
      for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) for (const plant of plants(i * n + a, j * n + b)) {
        const shape = looks[plant.kind]; if (!shape || (shape.share && random() > shape.share)) continue; // of dense woods only a share is painted
        const c = paletteAt(plant.x, plant.z), k = plant.size, X = plant.x - ox, Y = plant.y - oy, Z = plant.z - oz, high = shape.high * k, wide = shape.wide * k;
        if (!tall) { // one stroke
          if (shape.stone) brush.colour(mixColour(c.rock, c.rockSun, random())); else brush.colour(mixColour(c.grassDeep, c.grass, random()));
          brush.shift(random.bell() * 0.05).dab(X, Y + high * 0.6, Z, sun.x, sun.y, sun.z, wide, 1.6, 1.4); continue;
        }
        if (shape.stem) { brush.colour(c.straw).shift(-0.12); brush.stroke(X, Y + high * 0.45, Z, 0, 1, 0, ...along, high * 0.95, 0.5 * k, 1.5); }
        // Dark below, bright where the sun meets it.
        brush.colour(mixColour(c.grassDeep, c.grassCool, random())).shift(random.bell() * 0.05).dab(X, Y + high - wide * 0.25, Z, 0, 0.6, 0.8, wide * 1.25, 1.15, 1.7);
        brush.colour(mixColour(c.grass, c.grassSun, random() * 0.7)).shift(random.bell() * 0.05).dab(X + sun.x * wide * 0.3, Y + high + wide * 0.2, Z + sun.z * wide * 0.3, sun.x, sun.y, sun.z, wide * 0.95, 1.2, 1.6);
      }
      return { x: ox, y: oy, z: oz };
    },
  };
}
const FAR = { tree: { high: 5.6, wide: 4.4 }, palm: { high: 8.2, wide: 3.6, stem: true }, lowpalm: { high: 1.4, wide: 1.5 }, bush: { high: 1, wide: 1.6 }, rock: { high: 0.9, wide: 1.4, stone: true }, graperock: { high: 0.8, wide: 1.6, stone: true } }; // metres at size 1

// The sea: strokes along the coast that swell gently. Past the shallows it sinks into the mist.
export function seaSource(scene, tiers) {
  const { island, palette: c } = scene;
  return {
    name: 'sea',
    tiers: tiers.map((t) => ({ ...t, sea: true, keys: cellKeys(t.cell, (x, z, r) => island.inland(x, z) < r + 3) })),
    paint(brush, tier, { i, j, x: ox, z: oz }) {
      const { cell, stroke: size, cover } = tiers[tier], width = size * 0.24, random = brush.random;
      spread(brush, cell, Math.round(cover * cell * cell / (size * width)), (px, pz) => {
        const x = i * cell + px, z = j * cell + pz, d = island.inland(x, z), r = Math.hypot(x, z);
        if (d > 0.8) return;
        if (island.cliffAt(x, z) > 0.4 && island.height(x, z) > 0.1) return;
        const band = island.fine(x * 0.05, z * 0.05) * 7 + island.fine(x * 0.2, z * 0.2) * 2;
        const deep = -d + band;
        let tone = mixColour(c.seaShallow, c.sea, smooth(2, 20, deep));
        tone = mixColour(tone, c.seaDeep, smooth(17, 62, deep));
        const mood = random();
        if (mood < 0.09) tone = mixColour(tone, c.foam, size > 8 ? 0.4 : 0.65); // Bare paper between strokes: sparkle.
        else if (mood > 0.82) tone = mixColour(tone, c.seaDeep, 0.35);
        else if (mood > 0.7) tone = mixColour(tone, c.seaShallow, 0.4);
        tone = mixColour(tone, c.foam, smooth(48, 120, -d + band) * 0.8); // the mist lies low on the water: coast.js
        const alpha = mix(0.35, 1.2, smooth(-0.8, 5, -d));
        const lean = (random() - 0.5) * 0.24;
        brush.colour(tone).shift(random.bell() * 0.025);
        brush.stroke(x - ox, 0, z - oz, -z / r + lean, 0, x / r + lean, 0, 1, 0, size * (0.7 + 0.6 * random()), width * (0.7 + 0.5 * random()), alpha, random.bell() * size * 0.05);
      });
      return { x: ox, y: 0, z: oz };
    },
  };
}

// White lines of foam that wash in and out along the beach.
export function foamSource(scene, { cell, reach }) {
  const { island, palette: c } = scene;
  const inlandAt = (x, z) => { const r = Math.hypot(x, z) || 1; return { x: -x / r, z: -z / r }; };
  return {
    name: 'foam',
    tiers: [{ reach, perStroke: 5, bias: -0.4, foam: true, keys: cellKeys(cell, (x, z, r) => Math.abs(island.inland(x, z) + 3) < r + 4) }],
    paint(brush, _tier, { i, j, x: ox, z: oz }) {
      const random = brush.random;
      for (const [at, thick, alpha, light] of [[0.5, 0.3, 1.15, 1], [-1.4, 0.16, 0.8, 0.8], [-4.2, 0.24, 0.9, 0.9], [-9, 0.2, 0.6, 0.6]]) {
        for (let n = 0; n < cell * 1.5; n++) {
          // Drop points in the cell and slide them onto this line of the shore.
          let x = (i + random()) * cell, z = (j + random()) * cell;
          const wave = island.fine(x * 0.13 + at * 9, z * 0.13) * 1.5;
          const step = island.inland(x, z) - at - wave, to = inlandAt(x, z);
          if (Math.abs(step) > 2.2) continue;
          x -= to.x * step; z -= to.z * step;
          if (island.fine(x * 0.22 + at * 5, z * 0.22) < -0.18 || island.cliffAt(x, z) > 0.5) continue;
          brush.colour(mixColour(c.seaShallow, c.foam, light)).shift(random.bell() * 0.02);
          brush.stroke(x - ox, 0.035 + Math.max(0, at) * 0.06, z - oz, -to.z + random.bell() * 0.2, 0, to.x + random.bell() * 0.2, 0, 1, 0, 1.5 + random() * 1.1, thick * (0.6 + 0.8 * random()), alpha, random.bell() * 0.14);
        }
      }
      const to = inlandAt(ox, oz);
      return { x: ox, y: 0, z: oz, motion: [to.x, to.z] };
    },
  };
}

// The ponds: a pale reflection of the sky, dark under the far bank.
export function pondSource(scene, tiers) {
  const { island, paletteAt } = scene, { pools } = island;
  const keys = pools.map((pool, i) => ({ key: `${i}`, i, j: 0, x: pool.x, z: pool.z }));
  return {
    name: 'pond',
    tiers: tiers.map((t) => ({ ...t, water: true, keys: (x, z, radius) => keys.filter((key) => Math.hypot(x - key.x, z - key.z) < radius + pools[key.i].radius) })),
    paint(brush, tier, { i }) {
      const pond = pools[i], c = paletteAt(pond.x, pond.z), last = i ? (x, z) => island.poolAt(x, z) === pond : () => true;
      const { stroke: size, cover } = tiers[tier], width = size * 0.2, random = brush.random, span = pond.radius * 2.6;
      // Strokes lie across the view from the beach, so the reflections read as level water.
      const { right, out } = island;
      spread(brush, span, Math.round(cover * span * span / (size * width)), (px, pz) => {
        const across = px - span / 2, away = pz - span / 2;
        const x = pond.x + right.x * across - out.x * away, z = pond.z + right.z * across - out.z * away, p = island.pondEdge(x, z);
        if (p > -0.05 - size * 0.1 || !last(x, z)) return;
        const rim = 1 - smooth(0, 3.2, -p), far = smooth(-0.2, 0.75, away / pond.radius);
        const ripple = island.fine(x * 0.3, z * 0.9);
        let tone = mixColour(c.pondSky, c.pond, clamp(0.45 + ripple * 0.9));
        tone = mixColour(tone, c.pondDeep, clamp(rim * 0.55 + far * 0.62 + ripple * 0.3 - 0.12));
        if (random() < 0.1) tone = mixColour(tone, c.foam, 0.6);
        const lean = random.bell() * 0.12;
        brush.colour(tone).shift(random.bell() * 0.025);
        brush.stroke(x - pond.x, 0, z - pond.z, right.x + lean, 0, right.z + lean, 0, 1, 0, size * (0.7 + 0.6 * random()), width * (0.8 + 0.5 * random()), 1.2);
      });
      return { x: pond.x, y: pond.level, z: pond.z };
    },
  };
}
