// The shapes of the painted stone: every room of the temple with what stands in it, and the porch around its door.
// Everything ends exactly where it should, and an ink line runs along the edges. Pure maths, made by the workers
// (studio.js) and drawn by src/look/shell.js. Positions are given in the temple's directions: u across, v out, y up.
import { clamp, mix, smooth } from '../lib/math.js';
import { lightIn, surfacesOf, vault } from './surfaces.js';

const STONE = 0, WOOD = 1, ROUND = 2, CLOTH = 3;
const BLOCK = { floor: [1.7, 1.25], ceiling: [2.2, 0.9], under: [2.2, 0.9], riser: [2.2, 0.6], wall: [1.55, 0.72] };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

class Stones {
  constructor(temple, light) {
    this.temple = temple; this.light = light; // light(p, n) gives [how bright, how far down the stairs, how damp]
    this.position = []; this.normal = []; this.lit = []; this.at = []; this.cell = []; this.index = [];
    this.ends = []; this.others = []; this.side = []; this.lineIndex = []; this.seeds = 0;
  }
  /** @param {number[]} at */
  world([u, v, y]) { const { along: a, front: f } = this.temple; return [a.x * u + f.x * v, y, a.z * u + f.z * v]; }

  // One corner of a surface. Returns its number.
  corner(p, n, at, cell, more = 0) {
    const [k, down, low] = this.light(p, n);
    this.position.push(...this.world(p)); this.normal.push(...this.world(n)); this.lit.push(Math.max(0.05, k + more), down, low); this.at.push(...at); this.cell.push(...cell);
    return this.position.length / 3 - 1;
  }
  // Four corners in order around the surface, turned so that it faces n.
  four(a, b, c, d, flip) { this.index.push(...(flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d])); }

  // A flat piece from o, A metres along a and B metres along b. holes: [a0, a1, , top], left out from the bottom up.
  // edge(b) moves the left end, for the opening that leans in.
  sheet(o, a, b, n, A, B, { block = BLOCK.wall, kind = STONE, holes = /** @type {number[][]} */ ([]), step = 0.8, more = 0, start = [0, 0], edge = null } = {}) {
    const cut = (long, marks) => { const count = Math.max(1, Math.ceil(long / step - 1e-6)); return [...new Set([...Array(count + 1).keys()].map((i) => i / count * long).concat(marks))].filter((x) => x >= 0 && x <= long).sort((x, y) => x - y).filter((x, i, list) => !i || x - list[i - 1] > 1e-4); };
    const as = cut(A, holes.flatMap(([h0, h1]) => [h0, h1])), bs = cut(B, holes.map((h) => h[3])), cell = [...block, this.seeds++ % 97, kind], flip = dot(this.world(cross(a, b)), this.world(n)) * this.temple.hand < 0, ids = [];
    for (const y of bs) for (const x of as) { const from = edge ? edge(y) : 0, t = edge ? from + (A - from) * (x / A) : x; ids.push(this.corner(add(add(o, a, t), b, y), n, [t + start[0], y + start[1]], cell, more)); }
    for (let j = 1; j < bs.length; j++) for (let i = 1; i < as.length; i++) {
      const x = (as[i] + as[i - 1]) / 2, y = (bs[j] + bs[j - 1]) / 2;
      if (holes.some(([h0, h1, , top]) => x > h0 && x < h1 && y < top)) continue;
      const w = as.length; this.four(ids[(j - 1) * w + i - 1], ids[(j - 1) * w + i], ids[j * w + i], ids[j * w + i - 1], flip);
    }
  }
  // A line of ink from p to q, in pieces, so it can bend with the view. wide in metres.
  line(p, q, strong = 0.8, wide = 0.016) {
    const long = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), count = Math.max(1, Math.ceil(long / 0.8));
    for (let i = 0; i < count; i++) {
      const a = this.world([0, 1, 2].map((k) => mix(p[k], q[k], i / count))), b = this.world([0, 1, 2].map((k) => mix(p[k], q[k], (i + 1) / count))), n = this.ends.length / 3;
      for (const [end, other, way] of /** @type {[number[], number[], number][]} */ ([[a, b, -1], [a, b, 1], [b, a, 2], [b, a, -2]])) { this.ends.push(...end); this.others.push(...other); this.side.push(way, strong, wide); }
      this.lineIndex.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
  }
  round(points, strong, wide) { points.forEach((p, i) => this.line(p, points[(i + 1) % points.length], strong, wide)); }

  // A box. skip: sides you never see, by name. Each face lies in its own light, so every edge is an edge.
  box(u0, u1, v0, v1, y0, y1, { block = [0.7, 0.4], kind = STONE, skip = '', more = 0, ink = 0.8, wide = 0.016, step = 0.45, cap = 0 } = {}) {
    const how = { block, kind, step, more }, W = u1 - u0, D = v1 - v0, H = y1 - y0;
    if (!skip.includes('f')) this.sheet([u0, v1, y0], [1, 0, 0], [0, 0, 1], [0, 1, 0], W, H, how);
    if (!skip.includes('b')) this.sheet([u0, v0, y0], [1, 0, 0], [0, 0, 1], [0, -1, 0], W, H, how);
    if (!skip.includes('l')) this.sheet([u0, v0, y0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], D, H, how);
    if (!skip.includes('r')) this.sheet([u1, v0, y0], [0, 1, 0], [0, 0, 1], [1, 0, 0], D, H, how);
    if (!skip.includes('t')) this.sheet([u0, v0, y1], [1, 0, 0], [0, 1, 0], [0, 0, 1], W, D, { ...how, more: more + cap, block: [block[0] * 1.3, Math.max(block[1], D / Math.max(1, Math.round(D / 0.6)))] });
    if (!skip.includes('u')) this.sheet([u0, v0, y0], [1, 0, 0], [0, 1, 0], [0, 0, -1], W, D, how);
    if (!ink) return;
    for (const [u, side] of [[u0, 'l'], [u1, 'r']]) for (const [v, end] of [[v0, 'b'], [v1, 'f']]) if (!skip.includes(side) || !skip.includes(end)) this.line([u, v, y0], [u, v, y1], ink, wide);
    for (const y of [y0, y1]) { const k = y === y1 ? ink : ink * 0.9; for (const [v, end] of [[v0, 'b'], [v1, 'f']]) if (!skip.includes(end)) this.line([u0, v, y], [u1, v, y], k, wide); for (const [u, side] of [[u0, 'l'], [u1, 'r']]) if (!skip.includes(side)) this.line([u, v0, y], [u, v1, y], k, wide); }
  }
  // A round column of drums.
  column(u, v, r, y0, y1, drum) {
    const n = 16, cell = [r * 6.283 / 3, drum, this.seeds++ % 97, ROUND], rows = Math.max(1, Math.round((y1 - y0) / 0.5)), ids = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= n; i++) { const w = i / n * Math.PI * 2, way = [Math.cos(w), Math.sin(w), 0], y = mix(y0, y1, j / rows); ids.push(this.corner([u + way[0] * r, v + way[1] * r, y], way, [w * r, y - y0], cell)); }
    for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; this.four(ids[a], ids[a + 1], ids[a + n + 2], ids[a + n + 1], this.temple.hand < 0); }
  }
  // A dust sheet over something large: it falls over the edges in folds, and one side of it stands higher.
  cloth(one) {
    const cu = (one.u0 + one.u1) / 2, cv = (one.v0 + one.v1) / 2, wide = (one.u1 - one.u0) / 2, deep = (one.v1 - one.v0) / 2, n = 132, side = 8, over = 6, cell = [1, 1, this.seeds++ % 97, CLOTH];
    const outline = (w) => { const c = Math.cos(w), s = Math.sin(w), k = (Math.abs(c) ** 5 + Math.abs(s) ** 5) ** -0.2; return [c * k * wide, s * k * deep]; };
    const top = (u, v) => one.tall * (0.86 + 0.14 * smooth(0.5, -0.4, u / wide)) - 0.3 * smooth(0.34, 0.62, u / wide) - 0.05 * Math.sin(v * 4 + u) ** 2;
    const fold = (w) => Math.sin(w * 13 + Math.sin(w * 5) * 1.4), hem = (w) => 0.17 + 0.07 * Math.sin(w * 4 + 1);
    // t: 0 at the hem, 1 at the edge above, 2 in the middle of the top.
    const spot = (w, t) => {
      const [u, v] = outline(w), k = t < 1 ? 1 + 0.08 * (1 - t) + 0.06 * fold(w) * (0.25 + 0.75 * (1 - t)) - 0.05 * smooth(0.82, 1, t) : (2 - t) * (0.95 + 0.015 * fold(w)), a = u * k, b = v * k;
      return [cu + a, cv + b, one.y + (t < 1 ? mix(hem(w), top(a, b) - 0.05, t) + 0.05 * smooth(0.8, 1, t) : top(a, b))];
    };
    const facing = (w, t) => {
      if (t > 1.99) return [0, 0, 1];
      const less = (a, b) => a.map((x, i) => x - b[i]), c = cross(less(spot(w + 0.01, t), spot(w - 0.01, t)), less(spot(w, Math.min(2, t + 0.02)), spot(w, Math.max(0, t - 0.02)))), l = Math.hypot(...c) || 1;
      return c.map((x) => x / l);
    };
    const ids = [];
    for (let j = 0; j <= side + over; j++) for (let i = 0; i <= n; i++) {
      const w = i / n * Math.PI * 2, t = j <= side ? j / side : 1 + (j - side) / over, p = spot(w, t), face = facing(w, t), [k] = this.light(p, face);
      ids.push(this.corner(p, face, t <= 1 ? [w * 1.6, t * one.tall] : [w * 1.6, one.tall + (t - 1) * deep], cell, k * -0.34 + 0.04 + (t <= 1 ? 0.2 * fold(w) * (1 - 0.55 * t) - 0.08 * (1 - t) : 0)));
    }
    for (let j = 0; j < side + over; j++) for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i, flip = this.temple.hand < 0;
      if (j < side + over - 1) this.four(ids[a], ids[a + 1], ids[a + n + 2], ids[a + n + 1], flip); else this.index.push(ids[a], ids[a + (flip ? n + 1 : 1)], ids[a + (flip ? 1 : n + 1)]); // they meet in the middle
    }
    // Ink along the hem, and in the deepest folds.
    for (let i = 0; i < n; i++) {
      const w = i / n * Math.PI * 2, step = Math.PI * 2 / n;
      this.line(spot(w, 0), spot(w + step, 0), 0.8, 0.014);
      if (fold(w) < fold(w - step) && fold(w) <= fold(w + step)) for (let t = 0; t < 0.75; t += 0.125) this.line(spot(w, t), spot(w, t + 0.125), 0.8 * (1 - t), 0.012);
    }
  }
  finish() {
    const F = (list) => new Float32Array(list), I = (list) => new Uint32Array(list);
    return { faces: { position: F(this.position), normal: F(this.normal), lit: F(this.lit), at: F(this.at), cell: F(this.cell), index: I(this.index) }, lines: { position: F(this.ends), other: F(this.others), side: F(this.side), index: I(this.lineIndex) } };
  }
}

