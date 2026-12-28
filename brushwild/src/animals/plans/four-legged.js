// The four-legged body plan: legs, hooves, gaits and how the body follows its feet.
// - Feet come first. A foot on the ground is held to its spot in the world, whatever the body does above it. In the
//   air it flies to where the body will be when it lands. The legs are bent to fit.
// - Gaits are data below: when each foot falls, how long it stays down, and how the body bobs and rocks with it.
// - Head, ears, tail and bristles hang on springs, so they follow through by themselves.
import { clamp, ease, mix, smooth, span, TAU, turnTo } from '../../lib/math.js';
import { POSE, Rig, Spring, swing } from '../rig.js';

const AT = Object.fromEntries(POSE.map((name, i) => [name, i]));

// Poses of its own. rear tucks both front legs under the chest and reach strikes out with them, trail stretches the back legs out
// behind. lie folds all four on the ground under a body that is lowered onto them, and graze lowers it until the nose is on the ground.
const POSES = ['rear', 'reach', 'trail', 'lie', 'graze'];

// Legs in order: front right, front left, back right, back left. falls is when in the cycle each foot lands, down the
// share of it that the foot stays there. bob, rock and flex are how far the body moves up and down, tips and bends.
// long makes the strides longer than usual and reach keeps a foot down for longer, and carry is how high the neck is held.
export const GAITS = [
  { name: 'walk', below: 0.6, falls: [0.75, 0.25, 0.5, 0], down: 0.64, lift: 0.06, fold: [0.75, 0.3], crouch: 0, beats: 2, bob: 0.014, low: 0.07, rock: 0.016, flex: 0, sway: 0.02, nod: 0.05 },
  { name: 'trot', below: 1.65, falls: [0, 0.5, 0.5, 0], down: 0.44, lift: 0.1, fold: [1.15, 0.5], crouch: 0.012, beats: 2, bob: 0.024, low: 0.22, rock: 0.012, flex: 0, sway: 0.004, nod: 0.02 },
  { name: 'run', below: Infinity, falls: [0.54, 0.42, 0.12, 0], down: 0.28, lift: 0.13, fold: [1.5, 0.75], crouch: 0.035, beats: 1, bob: 0.045, low: 0.4, rock: 0.11, flex: 0.2, sway: 0, nod: 0 },
];

const NOTHING = { x: 0, y: 0, z: 0, high: 0, back: 0, fold: 0, tip: 0 };

const share = (x) => x - Math.floor(x);

export class FourLegged extends Rig {
  static poses = POSES;

  constructor(animal, kind, size) {
    super(animal, kind, size);
    const { bones, legs } = animal;
    this.gaits = kind.gaits ?? GAITS; // a kind may bring its own
    this.leaps = this.gaits.some((gait) => gait.long); this.nose = animal.face?.nose;
    this.legs = legs.map((leg, i) => {
      const joints = [0, 1, 2, 3].map((k) => bones[leg.first + k].at), [a, b, c, d] = joints, long = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
      return {
        ...leg, i, joints, a: long(a, b), b: long(b, c), c: long(c, d), all: long(a, b) + long(b, c) + long(c, d),
        rests: [0, 1, 2].map((k) => restBasis(joints[k], joints[k + 1])), cannon: Math.atan2(c[2] - d[2], c[1] - d[1]), lean: Math.atan2(a[2] - d[2], a[1] - d[1]), step: Math.atan2(a[2] - leg.foot[2], a[1]),
        // Its place in the world, and the flight it is on.
        x: 0, y: 0, z: 0, yaw: 0, down: true, w: 1, x0: 0, y0: 0, z0: 0, yaw0: 0, heel: 0, heel0: 0, fall: this.gaits[0].falls[i], away: 0, fold: 0, bend: 0, hoof: new Float64Array(9),
      };
    });
    this.hip = Math.min(legs[0].front ? bones[legs[0].first].at[1] : 1, bones[legs.at(-1).first].at[1]);
    this.slope = 0; this.bank = 0; this.phase = 0; this.pacing = false; this.gait = 0; this.weights = [1, 0, 0]; this.still = 0;
    this.springs = Object.fromEntries(['head', 'headTurn', 'ears', 'tail1', 'tail2', 'tail3', 'wag1', 'wag2', 'wag3', 'mane', 'lean'].map((name) => [name, new Spring()]));
    this.hx = this.hz = this.jx = this.jy = this.jz = this.tx = this.ty = this.tz = 0; // results of home and aim
  }

