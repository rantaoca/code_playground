// Branching antlers. Every animal grows its own from its seed: a curved beam on each side of the head, with points along
// it. How high and how wide they stand comes from the kind's part 'antlers', the rest from kind.antlers. Pure maths.
import { mix } from '../lib/math.js';

const curve = (list, t) => {
  const n = list.length - 1, i = Math.min(n - 1, Math.floor(t * n)), f = t * n - i, at = (k) => list[Math.max(0, Math.min(n, k))], [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  return b.map((v, k) => 0.5 * (2 * v + (c[k] - a[k]) * f + (2 * a[k] - 5 * v + 4 * c[k] - d[k]) * f * f + (3 * v - a[k] - 3 * c[k] + d[k]) * f * f * f));
};

// Returns tubes in the shape of kind.tubes. points and girth are ranges, beam is the path of the right antler from its
// root, in metres to the side, up and ahead, and r how thick it is at its root.
export function growAntlers({ bone, part, at, beam, points, girth, r, colours }, traits, random) {
  const count = Math.round(mix(points[0] - 0.45, points[1] + 0.45, random())), fat = r * mix(girth[0], girth[1], random()) / traits.parts[part].thick, curl = random.bell(), tall = mix(0.8, 1.2, random()), colour = colours[Math.floor(random() * colours.length)], tubes = [];
  // Now and then one side has a point less.
  const short = random() < 0.3 ? (random() < 0.5 ? 1 : -1) : 0;
  const path = beam.map(([x, y, z], i) => { const t = i / (beam.length - 1); return [x * (1 - 0.22 * curl * t * t), y, z + 0.1 * curl * t * t]; });
  const thick = (t) => fat * (1 - 0.62 * t);
  const grown = Array.from({ length: count }, (_, i) => ({ t: count === 1 ? 0.4 : mix(0.1, 0.76, i / (count - 1)) + (random() - 0.5) * 0.05, long: tall * mix(0.17, 0.12, i / count) * (0.85 + random() * 0.4), out: random.bell() * 0.3 }));
  for (const side of [1, -1]) {
    const place = ([x, y, z]) => [side * (at[0] + x), at[1] + y, at[2] + z], tips = grown.slice(0, count - (short === side && count > 2 ? 1 : 0));
    tubes.push({ name: 'antler', bone, part, points: path.map(place), r: path.map((_, i) => (i === path.length - 1 ? 0 : thick(i / (path.length - 1)) * (i ? 1 : 1.35))), colour });
    for (const { t, long, out } of tips) {
      // The first point grows forward over the brow, the others up from the beam.
      const from = curve(path, t), on = curve(path, Math.min(1, t + 0.04)), l = Math.hypot(...on.map((v, k) => v - from[k])) || 1, run = on.map((v, k) => (v - from[k]) / l), first = 1 - Math.min(1, t / 0.3);
      const way = [0.12 + out - 0.35 * (1 - first) * run[0], mix(0.95, 0.55, first), mix(0.42, 1, first)], w = Math.hypot(...way), step = (much, rise) => from.map((v, k) => v + way[k] / w * long * much + (k === 1 ? rise * long : 0));
      tubes.push({ name: 'point', bone, part, points: [from, step(0.5, -0.03), step(1, 0.14)].map(place), r: [thick(t) * 0.86, thick(t) * 0.62, 0], colour });
    }
  }
  return tubes;
}