// along, up and front may turn left or right: this is 1 or -1, so all faces look outwards.
const handOf = ({ along: a, front: f }) => { const [x, , z] = [a.x, 0, a.z], up = z * f.x - x * f.z; return up > 0 ? 1 : -1; };

export function stonesOf(scene, quest, name) {
  const temple = { ...scene.island.temple, hand: 1 };
  temple.hand = handOf(temple);
  return name === 'porch' ? porch(temple, scene.island.sun) : name === 'leaf' ? leaf(temple, scene.inside) : room(temple, scene.inside, quest, name);
}

function room(temple, inside, quest, name) {
  const space = inside.byName.get(name), { bright, look } = lightIn(inside, quest, name), stairs = space.kind === 'stairs', things = inside.solids.filter((one) => one.room === name && one.name !== 'sockets');
  const down = (v) => (stairs ? clamp(space.y0 < space.y1 ? (space.v1 - v) / (space.v1 - space.v0) : (v - space.v0) / (space.v1 - space.v0)) : 0);
  const stones = new Stones(temple, (p, n) => {
    let k = bright(...p, ...n);
    const floor = inside.floorIn(space, p[1]), high = p[2] - floor;
    // What stands on the floor darkens it all around, and the foot of every wall lies in shade.
    if (n[2] > 0.5 && high < 0.05) for (const one of things) { const d = Math.hypot(p[0] - clamp(p[0], one.u0, one.u1), p[1] - clamp(p[1], one.v0, one.v1)); k *= mix(0.6, 1, smooth(0, 0.55, d)); }
    if (n[2] < 0.5 && space.kind !== 'room') k *= mix(0.72, 1, smooth(0, 0.7, high));
    return [k, down(p[1]), n[2] > 0.5 ? 0.2 : 1 - clamp(high / 2.2)];
  });
  const { u0, u1, v0, y0 } = space, v1 = space.edge ?? space.v1;

  for (const s of surfacesOf(inside, name)) {
    if (s.what === 'steps') continue;
    const deep = stairs && s.what === 'wall' ? 0.5 : 0; // the walls beside steps go down behind them
    stones.sheet([s.o[0], s.o[1], s.o[2] - deep], s.a, s.b, s.n, s.A, s.B + deep, { block: BLOCK[s.what], holes: s.holes, step: s.what === 'floor' ? 0.5 : 0.8 });
    // Heavy stones frame every opening. They reach through the wall and stand out a little on all sides.
    for (const [h0, h1, , top] of s.holes) {
      const v = s.o[1], way = s.n[1], [a, b] = way > 0 ? [v - 0.5, v + 0.13] : [v - 0.13, v + 0.5], back = way > 0 ? 'b' : 'f', n = Math.round(top / 0.5), left = s.o[0] + h0, right = s.o[0] + h1;
      for (let i = 0; i < n; i++) for (const side of [-1, 1]) { const wide = i % 2 ? 0.68 : 0.5, from = side < 0 ? left + 0.025 - wide : right - 0.025; stones.box(from, from + wide, a, b, y0 + top * i / n, y0 + top * (i + 1) / n, { block: [3, 3], skip: `${back}u${i < n - 1 ? 't' : ''}`, more: 0.09, ink: 0.6, wide: 0.012 }); }
      stones.box(left - 0.78, right + 0.78, a, b + (way > 0 ? 0.05 : 0), y0 + top - 0.025, y0 + top + 0.55, { block: [6, 3], skip: back, more: 0.12, ink: 0.7 });
      stones.sheet([left, way > 0 ? v - 0.2 : v, y0], [1, 0, 0], [0, 1, 0], [0, 0, 1], right - left, 0.2, { block: [6, 3] }); // the threshold
    }
  }

  if (space.kind === 'room') {
    // Ink where walls meet each other, the floor and the ledges of the ceiling.
    const ledges = vault(space), wall = space.wall;
    for (const u of [u0, u1]) { for (const v of [v0, v1]) stones.line([u, v, y0], [u, v, y0 + wall], 0.6, 0.02); stones.line([u, v0, y0], [u, v1, y0], 0.75, 0.018); }
    for (const [v, way] of [[v0, 1], [v1, -1]]) {
      const s = surfacesOf(inside, name).find((one) => one.what === 'wall' && one.n[1] === way), holes = s.holes.map(([a, b]) => [u0 + a, u0 + b]).sort((a, b) => a[0] - b[0]); let from = u0;
      for (const [a, b] of [...holes, [u1, u1]]) { if (a - from > 0.05) stones.line([from, v, y0], [a, v, y0], 0.75, 0.018); from = b; }
    }
    ledges.forEach(({ half, y }, i) => { if (i) for (const way of [-1, 1]) { stones.line([way * half, v0, y0 + ledges[i - 1].y], [way * half, v1, y0 + ledges[i - 1].y], 0.55, 0.018); for (const v of [v0, v1]) stones.line([way * half, v, y0 + ledges[i - 1].y], [way * half, v, y0 + y], 0.4, 0.016); } });
    // Dry channels: a dark bed between two rows of kerb stones.
    for (const at of look.channels) {
      const u = at * u1;
      stones.sheet([u - 0.3, v0, y0 + 0.012], [0, 1, 0], [1, 0, 0], [0, 0, 1], v1 - v0, 0.6, { block: [2.2, 0.6], more: -0.16, step: 0.8 });
      for (const way of [-1, 1]) stones.box(u + way * 0.4 - 0.1, u + way * 0.4 + 0.1, v0, v1, y0, y0 + 0.09, { block: [0.8, 0.8], skip: 'fbu', more: 0.05, ink: 0.55, wide: 0.012, step: 0.8 });
    }
  } else if (stairs) {
    // Real steps, each with a worn, light edge.
    const long = Math.hypot(v1 - v0, space.y1 - space.y0), count = Math.round(long / 0.6), run = (v1 - v0) / count, up = space.y1 > space.y0 ? 1 : -1, rise = Math.abs(space.y1 - space.y0) / count;
    for (let i = 0; i < count; i++) {
      const v = v0 + run * i, y = mix(space.y0, space.y1, (i + 0.5) / count), nose = up > 0 ? v : v + run;
      stones.sheet([u0, v, y], [1, 0, 0], [0, 1, 0], [0, 0, 1], u1 - u0, run, { block: [1.1, 3], more: 0.05, step: 0.8 });
      stones.sheet([u0, nose, y - rise], [1, 0, 0], [0, 0, 1], [0, -up, 0], u1 - u0, rise, { block: [1.1, 3], more: -0.05, step: 0.8 });
      stones.line([u0, nose, y], [u1, nose, y], 0.6, 0.014);
    }
    for (const u of [u0, u1]) stones.line([u, v0, space.y0 + space.tall], [u, v1, space.y1 + space.tall], 0.5, 0.018);
  } else {
    // The way in: its floor ends at the threshold, not a hand further.
    const end = inside.floorIn(space, v1);
    for (const u of [u0, u1]) { stones.line([u, v0, space.y0], [u, v1, end], 0.7, 0.018); stones.line([u, v0, space.y0 + space.tall], [u, v1, end + space.tall], 0.5, 0.018); }
  }

  for (const one of things) {
    const { u, v, y, tall } = one, W = (one.u1 - one.u0) / 2, D = (one.v1 - one.v0) / 2;
    const box = (w, d, low, high, how = {}) => stones.box(u - w, u + w, v - d, v + d, y + low, y + high, how);
    if (one.name === 'altar') {
      box(W, D, 0, 0.2, { block: [0.8, 1], skip: 'u' });
      box(W * 0.86, D * 0.78, 0.2, tall - 0.24, { block: [0.62, 0.3], skip: 'ut', more: -0.04 });
      box(W, D, tall - 0.24, tall, { block: [1.4, 1], cap: 0.05, wide: 0.02 });
      for (const way of [-1, 1]) for (const [low, strong] of [[0.5, 0.7], [0.62, 0.45]]) { // two bands of waves in the stone
        const n = 54, at = (i) => [u - W * 0.8 + W * 1.6 * i / n, v + way * (D * 0.78 + 0.004), y + low + 0.035 * Math.sin(i / 6 * Math.PI * 2)];
        for (let i = 0; i < n; i++) stones.line(at(i), at(i + 1), strong, 0.014);
      }
    } else if (one.name === 'stele') {
      box(W * 1.08, D * 1.4, 0, 0.2, { block: [0.9, 1], skip: 'u' });
      box(W, D, 0.2, tall, { block: [3, 0.62], skip: 'u', wide: 0.02 });
    } else if (one.name === 'pillar') {
      box(W * 1.02, D * 1.02, 0, 0.34, { block: [3, 3], skip: 'u' });
      stones.column(u, v, W * 0.82, y + 0.34, y + tall - 0.46, 0.62);
      box(W * 1.02, D * 1.02, tall - 0.46, tall - 0.2, { block: [3, 3], skip: 't' });
      box(W * 1.25, D * 1.25, tall - 0.2, tall + 0.1, { block: [3, 3], skip: 't' });
    } else if (one.name === 'bench') {
      const wood = { kind: WOOD, block: [3, 0.26], ink: 0.8 };
      box(W, D, tall - 0.09, tall, wood); box(W * 0.86, D * 0.94, 0.2, 0.26, { ...wood, skip: 'u' });
      for (const a of [-1, 1]) for (const b of [-1, 1]) stones.box(u + a * W * 0.82 - 0.055, u + a * W * 0.82 + 0.055, v + b * D * 0.9 - 0.055, v + b * D * 0.9 + 0.055, y, y + tall - 0.09, { ...wood, block: [3, 0.7], skip: 'ut' });
    } else { // a little of what is under the cloth shows below it
      box(W - 0.12, D - 0.1, 0, 0.4, { skip: 'ut', ink: 0, more: -0.22 }); stones.cloth(one);
    }
  }
  return stones.finish();
}

