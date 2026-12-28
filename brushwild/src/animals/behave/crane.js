// How a crane spends its day: it wades, stands as still as a reed, strikes a fish, preens, sleeps on the spot, and flies from pool
// to pool. When a toad sits waiting for a fish, it comes down beside it and takes the fish from under its nose.
// It defends the water it fishes in, and says so first, so nobody is surprised:
//   it sees you from 12 m, stretches its neck and watches;
//   closer than 6.6 m it opens its wings and calls. Step back, and it goes on fishing;
//   stay or come closer, and it fights. One you have spared, or one that sees that your mind is elsewhere, flies away instead.
// Everything it has to remember is plain data in me.state, apart from its flight (../flight.js) and the fish it is after.
import { span, TAU } from '../../lib/math.js';
import { airtime, takeOff } from '../flight.js';

const SEES = 12, WARNS = 6.6, CLOSE = 4.4, LOSES = 16; // metres

export default function crane(me, { you, mover, random, dt, calm, herd, provoke, tell }) {
  const { state, at } = me, { home } = state, { island } = mover, far = you ? span(you.x - at.x, you.z - at.z) : 1e9, depth = (x, z) => island.waterAt(x, z) - island.floor(x, z);
  state.left -= dt; state.bored = Math.max(0, (state.bored ?? 0) - dt); state.stays = (state.stays ?? 25) - dt;
  const start = (doing, seconds) => { state.doing = doing; state.left = seconds; }, towards = (p) => Math.atan2(at.x - p.x, at.z - p.z);

  // Somewhere to stand, so far from a place: best in shallow water, clear of trees and of you.
  const perch = (x, z, near, reach, spare = 14) => {
    let best = null, most = -1e9;
    for (let i = 0; i < 34; i++) {
      const w = random() * TAU, r = near + (reach - near) * Math.sqrt(random()), px = x + Math.sin(w) * r, pz = z + Math.cos(w) * r;
      if (!mover.free(px, pz, 0.8)) continue;
      const deep = depth(px, pz), worth = (deep > 0.04 && deep < 0.42 ? 1 : 0) + 0.4 * random() - span(px - home.x, pz - home.z) / 90 - (you && span(px - you.x, pz - you.z) < spare ? 4 : 0);
      if (worth > most) { most = worth; best = { x: px, z: pz }; }
    }
    return best;
  };
  const off = (to, { high = 6 + 5 * random(), after = 'land' } = {}) => { if (!to) return false; me.watch(null); me.rig.rest(0.1); takeOff(me, to, { high: Math.min(high, 2.4 + span(to.x - at.x, to.z - at.z) * 0.24), speed: me.paces.fly.speed, bow: (random() - 0.5) * 1.3 }); start(after, 1); return true; };
  const flees = () => { const dx = you ? at.x - you.x : 0, dz = you ? at.z - you.z : 0, l = span(dx, dz) || 1; me.play('call'); return off(perch(at.x + dx / l * 28, at.z + dz / l * 28, 0, 22, 24) ?? perch(home.x, home.z, 0, 40, 20)); };

  // --- The fish under the toad's nose ---
  const { prey } = me;
  if (state.doing === 'steal' && !prey) start('land', 1);
  if (prey) { steal(me, prey, { you, dt, tell, start, towards, off, perch, random, stop: () => { if (prey.toad.state.doing === 'fish') Object.assign(prey.toad.state, { doing: 'sit', left: 4 }); prey.toad.tongue = 0; prey.toad.watch(null); prey.toad.face(null); me.prey = null; } }); return; }

  // --- You ---
  if (state.doing === 'away') { if (state.left < 13.4) { me.stop(); if (!flees()) start('stand', 2); } return; } // after a fight
  const minds = !state.spared && calm > 1.5; // whether it would fight you now
  if (state.doing === 'watch' || state.doing === 'warn') {
    if (you) me.watch({ x: you.x, y: you.y + 1.5, z: you.z });
    me.face(you ? towards(you) : null);
    if (state.doing === 'watch') {
      if (far < WARNS) { if (!minds) { flees(); return; } me.play('call'); start('warn', 2.8); return; }
      if (far > LOSES || (state.left < -6 && far > WARNS + 1.5)) { me.watch(null); me.face(null); me.mood('calm'); state.bored = far > LOSES ? 0 : 14; start('stand', 1); }
      return;
    }
    if (!me.rig.act) me.play('spread', { seconds: 1.4 });
    if (state.left > 1.3) return; // first the call
    if (far < CLOSE || (state.left < 0 && far < WARNS + 0.8)) { me.rig.rest(0.1); if (minds) provoke(); else flees(); return; }
    if (state.left < 0) { me.rig.rest(0.4); me.mood('alert'); start('watch', 2); }
    return;
  }
  if (far < WARNS + 0.5 || (far < SEES && !state.bored)) { me.stop(); me.play('notice'); start('watch', 1.6); return; }

  // --- Its day ---
  if (state.doing === 'land') { if (state.left < 0) start(depth(at.x, at.z) > 0.04 ? 'still' : 'stand', 0.5); return; }
  if (state.doing === 'walk') { if (me.left < 0.5 || state.left < 0) { me.stop(); start(state.fish ? 'still' : 'stand', 0.3 + random()); } return; }
  if (state.doing === 'still') { // it waits for a fish
    if (state.left > 0) return;
    if (me.rig.act?.name !== 'still') { state.fish = 0; me.play('still'); start('still', 3.5 + random() * 5); return; }
    me.play('spear', { hit: 0.7, strike: 0.13, after: 0.5 }); start('spear', 0.7); return;
  }
  if (state.doing === 'spear') {
    if (state.left > 0) return;
    const wet = depth(at.x, at.z) > 0.03, got = wet && random() < 0.7; tell('fish', { how: got ? 'caught' : 'missed', me }); if (got) me.play('gulpdown'); start('stand', got ? 2.6 : 1.6); return;
  }
  if (state.left > 0) return;
  // Something small, a few steps, a fish, or off to another pool.
  if (state.doing === 'sleep') me.rig.rest(0.6);
  if (state.stays < 0) {
    state.stays = 35 + random() * 45;
    if (random() < 0.6 && findFish(me, { you, herd, mover, depth, random })) { const { toad, x, z, bank, stand } = me.prey; off(stand, { after: 'steal' }); Object.assign(toad.state, { doing: 'fish', left: airtime(me.flight) + 4, eye: { x, z }, bank }); return; }
    if (off(perch(home.x, home.z, 12, 52))) return;
  }
  const pick = random(), wade = pick < 0.5 && perch(at.x, at.z, 2, 9);
  if (wade) { state.fish = pick < 0.34 ? 1 : 0; me.go(wade.x, wade.z, 'walk'); start('walk', 12); }
  else if (pick < 0.62) { me.play('preen'); start('stand', 4); } else if (pick < 0.72) { me.play('look'); start('stand', 4.4); } else if (pick < 0.78) { me.play('shake'); start('stand', 2); }
  else if (pick < 0.84) { me.play('call'); me.mood('calm'); start('stand', 3); } else if (pick < 0.9 && far > 24) { me.play('sleep'); start('sleep', 14 + random() * 16); } else start('stand', 1.5 + random() * 2);
}

