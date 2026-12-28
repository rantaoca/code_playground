// Builds the solid figure of a thing from its data file: a coconut, a hide, a heap of bait. Adding a thing needs no code.
// A shape is a list of parts, in metres, with y up and the middle of the thing at 0. paint names one of its colours.
//   { a, b, r: [ra, rb], paint, ... }      a limb, with the options of FigureShape.limb()
//   { plate, face, r, wide, paint }        a flat round face at a point, such as a cut. wide makes it an oval, this wide across
//   { ring, face, r, thick, pieces, paint } a ring around a point, from that many short limbs
//   { hair, on: [across, up], long, wide } that many strands combed down over an egg of this size
//   { heap, r, big, paint, skin }          that many cut pieces in a heap with this radius
//   { beads, a, b, out, r: [ra, rb], paint: [glass, glow, shine] } clear round beads around a stem from a to b
//   { ribbon: [points], side, wide, thick, paint: [one, other], stars } a wavy band, as wide as this along `side` in the middle and
//                                          narrower at its ends, with a star at each of these shares of its way, on both faces
//   { stem: [a, b], r, paint }             a thin stem from a to b
//   { line: [points], round, r, paint }    a line painted on something that is round about an axis (0 for x, 1 for y), such as a rib
//   { star, face, r, paint }               a star with five points, flat on a surface
//   { mark: [points], face, r, paint }     a line drawn on a flat surface, such as a letter
// A part with "bite": n is gone after the n-th move (eat.moves in data/foods.json).
import * as THREE from 'three';
import { hex, mix, smooth, TAU } from '../lib/math.js';
import { rng } from '../lib/random.js';
import { Figure } from '../look/figures.js';

const GOLD = Math.PI * (3 - Math.sqrt(5));

