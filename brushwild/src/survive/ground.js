// Where a thing comes to rest when you put it down: close by, on even ground you can reach again, never inside a trunk,
// a rock or the temple, and on top of water. It never moves from there. No browser in here, so the tests can drop things
// all over the island.
import { span } from '../lib/math.js';
import { waterAt } from '../player/walk.js';

const FAR = [0.85, 0.62, 0.45], WAYS = [0, 0.4, -0.4, 0.85, -0.85, 1.35, -1.35, 2, -2, Math.PI], EVEN = 0.14, GAP = 0.34, SWIM = 40;

// The height something lies at: on the ground, on the temple's steps, or afloat.
export function lieAt(island, x, z) {
  const floor = island.floor(x, z), water = waterAt(island, x, z);
  return { y: Math.max(floor, water), wet: water > floor + 0.02 };
}

// The same inside the temple, on the floor of one room.
export const lieIn = (inside, room, x, z) => ({ y: inside.floorAt(room, x, z), wet: false, room });

// from is where the one who drops it stands: { x, y, z, room }. yaw is the way to put it first. others lie there already.
export function restingPlace(scene, from, yaw, others = []) {
  const { island, inside } = scene;
  if (from.room) {
    const free = (x, z, gap) => { const { u, v } = inside.local(x, z), space = inside.stand(u, v, inside.floorAt(from.room, from.x, from.z), 0.2); return space && space.name !== 'door' && !others.some((one) => one.room && Math.abs(one.y - from.y) < 2 && span(one.x - x, one.z - z) < gap) ? space.name : null; };
    for (const gap of [GAP, 0]) for (const far of FAR) for (const way of WAYS) {
      const x = from.x - Math.sin(yaw + way) * far, z = from.z - Math.cos(yaw + way) * far, room = free(x, z, gap);
      if (room) return { x, z, ...lieIn(inside, room, x, z) };
    }
    return { x: from.x, z: from.z, ...lieIn(inside, from.room, from.x, from.z) };
  }
  // Far out at sea it drifts back to where you can swim without the mist closing in.
  const out = -island.inland(from.x, from.z);
  if (out > SWIM) { const r = span(from.x, from.z), back = (r - out + SWIM) / r; return { x: from.x * back, z: from.z * back, ...lieAt(island, from.x * back, from.z * back) }; }

  const base = lieAt(island, from.x, from.z).y;
  const good = (x, z, gap) => {
    if (island.inland(x, z) < -SWIM) return false;
    const { y } = lieAt(island, x, z);
    if (Math.abs(y - base) > 0.4) return false;
    // Even enough that it doesn't lie half over an edge.
    for (let i = 0; i < 4; i++) if (Math.abs(lieAt(island, x + (i < 2 ? EVEN : -EVEN), z + (i % 2 ? EVEN : -EVEN)).y - y) > 0.2) return false;
    let free = true;
    scene.solids(x, z, 4, (plant, wide) => { if (span(plant.x - x, plant.z - z) < wide + 0.14) free = false; });
    for (const one of others) if (span(one.x - x, one.z - z) < gap) free = false;
    return free;
  };
  for (const gap of [GAP, 0]) for (const far of FAR) for (const way of WAYS) {
    const x = from.x - Math.sin(yaw + way) * far, z = from.z - Math.cos(yaw + way) * far;
    if (good(x, z, gap)) return { x, z, ...lieAt(island, x, z) };
  }
  return { x: from.x, z: from.z, ...lieAt(island, from.x, from.z) }; // at your feet: you got there, so you can get there again
}