// A toad on dry land near the water, where you could see it but not too close to you, and a fish it could reach from the bank. stand is where the crane can
// reach it from.
export function findFish(me, { you, herd, mover, depth, random }) {
  for (const toad of herd) {
    const { state: it, at, size } = toad, far = you ? span(at.x - you.x, at.z - you.z) : 1e9, reach = 2.4 * size;
    if (it.kind !== 'toad' || !toad.rig || it.lies !== undefined || !['sit', 'walk', 'out'].includes(it.doing) || it.flee || it.lure || toad.fighting || toad.baited || toad.deep > 0.4 || far < 12 || far > 70 || span(at.x - me.at.x, at.z - me.at.z) > 170) continue;
    for (let i = 0, from = random() * TAU; i < 24; i++) {
      const w = from + i / 24 * TAU, sin = Math.sin(w), cos = Math.cos(w); let r = 1.6 * size; while (r < 9 && !(depth(at.x + sin * r, at.z + cos * r) > 0.16)) r += 0.4;
      const x = at.x + sin * r, z = at.z + cos * r, back = Math.max(0, r - reach), bank = { x: at.x + sin * back, z: at.z + cos * back };
      if (r >= 9 || !mover.free(x, z, 0.2) || depth(x, z) > 0.9 || (back > 0.3 && !mover.free(bank.x, bank.z, 0.8 * size)) || depth(bank.x, bank.z) > 0.12) continue;
      for (const turn of [1.25, -1.25, 0.9, -0.9]) {
        const sx = x + Math.sin(w + turn) * 1.35 * me.size, sz = z + Math.cos(w + turn) * 1.35 * me.size;
        if (depth(sx, sz) < 0.5 && mover.free(sx, sz, 0.5) && span(sx - bank.x, sz - bank.z) > 1.1 * size + 0.6 && !(you && span(sx - you.x, sz - you.z) < 11)) { me.prey = { toad, x, z, bank, stand: { x: sx, z: sz }, t: 0, stage: 'fly' }; return true; }
      }
    }
  }
  return false;
}

