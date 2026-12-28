// Paints the rocky shelves in the surf and the pools the tide leaves on them. You kneel there to gather food, so this is the
// ground that is seen closest of all: the last metres are short strokes with sharp ends, and nothing wide lies over them.
import { hash } from '../lib/random.js';
import { clamp, mix, mixColour, smooth } from '../lib/math.js';
import { TIDE } from './island.js';
import { cellKeys, poolTone, spread } from './land.js';

const SLAB = 1.25, FACET = 0.4; // metres from one slab of rock to the next, and from one face on it to the next

// The rock is split into slabs, each tilted its own way, so one lies in the light and the next in shade.
// Gives the slab at a place, how far the crack between it and the next one is, and which way that crack runs.
function slabsOf(island, SIZE = SLAB) {
  const known = new Map(), found = { slab: null, crack: 0, x: 0, z: 0 };
  const slabIn = (i, j) => {
    const key = i * 8192 + j; let slab = known.get(key); if (slab) return slab;
    const h = hash(i, j, SIZE * 1000), part = (k) => ((h >>> k) & 255) / 255, turn = part(0) * 6.283, tilt = 0.06 + 0.24 * part(8);
    slab = { x: (i + 0.12 + 0.76 * part(16)) * SIZE, z: (j + 0.12 + 0.76 * part(24)) * SIZE, nx: Math.cos(turn) * tilt, nz: Math.sin(turn) * tilt, tone: part(4) - 0.5, way: part(12) * 3.1416, lift: part(20) * 0.07 - 0.045 };
    known.set(key, slab); return slab;
  };
  return (x, z) => {
    const i = Math.floor(x / SIZE), j = Math.floor(z / SIZE); let best = 1e9, next = 1e9, other = null;
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) {
      const slab = slabIn(i + a, j + b), far = (x - slab.x) ** 2 + (z - slab.z) ** 2;
      if (far < best) { next = best; other = found.slab; best = far; found.slab = slab; } else if (far < next) { next = far; other = slab; }
    }
    const dx = other.x - found.slab.x, dz = other.z - found.slab.z, l = Math.hypot(dx, dz) || 1;
    found.crack = (next - best) / (2 * l) + island.fine(x * 1.7, z * 1.7) * 0.04 * SIZE; found.x = dx / l; found.z = dz / l;
    return found;
  };
}

