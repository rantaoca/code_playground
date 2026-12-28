// Motion of a squat body: a throat and a trunk that swell, eyes that sink in, a long tongue, hops with both back legs
// stretched out, and flesh that wobbles after every landing.
// The game sets rig.reach, how far the tongue goes in metres.
import { clamp, ease, mix, smooth } from '../../lib/math.js';
import { Flesh, KIND } from '../skin.js';
import { growWarts, webbedFoot } from '../webbed.js';
import fourLegged, { FourLegged } from './four-legged.js';

const PARTS = 5; // pieces of the tongue, without its tip

const follow = (s, goal, stiff, damp, dt) => { for (let left = dt; left > 1e-6; left -= 0.008) { const h = Math.min(left, 0.008); s.v += ((goal - s.x) * stiff - s.v * damp) * h; s.x += s.v * h; } return s.x; };

// Bone i hangs from its parent, moved by d and scaled by k along the axes of the rest pose.
function hang(rig, i, d, k, pitch = 0) {
  const { at, turn, bones } = rig, p = bones[i].parent, q = p * 9, o = i * 9, me = bones[i].at, up = bones[p].at, x = me[0] - up[0] + d[0], y = me[1] - up[1] + d[1], z = me[2] - up[2] + d[2], c = Math.cos(pitch), s = Math.sin(pitch);
  for (let r = 0; r < 3; r++) {
    const a = turn[q + r * 3], b = turn[q + r * 3 + 1], e = turn[q + r * 3 + 2];
    at[i * 3 + r] = at[p * 3 + r] + a * x + b * y + e * z;
    turn[o + r * 3] = a * k[0]; turn[o + r * 3 + 1] = (b * c + e * s) * k[1]; turn[o + r * 3 + 2] = (e * c - b * s) * k[2];
  }
}

// A foot in the air stays within reach of its leg, however high the body flies.
function within(rig, leg, s, c) {
  const { at, size } = rig, m = leg.hoof, h = [0, 1, 2].map((k) => leg.joints[3][k] - leg.foot[k]), dx = leg.x - rig.x, dz = leg.z - rig.z, i = leg.first * 3, most = leg.all * 0.92;
  const d = [(c * dx - s * dz) / size, (leg.y - rig.y) / size, (s * dx + c * dz) / size].map((v, k) => v + m[k * 3] * h[0] + m[k * 3 + 1] * h[1] + m[k * 3 + 2] * h[2] - at[i + k]), far = Math.hypot(...d);
  if (far < most) return;
  const back = (most / far - 1) * size, [x, y, z] = d.map((v) => v * back);
  leg.x += c * x + s * z; leg.y += y; leg.z += c * z - s * x;
}

const KEPT = ['x', 'y', 'z', 'down', 'w', 'heel0', 'cannon'];

class Squat extends FourLegged {
  // swell fills the throat, puff the whole body. sink pulls the eyes in. tongue is the share of its reach it is out, curl
  // how much it waves. leap stretches the legs of a body that has left the ground. squash flattens it.
  static poses = [...FourLegged.poses, 'swell', 'puff', 'sink', 'tongue', 'curl', 'leap', 'squash'];

  /** @type {(x: number, z: number) => number} */ ground = () => 0;

  constructor(animal, kind, size) {
    super(animal, kind, size);
    this.leaps = false; // its long strides have a rule of their own, within()
    this.squat = { low: { x: 0, v: 0 }, throat: { x: 0, v: 0 }, trunk: { x: 0, v: 0 }, sink: 0, fresh: true, air: false, kept: [] };
  }

  stand(at, ground) { this.ground = ground; this.squat.fresh = true; super.stand(at, ground); }
  carry(at, ground, dt) { this.ground = ground; super.carry(at, ground, dt); }

  /** @param {any} at */
  body(at, dt) { this.footing(); super.body(at, dt); this.wobble(dt); }