  stand(at, ground) {
    Object.assign(this, { y: ground(at.x, at.z), slope: 0, bank: 0, pacing: false });
    this.land(at, ground, 0);
    for (const leg of this.legs) { this.home(leg, at, 0); leg.x = this.hx; leg.z = this.hz; leg.y = ground(leg.x, leg.z); leg.yaw = at.yaw; leg.down = true; leg.w = 1; leg.heel = 0; }
  }

  carry(at, ground, dt) { this.land(at, ground, dt); this.walk(at, ground, dt); }

  // The lie of the land under all four feet.
  land({ x, z, yaw, speed }, ground, dt) {
    const s = Math.sin(yaw), c = Math.cos(yaw), l = 0.33 * this.size, w = 0.2 * this.size;
    const front = ground(x - s * l, z - c * l), back = ground(x + s * l, z + c * l), right = ground(x + c * w, z - s * w), left = ground(x - c * w, z + s * w);
    const slope = Math.atan2(front - back, 2 * l), bank = Math.atan2(right - left, 2 * w), y = (front + back) / 2;
    // Follow the hill itself without delay, and only smooth out its bumps.
    if (dt) { this.y += Math.tan(slope) * speed * dt; this.y = ease(this.y, y, 14, dt); this.slope = ease(this.slope, slope, 10, dt); this.bank = ease(this.bank, bank, 10, dt); } else Object.assign(this, { y, slope, bank });
  }

  // Where a foot belongs under the body, `later` seconds from now.
  home(leg, { x, z, yaw, speed, turn }, later) {
    const w = yaw + turn * later, way = yaw + turn * later / 2, s = Math.sin(w), c = Math.cos(w), k = this.size;
    // On a hill the feet stand a little uphill of the body, so that no leg is too short.
    const fx = leg.foot[0] + this.bank * 0.25, fz = leg.foot[2] - this.slope * 0.32;
    this.hx = x - Math.sin(way) * speed * later + (c * fx + s * fz) * k;
    this.hz = z - Math.cos(way) * speed * later + (c * fz - s * fx) * k;
  }

  lift(leg) { Object.assign(leg, { down: false, w: 0, x0: leg.x, y0: leg.y, z0: leg.z, yaw0: leg.yaw, heel0: leg.heel }); }

  fly(leg, at, later, ground, height) {
    this.home(leg, at, later);
    const { w } = leg, e = swing(w), y = ground(this.hx, this.hz);
    leg.x = mix(leg.x0, this.hx, e); leg.z = mix(leg.z0, this.hz, e);
    leg.y = mix(leg.y0, y, e) + height * this.size * Math.sin(Math.PI * Math.pow(w, 0.85));
    if (this.leaps) leg.y = Math.max(leg.y, ground(leg.x, leg.z) + height * this.size * 0.4 * Math.sin(Math.PI * w)); // long strides cross whole bumps
    leg.yaw = leg.yaw0 + turnTo(leg.yaw0, at.yaw + at.turn * later) * e;
    if (w >= 1) { leg.down = true; leg.y = y; leg.w = 1; }
  }

