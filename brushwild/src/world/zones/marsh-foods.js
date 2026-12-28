// The marsh's three plants that bear food. What you pick is a solid thing: "grows" in data/foods.json says where it is, in the
// metres used here, so what carries it must be at the same place on every plant of a kind.
import { hex, mix, mixColour } from '../../lib/math.js';
import { ARM } from '../bark.js';
import { BARK, C, barkSkin, blades, blossom, cushion, dish, grooves, spotsOn, tube, unit } from './marsh-plants.js';

const P = Object.fromEntries(Object.entries({
  root: '#dcc7a0', rootSun: '#fff3dd', rootShade: '#a08b7c', mud: '#6f6679', mudDeep: '#4c465e', mudShine: '#c3c8d4',
  moon: '#a9c4ea', moonSun: '#e6f1ff', moonShade: '#7f93c9', stem: '#f1eef6', glow: '#dcebff',
  green: '#8fae78', greenSun: '#cfdca2', greenDeep: '#4f7a60', heart: '#ffd9d6',
}).map(([k, v]) => [k, hex(v)]));

// Lotus root: tall leaves and one flower on a heap of churned mud at a pool's edge. Pale roots break out of it, and the end of
// one sticks up, ready to be pulled.
const LEAVES = [[-0.16, 0.86, -0.12, 0.62], [0.42, 0.62, -0.3, 0.5], [-0.5, 0.48, 0.26, 0.46], [0.08, 0.98, -0.52, 0.56], [-0.46, 0.7, -0.5, 0.44]];
function lotusbank(random, layer) {
  const far = layer(6, { reach: 80, inner: 5, sway: 0.014 }), near = layer(3, { reach: 18, sway: 0.014 }), low = layer(5, { reach: 60, still: true }), close = layer(2, { reach: 11, still: true });
  for (let i = 0; i < 9; i++) { const a = i * 2.39996, r = 0.12 + 0.44 * Math.sqrt(i / 9); low.colour(mixColour(P.mudDeep, P.mud, random())).stroke(Math.cos(a) * r, 0.035, Math.sin(a) * r, -Math.sin(a), 0.1, Math.cos(a), Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4, 0.42, 0.24, 1.8); }
  for (let i = 0; i < 26; i++) { const a = i * 2.39996 + 1, r = 0.62 * Math.sqrt((i + 0.5) / 26), wet = random(); close.colour(wet > 0.72 ? P.mudShine : mixColour(P.mudDeep, P.mud, wet * 1.3)).stroke(Math.cos(a) * r, 0.075 - 0.05 * r, Math.sin(a) * r, random() - 0.5, 0, random() - 0.5, Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5, wet > 0.72 ? 0.09 : 0.17, wet > 0.72 ? 0.02 : 0.08, 1.7); }
  // The roots, link by link.
  const BARE = { sun: P.rootSun, body: P.root, shade: P.rootShade, dark: P.mud };
  for (const [ax, az, bx, bz, high] of [[-0.42, 0.34, -0.02, 0.3, 0.05], [0.42, 0.18, 0.62, -0.12, 0.045], [-0.1, -0.24, 0.24, -0.34, 0.04]]) {
    const at = (t) => [mix(ax, bx, t), high * Math.sin(Math.PI * Math.min(1, Math.max(0, t))) + 0.005, mix(az, bz, t)], wide = (t) => 0.052 * Math.abs(Math.sin(t * Math.PI * 2)) ** 0.5 + 0.014;
    tube(low, random, at, () => 0.05, { pieces: 2, sides: 3, tones: BARE }); tube(close, random, at, wide, { pieces: 8, sides: 5, tones: BARE, fine: 0.95 });
  }
  LEAVES.forEach(([x, h, z, size], i) => {
    const a = Math.atan2(z, x) + 0.4; dish(far, near, random, [x, h, z], size, a, unit([Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3]), [C.lotusCool, C.lotus, C.lotusSun, C.lotusDeep]);
    for (const into of [far, near]) into.colour(i % 2 ? C.lotusDeep : P.greenDeep).stroke(x * 0.8, h * 0.5, z * 0.8, x * 0.4, h, z * 0.4, 0, 0, 1, h * 1.04, 0.03, 1.7);
  });
  for (const into of [far, near]) into.colour(C.lotusDeep).stroke(0.2, 0.5, -0.12, 0.1, 1, 0, 0, 0, 1, 1, 0.03, 1.6);
  blossom(far, near, random, [0.24, 1, -0.12], 0.27, [C.pinkSun, C.pink, C.rose]);
}

