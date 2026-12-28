// Covers a body with flat discs. Pure maths, so workers and tests can use it.
// A disc here knows how the surface bends under it. The shader (look/shaders/skin.frag.glsl) uses that to give every
// disc the exact outline, light and depth of a smooth body, so a few hundred discs look like one clean shape.
//
// - Flesh is a list of soft blobs that melt into each other: torso, neck, legs. cover() spreads discs evenly over it.
// - tube() makes tapering things with a clear edge: tusks, ears, bristles, hooves, tails.
// Everything is in the rest pose, in metres: x to the right, y up, -z ahead.
import { smooth } from '../lib/math.js';
import { rng } from '../lib/random.js';

export const DISC = 24; // numbers per disc, in the order of push()
export const MAX_BONES = 40; // the shader is made for this many, so all kinds of animals share one
export const KIND = { coat: 0, face: 1, plain: 2, nose: 3, tuft: 4 }; // a tuft has the colours of the coat, but its own light

const H = 0.0012, TETRA = [[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]];

export class Flesh {
  // Each blob: { a, b, ra, rb, squash: [x, y, z], soft, bone, detail }. soft is how far it melts into its
  // neighbours. detail above 1 makes its discs smaller.
  constructor(blobs) {
    this.blobs = blobs.map(({ a, b, ra, rb, squash = [1, 1, 1], soft = 0.05, bone, detail = 1, limb = false }) => {
      const [sx, sy, sz] = squash, mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, mz = (a[2] + b[2]) / 2;
      const ax = (a[0] - mx) / sx, ay = (a[1] - my) / sy, az = (a[2] - mz) / sz, ux = -2 * ax, uy = -2 * ay, uz = -2 * az, l2 = Math.max(1e-9, ux * ux + uy * uy + uz * uz), rr = ra - rb;
      return { a, b, ra, rb, squash, soft, bone, detail, limb, sx, sy, sz, mx, my, mz, ax, ay, az, ux, uy, uz, l2, rr, a2: l2 - rr * rr, thin: Math.min(sx, sy, sz), near: Math.sqrt(l2) / 2 * Math.max(sx, sy, sz) + Math.max(ra, rb) * Math.max(sx, sy, sz) };
    });
  }

  // Roughly how far a point is outside one blob: a cone with round ends.
  one(o, x, y, z) {
    const px = (x - o.mx) / o.sx - o.ax, py = (y - o.my) / o.sy - o.ay, pz = (z - o.mz) / o.sz - o.az;
    if (o.a2 <= 0) { // One end swallows the other.
      const first = o.ra > o.rb;
      return (first ? Math.sqrt(px * px + py * py + pz * pz) - o.ra : Math.sqrt((px - o.ux) ** 2 + (py - o.uy) ** 2 + (pz - o.uz) ** 2) - o.rb) * o.thin;
    }
    const s = px * o.ux + py * o.uy + pz * o.uz, e = s - o.l2, l2 = o.l2;
    const qx = px * l2 - o.ux * s, qy = py * l2 - o.uy * s, qz = pz * l2 - o.uz * s, x2 = qx * qx + qy * qy + qz * qz, k = Math.sign(o.rr) * o.rr * o.rr * x2;
    if (Math.sign(e) * o.a2 * e * e * l2 > k) return (Math.sqrt(x2 + e * e * l2) / l2 - o.rb) * o.thin;
    if (Math.sign(s) * o.a2 * s * s * l2 < k) return (Math.sqrt(x2 + s * s * l2) / l2 - o.ra) * o.thin;
    return ((Math.sqrt(x2 * o.a2 / l2) + s * o.rr) / l2 - o.ra) * o.thin;
  }

  distance(x, y, z) {
    let best = 1e9;
    for (const o of this.blobs) {
      const dx = x - o.mx, dy = y - o.my, dz = z - o.mz, reach = best + o.soft + o.near;
      if (best < 1e8 && (reach < 0 || dx * dx + dy * dy + dz * dz > reach * reach)) continue;
      const d = this.one(o, x, y, z), h = Math.max(0, o.soft - Math.abs(d - best));
      best = Math.min(best, d) - h * h / (4 * o.soft);
    }
    return best;
  }