  // Off the ground, no foot is further from its hip than the leg is long, nor closer than it folds.
  aim(leg) {
    super.aim(leg);
    const held = leg.down && !this.p('loose') && !this.p('leap') && !(leg.front && this.p('front'));
    const x = this.tx - this.jx, y = this.ty - this.jy, z = this.tz - this.jz, far = Math.hypot(x, y, z) || 1e-6, k = held ? 1 : clamp(far, leg.all * (leg.front ? 0.2 : 0.31), leg.all * 0.985) / far;
    // Too close to its hip, a foot makes room to the side, never down into the ground.
    if (k > 1) { const flat = Math.hypot(x, z) || 1e-6, out = Math.sqrt(Math.max(0, (far * k) ** 2 - y * y)) / flat; const at = (px, pz) => this.ground(this.x + (Math.cos(this.yaw) * px + Math.sin(this.yaw) * pz) * this.size, this.z + (Math.cos(this.yaw) * pz - Math.sin(this.yaw) * px) * this.size) / this.size, was = at(this.tx, this.tz); this.tx = this.jx + x * out; this.tz = this.jz + z * out; this.ty += Math.max(0, at(this.tx, this.tz) - was); } else if (k < 1) { this.tx = this.jx + x * k; this.ty = this.jy + y * k; this.tz = this.jz + z * k; }
  }

  // Ahead of the body: where the feet are while it hops, leaps or dives.
  footing() {
    const rig = this, me = rig.squat, { gaze, size, ground } = rig, leap = clamp(rig.p('leap'));
    // There is hardly a neck to turn: the eyes do most of the looking.
    gaze.yaw = clamp(gaze.yaw, -0.42, 0.42); gaze.pitch = clamp(gaze.pitch, -0.22, 0.25);
    me.kept.length = 0;
    if (leap > 0.8) me.air = true; else if (leap < 0.01) me.air = false;
    const { weights, going } = rig, bound = going * (0.55 * weights[1] + weights[2]) * (1 - leap);
    const s = Math.sin(rig.yaw), c = Math.cos(rig.yaw), pitch = rig.p('pitch'), world = (x, z) => [rig.x + (c * x + s * z) * size, rig.z + (c * z - s * x) * size];
    // Where a point of the rest pose is now if it hangs on bone i.
    const hung = (i, p) => { const { at: a, turn, bones } = rig, d = p.map((v, k) => v - bones[i].at[k]); return [0, 1, 2].map((r) => a[i * 3 + r] + turn[i * 9 + r * 3] * d[0] + turn[i * 9 + r * 3 + 1] * d[1] + turn[i * 9 + r * 3 + 2] * d[2]); };
    for (const leg of rig.legs) {
      const { front } = leg, [fx, , fz] = leg.foot;
      // Off the ground, the feet keep to their place under the body, ready to land there.
      if (me.air) { const [x, z] = world(fx, fz); Object.assign(leg, { x, z, y: ground(x, z), yaw: rig.yaw, down: true, w: 1 }); }
      me.kept.push(KEPT.map((name) => leg[name]));
      if (leap < 0.01) { // hopping: the back legs trail behind for a moment after they push off
        const late = front || leg.down ? 0 : bound * smooth(0, 0.2, leg.w) * (1 - smooth(0.25, 0.7, leg.w));
        if (late > 0) { leg.x += s * 0.5 * size * late; leg.z += c * 0.5 * size * late; leg.y = Math.max(leg.y, ground(leg.x, leg.z)) + 0.14 * size * late; leg.cannon = mix(leg.cannon, -0.9, late); leg.heel0 = mix(leg.heel0, 1.9, late); }
        if (!leg.down) { leg.y = Math.max(leg.y, ground(leg.x, leg.z)); within(rig, leg, s, c); }
        continue;
      }
      // Leaping: the front legs fold against the chest, the back ones stretch out behind the body.
      const p = front ? hung(rig.index.chest, [fx * 1.05, 0.13, fz + 0.2]) : hung(rig.index.hips, [fx * 0.62, 0.17, fz + 1.27]), [x, z] = world(p[0], p[2]);
      Object.assign(leg, {
        x: mix(leg.x, x, leap), z: mix(leg.z, z, leap), y: mix(leg.y, rig.y + p[1] * size, leap), down: false, w: 0,
        heel0: mix(leg.down ? leg.heel : leg.heel0, (front ? 0.9 : 2.55) - pitch, leap), cannon: mix(leg.cannon, front ? leg.cannon : -1.05, leap),
      });
      within(rig, leg, s, c);
    }
  }

