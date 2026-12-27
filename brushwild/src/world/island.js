// The shape of an island, worked out from its seed: coast, hills, pond, path and temple.
// Pure maths with no drawing, so the page (for walking), the workers (for painting) and the tests share it.
import { clamp, mix, smooth } from '../lib/math.js';
import { hash, noise, rng } from '../lib/random.js';
import { makeZones } from './zones.js';

export const PLANT_CELL = 16;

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

  // How far the coast is from the middle in the direction (ux, uz). It curves in where you start, as a bay.
  const coast = (ux, uz) => {
    const front = ux * out.x + uz * out.z;
    const wild = 1 - smooth(0.72, 0.97, front);
    const wave = coastNoise(ux * 1.4 + 7, uz * 1.4) * 0.13 + coastNoise(ux * 4, uz * 4 + 3) * 0.045 * wild;
    return half * (0.93 + wave - 0.06 * smooth(0.86, 1, front));
  };
  // Metres inland from the waterline. Negative out at sea.
  const inland = (x, z) => {
    const r = Math.sqrt(x * x + z * z) || 1e-6;
    return coast(x / r, z / r) - r;
  };

  const startShore = coast(out.x, out.z);
  const start = { x: out.x * (startShore - 13), z: out.z * (startShore - 13) };
  const place = (ahead, across) => ({ x: start.x - out.x * ahead + right.x * across, z: start.z - out.z * ahead + right.z * across });

  // The sun stands behind you and to one side, so the temple's front is lit and one flank is in shade.
  const sun = (() => {
    const x = out.x * 0.62 - right.x * side * 0.62, z = out.z * 0.62 - right.z * side * 0.62, y = 0.78;
    const l = Math.hypot(x, y, z);
    return { x: x / l, y: y / l, z: z / l };
  })();

  // Sea cliffs run along one stretch of the far coast.
  const cliffAngle = angle + Math.PI + (random() - 0.5) * 1.4;
  const cliff = { x: Math.cos(cliffAngle), z: Math.sin(cliffAngle) };
  const cliffAt = (x, z) => { const r = Math.sqrt(x * x + z * z) || 1; return smooth(0.55, 0.8, (x * cliff.x + z * cliff.z) / r); };

  // The knife stands in the sand, straight ahead of where you wake, with its broad side towards you.
  const knifeAt = place(5.2, side * 0.3);
  const pondAt = place(29, side * 9.5);
  const pond = { x: pondAt.x, z: pondAt.z, radius: 9.5, level: 0.95 };
  // All fresh water you can drink from: the pond near the start, and the pools of the zones.
  const pools = [pond];
  // Distance from a pool's edge: negative inside. The edge wobbles.
  const edgeOf = (pool, x, z) => {
    const dx = x - pool.x, dz = z - pool.z, d = Math.sqrt(dx * dx + dz * dz);
    if (d > pool.radius + 30.5) return d - pool.radius;
    return d - pool.radius * (1 + 0.2 * fine(x * 0.11 + 40, z * 0.11));
  };
  // The nearest pool, and how far its edge is.
  const poolAt = (x, z) => { let best = pond, least = edgeOf(pond, x, z); for (let i = 1; i < pools.length; i++) { const p = edgeOf(pools[i], x, z); if (p < least) { least = p; best = pools[i]; } } return best; };
  const pondEdge = (x, z) => { let least = edgeOf(pond, x, z); for (let i = 1; i < pools.length; i++) least = Math.min(least, edgeOf(pools[i], x, z)); return least; };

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
  const door = { x: temple.front.x * (temple.foot + 5), z: temple.front.z * (temple.foot + 5) };
  const bends = [place(5, 0), place(15, -side * 2.5), place(30, -side * 5.5), place(50, side * 1 + random.range(-3, 3)), { x: mix(place(66, 0).x, door.x, 0.6), z: mix(place(66, 0).z, door.z, 0.6) }, door];
  const path = curve(bends, 9);
  const pathGap = (x, z) => {
    let best = 1e9;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i], ex = b.x - a.x, ez = b.z - a.z;
      const t = clamp(((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez));
      const dx = x - a.x - ex * t, dz = z - a.z - ez * t, d = dx * dx + dz * dz;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  };

  const zones = makeZones({ seed, half, start, out, right, side, place, yaw: Math.atan2(out.x, out.z), coast, inland, temple, pathGap, fine, patchNoise, hillNoise }, specs);

  // The land before any pool is dug into it.
  const rough = (x, z) => {
    const d = inland(x, z);
    if (d < -60) return -5;
    // Beach: under water, then a wet slope, then a low dune.
    let y = d < 0 ? Math.max(-5, d * 0.075) : 2.3 * smooth(-3, 17, d) - 0.2 * (1 - smooth(0, 3, d));
    if (d > 8) {
      y += smooth(10, 24, d) * (0.45 * fine(x * 0.12, z * 0.12) + 0.25 * fine(x * 0.31, z * 0.31));
      y += smooth(24, 70, d) * (3.1 + 3.4 * hillNoise(x * 0.021, z * 0.021) + 1.1 * hillNoise(x * 0.06, z * 0.06 + 9));
    }
    const c = cliffAt(x, z);
    if (c > 0) {
      const top = 9 + 2.5 * hillNoise(x * 0.03, z * 0.03 + 30);
      const edge = d + 5 * fine(x * 0.09, z * 0.09) + 1.6 * fine(x * 0.3, z * 0.3);
      const wall = edge < 2 ? Math.min(y, -0.6 + 0.5 * fine(x * 0.4, z * 0.4)) : mix(-0.4, top, smooth(4, 10, edge)) + 0.5 * fine(x * 0.25, z * 0.25);
      y = mix(y, d < 46 ? mix(wall, top, smooth(12, 40, d)) : mix(top, y, smooth(46, 80, d)), c);
    }
    y = zones.height(x, z, y);
    const r = Math.sqrt(x * x + z * z);
    return r < 90 ? mix(temple.base, y, smooth(temple.foot + 8, 88, r)) : y;
  };
  for (const { data, place: spotOf } of zones.list) for (const { ahead, across, radius, level } of data.pools ?? []) { const at = spotOf(ahead, across); pools.push({ ...at, radius, level: level ?? rough(at.x, at.z) - 0.3 }); }
  const height = (x, z) => {
    let y = rough(x, z);
    // Every pool lies in a hollow. For the pond near the start that keeps the view from the beach open.
    for (let i = 0; i < pools.length; i++) {
      const { level } = pools[i], p = edgeOf(pools[i], x, z);
      if (p >= 26) continue;
      y = mix(level + 0.32 + 0.02 * Math.max(0, p), y, smooth(2, 26, p));
      if (p < 2) y = mix(level - 1.1, y, smooth(-5, 2, p));
    }
    return y;
  };
  // How high the water stands here, -100 where there is none.
  const waterAt = (x, z) => (inland(x, z) < 6 ? 0 : pondEdge(x, z) < 1 ? poolAt(x, z).level : zones.water(x, z));

  // Where feet stand: the ground, or the temple's steps.
  const floor = (x, z) => Math.max(height(x, z), temple.top(x, z));

  const normal = (x, z, step = 0.6, target = { x: 0, y: 1, z: 0 }) => {
    const nx = height(x - step, z) - height(x + step, z), nz = height(x, z - step) - height(x, z + step), ny = 2 * step;
    const l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
    target.x = nx * l; target.y = ny * l; target.z = nz * l;
    return target;
  };

  return {
    seed, spec, half, start, out, right, side, sun, pond, pools, zones, temple, path, place, spot,
    coast, inland, height, floor, normal, pondEdge, poolAt, waterAt, toPond, pathGap, cliffAt, patchNoise, fine,
    yaw: Math.atan2(out.x, out.z), // looking inland from the start
    knife: { ...knifeAt, y: height(knifeAt.x, knifeAt.z), yaw: Math.atan2(-out.z, out.x) + 0.3 },
  };
}

// A stepped pyramid: square terraces with a stair up the middle of each side and a small shrine on top.
export function makeTemple(spec, turn) {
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

function curve(points, pieces) {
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
