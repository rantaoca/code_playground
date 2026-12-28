// The motion of a turtle. Its flippers lie out to the sides instead of standing under it, so they get their own way of
// bending. On land it hauls itself along: both front flippers reach, pull and rest, and the body surges with the pull. A
// pose's `tuck` draws head and flippers into the shell (below 0 it stretches its neck out), and `swim` lets the front
// flippers beat like wings while the back ones steer. The feet still belong to rig.js: a flipper on the ground stays put.
import { clamp, mix, smooth, span, TAU, turnTo } from '../../lib/math.js';
import { plates } from '../plates.js';
import fourLegged, { FourLegged } from './four-legged.js';

const HIP = 0.55; // its strides are those of legs this long
const CALM = [0.95, 0.75, 0.5]; // how much the body rests between pulls in each gait, 1 is a full stop

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], along = (a, d, l) => [a[0] + d[0] * l, a[1] + d[1] * l, a[2] + d[2] * l];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = span(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const yawed = ([x, y, z], w) => { const c = Math.cos(w), s = Math.sin(w); return [c * x + s * z, y, c * z - s * x]; };
// Which way a bone points and which way its flat side faces, as rows: across, along, out.
const frame = (dir, up) => { const x = unit(cross(dir, up)); return [x, dir, cross(x, dir)]; };
const heading = (d) => Math.atan2(d[0], d[2]), height = (d) => Math.atan2(d[1], span(d[0], d[2]));
const aimed = (yaw, up) => [Math.sin(yaw) * Math.cos(up), Math.sin(up), Math.cos(yaw) * Math.cos(up)];

class Shelled extends FourLegged {
  static poses = ['tuck', 'swim'];

  constructor(animal, kind, size) {
    super(animal, kind, size);
    this.hip = HIP;
    this.beat = 0; // of its flippers in the water
    this.flippers = this.legs.map((leg) => {
      const [s, e, w, t] = leg.joints, reach = sub(t, s), blade = unit(sub(t, w)), line = unit(sub(w, s)), elbow = sub(e, s), k = dot(elbow, line);
      return {
        rests: [[s, e], [e, w], [w, t], [w, t]].map(([a, b]) => frame(unit(sub(b, a)), [0, 1, 0])), yaw: heading(reach), up: height(reach), bladeYaw: heading(blade), bladeUp: height(blade), elbow: unit(along(elbow, line, -k)), heel: sub(t, leg.foot),
        // Folded away under the shell.
        inside: leg.front ? [s[0] * 0.5, s[1] * 0.8, s[2] * 0.45] : [s[0] * 0.5, s[1] * 0.8, s[2] * 0.5], folded: leg.front ? [s[0] * 1.02, 0.055, 0.2] : [s[0] * 1.05, 0.05, s[2] * 1.02],
      };
    });
  }

  body(at, dt) { this.haul(at, dt); super.body(at, dt); this.fold(); }

  // Ahead of the body.
  haul(at, dt) {
    const rig = this, { size, legs, phase, weights } = rig, swim = rig.p('swim'), v = Math.abs(at.speed), h = HIP * size, sin = Math.sin(rig.yaw), cos = Math.cos(rig.yaw);
    rig.going *= 1 - swim;
    rig.beat += dt * (0.42 + Math.min(0.75, v * 0.3 / Math.sqrt(size))) / Math.sqrt(size);
    // It moves while it pulls and rests while the flippers reach forward.
    const stride = 2.3 * h * Math.pow(v / Math.sqrt(9.81 * h), 0.6), rest = weights[0] * CALM[0] + weights[1] * CALM[1] + weights[2] * CALM[2], surge = -Math.cos(TAU * (phase - 0.04)) * stride / TAU * rest * rig.going * Math.sign(at.speed);
    rig.x -= sin * surge; rig.z -= cos * surge;
    // A flipper that falls too far behind lets go before it would drag.
    for (const leg of legs) {
      const [x, , z] = leg.joints[0], sx = rig.x + (cos * x + sin * z) * size, sz = rig.z + (cos * z - sin * x) * size;
      if (leg.down && span(leg.x - sx, leg.z - sz) > leg.all * 0.93 * size) Object.assign(leg, { down: false, w: 0, x0: leg.x, y0: leg.y, z0: leg.z, yaw0: leg.yaw, heel0: 0 });
    }
  }

  // Once every bone has its place: the flippers, and what goes into the shell.
  fold() {
    const rig = this, { at, turn, bones, index, size, legs } = rig, p = (name) => rig.p(name), tuck = clamp(p('tuck'), 0, 1), out = Math.max(0, -p('tuck')), swim = clamp(p('swim')), loose = Math.max(p('loose') * (1 - swim), 0);
    const b = index.body, q = b * 9, way = (d) => [0, 1, 2].map((r) => turn[q + r * 3] * d[0] + turn[q + r * 3 + 1] * d[1] + turn[q + r * 3 + 2] * d[2]), spot = (x) => along([at[b * 3], at[b * 3 + 1], at[b * 3 + 2]], way(sub(x, bones[b].at)), 1);
    const set = (i, place, now, rest) => { for (let r = 0; r < 3; r++) { at[i * 3 + r] = place[r]; for (let c = 0; c < 3; c++) turn[i * 9 + r * 3 + c] = now[0][r] * rest[0][c] + now[1][r] * rest[1][c] + now[2][r] * rest[2][c]; } };
    const up = way([0, 1, 0]), ahead = way([0, 0, -1]);

    // The head slides in and out along the shell.
    const head = bones[index.head].at, slide = tuck * head[2] + out * 0.27, sink = tuck * (0.25 - head[1]) + out * 0.02;
    for (const i of [index.neck, index.head, index.jaw]) for (let r = 0; r < 3; r++) at[i * 3 + r] += ahead[r] * slide * (i === index.neck ? 0.6 : 1) + up[r] * sink;

    const dx0 = Math.cos(rig.yaw), dx1 = Math.sin(rig.yaw);
    legs.forEach((leg, i) => {
      const me = rig.flippers[i], [s0, , , t0] = leg.joints, { a, b: b2, c, side, front } = leg, dx = leg.x - rig.x, dz = leg.z - rig.z;
      // Where the ground holds it, as rig.js has it.
      const foot = [(dx0 * dx - dx1 * dz) / size, (leg.y - rig.y) / size, (dx1 * dx + dx0 * dz) / size], spin = turnTo(rig.yaw, leg.yaw);
      const flat = foot[0] * Math.tan(rig.bank) - foot[2] * Math.tan(rig.slope); foot[1] = clamp(foot[1], flat - 0.12, flat + 0.14); // over a step in the rock it hangs or folds a little, it never points up
      const flight = leg.down ? 0 : Math.sin(Math.PI * leg.w), paw = front && side > 0 ? p('paw') : 0, high = front ? p('front') : 0;
      foot[1] += high + paw * 0.4; foot[2] -= high * 0.4 + paw * 0.16 + (paw ? p('scrape') * 0.16 : 0); foot[0] += side * (high * 0.15 + paw * 0.1);
      const lie = unit([-Math.sin(rig.bank) , 1, Math.sin(rig.slope)]), blade0 = me.rests[3][1], tilt = (d) => unit(sub(d, [0, dot(d, lie) - d[1], 0]));
      let bladeUp = blend(lie, up, Math.min(1, flight * 0.5 + high * 3 + paw)), tip = tilt(yawed(blade0, spin));
      let now = frame(tip, bladeUp), rest = me.rests[3], turned = (d) => { const u = [dot(d, rest[0]), dot(d, rest[1]), dot(d, rest[2])]; return along(along(along([0, 0, 0], now[0], u[0]), now[1], u[1]), now[2], u[2]); };
      let t = along(foot, turned(me.heel), 1);
      if (loose) t = blend(t, spot([t0[0] * 1.02, t0[1], t0[2] + (front ? 0.08 : 0.03)]), loose);
      let s = spot(blend(along(s0, [0, 0, clamp((t[2] - t0[2]) * 0.22, -0.07, 0.07)], 1), me.inside, tuck)), free = Math.max(tuck, swim, loose * 0.5, Math.min(1, high * 4 + paw));
      if (tuck) t = along(blend(t, spot(me.folded), tuck), up, 0.09 * Math.sin(Math.PI * tuck));

      // Bends towards the ground or the fold: the blade follows the arm, and the elbow takes up the rest.
      const reach = sub(t, s), turning = clamp(turnTo(me.yaw, heading(reach)), -1.9, 1.9), rising = height(reach) - me.up;
      let dir = aimed(me.bladeYaw + turning * 0.55, clamp(me.bladeUp + rising * 0.9 + flight * -0.12, -1.2, 1.3)), pole = yawed(me.elbow, turning), w;
      if (tuck) pole = blend(pole, along(ahead, way([side, 0, 0]), 0.4), tuck);
      w = along(t, dir, -c);
      if (swim) {
        // Wings: the arm leads, the blade follows a little later and twists, so it pushes water back on the way down.
        const beat = rig.beat * TAU, flap = front ? 0.1 + 0.62 * Math.sin(beat + 0.22 * Math.sin(beat)) : -0.06 + 0.16 * Math.sin(beat - 1.4), late = front ? 0.04 + 0.86 * Math.sin(beat - 0.75) : -0.08 + 0.3 * Math.sin(beat - 2.1);
        const sweep = front ? 0.12 - 0.3 * Math.cos(beat) : -0.95, wing = (up2, back) => way([side * Math.cos(up2) * Math.cos(back), Math.sin(up2), -Math.sin(back) * Math.cos(up2)]), twist = front ? -0.6 * Math.cos(beat - 0.3) : 0;
        const s2 = spot(s0), w2 = along(s2, wing(flap, sweep), (a + b2) * 0.965), d2 = wing(late, sweep - (front ? 0.62 : 0.1));
        s = blend(s, s2, swim); w = blend(w, w2, swim); dir = unit(blend(dir, d2, swim)); t = blend(t, along(w2, d2, c), swim); pole = blend(pole, way([side * 0.2, 0.15, -1]), swim);
        const face = way([-side * Math.sin(flap), Math.cos(flap), 0]);
        bladeUp = unit(blend(bladeUp, along([face[0] * Math.cos(twist), face[1] * Math.cos(twist), face[2] * Math.cos(twist)], ahead, Math.sin(twist)), swim));
      }
      const least = Math.abs(a - b2) + 0.01, most = (a + b2) * 0.998;
      for (let k = 0; k < 6; k++) { const d = sub(w, s), l = span(d[0], d[1], d[2]) || 1e-6; if (l > most || l < least) w = along(s, d, clamp(l, least, most) / l); w = along(t, unit(sub(w, t)), c); }
      const line = sub(w, s), l = clamp(span(line[0], line[1], line[2]), least, most), n = unit(line), x = (a * a - b2 * b2 + l * l) / (2 * l), bend = unit(along(pole, n, -dot(pole, n))), e = along(along(s, n, x), bend, Math.sqrt(Math.max(0, a * a - x * x)));
      const arm = unit(blend(up, bladeUp, 0.35)), first = leg.first, d3 = unit(sub(t, w));
      set(first, s, frame(unit(sub(e, s)), arm), me.rests[0]); set(first + 1, e, frame(unit(sub(w, e)), unit(blend(up, bladeUp, 0.7))), me.rests[1]); set(first + 2, w, frame(d3, bladeUp), me.rests[2]);
      set(first + 3, t, free > 0 ? frame(unit(blend(tip, d3, smooth(0, 0.6, free))), bladeUp) : now, me.rests[3]);
      leg.bend = Math.acos(clamp((a * a + l * l - b2 * b2) / (2 * a * l), -1, 1));
    });
  }
}

export default {
  ...fourLegged,
  Rig: Shelled,
  // Its flippers lie flat, so none has to become longer: it only rests on the ground.
  fit: (kind, _traits, place) => { const { part, joints } = kind.legs.front, tip = joints.at(-1); return -place(part, [tip[0], 0, tip[2]])[1]; },
  coats: plates,
};
