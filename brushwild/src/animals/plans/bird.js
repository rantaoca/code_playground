// Birds: two legs with toes, a neck of three bones that coils and shoots out, a fan of a tail, and wings that fold. Built on the
// four-legged plan, which knows how legs walk.
// The rest pose has its wings and tail spread, so every feather is laid out flat once and then only turned.
// - A wing is an arm, a forearm and a hand. Along them sit four fans, and each feather hangs between two of them. When
//   the arm folds up, the fans turn their feathers back until they lie on each other along the body.
// - Angles of a wing are in degrees in its own plane: 0 points back, 90 out to the side, 180 ahead.
// - `dress` in the kind's `wings` lists the colours feathers can have: of the hand and its tips, the forearm, the two rows
//   that cover their roots, and the tail. Numbers are colours of the coat: 0 base, 1 light, 2 dark, 3 tip.
// - In the kind's file: `wings`, `fan` (the tail), `toes`, and `wings` in a mood for how far they are held open.
// Its own poses: coil draws the neck into an S, or below 0 stretches it. wings opens them, beat lifts them, flap is how hard they
// beat by themselves, sweep swings them ahead, fan opens the tail, legs lets the legs hang back in the air, or below 0 reaches ahead,
// and claws opens them.
// How it gets into the air and down again is in ../flight.js.
import { clamp, ease, mix, smooth, TAU } from '../../lib/math.js';
import { hash, rng } from '../../lib/random.js';
import { KIND } from '../skin.js';
import fourLegged, { FourLegged } from './four-legged.js';

const DEG = Math.PI / 180, SIDES = /** @type {[string, number][]} */ ([['R', 1], ['L', -1]]), PLAIN = KIND.plain;
const NAMES = ['arm', 'fore', 'hand'], pickAt = (list, u) => { const i = Math.min(list.length - 2, Math.max(0, Math.floor(u))); return mix(list[i], list[i + 1], u - i); };
const dir = (a, s) => [s * Math.sin(a * DEG), 0, Math.cos(a * DEG)], add = (p, d, l) => p.map((c, i) => c + d[i] * l);


// One feather: a few flat pieces in a row, with a round or pointed end. Its bones are the two fans it hangs between.
function feather(skin, { root, way, up, long, wide, colour, tip = colour, dark = 0.7, bones: [a, b, share], curl = 0, thin = 0.13, round = true, level }) {
  const marks = level === 2 ? [0, 0.7, 1] : level === 1 ? [0, 0.45, 0.88, 1] : [0, 0.3, dark, 0.93, 1], shape = (t) => wide * (t > 0.999 ? 0 : (0.55 + 0.45 * smooth(0, 0.4, t)) * (round ? 1 - 0.32 * smooth(0.8, 0.95, t) : 1 - 0.75 * smooth(0.35, 1, t)));
  const at = (t) => root.map((c, i) => c + way[i] * long * t + (i === 1 ? curl * long * t * t : 0));
  for (let i = 1; i < marks.length; i++) {
    const p = at(marks[i - 1]), q = at(marks[i]), d = q.map((c, k) => c - p[k]), l = Math.hypot(...d), t = d.map((c) => c / l), k = up[0] * t[0] + up[1] * t[1] + up[2] * t[2], n = up.map((c, j) => c - t[j] * k), m = Math.hypot(...n), r0 = shape(marks[i - 1]), r1 = shape(marks[i]);
    skin.piece(...p.map((c, j) => (c + q[j]) / 2), l / 2, ...n.map((c) => c / m), (r0 + r1) / 2, ...t, (r1 - r0) / Math.max(1e-6, r1 + r0), thin, a, b, share, PLAIN, marks[i] > dark + 0.001 ? tip : colour, 0, -1, [0, 0, 0, 0]);
  }
}

