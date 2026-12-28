// The jungle's plants, rocks and ruins, painted like those in ../plants.js. Dense leaves are many strokes on top of each other,
// which is what a phone's graphics chip pays for. So the wide, soft strokes of a plant go as you come near, and what takes over
// is small and crisp. inner and reach of each layer are in metres. shut: it lies on a closed body, so its far side isn't drawn.
import { hex, mix, mixColour } from '../../lib/math.js';

const UP = [0, 1, 0];
export const C = Object.fromEntries(Object.entries({
  ink: '#173f45', deep: '#1c5450', shade: '#2a6a5c', body: '#35855a', leaf: '#5ba457', sun: '#a5cd62', glow: '#e0ec9c', cool: '#3b8387',
  bark: '#8b8276', barkSun: '#c6bca4', barkShade: '#4f5566', barkDeep: '#3b4757', moss: '#6d9a50', mossSun: '#a9c566', vine: '#3f7748', vineSun: '#86ad55',
  rock: '#8f9a98', rockSun: '#cfd6c4', rockShade: '#5a6b80', rockDeep: '#435369',
  stone: '#a5a295', stoneSun: '#e6e0ca', stoneShade: '#6b788a', joint: '#39475a',
  magenta: '#d4418e', rose: '#f07fae', violet: '#8b6fd0', lilac: '#c5b1ee', white: '#fffdf2', cream: '#fbf0bf', yellow: '#f0dc5a', crimson: '#a8246a', sky: '#79b9e2',
  light: '#f6fbd2',
}).map(([k, v]) => [k, hex(v)]));

export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
// Lit from one side, blue in the shade. light: -1 to 1.
const wood = (light) => (light > 0 ? mixColour(C.bark, C.barkSun, Math.min(1, light)) : mixColour(C.bark, C.barkDeep, Math.min(1, -light)));

// A flat shelf of leaves: ink-dark and cool underneath, bright on top. Jungle crowns are stacks of these.
export function shelf(brush, random, cx, cy, cz, rx, ry, count, size, { alpha = 1.35, long = 1.6, shell = 0.8, light = 0 } = {}) {
  for (let i = 0; i < count; i++) {
    const y = 1 - 1.72 * ((i + 0.5) / count), r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996 + random();
    const n = [Math.cos(a) * r, y, Math.sin(a) * r], k = shell + (1 - shell) * random(), high = y * 0.5 + 0.46 + light + brush.random.bell() * 0.24;
    const tone = high < 0.32 ? mixColour(C.ink, C.shade, Math.max(0, high / 0.32)) : high < 0.68 ? mixColour(C.shade, C.leaf, (high - 0.32) / 0.36) : mixColour(C.leaf, C.sun, Math.min(1, (high - 0.68) / 0.32));
    brush.colour(random() < 0.13 ? mixColour(tone, C.cool, 0.5) : tone).shift(brush.random.bell() * 0.03);
    brush.dab(cx + n[0] * rx * k, cy + n[1] * ry * k, cz + n[2] * rx * k, n[0] * 0.6, n[1] + 0.3, n[2] * 0.6, size * (0.75 + 0.5 * random()), alpha, long);
  }
}

// A round trunk or branch between two points, in a few wide strokes.
export function limb(brush, random, from, to, wide, { mossy = 0.25, alpha = 1.5, pieces = 1, sides = 3, dim = 0 } = {}) {
  const d = minus(to, from), long = Math.hypot(...d) / pieces;
  for (let p = 0; p < pieces; p++) {
    const t = (p + 0.5) / pieces, m = [0, 1, 2].map((i) => mix(from[i], to[i], t)), w = Array.isArray(wide) ? mix(wide[0], wide[1], t) : wide;
    for (let s = 0; s < sides; s++) {
      const a = s / sides * 6.283 + 0.5, c = Math.cos(a), z = Math.sin(a), tone = wood((c * 0.55 + z * 0.45) * 1.1 - dim);
      brush.colour(random() < mossy ? mixColour(tone, c + z > 0 ? C.mossSun : C.moss, 0.6) : tone).shift(brush.random.bell() * 0.04);
      brush.stroke(m[0] + c * w * 0.34, m[1], m[2] + z * w * 0.34, ...d, c, 0.05, z, long * 1.2, w * 0.92, alpha);
    }
  }
}

// The same trunk as you see it close by: short strokes that lie on it all around, so its sides are sharp. at(t) is the middle of
// the trunk and radius(t) half its width.
export function bark(brush, random, at, radius, rings, per, { mossy = 0.25, from = 0, to = 1, fine = 0 } = {}) {
  for (let i = 0; i < rings; i++) {
    const t = mix(from, to, (i + 0.5) / rings), high = (at(to)[1] - at(from)[1]) / rings, turn = random() * 6.283;
    for (let k = 0; k < per; k++) {
      const a = turn + k / per * 6.283, x = Math.cos(a), z = Math.sin(a), up = random.bell() * high * 0.35, m = at(t), r = radius(t), light = (x * 0.55 + z * 0.45) * 1.15 + brush.random.bell() * 0.2, green = random() < mossy * (light > 0 ? 1.3 : 0.8);
      brush.colour(green ? mixColour(C.moss, light > 0.1 ? C.mossSun : C.shade, 0.3 + 0.5 * random()) : wood(light)).shift(brush.random.bell() * 0.04);
      if (fine && random() < fine) { brush.colour(random() < 0.6 ? mixColour(wood(light), C.barkDeep, 0.7) : mixColour(wood(light), C.barkSun, 0.6)).stroke(m[0] + x * r * 1.03, m[1] + up, m[2] + z * r * 1.03, random.bell() * 0.2, 1, random.bell() * 0.2, x, 0, z, high * (0.8 + 0.9 * random()), 0.035 + 0.04 * random(), 1.2); continue; }
      brush.stroke(m[0] + x * r * 0.96, m[1] + up, m[2] + z * r * 0.96, random.bell() * 0.12, 1, random.bell() * 0.12, x, 0, z, high * 1.25, r * 6.283 / per * 1.2, 1.8);
    }
  }
}