  walk(at, ground, dt) {
    const { size, legs, weights } = this, h = this.hip * size, v = Math.abs(at.speed), fast = v / Math.sqrt(9.81 * h);
    this.pacing = fast > (this.pacing ? 0.07 : 0.12);
    // Up a gait when it gets too fast for this one, and down again a little later, so it never flickers between two.
    while (this.gait < 2 && fast > this.gaits[this.gait].below) this.gait++;
    while (this.gait > 0 && fast < this.gaits[this.gait - 1].below * 0.84) this.gait--;
    const gait = this.gaits[this.gait], sum = (get) => weights[0] * get(this.gaits[0]) + weights[1] * get(this.gaits[1]) + weights[2] * get(this.gaits[2]);
    for (let i = 0; i < 3; i++) weights[i] = ease(weights[i], i === this.gait ? 1 : 0, 6, dt);
    const total = weights[0] + weights[1] + weights[2];
    for (let i = 0; i < 3; i++) weights[i] /= total;
    this.going = ease(this.going, this.pacing ? 1 : 0, 9, dt);
    if (this.pacing) {
      this.still = 0;
      const stride = 2.3 * (gait.long ?? 1) * h * Math.pow(fast, 0.6), time = Math.max(0.3 * Math.sqrt(size), stride / v), down = Math.min(sum((g) => g.down), 1.05 * h * (gait.reach ?? 1) / (v * time)), lift = sum((g) => g.lift), on = dt / time;
      this.phase = share(this.phase + on);
      for (const leg of legs) {
        // The order of the feet changes over about a stride, never fast enough to turn a leg back.
        const off = share(gait.falls[leg.i] - leg.fall + 0.5) - 0.5;
        leg.fall = share(leg.fall + clamp(off, -0.6 * on, 0.6 * on));
        const p = share(this.phase - leg.fall), left = (1 - p) * time;
        if (leg.down) {
          const u = (p - down) / (1 - down);
          if (u > 0 && u < 0.55) this.lift(leg);
        }
        if (!leg.down) {
          leg.w = p > down ? leg.w + (1 - leg.w) * Math.min(1, dt / Math.max(left, 1e-5)) : leg.w + dt / (0.5 * (1 - down) * time);
          if (leg.w > 0.9999) leg.w = 1;
          this.fly(leg, at, (p > down ? left : (1 - leg.w) * 0.5 * (1 - down) * time) + down * time / 2, ground, lift);
        }
      }
      return;
    }
    // Standing or turning on the spot: one foot at a time, or two across from each other, steps back under the body.
    this.still += dt;
    let worst = null, busy = null, count = 0;
    for (const leg of legs) {
      if (!leg.down) { busy = leg; count++; continue; }
      this.home(leg, at, 0);
      leg.away = span(leg.x - this.hx, leg.z - this.hz) / h + Math.abs(turnTo(leg.yaw, at.yaw)) * 0.12;
      if (!worst || leg.away > worst.away) worst = leg;
    }
    const time = 0.25 * Math.sqrt(size), across = busy && worst && busy.front !== worst.front && busy.side !== worst.side;
    if (worst && worst.away > (this.still > 0.5 && !at.turn ? 0.02 : 0.11) && (!count || (count === 1 && across && busy.w > 0.25))) this.lift(worst);
    for (const leg of legs) if (!leg.down) { leg.w = Math.min(1, leg.w + dt / time); this.fly(leg, at, (1 - leg.w) * time + (at.turn ? time * 0.6 : 0), ground, 0.045); }
  }