// Where the joints of both wings are, and the root of the tail.
function layout({ wings, fan }, shape) {
  const long = shape.long('wings'), sides = {};
  for (const [side, s] of SIDES) {
    const [x, y, z] = shape.at('wings', wings.shoulder), joints = [[s * x, y, z]];
    wings.bones.forEach((l, i) => joints.push(add(joints[i], dir(wings.open[i], s), l * long)));
    const [, elbow, wrist, end] = joints, half = elbow.map((c, i) => (c + wrist[i]) / 2);
    sides[side] = { joints, fans: [elbow, half, wrist, wrist.map((c, i) => mix(c, end[i], 0.8))], inner: joints[0].map((c, i) => mix(c, elbow[i], 0.45)) };
  }
  return { sides, base: shape.at(fan.part ?? 'tail', fan.at) };
}

export class Bird extends FourLegged {
  static poses = [...FourLegged.poses, 'coil', 'wings', 'beat', 'flap', 'sweep', 'fan', 'legs', 'claws'];

  constructor(animal, kind, size) {
    super(animal, kind, size);
    const { index } = this, { wings } = kind;
    this.arms = SIDES.map(([side, s]) => ({ s, ids: NAMES.map((n) => index[n + side]), fans: [0, 1, 2, 3].map((i) => index[`fan${i}${side}`]), toes: [0, 1, 2].map((i) => index[`toe${i}${side}`]) }));
    this.shift = wings.open.map((a, i) => (wings.fold[i] - a) * DEG); this.shifts = wings.fans.map((a, i) => (wings.fansFold[i] - a) * DEG); // from open to folded
    this.high = 0; this.climb = 0; this.tilt = 0; // metres above the ground, how steeply it climbs, and how far it leans into a turn
    this.held = 0; this.stroke = 0; this.curl = [0, 0]; // how far its mood opens the wings, where in a beat they are, and how far its toes close
    this.swung = { x: 0, y: 0, z: 0, high: 0, back: 0, fold: 0, tip: 0, heel: 0, floor: 0 };
  }

  // In the air it keeps exactly to its height, however the land below rises and falls, and its feet are ready to land under it.
  carry(at, ground, dt) {
    const up = at.up ?? 0;
    this.climb = dt && up > 0.02 ? ease(this.climb, clamp((up - this.high) / dt / 6, -1, 1), 5, dt) : 0; this.high = up;
    if (up < 0.02) { super.carry(at, ground, dt); return; }
    this.y = ground(at.x, at.z); this.slope = ease(this.slope, 0, 6, dt); this.bank = ease(this.bank, 0, 6, dt); this.going = ease(this.going, 0, 9, dt); this.pacing = false;
    for (const leg of this.legs) { this.home(leg, at, 0); Object.assign(leg, { x: this.hx, z: this.hz, y: ground(this.hx, this.hz), yaw: at.yaw, down: true, w: 1, heel: 0 }); }
  }

  body(at, dt) {
    const { pose, where } = this, loose = this.p('loose'), turn = this.high > 0.4 ? clamp(at.turn * at.speed * 0.06, -0.4, 0.4) : 0;
    this.tilt = ease(this.tilt, turn, 4, dt);
    pose[where.roll] += this.tilt * loose; pose[where.pitch] += this.climb * 0.32 * loose;
    super.body(at, dt); level(this); this.wings(dt);
  }

  // Each beat of its wings carries the body a little.
  sunk() { return this.p('loose') * this.p('flap') * 0.045 * Math.cos(TAU * this.stroke + 0.6); }

  // Walking birds push the head ahead and then hold it still while the body follows.
  necks(rise, aside) {
    const { index, going, phase } = this, step = going * (1 - this.weights[2] * 0.7), coil = this.p('coil') + (this.kind.wings.nod ?? 0) * step * Math.sin(TAU * (2 * phase - 0.1)), c = Math.max(0, coil), out = Math.min(0, coil);
    this.bone(index.neck, rise, aside, 0); hang(this, index.neck2, 0, 0, 0, c * 0.44 + out * 0.87); hang(this, index.neck3, 0, 0, 0, -c * 1.25 - out * 0.1);
  }

