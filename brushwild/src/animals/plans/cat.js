// The body of a big cat: the four-legged plan with paws in place of hooves. What it adds:
// - Shoulder blades that slide with the foot and rise above the back while the leg carries weight.
// - A long tail that moves in a slow S, follows the hips and stays out of the ground.
// - Poses for paws: swat raises the right front one to strike and cross swings it to the other side, swatL and crossL are the same
//   for the left one. leap stretches all legs out once they let go of the ground, and couch folds them under a body that lies down.
import { clamp, ease, mix } from '../../lib/math.js';
import { Flesh } from '../skin.js';
import fourLegged, { FourLegged } from './four-legged.js';

const OUT = 0.05; // how high the middle of the tail stays above the ground, in metres
const WAYS = [[-0.11, 0], [0.11, 0], [0, 0.11], [0, -0.11]]; // how a tail turns out of the ground

class Cat extends FourLegged {
  static poses = [...FourLegged.poses, 'swat', 'cross', 'swatL', 'crossL', 'leap', 'couch'];

  constructor(animal, kind, size) {
    super(animal, kind, size);
    this.short = this.bones[this.index.body].at[1] - kind.bones[0].at[1]; // how much higher this one stands than most
    this.blades = [0, 0]; this.links = [];
    while (this.index[`tail${this.links.length + 1}`] !== undefined) this.links.push(this.index[`tail${this.links.length + 1}`]);
    this.shift = { x: 0, y: 0, z: 0, high: 0, back: 0, fold: 0, tip: 0 };
  }

  sunk() { return -this.short * Math.max(this.p('loose'), this.p('couch')); }

  more(leg) {
    const it = this.shift, { front, side } = leg, swat = front ? this.p(side > 0 ? 'swat' : 'swatL') : 0, leap = this.p('leap'), couch = this.p('couch'), loose = this.p('loose');
    it.x = couch * side * (front ? -0.02 : 0.05) - (swat ? side * this.p(side > 0 ? 'cross' : 'crossL') * 0.26 : 0);
    it.y = Math.sin(Math.PI * clamp(couch)) * 0.05 + swat * 0.34;
    it.z = -couch * (front ? 0.17 : 0.1) - swat * (0.12 + 0.3 * leap);
    it.high = leap * (front ? 0.2 : 0.13); it.back = leap * (front ? -0.25 : 0.5);
    it.fold = swat * 0.25 - couch * (front ? 0.5 : 0.8) + loose * (front ? -0.7 * clamp(leap) : 0.85 * leap - 0.3 * clamp(leap));
    it.tip = swat * 0.5;
    return it;
  }

  body(motion, dt) { super.body(motion, dt); this.shoulders(dt); this.tail(); }

  shoulders(dt) {
    const { index, legs, at, weights, going, blades } = this, loose = clamp(this.p('loose')), couch = clamp(this.p('couch'));
    for (const leg of legs) {
      if (!leg.front) continue;
      const i = leg.side > 0 ? 0 : 1, s = leg.first * 3, f = s + 9, [top, , , foot] = leg.joints, tall = at[s + 1] - at[f + 1], along = clamp(at[f + 2] - at[s + 2] - foot[2] + top[2], -0.3, 0.3);
      const load = leg.down ? 0.014 + 0.026 * going * weights[0] : 0;
      blades[i] = ease(blades[i], (1 - loose) * clamp(load + (top[1] - foot[1] - tall) * 0.24, 0, 0.048 - 0.028 * couch), 13, dt || 1);
      this.bone(i ? index.bladeL : index.bladeR, along * 0.5, 0, 0, 0, blades[i], along * 0.14);
    }
  }