// The porch in daylight, with the doorway that leans in towards the top.
function porch(temple, sun) {
  const { half, out, tall, doorHalf, doorTall } = temple.porch, y0 = temple.base, low = -0.6, opening = (y) => doorHalf * mix(1, 0.76, clamp(y / doorTall));
  // As in temple.js: the ramp runs from deep shade over plain rock to sun.
  const stones = new Stones(temple, (p, n) => {
    const { along: a, front: f } = temple, light = (a.x * n[0] + f.x * n[1]) * sun.x + n[2] * sun.y + (a.z * n[0] + f.z * n[1]) * sun.z, inner = p[1] < out - 0.02 && Math.abs(p[0]) < half - 0.3;
    let lit = 0.52 + light * 0.75 + 0.1;
    if (inner) lit = n[1] < -0.5 ? 0.3 : n[2] < -0.5 ? 0.45 : 0.74; // the sides of the doorway catch light from the sand
    lit -= 0.16 * (1 - smooth(0, 0.9, p[2] - y0)) + 0.1 * smooth(tall - 1.3, tall - 0.6, p[2] - y0) * (n[1] > 0.5 ? 1 : 0);
    const t = lit < 0.5 ? 1 + 2 * lit : 2 + (lit - 0.5) * 4;
    return [clamp(t, 0, 4) * 0.3, 0, 1 - clamp((p[2] - y0) / 2)];
  });
  const front = { block: [1.25, 0.72], step: 0.7 };
  for (const side of [-1, 1]) {
    // Left and right of the doorway, along its leaning edge.
    stones.sheet([0, out, y0 + low], [side, 0, 0], [0, 0, 1], [0, 1, 0], half, doorTall - low, { ...front, edge: (b) => opening(b + low), start: [side > 0 ? 0 : 40, 0] });
    stones.sheet([0, out, y0 + doorTall], [side, 0, 0], [0, 0, 1], [0, 1, 0], half, tall - doorTall - 0.5, { ...front, start: [side > 0 ? 0 : 40, doorTall] });
    stones.sheet([side * half, out - 5, y0 + low], [0, 1, 0], [0, 0, 1], [side, 0, 0], 5, tall - low - 0.5, front);
    stones.line([side * half, out, y0 + low], [side * half, out, y0 + tall - 0.5], 0.75, 0.03);
    // The frame: heavy stones, one long and one short, that follow the lean.
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a = doorTall * i / n, b = doorTall * (i + 1) / n, wide = i % 2 ? 0.74 : 0.5, v = out + 0.16, y = [y0 + a, y0 + b], i0 = opening(a), i1 = opening(b), o0 = i0 + wide, o1 = i1 + wide, foot = i ? 0 : low;
      const at = (u, k, d = v) => [side * u, d, k ? y[1] : y[0] + foot], cell = [3, 3, 7 + i + side, STONE], more = 0.05;
      const patch = (points, normal, extra = 0) => { const ids = points.map((p) => stones.corner(p, normal, [Math.abs(p[0]) + (p[1] - out) + i, p[2] - y0], cell, more + extra)), e = add(points[1], points[0], -1), g = add(points[2], points[0], -1); stones.four(...ids, dot(cross(e, g), normal) < 0 !== temple.hand < 0); };
      patch([at(i0, 0), at(o0, 0), at(o1, 1), at(i1, 1)], [0, 1, 0]);
      patch([at(i0, 0), at(i0, 0, out - 0.5), at(i1, 1, out - 0.5), at(i1, 1)], [-side, 0, 0]);
      patch([at(o0, 0), at(o0, 0, out), at(o1, 1, out), at(o1, 1)], [side, 0, 0]);
      patch([at(i1, 1), at(o1, 1), at(o1, 1, out), at(i1, 1, out)], [0, 0, 1], 0.05); patch([at(i0, 0), at(o0, 0), at(o0, 0, out), at(i0, 0, out)], [0, 0, -1]);
      stones.round([at(i0, 0), at(o0, 0), at(o1, 1), at(i1, 1)], 0.8, 0.024);
      stones.line(at(i0, 0, out - 0.5), at(i1, 1, out - 0.5), 0.6, 0.018);
    }
    // Seen from inside: the back of the front wall beside the doorway.
    stones.sheet([0, out - 0.5, y0 + low], [side, 0, 0], [0, 0, 1], [0, -1, 0], half, doorTall - low, { ...front, edge: (b) => opening(b + low) });
  }
  stones.sheet([-doorHalf, out - 0.6, y0 + 0.02], [1, 0, 0], [0, 1, 0], [0, 0, 1], doorHalf * 2, 0.6, { block: [6, 3] }); // the ground before the closed door
  const top = opening(doorTall);
  stones.box(-top - 1, top + 1, out - 0.5, out + 0.26, y0 + doorTall, y0 + doorTall + 0.62, { block: [6, 3], skip: 'b', more: 0.06, wide: 0.026 }); // one heavy flat stone
  stones.box(-half - 0.22, half + 0.22, out - 5, out + 0.34, y0 + tall - 0.5, y0 + tall + 0.08, { block: [1.7, 3], skip: 'b', more: 0.08, wide: 0.03, step: 0.8 });
  return stones.finish();
}