// Mooncaps: a short, mossy stump on firm ground, pale as the moon where the caps grow. The three you can pick stand on it, and
// smaller ones climb its sides, so that you know it from afar by its blue.
const STAND = [[-0.42, 0.42, 0.1], [0.18, 0.48, -0.06], [0.62, 0.36, 0.14]]; // where a cap's foot is, see "at" in data/foods.json
function moonlog(random, layer) {
  const at = (t) => [mix(-0.95, 1, t), 0.2 + 0.05 * Math.sin(t * 5) - 0.13 * t * t, 0.12 * Math.sin(t * 3.1)], wide = (t) => mix(0.27, 0.2, t) * (1 + 0.08 * Math.sin(t * 17));
  const wash = layer(5, { reach: 90, inner: 9, shut: true }), mid = layer(4, { reach: 30, inner: ARM.gone, shut: true }), green = layer(4, { reach: 46, still: true }), blue = layer(6, { reach: 85, inner: 7, still: true }), close = layer(3, { reach: 16, still: true }), arm = layer(1, ARM.skin), line = layer(1, ARM.line);
  tube(wash, random, at, wide, { pieces: 3, sides: 5 }); tube(mid, random, at, wide, { pieces: 7, sides: 9, fine: 0.92, alpha: 1.9 }); grooves(mid, random, at, (t) => wide(t) * 1.02, 34, 0.34, 0.022);
  barkSkin(arm, line, spotsOn(arm, at, wide, { long: 0.2, broad: 0.075 }), { long: 0.2, wide: 0.075, mossy: 0.3 });
  for (const [t, way] of [[0, -1], [1, 1]]) { const [x, y, z] = at(t), r = wide(t); for (const into of [wash, arm]) { into.colour(C.goldDeep).stroke(x + way * 0.02, y, z, 0, 1, 0, way, 0.1, 0, r * 1.75, r * 1.7, 1.9); into.colour(BARK.dark).stroke(x + way * 0.035, y, z, 0, 1, 0, way, 0.1, 0, r * 0.9, r * 0.8, 1.8); } }
  for (const [x, , z] of STAND) cushion(green, random, x, at((x + 0.95) / 1.95)[1] + 0.2, z, 0.3, 0.075, 15, 0.13);
  cushion(green, random, 0.1, 0.36, 0.05, 0.8, 0.07, 22, 0.17);
  // The light around them, and the small ones.
  for (const [x, y, z] of STAND) { blue.colour(P.moon).stroke(x, y + 0.13, z, 1, 0, 0, 0, 1, 0, 0.23, 0.2, 1.9, 0, 0.05); blue.colour(P.moonSun).dab(x - 0.03, y + 0.17, z, 0, 1, 0, 0.13, 1.8, 1); }
  for (let i = 0; i < 15; i++) {
    const t = 0.06 + 0.88 * (i * 0.618 % 1), [x, y, z] = at(t), s = i % 2 ? 1 : -1, lift = 0.1 + 0.75 * random(), up = Math.sin(lift) * wide(t), out = Math.cos(lift) * wide(t), size = 0.06 + 0.07 * random();
    if (STAND.some((one) => Math.hypot(one[0] - x, one[2] - (z + s * out)) < 0.2)) continue;
    const px = x, py = y + up + size * 0.45, pz = z + s * (out + size * 0.35);
    blue.colour(mixColour(P.moon, P.moonShade, random() * 0.5)).dab(px, py, pz, 0, 1, s * 0.4, size * 1.05, 1.9, 0.75);
    // A round cap in few strokes: its stem, the shade under it, two rings that get paler and smaller, and dots.
    close.colour(P.stem).stroke(px, py - size * 0.5, pz - s * size * 0.12, 0, 1, s * 0.3, 0, 0.2, s, size * 1.1, size * 0.24, 1.8);
    close.colour(P.moonShade).stroke(px, py - size * 0.12, pz, 1, 0, 0, 0, 0.25, s, size * 0.95, size * 0.34, 1.9);
    for (let k = 0; k < 6; k++) { const a = k * 1.047, c = Math.cos(a), d = Math.sin(a), lit = 0.5 - 0.5 * c * 0.4 + 0.3 * d * s; close.colour(mixColour(P.moonShade, P.moonSun, Math.max(0, Math.min(1, lit * 0.75)))).stroke(px + c * size * 0.27, py + size * 0.06, pz + d * size * 0.27, -d, 0, c, c, 0.75, d, size * 0.56, size * 0.42, 2, 0, size * 0.06); }
    close.colour(mixColour(P.moon, P.moonSun, 0.55)).dab(px, py + size * 0.24, pz, 0, 1, 0, size * 0.52, 1.9, 1);
    for (let k = 0; k < 4; k++) { const a = k * 1.7 + i; close.colour(P.moonSun).dab(px + Math.cos(a) * size * 0.26, py + size * 0.21, pz + Math.sin(a) * size * 0.26, Math.cos(a) * 0.7, 1, Math.sin(a) * 0.7, size * 0.13, 1.8); }
  }
}

