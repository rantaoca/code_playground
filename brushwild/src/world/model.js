// Turns a .spz file into a plant template, so trees or rocks made elsewhere can stand among the painted ones.
// To use one, give a plant in data/zones/ a "kind" such as "models/tree.spz". Its "size" is then its height in metres.
import { packSplat } from '../lib/pack.js';
import { hash } from '../lib/random.js';

// The largest splats show from anywhere, the finest only up close.
const LAYERS = [{ most: 500, reach: 1e4 }, { most: 3000, reach: 45 }, { most: 9000, reach: 15 }];

// Splats are flat lists: x y z, scale x y z, quaternion x y z w, r g b, opacity.
export function modelLayers(splats, { sway = 0 } = {}) {
  const solid = splats.filter((s) => s[13] > 0.05);
  if (!solid.length) return [];
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (const s of solid) for (let k = 0; k < 3; k++) { low[k] = Math.min(low[k], s[k]); high[k] = Math.max(high[k], s[k]); }
  const size = 1 / Math.max(1e-6, high[1] - low[1]), x = (low[0] + high[0]) / 2, z = (low[2] + high[2]) / 2;
  // Largest first. Splats of about the same size are mixed, so the far version covers the whole shape.
  const area = (s) => { const [a, b] = [s[3], s[4], s[5]].sort((p, q) => q - p); return Math.round(Math.log2(a * b * s[13] + 1e-12) * 2); };
  const order = solid.map((splat, i) => ({ splat, area: area(splat), mix: hash(i, 5) })).sort((a, b) => b.area - a.area || a.mix - b.mix);
  const layers = [];
  let from = 0;
  for (const { most, reach } of LAYERS) {
    const part = order.slice(from, from += most).map((o) => o.splat);
    if (!part.length) break;
    const words = new Uint32Array(part.length * 4);
    let radius = 0;
    part.forEach((s, i) => {
      const px = (s[0] - x) * size, py = (s[1] - low[1]) * size, pz = (s[2] - z) * size;
      radius = Math.max(radius, Math.hypot(px, py, pz) + Math.max(s[3], s[4], s[5]) * size * 2);
      packSplat(words, i, px, py, pz, s[6], s[7], s[8], s[9], s[3] * size, s[4] * size, s[5] * size, s[10], s[11], s[12], s[13]);
    });
    layers.push({ reach, sway, still: !sway, patch: { words, count: part.length, perStroke: 1, radius } });
  }
  return layers;
}

export async function loadModel(url, options) {
  const { PackedSplats } = await import('@sparkjsdev/spark'), file = new PackedSplats({ url }), splats = [];
  await file.initialized;
  file.forEachSplat((_, at, scale, turn, opacity, colour) => { splats.push([at.x, at.y, at.z, scale.x, scale.y, scale.z, turn.x, turn.y, turn.z, turn.w, colour.r, colour.g, colour.b, opacity]); });
  file.dispose();
  return modelLayers(splats, options);
}