// It lands, both of them stare at the water, the fish jumps, and the beak is quicker than the tongue.
function steal(me, prey, { you, dt, tell, start, towards, off, perch, random, stop }) {
  const { toad } = prey, { state: it } = toad, next = (stage) => { prey.stage = stage; prey.t = 0; }, water = { x: prey.x, y: toad.rig?.y ?? 0, z: prey.z }, near = you && Math.min(span(you.x - me.at.x, you.z - me.at.z), span(you.x - toad.at.x, you.z - toad.at.z));
  prey.t += dt;
  if (!toad.rig || toad.fighting || it.lure || it.flee || it.lies !== undefined || !['sit', 'fish'].includes(it.doing) || near < 8) { stop(); start('stand', 0.5); return; }
  Object.assign(it, { doing: 'fish', left: 3, eye: { x: prey.x, z: prey.z }, bank: prey.bank });
  if (prey.stage === 'fly') { me.watch(water); next('stare'); return; }
  if (prey.stage === 'stare') {
    me.face(towards(water)); if (prey.t > 1.1 && me.rig.act?.name !== 'still') me.play('still');
    if (Math.floor(prey.t / 0.8) !== Math.floor((prey.t - dt) / 0.8)) tell('fish', { how: 'near', x: prey.x, z: prey.z });
    if (prey.t < 3.6 || (prey.t < 9 && span(toad.at.x - prey.bank.x, toad.at.z - prey.bank.z) > 0.8)) return;
    tell('fish', { how: 'jumps', x: prey.x, z: prey.z }); toad.tongue = span(prey.x - toad.at.x, prey.z - toad.at.z); toad.play('tongue', { hit: 0.72, strike: 0.16, after: 0.7 }); me.play('jab', { hit: 0.5, strike: 0.14, after: 0.4 }); next('snap'); return;
  }
  if (prey.stage === 'snap') { if (prey.t < 0.5) return; tell('fish', { how: 'caught', me }); next('won'); return; }
  if (prey.stage === 'won') {
    if (prey.t > 0.42 && !prey.gulps) { prey.gulps = true; me.play('gulpdown'); toad.tongue = 0; }
    if (prey.t < 1.1) return;
    toad.face(Math.atan2(toad.at.x - me.at.x, toad.at.z - me.at.z)); toad.watch({ x: me.at.x, y: (me.rig?.y ?? 0) + 1.2, z: me.at.z });
    if (!prey.cross) { prey.cross = true; toad.mood('angry'); toad.play('croak'); }
    if (prey.t < 3.1) return;
    toad.mood('calm'); stop(); me.play('call'); if (!off(perch(me.at.x, me.at.z, 22, 50))) start('stand', 1);
  }
}