  // Once every bone has its place: the flesh, the throat, the eyes and the tongue.
  wobble(dt) {
    const rig = this, me = rig.squat, { at, turn, index, bones, size, clock, legs } = rig, { body, chest, hips, neck, head, jaw, throat, eyeR, eyeL } = index, mood = rig.kind.moods[rig.mood] ?? {};
    me.kept.forEach((old, i) => KEPT.forEach((name, k) => { legs[i][name] = old[k]; }));

    // Heavy flesh lags behind: it stretches as the body rises or falls, and spreads when it lands.
    const y = at[body * 3 + 1] + rig.lifted / size;
    if (me.fresh || !dt) { me.fresh = false; me.low.x = y; }
    const squash = clamp((y - follow(me.low, y, 210, 7.5, dt)) * 1.7, -0.5, 0.75) + rig.p('squash'), puff = follow(me.trunk, rig.p('puff'), 160, 13, dt);
    const tall = 1 - 0.24 * squash + 0.13 * puff, wide = 1 + 0.17 * squash + 0.17 * puff, deep = 1 + 0.05 * squash + 0.07 * puff;
    const drop = (i) => { at[i * 3 + 1] += (tall - 1) * Math.max(0, bones[i].at[1] - 0.03); };
    for (const i of [body, chest, hips]) { drop(i); for (let r = 0; r < 3; r++) { turn[i * 9 + r * 3] *= wide; turn[i * 9 + r * 3 + 1] *= tall; turn[i * 9 + r * 3 + 2] *= deep; } }
    for (const i of [neck, head, jaw]) drop(i);

    // The throat flutters as it breathes, and fills up before an attack.
    const flutter = (0.5 + 0.5 * Math.sin(clock * 6.5 / Math.sqrt(size))) * (0.5 + 0.5 * Math.sin(clock * 0.9)), full = Math.max(0, follow(me.throat, rig.p('swell') + (mood.throat ?? 0.04) + flutter * 0.13, 190, 15, dt)), k = 0.6 + full * 0.86;
    hang(rig, throat, [0, 0.05 - 0.11 * full, -0.1 * full], [k, k, k]);

    // Eyes sink into the head to push food down, when hurt, and a little with every blink.
    const shut = 1 - clamp(rig.open / Math.max(0.2, rig.face[0])), sink = clamp(rig.p('sink') + (mood.sink ?? 0) + shut * 0.12, -0.4, 1);
    me.sink = dt ? ease(me.sink ?? 0, sink, 26, dt) : sink;
    for (const i of [eyeR, eyeL]) hang(rig, i, [-Math.sign(bones[i].at[0]) * 0.02 * me.sink, -0.1 * me.sink, 0.01 * me.sink], [1, 1, 1].map((v) => v - 0.12 * Math.max(0, me.sink)));

    // The tongue: straight out of the mouth, thrown at whatever is in front.
    const out = clamp(rig.p('tongue'), 0, 1.1), curl = rig.p('curl'), first = index.tongue0, long = rig.reach * out / size, q = head * 9;
    const f = [-turn[q + 2], -turn[q + 5] * 0.6, -turn[q + 8]], l = Math.hypot(...f), dir = f.map((v) => v / l), across = Math.hypot(dir[0], dir[2]) || 1, side = [-dir[2] / across, 0, dir[0] / across];
    hang(rig, first, [0, 0, 0], [1, 1, 1]);
    const root = [at[first * 3], at[first * 3 + 1], at[first * 3 + 2]], show = Math.max(1e-4, smooth(0.012, 0.03, out));
    const path = (t) => { const w = Math.sin(t * 7.5 - clock * 30) * curl * 0.12 * t * Math.min(1, long), sag = 0.05 * long * Math.sin(Math.PI * t) + curl * 0.1 * t * long; return [0, 1, 2].map((j) => root[j] + dir[j] * long * t + (j === 1 ? w - sag * curl : 0)); };
    // Straight pieces from joint to joint. The tip follows the last one, but keeps its shape.
    const rest = Math.abs(bones[first + 1].at[2] - bones[first].at[2]);
    for (let n = 0, p = path(0), way = dir; n <= PARTS; n++) {
      const i = first + n, o = i * 9, b = n < PARTS ? path((n + 1) / PARTS) : p, d = [0, 1, 2].map((j) => b[j] - p[j]), far = Math.hypot(...d), stretch = n < PARTS ? Math.max(0.05, far / rest) : 1;
      if (n < PARTS && far > 1e-3) way = d.map((v) => v / far);
      const up = [side[1] * way[2] - side[2] * way[1], side[2] * way[0] - side[0] * way[2], side[0] * way[1] - side[1] * way[0]];
      for (let j = 0; j < 3; j++) { at[i * 3 + j] = p[j]; turn[o + j * 3] = side[j] * show; turn[o + j * 3 + 1] = up[j] * show; turn[o + j * 3 + 2] = -way[j] * stretch * show; }
      p = b;
    }
  }
}