  body(motion, dt) {
    const { pose, index, weights, phase, going, springs, face, gaze, clock, size, at } = this, p = (name) => pose[this.where[name]], slow = 1 / Math.sqrt(size);
    let bob = 0, rock = 0, flex = 0, sway = 0, nod = 0, crouch = 0, carry = 0;
    for (let i = 0; i < 3; i++) {
      const g = this.gaits[i], w = weights[i] * going, beat = TAU * g.beats * (phase - g.low);
      bob -= Math.cos(beat) * g.bob * w; nod += Math.sin(beat - 0.6) * g.nod * w; crouch += g.crouch * w; carry += (g.carry ?? 0) * w; sway -= Math.cos(TAU * (phase - 0.445)) * g.sway * w;
      rock += (i === 2 ? Math.cos(TAU * (phase - 0.28)) : Math.sin(beat)) * g.rock * w; flex += Math.cos(TAU * (phase - 0.93)) * g.flex * w;
    }
    this.breath = Math.sin(clock * (1.7 + weights[2] * going * 7) * slow);
    const breath = this.breath * (1 - going * 0.6), step = Math.sin(TAU * phase) * going * (weights[0] + weights[1] * 0.6), lean = springs.lean.to(clamp(motion.turn * motion.speed * 0.075, -0.24, 0.24), 90, 14, dt);
    const arch = p('arch') + flex, bend = p('bend') + clamp(motion.turn * 0.1, -0.22, 0.22), tip = p('pitch') + rock + this.slope * 0.92;

    this.bone(index.body, tip, p('yaw') + step * 0.02, p('roll') + lean + this.bank * (this.kind.bank ?? 0.35), p('side') + sway, p('up') + this.sunk() + bob - crouch + breath * 0.004, -p('ahead'));
    this.bone(index.hips, arch * 0.75, -bend * 0.7 + step * 0.05, step * 0.035);
    this.bone(index.chest, -arch * 0.6 + breath * 0.008, bend * 0.7 - step * 0.03, -step * 0.03);
    // A foot that is held to the ground out of reach pulls the body down to it.
    let sag = 0;
    for (const leg of this.legs) {
      this.aim(leg);
      if (!leg.down || p('loose') > 0.02 || p('front') > 0.01 || p('lie') > 0.02 || p(leg.front ? 'rear' : 'trail') > 0.02) continue;
      const far = span(this.tx - this.jx, this.tz - this.jz), reach = leg.all * 0.997, need = far < reach ? this.jy - this.ty - Math.sqrt(reach * reach - far * far) : 0.3;
      sag = Math.max(sag, Math.min(need, 0.14));
      if (need > 0.125) this.lift(leg);
    }
    if (sag > 0) for (const i of [index.body, index.hips, index.chest]) at[i * 3 + 1] -= sag;

    // Head and neck: what the move wants, where it looks, and a little behind the body.
    const dip = springs.head.to(tip * 0.75 + bob * 2.2, 170, 15, dt), late = springs.headTurn.to(clamp(motion.turn * 0.16, -0.4, 0.4), 60, 9, dt), look = 1 - clamp(Math.abs(p('neckTurn')) + Math.abs(p('turn')) + p('loose'), 0, 1), gy = gaze.yaw * look, gp = gaze.pitch * look;
    const rise = p('neck') + carry - dip * 0.6 + nod * 0.7 + gp * 0.35 + breath * 0.012, aside = p('neckTurn') + gy * 0.45 + late;
    this.necks(rise, aside);
    this.bone(index.head, p('nod') - carry * 0.85 - dip * 0.35 + nod * 0.5 + gp * 0.65 + breath * 0.01, p('turn') + gy * 0.55, p('tilt') - lean * 0.5 - gy * 0.06);
    this.bone(index.jaw, -p('jaw') - 0.02 - 0.015 * this.breath, 0, 0);
    if (p('graze')) this.graze(p('graze'));

    const hy = at[index.head * 3 + 1], by = at[index.body * 3 + 1] - this.bones[index.body].at[1];
    const flap = springs.ears.to(hy, 260, 13, dt) - hy, flick = Math.max(0, Math.sin(clock * 0.7) * Math.sin(clock * 1.9 + 1) - 0.86) * Math.sin(clock * 40) * 2;
    if (this.headAt === null) for (const [name, spring] of Object.entries(springs)) spring.x = name === 'ears' ? hy : /tail|mane/.test(name) ? by : 0;
    const back = face[9] + p('ears'), splay = p('splay'), wide = this.kind.listens; // ears that stand out to the sides swing ahead and back instead of tipping over
    if (index.earR !== undefined) for (const [i, side] of [[index.earR, 1], [index.earL, -1]]) this.bone(i, back * (wide ? 0.25 : 1) + flap * 5 + (side > 0 ? flick : 0), side * (wide ? this.listen(side) - back * 0.8 : back * 0.5), -side * (splay + Math.max(0, back) * 0.35 + flap * 2.5));
    // The tail swings after the hips, each part after the one before.
    const high = face[11] + p('tail'), lazy = Math.sin(clock * 1.3 * slow) * 0.16 + Math.sin(clock * 3.1 * slow) * 0.07 + p('wag') + step * 0.18 - motion.turn * 0.12;
    const t1 = springs.tail1.to(by, 200, 11, dt) - by, t2 = springs.tail2.to(by + t1 * 0.6, 110, 8, dt) - by, t3 = springs.tail3.to(by + t2 * 0.8, 70, 6, dt) - by;
    const w1 = springs.wag1.to(lazy, 120, 12, dt), w2 = springs.wag2.to(w1, 90, 9, dt), w3 = springs.wag3.to(w2, 60, 7, dt), run = weights[2] * going * 0.5, whip = this.kind.whip ?? 1; // whip: how much a tail swings with every step
    if (index.tail1 !== undefined && index.tail4 === undefined) { this.bone(index.tail1, -high * 0.6 - run + t1 * 3 * whip, w1, 0); this.bone(index.tail2, -high * 0.45 - run * 0.7 + t2 * 5 * whip, w2, 0); this.bone(index.tail3, -high * 0.3 - run * 0.5 + t3 * 7 * whip, w3 * 1.2, 0); }
    const shiver = springs.mane.to(by, 240, 12, dt) - by, up = face[10] + p('mane');
    for (let i = 0; index[`mane${i}`] !== undefined; i++) this.bone(index[`mane${i}`], -up * 0.5 - shiver * 5 + Math.sin(clock * 1.9 - i * 0.8) * 0.03 + Math.sin(TAU * phase - i * 0.7) * going * 0.05, 0, step * 0.05);

    for (const leg of this.legs) { this.aim(leg); this.leg(leg); }
  }