// The door: one heavy slab behind the frame, in the shade of the porch, with raised bands around what is carved in it.
function leaf(temple, { way, spots }) {
  const y0 = temple.base, { u0, u1, v0, v1, tall } = way, { wide, tall: high, y } = spots.door;
  const stones = new Stones(temple, (p, n) => {
    const up = p[2] - y0, k = (n[1] > 0.5 ? 0.66 : n[2] > 0.5 ? 0.86 : 0.4) * mix(1, 0.72, smooth(2.9, tall, up)) * mix(1, 0.8, smooth(0.9, 1.7, Math.abs(p[0]))) * mix(0.8, 1, smooth(0, 0.5, up));
    return [k, 0, 1 - clamp(up / 1.6)];
  });
  stones.box(u0, u1, v0, v1, y0 - 0.1, y0 + tall, { block: [4, 1.86], skip: 'bu', ink: 0 });
  const band = (a, b, c, d) => stones.box(a, b, v1, v1 + 0.09, c, d, { block: [6, 3], skip: 'bu', more: 0.1, ink: 0.75, wide: 0.02 }), top = y + high / 2 + 0.06, half = wide / 2 + 0.07;
  for (const side of [-1, 1]) { const a = side * half, b = side * (half + 0.24); band(Math.min(a, b), Math.max(a, b), y0, y0 + tall); }
  band(-half, half, top, top + 0.26); band(-half, half, top + 1.02, top + 1.28);
  // Steps cut into the field above, as on the terraces.
  const steps = 4, w = (half * 2 - 0.3) / steps, h = 0.17;
  for (let i = 0; i < steps; i++) { const a = -half + 0.15 + w * i, base = top + 0.4, line = [[0, 0], [0, h], [0.25, h], [0.25, h * 2], [0.75, h * 2], [0.75, h], [1, h], [1, 0]]; for (let j = 1; j < line.length; j++) stones.line([a + line[j - 1][0] * w, v1 + 0.004, base + line[j - 1][1]], [a + line[j][0] * w, v1 + 0.004, base + line[j][1]], 0.7, 0.03); }
  return stones.finish();
}
