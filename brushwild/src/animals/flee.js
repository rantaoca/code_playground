// Breaking off a fight: the animal runs to a place you can reach, leaves a trail, and waits there until you find it. For
// every kind that has "flees" in its fight. Distances and times are in tuning.json under "flee".
//   me.state.flee    { stage: 'run' or 'spent', t, to }, while it runs and waits
//   me.state.trail   x, z and yaw of each print, one after the other, until you have found it. src/animals/trail.js paints it
//   me.state.fled    it has run once, and never does again
import { clamp, span } from '../lib/math.js';
import { follow, forget, Way } from './way.js';

const round = (x, n) => Math.round(x * n) / n;

export function startFlee(me) { forget(me); me.state.fled = true; me.state.flee = { stage: 'run', t: 0, from: { x: me.at.x, z: me.at.z } }; me.state.trail = []; }

// It isn't running or waiting any more, and there is nothing left to follow.
export function calmDown(me) { me.panting = false; me.plan = null; delete me.state.flee; delete me.state.trail; me.face(null); }

// Leads an animal that has run away, for one step. False if it hasn't.
/** @param {any} me @param {any} how */
export function flee(me, { you, mover, random, dt, tuning, health = 1, say = () => {} }) {
  const { state, at } = me, now = state.flee;
  if (!now) return false;
  const { far, tired, print, found } = tuning.flee;
  now.t += dt;
  if (now.stage === 'run') {
    const { trail } = state, n = trail.length;
    if (!n || span(at.x - trail[n - 3], at.z - trail[n - 2]) > print) trail.push(round(at.x, 100), round(at.z, 100), round(at.yaw, 100));
    if (!now.to) { // looks for a place to hide, one try at a time, and runs away from you in the meantime
      if (!me.plan) {
        const n = now.tries = (now.tries ?? -1) + 1, away = Math.atan2(at.x - you.x, at.z - you.z), w = away + (n % 2 ? 1 : -1) * Math.min(Math.PI, n * 0.16) + (random() - 0.5) * 0.3, r = far * (n > 40 ? 0.35 : n > 20 ? 0.6 : 0.92 - 0.02 * n), x = now.from.x + Math.sin(w) * r, z = now.from.z + Math.cos(w) * r;
        if (n > 80) now.to = { x: at.x, z: at.z }; // nowhere to go: it stays and pants
        else if (mover.free(x, z, 0.9)) me.plan = new Way(mover.free, at, { x, z }, { room: 0.45 * Math.min(1, me.size), most: 1500 });
      } else if (me.plan.work(120)) {
        if (me.plan.points && me.plan.long < far * 1.5) { now.to = me.plan.to; forget(me); }
        me.plan = null;
      }
      if (now.t < dt * 1.5 || (now.t % 0.3) < dt) {
        const w = Math.atan2(at.x - you.x, at.z - you.z);
        for (const turn of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8]) { const x = at.x + Math.sin(w + turn) * 5, z = at.z + Math.cos(w + turn) * 5; if (mover.free(x, z, 0.5)) { me.go(x, z, 'run', { on: true }); break; } }
      }
      return true;
    }
    const left = follow(me, mover, now.to, { pace: 'run', speed: me.paces.run.speed * Math.sqrt(me.size) * (tired + (1 - tired) * clamp(health)) }, dt);
    if (left === null || (left !== 'none' && left > 0.8 && now.t < 40)) return true;
    // Here it stays: out of breath, facing the way it came.
    me.stop(); forget(me);
    state.trail.push(round(at.x, 100), round(at.z, 100), round(at.yaw, 100));
    state.home = { x: at.x, z: at.z };
    me.state.flee = { stage: 'spent', t: 0, yaw: Math.atan2(at.x - now.from.x, at.z - now.from.z) };
    say('changed');
    return true;
  }
  // Out of breath. It only gets up when you are there.
  me.face(now.yaw);
  if (!me.panting) { me.panting = true; me.play('pant', { seconds: 0.8 }); }
  if (span(you.x - at.x, you.z - at.z) > found) return true;
  calmDown(me);
  me.play('notice');
  // Cornered, it soon fights again.
  Object.assign(state, { doing: 'watch', left: 2.2, bored: 0, temper: 0.5, chased: 0 });
  say('found');
  return true;
}