  // A long neck has a second bone halfway, and bends in a curve.
  necks(rise, aside) {
    const { index } = this, part = index.neck2 === undefined ? 1 : 0.5;
    this.bone(index.neck, rise * part, aside * part, 0);
    if (part < 1) this.bone(index.neck2, rise * part, aside * part, 0);
  }

  // How far the body hangs lower than most of its kind would in this pose. For plans built on this one.
  sunk() { return 0; }
  // Where else this pose puts a leg: x, y and z from where its foot stands, high and back from where it hangs when it lets go of
  // the ground, fold and tip how far it bends at the heel and at the foot. For a bird also heel, and floor: no foot goes lower.
  /** @param {any} _leg */
  more(_leg) { return NOTHING; }

  // Lowers the whole body until the nose is on the ground, however long this one's neck is. The legs follow.
  graze(much) {
    const { at, turn, bones, index } = this, nose = this.nose;
    if (!nose) return;
    const h = index.head, me = bones[h].at, low = at[h * 3 + 1] + [0, 1, 2].reduce((sum, k) => sum + turn[h * 9 + 3 + k] * (nose[k] - me[k]), 0), drop = clamp(low - 0.035, -0.25, 0.25) * much;
    for (let i = 0; i < this.legs[0].first; i++) at[i * 3 + 1] -= drop;
  }

  // Large ears turn to every sound, each by itself. kind.listens is how far. When it is alert, both point ahead.
  listen(side) {
    const keen = this.face[9] < -0.1 || Math.abs(this.pose[AT.ears]) > 0.2 ? 0.2 : 1;
    return this.kind.listens * keen * Math.tanh(3 * Math.sin(this.clock * (side > 0 ? 0.83 : 1.21) + side));
  }