  // Whether skin of another flesh, size across, lies on this one from edge to edge.
  holds(other, x, y, z, n, size) {
    if (Math.abs(this.distance(x, y, z)) > 0.008 || this.flat(x, y, z, n) < 0.91) return false;
    const u = unit(Math.abs(n[1]) < 0.8 ? cross([0, 1, 0], n) : cross([1, 0, 0], n)), v = cross(n, u);
    for (let i = 0; i < 8; i++) {
      const c = Math.cos(i * 0.7854) * size * 0.9, s = Math.sin(i * 0.7854) * size * 0.9, px = x + u[0] * c + v[0] * s, py = y + u[1] * c + v[1] * s, pz = z + u[2] * c + v[2] * s;
      if (this.distance(px, py, pz) - other.distance(px, py, pz) > 0.012) return false;
    }
    return true;
  }

  // How well skin that faces along n lies on this flesh: 1 is flat, 0 on edge.
  flat(x, y, z, n) { const e = 0.004; return (this.distance(x + e * n[0], y + e * n[1], z + e * n[2]) - this.distance(x, y, z)) / e; }

  // The outward direction at p, into out[3..5], and the distance there.
  slope(p, out) {
    let f = 0, x = 0, y = 0, z = 0;
    for (const [i, j, k] of TETRA) { const d = this.distance(p[0] + i * H, p[1] + j * H, p[2] + k * H); f += d; x += i * d; y += j * d; z += k * d; }
    const l = Math.sqrt(x * x + y * y + z * z) || 1;
    out[3] = x / l; out[4] = y / l; out[5] = z / l;
    out[6] = l / (4 * H);
    return f / 4;
  }

  // Moves p onto the surface. Returns how far off it still is.
  settle(p, out, turns = 3) {
    let f = 0;
    for (let i = 0; i < turns; i++) {
      f = this.slope(p, out);
      const step = f / Math.max(0.3, out[6]);
      p[0] -= out[3] * step; p[1] -= out[4] * step; p[2] -= out[5] * step;
    }
    return Math.abs(f);
  }

  // The two bones a point follows most, and the share of the second. n is the way the skin faces there. The trunk bends
  // softly, but a leg is stiff: only skin that lies flat on it goes along, so nothing at its root tears off as a flap.
  bones(x, y, z, n) {
    const near = new Map();
    let best = 1e9;
    for (const o of this.blobs) { const d = this.one(o, x, y, z), old = near.get(o.bone); if (!old || d < old.d) near.set(o.bone, { d, o }); if (d < best) best = d; }
    let a = null, b = null;
    for (const [bone, { d, o }] of near) {
      let w = Math.max(0, 1 - (d - best) / (o.soft * 1.5 + 0.004)) ** 2;
      if (o.limb && w > 0 && n) { const e = 0.004, flat = Math.max(0, (this.one(o, x + e * n[0], y + e * n[1], z + e * n[2]) - d) / e / o.thin); w *= 0.001 + smooth(0.8, 0.97, flat) * smooth(0.014, 0.004, d); }
      const entry = { bone, w, limb: o.limb };
      if (!a || w > a.w) { b = a; a = entry; } else if (!b || w > b.w) b = entry;
    }
    if (!b || b.w <= 0.01) return { a: a.bone, b: a.bone, share: 0 };
    const share = b.w / (a.w + b.w);
    return { a: a.bone, b: b.bone, share: a.limb || b.limb ? 0.5 * smooth(0.35, 0.5, share) : share };
  }
}

export class Skin {
  constructor(seed = 1) { this.discs = []; this.random = rng(seed); }

  get count() { return this.discs.length / DISC; }

  // One disc: where, half its length, which way it faces, half its width, its long direction, how much the skin bends
  // along and across, the two bones it follows, its kind and colour.
  push(x, y, z, long, nx, ny, nz, wide, tx, ty, tz, bendA, bendB, a, b, share, kind, colour, smear = 0) {
    this.discs.push(x, y, z, long, nx, ny, nz, wide, tx, ty, tz, 0, bendA, bendB, a + b * 64, share, kind, colour, smear, -1, 0, 0, 0, 0);
  }