  // The legs hang back in the air, or reach ahead to land. They fold up before they go through the ground.
  more(leg) {
    const it = this.swung, back = this.p('legs'), far = Math.abs(back) * leg.all;
    it.high = far * (back > 0 ? 0.82 : 0.5); it.back = back * leg.all * (back > 0 ? 1.06 : 0.85); it.heel = this.p('loose') * back * 1.25; it.floor = -this.p('hop') - this.high / this.size;
    return it;
  }

  // Such a thin leg would show a gap where it can't reach.
  aim(leg) {
    super.aim(leg); if (leg.down && !this.p('loose')) return;
    const x = this.tx - this.jx, y = this.ty - this.jy, z = this.tz - this.jz, k = leg.all * 0.996 / Math.hypot(x, y, z);
    if (k < 1) { this.tx = this.jx + x * k; this.ty = this.jy + y * k; this.tz = this.jz + z * k; }
  }

  wings(dt) {
    const rig = this, { kind, index, face, weights, going, clock, act } = rig, { wings } = kind, p = (name) => rig.p(name), slow = 1 / Math.sqrt(rig.size), mood = kind.moods[rig.mood] ?? kind.moods.calm, loose = p('loose');
    if (index.crest !== undefined) hang(rig, index.crest, 0, 0, 0, -(face[10] + p('mane')) * wings.crest + 0.03 * Math.sin(clock * 2.1));

    // How far the wings are open: what the mood wants, a little for balance at a run, and what a move asks for.
    rig.held = ease(rig.held, act?.move.attack ? 0 : mood.wings ?? 0, 6, dt);
    const shake = 0.012 * Math.sin(clock * 1.7 * slow), open = clamp(p('wings') + rig.held * (1 - loose) + going * (weights[2] * wings.run[2] + weights[1] * wings.run[1] + weights[0] * wings.run[0]) + shake, 0, 1), flap = p('flap');
    rig.stroke = (rig.stroke + dt * wings.rate * slow) % 1;
    const w = TAU * rig.stroke, up = smooth(0.08, 0.8, open), out = smooth(0.12, 1, open), gather = Math.max(0, Math.cos(w)) * flap * 0.3, spread = out * (1 - gather), roll = mix(-wings.down * DEG, p('beat') + 0.1 + flap * wings.beat * Math.sin(w), up), sweep = mix(wings.tuck * DEG, p('sweep'), up);
    const bent = -Math.cos(w) * flap * 0.5 * up + (p('beat') > 0 ? 0 : p('beat') * 0.25);
    for (const { s, ids, fans, toes } of rig.arms) {
      const angle = rig.shift.map((a) => a * (1 - spread)), [arm, fore, hand] = ids;
      hang(rig, arm, s * sweep, s * roll, s * angle[0]); hang(rig, fore, 0, s * bent * 0.35, s * (angle[1] - angle[0])); hang(rig, hand, 0, s * bent * 0.65, s * (angle[2] - angle[1]));
      fans.forEach((f, i) => { if (f !== undefined) hang(rig, f, 0, i === 2 ? s * bent * 0.3 : 0, s * (rig.shifts[i] * (1 - spread) - (i < 3 ? angle[1] : angle[2]))); });
      // Toes: flat on the ground while the heel comes up, closed and curled in the air.
      const leg = rig.legs[s > 0 ? 0 : 1], air = Math.max(loose, leg.down ? 0 : 1 - smooth(0.4, 0.8, leg.w)), n = s > 0 ? 0 : 1, claws = p('claws');
      rig.curl[n] = ease(rig.curl[n], air * (1 - clamp(claws)), 24, dt);
      const curl = rig.curl[n];
      toes.forEach((t, i) => hang(rig, t, [0, 1, -1][i] * s * curl * kind.toes.wide * 0.75 * DEG, 0, 0, (leg.down ? leg.heel * (1 - loose) : 0) - curl * 0.75 + claws * 0.3 * loose));
    }
    // The tail: opens like a hand fan.
    const fan = clamp(p('fan') + (open > 0.3 ? (open - 0.3) * 0.9 : 0) + Math.max(0, face[11]) * 0.4), high = (face[11] * 0.3 + p('tail')) * 0.6 + 0.04 * Math.sin(clock * 1.3), shut = kind.fan.wide * 0.82 * DEG * (1 - fan);
    hang(rig, index.tailM, 0, 0, 0, -high); hang(rig, index.tailR, -shut, 0, 0, -high); hang(rig, index.tailL, shut, 0, 0, -high);
  }
}