  // Finds a leg's shoulder or hip (j) and where the tip of its hoof should be (t), in the animal's own space.
  aim(leg) {
    const { pose, at, turn, size, bones, index } = this, p = bones[leg.first].parent, q = p * 9, rest = leg.joints[0], up = bones[p].at, dx = leg.x - this.x, dz = leg.z - this.z, c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    let tx = (c * dx - s * dz) / size, ty = (leg.y - this.y) / size, tz = (s * dx + c * dz) / size;
    const loose = pose[AT.loose], front = leg.front ? pose[AT.front] : 0, paw = leg.front && leg.side > 0 ? pose[AT.paw] : 0;
    if (front) { ty += front; tz -= front * 0.25; }
    if (paw) { ty += paw * 0.16; tz += -0.1 * paw + pose[AT.scrape] * 0.2; }
    const more = this.more(leg); tx += more.x; ty += more.y; tz += more.z;
    if (loose) { // hanging from the body
      const b = index.body, o = b * 9, m = bones[b].at, x = leg.foot[0] - m[0], y = leg.foot[1] - m[1] + 0.1 + more.high, z = leg.foot[2] - m[2] + (leg.front ? -0.12 : 0.1) + more.back + leg.side * 0.05;
      tx = mix(tx, at[b * 3] + turn[o] * x + turn[o + 1] * y + turn[o + 2] * z, loose); ty = mix(ty, at[b * 3 + 1] + turn[o + 3] * x + turn[o + 4] * y + turn[o + 5] * z, loose); tz = mix(tz, at[b * 3 + 2] + turn[o + 6] * x + turn[o + 7] * y + turn[o + 8] * z, loose);
    }
    if (loose && more.floor !== undefined) ty = Math.max(ty, more.floor);
    // Lets go of the ground: tucked under the chest, struck out ahead, or stretched out behind. Set in the space of its parent.
    const free = this.p(leg.front ? 'rear' : 'trail'), strike = leg.front ? this.p('reach') * (leg.side > 0 ? 1 : 0.62) : 0, lie = this.p('lie');
    if (free) {
      const m = bones[p].at, x = leg.foot[0] * 1.02 - m[0], y = leg.joints[0][1] - leg.all * (leg.front ? mix(0.42, 0.24, strike) : 0.66) - m[1], z = rest[2] - leg.all * (leg.front ? mix(0.06, 1.12, strike) : -0.68) - m[2];
      tx = mix(tx, at[p * 3] + turn[q] * x + turn[q + 1] * y + turn[q + 2] * z, free); ty = mix(ty, at[p * 3 + 1] + turn[q + 3] * x + turn[q + 4] * y + turn[q + 5] * z, free); tz = mix(tz, at[p * 3 + 2] + turn[q + 6] * x + turn[q + 7] * y + turn[q + 8] * z, free);
    }
    if (lie) { tx = mix(tx, leg.foot[0] * (leg.front ? 1.1 : 1.5), lie); tz = mix(tz, rest[2] + leg.all * (leg.front ? 0.24 : -0.36) + leg.side * 0.02, lie); ty = mix(ty, leg.all * 0.045, lie); }
    // The shoulder blade glides along with the foot.
    const x = rest[0] - up[0], y = rest[1] - up[1], z = rest[2] - up[2] + clamp(tz - leg.foot[2], -0.4, 0.4) * (leg.front ? 0.26 : 0.1);
    this.jx = at[p * 3] + turn[q] * x + turn[q + 1] * y + turn[q + 2] * z;
    this.jy = at[p * 3 + 1] + turn[q + 3] * x + turn[q + 4] * y + turn[q + 5] * z;
    this.jz = at[p * 3 + 2] + turn[q + 6] * x + turn[q + 7] * y + turn[q + 8] * z;
    // From the tip of the hoof up to its joint. The heel comes up first when a foot leaves the ground.
    const w = leg.down ? 0 : leg.w, bent = leg.down ? 0 : smooth(0, 0.32, w) * (1 - smooth(0.5, 0.97, w)), most = this.weights[0] * this.gaits[0].fold[leg.front ? 0 : 1] + this.weights[1] * this.gaits[1].fold[leg.front ? 0 : 1] + this.weights[2] * this.gaits[2].fold[leg.front ? 0 : 1];
    const lean = Math.atan2(this.jz - tz, this.jy - ty);
    leg.fold = bent * most * (1 - free) + front * 4 + paw * 1.1 + loose * (leg.front ? 0.7 : 0.3) + free * (leg.front ? 1.75 * (1 - strike) : 0.15) + lie * (leg.front ? 1.5 : -1.1) + more.fold;
    leg.heel = (leg.down ? clamp((leg.step - lean - 0.12) * 1.05, 0, 0.7) : mix(leg.heel0, 0, smooth(0.25, 0.9, w)) + leg.fold * 0.45) * (1 - free) * (1 - lie) + (more.heel ?? 0);
    const pitch = free && leg.front ? Math.asin(clamp(-turn[q + 5], -1, 1)) : 0; // how far the chest tips up
    const h = this.slope * (1 - loose) - leg.heel - (leg.down ? (front * 3 + paw * 0.6 - more.tip) : 0) + free * (leg.front ? mix(-1.1, 0.75, strike) + pitch : -1.1) - lie * (leg.front ? 1.35 : -0.9), yaw = turnTo(this.yaw, leg.yaw) * (1 - loose), roll = pose[AT.roll] * loose, hx = leg.joints[3][0] - leg.foot[0], hy = leg.joints[3][1] - leg.foot[1], hz = leg.joints[3][2] - leg.foot[2];
    rotation(leg.hoof, h, yaw, roll);
    const m = leg.hoof;
    this.tx = tx + m[0] * hx + m[1] * hy + m[2] * hz; this.ty = ty + m[3] * hx + m[4] * hy + m[5] * hz; this.tz = tz + m[6] * hx + m[7] * hy + m[8] * hz;
  }

