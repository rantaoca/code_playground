// The jungle's three plants that bear food. The fruit on them is a solid thing: "grows" in data/foods.json says where it hangs,
// in the metres used here, so what carries it must be at the same place on every plant of a kind.
import { hex, mix, mixColour } from '../../lib/math.js';
import { ARM, around } from '../bark.js';
import { C, bark, cross, limb, minus, rope, shelf, skin, unit } from './jungle-plants.js';

const P = Object.fromEntries(Object.entries({
  cactus: '#5b9f57', cactusSun: '#b3d873', cactusShade: '#2f6f5b', thorn: '#eef3c4', petal: '#fff4f8', blush: '#f2a5cc', pollen: '#f3e27a',
  young: '#c9665f', youngSun: '#e8a08c', silver: '#b9bcc4', silverSun: '#e9e4dc', silverShade: '#6b7690', silverDeep: '#454f6d', night: '#26406a', nightDeep: '#1c2a4d', nightLeaf: '#3a6a86', nightSun: '#77b7b0', glint: '#8ff3e6',
}).map(([k, v]) => [k, hex(v)]));
const along = (points) => (t) => { const at = Math.min(points.length - 1.001, t * (points.length - 1)), i = Math.floor(at), k = at - i; return [0, 1, 2].map((q) => mix(points[i][q], points[i + 1][q], k)); };

// Flame fruit: a slim tree bent into an arch by the cactus that climbs it, whose flat, scalloped stems hang down from it.
// Three of them end in a fruit.
const HANGS = [[0.6, 2.62, 1.5, 0.1], [1.1, 2.86, 1.35, -0.12], [1.32, 2.86, 1.62, 0.2], [0.34, 2.3, 0.95, -0.2], [0.86, 2.78, 1.05, 0.3], [1.62, 2.7, 1.2, 0.02], [1.42, 2.8, 0.85, -0.28], [0.2, 2.1, 1.25, 0.24]];
function flamevine(random, layer) {
  const far = layer(4, { reach: 150, inner: 9, sway: 0.006 }), low = layer(4, { reach: 150, inner: 7, shut: true }), mid = layer(3, { reach: 36, sway: 0.008 }), near = layer(3, { reach: 12, inner: ARM.gone, shut: true }), close = layer(3, { reach: 11, sway: 0.008 }), arm = layer(1, ARM.skin), line = layer(1, ARM.line);
  const arch = along([[0, -0.1, 0], [0.02, 0.7, 0.02], [0.08, 1.5, 0], [0.3, 2.25, -0.02], [0.8, 2.78, 0], [1.35, 2.86, 0.02], [1.8, 2.66, 0]]), thick = (t) => mix(0.095, 0.045, t);
  limb(low, random, arch(0), arch(0.5), [0.2, 0.14], { sides: 2, pieces: 2, mossy: 0.35 }); limb(low, random, arch(0.48), arch(1), [0.14, 0.08], { sides: 2, pieces: 3, mossy: 0.5 });
  bark(near, random, arch, thick, 16, 6, { to: 0.62, mossy: 0.35, fine: 0.35 }); skin(arm, line, around(arm, arch, thick, { to: 0.62, long: 0.2, wide: 0.045 }), { long: 0.2, wide: 0.045, mossy: 0.3 });
  for (let i = 0; i < 12; i++) near.colour(mixColour(C.moss, C.mossSun, random())).stroke(...arch(0.6 + i / 30), ...minus(arch(0.66 + i / 30), arch(0.6 + i / 30)), 0, 1, 0.2, 0.2, 0.1, 1.7);
  // Its own few leaves, and a crown of the cactus on top of the arch.
  shelf(far, random, 0.9, 3.05, 0, 0.95, 0.34, 9, 0.62, { shell: 0.7, alpha: 1.4, light: 0.05 }); shelf(mid, random, 0.9, 3.05, 0, 1.12, 0.42, 34, 0.24, { alpha: 1.6, light: 0.08 });
  // A stem: three edges like wings, waved like a row of bites, with pale thorns where it narrows.
  const stem = (points, seed) => {
    const at = along(points), parts = points.length - 1, turn = seed * 1.7;
    for (let i = 0; i < parts; i++) far.colour(mixColour(P.cactusShade, P.cactusSun, 0.35 + 0.4 * random())).stroke(...at((i + 0.5) / parts), ...minus(points[i + 1], points[i]), Math.cos(turn), 0, Math.sin(turn), Math.hypot(...minus(points[i + 1], points[i])) * 1.2, 0.1, 1.5);
    const long = points.slice(1).reduce((sum, p, i) => sum + Math.hypot(...minus(p, points[i])), 0), n = Math.round(long / 0.105);
    for (let k = 0; k < n; k++) for (let e = 0; e < 3; e++) {
      const t = (k + 0.5) / n, p = at(t), d = unit(minus(at(Math.min(1, t + 0.04)), at(Math.max(0, t - 0.04)))), a = turn + e * 2.094, side = unit(cross(d, Math.abs(d[1]) > 0.8 ? [Math.cos(a), 0, Math.sin(a)] : unit([Math.cos(a) * 0.3, Math.cos(a), Math.sin(a)]))), n3 = unit(cross(side, d));
      const lit = side[0] * 0.4 + side[1] * 0.5 + 0.45 + close.random.bell() * 0.14;
      close.colour(lit > 0.5 ? mixColour(P.cactus, P.cactusSun, Math.min(1, (lit - 0.5) * 2)) : mixColour(P.cactusShade, P.cactus, Math.max(0, lit * 2))).stroke(p[0] + side[0] * 0.022, p[1] + side[1] * 0.022, p[2] + side[2] * 0.022, ...d, ...n3, 0.115, 0.052, 1.9);
      if (k % 2 === e % 2) close.colour(P.thorn).dab(p[0] + side[0] * 0.047 + d[0] * 0.05, p[1] + side[1] * 0.047 + d[1] * 0.05, p[2] + side[2] * 0.047 + d[2] * 0.05, ...n3, 0.016, 1.4, 1.3);
    }
  };
  stem([[0.12, 0, 0.06], [0.1, 0.6, -0.1], [-0.05, 1.1, 0.02], [0.14, 1.6, 0.13], [0.22, 2.1, -0.08], [0.6, 2.68, 0.08]], 1);
  HANGS.forEach(([x, top, end, z], i) => { const [bx, by, bz] = arch(0.45 + 0.09 * (i % 6)); stem([[mix(bx, x, 0.3), by + 0.06, bz * 0.5], [x, top + 0.02, z * 0.8], [x + (i % 2 ? 0.05 : -0.05), mix(top, end, 0.5), z * 1.1], [x, end + 0.13, z]], i); });
  for (const i of [3, 5, 6]) { // the flowers that open at night, half shut by day
    const [x, , y, z] = HANGS[i];
    for (let k = 0; k < 7; k++) { const a = k * 0.898, d = unit([Math.cos(a) * 0.6, -1, Math.sin(a) * 0.6]); mid.colour(mixColour(P.petal, P.blush, k % 2 ? 0.75 : 0.1)).stroke(x + Math.cos(a) * 0.05, y + 0.05, z + Math.sin(a) * 0.05, ...d, Math.cos(a), 0.5, Math.sin(a), 0.2, 0.062, 1.7); }
    mid.colour(P.pollen).dab(x, y - 0.05, z, 0, -1, 0, 0.055, 1.6);
  }
  far.colour(P.blush).dab(HANGS[5][0], HANGS[5][2], HANGS[5][3], 0, 0, 1, 0.14, 1.5); far.colour(P.petal).dab(HANGS[6][0], HANGS[6][2], HANGS[6][3], 0, 0, 1, 0.14, 1.5);
}