export function shelfSource(scene, tiers) {
  const { island, paletteAt } = scene, { sun, fine } = island;
  return {
    name: 'shelf',
    tiers: tiers.map((tier) => ({ ...tier, keys: cellKeys(tier.cell, (x, z, r) => island.shelves.some((shelf) => Math.hypot(x - shelf.x, z - shelf.z) < 24 + r)) })),
    paint(brush, tierAt, { i, j, x: ox, z: oz }) {
      const { cell, stroke: size, cover, marks } = tiers[tierAt], { random } = brush, c = paletteAt(ox, oz), slabAt = slabsOf(island), faceAt = slabsOf(island, FACET), g = { x: 0, y: 1, z: 0 }, oy = island.height(ox, oz);
      const dark = mixColour(c.rockShade, c.shadow, 0.45), deep = mixColour(dark, c.shadowGreen, 0.55).map((v) => v * 0.62), sunny = mixColour(c.rockSun, c.shell, 0.25);
      // The top of the rock here, slabs and all, and which way it faces.
      const surface = (x, z, slab) => island.height(x, z) + slab.lift - clamp(slab.nx * (x - slab.x) + slab.nz * (z - slab.z), -0.09, 0.09);
      const facing = (x, z, slab) => { island.normal(x, z, 0.35, g); const nx = g.x + slab.nx, nz = g.z + slab.nz, l = Math.hypot(nx, g.y, nz); g.x = nx / l; g.y /= l; g.z = nz / l; return g; };
      const here = (px, pz) => { const x = i * cell + px, z = j * cell + pz; return island.onRock(x, z, island.inland(x, z)) ? { x, z } : null; };
      // How dark a place is with water: near a pool, and down in the surf.
      const wetAt = (x, z, edge) => Math.max(1 - smooth(0.1, 0.75, edge + fine(x * 0.9, z * 0.9) * 0.25), 1 - smooth(-2.5, 3, island.inland(x, z)));

      if (!marks) {
        spread(brush, cell, Math.round(cover * cell * cell / (size * size * 0.42)), (px, pz) => {
          const at = here(px, pz); if (!at) return;
          let { x, z } = at; const edge = island.tideEdge(x, z); if (edge < -0.45) return;
          const { slab, crack, x: kx, z: kz } = slabAt(x, z), n = facing(x, z, slab), nx = n.x, ny = n.y, nz = n.z;
          const lit = nx * sun.x + ny * sun.y + nz * sun.z - sun.y, wet = wetAt(x, z, edge), face = faceAt(x, z).slab, flat = 1 - 0.65 * wet, light = clamp(0.5 + (lit - (face.nx * sun.x + face.nz * sun.z) * 0.45 * flat) * 2.1 + (slab.tone * 0.3 + face.tone * 0.26) * flat + fine(x * 1.1, z * 1.1) * 0.1);
          let tone = light > 0.5 ? mixColour(c.rock, sunny, (light - 0.5) * 1.7) : mixColour(dark, c.rock, light * 1.9);
          if (size > 0.2) tone = mixColour(tone, deep, 0.5 * smooth(0.12, 0, crack)); // it shows between the short strokes, along the cracks
          tone = mixColour(tone, mixColour(dark, deep, 0.35 + 0.65 * smooth(0.5, 0, edge)), wet * mix(0.62, 0.85, smooth(0.35, 0, edge)));
          if (fine(face.x * 0.6 + 20, face.z * 0.6) + face.tone * 0.5 > 0.36) tone = mixColour(tone, mixColour(c.moss, c.shadowGreen, 0.5 + 0.3 * wet), 0.45);
          // Along its own slab, or round the rim of a pool. Long ones lie level on a slope, or their ends would stick up like fins. A stroke ends at the crack.
          const lie = size < 0.2 ? face.way : slab.way; let dx = Math.cos(lie), dz = Math.sin(lie); if (edge < 0.4) { const ex = island.tideEdge(x + 0.1, z) - edge, ez = island.tideEdge(x, z + 0.1) - edge; dx = -ez; dz = ex; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; } else if (size > 0.8 && ny < 0.98) { const l = Math.hypot(nx, nz); dx = -nz / l; dz = nx / l; } else if (crack < size * 0.3) { dx = -kz; dz = kx; }
          let long = size * (0.75 + 0.6 * random()), wide = size * (0.3 + 0.2 * random());
          const same = (px, pz) => slabAt(px, pz).slab === slab && (size > 0.2 || faceAt(px, pz).slab === face);
          const end = size > 0.2 ? 0.25 : 0.45; // the wider strokes below meet under the cracks
          for (let turn = 0; turn < 4; turn++) { const a = same(x + dx * long * end, z + dz * long * end), b = same(x - dx * long * end, z - dz * long * end); if (a && b) break; const s = a === b ? 0 : (a ? 1 : -1) * long * 0.16; x += dx * s; z += dz * s; long *= 0.74; }
          if (size < 0.2) wide = Math.min(wide, Math.max(size * 0.16, crack * 1.7));
          brush.colour(tone).shift(random.bell() * (size < 0.2 ? 0.065 : 0.035), random.bell() * 0.014);
          brush.stroke(x - ox, surface(x, z, slab) - oy + (size > 0.2 ? -0.02 : 0), z - oz, dx, -(nx * dx + nz * dz) / ny, dz, nx, ny, nz, long, wide, 1.75);
        });
        return { x: ox, y: oy, z: oz };
      }

      // The marks on it: dark cracks with a lit edge, then what lives there.
      const n = Math.round(cover * cell * cell);
      spread(brush, cell, n, (px, pz) => {
        const at = here(px, pz); if (!at) return;
        let { x, z } = at, { slab, crack, x: kx, z: kz } = slabAt(x, z); if (crack > 0.3) return;
        const own = slab; x += kx * crack * 0.96; z += kz * crack * 0.96; const edge = island.tideEdge(x, z); if (edge < 0.1) return;
        const n0 = facing(x, z, own), nx = n0.x, ny = n0.y, nz = n0.z, y = island.height(x, z) - oy, long = size * (0.7 + 0.7 * random()), turn = random.bell() * 0.12, dx = -kz + kx * turn, dz = kx + kz * turn;
        const thick = 0.55 + 0.7 * fine(x * 1.1 + 7, z * 1.1) + 0.35 * own.tone; if (thick < 0.42) return; // a crack runs thin and stops
        brush.colour(mixColour(deep, dark, 0.25 + 0.45 * random())).stroke(x - ox, y + 0.012, z - oz, dx, -(nx * dx + nz * dz) / ny, dz, nx, ny, nz, long, 0.004 + 0.009 * Math.min(1, thick), 0.75 + 0.5 * Math.min(1, thick), random.bell() * 0.02);
        const sunward = -(kx * sun.x + kz * sun.z); if (sunward < 0.05) return; // the edge that looks at the sun
        const ex = x - kx * 0.013, ez = z - kz * 0.013; brush.colour(mixColour(c.rock, sunny, 0.7)).shift(random.bell() * 0.03).stroke(ex - ox, y + 0.02, ez - oz, dx, 0, dz, nx, ny, nz, long * 0.8, 0.006, 0.25 + 0.8 * sunward);
      });
      // Where one face meets the next, a fine line: light where that edge looks at the sun, dark where it doesn't.
      spread(brush, cell, cell * cell * 26, (px, pz) => {
        const at = here(px, pz); if (!at) return;
        let { x, z } = at; const line = faceAt(x, z); if (line.crack > 0.09) return;
        x += line.x * line.crack; z += line.z * line.crack; if (island.tideEdge(x, z) < 0.05) return;
        const { slab } = slabAt(x, z), n0 = facing(x, z, slab), nx = n0.x, ny = n0.y, nz = n0.z, sunward = line.x * sun.x + line.z * sun.z, turn = random.bell() * 0.2, dx = -line.z + line.x * turn, dz = line.x + line.z * turn;
        brush.colour(sunward < 0 ? mixColour(c.rock, sunny, 0.6) : dark).stroke(x - ox, surface(x, z, slab) - oy + 0.01, z - oz, dx, -(nx * dx + nz * dz) / ny, dz, nx, ny, nz, 0.07 + 0.08 * random(), 0.005 + 0.004 * random(), (sunward < 0 ? 0.12 : 0.2) + 0.35 * Math.abs(sunward));
      });
      const places = Math.round(cell * cell * 0.5);
      for (let k = 0; k < places; k++) {
        const at = here(random() * cell, random() * cell); if (!at) continue;
        const edge = island.tideEdge(at.x, at.z), kind = fine(at.x * 0.5 + 40, at.z * 0.5) + random.bell() * 0.2;
        if (edge < 0.15) continue;
        const put = (x, z, up) => { const { slab } = slabAt(x, z), n = facing(x, z, slab); return { x: x - ox, y: surface(x, z, slab) - oy + up, z: z - oz, n }; };
        if (kind > 0.05) { // barnacles: a crowd of small cones, each lit on the side of the sun, with its shadow on the other
          const crowd = 9 + Math.floor(random() * 12), wide = 0.09 + 0.16 * random();
          for (let q = 0; q < crowd; q++) {
            const a = q * 2.4 + random(), r = wide * Math.sqrt((q + 0.5) / crowd), s = 0.016 + 0.02 * random(), p = put(at.x + Math.cos(a) * r, at.z + Math.sin(a) * r, 0.006), pale = mixColour(c.shell, c.rock, 0.1 + 0.3 * random());
            brush.colour(dark).dab(p.x - sun.x * s * 0.7, p.y - 0.002, p.z - sun.z * s * 0.7, p.n.x, p.n.y, p.n.z, s * 1.05, 0.9, 1.25);
            brush.colour(mixColour(pale, c.rockShade, 0.5)).dab(p.x, p.y + 0.004, p.z, p.n.x, p.n.y, p.n.z, s, 1.5, 1.1);
            brush.colour(pale).dab(p.x + sun.x * s * 0.28, p.y + 0.012, p.z + sun.z * s * 0.28, p.n.x, p.n.y, p.n.z, s * 0.62, 1.5, 1.1);
          }
        } else if (kind < -0.12 && edge < 2.4) { // weed that lies where the water left it
          const blades = 6 + Math.floor(random() * 7), lie = random() * 6.283;
          for (let q = 0; q < blades; q++) {
            const a = lie + (random() - 0.5) * 2.4, long = 0.1 + 0.17 * random(), dx = Math.cos(a), dz = Math.sin(a), p = put(at.x + dx * long * 0.45, at.z + dz * long * 0.45, 0.012 + 0.012 * random());
            brush.colour(mixColour(mixColour(c.shadowGreen, c.moss, 0.25 + 0.5 * random()), c.earthShade, 0.2)).shift(random.bell() * 0.05).stroke(p.x, p.y, p.z, dx, 0, dz, p.n.x, p.n.y, p.n.z, long, 0.018 + 0.012 * random(), 1.4, random.bell() * 0.05);
          }
        } else if (random() < 0.22) { // a shell
          const a = random() * 6.283, dx = Math.cos(a), dz = Math.sin(a), s = 0.035 + 0.03 * random(), p = put(at.x, at.z, 0.012), tone = mixColour(c.shell, c.sandWarm, random() * 0.6);
          brush.colour(dark).stroke(p.x + 0.012, p.y - 0.006, p.z + 0.01, dx, 0, dz, 0, 1, 0, s * 1.8, s * 1.4, 1.1);
          for (let q = -2; q < 3; q++) { const b = a + q * 0.42; brush.colour(tone).shift(q % 2 ? -0.09 : 0.02).stroke(p.x + Math.cos(b) * s * 0.35, p.y + 0.008, p.z + Math.sin(b) * s * 0.35, Math.cos(b), 0.12, Math.sin(b), 0, 1, 0, s * 1.35, s * 0.42, 1.5); }
        }
      }
      return { x: ox, y: oy, z: oz };
    },
  };
}