  // Bends a leg so that it reaches from the body to its hoof. Elbows only bend back, knees only forward.
  leg(leg) {
    const { at, turn, bones } = this, { a, b, c, first } = leg, f = bones[first].parent * 9, jx = this.jx, jy = this.jy, jz = this.jz;
    let lx = this.tx - jx, ly = this.ty - jy, lz = this.tz - jz;
    // In the air, a hoof never flies further than its leg is long, nor so close to the hip that the knee sticks out above the back.
    const far = span(lx, ly, lz), fits = this.leaps && !(leg.down && !this.p(leg.front ? 'rear' : 'trail')) ? clamp(far, leg.all * (leg.front ? 0.2 : 0.5), leg.all * 0.985) : far;
    if (fits !== far) { const k = fits / far; lx *= k; ly *= k; lz *= k; this.tx = jx + lx; this.ty = jy + ly; this.tz = jz + lz; }
    // The plane the leg bends in: side, up and ahead.
    const fx = -turn[f + 2], fy = -turn[f + 5], fz = -turn[f + 8];
    let sx = ly * fz - lz * fy, sy = lz * fx - lx * fz, sz = lx * fy - ly * fx;
    const l = span(sx, sy, sz) || 1; sx /= l; sy /= l; sz /= l;
    const ux = sy * fz - sz * fy, uy = sz * fx - sx * fz, uz = sx * fy - sy * fx, ahead = lx * fx + ly * fy + lz * fz, up = lx * ux + ly * uy + lz * uz;
    const lean = Math.atan2(ahead, -up), wanted = leg.cannon + (lean - leg.lean) * (leg.front ? 0.8 : 0.5) - leg.fold, reach = (a + b) * 0.999;
    // The lower leg straightens when the foot is far.
    let cannon = wanted, ka = 0, ku = 0, d = 0;
    const set = (angle) => { cannon = angle; ka = ahead - c * Math.sin(angle); ku = up + c * Math.cos(angle); d = span(ka, ku); return d <= reach; };
    if (!set(wanted)) { let low = 0, high = 1; for (let i = 0; i < 9; i++) { const t = (low + high) / 2; if (set(mix(wanted, lean, t))) high = t; else low = t; } set(mix(wanted, lean, high)); }
    d = clamp(d, Math.abs(a - b) + 0.004, reach);
    let line = Math.atan2(ka, -ku), corner = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1)), upper = line + (leg.front ? -corner : corner);
    let ea = a * Math.sin(upper), eu = -a * Math.cos(upper), lower = Math.atan2(ka - ea, eu - ku);
    if (leg.front ? cannon > lower : cannon < lower) { // A front knee or a heel can go straight, not past it: then both lower bones make one line.
      const e = b + c;
      d = clamp(span(ahead, up), Math.abs(a - e) + 0.004, (a + e) * 0.999); line = Math.atan2(ahead, -up); corner = Math.acos(clamp((a * a + d * d - e * e) / (2 * a * d), -1, 1)); upper = line + (leg.front ? -corner : corner);
      ea = a * Math.sin(upper); eu = -a * Math.cos(upper); lower = cannon = Math.atan2(ahead - ea, eu - up); ka = ea + b * Math.sin(lower); ku = eu - b * Math.cos(lower);
    }
    leg.bend = corner;
    for (let k = 0; k < 3; k++) {
      const angle = k === 0 ? upper : k === 1 ? lower : cannon, sa = Math.sin(angle), ca = -Math.cos(angle), o = (first + k) * 9, r = leg.rests[k];
      // Down the bone, turned from how it lies in the rest pose. Columns: side, back along the bone, and across both.
      const yx = -(fx * sa + ux * ca), yy = -(fy * sa + uy * ca), yz = -(fz * sa + uz * ca), zx = sy * yz - sz * yy, zy = sz * yx - sx * yz, zz = sx * yy - sy * yx;
      for (let j = 0; j < 3; j++) { turn[o + j] = sx * r[j] + yx * r[3 + j] + zx * r[6 + j]; turn[o + 3 + j] = sy * r[j] + yy * r[3 + j] + zy * r[6 + j]; turn[o + 6 + j] = sz * r[j] + yz * r[3 + j] + zz * r[6 + j]; }
    }
    const put = (i, x, y, z) => { at[i * 3] = x; at[i * 3 + 1] = y; at[i * 3 + 2] = z; };
    put(first, jx, jy, jz); put(first + 1, jx + fx * ea + ux * eu, jy + fy * ea + uy * eu, jz + fz * ea + uz * eu); put(first + 2, jx + fx * ka + ux * ku, jy + fy * ka + uy * ku, jz + fz * ka + uz * ku); put(first + 3, this.tx, this.ty, this.tz);
    turn.set(leg.hoof, (first + 3) * 9);
  }
}