// At arm's length the strokes above are blurs as wide as your head. ARM is where they go, and a skin of small ones takes over,
// with thin cracks and ridges. It covers the wood by itself, and each stroke is one splat, so there is no more paint on a pixel.
export const ARM = { skin: { reach: 6, skin: true }, line: { reach: 5, skin: true, bias: -0.3 }, gone: 6.4 };
// spots: { p, n, d, u, v } each, where a stroke lies, the way out of the wood, the way its grain runs, and its place on the surface.
export function skin(brush, line, spots, { long = 0.42, wide = 0.12, mossy = 0.25, cracks = 0.8, dim = 0, tone = wood } = {}) {
  const { random } = brush;
  const at = random() * 9;
  for (const { p, n, d, u, v } of spots) {
    const patch = Math.sin(u * 2.3 + at) * 0.5 + Math.sin(v * 1.9 + u * 1.3 + at * 2) * 0.5, light = (n[0] * 0.55 + n[2] * 0.45) * 1.15 - dim + n[1] * 0.4 + patch * 0.12 + brush.random.bell() * 0.1, green = patch * 0.5 + 0.5 + random.bell() * 0.12 < mossy * (light > 0 ? 1.25 : 0.85);
    const own = green ? mixColour(light > 0.1 ? C.moss : C.shade, light > 0.1 ? C.mossSun : C.moss, 0.15 + 0.6 * random()) : tone(light);
    brush.colour(own).shift(brush.random.bell() * 0.035).stroke(...p, ...d.map((x) => x + random.bell() * 0.06), ...n, long * (1.1 + 0.3 * random()), wide * 0.6, 1.95);
    if (random() > cracks) continue;
    const dark = random() < 0.62, slip = [0, 1, 2].map((k) => p[k] + n[k] * 0.012 + d[k] * random.bell() * long * 0.4), way = d.map((x) => x + random.bell() * 0.12);
    line.colour(green ? mixColour(own, dark ? C.ink : C.glow, dark ? 0.45 : 0.3) : mixColour(own, dark ? C.barkDeep : C.barkSun, dark ? 0.7 : 0.4)).stroke(...slip, ...way, ...n, long * (0.4 + 0.9 * random()), 0.004 + 0.007 * random(), 1.95);
  }
}
// Spots all around a trunk. at and radius as for bark().
export function around({ random }, at, radius, { from = 0, to = 1, long = 0.42, wide = 0.12 } = {}) {
  const spots = [], tall = at(to)[1] - at(from)[1], rows = Math.ceil(tall / long / 0.78);
  for (let i = 0; i < rows; i++) {
    const t = mix(from, to, (i + 0.5) / rows), per = Math.max(5, Math.round(radius(t) * 6.283 / wide)), a = minus(at(Math.min(1, t + 0.03)), at(Math.max(0, t - 0.03))), d = unit(a);
    for (let k = 0; k < per; k++) {
      const w = (k + (i % 2) * 0.5 + random.bell() * 0.3) / per * 6.283, n = [Math.cos(w), 0, Math.sin(w)], q = t + random.bell() * 0.3 * (to - from) / rows, m = at(q), r = radius(q) * 0.97;
      spots.push({ p: [m[0] + n[0] * r, m[1], m[2] + n[2] * r], n, d, u: w, v: m[1] });
    }
  }
  return spots;
}

// A rope of vine hanging between two heights, with leaves on it.
export function rope(brush, random, x, z, top, low, leafy, thick = 0.07) {
  const long = top - low, parts = Math.max(1, Math.round(long / 2.6)), lean = random.bell() * 0.35;
  const at = (t) => [x + lean * t * long * 0.12 + Math.sin(t * 3 + x) * 0.12, top - t * long, z + Math.cos(t * 2.4 + z) * 0.12];
  for (let i = 0; i < parts; i++) {
    const a = at(i / parts), b = at((i + 1) / parts), d = minus(b, a), m = at((i + 0.5) / parts);
    brush.colour(mixColour(C.vine, C.vineSun, random() * 0.6)).shift(brush.random.bell() * 0.04).stroke(...m, ...d, 0.6, 0, 0.8, long / parts * 1.15, thick, 1.4);
  }
  for (let i = 0; i < leafy; i++) {
    const p = at(random()), a = random() * 6.283;
    brush.colour(mixColour(C.body, C.sun, random() * 0.8)).stroke(p[0] + Math.cos(a) * 0.12, p[1], p[2] + Math.sin(a) * 0.12, Math.cos(a) * 0.7, -0.8, Math.sin(a) * 0.7, Math.cos(a), 0.6, Math.sin(a), 0.3, 0.15, 1.5);
  }
}

