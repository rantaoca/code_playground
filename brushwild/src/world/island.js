// The shape of an island, worked out from its seed: coast, hills, pond, path and temple.
// Pure maths with no drawing, so the page (for walking), the workers (for painting) and the tests share it.
import { clamp, mix, smooth, TAU, turnTo } from '../lib/math.js';
import { hash, noise, rng } from '../lib/random.js';
import { makeZones } from './zones.js';

export const PLANT_CELL = 16;
const WAYS = 4096; // directions in which the coast is measured

// zones: the files of its zones (see zones.js).
export function makeIsland(seed, spec, specs = []) {
  const half = spec.size / 2;
  const coastNoise = noise(hash(seed, 1)), hillNoise = noise(hash(seed, 2)), fine = noise(hash(seed, 3)), patchNoise = noise(hash(seed, 4));
  const random = rng(hash(seed, 5));

  // You wake at the end of `out` from the middle, looking inland at the temple. `right` is on your right hand.
  const angle = random() * Math.PI * 2;
  const out = { x: Math.cos(angle), z: Math.sin(angle) };
  const side = random() < 0.5 ? -1 : 1;
  const right = { x: out.z, z: -out.x };
  const spot = (inland, across) => ({ x: -out.x * inland + right.x * across, z: -out.z * inland + right.z * across });

  // How far the coast is from the middle, for every direction, worked out once: this is asked for every stroke. A long bay cuts in
  // where you start, so the beach you wake on is near the temple although the island is large.
  const { head, from: arms, to: mouth } = spec.bay, shore = new Float32Array(WAYS + 1), lean = new Float32Array(WAYS + 1), crag = new Float32Array(WAYS + 1), crest = new Float32Array(WAYS + 1);
  // Sea cliffs: in which direction, how far to both sides and how tall. One is the headland on an arm of the bay, which you see from the start.
  const cliffs = [{ at: -side * 0.92, wide: 0.17, tall: 15 }, { at: Math.PI + (random() - 0.5) * 1.1, wide: 0.42, tall: 17 }, { at: side * (1.75 + 0.3 * (random() - 0.5)), wide: 0.2, tall: 12 }];
  for (let i = 0; i < WAYS; i++) {
    const w = i / WAYS * TAU, off = Math.abs(turnTo(0, w)), ux = Math.cos(angle + w), uz = Math.sin(angle + w), bay = 1 - smooth(arms, mouth, off);
    const open = 0.93 + coastNoise(ux * 1.4 + 7, uz * 1.4) * 0.12 + coastNoise(ux * 4, uz * 4 + 3) * 0.05 + coastNoise(ux * 13 + 20, uz * 13) * 0.012;
    shore[i] = half * mix(open, head + coastNoise(ux * 9, uz * 9 + 40) * 0.02 * smooth(0.05, 0.3, off), bay);
    for (const cliff of cliffs) { const share = 1 - smooth(cliff.wide * 0.6, cliff.wide, Math.abs(turnTo(cliff.at, w))); if (share > crag[i]) { crag[i] = share; crest[i] = cliff.tall; } }
  }
  shore[WAYS] = shore[0]; crag[WAYS] = crag[0]; crest[WAYS] = crest[0];
  for (let i = 0; i <= WAYS; i++) lean[i] = Math.hypot(1, (shore[(i + 1) % WAYS] - shore[(i + WAYS - 1) % WAYS]) / (2 * TAU / WAYS) / shore[i]);
  const wayOf = (x, z) => { const t = (Math.atan2(z, x) - angle) / TAU; return (t - Math.floor(t)) * WAYS; };
  const read = (list, way) => { const i = Math.min(WAYS - 1, Math.floor(way)); return list[i] + (list[i + 1] - list[i]) * (way - i); };
  const coast = (ux, uz) => read(shore, wayOf(ux, uz));
  // Metres inland from the waterline. Negative out at sea. Where the coast runs slantwise, the way to it is shorter than the way
  // straight out from the middle: lean says by how much.
  const inland = (x, z) => { const way = wayOf(x, z); return (read(shore, way) - Math.sqrt(x * x + z * z)) / read(lean, way); };
  // A place by how far along the coast it is from where you wake, in radians, away from the pond, and how far inland.
  const beside = (around, far) => { const c = Math.cos(around), s = -side * Math.sin(around); return ashore(out.x * c + right.x * s, out.z * c + right.z * s, far); };
  // Points along the waterline all round the island, about so many metres apart.
  const shoreline = (step) => { const list = []; let w = 0; while (w < TAU) { const ux = Math.cos(angle + w), uz = Math.sin(angle + w), way = w / TAU * WAYS, r = read(shore, way); list.push({ x: ux * r, z: uz * r }); w += step / (r * read(lean, way)); } return list; };
  // The place in the direction (ux, uz) from the middle that lies this many metres inland.
  const ashore = (ux, uz, far) => { const way = wayOf(ux, uz), r = read(shore, way) - far * read(lean, way); return { x: ux * r, z: uz * r }; };

  const startShore = coast(out.x, out.z);
  const start = { x: out.x * (startShore - 13), z: out.z * (startShore - 13) };
  const place = (ahead, across) => ({ x: start.x - out.x * ahead + right.x * across, z: start.z - out.z * ahead + right.z * across });

  // The sun stands behind you and to one side, so the temple's front is lit and one flank is in shade.
  const sun = (() => {
    const x = out.x * 0.62 - right.x * side * 0.62, z = out.z * 0.62 - right.z * side * 0.62, y = 0.78;
    const l = Math.hypot(x, y, z);
    return { x: x / l, y: y / l, z: z / l };
  })();

  // How much of a sea cliff is here, 0 to 1. Further inland its back is ordinary land.
  const cliffAt = (x, z) => { const share = read(crag, wayOf(x, z)); return share > 0 ? share * (1 - smooth(55, 85, inland(x, z))) : 0; };

  // The knife stands in the sand, straight ahead of where you wake, with its broad side towards you.
  const knifeAt = place(5.2, side * 0.3);
  const pondAt = place(29, side * 9.5);
  const pond = { x: pondAt.x, z: pondAt.z, radius: 9.5, level: 0.95 };
  // All fresh water you can drink from: the pond near the start, then those all over the island (see spreadPonds), then the pools of the zones.
  const pools = [pond], nearPools = makeGrid(48), NONE_NEAR = 40;
  const addPool = (pool) => { pools.push(pool); nearPools.add(pool, pool.x, pool.z, pool.radius + 31); };
  nearPools.add(pond, pond.x, pond.z, pond.radius + 31);
  // Distance from a pool's edge: negative inside. The edge wobbles.
  const edgeOf = (pool, x, z) => {
    const dx = x - pool.x, dz = z - pool.z, d = Math.sqrt(dx * dx + dz * dz);
    if (d > pool.radius + 30.5) return d - pool.radius;
    return d - pool.radius * (1 + 0.2 * fine(x * 0.11 + 40, z * 0.11));
  };
  // How far the edge of the nearest pool is. Where none is within 30 m it only says that it is far.
  const pondEdge = (x, z) => { const list = nearPools.at(x, z); let least = NONE_NEAR; for (let i = 0; i < list.length; i++) least = Math.min(least, edgeOf(list[i], x, z)); return least; };
  // The nearest pool, however far.
  const poolAt = (x, z) => { let best = pond, least = 1e9; for (const pool of pools) { const far = edgeOf(pool, x, z); if (far < least) { least = far; best = pool; } } return best; };

  // The open strip between where you wake and the pond, so its water shows from there.
  const toPond = (x, z) => {
    const ax = pond.x - start.x, az = pond.z - start.z, l = Math.hypot(ax, az), t = ((x - start.x) * ax + (z - start.z) * az) / (l * l);
    if (t < 0 || t > 1) return 99;
    return Math.hypot(x - start.x - ax * t, z - start.z - az * t) - 1.5 - 7 * t;
  };

  // The temple is turned a little, so you always see two of its sides at once.
  const turn = Math.atan2(out.z, out.x) + side * 0.3;
  const temple = makeTemple(spec, turn);

  // The path: from the beach, around the open side of the pond, to the foot of the temple's front stairs.
  const door = { x: temple.front.x * (temple.foot + 5), z: temple.front.z * (temple.foot + 5) }, ahead = Math.hypot(start.x, start.z) - temple.foot;
  const before = place(ahead - 21, 0), bends = [place(5, 0), place(15, -side * 2.5), place(30, -side * 5.5), place(50, side * 1 + random.range(-3, 3)), place(68, -side * 4 + random.range(-3, 3)), { x: mix(before.x, door.x, 0.6), z: mix(before.z, door.z, 0.6) }, door];
  const path = curve(bends, 9), trails = [path], steps = makeGrid(32);
  const addTrail = (points, thin) => { for (let i = 1; i < points.length; i++) { const a = points[i - 1], b = points[i], ex = b.x - a.x, ez = b.z - a.z; steps.add({ x: a.x, z: a.z, ex, ez, long: ex * ex + ez * ez, thin }, (a.x + b.x) / 2, (a.z + b.z) / 2, Math.sqrt(ex * ex + ez * ez) / 2 + 10); } };
  addTrail(path, 0);
  // How far the middle of the nearest path is. Trails are narrower, so their middle seems further away. Beyond 10 m it only says that it is far.
  const pathGap = (x, z, thin = 0) => { // with thin above 0, only trails count
    const list = steps.at(x, z); let best = 99;
    for (let i = 0; i < list.length; i++) {
      const one = list[i]; if (one.thin < thin) continue;
      const ax = x - one.x, az = z - one.z, t = clamp((ax * one.ex + az * one.ez) / one.long), dx = ax - one.ex * t, dz = az - one.ez * t, d = Math.sqrt(dx * dx + dz * dz) + one.thin;
      if (d < best) best = d;
    }
    return best;
  };

  // Rocky shelves in the surf, with pools the tide has left. The first lies on the pond's side of where you wake.
  const shelves = makeShelves({ random: rng(hash(seed, 6)), side, angle, ashore, crag: (x, z) => read(crag, wayOf(x, z)), avoid: specs.filter((zone) => zone.totem).map(({ totem }) => side * totem.around) });
  // How much of a shelf is here, 0 to 1, given how far inland it is.
  const shelfAt = (x, z, d) => { if (d < -8 || d > 12) return 0; for (const one of shelves) { const dx = x - one.x, dz = z - one.z, far = Math.sqrt(dx * dx + dz * dz); if (far < 24) return (1 - smooth(13, 21, far + 3 * fine(x * 0.2, z * 0.2))) * smooth(-7.5, -4, d) * (1 - smooth(6, 10, d)); } return 0; };
  // Whether the ground is the bare rock of a shelf, not sand.
  const onRock = (x, z, d) => { const shelf = shelfAt(x, z, d); return shelf > 0 && shelf + fine(x * 0.35, z * 0.35) * 0.2 > 0.42; };
  // How far the edge of the nearest tide pool is, below 0 inside, 99 where there is none near.
  const tideEdge = (x, z) => { let least = 99; for (const one of shelves) if (Math.abs(x - one.x) < 28 && Math.abs(z - one.z) < 28) for (const pool of one.pools) { const dx = x - pool.x, dz = z - pool.z, d = Math.sqrt(dx * dx + dz * dz); least = Math.min(least, d - pool.radius * (1 + 0.3 * fine(x * 0.45 + 9, z * 0.45))); } return least; };

  // The land without its zones, away from the temple.
  const bare = (x, z) => {
    const way = wayOf(x, z), r = Math.sqrt(x * x + z * z), d = (read(shore, way) - r) / read(lean, way);
    if (d < -60) return -5;
    // Beach: under water, then a wet slope, then a low dune.
    let y = d < 0 ? Math.max(-5, d * 0.075) : 2.3 * smooth(-3, 17, d) - 0.2 * (1 - smooth(0, 3, d));
    if (d > 8) {
      y += smooth(10, 24, d) * (0.45 * fine(x * 0.12, z * 0.12) + 0.25 * fine(x * 0.31, z * 0.31));
      y += smooth(24, 70, d) * (3.1 + 3.4 * hillNoise(x * 0.021, z * 0.021) + 1.1 * hillNoise(x * 0.06, z * 0.06 + 9));
      // Away from the temple and the coast the land rolls in long, wide hills.
      if (d > 55 && r > 90) y += smooth(55, 130, d) * smooth(90, 165, r) * (3.5 + 6.5 * hillNoise(x * 0.0085 + 5, z * 0.0085));
    }
    const c = read(crag, way) * (1 - smooth(55, 85, d));
    if (c > 0) {
      const top = read(crest, way) + 3 * hillNoise(x * 0.03, z * 0.03 + 30);
      const edge = d + 5 * fine(x * 0.09, z * 0.09) + 1.6 * fine(x * 0.3, z * 0.3);
      const wall = edge < 2 ? Math.min(y, -0.6 + 0.5 * fine(x * 0.4, z * 0.4)) : mix(-0.4, top, smooth(4, 11, edge)) + 0.5 * fine(x * 0.25, z * 0.25);
      y = mix(y, d < 46 ? mix(wall, top, smooth(12, 40, d)) : mix(top, y, smooth(46, 84, d)), c);
    }
    const flat = shelfAt(x, z, d);
    return flat > 0 ? mix(y, 0.8 + 0.22 * fine(x * 0.4, z * 0.4) + 0.12 * fine(x * 1.3, z * 1.3), flat) : y;
  };
  // Where a zone's totem stands. Its file says how far along the coast it is, and either how far from the water or how far from the middle.
  const totemAt = ({ around, inland: far, out: r }) => { const w = angle + side * around, ux = Math.cos(w), uz = Math.sin(w); return r === undefined ? ashore(ux, uz, far) : { x: ux * r, z: uz * r }; };
  const zones = makeZones({ seed, half, start, out, right, side, sun, place, yaw: Math.atan2(out.x, out.z), coast, ashore, inland, temple, pathGap, pondEdge, cliffAt, shelves, trails, fine, patchNoise, hillNoise, bare, totemAt }, specs);

  // The land before any pool or stream is dug into it.
  const rough = (x, z) => {
    if (inland(x, z) < -60) return -5;
    const y = zones.height(x, z, bare(x, z)), r = Math.sqrt(x * x + z * z);
    return r < 90 ? mix(temple.base, y, smooth(temple.foot + 8, 88, r)) : y;
  };
  spreadPonds();
  for (const { data, place: spotOf } of zones.list) for (const { ahead, across, radius, level } of data.pools ?? []) { const at = spotOf(ahead, across); addPool({ ...at, radius, level: level ?? rough(at.x, at.z) - 0.3 }); }
  layTrails();
  const height = (x, z) => {
    let y = rough(x, z);
    // Every pool lies in a hollow. For the pond near the start that keeps the view from the beach open.
    const list = nearPools.at(x, z);
    for (let i = 0; i < list.length; i++) {
      const { level } = list[i], p = edgeOf(list[i], x, z);
      if (p >= 26) continue;
      y = mix(level + 0.32 + 0.02 * Math.max(0, p), y, smooth(2, 26, p));
      if (p < 2) y = mix(level - 1.1, y, smooth(-5, 2, p));
    }
    y = zones.beyond(x, z, y);
    const tide = tideEdge(x, z);
    return tide < 0.5 ? mix(Math.min(y, TIDE) - 0.5, y, smooth(-1, 0.35, tide)) : y;
  };
  // Water you can drink: metres to the edge of the nearest pond or stream, below 0 inside, and the middle of it there.
  const fresh = (x, z) => Math.min(pondEdge(x, z), zones.wet(x, z)), freshAt = (x, z) => (zones.wet(x, z) < pondEdge(x, z) ? zones.nearest(x, z) : poolAt(x, z));
  // How high the water stands here, -100 where there is none.
  const waterAt = (x, z) => { const d = inland(x, z); return d < 12 && d > -9 && tideEdge(x, z) < 0 ? TIDE : d < 6 ? 0 : pondEdge(x, z) < 1 ? poolAt(x, z).level : zones.water(x, z); };

  // Ponds all over the island, so that one is never far. Each new one goes where it helps the most dry land that has none yet.
  function spreadPonds() {
    const { reach, radius: [small, large] } = spec.ponds, STEP = 26, dice = rng(hash(seed, 7)), dry = [], could = [];
    const n = Math.ceil(half * 1.1 / STEP);
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      const x = i * STEP + (dice() - 0.5) * 9, z = j * STEP + (dice() - 0.5) * 9, d = inland(x, z), r = Math.hypot(x, z);
      if (d < 5 || r < temple.foot) continue;
      const wet = zones.wet(x, z); // a stream is water too
      if (wet > 60) dry.push({ x, z, far: true });
      if (wet > large + 16 && d > 36 && r > 100 && pathGap(x, z) > 9 && cliffAt(x, z) < 0.05 && Math.hypot(x - start.x, z - start.z) > 95) could.push({ x, z, helps: dice() * 5 });
    }
    const covers = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2 < reach * reach;
    for (const spot of could) for (const one of dry) if (covers(spot, one)) spot.helps++;
    for (let at = /** @type {any} */ (pond), left = 40; at && left--;) {
      for (const one of dry) if (one.far && covers(at, one)) { one.far = false; for (const spot of could) if (covers(spot, one)) spot.helps--; }
      at = null; let most = 5.5;
      for (const spot of could) if (spot.helps > most) { most = spot.helps; at = spot; }
      if (!at) break;
      const radius = mix(small, large, dice()); let level = rough(at.x, at.z);
      for (let k = 0; k < 8; k++) level = Math.min(level, rough(at.x + Math.cos(k * TAU / 8) * radius, at.z + Math.sin(k * TAU / 8) * radius));
      addPool({ x: at.x, z: at.z, radius, level: level - 0.35 });
    }
  }

  // Trails: every pond and every totem hangs on the nearest place that has a path already. So a path always leads somewhere.
  function layTrails() {
    const dice = rng(hash(seed, 8)), known = path.filter((_, i) => i > 18 && i % 6 === 0).map((p) => ({ ...p, gap: 0 })), blocks = zones.blocks, wanted = pools.slice(1).map((pool) => ({ x: pool.x, z: pool.z, gap: pool.radius * 1.2 + 2.6 }));
    for (const { data } of zones.list) if (data.totem) { const at = totemAt(data.totem), l = Math.hypot(start.x - at.x, start.z - at.z); wanted.push({ x: at.x + (start.x - at.x) / l * 6, z: at.z + (start.z - at.z) / l * 6, gap: 0 }); } // to its front, which faces where you woke
    // Around the temple, and around water.
    const around = (x, z) => {
      const r = Math.hypot(x, z), out = temple.foot + 24; if (r < out) { x *= out / r; z *= out / r; }
      for (const pool of nearPools.at(x, z)) { const gap = pool.radius * 1.2 + 2.6, far = Math.hypot(x - pool.x, z - pool.z); if (far < gap && far > 0.1) { x = pool.x + (x - pool.x) / far * gap; z = pool.z + (z - pool.z) / far * gap; } }
      for (const { x: a, z: b, radius } of blocks) { const far = Math.hypot(x - a, z - b); if (far < radius && far > 0.1) { x = a + (x - a) / far * radius; z = b + (z - b) / far * radius; } }
      return { x, z };
    };
    // Two points of a trail around something round are joined around it too.
    const joined = (p, q, times = 3) => { const mid = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 }, at = around(mid.x, mid.z); return times && Math.hypot(at.x - mid.x, at.z - mid.z) > 0.25 ? [...joined(p, at, times - 1), ...joined(at, q, times - 1)] : [q]; };
    // Whether a straight line leads over a wall of rock.
    const steep = ({ x, z }, dx, dz, long) => { for (let at = 0, y = rough(x, z); at < long; at += 3) { const q = Math.min(1, (at + 3) / long), next = rough(x + dx * q, z + dz * q); if (Math.abs(next - y) > 3.2) return true; y = next; } return false; };
    // Whether a trail to a pond would end in the narrow gap between it and another one.
    const between = (to, x, z) => to.gap > 0 && nearPools.at(x, z).some((pool) => Math.hypot(pool.x - to.x, pool.z - to.z) > 1 && Math.hypot(pool.x - x, pool.z - z) < pool.radius * 1.2 + 2);
    // What a straight trail between two points costs, in metres. Every pair is asked for in each round, so it's worked out once.
    const costs = new Map(wanted.map((to) => [to, []]));
    const costOf = (to, from) => {
      const dx = to.x - from.x, dz = to.z - from.z, long = Math.hypot(dx, dz), t = clamp(-(from.x * dx + from.z * dz) / (long * long)), close = Math.hypot(from.x + dx * t, from.z + dz * t);
      if (from.gap && long - from.gap - to.gap < 4) return { cost: 1e9, long }; // right beside a pond, but the trail to that one may end on its other side
      return { cost: long + Math.max(0, 74 - close) * 8 + [0.2, 0.4, 0.6, 0.8].reduce((sum, q) => sum + 30 * Math.max(0, 15 - inland(from.x + dx * q, from.z + dz * q)), 0), long, checked: false };
    };
    const check = (one, to, from) => { const dx = to.x - from.x, dz = to.z - from.z, { long } = one; one.checked = true; if (steep(from, dx, dz, long) || between(to, to.x - dx / long * to.gap, to.z - dz / long * to.gap)) one.cost += 300; };
    while (wanted.length) {
      let best = null, least = 1e9;
      for (const to of wanted) for (let n = 0; n < known.length; n++) {
        const from = known[n], one = costs.get(to)[n] ??= costOf(to, from); if (one.cost < least && !one.checked) check(one, to, from);
        if (one.cost < least) { least = one.cost; best = { from, to, long: one.long }; }
      }
      const { from, to, long } = best, ux = (to.x - from.x) / long, uz = (to.z - from.z) / long, a = from.gap, b = long - to.gap, points = [], bends = Math.max(2, Math.round((b - a) / 34)), sway = Math.min(9, long * 0.07);
      wanted.splice(wanted.indexOf(to), 1); known.push(to);
      if (b - a < 4) continue; // it lies at a path already
      for (let i = 0; i <= bends; i++) {
        const at = mix(a, b, i / bends), off = i && i < bends ? (dice() - 0.5) * 2 * sway : 0, x = from.x + ux * at - uz * off, z = from.z + uz * at + ux * off;
        points.push(i && i < bends ? around(x, z) : { x, z });
      }
      const smoothed = curve(points, 6).map((p, i, all) => (i && i < all.length - 1 ? around(p.x, p.z) : p)), trail = smoothed.flatMap((p, i) => (i ? joined(smoothed[i - 1], p) : [p])); trails.push(trail); addTrail(trail, 0.4);
      trail.forEach((p, i) => { if (i % 12 === 6) known.push({ ...p, gap: 0 }); });
    }
  }

  // Where feet stand: the ground, or the temple's steps.
  const floor = (x, z) => Math.max(height(x, z), temple.top(x, z));

  const normal = (x, z, step = 0.6, target = { x: 0, y: 1, z: 0 }) => {
    const nx = height(x - step, z) - height(x + step, z), nz = height(x, z - step) - height(x, z + step), ny = 2 * step;
    const l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
    target.x = nx * l; target.y = ny * l; target.z = nz * l;
    return target;
  };

  return {
    seed, spec, half, start, out, right, side, sun, pond, pools, shelves, zones, temple, path, trails, place, spot,
    coast, ashore, beside, shoreline, inland, height, floor, normal, pondEdge, poolAt, fresh, freshAt, waterAt, onRock, tideEdge, shelfAt, toPond, pathGap, cliffAt, totemAt, patchNoise, fine,
    yaw: Math.atan2(out.x, out.z), // looking inland from the start
    knife: { ...knifeAt, y: height(knifeAt.x, knifeAt.z), yaw: Math.atan2(-out.z, out.x) + 0.3 },
  };
}