export default {
  ...fourLegged,
  Rig: Bird,
  painted: true, // only its skin wears the coat: feathers have colours of their own, and open wings would make the coat a huge block
  fit: (kind, _traits, place) => { const { part, joints } = kind.legs.back, [x, , z] = joints.at(-1); return -place(part, [x, 0, z])[1]; },
  limbs(made) {
    const { kind, shape, bone, bones } = made, legs = fourLegged.limbs(made), { sides, base } = layout(kind, shape);
    for (const [side] of SIDES) {
      const { joints, fans } = sides[side];
      NAMES.forEach((name, i) => bone(name + side, i ? NAMES[i - 1] + side : 'chest', joints[i]));
      fans.forEach((at, i) => bone(`fan${i}${side}`, i < 3 ? `fore${side}` : `hand${side}`, at));
    }
    for (const name of ['tailR', 'tailM', 'tailL']) bone(name, 'hips', base);
    for (const { first, side, foot } of legs) for (let i = 0; i < 3; i++) bone(`toe${i}${side > 0 ? 'R' : 'L'}`, bones[first + 3].name, [foot[0], kind.toes.r[0] * 0.9, foot[2]]);
    return legs;
  },
  skin({ skin, kind, traits, shape, bones, index, legs }, level) {
    const { wings, fan, toes } = kind, random = rng(hash(traits.coat.seed, 31)), [farColour, farTip, nearColour, row0, row1, tailColour] = random.pick(wings.dress), barred = random() < 0.4, ragged = random();
    const k = shape.long('wings'), fat = shape.thick('wings'), { sides, base } = layout(kind, shape);
    const thin = 0.13, step = level + 1;
    for (const [side, s] of SIDES) {
      const { joints, fans, inner } = sides[side], fanBone = (i) => index.get(`fan${i}${side}`), up = [0, 1, 0];
      // u runs from 0 near the body over 2 at the wrist to 3 at the tip of the hand.
      const put = (u, { long, wide, colour, tip, lift = 0, ahead = 0, curl = 0, round = true, dark }) => {
        const i = Math.min(2, Math.max(0, Math.floor(u))), a = pickAt(wings.fans, Math.max(0, u)), way = dir(a, s), p = u < 0 ? fans[0].map((c, n) => mix(c, inner[n], -u)) : fans[i].map((c, n) => mix(c, fans[i + 1][n], u - i));
        feather(skin, { root: [p[0] - way[0] * ahead, p[1] + lift, p[2] - way[2] * ahead], way, up, long: long * k, wide: wide * fat, colour, tip, dark, bones: [fanBone(i), fanBone(u < 0 ? i : i + 1), u < 0 ? 0 : u - i], curl, thin, round, level });
      };
      const [near, far] = wings.count, row = (n, from, to, get) => { const m = Math.max(3, Math.ceil(n / (level === 2 ? 2 : 1))); for (let i = 0; i < m; i++) { const f = m > 1 ? i / (m - 1) : 0; put(mix(from, to, f), get(f, i, n / m)); } };
      // The long feathers of the hand, then those of the forearm, then two rows that cover their roots.
      row(far, 2.12, 3, (f, i, w) => ({ long: pickAt(wings.far, f * (wings.far.length - 1)), wide: wings.wide[1] * w, colour: farColour, tip: farTip, lift: 0.012 - 0.0025 * i / w, curl: wings.curl * (0.4 + f), round: !wings.pointed, dark: 0.5 }));
      row(near, -0.7, 2.02, (f, i, w) => ({ long: pickAt(wings.near, f * (wings.near.length - 1)), wide: wings.wide[0] * w, colour: nearColour, tip: barred ? farTip : nearColour, lift: 0.018 - 0.0006 * i, dark: 0.72 }));
      row(near + 2, -0.8, 2.95, (f, i, w) => ({ long: (0.52 - 0.12 * f) * pickAt(wings.near, f * (wings.near.length - 1)), wide: wings.wide[0] * w * (1 - 0.25 * f), colour: row0, lift: 0.036 - 0.0006 * i, ahead: 0.01 }));
      if (level < 2) row(near + 1, -0.9, 2.8, (f, i, w) => ({ long: (0.31 - 0.08 * f) * pickAt(wings.near, f * (wings.near.length - 1)), wide: wings.wide[0] * w * (1 - 0.3 * f), colour: row1, lift: 0.054 - 0.0006 * i, ahead: 0.025 }));
      // Plumes that hang over the tail when the wings are closed.
      if (wings.plumes) for (let i = 0; i < wings.plumes.count; i += step) put(-0.95 + i * 0.16, { long: wings.plumes.long * (1 - 0.1 * i) * (0.92 + 0.16 * ragged), wide: wings.plumes.wide * Math.sqrt(step), colour: farColour, tip: farTip, lift: 0.03 + 0.004 * i, curl: 0, round: false, dark: 0.5 });
      // The arm itself, and the skin between shoulder and wrist.
      const own = (n) => index.get(NAMES[n] + side), [a, b, c, d] = joints, r = wings.r * fat, bar = (points, flat) => skin.tube(points, { up, flat, kind: PLAIN, colour: row1, stretch: 1.6 + level });
      bar([{ p: a, r: r * 1.25, bone: own(0) }, { p: b, r, bone: own(0) }], 0.6); bar([{ p: add(b, dir(wings.open[1], s), -r), r: r * 0.3, bone: own(1) }, { p: b, r, bone: own(1) }, { p: c, r: r * 0.85, bone: own(1) }, { p: add(c, dir(wings.open[1], s), r), r: r * 0.2, bone: own(1) }], 0.6); bar([{ p: c, r: r * 0.85, bone: own(2) }, { p: d, r: r * 0.6, bone: own(2) }, { p: add(d, dir(wings.open[2], s), 0.07), r: 0, bone: own(2) }], 0.5);
    }
    // The tail.
    const n = Math.ceil(fan.count / (level === 2 ? 2 : 1)), thick = shape.thick('tail'), length = shape.long('tail');
    for (let i = 0; i < n; i++) {
      const f = n > 1 ? i / (n - 1) * 2 - 1 : 0, a = f * fan.wide, bend = [index.get('tailM'), index.get(f > 0 ? 'tailR' : 'tailL'), Math.abs(f)], way = [Math.sin(a * DEG), fan.drop, Math.cos(a * DEG)], root = [base[0] + f * 0.02, base[1] - 0.005 * Math.abs(f) * n, base[2]];
      feather(skin, { root, way, up: [f * 0.9, 1, 0], long: fan.long * length * (1 - 0.18 * f * f), wide: fan.r * thick * (fan.count / n), colour: tailColour, tip: barred ? farTip : tailColour, bones: [bend[0], bend[1], bend[2]], thin, level });
    }
    // Feathers over the rump, so that it isn't bare when the wings are open.
    const { back } = fan;
    if (back) for (let i = 0, m = Math.ceil(back.count / step); i < m; i++) {
      const f = i / (m - 1) * 2 - 1, root = shape.at('torso', [back.at[0] * f, back.at[1] - back.fall * f * f, back.at[2]]);
      feather(skin, { root, way: [f * 0.1, back.drop, 1], up: [f * 0.9, 1, 0.1], long: back.long * (1 - 0.25 * f * f), wide: back.r * back.count / m, colour: row0, tip: nearColour, dark: 0.55, bones: [index.get('hips'), index.get('tailM'), 0.25], thin, round: false, level });
    }
    // Toes with claws. The hind one belongs to the foot.
    for (const { first, side, foot } of legs) for (let i = 0; i < 4; i++) {
      const back = i === 3, a = [0, toes.wide, -toes.wide, 180][i] * DEG * side, own = back ? first + 3 : index.get(`toe${i}${side > 0 ? 'R' : 'L'}`), l = toes.long[back ? 1 : 0] * (i === 1 || i === 2 ? 0.86 : 1) * shape.thick('back'), [r0, r1] = toes.r, at = (t, y) => [foot[0] + Math.sin(a) * l * t, y, foot[2] - Math.cos(a) * l * t + (back ? 0.02 : 0)];
      skin.tube([{ p: at(-0.12, r0), r: r0 * 0.9, bone: own }, { p: at(0.35, r0 * 1.15), r: r0, bone: own }, { p: at(0.8, r1), r: r1, bone: own }], { kind: PLAIN, colour: toes.colour, stretch: 1.6 + 2 * level });
      if (level < 2) skin.tube([{ p: at(0.74, r1), r: r1 * 1.15, bone: own }, { p: at(0.95, r1 * 1.6), r: r1 * 0.8, bone: own }, { p: at(1 + toes.claw, 0.002), r: 0, bone: own }], { kind: PLAIN, colour: toes.claws ?? 6, stretch: 2 });
    }
  },

  coats({ coat, bones, index, face, legs }) {
    const path = ['neck', 'neck2', 'neck3', 'head'].map((n) => bones[index.get(n)].at), r = face.r, eye = face.eye, hip = bones[legs[0].first].at[1];
    // How far up the neck: 0 at its root, 3 at the head. And how far ahead of its middle.
    const along = (p) => {
      let best = 1e9, t = 0, front = 0;
      for (let i = 0; i < 3; i++) {
        const a = path[i], b = path[i + 1], y = b[1] - a[1], z = b[2] - a[2], f = clamp(((p.y - a[1]) * y + (p.z - a[2]) * z) / (y * y + z * z), i ? 0 : -1, i === 2 ? 2 : 1), dy = p.y - a[1] - f * y, dz = p.z - a[2] - f * z, d = p.x * p.x + dy * dy + dz * dz;
        if (d < best) { best = d; t = i + f; const l = Math.hypot(y, z); front = -(dz * y - dy * z) / l; }
      }
      return [t, front];
    }, reach = 0.15;
    const up = (from) => (p) => (along(p)[0] - from) * reach + 0.012 * p.slow, high = mix(0.9, 2.3, coat.high);
    return {
      hood: up(high), lores: (p) => Math.min(up(2.4)(p), eye[1] - 0.75 * r - p.y),
      bib: (p) => { const [t, front] = along(p); return Math.min((mix(0.9, 1.8, coat.low) - t) * reach, front + 0.01); },
      throat: (p) => { const [t, front] = along(p); return Math.min(front - 0.004, (t - 0.1) * reach, (2.75 - t) * reach); },
      nape: (p) => { const [t, front] = along(p); return Math.min(-front - 0.004, (t - 0.4) * reach); },
      ring: (p) => mix(0.022, 0.04, coat.wide) - Math.abs(along(p)[0] - high) * reach,
      rings: (p) => { const [t] = along(p), u = t * 2.2 + coat.many; return Math.min((0.22 - Math.abs(u - Math.floor(u) - 0.5)) * 0.07, (2.7 - t) * reach, (t - 0.3) * reach); },
      cap: (p) => Math.min(p.y - eye[1] - 0.62 * r - 0.35 * (p.z - eye[2]), (along(p)[0] - 2.6) * reach),
      flush: (p) => 1.45 * r - Math.hypot((Math.abs(p.x) - eye[0]) * 0.6, p.y - eye[1], p.z - eye[2]),
      breast: (p) => p.a - mix(0.02, 0.12, coat.wide) + 0.02 * p.slow - Math.max(0, along(p)[0] - 0.6) * reach,
      bare: up(0.62),
      // These stay below the neck: long trousers, large patches, a cloak over the shoulders.
      trousers: (p) => Math.min(hip * mix(0.98, 1.24, coat.low) - p.y + 0.03 * p.slow, (0.5 - along(p)[0]) * reach),
      dapple: (p) => Math.min((p.slow - mix(-0.15, 0.2, coat.many)) * 0.1, (0.55 - along(p)[0]) * reach),
      cloak: (p) => Math.min((mix(0.4, 0.55, coat.wide) - p.round + 0.05 * p.slow) * 0.5, (0.55 - along(p)[0]) * reach),
    };
  },
};