// A giant with buttress roots: a bare trunk like a pillar, and a crown in storeys far above.
function giant(random, layer, variant) {
  const tall = [19, 21, 17][variant], girth = [1.55, 1.75, 1.4][variant], spread = [6.4, 7, 6.8][variant], bare = tall * [0.56, 0.6, 0.5][variant];
  const low = layer(5, { reach: 1e4, inner: 15, shut: true }), far = layer(4, { reach: 1e4, inner: 18, sway: 0.0025 }), mid = layer(4, { reach: 60, sway: 0.003 }), near = layer(3, { reach: 25, inner: ARM.gone, shut: true }), close = layer(3, { reach: 9, inner: ARM.gone, shut: true, bias: -0.5 }), arm = layer(1, ARM.skin), line = layer(1, ARM.line);
  const lean = [random.bell() * 0.9, random.bell() * 0.9], trunk = (t) => [lean[0] * t * t, bare * t, lean[1] * t * t], radius = (t) => girth * mix(0.5, 0.31, t);
  limb(low, random, [0, 0, 0], trunk(0.5), [girth * 1.05, girth * 0.76], { pieces: 2, mossy: 0.4 });
  limb(low, random, trunk(0.45), trunk(1.02), [girth * 0.78, girth * 0.62], { pieces: 2, mossy: 0.15 });
  bark(near, random, trunk, radius, 12, 10, { mossy: 0.22 });
  bark(close, random, trunk, radius, 15, 20, { mossy: 0.3, to: 0.4, fine: 0.86 });
  skin(arm, line, around(arm, trunk, radius, { to: 5.2 / bare, long: 0.46, wide: 0.1 }), { long: 0.46, wide: 0.1, mossy: 0.3 });
  // Buttresses: tall thin fins that run out into roots, painted on both sides, with a lit edge.
  const fins = [6, 7, 5][variant];
  for (let i = 0; i < fins; i++) {
    const a = i / fins * 6.283 + random() * 0.5, out = [Math.cos(a), Math.sin(a)], reach = (2.1 + random() * 1.3) * girth / 1.5, high = 2.5 + random() * 1.9, side = [-out[1], out[0]];
    const top = (t) => high * (1 - t) ** 1.8 + 0.1, place = (t) => girth * 0.3 + reach * t;
    low.colour(wood(out[0] * 0.5 + out[1] * 0.4)).stroke(out[0] * place(0.3), top(0.3) * 0.5, out[1] * place(0.3), out[0], -high / reach * 0.9, out[1], side[0], 0, side[1], reach * 1.15, high * 0.5, 1.5);
    for (const s of [-1, 1]) for (let k = 0; k < 5; k++) {
      const t = (k + 0.5) / 5, x = place(t), y = top(t), shine = (side[0] * 0.55 + side[1] * 0.45) * s * 1.2 + (out[0] * 0.55 + out[1] * 0.45) * 0.25;
      for (let q = 0; q < (y > 1.1 ? 2 : 1); q++) {
        const parts = y > 1.1 ? 2 : 1, h = y / parts; near.colour(random() < 0.3 ? mixColour(wood(shine), C.moss, 0.6) : wood(shine)).shift(near.random.bell() * 0.04);
        near.stroke(out[0] * x + side[0] * s * 0.08, h * (q + 0.48), out[1] * x + side[1] * s * 0.08, -out[0] * 0.35, y / reach + 0.35, -out[1] * 0.35, side[0] * s, 0.06, side[1] * s, h * 1.1, reach / 5 * 1.25, 1.8);
      }
      for (let q = 0; q < 10; q++) { // cracks, light ridges and moss, following the wood
        const u = t + (random() - 0.5) * 0.2, v = random(), w = place(u), h = top(u) * v * 0.95, kind = random(); close.colour(kind < 0.45 ? mixColour(wood(shine), C.barkDeep, 0.65) : kind < 0.8 ? mixColour(wood(shine), C.barkSun, 0.55) : C.moss).shift(close.random.bell() * 0.04);
        close.stroke(out[0] * w + side[0] * s * 0.12, h, out[1] * w + side[1] * s * 0.12, -out[0] * 0.5, y / reach + 0.35, -out[1] * 0.5, side[0] * s, 0, side[1] * s, 0.3 + 0.5 * random(), 0.025 + 0.04 * random(), 1.4, random.bell() * 0.05);
      }
    }
    const dice = arm.random, spots = [], slope = (t) => unit([out[0] * reach * 0.06, top(t + 0.06) - top(t), out[1] * reach * 0.06]);
    for (const s of [-1, 1]) for (let k = 0, cols = Math.ceil((reach + 0.4) / 0.1); k < cols; k++) { // the grain runs along the edge above it, and down into the ground
      const t = Math.min(1.1, (k + 0.5) / cols * 1.12), tall = top(Math.min(1, t)), rows = Math.max(1, Math.round(tall / 0.33)), n = [side[0] * s, 0.08, side[1] * s];
      for (let q = 0; q < rows; q++) { const h = tall * (q + 0.35 + (k % 2) * 0.4 + dice.bell() * 0.15) / rows, x = place(t); if (x < radius(h / bare) * 0.93) continue; // inside the trunk
        const thick = 0.07 + 0.08 * (1 - h / tall), d = slope(Math.min(1, t)), run = h / tall; spots.push({ p: [out[0] * x + n[0] * thick, h, out[1] * x + n[2] * thick], n, d: unit([d[0] * (0.25 + run), d[1] - 0.6 * (1 - run), d[2] * (0.25 + run)]), u: a + s + t * 2.4, v: h * 1.6 }); }
    }
    skin(arm, line, spots, { long: 0.42, wide: 0.1, mossy: 0.32 });
    for (let k = 0; k < 14; k++) for (const s of [-1, 0, 1]) { // the edge on top
      const t = (k + 0.5 + s * 0.3) / 14 * 1.08, x = place(t), d = slope(Math.min(1, t)), up = [-out[0] * d[1], Math.hypot(d[0], d[2]), -out[1] * d[1]], n = unit([up[0] + side[0] * s, up[1], up[2] + side[1] * s]); if (x < radius(top(Math.min(1, t)) / bare) * 0.93) continue;
      arm.colour(mixColour((side[0] + side[1] * 0.8) * s > -0.2 ? C.barkSun : C.bark, s ? C.moss : C.mossSun, 0.1 + 0.7 * dice())).shift(dice.bell() * 0.05).stroke(out[0] * x + side[0] * s * 0.06, top(Math.min(1, t)) + 0.02 - Math.abs(s) * 0.03, out[1] * x + side[1] * s * 0.06, ...d, ...n, 0.38, 0.03, 1.95);
    }
    for (let k = 0; k < 6; k++) { const t = k / 6, u = (k + 1) / 6, m = [out[0] * place((t + u) / 2), (top(t) + top(u)) / 2 + 0.02, out[1] * place((t + u) / 2)], d = [out[0] * reach / 6, top(u) - top(t), out[1] * reach / 6]; near.colour(mixColour(C.barkSun, C.mossSun, 0.2 + 0.8 * random())).stroke(...m, ...d, ...unit([-out[0] * d[1], reach / 6, -out[1] * d[1]]), Math.hypot(...d) * 1.15, 0.15, 1.6); }
    close.colour(C.moss).stroke(out[0] * (reach + 0.75), 0.08, out[1] * (reach + 0.75), ...unit([out[0], -0.1, out[1]]), 0, 1, 0, 1.3, 0.16, 1.3, random.bell() * 0.3);
  }
  // Storeys of leaves on wide branches.
  const top = trunk(1), shelves = [];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.39996 + variant, storey = i < 4 ? 0 : i < 7 ? 1 : 2, ring = [0.68, 0.48, i === 7 ? 0.05 : 0.34][storey];
    shelves.push([top[0] + Math.cos(a) * spread * ring, bare + (tall - bare) * [0.18, 0.55, 0.86][storey] + random.bell() * 0.5, top[2] + Math.sin(a) * spread * ring, spread * [0.46, 0.42, 0.4][storey], storey]);
  }
  for (const [x, y, z, r, storey] of shelves) {
    if (storey < 2) limb(far, random, [top[0], bare * (storey ? 1.04 : 0.93), top[2]], [mix(top[0], x, 0.75), y - r * 0.2, mix(top[2], z, 0.75)], [0.42, 0.2], { mossy: 0.3, sides: 2, dim: 0.6 });
    shelf(far, random, x, y, z, r * 0.84, r * 0.32, 7, r * 0.82, { shell: 0.72, light: (storey - 1) * 0.07, alpha: 1.45 });
    shelf(mid, random, x, y, z, r * 0.7, r * 0.24, 3, r * 0.58, { light: (storey - 1) * 0.07 - 0.2, alpha: 1.6 });
    shelf(mid, random, x, y, z, r * 1.05, r * 0.44, 24, r * 0.25, { light: (storey - 1) * 0.07, alpha: 1.6 });
  }
  for (let i = 0; i < 9; i++) {
    const [x, y, z, r] = shelves[i % 7], a = random() * 6.283, q = r * (0.3 + 0.5 * random()), end = 2.4 + random() * bare * 0.5;
    rope(mid, random, x + Math.cos(a) * q, z + Math.sin(a) * q, y - r * 0.15, end, i < 4 ? 2 : 5, i < 4 ? 0.13 : 0.08);
  }
}

