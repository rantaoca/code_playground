// Paints the rocky shelves in the surf and the pools the tide leaves on them. You kneel there to gather food, so this is the
// ground that is seen closest of all: the last metres are short strokes with sharp ends, and nothing wide lies over them.
import { hash } from '../lib/random.js';
import { clamp, mixColour, smooth } from '../lib/math.js';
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
          const lit = nx * sun.x + ny * sun.y + nz * sun.z - sun.y, wet = wetAt(x, z, edge), face = faceAt(x, z).slab, light = clamp(0.5 + (lit - face.nx * sun.x * 0.5 - face.nz * sun.z * 0.5) * 2.1 + slab.tone * 0.3 + face.tone * 0.26 + fine(x * 1.1, z * 1.1) * 0.1), hatch = size < 0.2 && random() < 0.34;
          let tone = light > 0.5 ? mixColour(c.rock, sunny, (light - 0.5) * 1.7) : mixColour(dark, c.rock, light * 1.9);
          tone = mixColour(tone, mixColour(dark, deep, 0.35 + 0.65 * smooth(0.5, 0, edge)), wet * 0.62);
          if (fine(face.x * 0.6 + 20, face.z * 0.6) + face.tone * 0.5 > 0.36) tone = mixColour(tone, mixColour(c.moss, c.shadowGreen, 0.5 + 0.3 * wet), 0.45);
          // Along its own slab, or round the rim of a pool. A stroke ends at the crack.
          const lie = size < 0.2 && !hatch ? face.way : slab.way; let dx = Math.cos(lie), dz = Math.sin(lie); if (edge < 0.4) { const ex = island.tideEdge(x + 0.1, z) - edge, ez = island.tideEdge(x, z + 0.1) - edge; dx = -ez; dz = ex; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; } else if (crack < size * 0.3) { dx = -kz; dz = kx; }
          let long = size * (0.75 + 0.6 * random()), wide = size * (0.3 + 0.2 * random());
          const same = (px, pz) => slabAt(px, pz).slab === slab && (size > 0.2 || hatch || faceAt(px, pz).slab === face);
          for (let turn = 0; turn < 4; turn++) { const a = same(x + dx * long * 0.45, z + dz * long * 0.45), b = same(x - dx * long * 0.45, z - dz * long * 0.45); if (a && b) break; const s = a === b ? 0 : (a ? 1 : -1) * long * 0.16; x += dx * s; z += dz * s; long *= 0.74; }
          wide = Math.min(wide, Math.max(size * 0.16, crack * 1.7));
          brush.colour(tone).shift(random.bell() * (size < 0.2 ? 0.065 : 0.035), random.bell() * 0.014);
          if (hatch) { wide = 0.013 + 0.01 * random(); long *= 1.3; brush.shift(random() < 0.62 ? -0.13 : 0.1); } // fine lines along the slab
          brush.stroke(x - ox, surface(x, z, slab) - oy + (hatch ? 0.012 : 0), z - oz, dx, -(nx * dx + nz * dz) / ny, dz, nx, ny, nz, long, wide, hatch ? 1 : 1.75);
        });
        return { x: ox, y: oy, z: oz };
      }

      // The marks on it: dark cracks with a lit edge, then what lives there.
      const n = Math.round(cover * cell * cell);
      spread(brush, cell, n, (px, pz) => {
        const at = here(px, pz); if (!at) return;
        let { x, z } = at, { slab, crack, x: kx, z: kz } = slabAt(x, z); if (crack > 0.3) return;
        const own = slab; x += kx * crack * 0.96; z += kz * crack * 0.96; const edge = island.tideEdge(x, z); if (edge < 0.1) return;
        const n0 = facing(x, z, own), nx = n0.x, ny = n0.y, nz = n0.z, y = island.height(x, z) - oy, long = size * (0.7 + 0.7 * random()), turn = random.bell() * 0.25, dx = -kz + kx * turn, dz = kx + kz * turn;
        const thick = 0.6 + 0.55 * fine(x * 0.8 + 7, z * 0.8); if (thick < 0.4) return;
        brush.colour(deep).shift(random.bell() * 0.02).stroke(x - ox, y + 0.012, z - oz, dx, -(nx * dx + nz * dz) / ny, dz, nx, ny, nz, long, 0.017 * thick, 1.7, random.bell() * 0.02);
        const sunward = -(kx * sun.x + kz * sun.z); if (sunward < 0.05) return; // the edge that looks at the sun
        const ex = x - kx * 0.017, ez = z - kz * 0.017; brush.colour(mixColour(c.rock, sunny, 0.75)).shift(random.bell() * 0.03).stroke(ex - ox, y + 0.02, ez - oz, dx, 0, dz, nx, ny, nz, long * 0.8, 0.007, 0.3 + sunward);
      });
      const places = Math.round(cell * cell * 0.5);
      for (let k = 0; k < places; k++) {
        const at = here(random() * cell, random() * cell); if (!at) continue;
        const edge = island.tideEdge(at.x, at.z), kind = fine(at.x * 0.5 + 40, at.z * 0.5) + random.bell() * 0.2;
        if (edge < 0.15) continue;
        const put = (x, z, up) => { const { slab } = slabAt(x, z), n = facing(x, z, slab); return { x: x - ox, y: surface(x, z, slab) - oy + up, z: z - oz, n }; };
        if (kind > 0.05) { // barnacles: a crowd of small pale cones, each with a dark mouth
          const crowd = 9 + Math.floor(random() * 12), wide = 0.09 + 0.16 * random();
          for (let q = 0; q < crowd; q++) {
            const a = q * 2.4 + random(), r = wide * Math.sqrt((q + 0.5) / crowd), s = 0.02 + 0.022 * random(), p = put(at.x + Math.cos(a) * r, at.z + Math.sin(a) * r, 0.008);
            brush.colour(mixColour(c.shell, c.rock, 0.15 + 0.35 * random())).dab(p.x, p.y, p.z, p.n.x, p.n.y, p.n.z, s, 1.5, 1.1);
            if (s > 0.03) brush.colour(dark).dab(p.x, p.y + 0.012, p.z, 0, 1, 0, s * 0.34, 1.4, 1.2);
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
  const EDGE = -0.24; // where the rock comes out of the water, on the scale of tideEdge
  return {
    name: 'tide',
    tiers: tiers.map((tier) => ({ ...tier, water: true, keys: (x, z, radius) => keys.filter((key) => Math.hypot(x - key.x, z - key.z) < radius + 20) })),
    paint(brush, tier, { i }) {
      const shelf = island.shelves[i], c = paletteAt(shelf.x, shelf.z), { stroke: size, cover, part } = tiers[tier], { random } = brush, { right, fine } = island, n = { x: 0, y: 1, z: 0 };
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
            const a = from + k * 2.39996, ux = Math.cos(a), uz = Math.sin(a), kind = k % 7, off = [0.02, EDGE - 0.07, 0.2, EDGE - 0.17, -0.13, EDGE - 0.02, EDGE - 0.3][kind] + (kind % 2 ? 0 : random.bell() * 0.09);
            let r = pool.radius; for (let q = 0; q < 6; q++) r += off - island.tideEdge(pool.x + ux * r, pool.z + uz * r);
            const x = pool.x + ux * r, z = pool.z + uz * r, p = island.tideEdge(x, z); if (Math.abs(p - off) > 0.06 || !mine(x, z)) continue;
            const way = along(x, z, p), long = size * (0.7 + 0.6 * random());
            if (kind === 1 || kind === 3 || kind === 6) { brush.colour(toneAt(x, z)).shift(random.bell() * 0.015).stroke(x - shelf.x, 0.004, z - shelf.z, way.x, 0, way.z, 0, 1, 0, long, size * (kind === 1 ? 0.2 : 0.34), 1.7); continue; } // the water up to its edge
            if (kind === 5) { // the line of light, broken here and there
              if (fine(x * 1.3, z * 1.3) < -0.12) continue;
              brush.colour(mixColour(c.seaShallow, c.foam, 0.7)).stroke(x - shelf.x, 0.012, z - shelf.z, way.x, 0, way.z, 0, 1, 0, long * 0.8, size * 0.055, 1.2); continue;
            }
            island.normal(x, z, 0.16, n); const dy = -(n.x * way.x + n.z * way.z) / n.y;
            brush.colour(mixColour(deep, rock, clamp((off + 0.05) * 1.9 + random.bell() * 0.22))).shift(random.bell() * 0.025);
            brush.stroke(x - shelf.x, island.height(x, z) - TIDE + 0.01, z - shelf.z, way.x, dy, way.z, n.x, n.y, n.z, long, size * 0.42, 1.6);
          }
          continue;
        }
        spread(brush, span, Math.round(cover * span * span / (size * size * 0.42)), (px, pz) => {
          const x = pool.x + px - span / 2, z = pool.z + pz - span / 2, p = island.tideEdge(x, z);
          if (p > EDGE - 0.02 || p < -9 || !mine(x, z)) return;
          const way = along(x, z, p), level = smooth(0.7, 1.5, -p); let dx = way.x, dz = way.z; if (dx * right.x + dz * right.z < 0) { dx = -dx; dz = -dz; } dx += (right.x - dx) * level; dz += (right.z - dz) * level;
          const soft = fine(x * 0.55 + 3, z * 0.55), room = 0.08 + (EDGE - p);
          if (part === 'wash') { // no stroke reaches over the edge: near it they are short, and there are more of them
            const inside = (px, pz) => island.tideEdge(px, pz) < EDGE - 0.02;
            for (let q = room < 0.5 ? 0 : 2; q < 3; q++) {
              const off = (random() - 0.5) * 0.5 * (q < 2 ? 1 : 0), X = x + way.x * off, Z = z + way.z * off, tone = toneAt(X, Z); if (q < 2 && !inside(X, Z)) continue;
              let long = Math.min(size * (0.8 + 0.5 * random()), room * 2.4), wide = Math.min(size * 0.5, room);
              for (let turn = 0; turn < 4 && !(inside(X + dx * long * 0.5, Z + dz * long * 0.5) && inside(X - dx * long * 0.5, Z - dz * long * 0.5)); turn++) { long *= 0.7; wide *= 0.88; }
              brush.colour(tone).shift(random.bell() * 0.012).stroke(X - shelf.x, 0, Z - shelf.z, dx, 0, dz, 0, 1, 0, long, wide, 1.8);
            }
            return;
          }
          // Closer by: stones that show through at the rim, a soft bit of sky, and a glint or two.
          const mood = random(), sky = smooth(0.12, 0.42, soft);
          if (p > -1.05 && mood < 0.3) for (let q = 0; q < 2; q++) { // each stone with a lit top
            const s = Math.min(room, 0.05 + 0.1 * random()), sx = x - shelf.x + q * s * 1.3, sz = z - shelf.z + q * s * (random() - 0.5) * 2, tone = toneAt(x, z);
            brush.colour(mixColour(tone, rock, 0.62)).dab(sx, 0.004, sz, 0, 1, 0, s, 1.4, 1.3).colour(mixColour(tone, c.rockSun, 0.4)).dab(sx, 0.012, sz, 0, 1, 0, s * 0.5, 0.9, 1.3);
          }
          else if (sky > 0 && mood > 0.955) brush.colour(c.foam).stroke(x - shelf.x, 0.012, z - shelf.z, right.x, 0, right.z, 0, 1, 0, 0.09 + 0.1 * random(), 0.01, 1.3);
          else if (sky > 0.1 && mood > 0.62) brush.colour(mixColour(toneAt(x, z), c.foam, 0.34)).stroke(x - shelf.x, 0.008, z - shelf.z, dx, 0, dz, 0, 1, 0, Math.min(size, room), Math.min(size * 0.2, room * 0.5), 0.5 * sky);
        });
      }
      return { x: shelf.x, y: TIDE, z: shelf.z };
    },
  };
}