// The cacao tree: pods grow straight on its spotted trunk. Large hanging leaves, the young ones red.
function cacao(random, layer) {
  const far = layer(4, { reach: 150, inner: 9, sway: 0.007 }), low = layer(4, { reach: 150, inner: 7, shut: true }), mid = layer(3, { reach: 34, sway: 0.01 }), near = layer(3, { reach: 13, inner: ARM.gone, shut: true }), close = layer(3, { reach: 6, inner: ARM.gone, shut: true, bias: -0.3 }), arm = layer(1, ARM.skin), line = layer(1, ARM.line);
  const trunk = (t) => [0.05 * Math.sin(t * 4), 2.1 * t - 0.1, 0.05 * Math.sin(t * 3 + 1) - 0.04], radius = (t) => mix(0.15, 0.115, Math.sqrt(t));
  limb(low, random, trunk(0), trunk(0.55), [0.32, 0.27], { sides: 3, mossy: 0.15 }); limb(low, random, trunk(0.5), trunk(1), [0.27, 0.24], { sides: 3, mossy: 0.1 });
  bark(near, random, trunk, radius, 11, 9, { mossy: 0.14 }); bark(close, random, trunk, radius, 11, 11, { mossy: 0.2, fine: 0.9 }); skin(arm, line, around(arm, trunk, radius, { long: 0.28, wide: 0.055 }), { long: 0.28, wide: 0.055, mossy: 0.16, dim: -0.2 });
  for (let i = 0; i < 16; i++) { const t = 0.2 + 0.78 * random(), a = random() * 6.283, [x, y, z] = trunk(t), r = radius(t) * 1.02, pale = mixColour(C.cream, C.mossSun, random() * 0.7), spot = 0.05 + 0.06 * random(); near.colour(pale).dab(x + Math.cos(a) * r, y, z + Math.sin(a) * r, Math.cos(a), 0, Math.sin(a), spot, 1.4, 1.3); line.colour(pale).dab(x + Math.cos(a) * r, y, z + Math.sin(a) * r, Math.cos(a), 0, Math.sin(a), spot * 0.5, 1.95, 1.3); }
  const tips = [];
  for (let i = 0; i < 5; i++) {
    const a = i * 1.257 + 0.4, end = [Math.cos(a) * 1.15, 2.95 + 0.4 * (i % 2), Math.sin(a) * 1.15]; tips.push(end);
    limb(low, random, trunk(1), end, [0.13, 0.05], { sides: 2, mossy: 0.2 });
  }
  tips.push([0, 3.5, 0]);
  tips.forEach(([x, y, z], i) => {
    shelf(far, random, x, y, z, 0.86, 0.42, 6, 0.72, { shell: 0.7, alpha: 1.4 });
    for (let k = 0; k < 15; k++) { // a leaf hangs from its stalk, longer than your hand and forearm
      const a = k * 2.39996 + i, r = 0.25 + 0.62 * Math.sqrt(k / 15), up = 0.36 * (1 - r), d = unit([Math.cos(a), -0.55 - 0.7 * random(), Math.sin(a)]), n = unit([Math.cos(a) * 0.75, 1, Math.sin(a) * 0.75]), young = k % 7 === 2, size = 0.42 + 0.2 * random(), light = 0.3 + 0.35 * n[0] + 0.3 * random() + up;
      const tone = young ? mixColour(P.young, P.youngSun, light) : light > 0.5 ? mixColour(C.leaf, C.sun, Math.min(1, (light - 0.5) * 2)) : mixColour(C.shade, C.leaf, light * 2);
      const p = [x + Math.cos(a) * r, y + up, z + Math.sin(a) * r];
      mid.colour(tone).shift(mid.random.bell() * 0.03).stroke(...p, ...d, ...n, size, size * 0.4, 1.8, 0, size * 0.12);
      mid.colour(mixColour(tone, C.glow, 0.5)).stroke(p[0] + n[0] * 0.012, p[1] + n[1] * 0.012, p[2] + n[2] * 0.012, ...d, ...n, size * 0.9, 0.016, 1.3, 0, size * 0.12);
    }
  });
}