// Reed hearts: a small clump of reeds as thick as two fingers, bright green among the gold ones, their lower leaves parted so that
// the pale pink inside shows.
function heartreed(random, layer) {
  const far = layer(5, { reach: 70, inner: 5, sway: 0.03 }), near = layer(3, { reach: 18, sway: 0.03 }), close = layer(2, { reach: 10, sway: 0.03 });
  blades(far, random, 7, 1.5, 0.13, 0.2, P.greenDeep, P.green, { spread: 0.2 }); blades(near, random, 12, 1.65, 0.045, 0.27, P.greenDeep, P.greenSun, { spread: 0.26, parts: 4 });
  for (let i = 0; i < 9; i++) {
    const a = i * 2.39996 + 0.7, r = 0.1 + 0.17 * Math.sqrt(i / 9), x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.75 + 0.7 * random(), lean = [x * 0.5, h, z * 0.5];
    far.colour(mixColour(P.green, P.greenSun, random() * 0.6)).stroke(x * 1.1, h * 0.5, z * 1.1, ...lean, 0, 0, 1, h, 0.075, 1.8);
    for (let k = 0; k < 4; k++) { const t = (k + 0.5) / 4; for (const s of [-1, 1]) near.colour(mixColour(s > 0 ? P.green : P.greenDeep, P.greenSun, s > 0 ? 0.3 + 0.5 * random() : 0.15)).stroke(x + x * 0.5 * t + s * 0.011, h * t, z + z * 0.5 * t, ...lean, s * 0.6, 0, 0.8, h / 3.4, 0.032, 1.8); close.colour(P.greenDeep).stroke(x + x * 0.5 * t, h * (k + 0.96) / 4, z + z * 0.5 * t + 0.022, 1, 0, 0, 0, 0, 1, 0.05, 0.011, 1.6); }
    if (i % 3 === 0) { near.colour(P.heart).stroke(x * 1.02, 0.2, z * 1.02, ...lean, x, 0.1, z, 0.16, 0.03, 1.8); close.colour(C.pinkSun).stroke(x * 1.12, 0.21, z * 1.12, ...lean, x, 0.1, z, 0.14, 0.012, 1.6); }
    if (i < 4) { near.colour(mixColour(C.pink, C.plumeSun, 0.4)).stroke(x * 1.5, h + 0.1, z * 1.5, x, 1, z, 0, 0, 1, 0.26, 0.05, 1.5, 0.03); far.colour(C.pink).stroke(x * 1.5, h + 0.1, z * 1.5, x, 1, z, 0, 0, 1, 0.26, 0.08, 1.4); }
  }
}

export const FOODS = { lotusbank, moonlog, heartreed };