// The storey below: slim trees with a broad umbrella, and vines that hang down in curtains.
function canopy(random, layer, variant) {
  const tall = [11, 13.5, 9][variant], spread = [3.8, 3.6, 4.3][variant], girth = [0.42, 0.5, 0.46][variant];
  const low = layer(4, { reach: 1e4, inner: 12, shut: true }), far = layer(3, { reach: 1e4, inner: 18, sway: 0.005 }), mid = layer(4, { reach: 50, sway: 0.006 }), near = layer(3, { reach: 15, inner: ARM.gone, shut: true }), close = layer(3, { reach: 6, inner: ARM.gone, shut: true, bias: -0.3 }), arm = layer(1, ARM.skin), line = layer(1, ARM.line);
  // The trunk runs on into its crown, past the height where the first branches leave it (t = 1).
  const bend = [random.bell() * 1.6, random.bell() * 1.6], trunk = (t) => [bend[0] * t * t, tall * 0.62 * t - 0.1, bend[1] * t * t], girthAt = (t) => girth * mix(0.56, 0.33, Math.sqrt(Math.min(1, t))) * (1 - 0.55 * Math.max(0, t - 1) / 0.5), fork = trunk(1);
  limb(low, random, trunk(0), trunk(0.5), [girth * 1.2, girth * 0.85], { sides: 2 }); limb(low, random, trunk(0.42), trunk(1.02), [girth * 0.88, girth * 0.66], { sides: 2 });
  bark(near, random, trunk, girthAt, 12, 8, { mossy: 0.2 }); bark(close, random, trunk, girthAt, 12, 11, { mossy: 0.3, to: 0.6, fine: 0.9 });
  skin(arm, line, around(arm, trunk, girthAt, { to: Math.min(1, 5 / (tall * 0.62)), long: 0.4, wide: 0.08 }), { long: 0.4, wide: 0.08, mossy: 0.26 });
  const shelves = [];
  for (let i = 0; i < 5; i++) {
    const a = i * 2.39996 + variant * 2, ring = i === 0 ? 0.08 : 0.42 + 0.2 * (i % 2);
    shelves.push([fork[0] + Math.cos(a) * spread * ring, tall * (i === 0 ? 0.95 : 0.7 + 0.055 * i), fork[2] + Math.sin(a) * spread * ring, spread * (0.47 + 0.1 * random())]);
  }
  shelves.forEach(([x, y, z, r], i) => {
    if (i) limb(mid, random, trunk(0.92 + 0.07 * i), [x, y - r * 0.15, z], [0.17, 0.08], { sides: 1, dim: 1.15 });
    shelf(far, random, x, y, z, r * 0.88, r * 0.34, i ? 4 : 5, r * (i ? 0.93 : 0.84), { shell: 0.7, light: -0.04, alpha: 1.45 }); // 21 strokes, or 63 splats: hundreds of these trees are in sight, and up to 64 splats cost the same
    shelf(mid, random, x, y, z, r * 0.7, r * 0.26, 3, r * 0.6, { light: -0.22, alpha: 1.6 }); // what fills the middle once the wide ones are gone
    shelf(mid, random, x, y, z, r * 1.07, r * 0.46, 22, r * 0.28, { alpha: 1.6 });
  });
  for (let i = 0; i < 6; i++) {
    const [x, y, z, r] = shelves[1 + i % 4], a = random() * 6.283;
    rope(mid, random, x + Math.cos(a) * r * 0.7, z + Math.sin(a) * r * 0.7, y - 0.2, Math.max(2.3, tall * (0.2 + 0.25 * random())), i < 3 ? 2 : 6, 0.08);
  }
  limb(low, random, trunk(0.9), trunk(1.45), [girth * 0.62, girth * 0.36], { sides: 1, dim: 0.5 }); bark(near, random, trunk, girthAt, 5, 8, { mossy: 0.2, from: 1, to: 1.42 }); // the piece inside the crown
}

// One arching feather of a fern: a rib with leaflets on both sides. detail 0 paints it in broad strokes.
function feather(brush, random, crown, a, long, rise, fall, wide, detail, sun = 0) {
  const dir = [Math.cos(a), Math.sin(a)], across = [-dir[1], 0, dir[0]];
  const at = (t) => [crown[0] + dir[0] * long * (t - 0.15 * t * t), crown[1] + rise * long * t - fall * long * t * t, crown[2] + dir[1] * long * (t - 0.15 * t * t)];
  if (!detail) {
    for (let k = 0; k < 2; k++) {
      const t = (k + 0.55) / 2, p = at(t), d = minus(at(t + 0.12), at(t - 0.12)), n = unit(cross(across, d)), up = n[1] < 0 ? n.map((v) => -v) : n, w = wide * Math.sin(Math.PI * (0.18 + t * 0.72));
      brush.colour(mixColour(mixColour(C.shade, C.body, random()), mixColour(C.leaf, C.sun, sun), 0.15 + 0.7 * t * random() + sun * 0.4)).shift(brush.random.bell() * 0.04).stroke(p[0], p[1], p[2], ...d, ...up, long * 0.6, w * 0.9, 1.35, 0, long * 0.05);
    }
    return;
  }
  for (let k = 1; k < detail; k++) for (const s of [-1, 1]) {
    const t = (k + random() * 0.5) / detail, p = at(t), d = unit(minus(at(t + 0.05), at(t - 0.05))), leaf = wide * 0.62 * Math.sin(Math.PI * (0.14 + t * 0.8));
    const w = unit([across[0] * s + d[0] * 0.5, d[1] * 0.5 - 0.22, across[2] * s + d[2] * 0.5]);
    brush.colour(mixColour(s > 0 ? C.sun : C.leaf, C.body, Math.min(1, 0.15 + random() * 0.8 - sun * 0.4))).shift(random() * 0.05);
    brush.stroke(p[0] + w[0] * leaf * 0.5, p[1] + w[1] * leaf * 0.5, p[2] + w[2] * leaf * 0.5, ...w, ...unit(cross(w, d)), leaf, leaf * 0.27, 1.6);
  }
}