  // One short piece of a round thing: the disc always turns to the eye and shows a slice of a cone. narrow is how much
  // thinner its end is, flat squashes it towards its facing side, which can have a colour of its own. cuts are the
  // slopes of both ends, so that pieces around a bend meet without a gap.
  piece(x, y, z, long, nx, ny, nz, wide, tx, ty, tz, narrow, flat, a, b, share, kind, colour, smear, inside, cuts) {
    this.discs.push(x, y, z, long, nx, ny, nz, wide, tx, ty, tz, narrow, flat, inside, a + b * 64, share, kind, colour, smear, 1, ...cuts);
  }

  // Spreads discs over flesh so that every point is covered. fine is the size of a disc as a share of how thick the body
  // is there. look(point, bone, normal) gives { kind, colour }. keep(x, y, z, normal) can leave
  // parts out, and is asked again once the normal and the size are known. caps looks closely at the ends of each blob,
  // which a wide flat body needs where nothing else covers them.
  cover(flesh, { fine = 0.62, least = 0.012, most = 0.09, look, smears = (bone) => 0, keep = null, caps = false }) {
    const { random } = this, tries = [];
    for (const o of flesh.blobs) {
      const ax = [o.b[0] - o.a[0], o.b[1] - o.a[1], o.b[2] - o.a[2]], long = Math.hypot(...ax), dir = long > 1e-6 ? ax.map((c) => c / long) : [0, 1, 0];
      const side = Math.abs(dir[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0], k = side[0] * dir[0] + side[1] * dir[1] + side[2] * dir[2];
      const u = side.map((c, i) => c - dir[i] * k), ul = Math.hypot(...u); u.forEach((c, i) => { u[i] = c / ul; });
      const v = [dir[1] * u[2] - dir[2] * u[1], dir[2] * u[0] - dir[0] * u[2], dir[0] * u[1] - dir[1] * u[0]];
      const total = long + (o.ra + o.rb);
      if (caps) for (const [end, r, way] of [[-o.ra, o.ra, 1], [long + o.rb, o.rb, -1]]) for (const back of [0, 0.03, 0.1, 0.2]) {
        const ring = r * Math.sqrt(1 - (1 - back) ** 2), n = back ? 8 : 1, s = end + way * back * r, size = Math.min(most, Math.max(least, fine * r * Math.min(1, o.thin * 1.1))) / o.detail;
        for (let j = 0; j < n; j++) {
          const w = j / n * 6.2832 + back * 9, q = [0, 1, 2].map((i) => o.a[i] + dir[i] * s + (u[i] * Math.cos(w) + v[i] * Math.sin(w)) * ring);
          tries.push({ x: o.mx + (q[0] - o.mx) * o.sx, y: o.my + (q[1] - o.my) * o.sy, z: o.mz + (q[2] - o.mz) * o.sz, size, order: random() });
        }
      }
      for (let s = -o.ra; s < long + o.rb;) {
        const t = Math.min(1, Math.max(0, long ? s / long : 0)), r = o.ra + (o.rb - o.ra) * t, size = Math.min(most, Math.max(least, fine * r * Math.min(1, o.thin * 1.1))) / o.detail, gap = size * 0.42;
        const over = s < 0 ? -s / o.ra : s > long ? (s - long) / o.rb : 0, ring = r * Math.sqrt(Math.max(0, 1 - over * over)), n = Math.max(3, Math.ceil(ring * 6.2832 / gap)), off = random() * 6.2832;
        for (let j = 0; j < n; j++) {
          const w = off + j / n * 6.2832, cu = Math.cos(w) * ring, cv = Math.sin(w) * ring, q = [0, 1, 2].map((i) => o.a[i] + dir[i] * s + u[i] * cu + v[i] * cv);
          tries.push({ x: o.mx + (q[0] - o.mx) * o.sx, y: o.my + (q[1] - o.my) * o.sy, z: o.mz + (q[2] - o.mz) * o.sz, size, order: random() });
        }
        s += Math.max(gap, total * 0.004);
      }
    }
    tries.sort((p, q) => p.order - q.order);
    const cells = new Map(), key = (x, y, z) => (Math.floor(x / most) + 64) * 16384 + (Math.floor(y / most) + 64) * 128 + Math.floor(z / most) + 64;
    // Is there a disc close enough to cover this point already?
    const taken = (x, y, z, size, share) => {
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
        const list = cells.get(key(x + i * most, y + j * most, z + k * most));
        if (list) for (const q of list) { const d = Math.min(size, q.size) * share; if ((q.x - x) ** 2 + (q.y - y) ** 2 + (q.z - z) ** 2 < d * d) return true; }
      }
      return false;
    };
    const p = [0, 0, 0], at = new Float64Array(7), found = [];
    for (const c of tries) {
      if (flesh.distance(c.x, c.y, c.z) < -0.45 * c.size - 0.012 || taken(c.x, c.y, c.z, c.size, 0.72) || keep?.(c.x, c.y, c.z) === false) continue;
      p[0] = c.x; p[1] = c.y; p[2] = c.z;
      if (flesh.settle(p, at) > 0.002 || taken(p[0], p[1], p[2], c.size, 1)) continue;
      const q = { x: p[0], y: p[1], z: p[2], size: c.size, n: [at[3], at[4], at[5]] }, id = key(q.x, q.y, q.z);
      if (cells.has(id)) cells.get(id).push(q); else cells.set(id, [q]);
      found.push(q);
    }
    for (const q of found) {
      if (keep?.(q.x, q.y, q.z, q.n, q.size) === false) continue;
      const fit = bendAt(flesh, q, q.size * 0.7), { a, b, share } = flesh.bones(q.x, q.y, q.z, fit.n), { kind, colour } = look(q, a, fit.n);
      // Joints stretch the skin, so discs there overlap a little more.
      const wide = q.size * (1.13 + 0.5 * Math.min(share, 1 - share));
      this.push(q.x, q.y, q.z, wide, ...fit.n, wide, ...fit.t, fit.a, fit.b, a, b, share, kind, colour, smears(a) * (1 - share) + smears(b) * share);
    }
    return this;
  }