// What lies near a place, in squares of this many metres, for what is asked for every stroke. at() gives a list, often an empty one.
export function makeGrid(cell) {
  const squares = new Map(), none = [], keyOf = (i, j) => (i + 512) * 1024 + j + 512;
  return {
    at: (x, z) => squares.get(keyOf(Math.floor(x / cell), Math.floor(z / cell))) ?? none,
    add(thing, x, z, reach) {
      for (let i = Math.floor((x - reach) / cell); i <= (x + reach) / cell; i++) for (let j = Math.floor((z - reach) / cell); j <= (z + reach) / cell; j++) {
        if (Math.hypot(x - Math.max(i * cell, Math.min((i + 1) * cell, x)), z - Math.max(j * cell, Math.min((j + 1) * cell, z))) > reach) continue;
        const key = keyOf(i, j), list = squares.get(key); if (list) list.push(thing); else squares.set(key, [thing]);
      }
    },
  };
}

// Where the rocky shelves lie: { x, z, pools: [{ x, z, radius }] }, a stone's throw long, with steps between them of about 170 m.
export const TIDE = 0.45; // how high the water stands in their pools
function makeShelves({ random, side, angle, ashore, crag, avoid }) {
  const list = [], add = (w) => {
    const ux = Math.cos(angle + w), uz = Math.sin(angle + w), at = ashore(ux, uz, 1.5), next = ashore(Math.cos(angle + w + 0.01), Math.sin(angle + w + 0.01), 1.5), l = Math.hypot(next.x - at.x, next.z - at.z), along = { x: (next.x - at.x) / l, z: (next.z - at.z) / l };
    if (crag(at.x, at.z) > 0 || list.some((one) => Math.hypot(one.x - at.x, one.z - at.z) < 90)) return;
    const inwards = { x: along.z, z: -along.x }, way = inwards.x * ux + inwards.z * uz > 0 ? -1 : 1, pools = [];
    for (let k = -1.5; k < 2; k++) { const a = k * 7 + (random() - 0.5) * 3, b = (random() - 0.35) * 5; pools.push({ x: at.x + along.x * a + inwards.x * way * b, z: at.z + along.z * a + inwards.z * way * b, radius: 1.9 + 1.7 * random() }); }
    list.push({ ...at, pools });
  };
  add(-side * 0.4);
  for (let w = 0.62; w < TAU - 0.5; w += 0.4) { const at = side * (w + (random() - 0.5) * 0.12); if (avoid.every((other) => Math.abs(turnTo(other, at)) > 0.12)) add(at); }
  return list;
}

