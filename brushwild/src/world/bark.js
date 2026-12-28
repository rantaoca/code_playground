// Bark you stand right in front of, for the trunks of every zone. At arm's length the usual strokes of a trunk are blurs as wide
// as your head. ARM.gone is where they go, and a skin of small ones takes over, with thin cracks and ridges. It covers the wood
// by itself, and each stroke is one splat, so there is no more paint on a pixel.
import { mix, mixColour } from '../lib/math.js';

const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
// The way out n, turned until it is square to the way the wood runs. Otherwise a stroke on a leaning trunk stands upright and
// sticks out of it like a splinter.
export const square = (n, along) => { const d = unit(along), k = n[0] * d[0] + n[1] * d[1] + n[2] * d[2]; return unit([n[0] - d[0] * k, n[1] - d[1] * k, n[2] - d[2] * k]); };

export const ARM = { skin: { reach: 6, skin: true }, line: { reach: 5, skin: true, bias: -0.3 }, gone: 6.4 };

// Gives the painter for one kind of bark. tone(light) is its colour, light from -1 to 1. dark and sun are its cracks and ridges.
// moss(light, t) is the colour of its moss, t from 0 to 1, and ink and glow are the cracks in that. lit is where its light comes from.
/** @param {{ tone: (light: number) => number[], dark: number[], sun: number[], moss?: (light: number, t: number) => number[], ink?: number[], glow?: number[], lit?: number[] }} look */
export function skinOf({ tone, dark: deep, sun, moss, ink, glow, lit = [0.55, 0.45] }) {
  // spots: { p, n, d, u, v } each, where a stroke lies, the way out of the wood, the way its grain runs, and its place on the surface.
  // rings: the cracks run around the trunk, this many metres apart, as on a palm.
  return (brush, line, spots, { long = 0.42, wide = 0.12, mossy = 0.25, cracks = 0.8, dim = 0, rings = 0 } = {}) => {
    const { random } = brush;
    const at = random() * 9;
    for (const { p, n, d, u, v } of spots) {
      const patch = Math.sin(u * 2.3 + at) * 0.5 + Math.sin(v * 1.9 + u * 1.3 + at * 2) * 0.5, light = (n[0] * lit[0] + n[2] * lit[1]) * 1.15 - dim + n[1] * 0.4 + patch * 0.12 + brush.random.bell() * 0.1, green = patch * 0.5 + 0.5 + random.bell() * 0.12 < mossy * (light > 0 ? 1.25 : 0.85) && moss;
      const own = green ? moss(light, 0.15 + 0.6 * random()) : tone(light);
      brush.colour(own).shift(brush.random.bell() * 0.035).stroke(...p, ...d.map((x) => x + random.bell() * 0.06), ...n, long * (1.1 + 0.3 * random()), wide * 0.6, 1.95);
      if (random() > cracks) continue;
      const dark = random() < 0.62, slip = [0, 1, 2].map((k) => p[k] + n[k] * 0.012 + d[k] * random.bell() * long * 0.4), way = rings ? [d[1] * n[2] - d[2] * n[1], d[2] * n[0] - d[0] * n[2] + random.bell() * 0.05, d[0] * n[1] - d[1] * n[0]] : d.map((x) => x + random.bell() * 0.12), run = rings ? 0.05 + 0.13 * random() : long * (0.4 + 0.9 * random());
      if (rings) slip[1] = (Math.round(slip[1] / rings) + random.bell() * 0.12) * rings;
      line.colour(green ? mixColour(own, dark ? ink : glow, dark ? 0.45 : 0.3) : mixColour(own, dark ? deep : sun, dark ? 0.7 : 0.4)).stroke(...slip, ...way, ...n, run, 0.004 + 0.007 * random(), 1.95);
    }
  };
}

// Spots all around a trunk. at(t) is the middle of the trunk and radius(t) half its width.
export function around({ random }, at, radius, { from = 0, to = 1, long = 0.42, wide = 0.12 } = {}) {
  const spots = [], tall = at(to)[1] - at(from)[1], rows = Math.ceil(tall / long / 0.78);
  for (let i = 0; i < rows; i++) {
    const t = mix(from, to, (i + 0.5) / rows), per = Math.max(5, Math.round(radius(t) * 6.283 / wide)), d = unit(minus(at(Math.min(1, t + 0.03)), at(Math.max(0, t - 0.03))));
    for (let k = 0; k < per; k++) {
      const w = (k + (i % 2) * 0.5 + random.bell() * 0.3) / per * 6.283, n = [Math.cos(w), 0, Math.sin(w)], q = t + random.bell() * 0.3 * (to - from) / rows, m = at(q), r = radius(q) * 0.97;
      spots.push({ p: [m[0] + n[0] * r, m[1], m[2] + n[2] * r], n: square(n, d), d, u: w, v: m[1] });
    }
  }
  return spots;
}
