// A square of brush strokes that repeats without a seam. The painted stone inside the temple and around its door takes its
// marks from it (shaders/stone.glsl). Red: wide strokes. Green: fine bristles. Blue and alpha: slow, soft change.
import { rng } from '../lib/random.js';

const wrap = (x, n) => ((x % n) + n) % n, soft = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Soft noise that repeats after `cells` cells.
function cloud(random, cells, size) {
  const dots = Float32Array.from({ length: cells * cells }, () => random()), at = (x, y) => dots[wrap(y, cells) * cells + wrap(x, cells)];
  return (x, y) => { const u = x / size * cells, v = y / size * cells, i = Math.floor(u), j = Math.floor(v), s = soft(0, 1, u - i), t = soft(0, 1, v - j); return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t; };
}

export function strokesPicture(size = 512, seed = 'strokes') {
  const random = rng(seed), data = new Uint8Array(size * size * 4), wide = new Float32Array(size * size).fill(0.5), fine = new Float32Array(size * size).fill(0.5);
  const lay = (into, count, [l0, l1], [w0, w1], strong, hairs) => {
    const hair = new Float32Array(20), end = new Float32Array(20);
    for (let n = 0; n < count; n++) {
      const cx = random() * size, cy = (n + random()) / count * size * 7, long = l0 + (l1 - l0) * random(), half = w0 + (w1 - w0) * random(), tone = 0.5 + (random() - 0.5) * strong, lean = (random() - 0.5) * 0.12, bend = (random() - 0.5) * 0.1;
      for (let i = 0; i < 20; i++) { hair[i] = (random() - 0.5) * hairs; end[i] = 0.82 + 0.18 * random(); }
      for (let y = -Math.floor(half); y <= half; y++) {
        const across = y / half, h = (across + 1) * 9.5, i = Math.min(18, Math.floor(h)), f = h - i, bristle = hair[i] * (1 - f) + hair[i + 1] * f, stop = end[i] * (1 - f) + end[i + 1] * f, edge = 1 - soft(0.72, 1, Math.abs(across));
        for (let x = -Math.floor(long * stop); x <= long * stop; x++) {
          const t = x / long, a = edge * (1 - soft(stop - 0.09, stop, Math.abs(t))) * 0.86, k = ((Math.round(cy + y + x * lean + t * t * bend * long) + size * 8) % size) * size + (Math.round(cx + x) + size) % size;
          into[k] += (tone + bristle * (0.6 + 0.4 * t) - into[k]) * a;
        }
      }
    }
  };
  lay(wide, 210, [size * 0.09, size * 0.24], [size * 0.014, size * 0.045], 1, 0.22);
  lay(fine, 620, [size * 0.05, size * 0.16], [size * 0.003, size * 0.012], 1, 0.3);
  const slow = cloud(random, 5, size), half = cloud(random, 13, size), other = cloud(random, 7, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, put = (k, v) => { data[i * 4 + k] = Math.min(255, Math.max(0, Math.round(v * 255))); };
    put(0, wide[i]); put(1, fine[i]); put(2, slow(x, y) * 0.65 + half(x, y) * 0.35); put(3, other(x, y) * 0.6 + half(y, x) * 0.4);
  }
  return { data, size };
}
