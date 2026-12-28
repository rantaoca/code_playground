// How a giant toad spends its day: it sits on the bank, croaks, catches flies, and lies in its pool with only its eyes above the
// water. It hops from one to the other. Without bait it never lets you near: it starts, and a moment later it has dived. Then
// flee.js leads it from pool to pool. So the way to find one is to watch the water: rings, bubbles, and two eyes.
// Everything it has to remember is plain data in me.state:
//   heed    0 to 1, how much it has seen and heard of you so far
//   hole    where it lies in its pool
import { clamp, span, turnTo } from '../../lib/math.js';
import { wander } from './ways.js';

const SIGHT = 15, BEHIND = 10, STARTS = 0.42; // metres, and seconds between its start and its dive

export default function toad(me, { you, mover, random, dt, scare }) {
  const { state, at } = me, { home } = state, wet = me.deep > 0.9;
  state.left -= dt; state.wary = Math.max(0, (state.wary ?? 0) - dt);
  const start = (doing, seconds) => { state.doing = doing; state.left = seconds; };

  // --- You ---
  const dx = you ? you.x - at.x : 0, dz = you ? you.z - at.z : 0, far = you ? span(dx, dz) : 1e9, asleep = state.doing === 'sleep';
  const ahead = Math.abs(turnTo(at.yaw, Math.atan2(-dx, -dz))), speed = you?.speed ?? 0, still = speed < 0.4;
  // Its eyes stand out so far that it sees almost all around. Reeds hide you, and in the water it sees less.
  const range = me.baited ? 0 : (ahead < 2.4 ? SIGHT : BEHIND) * (still ? 0.6 : speed > 4 ? 1.15 : 1) * (1 - 0.35 * mover.island.zones.hidden(you?.x ?? 0, you?.z ?? 0)) * (asleep ? 0.55 : wet ? 0.8 : 1) * (state.wary ? 1.1 : 1);
  state.heed = far < range ? clamp((state.heed ?? 0) + (2.4 + 6 * (1 - far / range)) * dt) : Math.max(0, (state.heed ?? 0) - 0.4 * dt);
  if (state.doing === 'start') {
    me.stop(); if (you) me.watch({ x: you.x, y: you.y + 1.5, z: you.z });
    if (state.left > 0) return;
    me.watch(null); state.heed = 0; start('settle', 5); if (!wet) me.play('flee'); scare(); return;
  }
  if (state.heed >= 1) { me.face(null); me.play('notice'); scare('notice'); start('start', wet ? STARTS * 0.6 : STARTS); return; }

  // --- Its day ---
  if (state.doing === 'fish') { // it waits for a fish. A crane gets there first, and leads both of them through it: crane.js
    me.low = null; if (state.bank && state.left > 0 && span(at.x - state.bank.x, at.z - state.bank.z) > 0.6) { me.face(null); if (!me.want) me.go(state.bank.x, state.bank.z, 'walk'); return; }
    me.stop(); if (state.eye) { me.face(Math.atan2(at.x - state.eye.x, at.z - state.eye.z)); if (!me.rig.act) me.watch({ x: state.eye.x, y: me.rig.y, z: state.eye.z }); }
    if (state.left < 0) { me.watch(null); me.face(null); me.tongue = 0; me.mood('calm'); delete state.eye; delete state.bank; start('sit', 2); }
    return;
  }
  const lie = () => { me.low = 'lurk'; if (me.rig.act?.name !== 'lurk') me.play('lurk'); };
  if (state.doing === 'settle') { // it has just got away: it lies low, and only its eyes look around
    me.stop(); if (wet) lie();
    if (state.left < 0) { state.wary = 30; start(wet ? 'soak' : 'sit', 20 + random() * 20); }
    return;
  }
  if (state.doing === 'in') { // into its pool
    if (me.left < 0.6 || state.left < 0) { me.stop(); start('soak', 22 + random() * 25); }
    me.low = null; return;
  }
  if (state.doing === 'soak') {
    if (wet) lie(); else me.low = null;
    if (state.left > 0) { if (me.left < 0.5) me.stop(); return; }
    me.low = null; me.rig.rest(0.4);
    // Out onto the bank again, or to another spot in the water.
    const out = random() < 0.65 && mover.spot(home.x, home.z, 0.6), dry = out && mover.island.waterAt(out.x, out.z) - mover.island.floor(out.x, out.z) < 0.1;
    if (dry && span(out.x - at.x, out.z - at.z) < 26) { me.go(out.x, out.z, 'trot'); start('out', 14); return; }
    const other = mover.dives(at.x + (random() - 0.5) * 12, at.z + (random() - 0.5) * 12, 0, 12)[0];
    if (other) { me.go(other.x, other.z, 'walk'); start('soak', 16 + random() * 16); } else start('soak', 15);
    return;
  }
  if (state.doing === 'out' || state.doing === 'walk') { me.low = null; if (me.left < 0.6 || state.left < 0) { me.stop(); start('sit', 1 + random()); } return; }
  // On the bank. It mostly sits.
  me.low = null;
  if (state.left > 0) return;
  if (state.doing === 'sleep') me.rig.rest(0.5);
  const pick = random(), hole = pick > 0.78 && mover.dives(at.x, at.z, 0, 18)[0];
  if (hole) { me.go(hole.x, hole.z, 'trot'); start('in', 12); }
  else if (pick < 0.3) { me.play('croak'); start('sit', 3 + random() * 4); }
  else if (pick < 0.5) { me.play('eat'); start('sit', 3 + random() * 3); }
  else if (pick < 0.6) { me.play('look'); start('sit', 5); }
  else if (pick < 0.66 && far > 25) { me.play('sleep'); start('sleep', 15 + random() * 20); }
  else if (pick < 0.78 && wander(me, mover, random, home.x, home.z, 5, 'walk', (x, z) => -Math.abs(mover.island.fresh(x, z) - 1.4))) start('walk', 12);
  else start('sit', 2 + random() * 2);
}
