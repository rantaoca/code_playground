// What hangs in a room of concrete: dead screens on the walls, clocks that all stopped at the same minute, and tubes of light,
// of which one still burns. Where everything is stands in the look of the room, in data/quest.json.
//   side: 0 is the wall with the writing, -1 and 1 are the walls beside it. at: metres from the middle of that wall for side 0,
//   and metres from the wall with the writing for the other two. up: metres above the floor.
import { mix } from '../lib/math.js';
import { hash, rng } from '../lib/random.js';
import { KIND, tubesOf, vault } from './surfaces.js';

const OUT = 0.11; // how far a screen stands out from the wall
const add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

// How bright a tube burns at this moment, from 0 to 1: steady, then a dip or two, and now and then it goes out and stutters back.
// It never flashes more than three times in a second.
export function burning(clock) {
  const span = 5.3, k = Math.floor(clock / span), t = clock - k * span, random = rng(hash(k, 83)); random(); let bright = 1;
  const dip = (at, long, to) => { const u = (t - at) / long; if (u > 0 && u < 1) bright = Math.min(bright, mix(1, to, Math.min(1, u * 6, (1 - u) * 3))); };
  if (random() < 0.26) { dip(0.9, 1.3, 0.04); dip(2.55, 0.22, 0.25); dip(3.1, 0.13, 0.5); } else for (let i = 0, n = Math.floor(random() * 3.4); i < n; i++) dip(0.5 + i * 0.42 + 2.6 * random() * (i ? 0 : 1), 0.09 + 0.16 * random(), 0.2 + 0.45 * random());
  return bright;
}