// Bone i in the space of its parent: turned in the plane of a wing, rolled, then swung around the upright axis, or pitched.
function hang(rig, i, swing, roll, plane, pitch = 0) {
  const { at, turn, bones } = rig, p = bones[i].parent, o = i * 9, q = p * 9, me = bones[i].at, up = bones[p].at;
  const ca = Math.cos(swing), sa = Math.sin(swing), cb = Math.cos(roll), sb = Math.sin(roll), cc = Math.cos(plane), sc = Math.sin(plane), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const a0 = cb * cc, a1 = -sb, a2 = cb * sc, a3 = sb * cc, a4 = cb, a5 = sb * sc, a6 = -sc, a8 = cc;
  // Pitch, then swing.
  const b0 = a0, b1 = a1, b2 = a2, b3 = cp * a3 - sp * a6, b4 = cp * a4, b5 = cp * a5 - sp * a8, b6 = sp * a3 + cp * a6, b7 = sp * a4, b8 = sp * a5 + cp * a8;
  const m0 = ca * b0 + sa * b6, m1 = ca * b1 + sa * b7, m2 = ca * b2 + sa * b8, m6 = ca * b6 - sa * b0, m7 = ca * b7 - sa * b1, m8 = ca * b8 - sa * b2;
  const x = me[0] - up[0], y = me[1] - up[1], z = me[2] - up[2];
  for (let r = 0; r < 3; r++) {
    const a = turn[q + r * 3], b = turn[q + r * 3 + 1], c = turn[q + r * 3 + 2];
    turn[o + r * 3] = a * m0 + b * b3 + c * m6; turn[o + r * 3 + 1] = a * m1 + b * b4 + c * m7; turn[o + r * 3 + 2] = a * m2 + b * b5 + c * m8;
    at[i * 3 + r] = at[p * 3 + r] + a * x + b * y + c * z;
  }
}

