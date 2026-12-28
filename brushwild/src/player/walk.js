// How a body moves over the island: walking, wading, swimming, dodging, sliding along walls.
// No drawing and no input devices, so tests can walk the island without a browser.
import { STEP } from '../core.js';
import { clamp, mix, smooth, span } from '../lib/math.js';
import { newMoves } from './moves.js';

const ANGLES = [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4];

export function newPlayer(island) {
  const { x, z } = island.start;
  return { x, z, y: island.floor(x, z), room: null, yaw: island.yaw, pitch: 0, vx: 0, vz: 0, vy: 0, dodge: null, depth: 0, speed: 0, pace: 0, stride: 0, veil: 0, effect: null, ...newMoves() };
}

// Head and hands sway with your steps. pace is your speed without its jumps at obstacles and slopes, and stride the way walked
// at that pace. blend is how far the picture is into the last step of the game, as everywhere. phase grows by half a turn per step.
const SWAY = 2.05;
const walked = (p, dt) => { p.pace = (p.pace ?? 0) + (Math.min(6, p.speed) - (p.pace ?? 0)) * (1 - Math.exp(-7 * dt)); p.stride += p.pace * dt; };
export const gait = (p, blend = 1) => { const pace = p.pace ?? 0; return { much: smooth(0, 4, pace), phase: (p.stride - pace * STEP * (1 - blend)) * SWAY }; };

