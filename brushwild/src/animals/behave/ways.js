// Small things that several kinds do in the same way.
import { span } from '../../lib/math.js';

// Goes to a free place up to reach metres from (x, z). good(x, z) says how much it likes a place, otherwise the first one will do.
// False if there is none.
export function wander(me, mover, random, x, z, reach, pace, good = null) {
  const { at } = me;
  let best = null, most = -1e9;
  for (let i = 0; i < 14; i++) {
    const w = random() * Math.PI * 2, r = reach * Math.sqrt(random()), px = x + Math.cos(w) * r, pz = z + Math.sin(w) * r;
    if (span(px - at.x, pz - at.z) < 2 || !mover.free(px, pz, 0.7)) continue;
    const score = good ? good(px, pz) : 1; if (score > most) { best = { x: px, z: pz }; most = score; if (!good) break; }
  }
  if (best) me.go(best.x, best.z, pace);
  return Boolean(best);
}

// Goes to the nearest stream, if there is one around its home. drinks() then does the rest.
export function toWater(me, mover) {
  const { at, state } = me, { home, roam } = state, near = mover.island.zones.nearest(at.x, at.z);
  if (!near || span(near.x - home.x, near.z - home.z) > roam + 14) return false;
  const dx = at.x - near.x, dz = at.z - near.z, l = span(dx, dz) || 1, r = near.radius + 0.75 * me.size, x = near.x + dx / l * r, z = near.z + dz / l * r;
  if (!mover.free(x, z, 0.4)) return false;
  state.water = { x: Math.round(near.x * 100) / 100, z: Math.round(near.z * 100) / 100 }; me.go(x, z, 'walk');
  return true;
}

// Walks up to the water and drinks. False when it has had enough. state.left counts down, from 30 on.
export function drinks(me) {
  const { at, state } = me, { water } = state;
  if (!water || state.left < 0) { me.face(null); me.rig.rest(0.4); return false; }
  if (me.want) { if (me.left < 0.5) { me.stop(); me.face(Math.atan2(at.x - water.x, at.z - water.z)); state.left = 11; } return true; }
  if (!me.rig.act && state.left < 10) me.play('drink');
  return true;
}
