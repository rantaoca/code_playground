// Running away, for every kind. Distances and times are in tuning.json under "flee".
// - A kind with "flees" in its fight breaks off a fight once, badly hurt. It runs to a place you can reach, leaves a trail, and
//   waits there out of breath until you find it.
// - A shy one ("shy" in its fight) runs from every fight, and as soon as it knows of you (behave/deer.js). It settles down again
//   further on, never far from where it was born, so it is never gone for good. Bait of its own food is what holds it.
// - One that dives ("dives" in its file) makes for the nearest deep water and swims off under it, from pool to pool. On land between
//   them it leaps, and it settles in another pool. Under water nothing corners it.
//   me.state.flee    { stage: 'run' or 'spent', t, to }, while it runs and waits
//   me.state.trail   x, z and yaw of each print, one after the other, until you have found it. src/animals/trail.js paints it
//   me.state.fled    it has run once
import { clamp, span, turnTo } from '../lib/math.js';
import { follow, forget, Way } from './way.js';

const round = (x, n) => Math.round(x * n) / n;
const print = (state, { x, z, yaw }) => state.trail.push(round(x, 100), round(z, 100), round(yaw, 100));

export function startFlee(me) { forget(me); me.plan = null; me.low = null; me.state.fled = true; me.state.flee = { stage: 'run', t: 0, from: { x: me.at.x, z: me.at.z } }; me.state.trail = []; me.state.age = 0; }

// It isn't running or waiting any more, and there is nothing left to follow.
export function calmDown(me) { me.panting = false; me.plan = null; delete me.state.flee; delete me.state.trail; me.face(null); }

// Leads an animal that has run away, for one step. False if it hasn't.
/** @param {any} me @param {any} how */
export function flee(me, { you, mover, random, dt, tuning, health = 1, shy = false, dives = false, say = () => {} }) {
  const { state, at } = me, now = state.flee, { far, tired, print: apart, found, shy: { from: [near, most], home, least, keeps } } = tuning.flee;
  if (!now) { // Where a shy one has settled, its trail stays for a while.
    if (state.trail && ((state.age = (state.age ?? 0) + dt) > keeps || span(you.x - at.x, you.z - at.z) < found)) delete state.trail;
    return false;
  }
  now.t += dt;
  const pace = now.t < 1.2 && me.paces.bolt ? 'bolt' : 'run'; // it whirls around first
  if (now.stage === 'run') {
    const { trail } = state, n = trail.length;
    if (!n || span(at.x - trail[n - 3], at.z - trail[n - 2]) > apart) print(state, at);
    // Cornered: you stand in its way, or there is no way.
    const dx = you.x - at.x, dz = you.z - at.z, close = span(dx, dz);
    if (shy && !dives && !you.animal && close < 2.6 * Math.max(1, me.size) && now.t > 1.4 && (now.shut || Math.abs(turnTo(at.yaw, Math.atan2(-dx, -dz))) < 0.7) && !(state.kicked > 0)) { state.kicked = 8; say('cornered'); if (me.fighting) return true; }
    state.kicked = Math.max(0, (state.kicked ?? 0) - dt);
    if (dives) {
      const deep = me.deep > 0.9; me.low = deep ? 'under' : null;
      if (!now.in) { // first into the nearest water that isn't on your side
        now.hole ??= mover.dives(at.x, at.z, 0, 18).sort((a, b) => a.far - b.far + (span(b.x - you.x, b.z - you.z) - span(a.x - you.x, a.z - you.z)) * 0.7)[0] ?? null;
        if (deep || !now.hole || now.t > 5) { now.in = true; now.from = { x: at.x, z: at.z }; } else me.go(now.hole.x, now.hole.z, now.t < 0.8 ? 'bolt' : 'run', { on: true });
        return true;
      }
    }
    if (!now.to) { // looks for a place to hide, one try at a time, and runs away from you in the meantime
      if (!me.plan) {
        const n = now.tries = (now.tries ?? -1) + 1, away = Math.atan2(at.x - you.x, at.z - you.z), w = away + (n % 2 ? 1 : -1) * Math.min(Math.PI, n * (shy ? 0.1 : 0.16)) + (random() - 0.5) * 0.3, short = n > 40 ? 0.35 : n > 20 ? 0.6 : 0.92 - 0.02 * n;
        const r = shy ? (near + (most - near) * random()) * Math.max(0.4, 1 - n * 0.012) : far * short, born = state.born ?? state.home; let x = now.from.x + Math.sin(w) * r, z = now.from.z + Math.cos(w) * r;
        if (dives) { const hole = mover.dives(x, z, 0, 14)[0]; if (hole) ({ x, z } = hole); else if (n <= 80) return true; } // into another pool
        if (n > 80) now.to = { x: at.x, z: at.z }; // nowhere to go: it stays and pants
        else if (mover.free(x, z, 0.9) && !(shy && span(x - born.x, z - born.z) > home)) me.plan = new Way(mover.free, at, { x, z }, { room: 0.45 * Math.min(1, me.size), most: shy ? 2600 : 1500 });
      } else if (me.plan.work(120)) {
        if (me.plan.points && me.plan.long < (shy ? Math.max(most, 1.3 * near) : far) * 1.5 && !(shy && now.tries < 30 && meets(me.plan, you, at))) { now.to = me.plan.to; forget(me); }
        me.plan = null;
      }
      if (now.t < dt * 1.5 || (now.t % 0.3) < dt) {
        const w = Math.atan2(at.x - you.x, at.z - you.z); now.shut = true;
        for (const turn of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8]) { const x = at.x + Math.sin(w + turn) * 5, z = at.z + Math.cos(w + turn) * 5; if (mover.free(x, z, 0.5)) { me.go(x, z, pace, { on: true }); now.shut = false; break; } }
      }
      return true;
    }
    const fast = me.paces.run.speed * Math.sqrt(me.size) * (tired + (1 - tired) * clamp(health)), left = follow(me, mover, now.to, { pace, speed: shy ? Math.max(least, fast) : fast }, dt);
    if (left === null || (left !== 'none' && left > 0.8 && now.t < 40)) return true;
    // What dives doesn't stop at the edge: it swims on into the deep part.
    if (dives && (me.deep < 1.1 || me.deep * me.size < 1) && now.t < 40) { const [hole] = mover.dives(at.x, at.z, 0, 14); if (hole && hole.far > 0.25) { me.go(hole.x, hole.z, pace, { on: true }); return true; } }
    me.stop(); forget(me);
    // You are still on its heels: a shy one runs on.
    if (shy && now.t < 30 && span(you.x - at.x, you.z - at.z) < 20) { Object.assign(now, { from: { x: at.x, z: at.z }, tries: undefined, to: null }); return true; }
    // Here it stays. A shy one listens for you, then goes about its day.
    print(state, at);
    state.home = { x: at.x, z: at.z };
    if (shy) { delete state.flee; if (dives) me.low = 'lurk'; Object.assign(state, { doing: 'settle', left: 5, heed: 0 }); say('changed'); return true; }
    // Out of breath, facing the way it came.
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

// Does this way lead past you?
function meets({ points }, you, at) {
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1], q = points[i], dx = q.x - p.x, dz = q.z - p.z, t = clamp(((you.x - p.x) * dx + (you.z - p.z) * dz) / (dx * dx + dz * dz || 1)), far = span(p.x + dx * t - you.x, p.z + dz * t - you.z);
    if (far < Math.min(4.5, 0.8 * span(at.x - you.x, at.z - you.z))) return true;
  }
  return false;
}
