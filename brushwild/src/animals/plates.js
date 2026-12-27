// The coat of an animal with a hard shell, for coat.js: large plates with clean seams, a pattern on each plate, and
// scales on the skin. Like every pattern there, a shape tells how far inside it a point is, in metres.
import { mix, TAU } from '../lib/math.js';
import { hash, rng } from '../lib/random.js';

export function plates({ kind, coat, skin, shell, shape, bumps, cells, face }) {
  // The middle of the shell at the height of its rim, and its half sizes: across, up and along.
  const { part, middle, half } = kind.plates, c = shape.at(part, middle), side = shape.at(part, [half[0], middle[1], middle[2]])[0], top = shape.at(kind.plates.dome, [0, middle[1] + half[1], middle[2]])[1] - c[1], long = c[2] - shape.at(part, [0, middle[1], middle[2] + half[2]])[2];
  const random = rng(hash(coat.seed, 5)), many = random.pick([4, 5, 5, 6]), seeds = [], seam = mix(0.011, 0.019, coat.wide), out = mix(0.5, 0.62, random()), rim = mix(0.1, 0.14, random()), edges = random.pick([9, 11, 13]);
  // The middle of each plate: a row along the back, and one down each flank, half a plate further on.
  const put = (u, v, row) => {
    const l = Math.hypot(u, v), k = l > 0.94 ? 0.94 / l : 1, h = Math.sqrt(Math.max(0.02, 1 - (u * u + v * v) * k * k)), out = [u * k / side, h / top, -v * k / long], size = Math.hypot(...out), n = out.map((x) => x / size);
    // Across and along the plate, so a drawing on it isn't stretched on the steep sides.
    const w = Math.hypot(n[1], n[2]), a = [0, n[2] / w * -1, n[1] / w];
    seeds.push({ x: c[0] + u * k * side, y: c[1] + top * h, z: c[2] - v * k * long, row, a, b: [a[1] * n[2] - a[2] * n[1], a[2] * n[0], -a[1] * n[0]] });
  };
  for (let i = 0; i < many; i++) put(0, mix(0.76, -0.8, i / (many - 1)), 0);
  for (let i = 0; i < many - 1; i++) for (const s of [1, -1]) put(s * out, mix(0.76, -0.8, (i + 0.5) / (many - 1)) * 0.94, 1);
  const spot = { inside: -1, row: 0, x: 0, z: 0, wide: 1 };
  let known = null, on = -1;

  // Which plate a point lies on, and how far from its seams. The last answer is kept, since all layers ask for the same point.
  const plate = (p) => {
    if (known && known[0] === p.x && known[1] === p.y && known[2] === p.z) return spot;
    known = [p.x, p.y, p.z];
    on = Math.abs(skin.distance(p.x, p.y, p.z)) - Math.abs(shell.distance(p.x, p.y, p.z)) + 0.008; // above 0 on the shell
    const u = (p.x - c[0]) / side, v = (c[2] - p.z) / long, h = (p.y - c[1]) / top, rise = Math.atan2(h, Math.hypot(u, v)), over = (rise - rim) * side * 0.8;
    if (over > 0) {
      let best = null, near = 1e9, gap = 1e9;
      for (const q of seeds) { const d = (p.x - q.x) ** 2 + (p.y - q.y) ** 2 + (p.z - q.z) ** 2; if (d < near) { near = d; best = q; } }
      for (const q of seeds) if (q !== best) { const d = (p.x - q.x) ** 2 + (p.y - q.y) ** 2 + (p.z - q.z) ** 2; gap = Math.min(gap, (d - near) / 2 / Math.hypot(q.x - best.x, q.y - best.y, q.z - best.z)); }
      const dx = p.x - best.x, dy = p.y - best.y, dz = p.z - best.z;
      Object.assign(spot, { inside: Math.min(gap, over) - seam, row: best.row, x: dx * best.b[0] + dy * best.b[1] + dz * best.b[2], z: dy * best.a[1] + dz * best.a[2], wide: long / many });
    } else { // small plates around the edge
      const w = Math.atan2(u, v) / TAU * edges * 2, f = 0.5 - Math.abs(w - Math.floor(w) - 0.5);
      Object.assign(spot, { inside: Math.min(-over, f * TAU * side / (edges * 2), (rise + 0.13) * side * 0.8) - seam, row: 2, x: 0, z: 0, wide: 0.05 });
    }
    return spot;
  };
  const shellOnly = (get) => (p) => { const q = plate(p); return Math.min(on, get(q, p)); }, skinOnly = (get) => (p) => { plate(p); return Math.min(-on, get(p)); };
  const main = (get) => shellOnly((q, p) => (q.row === 2 ? -1 : get(q, p)));
  const blade = (p) => Math.abs(p.x) - side * 0.62; // out along the flippers
  const hand = Math.abs(shape.at('front', [0.62, 0, 0])[0]);

  return {
    // The seams, the edge and the underside take the light colour: everything on the shell that no plate covers.
    shell: (p) => { plate(p); return on; },
    under: skinOnly((p) => (-p.up - 0.25) * 0.1 - 0.02),
    // Around the neck it is dark, which shows when the head is drawn in.
    plates: shellOnly((q, p) => (c[2] - p.z > long * 0.45 && p.y < c[1] + 0.01 ? Math.max(q.inside, 0.115 * side / 0.47 - Math.hypot(p.x * 0.85, (p.y - c[1] * 0.74) * 1.15)) : q.inside)),
    // On each plate.
    centres: main((q) => q.inside - q.wide * mix(0.2, 0.42, coat.many)),
    rings: main((q) => 0.013 + 0.006 * coat.many - Math.abs(q.inside - q.wide * mix(0.26, 0.4, coat.low))),
    rays: main((q) => { const a = Math.atan2(q.x, q.z - q.wide * 0.62), r = Math.hypot(q.x, q.z - q.wide * 0.62), n = 9 + Math.round(coat.many * 5), f = a / TAU * n; return Math.min((mix(0.2, 0.3, coat.wide) - Math.abs(f - Math.floor(f) - 0.5)) * TAU * r / n, q.inside - 0.008, r - 0.05); }),
    stars: main((q) => { const a = Math.atan2(q.x, q.z), r = Math.hypot(q.x, q.z), n = 5 + Math.round(coat.many); return Math.min(q.inside - 0.01, (q.wide * (0.5 + 0.17 * Math.cos(a * n)) - r) * 0.8); }),
    marble: main((q, p) => Math.min(q.inside - 0.006, (0.13 - Math.abs(bumps(p.x + coat.wild, p.y, p.z, 5 + 3 * coat.many))) * 0.16)),
    dots: main((q, p) => Math.min(q.inside - 0.012, cells(p.x, p.y, p.z, mix(0.07, 0.1, coat.many), 0.8, false) + 0.004)),
    spine: shellOnly((q) => (q.row === 0 ? q.inside : -1)),
    flanks: shellOnly((q) => (q.row === 1 ? q.inside : -1)),
    rim: shellOnly((q) => (q.row === 2 ? q.inside : -1)),
    // On the skin: large scales, freckles, painted flipper tips, a cap and rosy cheeks.
    scales: skinOnly((p) => Math.min(cells(p.x * 1.6, p.y * 0.5, p.z, mix(0.085, 0.13, coat.high), 0.92, false) + 0.012, Math.max(blade(p), (p.a + c[2] - long * 1.1) * 0.6), (p.up - 0.1) * 0.2, face ? Math.hypot(Math.abs(p.x) - face.eye[0], p.y - face.eye[1], p.z - face.eye[2]) - face.r * 1.35 : 1)),
    freckles: skinOnly((p) => Math.min(cells(p.x, p.y, p.z, 0.075, 0.55, false) - 0.004, (p.up - 0.05) * 0.2, face ? Math.hypot(Math.abs(p.x) - face.eye[0], p.y - face.eye[1], p.z - face.eye[2]) - face.r * 1.3 : 1)),
    tips: skinOnly((p) => Math.abs(p.x) - hand * mix(1, 1.2, coat.high) + 0.012 * p.slow),
    cap: skinOnly((p) => (face ? Math.min(p.y - face.eye[1] - face.r * mix(0.62, 0.95, coat.high) - 0.25 * Math.max(0, Math.abs(p.x) - 0.05) + 0.008 * p.slow, face.eye[2] + 0.02 + 0.25 - p.z) : -1)),
    cheeks: skinOnly((p) => (face ? face.r * 0.4 - Math.hypot(Math.abs(p.x) - face.eye[0] * 0.98, (p.y - face.eye[1] + face.r * 1.3) * 1.35, (p.z - face.eye[2] + face.r * 0.1) * 1) : -1)),
  };
}