// The night fig: low, wide and twisted, its bark as pale as ash and its leaves blue like the evening. Its lowest branches bear
// the fruit within reach, and roots hang from them.
const REACH = [[0.95, 1.62, 0.1], [-0.42, 1.56, 0.86], [-0.5, 1.66, -0.8], [0.3, 1.7, -0.98]];
function figtree(random, layer) {
  const far = layer(5, { reach: 170, inner: 9, sway: 0.005 }), low = layer(5, { reach: 170, inner: 7, shut: true }), mid = layer(4, { reach: 38, sway: 0.008 }), near = layer(3, { reach: 13, shut: true }), close = layer(3, { reach: 7, shut: true, bias: -0.3 });
  const ash = (light) => (light > 0 ? mixColour(P.silver, P.silverSun, Math.min(1, light)) : mixColour(P.silver, P.silverDeep, Math.min(1, -light)));
  // One round, bent limb: at first in a few wide strokes, close by in short ones that lie on it, with rings and cracks.
  const arm = (points, from, to, rings) => {
    const at = along(points), n = points.length - 1, r = (t) => mix(from, to, t);
    for (let i = 0; i < n; i++) { const d = minus(points[i + 1], points[i]); for (const s of [-1, 1]) low.colour(ash(s * 0.6 - 0.1)).stroke(...at((i + 0.5) / n).map((v, q) => v + (q === 0 ? s * r(i / n) * 0.35 : 0)), ...d, s, 0.4, 0.4, Math.hypot(...d) * 1.25, r((i + 0.5) / n) * 2, 1.6); }
    for (let i = 0; i < rings; i++) {
      const t = (i + 0.5) / rings, p = at(t), d = unit(minus(at(Math.min(1, t + 0.05)), at(Math.max(0, t - 0.05)))), u = unit(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = cross(u, d), long = Math.hypot(...minus(points[n], points[0])) / rings;
      for (let k = 0; k < 7; k++) {
        const a = k / 7 * 6.283 + i * 0.45, c = Math.cos(a), s = Math.sin(a), o = [0, 1, 2].map((q) => u[q] * c + v[q] * s), light = o[0] * 0.5 + o[1] * 0.55 + o[2] * 0.3 + near.random.bell() * 0.16;
        near.colour(ash(light)).shift(near.random.bell() * 0.03).stroke(...p.map((x, q) => x + o[q] * r(t) * 0.95), ...d.map((x, q) => x + u[q] * 0.35), ...o, long * 1.5, r(t) * 1.05, 1.8);
        if (random() < 0.6) close.colour(random() < 0.55 ? P.silverShade : P.silverSun).stroke(...p.map((x, q) => x + o[q] * r(t) * 1.03 + d[q] * random.bell() * long * 0.4), ...d.map((x, q) => x + u[q] * 0.35), ...o, long * 0.9, 0.012 + 0.012 * random(), 1.4, random.bell() * 0.02);
      }
    }
  };
  // Two trunks wound around each other, and four low branches.
  const twist = (turn) => Array.from({ length: 6 }, (_, i) => { const t = i / 5, a = turn + t * 3.6, w = 0.15 - 0.05 * t; return [Math.cos(a) * w, 1.35 * t - 0.08, Math.sin(a) * w]; });
  arm(twist(0), 0.17, 0.11, 12); arm(twist(3.14), 0.15, 0.1, 12);
  for (let i = 0; i < 6; i++) { const a = i * 1.047 + 0.3, r = 0.5 + 0.2 * random(); arm([[Math.cos(a) * 0.14, 0.24, Math.sin(a) * 0.14], [Math.cos(a) * r * 0.6, 0.1, Math.sin(a) * r * 0.6], [Math.cos(a + 0.2) * r, 0, Math.sin(a + 0.2) * r]], 0.08, 0.03, 3); }
  for (const [x, y, z] of REACH) arm([[x * 0.08, 1.2, z * 0.08], [x * 0.4, 1.62, z * 0.4 + 0.05], [x * 0.75, y + 0.16, z * 0.75], [x * 1.05, y + 0.1, z * 1.05], [x * 1.35, y + 0.3, z * 1.35]], 0.085, 0.03, 9);
  const crowns = [[0, 2.75, 0, 1.0], ...REACH.map(([x, y, z], i) => [x * 1.2, y + 0.72 + 0.12 * (i % 2), z * 1.2, 0.82])];
  for (const [x, , z] of REACH) arm([[0, 1.25, 0], [x * 0.35, 1.95, z * 0.35], [x * 0.7, 2.35, z * 0.7]], 0.07, 0.03, 5);
  const leaf = (light) => (light > 0.55 ? mixColour(P.nightLeaf, P.nightSun, Math.min(1, (light - 0.55) * 1.9)) : mixColour(P.nightDeep, P.nightLeaf, Math.max(0, light / 0.55)));
  for (const [x, y, z, r] of crowns) for (const [brush, many, size, tall] of [[far, 8, r * 0.85, 0.36], [mid, 44, 0.25, 0.42]]) for (let i = 0; i < many; i++) {
    const h = 1 - 1.7 * ((i + 0.5) / many), q = Math.sqrt(1 - h * h), a = i * 2.39996 + random(), n = [Math.cos(a) * q, h, Math.sin(a) * q], k = brush === far ? 0.72 : 0.85 + 0.25 * random(), droop = unit([n[0], -0.5 + h * 0.4, n[2]]);
    brush.colour(leaf(h * 0.42 + 0.45 + n[0] * 0.16 + brush.random.bell() * 0.2)).shift(brush.random.bell() * 0.025);
    if (brush === far) brush.dab(x + n[0] * r * k, y + n[1] * r * tall, z + n[2] * r * k, n[0] * 0.6, n[1] + 0.3, n[2] * 0.6, size * (0.8 + 0.4 * random()), 1.4, 1.5); else brush.stroke(x + n[0] * r * k, y + n[1] * r * tall, z + n[2] * r * k, ...droop, n[0] * 0.7, n[1] + 0.6, n[2] * 0.7, size * (0.8 + 0.5 * random()), size * 0.55, 1.75, 0, 0.03);
  }
  // Roots that hang from the branches, and a few unripe figs higher up that glint in the dark.
  REACH.forEach(([x, y, z], i) => { for (let k = 0; k < 3; k++) { const q = 0.5 + 0.35 * k, a = 0.12 * (k - 1); rope(mid, random, x * q + a, z * q - a, y + 0.14, k === 1 ? 0.9 : 0.3 + 0.4 * random(), 0, 0.022); } far.colour(P.glint).dab(x * 1.3, y + 0.42, z * 1.3, 0, 0, 1, 0.05, 1.6); });
  for (let i = 0; i < 22; i++) { const [x, y, z, r] = crowns[i % 5], a = i * 2.39996, q = r * (0.5 + 0.55 * random()); mid.colour(i % 3 ? P.night : P.glint).dab(x + Math.cos(a) * q, y - r * 0.26 - 0.06 * random(), z + Math.sin(a) * q, Math.cos(a), -0.3, Math.sin(a), i % 3 ? 0.07 : 0.028, 1.7, 1.2); }
}

export const FOODS = { flamevine, cacao, figtree };
