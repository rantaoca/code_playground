// What the jungle has besides ground and plants: the rock wall with the waterfall, its pool, the streams, the ledge under the
// totem, and the leaves that sail down between the trees. How the land there is shaped is in jungle.js.
import { clamp, mix, mixColour, smooth } from '../../lib/math.js';
import { paintWall, wallColumns } from '../coast.js';
import { cellKeys } from '../land.js';

export function paint(scene, zone) {
  const { island, palettes } = scene, c = palettes[zone.k], g = zone.ground, { layers, shape, drift: air } = zone.data, { spot, face, beside, level, topY, floorY, streams, poolAt, totem } = g, { rock: R, pool: P, ledge: L, fall: F } = shape, { fine } = island;
  const place = (at, r) => (x, z, reach) => (Math.hypot(at.x - x, at.z - z) < reach + r ? [{ key: '0', i: 0, j: 0, x: at.x, z: at.z }] : []);
  const drop = topY - level, foot = spot(R.ahead + 2.2, 0), lip = spot(g.front(0) + 0.35, 0);

  // The rock wall, in pieces along it.
  const LONG = 12, half = R.half + 7, parts = Array.from({ length: Math.ceil(half * 2 / LONG) }, (_, i) => { const b = -half + (i + 0.5) * LONG, side = Math.min(Math.abs(b), R.half); return { key: String(i), i, j: 0, ...spot(g.front(side), b) }; });
  const rock = {
    name: 'jungle rock',
    tiers: layers.rock.map((tier) => ({ ...tier, keys: (x, z, r) => parts.filter((part) => Math.hypot(part.x - x, part.z - z) < r + LONG) })),
    paint(brush, tier, { i, x: ox, z: oz }) {
      const places = Array.from({ length: LONG + 1 }, (_, k) => { const b = -half + i * LONG + k, side = Math.min(Math.abs(b), R.half), slope = 2 * R.curve * side * Math.sign(b), l = Math.hypot(1, slope); return { ...spot(g.front(side) + 0.4, b), ux: (-face.x + beside.x * slope) / l, uz: (-face.z + beside.z * slope) / l }; });
      const { random } = brush, first = i * LONG, near = (along) => 1 - smooth(F.wide * 0.5, F.wide * 0.5 + 2.4, Math.abs(first + along - half));
      const wall = paintWall(brush, island, c, layers.rock[tier], tier, wallColumns(island, places, floorY), { span: LONG, first, own: 3, x: ox, z: oz, damp: near, mossy: 0.3 });
      // Ferns and vines that hang from the ledges, in tufts, not spread evenly.
      if (tier) for (let q = 0; q < (tier === 1 ? 26 : 60); q++) {
        const along = random() * LONG, h = 1.5 + random() * (R.tall - 1.5), at = wall(along, h); if (h > at.top - 0.2 || fine((first + along) * 0.35 + 9, h * 0.5) < 0.05 || random() < near(along)) continue;
        const X = at.x - ox - at.ux * 0.7, Z = at.z - oz - at.uz * 0.7, fall = random() < 0.4;
        for (let k = 0; k < (fall ? 2 : 4); k++) {
          const turn = (k - 1.5) * 0.7 + random.bell() * 0.3, dx = -at.ux * 0.5 + at.uz * turn, dz = -at.uz * 0.5 - at.ux * turn, long = fall ? 1.4 + random() * 1.8 : 0.5 + random() * 0.5;
          brush.colour(mixColour(random() < 0.5 ? c.fernDeep : c.fern, c.fernSun, random() * 0.7)).shift(random.bell() * 0.04);
          if (fall) brush.stroke(X + at.uz * k * 0.3, h - long * 0.4, Z - at.ux * k * 0.3, random.bell() * 0.12, -1, random.bell() * 0.12, -at.ux, 0.1, -at.uz, long, 0.13 + 0.08 * random(), 1.5); else brush.stroke(X + dx * long * 0.4, h + 0.1, Z + dz * long * 0.4, dx, -0.25, dz, -at.ux * 0.3, 1, -at.uz * 0.3, long, 0.15, 1.5, 0, long * 0.16);
        }
      }
      return { x: ox, y: floorY, z: oz };
    },
  };

  // The falls: a still veil, strokes that travel down in front of it, and spray that rises from its foot.
  const falls = {
    name: 'jungle falls',
    tiers: [{ perStroke: 6, reach: 240, bias: -0.5, keys: place(lip, 4) }, { perStroke: 5, reach: 150, bias: -1, keys: place(lip, 4) }, { perStroke: 4, reach: 90, bias: -1.4, keys: place(foot, 5) }],
    paint(brush, tier) {
      const { random } = brush, wide = F.wide;
      if (tier === 0) {
        for (let i = 0; i < 64; i++) {
          const b = ((i * 0.618034) % 1 - 0.5) * wide * (0.9 + 0.25 * random()), t = (i + random()) / 64, out = 0.1 + 1.05 * t * t;
          brush.colour(mixColour(c.fallShade, c.fall, 0.25 + 0.75 * random())).shift(random.bell() * 0.02).stroke(face.x * out + beside.x * b, drop * (1 - t), face.z * out + beside.z * b, face.x * 0.12, -1, face.z * 0.12, face.x, 0.1, face.z, 1.7, 0.6, 1.3);
        }
        for (let i = 0; i < 12; i++) { const b = ((i + 0.5) / 12 - 0.5) * wide; brush.colour(mixColour(c.water, c.fall, 0.3 + 0.5 * random())).stroke(beside.x * b - face.x * 0.5, drop - 0.02, beside.z * b - face.z * 0.5, face.x, -0.15, face.z, 0, 1, 0, 1.6, 0.4, 1.4, 0, 0.2); } // over the lip
        return { x: lip.x, y: level, z: lip.z };
      }
      if (tier === 1) {
        for (let i = 0; i < 170; i++) {
          const b = random.bell() * wide * 0.54, kind = random(), out = 0.35 + 0.5 * random();
          brush.colour(kind < 0.72 ? c.foam : kind < 0.9 ? c.fall : c.fallShade).shift(random.bell() * 0.02).stroke(beside.x * b + face.x * out, drop * 0.5, beside.z * b + face.z * out, 0.02, -1, 0.02, face.x, 0.1, face.z, 0.9 + random() * 1.3, 0.12 + random() * 0.2, 1.3);
        }
        brush.radius = Math.max(brush.radius, drop + 2);
        return { x: lip.x, y: level, z: lip.z, flow: { way: [face.x * 0.7, -drop, face.z * 0.7], speed: F.speed } };
      }
      for (let i = 0; i < 40; i++) { const a = random() * 6.283, r = Math.sqrt(random()) * wide * 0.95; brush.colour(c.spray).dab(Math.cos(a) * r, F.spray * 0.5, Math.sin(a) * r, face.x, 0.2, face.z, 0.7 + random() * 1.2, 0.22, 1.2); }
      brush.radius = Math.max(brush.radius, F.spray + 3);
      return { x: foot.x, y: level + 0.05, z: foot.z, flow: { way: [face.x * 1.2, F.spray, face.z * 1.2], speed: 0.16 } };
    },
  };

  const glint = (random, tone, clear) => { const m = random(); return m < 0.1 ? mixColour(tone, c.foam, 0.75) : m < 0.3 ? mixColour(tone, c.waterSky, 0.6) : m > 0.86 ? mixColour(tone, c.waterDeep, 0.4) : mixColour(tone, c.water, clear); };
  // The pool: rings run out from the falls, the rim is dark, and where it is shallow the stones show through.
  const pool = {
    name: 'jungle pool',
    tiers: layers.pool.map((tier) => ({ ...tier, keys: place(poolAt, P.radius) })),
    paint(brush, tier) {
      const { stroke: size, cover } = layers.pool[tier], { random } = brush, span = P.radius * 2.5, w = size * 0.24, n = Math.round(cover * span * span / (size * w));
      for (let i = 0; i < n; i++) {
        const x = poolAt.x + ((i * 0.7548776662) % 1 - 0.5) * span, z = poolAt.z + ((i * 0.5698402909) % 1 - 0.5) * span, p = g.poolEdge(x, z); if (p > 0.3 - size * 0.3 || g.rise(x, z) > 0.4) continue;
        const far = Math.hypot(x - foot.x, z - foot.z), deep = smooth(0, 4, -p), ring = Math.sin(far * 2.1 + fine(x * 0.4, z * 0.4) * 1.5) * 0.5 + 0.5, white = clamp((1 - smooth(1.2, 3.6, far)) * 0.95 + ring * 0.22 * (1 - smooth(3, 8, far)));
        let tone = mixColour(mixColour(c.bedDeep, c.water, 0.35), c.waterDeep, clamp(deep * 0.8 + fine(x * 0.3, z * 0.3) * 0.5));
        tone = mixColour(glint(random, tone, 0.15), c.bedDeep, 0.6 * (1 - smooth(0.1, 1.1, -p)));
        const ux = (x - foot.x) / (far || 1), uz = (z - foot.z) / (far || 1), round = far < 7 ? 1 : 0.35;
        brush.colour(mixColour(tone, c.foam, white)).shift(random.bell() * 0.02);
        brush.stroke(x - poolAt.x, 0, z - poolAt.z, mix(beside.x, -uz, round), 0, mix(beside.z, ux, round), 0, 1, 0, size * (0.7 + 0.6 * random()), w * (0.8 + 0.5 * random()), mix(0.6, 1.15, smooth(0.2, 2.5, -p)), random.bell() * size * 0.12);
      }
      return { x: poolAt.x, y: level, z: poolAt.z };
    },
  };

  // The streams, in pieces of a few points. Their water is thin, so the pebbles show through, and glints travel down on it.
  const STEP = 8, chunks = streams.flatMap((list, s) => Array.from({ length: Math.ceil((list.length - 1) / STEP) }, (_, k) => { const at = list[Math.min(list.length - 1, k * STEP + STEP / 2)]; return { key: `${s}/${k}`, i: s, j: k, x: at.x, z: at.z }; }));
  chunks.push({ key: 'top', i: -1, j: 0, ...spot(R.ahead - R.back * 0.5, 0) });
  const stream = {
    name: 'jungle stream',
    tiers: layers.stream.map((tier) => ({ ...tier, keys: (x, z, reach) => chunks.filter((one) => !(tier.flows && one.i < 0) && Math.hypot(one.x - x, one.z - z) < reach + 18) })),
    paint(brush, tier, { i, j, x: ox, z: oz }) {
      const { stroke: size, cover, flows } = layers.stream[tier], { random } = brush, w = size * (flows ? 0.09 : 0.2), list = streams[i], base = i < 0 ? topY : list[j * STEP].low;
      const lay = (x, y, z, dx, dz, edge) => {
        const tone = flows ? mixColour(c.waterSky, c.foam, random()) : glint(random, mixColour(mixColour(c.water, c.bed, 0.3), c.waterDeep, clamp(0.3 + fine(x * 0.5, z * 0.5) * 0.7)), 0.25);
        brush.colour(tone).shift(random.bell() * 0.025).stroke(x - ox, y - base + (flows ? 0.02 : 0), z - oz, dx + random.bell() * 0.1, 0, dz + random.bell() * 0.1, 0, 1, 0, size * (0.7 + 0.6 * random()), w * (0.8 + 0.5 * random()), flows ? 1.1 : mix(0.8, 0.4, edge), random.bell() * size * 0.1);
      };
      if (i < 0) { // the brook on top of the rock
        for (let k = 0; k < Math.round(cover * R.back * F.wide / (size * w)); k++) { const a = R.ahead - 0.5 - random() * (R.back - 1), at = spot(a, 0.5 * Math.sin(a * 0.7) + (random() - 0.5) * F.wide * 0.8); if (g.brook(at.x, at.z) < 0.1) lay(at.x, topY - 0.08, at.z, face.x, face.z, 0); }
        return { x: ox, y: base, z: oz };
      }
      const last = Math.min(list.length - 1, (j + 1) * STEP), from = list[j * STEP], long = list[last].s - from.s, n = Math.round(cover * long * shape.stream.half * 2.1 / (size * w)); let at = j * STEP, way = [0, 0];
      for (let k = 0; k < n; k++) {
        const s = from.s + long * ((k + random()) / n); while (at < last - 1 && list[at + 1].s < s) at++;
        const p = list[at], q = list[at + 1], step = q.s - p.s || 1, t = clamp((s - p.s) / step), u = random() * 2 - 1, dx = (q.x - p.x) / step, dz = (q.z - p.z) / step, reach = mix(p.half, q.half, t) * (flows ? 0.8 : 1), x = mix(p.x, q.x, t) - dz * u * reach, z = mix(p.z, q.z, t) + dx * u * reach;
        way[0] += dx / n; way[1] += dz / n;
        if (island.pondEdge(x, z) < -0.6 || (g.near(x, z) && g.poolEdge(x, z) < -0.5) || island.inland(x, z) < 0.5 || island.height(x, z) > mix(p.low, q.low, t) - 0.02) continue;
        lay(x, mix(p.low, q.low, t), z, dx, dz, Math.abs(u) ** 3);
      }
      return { x: ox, y: base, z: oz, ...(flows ? { flow: { way: [way[0] * 1.6, 0, way[1] * 1.6], speed: 0.42 } } : {}) };
    },
  };

  // The ledge: great flat slabs with a few wide joints, clean on top, for the totem stands on it.
  const at = { x: totem.x, z: totem.z }, stoneY = floorY + L.tall;
  const ledge = {
    name: 'jungle ledge',
    tiers: [{ perStroke: 10, reach: 200, bias: 0.25, inner: 22, keys: place(at, L.half + 1) }, { perStroke: 4, reach: 28, bias: -0.05, keys: place(at, L.half + 1) }, { perStroke: 12, reach: 38, bias: 0.05, keys: place(at, L.half + 1) }], // from afar, the marks on the stone, and the stone close by
    paint(brush, tier) {
      const { random } = brush, n = 4, w = L.half * 2 / n, way = (a, b) => [face.x * a + beside.x * b, 0, face.z * a + beside.z * b], on = (a, b, y) => [face.x * a + beside.x * b, y, face.z * a + beside.z * b];
      for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) {
        const a = (i + 0.5) * w - L.half, b = (k + 0.5) * w - L.half, tone = mixColour(c.stone, c.stoneSun, 0.25 + 0.55 * random()), rim = i === 0 || k === 0 || i === n - 1 || k === n - 1;
        if (tier === 0) { brush.colour(tone).shift(random.bell() * 0.03).block(...on(a, b, 0.02), ...way(1, 0), 0, 1, 0, w * 1.02, w * 1.02, 1.9); continue; }
        if (tier === 2) { for (let q = 0; q < 9; q++) brush.colour(tone).shift(random.bell() * 0.02).block(...on(a + (q % 3 - 1) * w / 3, b + (Math.floor(q / 3) - 1) * w / 3, 0.02), ...way(1, 0), 0, 1, 0, w / 3, w / 3, 2); continue; }
        brush.colour(c.joint).stroke(...on(a + w / 2, b, 0.055), ...way(0, 1), 0, 1, 0, w * 1.05, 0.045, 1.4); brush.colour(c.joint).stroke(...on(a, b + w / 2, 0.055), ...way(1, 0), 0, 1, 0, w * 1.05, 0.045, 1.4);
        brush.colour(mixColour(tone, c.stoneSun, 0.8)).stroke(...on(a - w / 2 + 0.05, b, 0.058), ...way(0, 1), 0, 1, 0, w * 0.95, 0.03, 1.3);
        for (let m = 0; m < 9; m++) { brush.colour(mixColour(tone, random() < 0.5 ? c.stoneSun : c.rock, 0.35 + 0.35 * random())).shift(random.bell() * 0.04).stroke(...on(a + (random() - 0.5) * w, b + (random() - 0.5) * w, 0.045), face.x + random.bell() * 0.5, 0, face.z + random.bell() * 0.5, 0, 1, 0, 0.3 + 0.5 * random(), 0.1 + 0.14 * random(), 0.9); }
        for (let m = 0; m < (rim ? 9 : 3); m++) { brush.colour(random() < (rim ? 0.65 : 0.25) ? mixColour(c.moss, c.mossSun, random()) : mixColour(tone, random() < 0.5 ? c.stoneSun : c.rock, 0.5)).dab(...on(a + (random() - 0.5) * w, b + (random() - 0.5) * w, 0.05), 0, 1, 0, 0.12 + 0.2 * random(), 1.2, 1.7); }
      }
      for (let i = 0; i < n * 2; i++) for (const s of [-1, 1]) {
        const u = (i + 0.5) * w / 2 - L.half, dim = random() * 0.3;
        for (const [a, b, da, db] of [[s * L.half, u, 0, 1], [u, s * L.half, 1, 0]]) {
          const out = da ? way(0, s) : way(s, 0);
          if (tier !== 1) { brush.colour(mixColour(mixColour(c.stone, c.rockShade, 0.45 + dim), c.moss, random() < 0.35 ? 0.6 : 0)).shift(random.bell() * 0.03).block(...on(a, b, -L.tall * 0.42), ...way(da, db), ...out, w * 0.52, L.tall * 1.05, 2); continue; }
          brush.colour(c.stoneSun).stroke(...on(a + (da ? 0 : s * 0.01), b + (da ? s * 0.01 : 0), 0.02), ...way(da, db), ...out, w * 0.5, 0.05, 1.6);
          brush.colour(c.joint).stroke(...on(a + (da ? w * 0.25 : s * 0.02), b + (da ? s * 0.02 : w * 0.25), -L.tall * 0.4), 0, 1, 0, ...out, L.tall * 0.9, 0.04, 1.4);
        }
      }
      return { x: at.x, y: stoneY, z: at.z };
    },
  };

  // Leaves and petals that sail down between the trees, and pale specks that rise in the light.
  const CELL = 18, share = island.zones.list[zone.k].share;
  const drift = {
    name: 'jungle drift',
    tiers: [air.leaves, air.specks].map((one, n) => ({ perStroke: n ? 1 : 2, reach: n ? 18 : 24, keys: cellKeys(CELL, (x, z) => share(x, z) > 0.5) })),
    paint(brush, tier, { x: ox, z: oz }) {
      const { random } = brush, spec = tier ? air.specks : air.leaves;
      for (let i = 0; i < spec.count; i++) {
        const kind = random(), a = random() * 6.283, x = (random() - 0.5) * CELL, z = (random() - 0.5) * CELL, y = spec.tall * 0.5;
        if (tier) brush.colour(c.glow).dab(x, y, z, 0, 0, 1, 0.045 + 0.03 * random(), 0.9, 1);
        else brush.colour(kind < 0.45 ? c.fernSun : kind < 0.75 ? c.litterSun : c.petal).stroke(x, y, z, Math.cos(a), 0.5, Math.sin(a), Math.sin(a), 0.7, -Math.cos(a), 0.15, 0.08, 1.6);
      }
      return { x: ox, y: island.height(ox, oz) + 0.1, z: oz, flow: { way: [spec.wind, (tier ? 1 : -1) * spec.tall, spec.wind * 0.4], speed: spec.speed } };
    },
  };
  return [rock, falls, pool, stream, ledge, drift];
}
