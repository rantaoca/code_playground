// The jungle: winding tracks and clearings between dense parts, clear streams that run down to the sea, and near its middle a
// waterfall that drops into a pool, with the totem on a stone ledge beside it.
// Every number that can be tuned is in data/zones/jungle.json, under "shape". Its plants are in jungle-plants.js, what is
// painted besides them in jungle-paint.js.
import { clamp, mix, mixColour, smooth } from '../../lib/math.js';
import { hash, noise } from '../../lib/random.js';
import { curve, makeGrid } from '../island.js';
import { underEdge } from '../land.js';

function ground({ land, zone }) {
  const { seed, fine, temple, inland, bare, pathGap, pondEdge, start } = land, { shape } = zone.data, { rock: R, pool: P, ledge: L, stream: S } = shape;
  const winding = noise(hash(seed, 61)), leafy = noise(hash(seed, 62)), dapple = noise(hash(seed, 63)), banks = noise(hash(seed, 65));

  // The hills are lower here than in the meadow, or the streams would run through gorges.
  const base = (x, z, y = bare(x, z)) => y * shape.hills + 1.7 + 0.5 * fine(x * 0.05, z * 0.05);

  // Everything around the waterfall is measured from its foot. a: metres out in front of it. b: metres to the side, positive
  // towards the ledge with the totem, which is the side of the temple. The totem looks towards where you wake.
  const totem = land.totemAt(zone.data.totem), far = Math.hypot(start.x - totem.x, start.z - totem.z), face = { x: (start.x - totem.x) / far, z: (start.z - totem.z) / far };
  const hand = face.z * totem.x - face.x * totem.z < 0 ? 1 : -1, beside = { x: face.z * hand, z: -face.x * hand };
  const middle = { x: totem.x - face.x * L.ahead - beside.x * L.beside, z: totem.z - face.z * L.ahead - beside.z * L.beside };
  const spot = (a, b) => ({ x: middle.x + face.x * a + beside.x * b, z: middle.z + face.z * a + beside.z * b });
  const aOf = (x, z) => (x - middle.x) * face.x + (z - middle.z) * face.z, bOf = (x, z) => (x - middle.x) * beside.x + (z - middle.z) * beside.z;
  const poolAt = spot(P.ahead, 0), floorY = Math.max(base(poolAt.x, poolAt.z), 2.6), level = floorY - 0.3, topY = floorY + R.tall;
  const near = (x, z, r = 46) => Math.abs(x - middle.x) < r && Math.abs(z - middle.z) < r; // whether any of it can matter here

  // The rock wall bends around the pool like two arms. front is where it stands at b.
  const front = (b) => R.ahead + R.curve * b * b;
  const rough = (x, z) => 0.9 * fine(x * 0.17, z * 0.17) + 0.35 * fine(x * 0.5, z * 0.5);
  const rise = (x, z) => {
    if (!near(x, z)) return 0;
    const a = aOf(x, z), b = bOf(x, z), wide = Math.abs(b);
    if (a > 12 || a < -R.back - 16 || wide > R.half + 18) return 0;
    const line = a - front(Math.min(wide, R.half)) + rough(x, z) * smooth(1.7, 4.5, wide);
    return (1 - smooth(-0.9, 0.9, line)) * smooth(-R.back - 15, -R.back, a) * (1 - smooth(R.half - 5, R.half + 13, wide));
  };
  const poolEdge = (x, z) => { const a = aOf(x, z) - P.ahead, b = bOf(x, z); return Math.sqrt(a * a * 1.25 + b * b) - P.radius * (1 + 0.14 * fine(x * 0.2 + 9, z * 0.2)); };
  // The brook above the falls: from a spring on the rock to its edge.
  const brook = (x, z) => { const a = aOf(x, z), b = bOf(x, z) - 0.5 * Math.sin(a * 0.7); return a > R.ahead + 0.6 || a < -R.back ? 9 : Math.max(Math.abs(b) - shape.fall.wide * 0.42, -R.back + 3 - a); };
  const slabGap = (x, z) => (near(x, z) ? Math.max(Math.abs(aOf(x, z) - L.ahead), Math.abs(bOf(x, z) - L.beside)) - L.half : 99);

  // Streams: from the pool and from a few springs, each down to the sea or into another one.
  const streams = layStreams(), stretch = makeGrid(16), NONE = { gap: 99, half: 1, low: 0, s: 0, dx: 1, dz: 0, side: 1 }, flow = { ...NONE };
  for (const list of streams) for (let i = 1; i < list.length; i++) { const p = list[i - 1], q = list[i], ex = q.x - p.x, ez = q.z - p.z; stretch.add({ p, q, ex, ez, long: ex * ex + ez * ez }, (p.x + q.x) / 2, (p.z + q.z) / 2, Math.hypot(ex, ez) / 2 + 13); }
  // The nearest stretch of stream. Always the same object, so nothing new is made for each step.
  function toStream(x, z) {
    const list = stretch.at(x, z); if (!list.length) return NONE;
    let best = 169, one = null, at = 0;
    for (let i = 0; i < list.length; i++) {
      const { p, ex, ez, long } = list[i], ax = x - p.x, az = z - p.z, t = clamp((ax * ex + az * ez) / long), dx = ax - ex * t, dz = az - ez * t, d = dx * dx + dz * dz;
      if (d < best) { best = d; one = list[i]; at = t; }
    }
    if (!one) return NONE;
    const { p, q, ex, ez, long } = one, l = Math.sqrt(long);
    flow.gap = Math.sqrt(best); flow.low = mix(p.low, q.low, at); flow.half = mix(p.half, q.half, at); flow.s = mix(p.s, q.s, at); flow.dx = ex / l; flow.dz = ez / l; flow.side = (x - p.x) * -ez + (z - p.z) * ex > 0 ? 1 : -1;
    return flow;
  }
  function layStreams() {
    // Which way water runs: from the sea inland, always over the lowest land next. So every square knows its way down.
    const G = 12, W = Math.ceil(land.half / G) + 1, way = new Map(), heap = [], keyOf = (i, j) => (i + 512) * 1024 + j + 512;
    const put = (one) => { let k = heap.push(one) - 1; while (k && heap[(k - 1) >> 1].y > one.y) { heap[k] = heap[(k - 1) >> 1]; k = (k - 1) >> 1; } heap[k] = one; };
    const take = () => { const top = heap[0], last = heap.pop(); if (heap.length) { let k = 0; for (;;) { let c = 2 * k + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1].y < heap[c].y) c++; if (heap[c].y >= last.y) break; heap[k] = heap[c]; k = c; } heap[k] = last; } return top; };
    const inZone = (x, z) => { const r = Math.hypot(x, z), t = Math.abs(Math.atan2(zone.centre.x * z - zone.centre.z * x, zone.centre.x * x + zone.centre.z * z)); return r > 62 && t < zone.data.place.wide / 2 - 14 / r; };
    const rockGap = (x, z) => Math.hypot(aOf(x, z) + R.back * 0.3, bOf(x, z));
    for (let i = -W; i <= W; i++) for (let j = -W; j <= W; j++) {
      const x = i * G, z = j * G, d = inland(x, z);
      if (d > 0 && d < G * 1.5 && inZone(x, z) && land.cliffAt(x, z) < 0.02 && land.shelves.every((one) => Math.hypot(one.x - x, one.z - z) > 34)) { way.set(keyOf(i, j), null); put({ i, j, y: 0 }); }
    }
    while (heap.length) {
      const { i, j, y } = take();
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const key = keyOf(i + a, j + b), x = (i + a) * G, z = (j + b) * G;
        if (way.has(key) || !inZone(x, z) || inland(x, z) < 0 || land.cliffAt(x, z) > 0.02 || rockGap(x, z) < 19) continue;
        way.set(key, [i, j]); put({ i: i + a, j: j + b, y: Math.max(y + 0.05, base(x, z)) + (a && b ? 0.03 : 0) });
      }
    }
    const lists = [], gapTo = (x, z) => { let least = 1e9, at = null; for (const list of lists) for (const p of list) { const d = Math.hypot(p.x - x, p.z - z); if (d < least) { least = d; at = p; } } return { least, at }; };
    const run = (from, low, wide) => {
      let best = null, least = 1e9; for (const key of way.keys()) { const i = (key >> 10) - 512, j = (key & 1023) - 512, d = Math.hypot(i * G - from.x, j * G - from.z); if (d < least) { least = d; best = [i, j]; } }
      const points = [from]; let joins = null;
      for (let at = best; at; at = way.get(keyOf(at[0], at[1]))) {
        const h = hash(seed, 66, at[0], at[1]), x = at[0] * G + ((h & 255) / 255 - 0.5) * 8, z = at[1] * G + ((h >>> 8 & 255) / 255 - 0.5) * 8;
        if (points.length === 1 && Math.hypot(x - from.x, z - from.z) < 9) continue;
        const { least, at: other } = gapTo(x, z);
        if (least < 9) { joins = other; points.push({ x: other.x, z: other.z }); break; }
        points.push({ x, z });
      }
      if (!joins) { const p = points.at(-1); let k = 1; while (inland(p.x * k, p.z * k) > -6) k += 0.004; points.push({ x: p.x * k, z: p.z * k }); } // out over the beach
      if (points.length < 4) return false;
      const list = curve(points, 4); let s = 0;
      list.forEach((p, i) => {
        if (i) s += Math.hypot(p.x - list[i - 1].x, p.z - list[i - 1].z);
        low = Math.max(0.03, Math.min(low - 0.012, base(p.x, p.z) - 0.42, inland(p.x, p.z) < 26 ? 0.05 + 0.055 * Math.max(0, inland(p.x, p.z) - 4) : 99));
        Object.assign(p, { s, low, half: S.half * mix(wide, 1, smooth(0, 70, s)) * (0.85 + 0.35 * Math.sin(s * 0.37) ** 2) });
      });
      if (joins) for (const p of list) { p.low = Math.max(p.low, joins.low); if (p.low > base(p.x, p.z) - 0.2) return false; } // it would have to run on a dam
      lists.push(list); return true;
    };
    run(spot(P.ahead + 2, -P.radius * 0.8), level, 1);
    // Springs where the most jungle has no stream near.
    const dry = [], places = []; let done = 0; // gap: metres to the nearest stream so far, or to the coast or the falls
    for (const key of way.keys()) { const x = ((key >> 10) - 512) * G, z = ((key & 1023) - 512) * G, d = inland(x, z); if (d >= 90 && x * x + z * z >= 8100) places.push({ x, z, gap: Math.min(d * 0.8, Math.hypot(aOf(x, z), bOf(x, z)) - 20), more: hash(seed, 67, key) & 15 }); }
    for (let n = 0, tries = 0; n < S.springs && tries < 10; tries++) {
      for (; done < lists.length; done++) for (const at of places) { let least = 1e18; for (const p of lists[done]) { const dx = p.x - at.x, dz = p.z - at.z; least = Math.min(least, dx * dx + dz * dz); } at.gap = Math.min(at.gap, Math.sqrt(least)); }
      let best = null, most = 45;
      for (const at of places) if (at.gap + at.more > most && !dry.some((one) => Math.hypot(one.x - at.x, one.z - at.z) < 24)) { most = at.gap + at.more; best = { x: at.x, z: at.z }; }
      if (!best) break;
      if (run(best, base(best.x, best.z) - 0.35, 0.45)) n++; else dry.push(best);
    }
    return lists;
  }

  // Where a path crosses a stream the ground is higher, so the stepping stones there lie just under your feet.
  const ford = (x, z) => 1 - smooth(0.75, 1.25, pathGap(x, z));
  const beyond = {
    height(x, z, y) {
      const f = toStream(x, z); if (f.gap > 13) return y;
      const { gap, half, low } = f, above = Math.max(0, y - low), bank = half + 1.3 + above * 1.6, bed = low - S.deep * (1 - (Math.min(gap, half) / half) ** 2 * 0.75);
      if (gap > bank || (near(x, z) && (poolEdge(x, z) < -1.5 || slabGap(x, z) < 0.4 || rise(x, z) > 0.5)) || pondEdge(x, z) < 0) return y;
      const k = 1 - smooth(half * 0.95, bank, gap); y = mix(Math.max(y, bed), gap < half ? bed : low + 0.1, k);
      return gap < half + 0.8 ? Math.max(y, mix(y, low - 0.05, ford(x, z))) : y;
    },
    water(x, z) {
      if (near(x, z)) { if (rise(x, z) > 0.9) return brook(x, z) < 0.2 ? topY - 0.08 : -100; if (poolEdge(x, z) < 0.9) return level; }
      const f = toStream(x, z); return f.gap < f.half + 0.3 ? f.low : -100;
    },
    wet: (x, z) => { const f = toStream(x, z), gap = f.gap - f.half; return near(x, z) ? Math.min(gap, poolEdge(x, z), rise(x, z) > 0.9 ? brook(x, z) : 99) : gap; },
    // The nearest place in the water, to walk to and drink.
    nearest(x, z) {
      if (near(x, z) && poolEdge(x, z) < toStream(x, z).gap - toStream(x, z).half) return { x: poolAt.x, z: poolAt.z, radius: P.radius };
      let best = null, least = 1e9; for (const list of streams) for (const p of list) { const d = Math.hypot(p.x - x, p.z - z); if (d < least) { least = d; best = p; } } return { x: best.x, z: best.z, radius: best.half };
    },
  };

  const height = (x, z, y) => {
    y = base(x, z, y);
    if (!near(x, z)) return y;
    // The cove in front of the rock is level, so there is room to fight.
    y = mix(y, floorY + 0.12 * fine(x * 0.2, z * 0.2), 1 - smooth(shape.cove * 0.62, shape.cove, Math.hypot(aOf(x, z) - P.ahead - 2, bOf(x, z) * 0.9)));
    const up = rise(x, z);
    if (up > 0) {
      y = mix(y, topY + 0.35 * fine(x * 0.3, z * 0.3), up);
      const b = brook(x, z); if (b < 1.2 && up > 0.9) y = mix(y, topY - 0.4, 1 - smooth(-0.3, 1.2, b));
    }
    const p = poolEdge(x, z), slab = slabGap(x, z);
    if (p < 2.7 && up < 0.5) y = Math.min(y, mix(level - P.deep, floorY + 0.1, smooth(-P.radius * 0.62, 2.7, p)));
    return slab < 0.5 && up < 0.6 ? mix(y, floorY + L.tall, 1 - smooth(0, 0.5, slab)) : y;
  };

  // Tracks follow the lines where a slow noise is zero. Those wind, branch and close into loops by themselves. gap: metres to
  // the middle of the nearest one, or of a real path.
  const k = 1 / shape.tracks;
  const trackGap = (x, z) => {
    const e = 0.6, n = winding(x * k, z * k), gx = (winding((x + e) * k, z * k) - n) / e, gz = (winding(x * k, (z + e) * k) - n) / e;
    return Math.min(Math.abs(n) / Math.max(0.012, Math.sqrt(gx * gx + gz * gz)), pathGap(x, z) - 0.3);
  };

  // Clearings: one in most squares of the grid, each moved onto the nearest track.
  const G = shape.clearing.apart, clearings = new Map();
  const clearingIn = (i, j) => {
    const key = i * 4096 + j, known = clearings.get(key); if (known !== undefined) return known;
    const h = hash(seed, 64, i, j); let x = (i + 0.2 + 0.6 * ((h & 255) / 255)) * G, z = (j + 0.2 + 0.6 * ((h >>> 8 & 255) / 255)) * G;
    for (let n = 0; n < 4; n++) { const v = winding(x * k, z * k), gx = (winding(x * k + 0.02, z * k) - v) / 0.02, gz = (winding(x * k, z * k + 0.02) - v) / 0.02, l = Math.max(0.15, gx * gx + gz * gz); x -= clamp(v * gx / l, -0.2, 0.2) / k; z -= clamp(v * gz / l, -0.2, 0.2) / k; }
    const made = (h >>> 16 & 255) / 255 < shape.clearing.chance ? { x, z, r: mix(shape.clearing.size[0], shape.clearing.size[1], (h >>> 24) / 255) } : null;
    clearings.set(key, made); return made;
  };
  // Metres to the edge of the nearest open place: negative inside one.
  const openGap = (x, z) => {
    let best = near(x, z, 60) ? Math.hypot(aOf(x, z) - P.ahead - 3, bOf(x, z) - 3) - shape.cove * 0.72 : 99;
    const i = Math.floor(x / G), j = Math.floor(z / G);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) { const o = clearingIn(a, b); if (o) best = Math.min(best, Math.hypot(x - o.x, z - o.z) - o.r * (1 + 0.18 * fine(x * 0.13, z * 0.13))); }
    return best;
  };

  // How bright the light falls here, 0 to 1: patches of sun between shade, wide open in clearings.
  const lit = (x, z) => clamp(smooth(0.14, 0.4, dapple(x * 0.23, z * 0.23) + 0.45 * dapple(x * 0.62, z * 0.62)) * 0.9 + 0.45 * (1 - smooth(-5, 2, openGap(x, z))) - 0.05);
  // How dense it is: 0 on tracks, in clearings and along water, 1 where it slows you down and hides you.
  const thick = (x, z) => smooth(0.6, 3, openGap(x, z)) * smooth(0.9, 2.6, trackGap(x, z)) * smooth(0.4, 2.5, beyond.wet(x, z)) * (rise(x, z) > 0.02 ? 0 : 1);
  // Banks of mist that wander between the trees, dark and thick. None at the waterfall.
  const gloom = (x, z, clock) => smooth(0.2, 0.5, banks(x * 0.0125 + clock * 0.0021, z * 0.0125 - clock * 0.0013) + 0.12 * banks(x * 0.05, z * 0.05 + clock * 0.004)) * smooth(26, 50, Math.hypot(x - middle.x, z - middle.z)) * smooth(60, 85, Math.hypot(x, z));

  // Lookouts: from half of the clearings and from places along every path a gap between the trees shows the top of the temple,
  // so nobody gets lost. Only trees that would stand in that line are missing.
  /** @type {any} */ let lookouts = null;
  const inView = ([wide, tall], x, z) => {
    if (!lookouts) {
      lookouts = makeGrid(32); const { apart, high } = shape.lookout, add = (at) => { const r = Math.hypot(at.x, at.z); if (r > 60 && zone.share(at.x, at.z) > 0.3) { const ux = -at.x / r, uz = -at.z / r, long = Math.min(r - temple.foot, 24 * r / high); lookouts.add({ x: at.x, z: at.z, ux, uz, long, climb: high / r }, at.x + ux * long / 2, at.z + uz * long / 2, long / 2 + 8); } };
      const n = Math.ceil(land.half / G); for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const one = clearingIn(i, j); if (one && (hash(seed, 68, i, j) & 255) < 128) add(one); }
      for (const trail of land.trails) { let since = apart * 0.6; for (let i = 1; i < trail.length; i++) { since += Math.hypot(trail[i].x - trail[i - 1].x, trail[i].z - trail[i - 1].z); if (since > apart) { since = 0; add(trail[i]); } } }
    }
    for (const at of lookouts.at(x, z)) { const dx = x - at.x, dz = z - at.z, t = dx * at.ux + dz * at.uz; if (t > -wide && t < at.long && Math.abs(dx * at.uz - dz * at.ux) < wide && 1.6 + (t - wide) * at.climb < tall + 2) return true; }
    return false;
  };

  // Good places to live: clearings far from each other. The first one is on the way to the totem.
  let dens = null;
  const den = (n) => {
    if (!dens) {
      const all = [], m = Math.ceil(land.half / G), room = (at) => [0, 1, 2, 3, 4, 5].every((i) => zone.share(at.x + Math.cos(i * 1.047) * 14, at.z + Math.sin(i * 1.047) * 14) > 0.95);
      for (let i = -m; i <= m; i++) for (let j = -m; j <= m; j++) { const at = clearingIn(i, j); if (at && Math.hypot(at.x, at.z) > temple.foot + 45 && beyond.wet(at.x, at.z) > 1 && room(at)) all.push({ at, far: Math.hypot(at.x - totem.x, at.z - totem.z) }); }
      all.sort((a, b) => Math.abs(a.far - 40) - Math.abs(b.far - 40)); dens = all.splice(0, 1).map(({ at }) => at);
      const apart = (at) => Math.min(...dens.map((one) => Math.hypot(one.x - at.x, one.z - at.z)));
      while (all.length && dens.length < 12) { all.sort((a, b) => apart(b.at) - apart(a.at)); dens.push(all.shift().at); }
    }
    return dens[n % Math.max(1, dens.length)] ?? middle;
  };

  const grow = (rule, x, z, chance) => {
    const up = rise(x, z); if (up > 0.02 && up < 0.97) return 0;
    const wet = beyond.wet(x, z); if (wet < (rule.wet ?? 0.5)) return 0;
    if (slabGap(x, z) < (rule.solid ? 1.6 : 0.4)) return 0;
    const [from, to] = rule.open ?? [0, 99], open = openGap(x, z); if (open < from - 0.8 || open > to + 1) return 0;
    if (trackGap(x, z) < (rule.trackGap ?? 0.8)) return 0;
    if (rule.banks && wet < 5) chance = Math.max(chance, rule.banks * (1 - smooth(2, 5, wet)));
    chance *= smooth(from - 0.8, from + 0.8, open) * (1 - smooth(to - 1, to + 1, open));
    if (rule.view && chance > 0 && inView(rule.view, x, z)) return 0;
    return chance;
  };

  // Single pieces with a place of their own: ruins around the pool, stepping stones, and stones at each spring.
  const placed = (island) => {
    const pieces = shape.pieces.map((piece) => ({ ...piece, ...spot(piece.a, piece.b), yaw: -Math.atan2(face.z, face.x) + piece.yaw })), steps = [];
    for (const trail of island.trails) for (let i = 1; i < trail.length; i++) {
      const p = trail[i - 1], q = trail[i], long = Math.hypot(q.x - p.x, q.z - p.z);
      for (let s = 0; s < long; s += 0.35) {
        const x = mix(p.x, q.x, s / long), z = mix(p.z, q.z, s / long), f = toStream(x, z);
        if (f.gap > f.half + 0.6 || island.pondEdge(x, z) < 0.5 || (near(x, z) && poolEdge(x, z) < 1) || steps.some((one) => Math.hypot(one.x - x, one.z - z) < 0.98)) continue;
        steps.push({ kind: 'step', x, z, y: f.low + 0.01, size: 1 + 0.18 * fine(x * 3, z * 3), variant: steps.length % 2, yaw: s * 9 + i });
      }
    }
    for (const list of streams.slice(1)) for (let n = 0; n < 3; n++) { const p = list[0], w = Math.atan2(-list[2].z + p.z, -list[2].x + p.x) + (n - 1) * 1.1; pieces.push({ kind: 'mossrock', x: p.x + Math.cos(w) * 1.5, z: p.z + Math.sin(w) * 1.5, size: 0.9 + 0.25 * n, variant: n, yaw: w }); }
    return [...pieces, ...steps];
  };

  // Ground: leaf litter in the shade, bright moss where the light falls, damp earth on the tracks, wet stones along the water.
  const soil = (brush, at, c) => {
    const { x, z, X, Y, Z, n, slope, size, width, long, blades, light, dark, wet } = at, { random } = brush, up = rise(x, z);
    const track = trackGap(x, z), open = openGap(x, z), sunny = lit(x, z) * (1 - dark * 0.35), broad = leafy(x * 0.06, z * 0.06), slab = slabGap(x, z);
    const steep = smooth(0.34, 0.5, slope), earth = Math.max(1 - smooth(0.7, 1.55, track + at.fine * 0.45), at.paved) * (1 - 0.45 * smooth(2, -3, open));
    if (blades) {
      if (steep > 0.4 || wet < 0.25 || slab < 0.1 || random() < earth * 1.3 || random() > 0.16 + 0.6 * sunny) return true;
      const tone = mixColour(mixColour(c.fernDeep, c.fern, clamp(0.35 + broad * 0.6 + random() * 0.4)), c.fernSun, sunny * (0.35 + 0.5 * random()));
      brush.colour(random() < 0.1 ? mixColour(tone, c.litterSun, 0.4) : tone).shift(random.bell() * 0.035, random.bell() * 0.015);
      if (random() < 0.45) { const a = random() * 6.283; brush.stroke(X, Y + blades * 0.42, Z, Math.cos(a), 0.25, Math.sin(a), -Math.cos(a) * 0.3, 1, -Math.sin(a) * 0.3, blades * 0.9, blades * 0.42, 1.2); } // broad little leaves among the blades
      else brush.tuft(X, Y, Z, blades * (0.55 + 0.5 * random()) * (0.75 + 0.35 * smooth(-3, 2, open)), width * 1.5, size * 0.5);
      return true;
    }
    if (up > 0.03 && up < 0.97 && slope > 0.3 && size < 6) return true; // the rock wall: jungle-paint.js
    if (random() < steep) {
      const tone = mixColour(light > 0 ? c.rock : c.rockShade, c.rockDeep, clamp(0.25 + at.fine * 0.6));
      brush.colour(random() < 0.45 ? mixColour(tone, c.moss, 0.65) : tone).shift(random.bell() * 0.05, random.bell() * 0.015);
      const falls = random() < 0.7, slid = underEdge(at.island, x, at.y, z, n, falls ? long * 0.8 : width), a = X + slid[0], b = Y + slid[1], e = Z + slid[2];
      if (falls) brush.stroke(a, b, e, n.x * n.y, -(n.x * n.x + n.z * n.z) - 0.01, n.z * n.y, n.x, n.y, n.z, long * 0.8, width * 1.2, 1.4); else brush.stroke(a, b, e, at.dx, 0, at.dz, n.x, n.y, n.z, long, width, 1.3);
      return true;
    }
    let tone;
    if (slab < 0.3) tone = mixColour(c.stone, random() < 0.3 ? c.moss : c.stoneSun, 0.35 + 0.4 * random());
    else if (wet < 0.5) { // under clear water and at its edge: pebbles, sand and green stones
      const kind = random(); tone = mixColour(kind < 0.35 ? c.pebble : kind < 0.7 ? c.bed : c.bedDeep, c.moss, 0.25 * random());
      if (size < 3) { brush.colour(mixColour(tone, c.bedDeep, clamp(-wet * 0.4))).shift(random.bell() * 0.07).dab(X, Y + 0.01, Z, n.x, n.y, n.z, Math.min(0.55, width * (0.6 + 0.6 * random())), 1.35, 1.25); return true; }
    } else if (random() < earth) tone = mixColour(mixColour(c.earth, c.earthSun, sunny * 0.8), c.litter, 0.3 * random());
    else {
      const mossy = clamp(0.42 + broad * 0.8 + at.fine * 0.4 + 0.35 * smooth(3, -2, open));
      tone = mixColour(mixColour(c.litter, c.mossDeep, clamp(mossy * 1.5)), c.moss, clamp(mossy * 1.3 - 0.5));
      tone = mixColour(tone, mixColour(c.mossSun, c.glow, random() * 0.3), sunny * 0.78);
      if (random() < 0.13) tone = mixColour(tone, random() < 0.5 ? c.litterSun : c.fernDeep, 0.6);
    }
    tone = mixColour(tone, c.shadow, clamp(0.46 - sunny * 0.6 + dark * 0.2, 0, 0.58));
    brush.colour(tone).shift(light * 0.35 + random.bell() * 0.035, random.bell() * 0.015);
    if (size < 0.7 && random() < 0.3) { // fallen leaves and petals near your feet
      const kind = random(); brush.colour(kind < 0.5 ? c.litterSun : kind < 0.75 ? c.fernSun : kind < 0.9 ? c.litter : c.petal).shift(random.bell() * 0.05).dab(X, Y + 0.02, Z, n.x, n.y, n.z, 0.05 + 0.06 * random(), 1.4, 1.9);
      return true;
    }
    brush.stroke(X, Y, Z, at.dx, 0, at.dz, n.x, n.y, n.z, long * 1.05, width * 1.1, 1.3, random.bell() * size * 0.14);
    return true;
  };

  return {
    height, beyond, grow, placed, soil, gloom, den, hidden: thick,
    slow: (x, z) => mix(1, shape.thicket, thick(x, z)),
    // For what is painted here, for its animals and for the tests.
    // Trails go around the pool and the rock of the falls.
    blocks: [{ ...spot(-14, 0), radius: 28 }],
    shape, spot, aOf, bOf, front, rough, rise, brook, poolEdge, poolAt, level, topY, floorY, streams, toStream, slabGap, face, beside, middle, totem, openGap, trackGap, clearingIn, lit, near, tint: (rule, x, z) => (rule.near ? lit(x, z) - 0.42 : 0),
  };
}

const FAR = { giant: { high: 15.5, wide: 8.6, stem: true }, canopy: { high: 9.6, wide: 6.6, share: 0.5 }, treefern: { high: 3, wide: 2.6 }, mossrock: { high: 0.9, wide: 1.6, stone: true }, broadleaf: { high: 1, wide: 1.4 } };
export default { ground, far: FAR, late: () => import('./jungle-late.js') };
