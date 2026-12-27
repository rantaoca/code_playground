// Where to stand to drink: at the water's edge, straight ahead if nothing is in the way, and else a little to one side.
// Pure maths, so the tests can try every spot around the pond.
import { span } from '../lib/math.js';
import { waterAt } from '../player/walk.js';

const SIDES = [0, 0.12, -0.12, 0.25, -0.25, 0.4, -0.4, 0.6, -0.6, 0.85, -0.85, 1.15, -1.15], STEP = 0.15;

// from: { x, z }. edge: how far from the pond's edge to stand, below 0 is inside. body: tuning.body.
export function shoreFrom(scene, body, from, edge) {
  const { island } = scene, { pond } = island, way = Math.atan2(from.z - pond.z, from.x - pond.x);
  const free = (x, z, y) => {
    if (island.floor(x, z) - y > STEP * body.climb + body.step) return false;
    let yes = true; scene.solids(x, z, 4, (plant, wide) => { if (span(plant.x - x, plant.z - z) < wide + body.radius) yes = false; });
    return yes;
  };
  let best = null, least = 1e9;
  for (const side of SIDES) {
    const dx = Math.cos(way + side), dz = Math.sin(way + side);
    let r = pond.radius + 5; while (r > 1 && island.pondEdge(pond.x + dx * r, pond.z + dz * r) > edge) r -= 0.05;
    const x = pond.x + dx * r, z = pond.z + dz * r, far = span(x - from.x, z - from.z), n = Math.max(1, Math.ceil(far / STEP));
    if (far >= least || waterAt(island, pond.x + dx * (r - 0.7), pond.z + dz * (r - 0.7)) - island.floor(pond.x + dx * (r - 0.7), pond.z + dz * (r - 0.7)) < 0.03) continue;
    let y = island.floor(from.x, from.z), clear = true;
    for (let i = 1; i <= n && clear; i++) { const a = from.x + (x - from.x) * i / n, b = from.z + (z - from.z) * i / n; if (i * STEP > 0.3 || i === n) clear = free(a, b, y); y = island.floor(a, b); }
    if (clear) { least = far; best = { x, z }; }
  }
  return best;
}
