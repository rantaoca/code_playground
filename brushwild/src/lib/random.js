// Everything random in the world comes from here, so the same seed always gives the same island.
// Only integer maths and plain arithmetic, which every browser rounds the same way.

export function hash(a, b = 0, c = 0, d = 0) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13) ^ b, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16) ^ c, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15) ^ d, 0x165667b1);
  return (h ^ (h >>> 16)) >>> 0;
}

export function hashText(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

// A stream of numbers from 0 up to 1.
export function rng(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.range = (lo, hi) => lo + (hi - lo) * next();
  // Mostly near 0, at most about 1 either way.
  next.bell = () => (next() + next() + next()) / 1.5 - 1;
  next.pick = (list) => list[Math.floor(next() * list.length)];
  return next;
}

const GX = new Float64Array(64), GY = new Float64Array(64);
for (let i = 0; i < 64; i++) { GX[i] = Math.cos(i / 64 * Math.PI * 2); GY[i] = Math.sin(i / 64 * Math.PI * 2); }

// Smooth noise over a plane, from about -1 to 1. Features are about one unit across. With every, it repeats after that many
// units without a seam (for x and y from 0 up).
export function noise(seed, every = 0) {
  const corner = (ix, iy, x, y) => {
    if (every) { ix %= every; iy %= every; }
    let h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1) ^ seed;
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = (h ^ (h >>> 13)) & 63;
    return GX[h] * x + GY[h] * y;
  };
  return (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const a = corner(ix, iy, fx, fy), b = corner(ix + 1, iy, fx - 1, fy);
    const c = corner(ix, iy + 1, fx, fy - 1), d = corner(ix + 1, iy + 1, fx - 1, fy - 1);
    const top = a + (b - a) * u, low = c + (d - c) * u;
    return (top + (low - top) * v) * 1.5;
  };
}

// Smooth noise in space, from about -1 to 1.
export function noise3(seed) {
  const corner = (ix, iy, iz, x, y, z) => {
    let h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1) ^ Math.imul(iz, 0x5bd1e995) ^ seed;
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h ^= h >>> 13;
    return (h & 1 ? x : -x) + (h & 2 ? y : -y) + (h & 4 ? z : -z);
  };
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y, z) => {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz, u = fade(fx), v = fade(fy), w = fade(fz);
    const edge = (j, k) => { const a = corner(ix, iy + j, iz + k, fx, fy - j, fz - k); return a + (corner(ix + 1, iy + j, iz + k, fx - 1, fy - j, fz - k) - a) * u; };
    const a = edge(0, 0), b = edge(0, 1), low = a + (edge(1, 0) - a) * v, high = b + (edge(1, 1) - b) * v;
    return low + (high - low) * w;
  };
}