// A stepped pyramid: square terraces with a stair up the middle of each side and a small shrine on top.
function makeTemple(spec, turn) {
  const { templeHeight: tall, templeHalf: wide } = spec;
  const levels = 9, shrineTall = tall * 0.2, step = (tall - shrineTall) / levels, topHalf = wide * 0.29;
  const base = 4.2, stairHalf = wide * 0.16, foot = wide + 4;
  const front = { x: Math.cos(turn), z: Math.sin(turn) }, along = { x: -front.z, z: front.x };
  const halfAt = (level) => mix(wide, topHalf, level / (levels - 1));
  const roof = base + step * levels;
  // Into the temple's own directions: u along the front, v out of the front.
  const local = (x, z) => ({ u: x * along.x + z * along.z, v: x * front.x + z * front.z });
  const world = (u, v) => ({ x: u * along.x + v * front.x, z: u * along.z + v * front.z });
  // The stair rises from `foot` to the top platform in a straight line.
  const stair = (far) => base + (roof - base) * clamp((foot - far) / (foot - topHalf));
  // The entrance: a stone block that sticks out under the front stair, with a dark doorway in it.
  const porch = { half: 3.4, out: foot + 1.4, tall: 7.4, doorHalf: 1.75, doorTall: 5.4 };
  const top = (x, z) => {
    if (x * x + z * z > foot * foot * 2.1) return -100;
    const across = x * along.x + z * along.z, forward = x * front.x + z * front.z;
    if (Math.abs(across) < porch.half && forward > wide * 0.8 && forward < porch.out) return base + porch.tall;
    const u = Math.abs(across), v = Math.abs(forward), far = Math.max(u, v), near = Math.min(u, v);
    if (far > foot) return -100;
    if (far < topHalf * 0.62) return roof + shrineTall;
    let y = -100;
    for (let i = levels - 1; i >= 0; i--) if (far < halfAt(i)) { y = base + step * (i + 1); break; }
    return near < stairHalf ? Math.max(y, stair(far)) : y;
  };
  return { porch, levels, step, base, wide, topHalf, stairHalf, foot, front, along, halfAt, roof, tall, shrineTall, local, world, stair, top };
}

export function curve(points, pieces) {
  const list = [];
  const at = (i) => points[clamp(i, 0, points.length - 1)];
  for (let i = 0; i < points.length - 1; i++) {
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    for (let k = 0; k < pieces; k++) {
      const t = k / pieces, t2 = t * t, t3 = t2 * t;
      const f = (p, q, r, s) => 0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t2 + (3 * q - p - 3 * r + s) * t3);
      list.push({ x: f(a.x, b.x, c.x, d.x), z: f(a.z, b.z, c.z, d.z) });
    }
  }
  list.push(points[points.length - 1]);
  return list;
}