// The head keeps its own level, however the neck under it bends: its turns count from the chest, not from the neck.
const own = new Float64Array(9), jaw = new Float64Array(9), base = new Float64Array(9);
function level(rig) {
  const { turn, at, bones, index } = rig, h = index.head * 9, n = bones[index.head].parent * 9, j = index.jaw, c = index.chest * 9, k = index.neck * 9;
  const relative = (out, p, q) => { for (let r = 0; r < 3; r++) for (let s = 0; s < 3; s++) out[r * 3 + s] = turn[p + r] * turn[q + s] + turn[p + 3 + r] * turn[q + 3 + s] + turn[p + 6 + r] * turn[q + 6 + s]; };
  relative(own, n, h); relative(jaw, h, j * 9); relative(base, c, k);
  // Of the neck, only its turn to the side.
  const yaw = Math.atan2(-base[6], base[0]), cy = Math.cos(yaw), sy = Math.sin(yaw);
  const times = (o, a, m) => { for (let r = 0; r < 3; r++) for (let s = 0; s < 3; s++) turn[o + r * 3 + s] = a[r * 3] * m[s] + a[r * 3 + 1] * m[3 + s] + a[r * 3 + 2] * m[6 + s]; };
  for (let r = 0; r < 3; r++) { const x = turn[c + r * 3], y = turn[c + r * 3 + 1], z = turn[c + r * 3 + 2]; base[r * 3] = x * cy - z * sy; base[r * 3 + 1] = y; base[r * 3 + 2] = x * sy + z * cy; }
  times(h, base, own);
  for (let i = 0; i < 9; i++) base[i] = turn[h + i];
  times(j * 9, base, jaw);
  const a = bones[j].at, b = bones[index.head].at;
  for (let r = 0; r < 3; r++) at[j * 3 + r] = at[index.head * 3 + r] + base[r * 3] * (a[0] - b[0]) + base[r * 3 + 1] * (a[1] - b[1]) + base[r * 3 + 2] * (a[2] - b[2]);
}