  tail() {
    const { links, weights, going, springs, face, at, bones, index } = this, n = links.length, loose = clamp(this.p('loose')), still = 1 - loose, angry = Math.max(0, face[5]) * still, t = this.clock / Math.sqrt(this.size);
    const high = face[11] + this.p('tail'), run = weights[2] * going, trot = weights[1] * going, by = at[index.body * 3 + 1] - bones[index.body].at[1], floor = (loose > 0.5 ? 0.02 : 0) + OUT - this.p('hop');
    const waves = [springs.wag1.x, springs.wag2.x, springs.wag3.x], drops = [springs.tail1.x - by, springs.tail2.x - by, springs.tail3.x - by], along = (list, u) => { const k = Math.min(1, Math.floor(u * 2)); return mix(list[k], list[k + 1], u * 2 - k); };
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), me = links[i];
      // The S runs down the tail. An angry one lashes at its tip.
      const wave = Math.sin(t * 1.15 - i * 0.95) * (0.07 + 0.13 * u) * (1 - run * 0.4) + Math.sin(t * 6.5 - i * 0.7) * 0.16 * angry * u * u;
      let yaw = along(waves, u) * 0.5 + wave * (0.3 + 0.7 * still);
      let pitch = -high * (0.2 - 0.12 * u) - run * [0.55, 0.12, -0.1, -0.16, -0.12, 0, 0.1][Math.min(6, i)] - trot * (0.12 - 0.1 * u) + along(drops, u) * (1.4 + 2 * u) + Math.sin(t * 0.8 - i * 0.8) * 0.05 * (0.4 + u);
      this.bone(me, pitch, yaw, 0);
      // Too low: turn it whichever way lifts it most.
      for (let k = 0; k < 9 && this.clear(me) < floor; k++) {
        let best = -1e9, way = WAYS[0];
        for (const one of WAYS) { this.bone(me, pitch + one[0], yaw + one[1], 0); const h = this.clear(me); if (h > best) { best = h; way = one; } }
        pitch += way[0]; yaw += way[1]; this.bone(me, pitch, yaw, 0);
      }
    }
  }

  // How high the far end of a bone of the tail is above the ground.
  clear(me) {
    const { at, turn, bones } = this, o = me * 9, last = me === this.links.at(-1), a = bones[me].at, b = bones[last ? me - 1 : me + 1].at, k = last ? -1 : 1, x = (b[0] - a[0]) * k, y = (b[1] - a[1]) * k, z = (b[2] - a[2]) * k;
    return at[me * 3 + 1] + turn[o + 3] * x + turn[o + 4] * y + turn[o + 5] * z + Math.tan(this.slope) * (at[me * 3 + 2] + turn[o + 6] * x + turn[o + 7] * y + turn[o + 8] * z);
  }
}

export default {
  ...fourLegged,
  Rig: Cat,
  limbs(all) {
    const legs = fourLegged.limbs(all);
    for (const leg of legs) { const [x, , z] = all.bones[leg.first + 3].at; leg.foot = [x, 0, z - all.kind.paws.tip]; } // it stands on the tips of its toes
    return legs;
  },
  // Paws: a broad pad and four toes, stiff on the last bone of the leg.
  flesh({ kind, shape, bones, legs }) {
    const { r, long, wide } = kind.paws;
    return [new Flesh(legs.flatMap(({ first, side, front }) => {
      const [x, , z] = bones[first + 3].at, k = shape.thick(front ? 'front' : 'back') * (front ? 1 : 0.92), one = (a, b, ra, rb, soft, squash) => ({ a, b, ra, rb, soft, squash, detail: 1.15, bone: first + 3 });
      return [one([x, r * 0.98 * k, z + 0.012], [x, r * 0.86 * k, z - long * 0.62 * k], r * k, r * 0.86 * k, 0.02, [1.12, 1, 1]), ...[-1.5, -0.5, 0.5, 1.5].map((t) => {
        const out = t * wide * k, ahead = z - long * k * (Math.abs(t) > 1 ? 0.84 : 1) - (t * side < 0 ? 0.004 : 0);
        return one([x + out * 0.8, r * 0.72 * k, ahead + 0.03 * k], [x + out, r * 0.56 * k, ahead], r * 0.5 * k, r * 0.55 * k, 0.012, [1, 1, 1]);
      })];
    }))];
  },
  // Claws on the front paws, up close.
  skin({ tube, kind, legs, own: [paws] }, level) {
    if (!level) for (const { first, front } of legs) if (front) for (const { b: [x, y, z], rb: k, bone } of paws.blobs.filter((o) => o.bone === first + 3).slice(1)) {
      tube([{ p: [x, y + k * 0.55, z - k * 0.5], r: k * 0.24, bone }, { p: [x, y + k * 0.3, z - k * 1.05], r: k * 0.2, bone }, { p: [x, y - k * 0.35, z - k * 1.35], r: 0, bone }], { colour: kind.paws.claws });
    }
  },
};
