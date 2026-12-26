// Moves one animal: where its feet go, how the body follows, and what its face shows. Pure maths, without drawing.
// - Feet come first. A foot on the ground is held to its spot in the world, whatever the body does above it. In the
//   air it flies to where the body will be when it lands. The legs are bent to fit.
// - Gaits are data below: when each foot falls, how long it stays down, and how the body bobs and rocks with it.
// - Moves such as an attack are data in the animal's file: poses at set moments, laid over the gait.
// - Head, ears, tail and bristles hang on springs, so they follow through by themselves.
// Lengths are in metres of an animal of normal size, in its own space: x right, y up, -z ahead.
import { clamp, ease, mix, smooth, span, TAU, turnTo } from '../lib/math.js';
import { hash, rng } from '../lib/random.js';

// What a pose can change. Metres and radians, 0 is at rest. hop lifts everything, front the front hooves, paw the right
// one and scrape pulls it back. loose lets go of the ground, for an animal that falls over.
export const POSE = ['up', 'ahead', 'side', 'pitch', 'roll', 'yaw', 'arch', 'bend', 'neck', 'neckTurn', 'nod', 'turn', 'tilt', 'jaw', 'ears', 'splay', 'mane', 'tail', 'wag', 'hop', 'front', 'paw', 'scrape', 'loose'];
const AT = Object.fromEntries(POSE.map((name, i) => [name, i]));
// What a face can change: how far the eyes open, their slant, the lower lid, the pupil, the brows, a smile (or the
// opposite), spinning eyes. The last three set how the ears, bristles and tail are carried.
export const FACE = ['open', 'slant', 'low', 'pupil', 'brow', 'frown', 'thick', 'smile', 'spin', 'ears', 'mane', 'tail'];

// Legs in order: front right, front left, back right, back left. falls is when in the cycle each foot lands, down the
// share of it that the foot stays there. bob, rock and flex are how far the body moves up and down, tips and bends.
export const GAITS = [
  { name: 'walk', below: 0.6, falls: [0.75, 0.25, 0.5, 0], down: 0.64, lift: 0.06, fold: [0.75, 0.3], crouch: 0, beats: 2, bob: 0.014, low: 0.07, rock: 0.016, flex: 0, sway: 0.02, nod: 0.05 },
  { name: 'trot', below: 1.65, falls: [0, 0.5, 0.5, 0], down: 0.44, lift: 0.1, fold: [1.15, 0.5], crouch: 0.012, beats: 2, bob: 0.024, low: 0.22, rock: 0.012, flex: 0, sway: 0.004, nod: 0.02 },
  { name: 'run', below: Infinity, falls: [0.54, 0.42, 0.12, 0], down: 0.28, lift: 0.13, fold: [1.5, 0.75], crouch: 0.035, beats: 1, bob: 0.045, low: 0.4, rock: 0.11, flex: 0.2, sway: 0, nod: 0 },
];

const share = (x) => x - Math.floor(x), swing = (w) => w * w * (3 - 2 * w);

// Follows a goal with a bounce.
class Spring {
  constructor() { this.x = 0; this.v = 0; }
  to(goal, stiff, damp, dt) {
    for (let left = dt; left > 1e-6; left -= 0.012) { const h = Math.min(left, 0.012); this.v += ((goal - this.x) * stiff - this.v * damp) * h; this.x += this.v * h; }
    return this.x;
  }
}

