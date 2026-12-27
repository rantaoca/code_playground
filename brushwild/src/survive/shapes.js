// Builds the solid figure of a thing from its data file: a coconut, a hide, a heap of bait. Adding a thing needs no code.
// A shape is a list of parts, in metres, with y up and the middle of the thing at 0. paint names one of its colours.
//   { a, b, r: [ra, rb], paint, ... }      a limb, with the options of FigureShape.limb()
//   { plate, face, r, paint }              a flat round face at a point, such as a cut
//   { ring, face, r, thick, pieces, paint } a ring around a point, from that many short limbs
//   { hair, on: [across, up], long, wide } that many strands combed down over an egg of this size
//   { heap, r, big, paint, skin }          that many cut pieces in a heap with this radius
import * as THREE from 'three';
import { hex, TAU } from '../lib/math.js';
import { rng } from '../lib/random.js';
import { Figure } from '../look/figures.js';

const GOLD = Math.PI * (3 - Math.sqrt(5));

// fine below 1 uses fewer discs, for things that are seen from further away.
export function addThing(shape, bone, parts, colours, fine = 1) {
  const random = rng(31), paint = (name) => { if (!colours[name]) throw new Error(`no colour called ${name}`); return hex(colours[name]); };
  for (const part of parts) {
    if (part.plate) {
      const n = part.face ?? [0, 1, 0];
      shape.disc(bone, ...part.plate, ...n, part.r, paint(part.paint), { along: Math.abs(n[0]) > 0.7 ? [0, 0, 1] : [1, 0, 0] });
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
