// What is on the map: lines on a piece of leather, in metres from the middle of the sheet, each with the time at which the
// knife cuts it. No drawing in here: map.js draws the lines, and your right hand follows them (src/player/doing.js).
// The map always lies the same way up: the beach where you woke is at the bottom.
import { clamp, mix, TAU } from '../lib/math.js';
import { rng } from '../lib/random.js';
import { GLYPHS } from './glyphs.js';

export const SHEET = { wide: 0.236, tall: 0.272 };
// How much of the lines is cut t seconds after you began. tuning is quest.score or quest.engrave.
export const cutAt = (t, { cuts, done }) => clamp((t - cuts[0]) / (done - cuts[0]));
// Puts lines one after the other between two times, 0 and 1. Longer ones take longer (their share), and so does the way to the
// next one, by its length times pace.
export function timed(list, pace = 45) {
  const way = (one, i) => { const next = list[i + 1]?.points[0], [x, y] = one.points.at(-1); return next ? 0.8 + pace * Math.hypot(x - next[0], y - next[1]) : 0; }, all = list.reduce((n, one, i) => n + one.share + way(one, i), 0);
  let t = 0;
  return list.map((one, i) => { const from = t / all; t += one.share; const to = t / all; t += way(one, i); return { ...one, from, to }; });
}
// Where the point of the knife is at time k: { x, y, up }, up from 0 in a line to 1 between two of them.
export function tipOf(lines, k, out) {
  let before = null, after = null;
  for (const one of lines) {
    if (one.to <= one.from) continue;
    if (k >= one.from && k <= one.to) { const t = (k - one.from) / (one.to - one.from) * (one.points.length - 1), i = Math.min(one.points.length - 2, Math.floor(t)), [a, b] = [one.points[i], one.points[i + 1]]; out.x = mix(a[0], b[0], t - i); out.y = mix(a[1], b[1], t - i); out.up = 0; return out; }
    if (one.to < k && (!before || one.to > before.to)) before = one;
    if (one.from > k && (!after || one.from < after.from)) after = one;
  }
  const a = before?.points.at(-1) ?? after?.points[0] ?? [0, 0], b = after?.points[0] ?? a, t = before && after ? (k - before.to) / (after.from - before.to) : 0;
  out.x = mix(a[0], b[0], t); out.y = mix(a[1], b[1], t); out.up = before && after ? Math.sin(t * Math.PI) : 1;
  return out;
}
const LAND = { y: -0.028, r: 0.1, tall: 0.095 }, SLOT = { y: 0.101, wide: 0.03, tall: 0.038, gap: 0.052 };