export function fittings(stones, room, look, written) {
  const { u1, y0, tall } = room, way = written.n[1], v = written.o[1];
  // Where a wall faces, which way "at" runs, and a place on it.
  const wall = (side) => (side ? { n: [-side, 0, 0], along: [0, way, 0], put: (at, up, out) => [side * (u1 - out), v + way * at, y0 + up] } : { n: [0, way, 0], along: [1, 0, 0], put: (at, up, out) => [at, v + way * out, y0 + up] });
  // A box that lies along a wall: from and to along it, low and high, and how far it stands out.
  const box = ({ put }, from, to, low, high, out, how) => { const a = put(from, low, 0), b = put(to, high, out), [p, q] = [0, 1, 2].map((i) => [Math.min(a[i], b[i]), Math.max(a[i], b[i])]).reduce(([x, y], [s, t]) => [[...x, s], [...y, t]], [[], []]); stones.box(p[0], q[0], p[1], q[1], p[2], q[2], how); };
  const casing = { kind: KIND.GLASS, block: [0, 1], step: 2, ink: 0.7, wide: 0.012 }, back = { '-1': 'l', 1: 'r', 0: way > 0 ? 'b' : 'f' };
  const glass = (o, a, b, n, A, B, broken) => stones.sheet(o, a, b, n, A, B, { kind: KIND.GLASS, block: [broken ? 2 : 1, A], step: 2 });

  for (const { side, from, to, low, high, columns, rows, gone = [], cracked = [] } of look.screens ?? []) {
    const here = wall(side), wide = (to - from) / columns, high1 = (high - low) / rows, random = rng(hash(side + 2, columns));
    for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
      const k = j * columns + i, a = from + wide * i + 0.03, b = from + wide * (i + 1) - 0.03, c = low + high1 * j + 0.03, d = low + high1 * (j + 1) - 0.03, middle = (a + b) / 2;
      if (gone.includes(k)) { // it fell: its cables hang from the wall, and it lies below
        for (let n = 0; n < 3; n++) { const at = middle + (n - 1) * 0.16, long = 0.35 + 0.5 * random(), bow = random.bell() * 0.14; stones.wire(Array.from({ length: 8 }, (_, m) => { const t = m / 7; return here.put(at + bow * t * t, (c + d) / 2 - long * t, 0.02 + 0.1 * Math.sin(Math.PI * Math.min(1, t * 1.4))); }), 0.014 + 0.008 * random(), (n + i) % 5); }
        box(here, middle - 0.16, middle + 0.16, (c + d) / 2 - 0.06, (c + d) / 2 + 0.06, 0.035, { ...casing, skip: back[side] });
        const o = here.put(middle, 0, 0.62), W = (b - a) / 2, D = (d - c) / 2, [p, q] = side ? [D, W] : [W, D];
        stones.box(o[0] - p, o[0] + p, o[1] - q, o[1] + q, y0, y0 + 0.1, { ...casing, skip: 'u' }); glass([o[0] - p + 0.05, o[1] - q + 0.05, y0 + 0.108], [1, 0, 0], [0, 1, 0], [0, 0, 1], p * 2 - 0.1, q * 2 - 0.1, true);
        continue;
      }
      box(here, a, b, c, d, OUT, { ...casing, skip: back[side] });
      glass(here.put(a + 0.05, c + 0.05, OUT + 0.008), here.along, [0, 0, 1], here.n, b - a - 0.1, d - c - 0.1, cracked.includes(k));
    }
  }

  // The clocks: the hour and the minute are the same on every one.
  const [hour, minute] = look.clock ?? [0, 0];
  for (const { side, at, up, r, lean = 0 } of look.clocks ?? []) {
    const { n, put } = wall(side), face = add(n.map((x) => x * Math.cos(lean)), [0, 0, 1], Math.sin(lean)), top = add(n.map((x) => -x * Math.sin(lean)), [0, 0, 1], Math.cos(lean));
    const spot = stones.disc(put(at, up, lean ? 0.03 + r * Math.sin(lean) : 0.002), face, top, r, 0.06, { more: 0.1 }), hand = (turn, long, back, wide) => { const w = turn * Math.PI * 2; stones.line(spot(-Math.sin(w) * back, -Math.cos(w) * back, 0.006), spot(Math.sin(w) * long, Math.cos(w) * long, 0.006), 0.95, wide * r); };
    for (let i = 0; i < 12; i++) { const w = i / 12 * Math.PI * 2, inner = i % 3 ? 0.8 : 0.7; stones.line(spot(Math.sin(w) * inner, Math.cos(w) * inner), spot(Math.sin(w) * 0.9, Math.cos(w) * 0.9), 0.8, (i % 3 ? 0.05 : 0.085) * r); }
    hand((hour + minute / 60) / 12, 0.48, 0.1, 0.12); hand(minute / 60, 0.76, 0.14, 0.075);
  }

  // The tubes, each below a long casing that hangs from the ceiling. One end of a tube may have come loose.
  for (const { on, ends: [a, b] } of tubesOf(look, room)) {
    const high = Math.max(a[2], b[2]) + 0.1, [p, q] = a[0] < b[0] ? [a, b] : [b, a], ceiling = (u) => y0 + (vault(room).findLast(({ half }) => half > Math.abs(u) + 0.02)?.y ?? tall);
    stones.box(p[0] - 0.08, Math.max(q[0], p[0] + 1.5) + 0.08, a[1] - 0.07, a[1] + 0.07, high, high + 0.09, { kind: KIND.GLASS, block: [3, 1], step: 1, ink: 0.6, wide: 0.012 });
    for (const u of [p[0] + 0.2, Math.max(q[0], p[0] + 1.5) - 0.2]) stones.wire([[u, a[1], high + 0.08], [u, a[1], mix(high, ceiling(u), 0.5)], [u, a[1], ceiling(u) + 0.02]], 0.012, 4);
    const along = [0, 1, 2].map((i) => q[i] - p[i]), at = (t) => add(p, along, t);
    stones.wire([0.035, 0.27, 0.5, 0.73, 0.965].map(at), 0.034, on ? 1 : 0, KIND.TUBE);
    for (const [s, t] of [[0, 0.04], [0.96, 1]]) stones.wire([at(s), at(t)], 0.04, 4);
    for (const end of [p, q]) if (high - end[2] > 0.15) stones.wire(Array.from({ length: 7 }, (_, i) => { const t = i / 6; return [mix(q[0] - 0.12, end[0], t) + 0.1 * Math.sin(Math.PI * t), a[1], mix(high + 0.02, end[2], t)]; }), 0.012, 3); // it hangs by its cable
  }
}