function treefern(random, layer, variant) {
  const tall = [3.4, 2.4, 4.4][variant], far = layer(4, { reach: 150, inner: 10, sway: 0.012 }), mid = layer(3, { reach: 32, sway: 0.014 }), near = layer(3, { reach: 13, inner: ARM.gone, shut: true }), arm = layer(1, ARM.skin), line = layer(1, ARM.line);
  const lean = random.bell() * 0.7, crown = [lean, tall, lean * 0.4], trunk = (t) => [lean * t, tall * t - 0.1, lean * 0.4 * t];
  limb(far, random, trunk(0), crown, [0.34, 0.24], { mossy: 0.5, pieces: 1 });
  bark(near, random, trunk, (t) => mix(0.17, 0.12, t), 9, 6, { mossy: 0.5, fine: 0.4 });
  skin(arm, line, around(arm, trunk, (t) => mix(0.17, 0.12, t), { long: 0.22, wide: 0.06 }), { long: 0.22, wide: 0.06, mossy: 0.45, dim: 0.3 });
  for (let i = 0; i < 11; i++) {
    const a = i / 11 * 6.283 * 1.618 * 3, young = i % 4 === 0, long = (young ? 1.5 : 2.3) * (0.85 + 0.3 * random()), rise = young ? 1 : 0.55 + 0.25 * random(), fall = young ? 0.7 : 0.85 + 0.3 * random();
    feather(far, random, crown, a, long, rise, fall, long * 0.3, 0, young ? 0.5 : 0.1);
    feather(mid, random, crown, a, long, rise, fall, long * 0.36, 13, young ? 0.5 : 0.1);
  }
}

function fern(random, layer, variant) {
  const size = [0.95, 1.2, 0.72][variant], n = [7, 8, 6][variant];
  const far = layer(4, { reach: 44, inner: 7, sway: 0.03 }), near = layer(3, { reach: 13, sway: 0.03 });
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + random() * 0.4, long = size * (0.8 + 0.4 * random()), rise = 0.75 + 0.45 * random(), fall = 0.75 + 0.3 * random();
    feather(far, random, [0, 0.04, 0], a, long, rise, fall, long * 0.38, 0, variant === 2 ? 0.5 : 0.15);
    feather(near, random, [0, 0.05, 0], a, long, rise, fall, long * 0.44, 10, variant === 2 ? 0.5 : 0.15);
  }
}

// Leaves as large as a shield on tall stems: what hides you, and what the animals come out of. From afar each leaf is one
// stroke in the shade and one in the light. Close by it is cut out of short strokes across it, so its edge and its ribs are sharp.
function broadleaf(random, layer, variant) {
  const n = [7, 9, 6][variant], tall = [1.05, 0.7, 1.22][variant], big = [0.8, 0.55, 0.88][variant];
  const far = layer(5, { reach: 58, inner: 8, sway: 0.022 }), near = layer(3, { reach: 17, sway: 0.022 });
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + random() * 0.5, out = 0.2 + 0.55 * Math.sqrt(i / n) * tall, h = tall * (1.05 - 0.62 * (i / n)) + random() * 0.15, dir = [Math.cos(a), Math.sin(a)];
    const x = dir[0] * out, z = dir[1] * out, droop = 0.3 + 0.45 * random(), d = unit([dir[0], -droop, dir[1]]), nrm = unit([dir[0] * droop, 1, dir[1] * droop]), size = big * (0.75 + 0.45 * random());
    const m = [x + d[0] * size * 0.42, h + d[1] * size * 0.42, z + d[2] * size * 0.42], side = unit(cross(nrm, d)), tone = mixColour(C.body, variant === 1 ? C.sun : mixColour(C.leaf, C.sun, 0.45), random());
    const lie = (t, u, up = 0) => [0, 1, 2].map((k) => m[k] + d[k] * t * size + side[k] * u * size + nrm[k] * (up - size * 0.32 * t * t - size * 0.5 * u * u)), wideAt = (t) => 0.3 * Math.sqrt(Math.max(0, 1 - (t * 2) ** 2)) * (1 - 0.35 * t);
    far.colour(mixColour(C.ink, C.shade, random())).stroke(m[0], m[1] - 0.05, m[2], ...d, ...nrm, size, size * 0.52, 1.6, 0, size * 0.1);
    far.colour(mixColour(tone, C.glow, 0.08)).shift(far.random.bell() * 0.03).stroke(m[0] + side[0] * size * 0.05, m[1] + size * 0.03, m[2] + side[2] * size * 0.05, ...d, ...nrm, size * 0.92, size * 0.4, 1.75, 0, size * 0.1);
    for (let k = 0; k < 9; k++) for (const s of [-1, 1]) { // strokes from the rib to the edge, one side in the light
      const t = (k + 0.5) / 9 - 0.5, w = wideAt(t); if (w < 0.05) continue;
      const p = lie(t, s * w * 0.5), v = unit([0, 1, 2].map((q) => side[q] * s + d[q] * 0.45 - nrm[q] * w * 0.7)), light = s > 0 ? 0.2 : -0.32;
      near.colour(light > 0 ? mixColour(tone, C.glow, light + 0.12 * random()) : mixColour(tone, C.shade, -light + 0.2 * random())).shift((k % 2 - 0.5) * 0.05);
      near.stroke(...p, ...v, ...nrm, w * size * 1.2, size * 0.14, 1.9);
    }
    const tip = lie(0.52, 0), root = lie(-0.5, 0); near.colour(C.glow).stroke(...lie(0, 0, 0.012), ...minus(tip, root), ...nrm, size * 0.95, 0.022, 1.6, 0, size * 0.09);
    near.colour(tone).stroke(...lie(0.47, 0), ...d, ...nrm, size * 0.24, size * 0.09, 1.9);
    near.colour(C.body).stroke(x * 0.55, h * 0.5, z * 0.55, x, h * 1.5, z, -dir[1], 0, dir[0], Math.hypot(x, h), 0.04, 1.6);
  }
}

