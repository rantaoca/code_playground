// Flying, for whatever has wings (plans/bird.js). One flight is one smooth curve from where a bird stands to where it lands: it
// turns, crouches, leaps, climbs with heavy beats, beats and glides by turns, sinks, brakes with wide wings, and comes to a stop in
// the very step in which its feet touch the ground. So it neither slides nor floats, whatever its size.
//   takeOff(me, { x, z }, { high, speed, bow }) puts it on its way. bow bends the curve: 0 is straight, 1 a wide arc to its left
//   fly(me, dt)                                 one step of it. False once it stands again
// Its place in the air is up, metres above the ground. The flight itself is me.flight: a save only knows where it will land.
import { clamp, mix, span, turnTo } from '../lib/math.js';

const TURNS = 3, LEAP = 0.3, SAMPLES = 24; // radians per second on the ground, and seconds from the crouch until its feet let go
const soft = (u) => u * u * (3 - 2 * u), ramp = (u) => u * u * u - u ** 4 / 2; // from 0 to 1 without a jerk, and how far that takes you
const TOUCH = 0.6; // the share of "land" at which the feet are down

/** @param {number[][]} points @param {number} u */
const curve = ([a, b, c, d], u) => { const v = 1 - u, k = [v * v * v, 3 * v * v * u, 3 * v * u * u, u * u * u]; return [0, 1].map((i) => a[i] * k[0] + b[i] * k[1] + c[i] * k[2] + d[i] * k[3]); };

export function takeOff(me, to, { high = 3, speed = 8, bow = 0, move = 'land' } = {}) {
  const { at, size } = me, slow = Math.sqrt(size), from = [at.x, at.z], goal = [to.x, to.z], straight = Math.atan2(at.x - to.x, at.z - to.z), far = span(to.x - at.x, to.z - at.z), aim = (w, l) => [-Math.sin(w) * l, -Math.cos(w) * l];
  const out = straight + bow * 0.9, back = straight - bow * 0.9, a = aim(out, far * 0.36), b = aim(back, far * 0.36), points = [from, [from[0] + a[0], from[1] + a[1]], [goal[0] - b[0], goal[1] - b[1]], goal];
  // How far along the curve each of its samples is.
  const marks = [0]; for (let i = 1, old = from; i <= SAMPLES; i++) { const p = curve(points, i / SAMPLES); marks.push(marks[i - 1] + span(p[0] - old[0], p[1] - old[1])); old = p; }
  const long = marks[SAMPLES], gain = 1.1 * slow, brake = 1.5 * slow, fast = Math.min(speed * slow, long / ((gain + brake) / 2)), cruise = (long - fast * (gain + brake) / 2) / fast;
  const turns = Math.abs(turnTo(at.yaw, out)) / TURNS * slow, lift = LEAP * slow, air = gain + cruise + brake, up = Math.min(air * 0.45, Math.max(slow, high / 3.2)), down = Math.min(air * 0.55, Math.max(1.3 * slow, high / 2.4));
  me.stop(); me.face?.(null); at.over = 'air';
  me.flight = { points, marks, long, gain, brake, fast, cruise, turns, lift, air, up, down, high: Math.min(high, 3.4 * up), t: -turns, yaw: at.yaw, out, from: me.ground(at.x, at.z), to: { x: to.x, z: to.z, y: me.ground(to.x, to.z), yaw: back }, move, doing: '', beat: 0 };
  return me.flight;
}

// How long it is from now until it stands again.
export const airtime = ({ lift, air, t }) => lift + air - t;

/** @param {any} me @param {number} dt @param {(what: string) => void} say */
export function fly(me, dt, say = () => {}) {
  const { at, flight: f, size } = me, slow = Math.sqrt(size), play = (name, how) => { if (f.doing !== name) { f.doing = name; me.play(name, how); } };
  f.t += dt;
  if (f.t < 0) { at.speed = 0; const old = at.yaw; at.yaw = f.yaw + turnTo(f.yaw, f.out) * soft(clamp(1 + f.t / f.turns)); at.turn = (at.yaw - old) / dt; return true; }
  const t = f.t - f.lift; // since it left the ground
  if (t < 0) { play('takeoff', { seconds: 1.1 * slow }); at.speed = at.turn = 0; at.yaw = f.out; return true; }
  const left = f.air - t, { gain, brake, fast, long, marks } = f;
  if (left <= 0) { Object.assign(at, { x: f.to.x, z: f.to.z, yaw: f.to.yaw, up: 0, speed: 0, turn: 0, over: me.entry?.kind.over ?? 'land' }); me.flight = null; say('lands'); return false; }
  const s = t < gain ? fast * gain * ramp(t / gain) : left < brake ? long - fast * brake * ramp(left / brake) : fast * (gain / 2 + t - gain);
  at.speed = fast * (t < gain ? soft(t / gain) : left < brake ? soft(left / brake) : 1);
  let i = 0; while (i < SAMPLES - 1 && marks[i + 1] < s) i++;
  const u = (i + clamp((s - marks[i]) / (marks[i + 1] - marks[i] || 1))) / SAMPLES, [x, z] = curve(f.points, u), [px, pz] = curve(f.points, Math.max(0, u - 0.004)), [qx, qz] = curve(f.points, Math.min(1, u + 0.004)), old = at.yaw;
  at.yaw += turnTo(at.yaw, Math.atan2(px - qx, pz - qz)); at.turn = (at.yaw - old) / dt; at.x = x; at.z = z;
  // Its height above the line from where it left to where it lands, but always clear of the land below.
  const climb = 1 - (1 - clamp(t / f.up)) ** 2, h = f.high * Math.min(climb, 1) * (left < f.down ? soft(clamp(left / f.down)) : 1);
  at.up = Math.max(mix(f.from, f.to.y, soft(s / long)) + h - me.ground(x, z), h * 0.6);
  // What its wings do.
  const brakes = 1.3 * TOUCH * slow;
  if (left < brakes) play(f.move, { seconds: 1.3 * slow }); else if (t > 0.8 * slow) { const sinks = left < f.down + 0.5, rests = f.up < t && (t - f.up) % 4.2 > 2.4; play(sinks || rests ? 'glide' : 'fly'); }
  if (f.doing === 'fly' || f.doing === 'takeoff') { f.beat += dt * (me.entry?.kind.wings.rate ?? 1.7) / slow; if (f.beat > 1) { f.beat -= 1; say('flap'); } }
  return true;
}
