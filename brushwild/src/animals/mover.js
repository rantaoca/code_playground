// Takes an animal where it wants to go: speeds up and slows down, turns no faster than its size allows, and keeps out of
// water, trunks and the temple. No drawing, so the tests can let animals roam.
import { clamp, ease, span, turnTo } from '../lib/math.js';

const WAYS = [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 2, -2];

export function makeMover(scene) {
  const { island } = scene, { temple } = island;

  // A place an animal likes to be, with room for its body. over says what it moves over: "land", "water" for one that swims as
  // well as it walks, or "air". It is a line in the animal's file, and at.over here.
  // zone: the number of the one it lives in and never leaves.
  // Streams that reach up to its knees are no obstacle.
  const deep = (x, z) => { const y = island.zones.water(x, z); return y > -100 && y - island.height(x, z) > 0.55; };
  // Walls of rock that a zone has, such as at a waterfall. They stand only in its blocks, so the slope is measured only there.
  const wall = (x, z) => island.zones.blocks.some((one) => span(one.x - x, one.z - z) < one.radius) && span(island.height(x + 0.5, z) - island.height(x - 0.5, z), island.height(x, z + 0.5) - island.height(x, z - 0.5)) > 1.3;
  const free = (x, z, room = 0.4, over = 'land', zone = -1) => {
    if (zone >= 0 && island.zones.several && island.zones.at(x, z) !== zone) return false;
    if (island.inland(x, z) < (over === 'land' ? 6 : -18) || (over === 'land' && (island.pondEdge(x, z) < 0.6 + room || deep(x, z))) || (over !== 'air' && (island.cliffAt(x, z) > 0.5 || wall(x, z)))) return false;
    const { u, v } = temple.local(x, z);
    if (Math.max(Math.abs(u), Math.abs(v)) < temple.foot + 1 + room) return false;
    if (over === 'air') return true;
    let clear = true;
    scene.solids(x, z, 3 + room, (plant, wide) => { if (span(plant.x - x, plant.z - z) < wide + room) clear = false; });
    return clear;
  };

  const inZone = (x, z, zone) => zone < 0 || !island.zones.several || island.zones.at(x, z) === zone;
  const spot = (x, z, room = 0.8, over = 'land', zone = -1, edge = 0) => {
    for (let far = 0; far < 30; far += 1.2) for (let i = 0, n = Math.max(1, Math.round(far * 4)); i < n; i++) {
      const w = i / n * Math.PI * 2, px = x + Math.cos(w) * far, pz = z + Math.sin(w) * far;
      if (edge && ![[edge, 0], [-edge, 0], [0, edge], [0, -edge]].every(([a, b]) => inZone(px + a, pz + b, zone))) continue;
      if (free(px, pz, room, over, zone) && (over !== 'land' || island.zones.wet(px, pz) > 0.3)) return { x: px, z: pz };
    }
    return { x, z };
  };

  return {
    free, island,

    // The same for one animal, which knows what it moves over and where it may go. Behaviours get this one.
    of: (me) => ({ island, free: (x, z, room) => free(x, z, room, me.at.over, me.at.zone), spot: (x, z, room) => spot(x, z, room, me.at.over, me.at.zone),
      // Where it can dive, see dives() in the code of a zone. Nowhere in a zone without deep water.
      dives: (x, z, near, far) => (island.zones.list[me.at.zone]?.ground.dives?.(x, z, near, far) ?? []).filter((one) => free(one.x, one.z, 0.35 * me.size, 'water', me.at.zone)) }),
    // Where an animal from a zone's file lives: "ahead" and "across" like a plant, "around" and "inland" like a totem, or
    // "shelf": the number of a rocky shelf with tide pools, or "den": the number of a place the zone itself has chosen.
    home({ ahead = 0, across = 0, around, inland = 30, shelf, den }, zone) {
      const at = den !== undefined && zone.ground.den ? zone.ground.den(den) : shelf !== undefined ? island.shelves[shelf % island.shelves.length] : around !== undefined ? island.beside(around, inland) : zone.place(ahead, across);
      return spot(at.x, at.z, 0.8, 'land', zone.k, 3); // not right at the border
    },

    // The nearest free spot to a place.
    spot,

    // at: { x, z, yaw, speed, turn }, changed in place. want: { x, z, pace } or null to stand still, and face: a direction
    // to turn to while standing. With want.on it goes on from there, so it doesn't slow down, and want.speed sets another
    // speed for its pace. paces: { name: { speed, turn, push } } for an animal of normal size.
    // Returns how far there is still to go.
    step(at, dt, { want, face }, paces, size) {
      const slow = Math.sqrt(size), pace = paces[want?.pace ?? 'walk'];
      let left = 0, speed = 0, turn = 0;
      if (want) {
        const dx = want.x - at.x, dz = want.z - at.z;
        left = span(dx, dz);
        // Look ahead for something in the way, a few times a second, and go around it.
        at.look = (at.look ?? 0) - dt;
        if (at.look <= 0) {
          at.look = 0.12;
          const far = want.blind ? 0 : Math.min(left, 0.9 * size + Math.abs(at.speed) * 0.5), goal = Math.atan2(-dx, -dz);
          const ahead = (w, r, room) => free(at.x - Math.sin(goal + w) * r, at.z - Math.cos(goal + w) * r, room * size, at.over, at.zone);
          at.around = far ? WAYS.find((w) => ahead(w, far, 0.35) && (at.over !== 'land' || !deep(at.x - Math.sin(goal + w) * far * 0.45, at.z - Math.cos(goal + w) * far * 0.45)) && (!want.tight || ahead(w, far * 0.45, 0.28))) ?? Math.PI : 0; // a ditch is narrower than that, and so is a log that has held it up
        }
        const off = turnTo(at.yaw, Math.atan2(-dx, -dz) + (at.around ?? 0));
        turn = clamp(off * 3.2, -pace.turn, pace.turn) / slow;
        speed = left < 0.08 ? 0 : Math.min((want.speed || pace.speed * slow) * clamp(Math.cos(off) * 1.25, 0.05, 1), want.blind || want.on ? 1e9 : 0.25 + left * 1.7);
        if (want.speed && want.blind) speed = want.speed;
      } else if (face !== null && face !== undefined) {
        const off = turnTo(at.yaw, face);
        turn = Math.abs(off) < 0.04 ? 0 : clamp(off * 4, -2, 2) / slow;
      }
      at.turn = ease(at.turn, turn, 9, dt);
      if (Math.abs(at.turn) < 0.02 && !turn) at.turn = 0;
      const push = pace.push * dt * (speed < at.speed ? 1.6 : 1);
      at.speed += clamp(speed - at.speed, -push, push);
      if (Math.abs(at.speed) < 0.02 && !speed) at.speed = 0;
      at.yaw += at.turn * dt;
      const { x, z } = at, long = at.speed * dt, to = (w) => { at.x = x - Math.sin(at.yaw + w) * long; at.z = z - Math.cos(at.yaw + w) * long; return inZone(at.x, at.z, at.zone ?? -1); };
      if (!to(0) && inZone(x, z, at.zone) && !WAYS.some(to)) { at.x = x; at.z = z; at.speed = 0; } // it slides along the border of its zone
      return left;
    },

    // Slides out of trunks and rocks, and out of others of its kind.
    push(at, size, others) {
      const room = 0.3 * size;
      if (at.speed && !(at.over === 'air' && at.up > 1)) scene.solids(at.x, at.z, 3, (plant, wide) => {
        const r = wide + room, dx = at.x - plant.x, dz = at.z - plant.z, d = span(dx, dz);
        if (d < r && d > 1e-4) { at.x = plant.x + dx / d * r; at.z = plant.z + dz / d * r; }
      });
      for (const other of others) {
        if (other.at === at) continue;
        const dx = at.x - other.at.x, dz = at.z - other.at.z; if (dx > 9 || dx < -9 || dz > 9 || dz < -9) continue; // most are far away
        const r = 0.45 * (size + other.size), d = span(dx, dz);
        if (d < r && d > 1e-4) { at.x += dx / d * (r - d) * 0.1; at.z += dz / d * (r - d) * 0.1; }
      }
    },
  };
}
