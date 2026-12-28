// How a deer spends its day: it grazes, looks around, drinks at a stream, and sleeps where leaves hide it. All the while it
// listens. It notices you sooner if you run, later if you stand still or leaves hide you. Then it always does the same, so you
// can read it: it lifts its head, turns its ears and looks at you. Stand still far enough away, and it calms down. Come closer,
// and it bounds off (see flee.js). It never fights unless it is cornered or baited.
// Everything it has to remember is plain data in me.state:
//   heed      0 to 1, how much it has seen and heard of you so far
//   wary      for so many seconds it takes less to alarm it
import { clamp, mix, smooth, span, turnTo } from '../../lib/math.js';

const SIGHT = 17, BEHIND = 11, FLIGHT = 7.5, LISTENS = [0.55, 1.3]; // metres, and seconds it looks at you before it runs: close by and further away

export default function deer(me, { you, mover, random, dt, scare }) {
  const { state, at } = me, { home, roam } = state, { zones } = mover.island;
  state.left -= dt; state.wary = Math.max(0, (state.wary ?? 0) - dt);
  const start = (doing, seconds) => { state.doing = doing; state.left = seconds; };
  const wander = (x, z, reach, pace, good = null) => {
    let best = null, most = -1e9;
    for (let i = 0; i < 14; i++) {
      const w = random() * Math.PI * 2, r = reach * Math.sqrt(random()), px = x + Math.cos(w) * r, pz = z + Math.sin(w) * r;
      if (span(px - at.x, pz - at.z) < 2 || !mover.free(px, pz, 0.7)) continue;
      const score = good ? good(px, pz) : 1; if (score > most) { best = { x: px, z: pz }; most = score; if (!good) break; }
    }
    if (best) me.go(best.x, best.z, pace);
    return Boolean(best);
  };

  // --- You ---
  const dx = you ? you.x - at.x : 0, dz = you ? you.z - at.z : 0, far = you ? span(dx, dz) : 1e9, asleep = state.doing === 'sleep', content = me.baited;
  const ahead = Math.abs(turnTo(at.yaw, Math.atan2(-dx, -dz))), speed = you?.speed ?? 0, still = speed < 0.4;
  // How far away it notices you: ahead of it or behind, moving or not, in the open or in the leaves.
  const range = far > 30 ? 0 : (ahead < 1.9 ? SIGHT * (still ? 0.62 : speed > 4 ? 1.15 : 1) : BEHIND * (still ? 0.5 : speed > 4 ? 1.5 : 1)) * (1 - 0.35 * zones.hidden(you.x, you.z)) * (asleep ? 0.5 : state.doing === 'graze' ? 0.85 : 1) * (state.wary ? 1.15 : 1);
  if (content) state.heed = 0; else state.heed = clamp((state.heed ?? 0) + (far < range ? 1.6 + 5 * (1 - far / range) : -0.25) * dt);
  const eyes = () => me.watch({ x: you.x, y: you.y + 1.5, z: you.z });

  if (state.doing === 'alert') {
    eyes(); me.stop();
    if (state.left < 4.6) me.face(Math.atan2(at.x - you.x, at.z - you.z)); // first the head, then the whole body
    const waited = 5.4 - state.left, closer = state.near - far;
    if (waited > mix(LISTENS[0], LISTENS[1], smooth(3, 9, far)) && (far < FLIGHT * (still ? 0.75 : 1) || (!still && (closer > 0.6 || far < SIGHT * 0.8)) || (waited < 2 && closer > 1.5))) { me.watch(null); me.play('flee'); scare(); return; }
    if (state.left > 0 || far < FLIGHT * 0.75) return;
    // Nothing has moved: it was only the wind.
    me.watch(null); me.face(null); me.mood('calm'); state.heed = 0; state.wary = 20; me.play(random() < 0.5 ? 'shake' : 'look'); start('stand', 3.5);
    return;
  }
  if (state.heed >= 1 && state.doing !== 'settle') { me.stop(); me.face(null); eyes(); me.play('notice'); state.near = far; start('alert', 5.4); scare('notice'); return; }

  // --- Its day ---
  if (state.doing === 'settle') { // It has just stopped running, and looks back.
    me.stop(); if (state.left > 4.9) me.face(at.yaw + Math.PI * (random() < 0.5 ? 0.8 : -0.8));
    if (!me.rig.act && state.left > 0.8) me.play(state.left > 3 ? 'pant' : 'look', state.left > 3 ? { seconds: 1 } : { seconds: 2.2 });
    if (me.rig.act?.name === 'pant' && state.left < 2.6) me.rig.rest(0.3);
    if (state.left < 0) { me.face(null); state.wary = 30; start('stand', 1); }
    return;
  }
  if (state.doing === 'walk') { if (me.left < 0.6 || state.left < 0) { me.stop(); start('stand', 0.6 + random()); } return; }
  if (state.doing === 'drinks') {
    const at0 = state.water; if (!at0 || state.left < 0) { me.face(null); me.rig.rest(0.4); start('stand', 1.5); return; }
    if (me.want) { if (me.left < 0.5) { me.stop(); me.face(Math.atan2(at.x - at0.x, at.z - at0.z)); state.left = 11; } return; }
    if (!me.rig.act && state.left < 10) me.play('drink');
    return;
  }
  if (state.left > 0) return;
  if (['graze', 'sleep'].includes(state.doing)) me.rig.rest(0.4);
  // What next? It mostly eats.
  const pick = random();
  if (state.doing === 'stand' && pick < 0.45) { me.play('eat'); start('graze', 5 + random() * 8); }
  else if (pick < 0.55) { me.play('look'); start('stand', 4); }
  else if (pick < 0.6) { me.play('shake'); start('stand', 2); }
  else if (pick < 0.66 && far > 25 && zones.hidden(at.x, at.z) > 0.3) { me.play('sleep'); start('sleep', 20 + random() * 25); }
  else if (pick < 0.74 && water(me, mover, state, home, roam)) start('drinks', 30);
  // A few steps further, where the ground is open, or to where leaves hide it.
  else if (wander(home.x, home.z, roam, random() < 0.2 ? 'trot' : 'walk', (x, z) => random() - (random() < 0.25 ? -1 : 1) * zones.hidden(x, z))) start('walk', 16);
  else start('stand', 1.5);
}

// Goes to the nearest stream, if there is one around its home.
function water(me, mover, state, home, roam) {
  const { at } = me, { zones } = mover.island, near = zones.nearest(at.x, at.z);
  if (!near || span(near.x - home.x, near.z - home.z) > roam + 14) return false;
  const dx = at.x - near.x, dz = at.z - near.z, l = span(dx, dz) || 1, r = near.radius + 0.75 * me.size, x = near.x + dx / l * r, z = near.z + dz / l * r;
  if (!mover.free(x, z, 0.4)) return false;
  state.water = { x: Math.round(near.x * 100) / 100, z: Math.round(near.z * 100) / 100 }; me.go(x, z, 'walk');
  return true;
}