// Tall flowering plants: standing sprays between paddle leaves.
function bloom(random, layer, variant) {
  const [petal, tip, eye] = [[C.magenta, C.rose, C.cream], [C.violet, C.lilac, C.white], [C.yellow, C.cream, C.sun]][variant];
  const far = layer(4, { reach: 70, inner: 5, sway: 0.025 }), near = layer(3, { reach: 14, sway: 0.025 });
  for (let i = 0; i < 7; i++) {
    const a = i * 2.39996 + random() * 0.4, h = 1.0 + random() * 0.6, lean = 0.3 + random() * 0.3, d = unit([Math.cos(a) * lean, 1, Math.sin(a) * lean]), n = unit([Math.cos(a), -lean, Math.sin(a)]), tone = mixColour(C.shade, C.leaf, random());
    far.colour(tone).stroke(d[0] * h * 0.6, h * 0.55, d[2] * h * 0.6, ...d, ...n, h * 0.9, 0.24, 1.6, 0, 0.16);
    near.colour(tone).stroke(d[0] * h * 0.6, h * 0.55, d[2] * h * 0.6, ...d, ...n, h * 0.95, 0.2, 1.9, 0, 0.16);
    near.colour(C.sun).stroke(d[0] * h * 0.61, h * 0.56, d[2] * h * 0.61, ...d, ...n, h * 0.85, 0.02, 1.3, 0, 0.16);
  }
  for (let i = 0; i < 5; i++) {
    const a = i * 1.35 + variant, r = 0.2 + random() * 0.38, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 1.25 + random() * 0.55;
    near.colour(C.body).stroke(x * 0.7, h * 0.5, z * 0.7, x * 0.6, h, z * 0.6, 0, 0, 1, h, 0.035, 1.5);
    for (let k = 0; k < 6; k++) {
      const t = k / 6, b = k * 2.4 + a, w = 0.24 * (1 - t * 0.6), y = h - 0.2 + t * 0.5;
      if (k % 2 === 0) far.colour(mixColour(petal, tip, t * 0.8 + random() * 0.2)).shift(far.random.bell() * 0.03).stroke(x + Math.cos(b) * w * 0.35, y + 0.04, z + Math.sin(b) * w * 0.35, Math.cos(b), 0.7, Math.sin(b), -Math.cos(b) * 0.6, 1, -Math.sin(b) * 0.6, w * 1.5, w * 0.8, 1.6);
      near.colour(mixColour(petal, tip, t * 0.8 + random() * 0.2)).stroke(x + Math.cos(b) * w * 0.45, y, z + Math.sin(b) * w * 0.45, Math.cos(b), 0.7, Math.sin(b), -Math.cos(b) * 0.6, 1, -Math.sin(b) * 0.6, w * 1.2, w * 0.45, 1.9);
      near.colour(k % 2 ? eye : tip).stroke(x + Math.cos(b) * w * 0.7, y + 0.06, z + Math.sin(b) * w * 0.7, Math.cos(b), 0.9, Math.sin(b), -Math.cos(b), 1, -Math.sin(b), w * 0.7, 0.03, 1.5);
    }
  }
}

// Small flowers and round leaves close to the ground.
function creeper(random, layer, variant) {
  const [petal, eye] = [[C.white, C.yellow], [C.rose, C.crimson], [C.sky, C.white]][variant];
  const far = layer(4, { reach: 24, sway: 0.04 }), near = layer(3, { reach: 9, sway: 0.04 });
  for (let i = 0; i < 9; i++) {
    const a = i * 2.39996 + random(), r = 0.1 + 0.42 * Math.sqrt(i / 9), h = 0.08 + random() * 0.12, x = Math.cos(a) * r, z = Math.sin(a) * r;
    far.colour(mixColour(C.shade, C.leaf, random())).dab(x, h, z, Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4, 0.18, 1.6, 1.25);
    near.colour(C.sun).dab(x * 1.05, h + 0.02, z * 1.05, Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4, 0.08, 1.2, 1.6);
  }
  for (let i = 0; i < 6; i++) {
    const a = i * 2.2 + random(), r = 0.08 + random() * 0.36, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.22 + random() * 0.14;
    far.colour(petal).shift(far.random.bell() * 0.03).dab(x, h, z, x, 0.9, z, 0.11, 1.7, 1.1);
    for (let k = 0; k < 5; k++) { const b = k * 1.2566 + a; near.colour(mixColour(petal, C.white, random() * 0.5)).stroke(x + Math.cos(b) * 0.055, h + 0.02, z + Math.sin(b) * 0.055, Math.cos(b), 0.2, Math.sin(b), 0, 1, 0, 0.11, 0.065, 1.7); }
    near.colour(eye).dab(x, h + 0.04, z, 0, 1, 0, 0.035, 1.7, 1);
  }
}

// Rounded boulders under a cap of moss, with small ferns on top.
function mossrock(random, layer, variant) {
  const far = layer(1, { reach: 170, inner: 9, shut: true }), mid = layer(4, { reach: 34, shut: true }), near = layer(3, { reach: 12, shut: true }), green = layer(3, { reach: 16, sway: 0.02 });
  const [sx, sy, sz] = [[1.05, 0.78, 0.85], [0.85, 0.5, 1], [1.2, 1.15, 0.95]][variant];
  const paint = (brush, count, size, alpha, detail, deep) => {
    for (let i = 0; i < count; i++) {
      const y = 1 - 1.35 * ((i + 0.5) / count), r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996 + random() * 0.4, bump = (0.9 + 0.16 * Math.sin(a * 3 + variant) * r) * deep;
      const n = [Math.cos(a) * r, y, Math.sin(a) * r], lit = n[1] * 0.6 + n[0] * 0.3 + n[2] * 0.25 + brush.random.bell() * 0.12, mossy = y + brush.random.bell() * 0.3 > 0.32;
      let tone = lit > 0.15 ? mixColour(C.rock, C.rockSun, Math.min(1, lit)) : mixColour(C.rockDeep, C.rock, Math.max(0, lit + 0.6) / 0.75);
      if (mossy) tone = mixColour(C.shade, C.mossSun, Math.min(1, Math.max(0, 0.2 + lit * 0.85)));
      if (detail && random() < 0.25) tone = mossy ? C.glow : C.rockDeep;
      brush.colour(tone).shift(brush.random.bell() * 0.035);
      const d = n[1] > 0.6 ? [1, 0, random() - 0.5] : [random() * 0.6 - 0.3, 1, random() * 0.6 - 0.3];
      brush.stroke(n[0] * sx * bump, n[1] * sy * bump + sy * 0.2, n[2] * sz * bump, ...d, ...unit([n[0] / sx, n[1] / sy, n[2] / sz]), size * (1 + random() * 0.5), size * (mossy && detail ? 0.45 : 0.68), alpha);
    }
  };
  paint(far, 63, sx * 0.3, 1.95, false, 0.93); // single splats: a clean edge against the sky, from the foot of the falls
  paint(mid, 56, sx * 0.32, 1.7, false, 0.98); paint(near, 74, sx * 0.13, 1.5, true, 1);
  for (let i = 0; i < 6; i++) feather(green, random, [0.2, sy * 1.05, 0.1], i * 1.05 + random() * 0.4, 0.5, 0.9, 0.9, 0.2, 7, 0.4);
}