export function makeChart(scene) {
  const { island, totems } = scene, { yaw } = island, ahead = [-Math.sin(yaw), -Math.cos(yaw)], right = [Math.cos(yaw), -Math.sin(yaw)], random = rng(island.seed + 5);
  // The island fills the sheet, whatever its shape: the temple isn't always in the middle of it.
  const turned = (x, z) => [x * right[0] + z * right[1], x * ahead[0] + z * ahead[1]], shore = Array.from({ length: 180 }, (_, i) => { const c = Math.cos(i / 180 * TAU), s = Math.sin(i / 180 * TAU), r = island.coast(c, s); return turned(c * r, s * r); });
  const [across, along] = [0, 1].map((k) => { const all = shore.map((one) => one[k]), low = Math.min(...all), high = Math.max(...all); return { middle: (low + high) / 2, half: (high - low) / 2 }; });
  const scale = Math.min(LAND.r / across.half, LAND.tall / along.half), at = (x, z) => { const [u, v] = turned(x, z); return [(u - across.middle) * scale, (v - along.middle) * scale + LAND.y]; };
  const ring = (n, point) => Array.from({ length: n + 1 }, (_, i) => point((i % n) / n * TAU, i));
  // The land, always there. share is how much of the time a line takes.
  const land = [], add = (what, points, wide, share) => land.push({ what, points, wide, share });
  const start = Math.atan2(-ahead[1], -ahead[0]);
  add('coast', ring(84, (w) => { const c = Math.cos(start + w), s = Math.sin(start + w), r = island.coast(c, s); return at(c * r, s * r); }), 0.0021, 46);
  for (let i = 0; i < 7; i++) { // waves
    const w = start + (i + 0.5) / 7 * TAU, r = island.coast(Math.cos(w), Math.sin(w)) + 8.5, turn = 0.075;
    add('wave', [-1, -0.5, 0, 0.5, 1].map((k) => { const v = w + turn * k; return at(Math.cos(v) * (r + 2.4 * Math.cos(k * 5)), Math.sin(v) * (r + 2.4 * Math.cos(k * 5))); }), 0.0011, 1.4);
  }
  // The temple as you saw it from the beach.
  const [tx, ty] = at(0, 0), steps = [[0.0165, 0], [0.0165, 0.0055], [0.0118, 0.0055], [0.0118, 0.011], [0.0075, 0.011], [0.0075, 0.0165], [0.0035, 0.0165], [0.0035, 0.0215]].map(([x, y]) => [x * 0.86, y * 0.86]);
  add('temple', [...steps.map(([x, y]) => [tx - x, ty + y - 0.0086]), ...steps.toReversed().map(([x, y]) => [tx + x, ty + y - 0.0086]), [tx - steps[0][0], ty - 0.0086]], 0.0019, 13);
  add('temple', [[tx - 0.0023, ty - 0.0086], [tx - 0.002, ty - 0.003], [tx + 0.002, ty - 0.003], [tx + 0.0023, ty - 0.0086]], 0.0014, 3);
  // An X for each totem, cut by hand: two strokes that aren't quite the same.
  const crosses = totems.map((totem) => {
    const [x, y] = at(totem.x, totem.z), r = 0.0082, off = () => (random() - 0.5) * 0.0022;
    return { notch: totem.notch, x, y, r, lines: [[-1, 1], [1, 1]].map(([a, b]) => [[x + a * r + off(), y + b * r + off()], [x + off() * 0.4, y + off() * 0.4], [x - a * r + off(), y - b * r + off()]]) };
  });
  const cross = (notches, more) => crosses.filter((one) => notches(one.notch)).flatMap(({ lines }) => lines.map((points) => ({ what: 'cross', points, wide: 0.0027, share: 2, ...more })));
  // A place for each letter at the top, with one to four notches under it.
  const slotAt = (notch) => (notch - (totems.length + 1) / 2) * SLOT.gap, marks = [];
  for (const { notch } of totems) for (let k = 0; k < notch; k++) { const x = slotAt(notch) + (k - (notch - 1) / 2) * 0.0055; marks.push([[x, SLOT.y - SLOT.tall / 2 - 0.004], [x, SLOT.y - SLOT.tall / 2 - 0.0105]]); }
  const letter = (notch, sign) => (GLYPHS[sign] ?? []).map((line) => line.map(([x, y]) => [slotAt(notch) + (x - 0.5) * SLOT.wide, SLOT.y + (y - 0.5) * SLOT.tall]));

  const still = (list) => list.map((one) => ({ ...one, from: 0, to: 0 }));

  return {
    at, crosses, slotAt, scale, land: LAND,
    // What the door of the temple shows: all of it but the letters.
    carving: [...land, ...cross(() => true, {})],
    // The lines of a map with these letters. fresh: 'land' while it is made, or the notch of the letter that is just being cut.
    lines(letters, fresh = null) {
      // The X of a letter you have is pale.
      const open = [...cross((notch) => !letters.includes(notch), {}), ...cross((notch) => letters.includes(notch), { pale: true })], slots = marks.map((points) => ({ what: 'mark', points, wide: 0.0017, share: 1 }));
      const cut = letters.flatMap((notch) => letter(notch, totems.find((one) => one.notch === notch)?.letter).map((points) => ({ what: 'letter', points, wide: 0.0034, share: 1 })));
      if (fresh === 'land') return timed([...land, ...open, ...slots, ...cut]);
      const base = still([...land, ...open, ...slots, ...cut]);
      return typeof fresh === 'number' && !letters.includes(fresh) ? [...base, ...timed(letter(fresh, totems.find((one) => one.notch === fresh)?.letter).map((points) => ({ what: 'letter', points, wide: 0.0034, share: 1 })))] : base;
    },
    tip: tipOf,
    // Where you are on it: { x, y, turn }, turn from straight up, to the left.
    you(p, out) { const [x, y] = at(p.x, p.z), dx = -Math.sin(p.yaw), dz = -Math.cos(p.yaw); out.x = x; out.y = y; out.turn = Math.atan2(-(dx * right[0] + dz * right[1]), dx * ahead[0] + dz * ahead[1]); return out; },
  };
}