export class Rig {
  constructor(animal, kind, size = animal.traits.size) {
    const { bones, legs } = animal, n = bones.length;
    this.bones = bones; this.kind = kind; this.size = size;
    this.index = Object.fromEntries(bones.map((b, i) => [b.name, i]));
    this.at = new Float64Array(n * 3); this.turn = new Float64Array(n * 9); // where each bone is and which way it points
    this.random = rng(hash(animal.seed, 91));
    this.legs = legs.map((leg, i) => {
      const joints = [0, 1, 2, 3].map((k) => bones[leg.first + k].at), [a, b, c, d] = joints, long = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
      return {
        ...leg, i, joints, a: long(a, b), b: long(b, c), c: long(c, d), all: long(a, b) + long(b, c) + long(c, d),
        rests: [0, 1, 2].map((k) => restBasis(joints[k], joints[k + 1])), cannon: Math.atan2(c[2] - d[2], c[1] - d[1]), lean: Math.atan2(a[2] - d[2], a[1] - d[1]), step: Math.atan2(a[2] - leg.foot[2], a[1]),
        // Its place in the world, and the flight it is on.
        x: 0, y: 0, z: 0, yaw: 0, down: true, w: 1, x0: 0, y0: 0, z0: 0, yaw0: 0, heel: 0, heel0: 0, fall: GAITS[0].falls[i], away: 0, fold: 0, bend: 0, hoof: new Float64Array(9),
      };
    });
    this.hip = Math.min(legs[0].front ? bones[legs[0].first].at[1] : 1, bones[legs[2].first].at[1]);
    this.x = this.y = this.z = this.yaw = 0; this.slope = 0; this.bank = 0; this.phase = 0; this.pacing = false; this.gait = 0; this.weights = [1, 0, 0]; this.still = 0;
    this.pose = new Float64Array(POSE.length); this.from = new Float64Array(POSE.length); this.faded = 1; this.fadeTime = 0.1; this.act = null;
    this.mood = 'calm'; this.face = Float64Array.from(FACE, (f) => kind.moods.calm[f] ?? 0); this.watch = null;
    this.gaze = { yaw: 0, pitch: 0, x: 0, y: 0, next: 0, toYaw: 0, toPitch: 0 };
    this.blink = { next: 1 + this.random() * 3, t: 1 }; this.glint = this.pale = this.gone = 0; this.clock = this.random() * 100;
    this.springs = Object.fromEntries(['head', 'headTurn', 'ears', 'tail1', 'tail2', 'tail3', 'wag1', 'wag2', 'wag3', 'mane', 'lean'].map((name) => [name, new Spring()]));
    // The way the head is stretched on the fastest pictures and by how much, and the middle of the head.
    this.smear = [0, 0, 0]; this.smearAt = [0, 0, 0]; this.skull = animal.face ? [0, animal.face.eye[1], animal.face.eye[2]] : bones[this.index.head].at;
    /** @type {number[] | null} */ this.headAt = null; this.lifted = 0; this.breath = 0;
    this.going = 0; this.lastX = this.lastZ = 0;
    this.hx = this.hz = this.jx = this.jy = this.jz = this.tx = this.ty = this.tz = 0; // results of #home and #aim
  }

  // Stands here at once, without walking there.
  place(x, z, yaw, ground) {
    const at = { x, z, yaw, speed: 0, turn: 0 };
    Object.assign(this, { x, z, yaw, y: ground(x, z), slope: 0, bank: 0, pacing: false });
    this.#land(at, ground, 0);
    for (const leg of this.legs) { this.#home(leg, at, 0); leg.x = this.hx; leg.z = this.hz; leg.y = ground(leg.x, leg.z); leg.yaw = yaw; leg.down = true; leg.w = 1; leg.heel = 0; }
    this.headAt = null;
  }

  // Starts a move from the animal's file, from whatever pose it is in now.
  // An attack takes { hit, strike, after }: the seconds until it lands, how many of those the fast part takes, and the
  // recovery. Other moves take { seconds }. fade is how quickly the old pose gives way.
  /** @param {string} name @param {{ hit?: number, strike?: number, after?: number, seconds?: number, fade?: number }} how */
  play(name, { hit = 0.9, strike = 0.14, after = 0.6, seconds, fade } = {}) {
    const move = this.kind.moves[name];
    this.from.set(this.pose); this.faded = 0; this.fadeTime = fade ?? move.fade ?? 0.12;
    this.act = { name, move, t: 0, u: 0, hit, strike: Math.min(strike, hit * 0.8), after, seconds: seconds ?? move.seconds ?? 1, struck: false };
    if (move.mood) this.mood = move.mood;
  }

  // Lets go of the current move.
  rest(fade = 0.25) { if (this.act) { this.from.set(this.pose); this.faded = 0; this.fadeTime = fade; this.act = null; } }

  // Moves the clock of the current move, in the equal steps of the game's rules, so a strike lands exactly when it
  // should. Says 'hit' at that moment, and 'done' when the move is over.
  step(dt) {
    const { act } = this;
    if (!act) return null;
    act.t += dt;
    const { move, hit, strike, after, seconds } = act;
    if (move.attack) {
      act.u = act.t < hit - strike ? act.t / (hit - strike) : act.t < hit - 1e-9 ? 1 + (act.t - hit + strike) / strike : 2 + (act.t - hit) / after;
      if (act.u >= 2 && !act.struck) { act.struck = true; return 'hit'; }
      if (act.u >= 3) { this.rest(0.12); return 'done'; }
    } else {
      act.u = act.t / seconds;
      if (move.loop) { const [a, b] = move.loop; if (act.u > b) act.u = a + (act.u - a) % (b - a); } else if (act.u >= 1) { if (move.hold) act.u = 1; else { this.rest(0.18); return 'done'; } }
    }
    return null;
  }

  // One picture later. at says where the animal is and how it moves: { x, z, yaw, speed, turn }, in metres and radians
  // per second. ground(x, z) is the height of the land.
  update(dt, at, ground) {
    this.clock += dt;
    this.x = at.x; this.z = at.z; this.yaw = at.yaw;
    this.#land(at, ground, dt);
    this.#step(at, ground, dt);
    this.#feel(dt);
    this.#body(at, dt);
  }

  // The lie of the land under all four feet.
  #land({ x, z, yaw, speed }, ground, dt) {
    const s = Math.sin(yaw), c = Math.cos(yaw), l = 0.33 * this.size, w = 0.2 * this.size;
    const front = ground(x - s * l, z - c * l), back = ground(x + s * l, z + c * l), right = ground(x + c * w, z - s * w), left = ground(x - c * w, z + s * w);
    const slope = Math.atan2(front - back, 2 * l), bank = Math.atan2(right - left, 2 * w), y = (front + back) / 2;
    // Follow the hill itself without delay, and only smooth out its bumps.
    if (dt) { this.y += Math.tan(slope) * speed * dt; this.y = ease(this.y, y, 14, dt); this.slope = ease(this.slope, slope, 10, dt); this.bank = ease(this.bank, bank, 10, dt); } else Object.assign(this, { y, slope, bank });
  }