  // A tapering tube through points { p, r, bone }. flat squashes it along `up`, and inside colours that side.
  // A last radius of 0 makes a clean point. end closes it with a flat disc.
  tube(points, { stretch = 1.6, flat = 1, up = [0, 1, 0], kind = KIND.plain, colour = 0, inside = -1, end = false, smear = 0 }) {
    const n = points.length - 1, dims = [0, 1, 2];
    // A smooth curve through the points, which runs on straight past both ends.
    const curve = (t, get) => {
      const i = Math.min(n - 1, Math.floor(t)), f = t - i, b = get(points[i]), c = get(points[i + 1]), a = i ? get(points[i - 1]) : 2 * b - c, d = i + 2 <= n ? get(points[i + 2]) : 2 * c - b;
      return 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f);
    };
    const centre = (t) => dims.map((i) => curve(t, (q) => q.p[i])), radius = (t) => Math.max(0, curve(t, (q) => q.r));
    const ahead = (t) => { const a = centre(Math.max(0, t - 0.02)), b = centre(Math.min(n, t + 0.02)); return unit(dims.map((i) => b[i] - a[i])); };
    // Pieces get shorter where the tube gets thinner.
    const marks = [0];
    let long = 0;
    const lengths = [0];
    for (let i = 1; i <= 40; i++) { const a = centre((i - 1) / 40 * n), b = centre(i / 40 * n); long += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); lengths.push(long); }
    const toT = (s) => { let i = 1; while (i < 40 && lengths[i] < s) i++; return (i - 1 + (s - lengths[i - 1]) / Math.max(1e-9, lengths[i] - lengths[i - 1])) / 40 * n; };
    for (let s = 0; s < long - 1e-6;) { s += Math.max(long * 0.1, radius(toT(s)) * stretch); marks.push(Math.min(long, s)); }
    if (marks.length > 2 && long - marks.at(-2) < (marks.at(-2) - marks.at(-3)) * 0.4) marks.splice(-2, 1);
    for (let row = 1; row < marks.length; row++) {
      const t0 = toT(marks[row - 1]), t1 = toT(marks[row]), tm = (t0 + t1) / 2, c0 = centre(t0), c1 = centre(t1), r0 = radius(t0), r1 = radius(t1);
      const axis = unit(dims.map((k) => c1[k] - c0[k])), k = dot(up, axis), side = unit(dims.map((j) => up[j] - axis[j] * k)), i = Math.min(n - 1, Math.floor(tm)), a = points[i].bone, b = points[i + 1].bone;
      const half = Math.hypot(c1[0] - c0[0], c1[1] - c0[1], c1[2] - c0[2]) / 2, narrow = (r1 - r0) / Math.max(1e-6, r1 + r0), across = cross(side, axis);
      const slope = (t) => { const d = ahead(t), x = Math.max(0.3, dot(d, axis)); return [-dot(d, across) / x, -dot(d, side) / x]; };
      this.piece(...dims.map((j) => (c0[j] + c1[j]) / 2), half, ...side, (r0 + r1) / 2, ...axis, narrow, flat, a, b, a === b ? 0 : tm - i, kind, colour, smear, inside, [...slope(t0), ...slope(t1)]);
    }
    if (end) this.plate(centre(n), ahead(n), up, points[n].r, points[n].r * flat, { bone: points[n].bone, colour, kind });
    return this;
  }

  // One large flat disc: the sole of a hoof, the front of a nose.
  plate(c, normal, up, wide, tall, { bone, colour = 0, kind = KIND.plain, bend = 0, smear = 0 }) {
    const n = unit(normal), k = dot(up, n), t = unit(up.map((x, i) => x - n[i] * k));
    this.push(...c, tall, ...n, wide, ...t, bend, bend, bone, bone, 0, kind, colour, smear);
    return this;
  }

  finish() { return Float32Array.from(this.discs); }
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.sqrt(dot(a, a)) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// How the surface bends around a point: looks how far it falls away from the flat disc in eight directions, and finds
// the two directions, at right angles, in which it bends most and least.
function bendAt(flesh, { x, y, z, n }, far) {
  const u = unit(Math.abs(n[1]) < 0.8 ? cross([0, 1, 0], n) : cross([1, 0, 0], n)), v = cross(n, u);
  const fall = (cu, cv) => {
    const px = x + (u[0] * cu + v[0] * cv) * far, py = y + (u[1] * cu + v[1] * cv) * far, pz = z + (u[2] * cu + v[2] * cv) * far;
    let h = 0;
    for (let i = 0; i < 3; i++) { h -= flesh.distance(px + n[0] * h, py + n[1] * h, pz + n[2] * h) * 0.95; if (h < -far) return -far; if (h > far) return far; }
    return h;
  };
  const D = Math.SQRT1_2, a = fall(1, 0), b = fall(-1, 0), c = fall(0, 1), d = fall(0, -1), e = fall(D, D), f = fall(-D, -D), f2 = far * far;
  const uu = -(a + b) / f2, vv = -(c + d) / f2, uv = -(e + f) / f2 - (uu + vv) / 2, turn = Math.atan2(2 * uv, uu - vv) / 2, cos = Math.cos(turn), sin = Math.sin(turn);
  const su = (a - b) / (2 * far) * 0.5, sv = (c - d) / (2 * far) * 0.5, normal = unit([0, 1, 2].map((i) => n[i] - u[i] * su - v[i] * sv));
  const t = [0, 1, 2].map((i) => u[i] * cos + v[i] * sin), k = dot(t, normal), limit = 1.3 / far, clip = (q) => Math.max(-limit, Math.min(limit, q));
  return { n: normal, t: unit(t.map((q, i) => q - normal[i] * k)), a: clip(uu * cos * cos + vv * sin * sin + 2 * uv * sin * cos), b: clip(uu * sin * sin + vv * cos * cos - 2 * uv * sin * cos) };
}