// A trunk that fell long ago: moss along its back, a dark hollow end and shelves of fungus.
function fallen(random, layer, variant) {
  const long = [6.5, 4.6][variant], wide = [0.95, 0.75][variant], far = layer(5, { reach: 130, shut: true, inner: 8 }), mid = layer(4, { reach: 24, shut: true }), near = layer(3, { reach: 11, shut: true }), green = layer(3, { reach: 16, sway: 0.02 });
  const round = (brush, along, around, detail) => {
    for (let k = 0; k < along; k++) for (let s = 0; s < around; s++) {
      const x = ((k + 0.5 + (detail ? random.bell() * 0.4 : 0)) / along - 0.5) * long, a = -0.35 + (s + (k % 2) * 0.4) / (around - 1) * 3.85, n = [0, Math.sin(a), Math.cos(a)], w = wide * mix(0.5, 0.4, k / along), top = n[1] > 0.5 + random.bell() * 0.2;
      let tone = top ? mixColour(C.moss, C.mossSun, random()) : wood(n[2] * 0.7 + n[1] * 0.4);
      if (detail) { if (random() < 0.4) continue; tone = top ? mixColour(C.leaf, C.glow, random() * 0.7) : random() < 0.5 ? C.barkDeep : C.barkSun; }
      brush.colour(tone).shift(brush.random.bell() * 0.03).stroke(x, w * 0.85 + n[1] * w, n[2] * w, 1, 0.02, 0, ...n, long / along * (detail ? 1 : 1.3), w * 4.2 / around * (detail ? 0.3 : 1.25), detail ? 1.2 : 1.65);
    }
  };
  round(far, 5, 5, false); round(mid, 11, 9, false); round(near, 16, 11, true);
  for (const s of [-1, 1]) {
    mid.colour(C.barkSun).dab(s * long * 0.5, wide * 0.45, 0, s, 0, 0, wide * 0.85, 1.7, 1.05);
    mid.colour(C.barkDeep).dab(s * (long * 0.5 + 0.04), wide * 0.45, 0, s, 0, 0, wide * 0.52, 1.8, 1.05);
  }
  for (let i = 0; i < 9; i++) near.colour(mixColour(C.cream, C.white, random())).stroke((random() - 0.5) * long * 0.8, wide * (0.35 + 0.4 * random()), wide * 0.47, 1, 0, 0.2, 0, 1, 0.25, 0.2 + random() * 0.14, 0.12, 1.7);
  for (let f = 0; f < 3; f++) for (let i = 0; i < 6; i++) feather(green, random, [(f - 1) * long * 0.28, wide * 0.88, 0], i * 1.05 + f, 0.6, 0.9, 0.9, 0.24, 7, 0.3);
}

// A cut stone. The temple's builders used the same ones. From afar each side is one clean rectangle. Close by it gets a dark
// joint all round, a worn bright edge above, chips and moss. skip: sides that lie against another stone.
function box({ far, mid, near }, random, x, y, z, w, h, d, turn = 0, moss = 0.35, skip = '') {
  const c = Math.cos(turn), s = Math.sin(turn), worn = random.bell() * 0.12;
  for (const [nx, ny, nz, long, tall, name] of [[1, 0, 0, d, h, 'x'], [-1, 0, 0, d, h, 'X'], [0, 0, 1, w, h, 'z'], [0, 0, -1, w, h, 'Z'], [0, 1, 0, w, d, 'y']]) {
    if (skip.includes(name)) continue;
    const n = [nx * c + nz * s, ny, nz * c - nx * s], up = name === 'y', along = up ? [c, 0, -s] : [-n[2], 0, n[0]], over = up ? [s, 0, c] : UP;
    const m = [x + n[0] * (nx ? w / 2 : d / 2), y + (up ? h : h / 2), z + n[2] * (nx ? w / 2 : d / 2)], lit = (up ? 0.98 : 0.42 + n[0] * 0.5 + n[2] * 0.3) + worn;
    const tone = lit > 0.5 ? mixColour(C.stone, C.stoneSun, Math.min(1, (lit - 0.5) * 2)) : mixColour(C.stoneShade, C.stone, Math.max(0, lit * 2)), green = up ? moss * 1.8 : moss * 0.7, mossy = random() < green;
    const own = mossy ? mixColour(tone, lit > 0.4 ? C.mossSun : C.moss, up ? 0.7 : 0.34) : tone, on = (u, v, lift) => [0, 1, 2].map((k) => m[k] + along[k] * u + over[k] * v + n[k] * lift);
    far.colour(own).block(...m, ...along, ...n, long * 1.02, tall * 1.02, 1.9);
    const across = Math.ceil(long / 0.6), rows = Math.ceil(tall / 0.6); // small pieces, so that its corners are sharp
    for (let q = 0; q < across * rows; q++) mid.colour(own).shift(mid.random.bell() * 0.025).block(...on(((q % across + 0.5) / across - 0.5) * long, ((Math.floor(q / across) + 0.5) / rows - 0.5) * tall, 0.004), ...along, ...n, long / across, tall / rows, 2);
    for (const side of [-1, 1]) {
      if (up) { mid.colour(mixColour(tone, C.white, 0.35)).stroke(...on(0, side * tall * 0.47, 0.012), ...along, ...n, long * 0.98, 0.04, 1.5); continue; }
      mid.colour(side < 0 ? C.joint : mixColour(tone, C.stoneSun, 0.75)).stroke(...on(0, side * (tall / 2 - 0.02), 0.012), ...along, ...n, long * 0.92, side < 0 ? 0.045 : 0.04, 1.6);
      mid.colour(mixColour(tone, side * (along[0] + along[2] * 0.6) > 0 ? C.stoneSun : C.joint, 0.55)).stroke(...on(side * (long / 2 - 0.015), 0, 0.012), 0, 1, 0, ...n, tall * 0.98, 0.035, 1.5); // the corner, so that it stands out from what is behind it
    }
    for (let i = 0; i < 6; i++) {
      const u = (random() - 0.5) * long * 0.8, v = (random() - 0.5) * tall * 0.8;
      near.colour(random() < 0.3 + moss * 0.4 ? mixColour(C.moss, C.mossSun, random()) : mixColour(tone, random() < 0.5 ? C.joint : C.stoneSun, 0.35)).stroke(...on(u, v, 0.016), ...(up ? along : random() < 0.5 ? UP : along), ...n, 0.1 + long * 0.2 * random(), 0.03 + 0.07 * random(), 1.3);
    }
  }
}

