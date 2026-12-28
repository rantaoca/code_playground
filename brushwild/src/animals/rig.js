// Moves one animal: the part that every body plan shares. Pure maths, without drawing.
// - Moves such as an attack are data in the animal's file: poses at set moments, laid over the walk.
// - The face shows its mood, blinks and looks around.
// - A body plan (plans/) carries the body over the ground and turns the bones. It may use bone(), p() and Spring.
// Lengths are in metres of an animal of normal size, in its own space: x right, y up, -z ahead.
import { clamp, ease, smooth, span, turnTo } from '../lib/math.js';
import { hash, rng } from '../lib/random.js';

// What a pose can change. Metres and radians, 0 is at rest. hop lifts everything, front the front hooves, paw the right
// one and scrape pulls it back. loose lets go of the ground, for an animal that falls over. A plan may add its own.
export const POSE = ['up', 'ahead', 'side', 'pitch', 'roll', 'yaw', 'arch', 'bend', 'neck', 'neckTurn', 'nod', 'turn', 'tilt', 'jaw', 'ears', 'splay', 'mane', 'tail', 'wag', 'hop', 'front', 'paw', 'scrape', 'loose'];
const LOOSE = POSE.indexOf('loose'), HOP = POSE.indexOf('hop');
// What a face can change: how far the eyes open, their slant, the lower lid, the pupil, the brows, a smile (or the
// opposite), spinning eyes. The last three set how the ears, bristles and tail are carried.
const FACE = ['open', 'slant', 'low', 'pupil', 'brow', 'frown', 'thick', 'smile', 'spin', 'ears', 'mane', 'tail'];

export const swing = (w) => w * w * (3 - 2 * w);

// Follows a goal with a bounce.
export class Spring {
  constructor() { this.x = 0; this.v = 0; }
  to(goal, stiff, damp, dt) {
    for (let left = dt; left > 1e-6; left -= 0.012) { const h = Math.min(left, 0.012); this.v += ((goal - this.x) * stiff - this.v * damp) * h; this.x += this.v * h; }
    return this.x;
  }
}

export class Rig {
  // The names a plan adds to POSE.
  /** @type {string[]} */ static poses = [];

  constructor(animal, kind, size = animal.traits.size) {
    const { bones } = animal, n = bones.length, names = [...POSE, .../** @type {typeof Rig} */ (this.constructor).poses];
    this.bones = bones; this.kind = kind; this.size = size;
    /** @type {Record<string, number>} */ this.index = Object.fromEntries(bones.map((b, i) => [b.name, i]));
    /** @type {Record<string, number>} */ this.where = Object.fromEntries(names.map((name, i) => [name, i]));
    this.swells = [this.index.chest, this.index.body]; // the bones that grow with each breath
    this.at = new Float64Array(n * 3); this.turn = new Float64Array(n * 9); // where each bone is and which way it points
    this.random = rng(hash(animal.seed, 91));
    this.x = this.y = this.z = this.yaw = 0;
    this.pose = new Float64Array(names.length); this.from = new Float64Array(names.length); this.faded = 1; this.fadeTime = 0.1; this.act = null;
    this.mood = 'calm'; this.face = Float64Array.from(FACE, (f) => kind.moods.calm[f] ?? 0); this.watch = null;
    this.gaze = { yaw: 0, pitch: 0, x: 0, y: 0, next: 0, toYaw: 0, toPitch: 0 };
    this.blink = { next: 1 + this.random() * 3, t: 1 }; this.glint = this.pale = this.gone = 0; this.clock = this.random() * 100;
    // The way the head is stretched on the fastest pictures and by how much, and the middle of the head.
    this.smear = [0, 0, 0]; this.smearAt = [0, 0, 0]; this.skull = animal.face ? [0, animal.face.eye[1], animal.face.eye[2]] : bones[this.index.head].at;
    /** @type {number[] | null} */ this.headAt = null; this.lifted = 0; this.breath = 0;
    this.reach = kind.reach ?? 0; this.bold = 0; // how far a tongue goes in metres, and from 0 to 1 how bright the marks of its coat are
    this.going = 0; this.lastX = this.lastZ = 0; // going: 0 standing, 1 on its way
  }

  // For a body plan to fill in. stand: it is put somewhere at once. carry: one picture later, over the ground. body: turns the
  // bones, from the root outwards, with bone(). at is what update() gets.
  /** @typedef {{ x: number, z: number, yaw: number, speed: number, turn: number, up?: number }} At */
  /** @param {At} at */
  stand({ x, z }, ground) { this.y = ground(x, z); }
  /** @param {At} at */
  carry({ x, z }, ground, dt) { this.y = ease(this.y, ground(x, z), 14, dt); }
  /** @param {At} _at */
  body(_at, _dt) { for (let i = 0; i < this.bones.length; i++) this.bone(i, 0, 0, 0); }

  // Stands here at once, without walking there.
  place(x, z, yaw, ground) {
    Object.assign(this, { x, z, yaw });
    this.stand({ x, z, yaw, speed: 0, turn: 0 }, ground);
    this.headAt = null;
  }

  // How far the current move changes one part of the pose.
  p(name) { return this.pose[this.where[name]]; }