// The water in the tide pools, in layers that lie over each other: calm water that gets deeper towards the middle, then a few
// bits of sky and stones on it, and last the rim of dark, wet rock with a thin line of light where the water ends.
export function tideSource(scene, tiers) {
  const { island, paletteAt } = scene, keys = island.shelves.map((shelf, i) => ({ key: `${i}`, i, j: 0, x: shelf.x, z: shelf.z }));
  const ENDS = [[1, 0], [-1, 0], [0, 0.95], [0, -0.95], [0.7, 0.65], [0.7, -0.65], [-0.7, 0.65], [-0.7, -0.65]]; // how far a stroke shows, its soft edge too, in its length and its width
  const EDGE = -0.24; // where the rock comes out of the water, on the scale of tideEdge
  return {
    name: 'tide',
    tiers: tiers.map((tier) => ({ ...tier, water: true, keys: (x, z, radius) => keys.filter((key) => Math.hypot(x - key.x, z - key.z) < radius + 20) })),
    paint(brush, tier, { i }) {
      const shelf = island.shelves[i], c = paletteAt(shelf.x, shelf.z), { stroke: size, cover, part } = tiers[tier], { random } = brush, { fine } = island, n = { x: 0, y: 1, z: 0 };
      const deep = mixColour(mixColour(c.rockShade, c.shadow, 0.45), c.shadowGreen, 0.55).map((v) => v * 0.62), rock = mixColour(c.rockShade, c.shadow, 0.3);
      // Where two pools run into each other the water stays deep, so its colour is that of one pool.
      const toneAt = (x, z) => { const wave = 1 + 0.3 * fine(x * 0.45 + 9, z * 0.45); let sum = 0; for (const pool of shelf.pools) sum += Math.exp((pool.radius * wave - Math.hypot(x - pool.x, z - pool.z)) / 0.8); return poolTone(c, -0.8 * Math.log(sum + 1e-9) + 0.3 * fine(x * 0.55 + 3, z * 0.55)); };
      for (const pool of shelf.pools) {
        const span = pool.radius * 2.8, mine = (x, z) => shelf.pools.every((other) => other === pool || Math.hypot(x - other.x, z - other.z) - other.radius > Math.hypot(x - pool.x, z - pool.z) - pool.radius);
        // Which way the edge runs here.
        const along = (x, z, p) => { const ex = island.tideEdge(x + 0.12, z) - p, ez = island.tideEdge(x, z + 0.12) - p, l = Math.hypot(ex, ez) || 1; return { x: -ez / l, z: ex / l, outX: ex / l, outZ: ez / l }; };
        if (part === 'rim') {
          const round = Math.round(cover * pool.radius * 6.283 / size), from = random() * 6.283;
          for (let k = 0; k < round; k++) {
            const a = from + k * 2.39996, ux = Math.cos(a), uz = Math.sin(a), kind = k % 7, off = [0.02, EDGE - 0.07, size * 0.5, EDGE - 0.17, -0.13, EDGE - 0.02, EDGE - 0.3][kind] + (kind % 2 ? 0 : random.bell() * size * 0.25);
            let r = pool.radius; for (let q = 0; q < 6; q++) r += off - island.tideEdge(pool.x + ux * r, pool.z + uz * r);
            const x = pool.x + ux * r, z = pool.z + uz * r, p = island.tideEdge(x, z); if (Math.abs(p - off) > 0.06 || !mine(x, z)) continue;
            const way = along(x, z, p), long = size * (0.7 + 0.6 * random());
            if (kind === 1 || kind === 3 || kind === 6) { brush.colour(toneAt(x, z)).shift(random.bell() * 0.015).stroke(x - shelf.x, 0.004, z - shelf.z, way.x, 0, way.z, 0, 1, 0, long, size * (kind === 1 ? 0.2 : 0.34), 1.7); continue; } // the water up to its edge
            if (kind === 5) { // the line of light, broken here and there
              if (fine(x * 1.3, z * 1.3) < -0.12) continue;
              brush.colour(mixColour(c.seaShallow, c.foam, 0.7)).stroke(x - shelf.x, 0.012, z - shelf.z, way.x, 0, way.z, 0, 1, 0, long * 0.8, size * 0.055, 1.2); continue;
            }
            island.normal(x, z, 0.16, n); const dy = -(n.x * way.x + n.z * way.z) / n.y;
            const sandy = !island.onRock(x, z, island.inland(x, z)); // where a pool reaches the beach its rim is wet sand
            brush.colour(sandy ? mixColour(c.sandWarm, c.earthShade, 0.25 + 0.2 * random()) : mixColour(deep, rock, clamp((off + 0.05) * 1.9 + random.bell() * 0.22))).shift(random.bell() * 0.025);
            brush.stroke(x - shelf.x, island.height(x, z) - TIDE + 0.01, z - shelf.z, way.x, dy, way.z, n.x, n.y, n.z, long, size * 0.42, 1.6 - 1.1 * smooth(0, size * 0.75, off)); // it fades out over the rock
          }
          continue;
        }
        spread(brush, span, Math.round(cover * span * span / (size * size * 0.42)), (px, pz) => {
          const x = pool.x + px - span / 2, z = pool.z + pz - span / 2, p = island.tideEdge(x, z);
          if (p > EDGE - 0.02 || p < -9 || !mine(x, z)) return;
          const way = along(x, z, p), dx = way.x, dz = way.z, room = 0.08 + (EDGE - p);
          if (part === 'wash') { // no stroke reaches over the edge: near it they are short, and there are more of them
            const inside = (px, pz) => island.tideEdge(px, pz) < EDGE - 0.1;
            for (let q = room < 0.8 ? 0 : 2; q < 3; q++) {
              const off = (random() - 0.5) * 0.5 * (q < 2 ? 1 : 0), X = x + way.x * off, Z = z + way.z * off, tone = toneAt(X, Z); if (q < 2 && !inside(X, Z)) continue;
              let long = Math.min(size * (0.7 + 0.5 * random()), room * 2), wide = Math.min(size * 0.55, room * 0.9);
              for (let turn = 0; turn < 9 && ENDS.some(([u, v]) => !inside(X + dx * long * u + way.outX * wide * v, Z + dz * long * u + way.outZ * wide * v)); turn++) { long *= 0.8; wide *= 0.85; }
              brush.colour(tone).shift(random.bell() * 0.018).stroke(X - shelf.x, 0, Z - shelf.z, dx, 0, dz, 0, 1, 0, long, wide, 1.8);
            }
            return;
          }
          // Closer by: stones that show through at the rim, and ripples that run along with the edge.
          const mood = random();
          if (p > -1.05 && mood < 0.3) for (let q = 0; q < 2; q++) { // each stone with a lit top
            const s = Math.min(room, 0.05 + 0.1 * random()), sx = x - shelf.x + q * s * 1.3, sz = z - shelf.z + q * s * (random() - 0.5) * 2, tone = toneAt(x, z);
            brush.colour(mixColour(tone, rock, 0.62)).dab(sx, 0.004, sz, 0, 1, 0, s, 1.4, 1.3).colour(mixColour(tone, c.rockSun, 0.4)).dab(sx, 0.012, sz, 0, 1, 0, s * 0.5, 0.9, 1.3);
          } else if (p < -1 && mood > 0.8) brush.colour(mixColour(toneAt(x, z), c.seaShallow, 0.5)).stroke(x - shelf.x, 0.006, z - shelf.z, dx, 0, dz, 0, 1, 0, 0.1 + 0.12 * random(), 0.008 + 0.006 * random(), 1);
        });
        // A few bits of sky, each some strokes side by side, and a glint or two beside them.
        for (let k = 0; part === 'sky' && k < 4 + pool.radius * 2; k++) {
          const a = random() * 6.283, r = pool.radius * Math.sqrt(random()) * 0.85, x = pool.x + Math.cos(a) * r, z = pool.z + Math.sin(a) * r, p = island.tideEdge(x, z); if (p > -0.6 || !mine(x, z)) continue;
          // Round dabs lie flat to the eye from every side, as a reflection does.
          const tone = mixColour(toneAt(x, z), c.foam, 0.4), bits = 4 + Math.floor(random() * 4), lie = random() * 6.283, X = x - shelf.x, Z = z - shelf.z;
          for (let q = 0; q < bits; q++) { const on = (q - bits / 2) * 0.085, off = random.bell() * 0.05; brush.colour(tone).shift(random.bell() * 0.04).dab(X + Math.cos(lie) * on - Math.sin(lie) * off, 0.01, Z + Math.sin(lie) * on + Math.cos(lie) * off, 0, 1, 0, 0.05 + 0.06 * random(), 1.6, 1.5); }
          for (let q = 0; q < 3; q++) brush.colour(c.foam).dab(X + random.bell() * 0.5, 0.014, Z + random.bell() * 0.5, 0, 1, 0, 0.012 + 0.012 * random(), 1.5, 2);
        }
      }
      return { x: shelf.x, y: TIDE, z: shelf.z };
    },
  };
}