function rotation(m, pitch, yaw, roll) {
  const cx = Math.cos(pitch), sx = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw), cz = Math.cos(roll), sz = Math.sin(roll);
  m[0] = cy * cz + sy * sx * sz; m[1] = sy * sx * cz - cy * sz; m[2] = sy * cx; m[3] = cx * sz; m[4] = cx * cz; m[5] = -sx; m[6] = cy * sx * sz - sy * cz; m[7] = sy * sz + cy * sx * cz; m[8] = cy * cx;
}

// The side, length and depth of a leg bone in the rest pose, as rows.
function restBasis(a, b) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), y = [0, 1, 2].map((k) => (a[k] - b[k]) / l), x = [1 - y[0] * y[0], -y[0] * y[1], -y[0] * y[2]], w = Math.hypot(...x);
  x.forEach((v, k) => { x[k] = v / w; });
  return [...x, ...y, x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
}

export default {
  Rig: FourLegged,
  // Along the back, for the patterns of the coat, and where the legs begin.
  spine: ['hips', 'chest', 'neck', 'head'],
  low: ({ bones, legs }) => bones[legs[0].first + 1].at[1],
  // Both pairs of legs have to reach the ground, so the back ones get the length that takes. Says how far to lift it all.
  fit(kind, traits, place) {
    const foot = ({ part, joints }) => { const j = joints.at(-1); return place(part, [j[0], 0, j[2]])[1]; }, { front, back } = kind.legs;
    const goal = foot(front), hip = place(back.part, kind.parts[back.part].pivot)[1];
    traits.parts[back.part].long = (hip - goal) / kind.parts[back.part].pivot[1];
    return -goal;
  },
  limbs({ kind, shape, bone, bones, both }) {
    const legs = [];
    for (const [pair, { in: parent, part, joints, tip = 0.05 }] of Object.entries(kind.legs)) for (const [side, turn] of both) {
      const names = ['Upper', 'Lower', 'Cannon', 'Hoof'].map((n) => pair + n + side);
      joints.forEach((j, i) => bone(names[i], i ? names[i - 1] : parent, shape.at(part, turn(j))));
      const hoof = bones.at(-1).at;
      // foot is the spot under the tip of the hoof. It stays put while the animal steps over it.
      legs.push({ front: pair === 'front', side: side === 'R' ? 1 : -1, first: bones.length - 4, foot: [hoof[0], 0, hoof[2] - tip] });
    }
    return legs;
  },
  // Two toes to a hoof.
  skin({ tube, kind, shape, bones, legs }, level) {
    if (kind.hooves) for (const { first, side, front } of legs) { // paws are flesh or tubes in the animal's file
      const at = bones[first + 3].at, k = shape.thick(front ? 'front' : 'back'), [r0, r1] = kind.hooves.r;
      for (const toe of level ? [0] : [-1, 1]) tube([
        { p: [at[0] + toe * 0.012 * k, at[1] + 0.03, at[2] + 0.004], r: r0 * (toe ? 0.92 : 1.15) * k, bone: first + 3 }, { p: [at[0] + toe * 0.018 * k, at[1] * 0.45, at[2] - 0.012], r: mix(r0, r1, 0.6) * (toe ? 0.72 : 1) * k, bone: first + 3 },
        { p: [at[0] + toe * 0.021 * k * (toe === side ? 1.05 : 1), 0.002, at[2] - 0.026], r: r1 * (toe ? 0.72 : 1.05) * k, bone: first + 3 }], { up: [0, 0, 1], colour: kind.hooves.colour, end: true });
    }
  },
};