export function makeWalker(scene, tuning) {
  const { island, inside } = scene;

  // Can the body stand at (x, z), coming from height y? (fx, fz) is the way it is heading.
  const open = (x, z, y, fx, fz) => {
    const { reach, climb, step } = tuning().body;
    if (island.floor(x + fx * reach, z + fz * reach) - y > reach * climb + step) return false;
    // Sliding along the face of a cliff would take you up it bit by bit.
    return !(island.cliffAt(x, z) > 0.2 && island.floor(x, z) > y + 0.02 && island.normal(x, z).y < 0.55);
  };
  // Trunks and rocks are round pillars: get pushed out of them.
  const pushed = { x: 0, z: 0 };
  const push = (x, z) => {
    const { radius } = tuning().body;
    pushed.x = x; pushed.z = z;
    scene.solids(x, z, 4, (plant, wide) => {
      const r = wide + radius, dx = pushed.x - plant.x, dz = pushed.z - plant.z, d = span(dx, dz);
      if (d < r && d > 1e-4) { pushed.x = plant.x + dx / d * r; pushed.z = plant.z + dz / d * r; }
    });
    if (inside) inside.front(pushed);
    return pushed;
  };

  // The same inside the temple: its walls run along its own directions, and there are floors above each other.
  const indoors = (p, dt, dx, dz, long) => {
    const x0 = p.x, z0 = p.z, floor = () => inside.floorAt(p.room, p.x, p.z);
    if (long > 1e-6) for (const angle of ANGLES) {
      const c = Math.cos(angle), s = Math.sin(angle), x = p.x + (dx * c - dz * s) * c, z = p.z + (dx * s + dz * c) * c, { u, v } = inside.local(x, z), space = inside.stand(u, v, floor());
      if (!space) continue;
      p.x = x; p.z = z; p.room = space.name;
      break;
    }
    p.speed = span(p.x - x0, p.z - z0) / dt; walked(p, dt);
    p.depth = 0; p.vy = 0; p.veil = Math.max(0, p.veil - dt / 2.2);
    p.y += (floor() - p.y) * (1 - Math.exp(-16 * dt));
    if (inside.leaves(p)) p.room = null;
  };

  return {
    // wish: where to go, right and ahead, -1 to 1. dodge: a direction, right and ahead, or null.
    step(p, dt, wish, dodge) {
      const { run, swim, wade, grip, dodgeFar, dodgeTime, dodgeRest } = tuning().walk;
      const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
      const toWorld = (right, ahead) => ({ x: right * cos - ahead * sin, z: -right * sin - ahead * cos });
      let used = false;
      if (dodge && !p.dodge) {
        const l = span(dodge.x, dodge.z), way = l > 0.1 ? toWorld(dodge.x / l, dodge.z / l) : toWorld(0, -1); // No direction: step back.
        p.dodge = { t: 0, x: way.x, z: way.z };
        used = true;
      }

      // With the effect of some foods, water and mud don't slow you: you wade and swim as fast as you run.
      const wades = Boolean(p.effect?.wades), swims = p.depth > tuning().body.swimDepth, slow = wades ? 1 : mix(1, wade, smooth(0.25, 1, p.depth)) * (p.room ? 1 : island.zones.slow(p.x, p.z)), top = (swims && !wades ? swim : run * slow * (p.effect?.quick ?? 1)) * (p.effect?.drowsy ?? 1);
      const go = toWorld(wish.x, wish.z);
      const hold = 1 - Math.exp(-grip * dt);
      p.vx += (go.x * top - p.vx) * hold; p.vz += (go.z * top - p.vz) * hold;
      let dx = p.vx * dt, dz = p.vz * dt;
      if (p.dodge) {
        // Fast at first, then easing out.
        const d = p.dodge, before = clamp(d.t / dodgeTime);
        d.t += dt;
        const after = clamp(d.t / dodgeTime), ease = (t) => 1 - (1 - t) ** 3, far = (ease(after) - ease(before)) * dodgeFar * (swims && !wades ? 0.4 : slow);
        dx = dx * 0.25 + d.x * far; dz = dz * 0.25 + d.z * far;
        if (d.t > dodgeTime + dodgeRest) p.dodge = null;
      }

      const long = Math.hypot(dx, dz), x0 = p.x, z0 = p.z;
      if (!p.room && inside?.enters(p)) p.room = 'door';
      if (p.room) { indoors(p, dt, dx, dz, long); return used; }
      if (long > 1e-6) {
        const fx = dx / long, fz = dz / long;
        // If the way is blocked, slide along it: try turning a little to either side.
        for (const angle of ANGLES) {
          const c = Math.cos(angle), s = Math.sin(angle), ux = fx * c - fz * s, uz = fx * s + fz * c, far = long * c;
          if (!open(p.x + ux * far, p.z + uz * far, p.y, ux, uz)) continue;
          const to = push(p.x + ux * far, p.z + uz * far);
          if (open(to.x, to.z, p.y, 0, 0)) { p.x = to.x; p.z = to.z; }
          break;
        }
      }
      p.speed = span(p.x - x0, p.z - z0) / dt;

      const floor = island.floor(p.x, p.z), water = island.waterAt(p.x, p.z), { swimDepth } = tuning().body;
      p.depth = Math.max(0, water - floor);
      const rest = p.depth > swimDepth ? water - swimDepth : floor;
      if (p.y > rest + 0.55) { p.vy -= 18 * dt; p.y = Math.max(rest, p.y + p.vy * dt); } else { p.vy = 0; p.y += (rest - p.y) * (1 - Math.exp(-16 * dt)); }
      walked(p, dt);

      // Far out the mist closes in. When everything is white, you are facing the shore again.
      const { mistStart, mistEnd } = tuning().walk, out = -island.inland(p.x, p.z);
      const mist = smooth(mistStart, mistEnd, out);
      p.veil = Math.max(mist, p.veil - dt / 2.2);
      if (mist >= 1) {
        const r = span(p.x, p.z), ux = p.x / r, uz = p.z / r, back = island.coast(ux, uz) + mistStart * 0.8;
        p.x = ux * back; p.z = uz * back; p.vx = p.vz = 0;
        p.yaw = Math.atan2(ux, uz);
        p.pitch = 0; p.dodge = null;
        p.turned = (p.turned ?? 0) + 1;
      }
      return used;
    },
  };
}