function ruin(random, layer, variant) {
  const stones = { far: layer(6, { reach: 1e4, shut: true, inner: 26 }), mid: layer(12, { reach: 36, shut: true }), near: layer(3, { reach: 13, shut: true }) }, green = layer(3, { reach: 30, sway: 0.006 });
  const pile = (n, r) => { for (let i = 0; i < n; i++) { const a = random() * 6.283, q = r * (0.8 + 0.5 * random()); box(stones, random, Math.cos(a) * q, -0.1, Math.sin(a) * q, 0.5 + random() * 0.4, 0.3 + random() * 0.25, 0.4 + random() * 0.3, random() * 3); } };
  const pillar = (x, z, tall, w = 0.7, end = true) => { // a base, then drums that don't quite line up
    box(stones, random, x, -0.1, z, w * 1.6, 0.4, w * 1.6);
    const n = Math.max(1, Math.round(tall / 0.72));
    for (let i = 0; i < n; i++) { const wide = w * (i % 3 === 2 ? 1.14 : 1); box(stones, random, x + random.bell() * 0.05, 0.3 + i * tall / n, z + random.bell() * 0.05, wide, tall / n, wide, random.bell() * 0.12, i > n - 2 ? 0.55 : 0.25, i < n - 1 && i % 3 !== 2 ? 'y' : ''); }
    if (end) box(stones, random, x + 0.1, 0.3 + tall, z - 0.05, w * 1.35, 0.26, w * 1.35, 0.14, 0.7);
  };
  const hang = (x, z, top, long) => rope(green, random, x, z, top, Math.max(0.1, top - long), 7, 0.045);
  if (variant === 0) { pillar(0, 0, 3.3, 0.78); pile(4, 1.5); for (const a of [0.6, 2.9]) hang(Math.cos(a) * 0.56, Math.sin(a) * 0.56, 3.6, 1.4 + random()); }
  if (variant === 1) { // a wall that crumbled in steps
    for (let row = 0; row < 5; row++) for (let i = 0; i < 6 - row; i++) box(stones, random, -2.1 + i * 0.78 + (row % 2) * 0.3, row * 0.48 - 0.08, random.bell() * 0.03, 0.76, 0.48, 0.72, random.bell() * 0.03, row > 2 ? 0.5 : 0.3, `${i ? 'X' : ''}${i < 5 - row ? 'x' : ''}${i < 5 - row && row < 4 ? 'y' : ''}`);
    pile(3, 1.7); for (let i = 0; i < 4; i++) hang(-2 + i * 0.8, 0.42, 2.3 - i * 0.4, 1.1);
  }
  if (variant === 2) { // a shrine like the temple in small: three terraces and an upright stone
    [[3.2, 0.5], [2.3, 0.5], [1.4, 0.45]].forEach(([w, h], i) => { for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(stones, random, x * w / 4, i * 0.49 - 0.06, z * w / 4, w / 2, h, w / 2, 0, 0.42, `${x < 0 ? 'x' : 'X'}${z < 0 ? 'z' : 'Z'}`); });
    box(stones, random, 0, 1.38, 0, 0.8, 1.25, 0.5, 0.05, 0.4, 'y'); box(stones, random, 0, 2.6, 0, 1.05, 0.28, 0.72, 0.05, 0.8);
    for (const x of [-0.5, 0.45]) hang(x, 0.42, 2.7, 1 + random());
  }
  if (variant === 3) { // a doorway with nothing behind it
    pillar(-1.25, 0, 2.9, 0.75, false); pillar(1.25, 0, 2.9, 0.75, false);
    for (let i = 0; i < 4; i++) box(stones, random, -1.35 + i * 0.9, 3.2, 0, 0.92, 0.55, 0.95, random.bell() * 0.03, 0.6, `${i ? 'X' : ''}${i < 3 ? 'x' : ''}`);
    box(stones, random, -0.45, 3.73, 0, 1.3, 0.4, 0.8, 0.04, 0.8); pile(2, 1.9);
    for (let i = 0; i < 6; i++) hang(-1.7 + i * 0.66, i % 2 ? 0.5 : -0.5, 3.3, 0.5 + random() * 0.9);
  }
  for (let i = 0; i < 12; i++) feather(green, random, [Math.cos(i * 2.1) * 1.5, 0, Math.sin(i * 2.1) * 1.3], i * 2.39996, 0.7, 0.9, 0.9, 0.28, 6, 0.3);
}

// A flat stone in the stream, wet around the edge.
function step(random, layer, variant) {
  const far = layer(6, { reach: 90, still: true }), near = layer(3, { reach: 14, still: true }), w = [0.52, 0.44][variant];
  far.colour(C.rockDeep).dab(0, -0.06, 0, 0, 1, 0, w * 2.15, 1.7, 1.1);
  far.colour(C.rock).dab(0, 0.01, 0, 0, 1, 0, w * 1.8, 1.8, 1.1);
  far.colour(C.rockSun).stroke(0.03, 0.045, 0.02, 1, 0, 0.3, ...UP, w * 1.5, w * 1.05, 1.7);
  for (let i = 0; i < 12; i++) { const a = i * 0.5236; near.colour(i % 3 ? C.rockSun : C.mossSun).stroke(Math.cos(a) * w * 0.7, 0.05, Math.sin(a) * w * 0.7, -Math.sin(a), 0, Math.cos(a), ...UP, 0.24, 0.09, 1.3); }
}

// Light between the trunks: wide pale strokes that lean with the sun. Its rule says "facing": "sun".
function shaft(random, layer, variant) {
  const brush = layer(4, { reach: 70, still: true }), long = [15, 11][variant];
  for (let i = 0; i < 4; i++) {
    const x = random.bell() * 1.6, z = random.bell() * 1.5, m = long * 0.5;
    brush.colour(C.light).stroke(x + 0.46 * m, 0.88 * m - 0.6, z, 0.46, 0.88, 0, random.bell() * 0.5, 0, 1, long, 0.4 + random() * 0.8, 0.15);
  }
  brush.colour(C.glow).dab(0, 0.1, 0, 0, 1, 0, 1.9, 0.35, 1.3); // the pool of light it makes on the ground
}

export const PLANTS = { giant, canopy, treefern, fern, broadleaf, bloom, creeper, mossrock, fallen, ruin, step, shaft };
export const FAR = { giant: { high: 15.5, wide: 8.6, stem: true }, canopy: { high: 9.6, wide: 6.6, share: 0.5 }, treefern: { high: 3, wide: 2.6 }, mossrock: { high: 0.9, wide: 1.6, stone: true }, broadleaf: { high: 1, wide: 1.4 } };