  // Where a foot belongs under the body, `later` seconds from now.
  #home(leg, { x, z, yaw, speed, turn }, later) {
    const w = yaw + turn * later, way = yaw + turn * later / 2, s = Math.sin(w), c = Math.cos(w), k = this.size;
    // On a hill the feet stand a little uphill of the body, so that no leg is too short.
    const fx = leg.foot[0] + this.bank * 0.25, fz = leg.foot[2] - this.slope * 0.32;
    this.hx = x - Math.sin(way) * speed * later + (c * fx + s * fz) * k;
    this.hz = z - Math.cos(way) * speed * later + (c * fz - s * fx) * k;
  }

  #lift(leg) { Object.assign(leg, { down: false, w: 0, x0: leg.x, y0: leg.y, z0: leg.z, yaw0: leg.yaw, heel0: leg.heel }); }

  #fly(leg, at, later, ground, height) {
    this.#home(leg, at, later);
    const { w } = leg, e = swing(w), y = ground(this.hx, this.hz);
    leg.x = mix(leg.x0, this.hx, e); leg.z = mix(leg.z0, this.hz, e);
    leg.y = mix(leg.y0, y, e) + height * this.size * Math.sin(Math.PI * Math.pow(w, 0.85));
    leg.yaw = leg.yaw0 + turnTo(leg.yaw0, at.yaw + at.turn * later) * e;
    if (w >= 1) { leg.down = true; leg.y = y; leg.w = 1; }
  }

  #step(at, ground, dt) {
    const { size, legs, weights } = this, h = this.hip * size, v = Math.abs(at.speed), fast = v / Math.sqrt(9.81 * h);
    this.pacing = fast > (this.pacing ? 0.07 : 0.12);
    // Up a gait when it gets too fast for this one, and down again a little later, so it never flickers between two.
    while (this.gait < 2 && fast > GAITS[this.gait].below) this.gait++;
    while (this.gait > 0 && fast < GAITS[this.gait - 1].below * 0.84) this.gait--;
    const gait = GAITS[this.gait], sum = (get) => weights[0] * get(GAITS[0]) + weights[1] * get(GAITS[1]) + weights[2] * get(GAITS[2]);
    for (let i = 0; i < 3; i++) weights[i] = ease(weights[i], i === this.gait ? 1 : 0, 6, dt);
    const total = weights[0] + weights[1] + weights[2];
    for (let i = 0; i < 3; i++) weights[i] /= total;
    this.going = ease(this.going, this.pacing ? 1 : 0, 9, dt);
    if (this.pacing) {
      this.still = 0;
      const stride = 2.3 * h * Math.pow(fast, 0.6), time = Math.max(0.3 * Math.sqrt(size), stride / v), down = Math.min(sum((g) => g.down), 1.05 * h / (v * time)), lift = sum((g) => g.lift), on = dt / time;
      this.phase = share(this.phase + on);
      for (const leg of legs) {
        // The order of the feet changes over about a stride, never fast enough to turn a leg back.
        const off = share(gait.falls[leg.i] - leg.fall + 0.5) - 0.5;
        leg.fall = share(leg.fall + clamp(off, -0.6 * on, 0.6 * on));
        const p = share(this.phase - leg.fall), left = (1 - p) * time;
        if (leg.down) {
          const u = (p - down) / (1 - down);
          if (u > 0 && u < 0.55) this.#lift(leg);
        }
        if (!leg.down) {
          leg.w = p > down ? leg.w + (1 - leg.w) * Math.min(1, dt / Math.max(left, 1e-5)) : leg.w + dt / (0.5 * (1 - down) * time);
          if (leg.w > 0.9999) leg.w = 1;
          this.#fly(leg, at, (p > down ? left : (1 - leg.w) * 0.5 * (1 - down) * time) + down * time / 2, ground, lift);
        }
      }
      return;
    }
    // Standing or turning on the spot: one foot at a time, or two across from each other, steps back under the body.
    this.still += dt;
    let worst = null, busy = null, count = 0;
    for (const leg of legs) {
      if (!leg.down) { busy = leg; count++; continue; }
      this.#home(leg, at, 0);
      leg.away = span(leg.x - this.hx, leg.z - this.hz) / h + Math.abs(turnTo(leg.yaw, at.yaw)) * 0.12;
      if (!worst || leg.away > worst.away) worst = leg;
    }
    const time = 0.25 * Math.sqrt(size), across = busy && worst && busy.front !== worst.front && busy.side !== worst.side;
    if (worst && worst.away > (this.still > 0.5 && !at.turn ? 0.02 : 0.11) && (!count || (count === 1 && across && busy.w > 0.25))) this.#lift(worst);
    for (const leg of legs) if (!leg.down) { leg.w = Math.min(1, leg.w + dt / time); this.#fly(leg, at, (1 - leg.w) * time + (at.turn ? time * 0.6 : 0), ground, 0.045); }
  }

  // Mood, blinking, and where it looks.
  #feel(dt) {
    const { face, gaze, blink, act } = this, mood = this.kind.moods[this.mood] ?? this.kind.moods.calm;
    for (let i = 0; i < FACE.length; i++) face[i] = ease(face[i], mood[FACE[i]] ?? 0, FACE[i] === 'mane' || FACE[i] === 'tail' ? 7 : 16, dt);
    blink.t += dt; blink.next -= dt;
    if (blink.next < 0) { blink.t = 0; blink.next = this.random() < 0.2 ? 0.25 : 1.8 + this.random() * 3.5; }
    const glint = act?.move.glint, fade = act?.move.pale;
    this.pale = fade ? smooth(fade[0], fade[1], act.u) : 0;
    this.glint = glint && act.u > glint[0] && act.u < glint[1] ? Math.sin((act.u - glint[0]) / (glint[1] - glint[0]) * Math.PI) : 0;

    // The eyes jump to something first, and the head follows.
    if (this.watch) {
      const { x, y, z } = this.watch, dx = x - this.x, dz = z - this.z;
      gaze.toYaw = clamp(turnTo(this.yaw, Math.atan2(-dx, -dz)), -1.25, 1.25);
      gaze.toPitch = clamp(Math.atan2(y - this.y - 0.75 * this.size, Math.max(0.3, span(dx, dz))), -0.5, 0.6);
    } else if ((gaze.next -= dt) < 0) {
      const calm = this.going > 0.5 ? 0.35 : 1;
      gaze.next = 1.2 + this.random() * 2.8; gaze.toYaw = this.random.bell() * 0.75 * calm; gaze.toPitch = this.random.bell() * 0.22 * calm - 0.04;
    }
    const hold = this.pose[AT.loose] > 0.3 || this.face[8] > 0.5 ? 0 : 1; // not while stunned
    gaze.yaw = ease(gaze.yaw, gaze.toYaw * hold, this.watch ? 9 : 4.5, dt); gaze.pitch = ease(gaze.pitch, gaze.toPitch * hold, this.watch ? 9 : 4.5, dt);
    gaze.x = ease(gaze.x, clamp((gaze.toYaw * hold - gaze.yaw * 0.85) * 2.2, -1, 1), 30, dt); gaze.y = ease(gaze.y, clamp((gaze.toPitch * hold - gaze.pitch * 0.8) * 2.5, -1, 1), 30, dt);
  }

  // How open the eyes are right now.
  get open() { const { t } = this.blink, shut = this.face[0] < 0.1 || this.face[8] > 0.5 ? 0 : smooth(0, 0.05, t) * (1 - smooth(0.08, 0.17, t)); return this.face[0] * (1 - shut); }

  // Mixes the current move into the pose.
  #sample(dt) {
    const { pose, from, act } = this;
    this.faded = Math.min(1, this.faded + dt / Math.max(1e-4, this.fadeTime));
    const old = 1 - smooth(0, 1, this.faded);
    for (let i = 0; i < pose.length; i++) pose[i] = from[i] * old;
    if (!act) return;
    const { keys } = act.move;
    let k = 0;
    while (k < keys.length - 2 && act.u >= keys[k + 1][0]) k++;
    const [u0, a] = keys[k], [u1, b, how] = keys[k + 1], f = clamp((act.u - u0) / (u1 - u0));
    const e = how === 'snap' ? 1 - Math.pow(1 - f, 4) : how === 'rush' ? f * f : swing(f);
    for (const name in a) pose[AT[name]] += a[name] * (1 - e) * (1 - old);
    for (const name in b) pose[AT[name]] += b[name] * e * (1 - old);
  }

  // Bone i, turned by yaw, then pitch, then roll, in the space of its parent.
  #bone(i, pitch, yaw, roll, dx = 0, dy = 0, dz = 0) {
    const { at, turn, bones } = this, p = bones[i].parent, me = bones[i].at, o = i * 9;
    const cx = Math.cos(pitch), sx = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw), cz = Math.cos(roll), sz = Math.sin(roll);
    const m0 = cy * cz + sy * sx * sz, m1 = sy * sx * cz - cy * sz, m2 = sy * cx, m3 = cx * sz, m4 = cx * cz, m5 = -sx, m6 = cy * sx * sz - sy * cz, m7 = sy * sz + cy * sx * cz, m8 = cy * cx;
    if (p < 0) {
      turn[o] = m0; turn[o + 1] = m1; turn[o + 2] = m2; turn[o + 3] = m3; turn[o + 4] = m4; turn[o + 5] = m5; turn[o + 6] = m6; turn[o + 7] = m7; turn[o + 8] = m8;
      at[i * 3] = me[0] + dx; at[i * 3 + 1] = me[1] + dy; at[i * 3 + 2] = me[2] + dz;
      return;
    }
    const q = p * 9, up = bones[p].at, x = me[0] - up[0] + dx, y = me[1] - up[1] + dy, z = me[2] - up[2] + dz;
    for (let r = 0; r < 3; r++) {
      const a = turn[q + r * 3], b = turn[q + r * 3 + 1], c = turn[q + r * 3 + 2];
      turn[o + r * 3] = a * m0 + b * m3 + c * m6; turn[o + r * 3 + 1] = a * m1 + b * m4 + c * m7; turn[o + r * 3 + 2] = a * m2 + b * m5 + c * m8;
      at[i * 3 + r] = at[p * 3 + r] + a * x + b * y + c * z;
    }
  }

  #body(motion, dt) {
    this.#sample(dt);
    const { pose, index, weights, phase, going, springs, face, gaze, clock, size, at, act } = this, p = (name) => pose[AT[name]], slow = 1 / Math.sqrt(size);
    let bob = 0, rock = 0, flex = 0, sway = 0, nod = 0, crouch = 0;
    for (let i = 0; i < 3; i++) {
      const g = GAITS[i], w = weights[i] * going, beat = TAU * g.beats * (phase - g.low);
      bob -= Math.cos(beat) * g.bob * w; nod += Math.sin(beat - 0.6) * g.nod * w; crouch += g.crouch * w; sway -= Math.cos(TAU * (phase - 0.445)) * g.sway * w;
      rock += (i === 2 ? Math.cos(TAU * (phase - 0.28)) : Math.sin(beat)) * g.rock * w; flex += Math.cos(TAU * (phase - 0.93)) * g.flex * w;
    }
    this.breath = Math.sin(clock * (1.7 + weights[2] * going * 7) * slow);
    const breath = this.breath * (1 - going * 0.6), step = Math.sin(TAU * phase) * going * (weights[0] + weights[1] * 0.6), lean = springs.lean.to(clamp(motion.turn * motion.speed * 0.075, -0.24, 0.24), 90, 14, dt);
    const arch = p('arch') + flex, bend = p('bend') + clamp(motion.turn * 0.1, -0.22, 0.22), tip = p('pitch') + rock + this.slope * 0.92;

    this.#bone(index.body, tip, p('yaw') + step * 0.02, p('roll') + lean + this.bank * 0.35, p('side') + sway, p('up') + bob - crouch + breath * 0.004, -p('ahead'));
    this.#bone(index.hips, arch * 0.75, -bend * 0.7 + step * 0.05, step * 0.035);
    this.#bone(index.chest, -arch * 0.6 + breath * 0.008, bend * 0.7 - step * 0.03, -step * 0.03);
    // A foot that is held to the ground out of reach pulls the body down to it.
    let sag = 0;
    for (const leg of this.legs) {
      this.#aim(leg);
      if (!leg.down || p('loose') > 0.02 || p('front') > 0.01) continue;
      const far = span(this.tx - this.jx, this.tz - this.jz), reach = leg.all * 0.997, need = far < reach ? this.jy - this.ty - Math.sqrt(reach * reach - far * far) : 0.3;
      sag = Math.max(sag, Math.min(need, 0.14));
      if (need > 0.125) this.#lift(leg);
    }
    if (sag > 0) for (const i of [index.body, index.hips, index.chest]) at[i * 3 + 1] -= sag;

    // Head and neck: what the move wants, where it looks, and a little behind the body.
    const dip = springs.head.to(tip * 0.75 + bob * 2.2, 170, 15, dt), late = springs.headTurn.to(clamp(motion.turn * 0.16, -0.4, 0.4), 60, 9, dt), look = 1 - clamp(Math.abs(p('neckTurn')) + Math.abs(p('turn')) + p('loose'), 0, 1), gy = gaze.yaw * look, gp = gaze.pitch * look;
    this.#bone(index.neck, p('neck') - dip * 0.6 + nod * 0.7 + gp * 0.35 + breath * 0.012, p('neckTurn') + gy * 0.45 + late, 0);
    this.#bone(index.head, p('nod') - dip * 0.35 + nod * 0.5 + gp * 0.65 + breath * 0.01, p('turn') + gy * 0.55, p('tilt') - lean * 0.5 - gy * 0.06);
    this.#bone(index.jaw, -p('jaw') - 0.02 - 0.015 * this.breath, 0, 0);

    const hy = at[index.head * 3 + 1], by = at[index.body * 3 + 1] - this.bones[index.body].at[1];
    const flap = springs.ears.to(hy, 260, 13, dt) - hy, flick = Math.max(0, Math.sin(clock * 0.7) * Math.sin(clock * 1.9 + 1) - 0.86) * Math.sin(clock * 40) * 2;
    if (this.headAt === null) for (const [name, spring] of Object.entries(springs)) spring.x = name === 'ears' ? hy : /tail|mane/.test(name) ? by : 0;
    const back = face[9] + p('ears'), splay = p('splay');
    if (index.earR !== undefined) for (const [i, side] of [[index.earR, 1], [index.earL, -1]]) this.#bone(i, back + flap * 5 + (side > 0 ? flick : 0), side * (back * 0.5), -side * (splay + Math.max(0, back) * 0.35 + flap * 2.5));
    // The tail swings after the hips, each part after the one before.
    const high = face[11] + p('tail'), lazy = Math.sin(clock * 1.3 * slow) * 0.16 + Math.sin(clock * 3.1 * slow) * 0.07 + p('wag') + step * 0.18 - motion.turn * 0.12;
    const t1 = springs.tail1.to(by, 200, 11, dt) - by, t2 = springs.tail2.to(by + t1 * 0.6, 110, 8, dt) - by, t3 = springs.tail3.to(by + t2 * 0.8, 70, 6, dt) - by;
    const w1 = springs.wag1.to(lazy, 120, 12, dt), w2 = springs.wag2.to(w1, 90, 9, dt), w3 = springs.wag3.to(w2, 60, 7, dt), run = weights[2] * going * 0.5;
    if (index.tail1 !== undefined) { this.#bone(index.tail1, -high * 0.6 - run + t1 * 3, w1, 0); this.#bone(index.tail2, -high * 0.45 - run * 0.7 + t2 * 5, w2, 0); this.#bone(index.tail3, -high * 0.3 - run * 0.5 + t3 * 7, w3 * 1.2, 0); }
    const shiver = springs.mane.to(by, 240, 12, dt) - by, up = face[10] + p('mane');
    for (let i = 0; index[`mane${i}`] !== undefined; i++) this.#bone(index[`mane${i}`], -up * 0.5 - shiver * 5 + Math.sin(clock * 1.9 - i * 0.8) * 0.03 + Math.sin(TAU * phase - i * 0.7) * going * 0.05, 0, step * 0.05);

    for (const leg of this.legs) { this.#aim(leg); this.#leg(leg); }

    // The world: turned, scaled and put in place.
    const s = Math.sin(this.yaw) * size, c = Math.cos(this.yaw) * size;
    this.lifted = p('hop') * size;
    // On the fastest part of a strike, the side that is left behind stretches out.
    const i = index.head * 3, wx = this.x + c * at[i] + s * at[i + 2], wy = this.y + this.lifted + at[i + 1] * size, wz = this.z - s * at[i] + c * at[i + 2], fast = act?.move.attack && act.u > 1 && act.u < 2.25 && dt > 0 && this.headAt;
    if (fast) {
      const k = -0.03 / dt, dx = (wx - this.headAt[0] - (this.x - this.lastX)) * k, dy = (wy - this.headAt[1]) * k, dz = (wz - this.headAt[2] - (this.z - this.lastZ)) * k, l = span(dx, dy, dz), m = l > 0.06 ? Math.min(0.9, l / (0.3 * size)) / l : 0;
      this.smear[0] = dx * m; this.smear[1] = dy * m; this.smear[2] = dz * m;
      this.smearAt = this.point(index.head, this.skull);
    } else if (dt > 0) this.smear.fill(0);
    this.headAt = [wx, wy, wz]; this.lastX = this.x; this.lastZ = this.z;
  }

  // Finds a leg's shoulder or hip (j) and where the tip of its hoof should be (t), in the animal's own space.
  #aim(leg) {
    const { pose, at, turn, size, bones, index } = this, p = bones[leg.first].parent, q = p * 9, rest = leg.joints[0], up = bones[p].at, dx = leg.x - this.x, dz = leg.z - this.z, c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    let tx = (c * dx - s * dz) / size, ty = (leg.y - this.y) / size, tz = (s * dx + c * dz) / size;
    const loose = pose[AT.loose], front = leg.front ? pose[AT.front] : 0, paw = leg.front && leg.side > 0 ? pose[AT.paw] : 0;
    if (front) { ty += front; tz -= front * 0.25; }
    if (paw) { ty += paw * 0.16; tz += -0.1 * paw + pose[AT.scrape] * 0.2; }
    if (loose) { // hanging from the body
      const b = index.body, o = b * 9, m = bones[b].at, x = leg.foot[0] - m[0], y = leg.foot[1] - m[1] + 0.1, z = leg.foot[2] - m[2] + (leg.front ? -0.12 : 0.1) + leg.side * 0.05;
      tx = mix(tx, at[b * 3] + turn[o] * x + turn[o + 1] * y + turn[o + 2] * z, loose); ty = mix(ty, at[b * 3 + 1] + turn[o + 3] * x + turn[o + 4] * y + turn[o + 5] * z, loose); tz = mix(tz, at[b * 3 + 2] + turn[o + 6] * x + turn[o + 7] * y + turn[o + 8] * z, loose);
    }
    // The shoulder blade glides along with the foot.
    const x = rest[0] - up[0], y = rest[1] - up[1], z = rest[2] - up[2] + clamp(tz - leg.foot[2], -0.4, 0.4) * (leg.front ? 0.26 : 0.1);
    this.jx = at[p * 3] + turn[q] * x + turn[q + 1] * y + turn[q + 2] * z;
    this.jy = at[p * 3 + 1] + turn[q + 3] * x + turn[q + 4] * y + turn[q + 5] * z;
    this.jz = at[p * 3 + 2] + turn[q + 6] * x + turn[q + 7] * y + turn[q + 8] * z;
    // From the tip of the hoof up to its joint. The heel comes up first when a foot leaves the ground.
    const w = leg.down ? 0 : leg.w, bent = leg.down ? 0 : smooth(0, 0.32, w) * (1 - smooth(0.5, 0.97, w)), most = this.weights[0] * GAITS[0].fold[leg.front ? 0 : 1] + this.weights[1] * GAITS[1].fold[leg.front ? 0 : 1] + this.weights[2] * GAITS[2].fold[leg.front ? 0 : 1];
    const lean = Math.atan2(this.jz - tz, this.jy - ty);
    leg.fold = bent * most + front * 4 + paw * 1.1 + loose * (leg.front ? 0.7 : 0.3);
    leg.heel = leg.down ? clamp((leg.step - lean - 0.12) * 1.05, 0, 0.7) : mix(leg.heel0, 0, smooth(0.25, 0.9, w)) + leg.fold * 0.45;
    const h = this.slope * (1 - loose) - leg.heel - (leg.down ? (front * 3 + paw * 0.6) : 0), yaw = turnTo(this.yaw, leg.yaw) * (1 - loose), roll = pose[AT.roll] * loose, hx = leg.joints[3][0] - leg.foot[0], hy = leg.joints[3][1] - leg.foot[1], hz = leg.joints[3][2] - leg.foot[2];
    rotation(leg.hoof, h, yaw, roll);
    const m = leg.hoof;
    this.tx = tx + m[0] * hx + m[1] * hy + m[2] * hz; this.ty = ty + m[3] * hx + m[4] * hy + m[5] * hz; this.tz = tz + m[6] * hx + m[7] * hy + m[8] * hz;
  }

  // Bends a leg so that it reaches from the body to its hoof. Elbows only bend back, knees only forward.
  #leg(leg) {
    const { at, turn, bones } = this, { a, b, c, first } = leg, f = bones[first].parent * 9, jx = this.jx, jy = this.jy, jz = this.jz, lx = this.tx - jx, ly = this.ty - jy, lz = this.tz - jz;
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

  // The bones as the graphics card wants them: three rows each, from the rest pose to the world.
  write(out) {
    const { bones, at, turn, size, index } = this, s = Math.sin(this.yaw) * size, c = Math.cos(this.yaw) * size, up = this.y + this.lifted, swell = [index.chest, index.body];
    for (let i = 0; i < bones.length; i++) {
      const o = i * 9, w = i * 12, me = bones[i].at, k = swell.includes(i) ? 1 + 0.014 * this.breath : 1;
      const x = at[i * 3], y = at[i * 3 + 1], z = at[i * 3 + 2];
      for (let j = 0; j < 3; j++) { const n = j === 2 ? 1 : k, a = turn[o + j] * n, b = turn[o + 3 + j] * n, d = turn[o + 6 + j] * n; out[w + j] = c * a + s * d; out[w + 4 + j] = size * b; out[w + 8 + j] = c * d - s * a; }
      out[w + 3] = this.x + c * x + s * z - out[w] * me[0] - out[w + 1] * me[1] - out[w + 2] * me[2];
      out[w + 7] = up + size * y - out[w + 4] * me[0] - out[w + 5] * me[1] - out[w + 6] * me[2];
      out[w + 11] = this.z + c * z - s * x - out[w + 8] * me[0] - out[w + 9] * me[1] - out[w + 10] * me[2];
    }
  }

  // Where a point of the rest pose is in the world, for bone i. For the tests, hits and warnings.
  point(i, [x, y, z]) {
    const { bones, at, turn, size } = this, o = i * 9, me = bones[i].at, dx = x - me[0], dy = y - me[1], dz = z - me[2], s = Math.sin(this.yaw) * size, c = Math.cos(this.yaw) * size;
    const px = at[i * 3] + turn[o] * dx + turn[o + 1] * dy + turn[o + 2] * dz, py = at[i * 3 + 1] + turn[o + 3] * dx + turn[o + 4] * dy + turn[o + 5] * dz, pz = at[i * 3 + 2] + turn[o + 6] * dx + turn[o + 7] * dy + turn[o + 8] * dz;
    return [this.x + c * px + s * pz, this.y + this.lifted + size * py, this.z - s * px + c * pz];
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