export default {
  ...fourLegged,
  Rig: Squat,
  // It rests on its belly: the front legs get the length that leaves its lowest point, kind.rests, just off the ground.
  fit(kind, traits, place) {
    const { part, joints } = kind.legs.front, [, top] = place(part, joints[0]), low = place('belly', [0, kind.rests[0], 0])[1] - kind.rests[1];
    traits.parts[part].long = (top - low) / joints[0][1];
    return 0;
  },
  lumps: ({ kind, flesh, shape, index, random }) => (kind.warts ? growWarts(kind.warts, flesh, shape, index, random) : []),
  skin(made, level) {
    const { skin, tube, kind, blobs, shape, bones, legs, most, fine } = made;
    // Parts that swell or come out on their own, such as a throat: each a closed shape that hangs on one bone.
    for (const part of kind.apart ?? []) skin.cover(new Flesh(blobs([part])), { caps: true, fine: fine * 1.1, most, least: 0.02, look: () => ({ kind: KIND.plain, colour: part.colour }), smears: () => part.smear ?? 0 });
    for (const { first, side, front } of legs) webbedFoot(tube, bones[first + 3].at, kind.toes[front ? 'front' : 'back'], { side, bone: first + 3, k: shape.thick(front ? 'front' : 'back'), level });
  },
  // Large wobbly blotches that keep clear of each other, a pale line down the middle of the back, painted warts, rings on the legs.
  coats: ({ coat, cells, bumps, middle, elbow, lumps }) => ({
    blotches: (p) => cells(p.x * 1.9 + 0.03 * p.slow, p.y * 0.8, p.z + 0.03 * p.slow, mix(0.24, 0.36, coat.many), 0.95, false) + 0.025 * bumps(p.x, p.y, p.z, 13) - 0.3 * Math.max(0, p.round - 0.66),
    backline: (p) => Math.min(mix(0.018, 0.04, coat.wide) * (1 + 0.35 * p.slow) - Math.abs(p.x), p.y - middle(p.a)),
    warts: (p) => { let best = -1; for (const { a, ra } of lumps) best = Math.max(best, ra * 1.5 - Math.hypot(p.x - a[0], p.y - a[1], p.z - a[2])); return best; },
    mitts: (p) => Math.min(Math.abs(p.x) - 0.34, elbow * mix(0.6, 1.1, coat.high) + 0.012 * p.slow - p.y),
    bars: (p) => Math.min(Math.abs(p.x) - 0.3, (0.32 - Math.abs((p.a + 0.4 * p.y) / 0.13 - Math.floor((p.a + 0.4 * p.y) / 0.13) - 0.5)) * 0.13),
  }),
};