const minus = (a, b) => a.map((x, i) => x - b[i]), unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const starOn = (shape, bone, at, face, r, colour) => {
  const n = unit(face), u = unit(cross(Math.abs(n[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0], n)), v = cross(n, u);
  for (let k = 0; k < 5; k++) { const w = k / 5 * TAU + 0.3, d = u.map((x, i) => x * Math.cos(w) + v[i] * Math.sin(w)); shape.disc(bone, ...at.map((x, i) => x + d[i] * r * 0.45), ...n, r * 0.58, colour, { along: d, across: r * 0.26 }); }
};

// fine below 1 uses fewer discs, for things that are seen from further away.
export function addThing(shape, bone, parts, colours, fine = 1) {
  const random = rng(31), paint = (name) => { if (!colours[name]) throw new Error(`no colour called ${name}`); return hex(colours[name]); };
  for (const part of parts) {
    if (part.plate) {
      const n = part.face ?? [0, 1, 0];
      shape.disc(bone, ...part.plate, ...n, part.r, paint(part.paint), { along: Math.abs(n[0]) > 0.7 ? [0, 0, 1] : [1, 0, 0], ...(part.wide ? { across: part.wide } : {}) });
    } else if (part.ring) {
      const n = new THREE.Vector3(...part.face).normalize(), u = new THREE.Vector3(Math.abs(n.x) > 0.7 ? 0 : 1, 0, Math.abs(n.x) > 0.7 ? 1 : 0).cross(n).normalize(), v = new THREE.Vector3().crossVectors(n, u), names = [part.paint].flat();
      const at = (i) => { const w = i / part.pieces * TAU; return part.ring.map((x, k) => x + (u.getComponent(k) * Math.cos(w) + v.getComponent(k) * Math.sin(w)) * part.r); };
      for (let i = 0; i < part.pieces; i++) shape.limb(bone, at(i), at(i + 1), part.thick, part.thick, paint(names[i % names.length]), { up: part.face, detail: (part.detail ?? 1) * fine });
    } else if (part.hair) {
      const [wide, high] = part.on, names = [part.paint].flat(), many = Math.round(part.hair * Math.min(1, fine * 1.4)), thick = part.wide * Math.sqrt(part.hair / many);
      for (let i = 0; i < many; i++) {
        const u = 0.94 - 1.7 * (i + 0.5) / many, w = i * GOLD + random() * 0.5, long = part.long * (0.7 + 0.6 * random()), lift = part.lift ?? 0.003;
        // From one point of the egg to another further down.
        const at = (h, turn, out) => { const c = Math.sqrt(Math.max(0, 1 - h * h)); return [Math.cos(turn) * c * (wide + out), h * (high + out) + (part.y ?? 0), Math.sin(turn) * c * (wide + out)]; };
        const h = Math.max(-0.93, u - long / high);
        shape.strand(bone, at(u, w, lift * 0.5), at(h, w + (random() - 0.5) * 0.35, lift), thick, paint(names[i % names.length]), { up: [Math.cos(w), u, Math.sin(w)], pieces: fine < 1 ? 4 : 6 });
      }
    } else if (part.star && part.face) starOn(shape, bone, part.star, part.face, part.r, paint(part.paint));
    else if (part.line) {
      const { line, round, r } = part;
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1], d = minus(line[i], a), long = Math.hypot(...d), n = Math.max(1, Math.round(long / (r * 3.2) * Math.min(1, fine * 1.3)));
        for (let k = 0; k < n; k++) { const at = a.map((x, j) => x + d[j] * (k + 0.5) / n), out = unit(at.map((x, j) => (j === round ? 0 : x))); shape.disc(bone, ...at, ...out, long / n * 0.62, paint(part.paint), { along: unit(d), across: r }); }
      }
    } else if (part.mark) {
      for (let i = 1; i < part.mark.length; i++) { const a = part.mark[i - 1], b = part.mark[i], d = minus(b, a), long = Math.hypot(...d), n = Math.max(1, Math.round(long / (part.r * 7) * Math.min(1, fine * 1.3))); for (let k = 0; k < n; k++) shape.disc(bone, ...a.map((x, j) => x + d[j] * (k + 0.5) / n), ...part.face, long / n * 0.5 + part.r * 0.7, paint(part.paint), { along: unit(d), across: part.r }); }
    } else if (part.stem) shape.strand(bone, part.stem[0], part.stem[1], part.r, paint(part.paint), { up: [0, 0, 1], flat: 0.9, pieces: fine < 1 ? 7 : 16 });
    else if (part.beads) {
      const [glass, glow, shine] = part.paint.map(paint), d = minus(part.b, part.a);
      for (let i = 0; i < part.beads; i++) {
        const t = (i + 0.5) / part.beads, w = i * GOLD, r = (part.r[0] + (part.r[1] - part.r[0]) * t) * (0.92 + 0.16 * random()), c = [part.a[0] + d[0] * t + Math.cos(w) * part.out, part.a[1] + d[1] * t, part.a[2] + d[2] * t + Math.sin(w) * part.out];
        shape.limb(bone, [c[0], c[1] - r * 0.12, c[2]], [c[0], c[1] + r * 0.12, c[2]], r, r, glass, { detail: 0.62 * fine, up: [0, 0, 1] });
        // Light falls through it and gathers at the far side, and a small glint sits where it comes from. On both sides, since it turns.
        const on = (n, size, colour, across) => { const m = unit(n); shape.disc(bone, ...c.map((x, k) => x + m[k] * r * 1.03), ...m, r * size, colour, { along: unit(cross(m, [0.3, 1, 0.2])), across: r * across }); };
        for (const s of [1, -1]) { on([0.35 * s, -0.55, 0.8 * s], 0.72, glow, 0.5); on([-0.4 * s, 0.55, 0.8 * s], 0.34, shine, 0.24); }
      }
    } else if (part.ribbon) {
      // Each stretch between two points is drawn as three, on a curve through all of them, and the edges are a little frilled.
      const [one, other] = [part.paint].flat().map(paint), { ribbon: given, side = [1, 0, 0] } = part, points = [], EACH = 3;
      for (let i = 0; i < given.length - 1; i++) for (let k = 0; k < EACH; k++) {
        const [a, b, c, d] = [-1, 0, 1, 2].map((o) => given[Math.min(given.length - 1, Math.max(0, i + o))]), t = k / EACH;
        points.push(b.map((v, x) => 0.5 * (2 * v + (c[x] - a[x]) * t + (2 * a[x] - 5 * v + 4 * c[x] - d[x]) * t * t + (3 * v - a[x] - 3 * c[x] + d[x]) * t * t * t)));
      }
      points.push(given[given.length - 1]);
      // Where a hand holds it, it is gathered: from this share of it, so far to both sides, down to this radius.
      const [middle, grasp, thin] = part.held ?? [9, 0, 0], gathers = (t) => 1 - smooth(grasp, grasp * 1.9, Math.abs(t - middle)), thickAt = (t) => mix(part.thick, thin * 0.8, gathers(t));
      const n = points.length - 1, wideAt = (t) => mix(1, thin / part.wide, gathers(t)) * part.wide * (0.3 + 0.7 * Math.sin(Math.PI * Math.min(1, Math.max(0, 0.12 + 0.8 * t))) ** 0.7) * (1 + 0.09 * Math.sin(t * n * 1.9)), normalAt = (i) => unit(cross(unit(minus(points[i + 1], points[i])), side));
      for (let i = 0; i < n; i++) shape.limb(bone, points[i], points[i + 1], wideAt(i / n), wideAt((i + 1) / n), (_, w) => (Math.abs(Math.cos(w)) > 0.86 ? other ?? one : one), { up: normalAt(i), flat: thickAt((i + 0.5) / n) / wideAt((i + 0.5) / n), detail: 1.25 * fine, caps: i === 0 || i === n - 1 });
      (part.stars ?? []).forEach((share, k) => {
        const x = share * n, i = Math.min(n - 1, Math.floor(x)), f = x - i, m = normalAt(i), off = (k % 3 - 1) * 0.42 * wideAt(share), at = points[i].map((p, j) => p + (points[i + 1][j] - p) * f + side[j] * off), size = part.wide * (0.34 + 0.16 * (k * 7 % 3) / 2);
        for (const s of [1, -1]) starOn(shape, bone, at.map((p, j) => p + m[j] * s * (thickAt(share) * Math.sqrt(1 - (off / wideAt(share)) ** 2) + 0.0006)), m.map((p) => p * s), size, paint(part.star));
      });
    } else if (part.heap) {
      for (let i = 0; i < part.heap; i++) {
        // In rings that get smaller towards the top.
        const t = i / part.heap, layer = t < 0.52 ? 0 : t < 0.87 ? 1 : 2, r = part.r * [0.7, 0.36, 0][layer] * (0.85 + 0.3 * random()), w = i * GOLD, tilt = (random() - 0.5) * 0.9, turn = random() * TAU, half = part.big * (0.75 + 0.4 * random());
        const x = Math.cos(w) * r, z = Math.sin(w) * r, y = part.big * (0.75 + layer * 1.15), d = [Math.cos(turn) * Math.cos(tilt), Math.sin(tilt), Math.sin(turn) * Math.cos(tilt)];
        const up = [-Math.cos(turn) * Math.sin(tilt), Math.cos(tilt), -Math.sin(turn) * Math.sin(tilt)], end = (k, o) => [x + d[0] * half * k + up[0] * o, y + d[1] * half * k + up[1] * o, z + d[2] * half * k + up[2] * o];
        shape.limb(bone, end(-0.5, 0), end(0.5, 0), part.big, part.big * 0.8, paint([part.paint].flat()[i % [part.paint].flat().length]), { detail: 0.9 * fine, flat: 0.52, up });
        if (part.skin) { // a strip of its skin along one side
          const side = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]], strip = (k) => end(k, 0).map((c, j) => c + side[j] * part.big * 0.72);
          shape.limb(bone, strip(-0.5), strip(0.45), part.big * 0.52, part.big * 0.42, paint(part.skin), { detail: 0.8 * fine, flat: 0.8, up });
        }
      }
    } else {
      const { a, b, r, paint: name, ...how } = part;
      shape.limb(bone, a, b, r[0], r[1], paint(name), { up: Math.abs(a[0] - b[0]) + Math.abs(a[2] - b[2]) < 1e-3 ? [0, 0, 1] : [0, 1, 0], ...how, detail: (how.detail ?? 1) * fine });
    }
  }
  return shape;
}

// Several of the same thing in one drawing call. Only the first `count` of them are drawn.
export class Copies extends Figure {
  constructor(shape, most, shaders) { super(shape, most, shaders); this.each = this.geometry.instanceCount / most; this.next = 0; this.count = 0; }
  set count(n) { this.used = n; this.geometry.instanceCount = n * this.each; this.object.visible = n > 0; }
  get count() { return this.used; }
}

// Where a hand holds a thing: from { at, turn } in a data file to a matrix.
export function placed({ at = [0, 0, 0], turn = [0, 0, 0], size = 1 } = {}) {
  return new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(turn[0], turn[1], turn[2], 'YXZ')), new THREE.Vector3(size, size, size));
}