  // Starts a move from the animal's file, from whatever pose it is in now.
  // An attack takes { hit, strike, after }: the seconds until it lands, how many of those the fast part takes, and the
  // recovery. Other moves take { seconds }. fade is how quickly the old pose gives way.
  /** @param {string} name @param {{ hit?: number, strike?: number, after?: number, seconds?: number, fade?: number }} how */
  play(name, { hit = 0.9, strike = 0.14, after = 0.6, seconds, fade } = {}) {
    const move = this.kind.moves[name];
    if (!move) throw new Error(`${this.kind.name} has no move called ${name}`);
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
      act.u = act.t < hit - strike ? act.t / (hit - strike) : act.t < hit - 1e-9 ? 1 + (act.t - hit + strike) / strike : 2 + Math.max(0, act.t - hit) / after;
      if (act.u >= 2 && !act.struck) { act.struck = true; return 'hit'; }
      if (act.u >= 3) { this.rest(0.12); return 'done'; }
    } else {
      act.u = act.t / seconds;
      if (move.loop) { const [a, b] = move.loop; if (act.u > b) act.u = a + (act.u - a) % (b - a); } else if (act.u >= 1) { if (move.hold) act.u = 1; else { this.rest(0.18); return 'done'; } }
    }
    return null;
  }

  // One picture later. at says where the animal is and how it moves: { x, z, yaw, speed, turn, up }, in metres and radians
  // per second. up is how high it is above the ground, below 0 in it. ground(x, z) is the height of the land.
  update(dt, at, ground) {
    this.clock += dt;
    this.x = at.x; this.z = at.z; this.yaw = at.yaw;
    this.carry(at, ground, dt);
    this.feel(dt);
    this.sample(dt);
    this.body(at, dt);
    this.lifted = this.pose[HOP] * this.size + (at.up ?? 0);
    this.stretch(dt);
  }

  // Mood, blinking, and where it looks.
  feel(dt) {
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
    const hold = this.pose[LOOSE] > 0.3 || this.face[8] > 0.5 ? 0 : 1; // not while stunned
    gaze.yaw = ease(gaze.yaw, gaze.toYaw * hold, this.watch ? 9 : 4.5, dt); gaze.pitch = ease(gaze.pitch, gaze.toPitch * hold, this.watch ? 9 : 4.5, dt);
    gaze.x = ease(gaze.x, clamp((gaze.toYaw * hold - gaze.yaw * 0.85) * 2.2, -1, 1), 30, dt); gaze.y = ease(gaze.y, clamp((gaze.toPitch * hold - gaze.pitch * 0.8) * 2.5, -1, 1), 30, dt);
  }

  // How open the eyes are right now.
  get open() { const { t } = this.blink, shut = this.face[0] < 0.1 || this.face[8] > 0.5 ? 0 : smooth(0, 0.05, t) * (1 - smooth(0.08, 0.17, t)); return this.face[0] * (1 - shut); }

  // Mixes the current move into the pose.
  sample(dt) {
    const { pose, from, act, where } = this;
    this.faded = Math.min(1, this.faded + dt / Math.max(1e-4, this.fadeTime));
    const old = 1 - smooth(0, 1, this.faded);
    for (let i = 0; i < pose.length; i++) pose[i] = from[i] * old;
    if (!act) return;
    const { keys } = act.move;
    let k = 0;
    while (k < keys.length - 2 && act.u >= keys[k + 1][0]) k++;
    const [u0, a] = keys[k], [u1, b, how] = keys[k + 1], f = clamp((act.u - u0) / (u1 - u0));
    const e = how === 'snap' ? 1 - Math.pow(1 - f, 4) : how === 'rush' ? f * f : swing(f);
    for (const name in a) pose[where[name]] += a[name] * (1 - e) * (1 - old);
    for (const name in b) pose[where[name]] += b[name] * e * (1 - old);
  }

  // Bone i, turned by yaw, then pitch, then roll, in the space of its parent.
  bone(i, pitch, yaw, roll, dx = 0, dy = 0, dz = 0) {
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

  // On the fastest part of a strike, the side of the head that is left behind stretches out.
  stretch(dt) {
    const { size, index, at, act } = this, s = Math.sin(this.yaw) * size, c = Math.cos(this.yaw) * size;
    const i = index.head * 3, wx = this.x + c * at[i] + s * at[i + 2], wy = this.y + this.lifted + at[i + 1] * size, wz = this.z - s * at[i] + c * at[i + 2], fast = act?.move.attack && act.u > 1 && act.u < 2.25 && dt > 0 && this.headAt;
    if (fast) {
      const k = -0.03 / dt, dx = (wx - this.headAt[0] - (this.x - this.lastX)) * k, dy = (wy - this.headAt[1]) * k, dz = (wz - this.headAt[2] - (this.z - this.lastZ)) * k, l = span(dx, dy, dz), m = l > 0.06 ? Math.min(0.9, l / (0.3 * size)) / l : 0;
      this.smear[0] = dx * m; this.smear[1] = dy * m; this.smear[2] = dz * m;
      this.smearAt = this.point(index.head, this.skull);
    } else if (dt > 0) this.smear.fill(0);
    this.headAt = [wx, wy, wz]; this.lastX = this.x; this.lastZ = this.z;
  }

  // The bones as the graphics card wants them: three rows each, from the rest pose to the world.
  write(out) {
    const { bones, at, turn, size, swells } = this, s = Math.sin(this.yaw) * size, c = Math.cos(this.yaw) * size, up = this.y + this.lifted;
    for (let i = 0; i < bones.length; i++) {
      const o = i * 9, w = i * 12, me = bones[i].at, k = swells.includes(i) ? 1 + 0.014 * this.breath : 1;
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
