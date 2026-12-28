// The marsh's plants, painted like those in ../plants.js: pale trees on arching roots, dead ones, reeds you can hide in, lotus, irises,
// and logs that lie half in the mud. Wide strokes of wood go as you come near, and small ones that lie on it take over (../bark.js).
// inner and reach of each layer are in metres. shut: it lies on a closed body, so its far side isn't drawn. twin: also drawn
// upside down in still water beside it.
import { hex, mix, mixColour } from '../../lib/math.js';
import { ARM, skinOf, square } from '../bark.js';
import { GIANT, STILTS } from './marsh.js';

const UP = [0, 1, 0];
export const C = Object.fromEntries(Object.entries({
  bark: '#a39b9f', barkSun: '#e6ddcf', barkShade: '#6d6880', barkDark: '#4a465e',
  bone: '#bdb5b4', boneSun: '#f0e8d9', boneShade: '#7b768c', boneDark: '#565069',
  olive: '#8c9360', oliveSun: '#cfc98a', oliveDeep: '#56694f', oliveCool: '#3d5a5c', oliveShade: '#3b4b5e',
  moss: '#a9b49a', mossSun: '#d3d7b9', mossDeep: '#75877c',
  gold: '#d9c78c', goldSun: '#f1e5ba', goldDeep: '#a8986a', plume: '#d8c6c4', plumeSun: '#f3e8dc',
  reed: '#7f9465', reedDeep: '#4c6a5c', reedCool: '#467277',
  tail: '#6d5059', tailDark: '#4a3a4b', tailSun: '#9c7f80',
  lotus: '#7fae95', lotusSun: '#bcd3a8', lotusDeep: '#3f7770', lotusCool: '#3a6474',
  pad: '#7f9f7c', padSun: '#c6cf97', padDeep: '#466f69', padViolet: '#7d6d8b',
  pink: '#e6b3c6', pinkSun: '#fbe9ea', rose: '#c0789f', heart: '#eedb8e',
  violet: '#8f7fc0', violetDeep: '#5c4f92', violetSun: '#cfc4ea',
  cap: '#f4ead8', capSun: '#fffaf0', capShade: '#b9a9bd', gill: '#8e8099',
}).map(([k, v]) => [k, hex(v)]));

export const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const BARK = { sun: C.barkSun, body: C.bark, shade: C.barkShade, dark: C.barkDark };
const BONE = { sun: C.boneSun, body: C.bone, shade: C.boneShade, dark: C.boneDark };
// The way out of something round, turn around it, where it runs along d.
const outward = (d, turn) => { const side = unit(Math.abs(d[1]) > 0.95 ? cross(d, [1, 0, 0]) : cross(d, UP)), over = cross(side, d), c = Math.cos(turn), s = Math.sin(turn); return [side[0] * c + over[0] * s, side[1] * c + over[1] * s, side[2] * c + over[2] * s]; };
const lightOn = (n) => n[1] * 0.62 + n[0] * -0.42 + n[2] * 0.36;
const wood = (tones, lit) => (lit > 0.05 ? mixColour(tones.body, tones.sun, Math.min(1, (lit - 0.05) * 1.45)) : lit > -0.45 ? mixColour(tones.shade, tones.body, (lit + 0.45) / 0.5) : mixColour(tones.dark, tones.shade, Math.max(0, 1 + (lit + 0.45) * 1.6)));

// Something long and round: at(t) runs along its middle and wide(t) is its radius.
export function tube(brush, random, at, wide, { pieces = 6, sides = 5, tones = BARK, alpha = 1.75, from = 0, to = 1, fine = 1, wash = 0.2 } = {}) {
  for (let i = 0; i < pieces; i++) {
    const a = mix(from, to, i / pieces), b = mix(from, to, (i + 1) / pieces), t = (a + b) / 2, p = at(t), way = minus(at(b), at(a)), d = unit(way), long = Math.hypot(...way), r = wide(t);
    for (let k = 0; k < sides; k++) {
      const n = outward(d, (k + 0.5 * (i % 2) + (random() - 0.5) * 0.35) / sides * 6.283);
      brush.colour(wood(tones, lightOn(n) + brush.random.bell() * wash)).shift(brush.random.bell() * 0.03);
      brush.stroke(p[0] + n[0] * r * 0.86, p[1] + n[1] * r * 0.86, p[2] + n[2] * r * 0.86, ...d, ...n, long * 1.3 * fine, 6.283 * r / sides * 1.35 * fine, alpha);
    }
  }
}
// Thin lines that run along it: cracks in bark, and the light on their edges.
export function grooves(brush, random, at, wide, count, long, thin, tones = BARK, from = 0.02, to = 0.95) {
  for (let i = 0; i < count; i++) {
    const t = mix(from, to, random()), p = at(t), d = unit(minus(at(t + 0.03), at(t - 0.03))), n = outward(d, random() * 6.283), r = wide(t) * 0.99, lit = lightOn(n);
    brush.colour(random() < 0.68 ? mixColour(wood(tones, lit), tones.dark, 0.35 + 0.5 * random()) : mixColour(wood(tones, lit), tones.sun, 0.5)).shift(brush.random.bell() * 0.03);
    brush.stroke(p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r, ...d, ...n, long * (0.6 + 0.8 * random()), thin * (0.6 + 0.9 * random()), 1.5, (random() - 0.5) * long * 0.1);
  }
}
// The spots of the skin you see at arm's length, on anything long and round.
export function spotsOn({ random }, at, wide, { from = 0, to = 1, long = 0.34, broad = 0.1 } = {}) {
  const spots = [], steps = 40; let run = 0; for (let i = 0; i < steps; i++) run += Math.hypot(...minus(at(mix(from, to, (i + 1) / steps)), at(mix(from, to, i / steps))));
  const rows = Math.ceil(run / long / 0.78);
  for (let i = 0; i < rows; i++) {
    const t = mix(from, to, (i + 0.5) / rows), per = Math.max(5, Math.round(wide(t) * 6.283 / broad)), d = unit(minus(at(Math.min(1, t + 0.02)), at(Math.max(0, t - 0.02))));
    for (let k = 0; k < per; k++) {
      const w = (k + (i % 2) * 0.5 + random.bell() * 0.3) / per * 6.283, q = Math.min(1, Math.max(0, t + random.bell() * 0.3 * (to - from) / rows)), n = square(outward(d, w), d), m = at(q), r = wide(q) * 0.97;
      spots.push({ p: [m[0] + n[0] * r, m[1] + n[1] * r, m[2] + n[2] * r], n, d, u: w, v: q * run });
    }
  }
  return spots;
}
const skinFor = (tones) => skinOf({ tone: (light) => wood(tones, light * 0.8), dark: tones.dark, sun: tones.sun, ink: C.oliveShade, glow: C.mossSun, moss: (light, t) => mixColour(light > 0.1 ? C.olive : C.oliveDeep, light > 0.1 ? C.oliveSun : C.olive, t), lit: [-0.55, 0.4] });
export const barkSkin = skinFor(BARK);
const boneSkin = skinFor(BONE);

// Moss that hangs down in a tattered curtain.
export function hang(brush, random, x, y, z, long, wide, strands, thick = 0.13) {
  for (let i = 0; i < strands; i++) {
    const a = random() * 6.283, h = long * (0.45 + 0.65 * random()), px = x + (random() - 0.5) * wide, pz = z + (random() - 0.5) * wide;
    brush.colour(random() < 0.55 ? mixColour(C.mossDeep, C.moss, random()) : mixColour(C.moss, C.mossSun, random())).shift(brush.random.bell() * 0.03);
    brush.stroke(px, y - h * 0.48, pz, (random() - 0.5) * 0.12, -1, (random() - 0.5) * 0.12, Math.cos(a), 0, Math.sin(a), h, Math.max(0.03, h * thick), 1.35, h * 0.03);
  }
}
// A flat cushion of small leaves: dark below, pale on top.
export function cushion(brush, random, x, y, z, wide, high, count, size, alpha = 1.5) {
  for (let i = 0; i < count; i++) {
    const v = 1 - 1.7 * ((i + 0.5) / count), r = Math.sqrt(Math.max(0, 1 - v * v)), a = i * 2.39996 + random(), n = [Math.cos(a) * r, v, Math.sin(a) * r], lit = v * 0.5 + 0.5 + brush.random.bell() * 0.22, k = 0.75 + 0.3 * random();
    brush.colour(lit < 0.45 ? mixColour(C.oliveShade, C.oliveDeep, Math.max(0, lit / 0.45)) : mixColour(mixColour(C.oliveDeep, C.olive, 0.5), C.oliveSun, Math.min(1, (lit - 0.45) / 0.5))).shift(brush.random.bell() * 0.03);
    brush.stroke(x + n[0] * wide * k, y + n[1] * high * k, z + n[2] * wide * k, -n[2] + random() - 0.5, (random() - 0.5) * 0.3, n[0] + random() - 0.5, n[0] * 0.5, n[1] + 0.5, n[2] * 0.5, size * (1 + 0.7 * random()), size * 0.55, alpha);
  }
}
// Long blades that fan out from one spot, bent at the tip. parts: how many short strokes each is painted with, so that one right in
// front of you stays crisp.
export function blades(brush, random, count, tall, wide, fan, foot, tip, { spread = 0.12, nod = 0.12, parts = 1 } = {}) {
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996 + random(), out = fan * (0.3 + 0.7 * random()), h = tall * (0.68 + 0.45 * random()), x = Math.cos(a) * spread * random(), z = Math.sin(a) * spread * random(), c = Math.cos(a), s = Math.sin(a), tone = random(), turn = random() < 0.5;
    const at = (t) => [x + (c * out + 0.08) * h * t + c * nod * out * h * 2 * t * t, h * t - nod * out * h * 1.4 * t ** 3, z + s * out * h * t + s * nod * out * h * 2 * t * t];
    for (let k = 0; k < parts; k++) {
      const p = at((k + 0.5) / parts), d = minus(at((k + 1) / parts), at(k / parts)), face = turn ? square([c, 0.2, s], d) : square([-s, 0, c], d);
      brush.colour(mixColour(foot, tip, Math.min(1, 0.1 + 0.55 * tone + 0.5 * (k + 0.5) / parts))).shift(brush.random.bell() * 0.03).stroke(...p, ...d, ...face, Math.hypot(...d) * (parts > 1 ? 1.25 : 1), wide * (parts > 1 ? 1.25 - 0.9 * k / parts : 1), parts > 1 ? 1.7 : 1.3);
    }
  }
}

// The way of a root, from its foot in the ground to the trunk. w: its angle.
const rootOf = (high, far, w, sway, low = 0.9) => (t) => { const r = mix(far, 0.12, t ** 1.12), a = w + sway * Math.sin(t * 3.14); return [Math.cos(a) * r, -low + (high + low) * Math.sin(t * 1.5) ** 0.78, Math.sin(a) * r]; };

// A tree on stilts: long ago the water took the earth from under it. Its crown is a few flat cushions with moss below.
function stilt(random, layer, variant) {
  const { high, far: reach, roots } = STILTS[variant], tall = [6.6, 7.6, 5.4][variant], lean = [0.9, -1.2, 1.5][variant], bend = [0.5, -0.6, 0.35][variant];
  const trunk = (t) => [lean * t ** 1.6, high - 0.35 + tall * t, bend * Math.sin(t * 3.1)], girth = (t) => 0.26 + 0.2 * (1 - t) + 0.26 * (1 - t) ** 5, thick = (t) => 0.17 + 0.16 * t + 0.14 * (1 - t) ** 5;
  const wash = layer(5, { reach: 1e4, inner: 21, shut: true, twin: true }), leaves = layer(5, { reach: 1e4, sway: 0.003, twin: true }), mid = layer(4, { reach: 56, inner: ARM.gone, shut: true }), soft = layer(3, { reach: 40, sway: 0.004 }), arm = layer(1, ARM.skin), line = layer(1, ARM.line);
  const ways = roots.map((w) => rootOf(high, reach, w, (random() - 0.5) * 0.3));
  for (const way of ways) tube(wash, random, way, thick, { pieces: 4, sides: 3 });
  tube(wash, random, trunk, girth, { pieces: 4, sides: 4 });
  ways.forEach((way) => { tube(mid, random, way, thick, { pieces: 11, sides: 7, fine: 0.92, alpha: 1.9 }); grooves(mid, random, way, thick, 14, 0.8, 0.045); barkSkin(arm, line, spotsOn(arm, way, thick, { from: 0.06, to: 0.78, long: 0.34, broad: 0.11 }), { long: 0.34, wide: 0.11, mossy: 0.16 }); });
  tube(mid, random, trunk, girth, { pieces: 10, sides: 7, fine: 0.92, alpha: 1.9 }); grooves(mid, random, trunk, girth, 30, 1.0, 0.055);
  const tops = [6, 6, 5][variant];
  for (let i = 0; i < tops; i++) {
    const a = i * 2.39996 + variant, t = 0.62 + 0.38 * ((i + 0.5) / tops), from = trunk(t - 0.12), out = i === tops - 1 ? 0.3 : 1.7 + 1.5 * random();
    const to = [from[0] + Math.cos(a) * out + 0.3, trunk(t)[1] + 0.35 + random() * 0.6, from[2] + Math.sin(a) * out], wide = 1.4 + random() * 0.8, flat = 0.36 + 0.16 * random(), bough = (k) => [mix(from[0], to[0], k), mix(from[1], to[1], k ** 0.7), mix(from[2], to[2], k)];
    tube(leaves, random, bough, (k) => mix(0.13, 0.05, k), { pieces: 1, sides: 2 });
    cushion(leaves, random, ...to, wide * 0.9, flat, 8, wide * 0.72, 1.6);
    cushion(soft, random, ...to, wide * 1.12, flat * 1.3, 26, wide * 0.24);
    for (let k = 0; k < 2; k++) { const b = random() * 6.28, r = wide * (0.35 + 0.6 * random()), x = to[0] + Math.cos(b) * r, z = to[2] + Math.sin(b) * r, long = 1.3 + 2 * random(); hang(leaves, random, x, to[1] - 0.05, z, long, 0.5, 2, 0.17); hang(soft, random, x, to[1], z, long * 1.15, 0.8, 6, 0.07); }
  }
  ways.forEach((way, i) => { if (i % 2) return; const p = way(0.62); hang(leaves, random, p[0], p[1] - 0.15, p[2], 0.9 + random(), 0.4, 1, 0.17); hang(soft, random, p[0], p[1] - 0.15, p[2], 1 + random() * 0.8, 1, 6, 0.06); });
}

// Where a root goes into the ground: it splits into toes, with a cushion of moss between them. The solid part of a tree on stilts.
function rootfoot(random, layer, variant) {
  const wash = layer(4, { reach: 60, inner: 9, shut: true }), mid = layer(3, { reach: 26, inner: ARM.gone, shut: true }), green = layer(4, { reach: 34, still: true }), arm = layer(1, ARM.skin), line = layer(1, ARM.line);
  for (let i = 0; i < [4, 5, 3][variant]; i++) {
    const a = (i / [4, 5, 3][variant] - 0.5) * 3.4 + random.bell() * 0.4, out = 0.55 + 0.5 * random(), top = 0.55 + 0.3 * random(), toe = (t) => [mix(-0.16, Math.cos(a) * out, t), top * (1 - t) ** 1.7 - 0.16 * t, Math.sin(a) * out * t + 0.12 * Math.sin(t * 4 + i) * t], thick = (t) => mix(0.17, 0.055, t);
    tube(wash, random, toe, thick, { pieces: 2, sides: 3 }); tube(mid, random, toe, thick, { pieces: 5, sides: 5, alpha: 1.9 });
    barkSkin(arm, line, spotsOn(arm, toe, thick, { long: 0.2, broad: 0.075 }), { long: 0.2, wide: 0.075, mossy: 0.3 });
  }
  for (let i = 0; i < 7; i++) { const a = random() * 6.283, r = 0.25 + 0.4 * random(); green.colour(mixColour(C.oliveDeep, C.oliveSun, random() * 0.8)).dab(Math.cos(a) * r, 0.05 + 0.06 * random(), Math.sin(a) * r, 0, 1, 0, 0.16 + 0.16 * random(), 1.6); }
}

// The dead giant over the totem: the pool washed the earth out from under it, and its roots still hold it up, like a high vault.
function vault(random, layer) {
  const { high, far: reach, roots } = GIANT;
  const wash = layer(6, { reach: 1e4, inner: 24, shut: true, twin: true }), mid = layer(5, { reach: 90, inner: 7.5, shut: true }), near = layer(3, { reach: 26, inner: ARM.gone, shut: true }), moss = layer(4, { reach: 1e4, sway: 0.0025, twin: true }), soft = layer(3, { reach: 48, sway: 0.003 }), arm = layer(1, ARM.skin), line = layer(1, ARM.line);
  const trunk = (t) => [1.5 * t * t, high + 11.6 * t, -1.1 * Math.sin(t * 2.2)], girth = (t) => 1.2 + 1.15 * (1 - t) ** 3;
  tube(wash, random, trunk, girth, { pieces: 5, sides: 7, tones: BONE }); tube(mid, random, trunk, girth, { pieces: 13, sides: 13, tones: BONE, fine: 0.9, alpha: 1.9 });
  grooves(mid, random, trunk, girth, 70, 2.2, 0.13, BONE); grooves(near, random, trunk, girth, 60, 1.2, 0.05, BONE, 0, 0.3);
  for (let i = 0; i < 9; i++) { const a = i * 0.698, p = trunk(1), h = 0.9 + 1.9 * random(); wash.colour(i % 2 ? C.boneSun : C.boneShade).stroke(p[0] + Math.cos(a) * 1.05, p[1] + h * 0.25, p[2] + Math.sin(a) * 1.05, Math.cos(a) * 0.1 + 0.1, 1, Math.sin(a) * 0.1, Math.cos(a), 0, Math.sin(a), h, 0.55, 1.6); } // its top broke off, in long splinters
  for (let i = 0; i < 4; i++) {
    const from = trunk(0.45 + i * 0.15), a = i * 2.2 + 0.9, out = 4.4 - i * 0.55, bough = (t) => [from[0] + Math.cos(a) * out * t, from[1] + 2.1 * t * t + 0.4 * Math.sin(t * 6), from[2] + Math.sin(a) * out * t], thin = (t) => mix(0.42, 0.07, t);
    tube(wash, random, bough, thin, { pieces: 4, sides: 3, tones: BONE }); tube(mid, random, bough, thin, { pieces: 9, sides: 5, tones: BONE, alpha: 1.9 });
    for (const t of [0.45, 0.75, 0.95]) { const p = bough(t); hang(moss, random, ...p, 2.6, 0.5, 2, 0.15); hang(soft, random, ...p, 2.8, 0.9, 7, 0.06); }
  }
  roots.forEach((w, i) => {
    const root = rootOf(high + 0.6 + random() * 0.8, reach, w, (random() - 0.5) * 0.3, 1.2), thick = (t) => 0.42 + 0.42 * t + 0.3 * (1 - t) ** 6;
    tube(wash, random, root, thick, { pieces: 8, sides: 5, tones: BONE }); tube(mid, random, root, thick, { pieces: 24, sides: 9, tones: BONE, fine: 0.9, alpha: 1.9 });
    grooves(mid, random, root, thick, 44, 1.8, 0.1, BONE); tube(near, random, root, (t) => thick(t) * 1.02, { pieces: 22, sides: 14, tones: BONE, fine: 0.8, alpha: 1.9, to: 0.36 }); grooves(near, random, root, (t) => thick(t) * 1.03, 50, 0.7, 0.03, BONE, 0, 0.36);
    boneSkin(arm, line, spotsOn(arm, root, (t) => thick(t) * 1.02, { from: 0.03, to: 0.3, long: 0.4, broad: 0.13 }), { long: 0.4, wide: 0.13, mossy: 0.2 });
    for (let k = 0; k < 4; k++) { const p = root(0.28 + 0.17 * k), long = Math.min(p[1] * 0.4, 1.2 + 2.2 * random()); hang(moss, random, p[0], p[1] - 0.4, p[2], long, 0.7, 2, 0.16); hang(soft, random, p[0], p[1] - 0.4, p[2], long * 1.1, 1.3, 9, 0.055); mid.colour(mixColour(C.oliveDeep, C.oliveSun, random())).stroke(p[0], p[1] + thick(0.5) * 0.98, p[2], ...unit(minus(root(0.33 + 0.17 * k), root(0.23 + 0.17 * k))), 0, 1, 0, 1.4, 0.6, 1.5, 0, 0.12); }
  });
}

// A tree that died standing in the water: pale as bone, with broken arms.
function snag(random, layer, variant) {
  const tall = [6.4, 4.6, 7.6][variant], lean = [0.9, 1.9, -0.6][variant], trunk = (t) => [lean * t * t, tall * t - 0.5, 0.3 * Math.sin(t * 5)], wide = (t) => 0.11 + 0.36 * (1 - t) ** 3;
  const wash = layer(5, { reach: 1e4, inner: 11, shut: true, twin: true }), mid = layer(4, { reach: 44, inner: ARM.gone, shut: true }), moss = layer(3, { reach: 60, sway: 0.004 }), arm = layer(1, ARM.skin), line = layer(1, ARM.line);
  tube(wash, random, trunk, wide, { pieces: 5, sides: 4, tones: BONE }); tube(mid, random, trunk, wide, { pieces: 13, sides: 7, tones: BONE, alpha: 1.9 }); grooves(mid, random, trunk, wide, 26, 0.7, 0.04, BONE);
  boneSkin(arm, line, spotsOn(arm, trunk, wide, { to: 3.4 / tall }), { long: 0.34, wide: 0.1, mossy: 0.14 });
  for (let i = 0; i < 5; i++) {
    const t = 0.42 + 0.13 * i, from = trunk(t), a = i * 2.4 + variant * 2, out = (1.9 - t) * (0.8 + 0.6 * random()), up = 0.5 + 0.7 * random(), bough = (k) => [from[0] + Math.cos(a) * out * k, from[1] + up * k * k * 1.6, from[2] + Math.sin(a) * out * k];
    tube(wash, random, bough, (k) => mix(0.1, 0.025, k), { pieces: 2, sides: 2, tones: BONE }); tube(mid, random, bough, (k) => mix(0.1, 0.02, k), { pieces: 5, sides: 4, tones: BONE, alpha: 1.9 });
    if (i % 2 === 0) hang(moss, random, ...bough(0.6), 1.3, 0.3, 5, 0.08);
  }
}

// Cattails: stiff blue-green blades and dark velvet heads. You look over them.
function cattail(random, layer, variant) {
  const [foot, tip] = [[C.reedDeep, C.reed], [C.reedCool, C.goldDeep], [C.reedDeep, C.oliveSun]][variant], heads = [5, 3, 6][variant], far = layer(5, { reach: 62, inner: 7, sway: 0.035 }), near = layer(3, { reach: 17, sway: 0.035 });
  blades(far, random, 6, 1.2, 0.12, 0.17, foot, tip, { spread: 0.22 }); blades(near, random, 9, 1.3, 0.034, 0.24, foot, tip, { spread: 0.28, parts: 3 });
  for (let i = 0; i < heads; i++) {
    const a = i * 2.4 + random(), r = 0.06 + 0.28 * random(), x = Math.cos(a) * r, z = Math.sin(a) * r, h = 1.15 + random() * 0.4, dx = x * 0.25, dz = z * 0.25;
    for (const [into, wide] of [[far, 0.085], [near, 0.06]]) { into.colour(mixColour(C.tail, C.tailDark, random() * 0.7)).stroke(x + dx, h, z + dz, dx, 1, dz, into === far ? 1 : 0, 0, into === far ? 0 : 1, 0.24, wide, 1.8); into.colour(C.tailSun).stroke(x + dx - 0.02, h + 0.02, z + dz + 0.02, dx, 1, dz, -0.5, 0, 0.8, 0.2, wide * 0.35, 1.5); }
    near.colour(foot).stroke(x * 0.8, h * 0.45, z * 0.8, dx, 1, dz, 0, 0, 1, h * 0.95, 0.018, 1.6);
  }
}
// Reeds taller than you, pale gold with soft plumes. A bed of them is a wall to hide behind.
function reedbed(random, layer, variant) {
  const [foot, tip] = [[C.reed, C.gold], [C.goldDeep, C.goldSun], [C.reedCool, C.gold]][variant], far = layer(5, { reach: 78, inner: 9, sway: 0.03 }), near = layer(3, { reach: 18, sway: 0.03 });
  blades(far, random, 6, 1.95, 0.2, 0.13, foot, tip, { spread: 0.4 }); blades(near, random, 8, 2.1, 0.04, 0.2, foot, tip, { spread: 0.42, parts: 4 });
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4 + random(), r = 0.12 + 0.36 * random(), x = Math.cos(a) * r, z = Math.sin(a) * r, h = 2 + random() * 0.45, tone = mixColour(C.plume, C.plumeSun, random());
    if (i < 3) far.colour(tone).stroke(x + 0.12, h, z, 0.4, 1, z * 0.3, 0, 0, 1, 0.5, 0.13, 1.4, 0.06);
    if (i < 4) for (let k = 0; k < 3; k++) near.colour(tone).shift(near.random.bell() * 0.05).stroke(x + 0.08 + k * 0.05, h - 0.12 + k * 0.1, z + (random() - 0.5) * 0.06, 0.5 + 0.3 * k, 1, random() - 0.5, 0, 0, 1, 0.26, 0.04, 1.4, 0.03);
  }
}
// Sedge: a mound of fine arching grass, on firm ground only.
function sedge(random, layer, variant) {
  const [foot, tip] = [[C.olive, C.goldSun], [C.oliveDeep, C.oliveSun], [C.olive, C.gold]][variant];
  blades(layer(5, { reach: 34, inner: 6, sway: 0.08 }), random, 5, 0.42, 0.17, 0.75, foot, tip, { nod: 0.24 }); blades(layer(3, { reach: 12, sway: 0.08 }), random, 13, 0.5, 0.028, 0.95, foot, tip, { nod: 0.26, parts: 2 });
}

/** One round leaf. @param {any} far @param {any} near @param {any} random @param {number[]} at @param {number} size @param {number} a @param {number[]} n @param {number[][]} tones */
// Far away it is two strokes, close by a fan of small ones with veins and a pale rim, so that it stays crisp at your knees.
export function dish(far, near, random, [x, y, z], size, a, n, tones, fan = 9) {
  const [deep, body, light, vein] = tones;
  const u = unit(cross(n, [Math.sin(a), 0, -Math.cos(a)])), v = cross(u, n), at = (b, r) => [x + (u[0] * Math.cos(b) + v[0] * Math.sin(b)) * r, y + (u[1] * Math.cos(b) + v[1] * Math.sin(b)) * r, z + (u[2] * Math.cos(b) + v[2] * Math.sin(b)) * r];
  const tone = random();
  far.colour(mixColour(deep, body, tone * 0.5)).stroke(x, y - 0.03, z, ...u, ...n, size, size * 0.95, 1.75, 0, -0.04);
  far.colour(mixColour(body, light, tone * 0.8)).stroke(x - 0.03, y + 0.01, z, ...v, ...n, size * 0.82, size * 0.62, 1.5, 0, -0.04);
  for (let k = 0; k < fan; k++) {
    const b = 0.35 + k / fan * 5.6, p = at(b, size * 0.26), out = minus(at(b, size * 0.5), [x, y, z]), lit = 0.5 + 0.5 * Math.cos(b + 1.2) + random.bell() * 0.2;
    near.colour(mixColour(mixColour(deep, body, 0.25 + 0.75 * lit), light, Math.max(0, lit - 0.55) * 1.3)).shift(random.bell() * 0.02).stroke(p[0], p[1] + 0.005 * k / fan, p[2], ...out, ...n, size * 0.5, size * 0.36 * 9 / fan, 2);
    const q = at(b, size * 0.24), e = at(b + 0.12, size * 0.47); near.colour(vein).stroke(q[0], q[1] + 0.012, q[2], ...out, ...n, size * 0.42, 0.013, 1.5);
    near.colour(mixColour(light, body, random() * 0.6)).stroke(e[0], e[1] + 0.014, e[2], ...cross(n, out), ...n, size * 2.6 / fan, 0.024, 1.5);
  }
}
// A flower with two rings of petals around a gold heart.
export function blossom(far, near, random, [x, y, z], size, [pale, warm, tip]) {
  for (let ring = 0; ring < 2; ring++) for (let k = 0; k < 6; k++) {
    const b = k * 1.047 + ring * 0.5, c = Math.cos(b), s = Math.sin(b), open = ring ? 0.8 : 1.7, out = unit([c * open, 1.2, s * open]), px = x + c * 0.31 * size * open, pz = z + s * 0.31 * size * open, py = y + 0.26 * size, face = [-c, open * 0.8, -s];
    far.colour(mixColour(pale, ring ? pale : warm, 0.4 + random() * 0.4)).stroke(px, py, pz, ...out, ...face, size, size * 0.5, 1.65);
    near.colour(mixColour(pale, ring ? pale : warm, 0.3 + random() * 0.4)).stroke(px, py, pz, ...out, ...face, size, size * 0.42, 2);
    near.colour(tip).stroke(px + out[0] * size * 0.34, py + out[1] * size * 0.34, pz + out[2] * size * 0.34, ...out, ...face, size * 0.34, size * 0.14, 1.5); near.colour(warm).stroke(px, py + 0.004, pz, ...out, ...face, size * 0.7, 0.012, 1.3);
  }
  far.colour(C.heart).dab(x, y + 0.26 * size, z, 0, 1, 0, size * 0.42, 1.8, 1);
  for (let k = 0; k < 7; k++) near.colour(k % 2 ? C.heart : C.goldDeep).dab(x + Math.cos(k * 0.9) * size * 0.12, y + 0.32 * size, z + Math.sin(k * 0.9) * size * 0.12, 0, 1, 0, 0.022, 1.8, 1.4);
}
const LOTUS = [C.lotusCool, C.lotus, C.lotusSun, C.lotusDeep], PADS = [C.padDeep, C.pad, C.padSun, C.padDeep], VIOLET = [C.violetDeep, C.padViolet, C.pad, C.padDeep];

// Lotus: round leaves held above the water like dishes, and large pale flowers.
function lotus(random, layer, variant) {
  const far = layer(6, { reach: 75, inner: 5, sway: 0.012 }), near = layer(3, { reach: 17, sway: 0.012 }), count = [6, 8, 5][variant];
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996 + random() * 0.7, r = 0.2 + 0.85 * Math.sqrt(i / count), x = Math.cos(a) * r, z = Math.sin(a) * r, h = i % 3 === 2 ? 0.04 : 0.28 + random() * 0.4;
    dish(far, near, random, [x, h, z], 0.52 + random() * 0.3, a, unit([Math.cos(a) * 0.28 * random(), 1, Math.sin(a) * 0.28]), LOTUS);
    if (h > 0.1) for (const into of [far, near]) into.colour(C.lotusDeep).stroke(x, h * 0.5, z, 0, 1, 0, 0, 0, 1, h, 0.026, 1.7);
  }
  for (let f = 0; f < [1, 2, 0][variant]; f++) {
    const a = 1 + f * 2.6, x = Math.cos(a) * 0.4, z = Math.sin(a) * 0.4, h = 0.7 + f * 0.16;
    for (const into of [far, near]) into.colour(C.lotusDeep).stroke(x, h * 0.5, z, 0, 1, 0, 0, 0, 1, h, 0.03, 1.6);
    blossom(far, near, random, [x, h, z], 0.24, [C.pinkSun, C.pink, C.rose]);
  }
}
// Pads that lie flat on the water, some with a violet underside turned up, some in flower.
function pads(random, layer, variant) {
  const far = layer(5, { reach: 60, inner: 5, still: true }), near = layer(3, { reach: 15, still: true });
  for (let i = 0; i < 6; i++) { const a = i * 2.4 + random(), r = i === 0 ? 0 : 0.3 + random() * 0.5; dish(far, near, random, [Math.cos(a) * r, 0.03 + 0.004 * i, Math.sin(a) * r], 0.3 + random() * 0.26, a, UP, random() < 0.16 ? VIOLET : PADS, 7); }
  if (variant) blossom(far, near, random, [0, 0.06, 0], 0.17, [C.pinkSun, C.violetSun, C.violet]);
}
// Blue flags: sword leaves and violet flowers along the water, the strongest colour of the marsh.
function iris(random, layer, variant) {
  const far = layer(4, { reach: 40, sway: 0.05 }), near = layer(3, { reach: 13, sway: 0.05 });
  blades(far, random, 5, 0.62, 0.09, 0.3, C.reedDeep, C.reed, { spread: 0.14 }); blades(near, random, 9, 0.7, 0.035, 0.36, C.reedCool, C.oliveSun, { spread: 0.15, parts: 2 });
  for (let i = 0; i < [4, 3][variant]; i++) {
    const a = i * 2.2 + random(), r = 0.08 + 0.18 * random(), x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.66 + random() * 0.16, tone = variant ? C.violetSun : C.violet;
    for (let k = 0; k < 3; k++) {
      const b = k * 2.094 + a, c = Math.cos(b), s = Math.sin(b);
      far.colour(mixColour(tone, C.violetDeep, random() * 0.4)).stroke(x + c * 0.06, h - 0.01, z + s * 0.06, c, -0.5, s, c * 0.5, 1, s * 0.5, 0.15, 0.09, 1.6);
      near.colour(mixColour(tone, C.violetSun, 0.5)).stroke(x + c * 0.02, h + 0.07, z + s * 0.02, c * 0.3, 1, s * 0.3, c, 0, s, 0.12, 0.05, 1.5); near.colour(C.heart).stroke(x + c * 0.05, h + 0.012, z + s * 0.05, c, -0.4, s, 0, 1, 0, 0.05, 0.016, 1.4);
    }
  }
}

// A cap on a shelf or a stem: a pale top with a violet shade below.
export function cap(brush, random, x, y, z, size, out, [under, body, top] = [C.capShade, C.cap, C.capSun]) {
  const n = unit([out[0] * 0.5, 1, out[2] * 0.5]);
  brush.colour(mixColour(C.gill, under, random())).stroke(x, y - size * 0.16, z, -out[2] + 0.01, 0, out[0], ...n, size, size * 0.6, 1.7);
  brush.colour(mixColour(under, body, 0.45 + 0.3 * random())).stroke(x, y, z, -out[2] + 0.01, 0, out[0], ...n, size * 1.05, size * 0.66, 1.9, 0, size * 0.12);
  brush.colour(mixColour(body, top, random())).stroke(x - out[0] * size * 0.07, y + size * 0.05, z - out[2] * size * 0.07, -out[2] + 0.01, 0, out[0], ...n, size * 0.82, size * 0.46, 1.7, 0, size * 0.09);
}
// A fallen trunk, half sunk, with cushions of moss and pale mushrooms in steps along its side.
function sunklog(random, layer, variant) {
  const long = [5.4, 3.6, 6.4][variant], thick = [0.4, 0.33, 0.46][variant], rise = [0.35, 0.12, 0.8][variant], at = (t) => [(t - 0.5) * long, thick * 0.5 + rise * t * t, 0.35 * Math.sin(t * 2.6)], wide = (t) => thick * (1.05 - 0.35 * t);
  const wash = layer(5, { reach: 110, inner: 10, shut: true }), mid = layer(4, { reach: 32, inner: ARM.gone, shut: true }), green = layer(4, { reach: 50, still: true }), arm = layer(1, ARM.skin), line = layer(1, ARM.line);
  tube(wash, random, at, wide, { pieces: 5, sides: 5 }); tube(mid, random, at, wide, { pieces: 12, sides: 10, fine: 0.92, alpha: 1.9 }); grooves(mid, random, at, (t) => wide(t) * 1.02, 40, 0.7, 0.04);
  barkSkin(arm, line, spotsOn(arm, at, wide, {}), { long: 0.34, wide: 0.1, mossy: 0.35 });
  for (const [t, way] of [[0, -1], [1, 1]]) { const end = at(t), r = wide(t); for (const [into, k] of [[wash, 1], [arm, 1]]) { into.colour(C.goldDeep).stroke(end[0] + way * 0.03, end[1], end[2], 0, 1, 0, way, 0.1, 0, r * 1.8 * k, r * 1.7, 1.9); into.colour(C.barkDark).stroke(end[0] + way * 0.05, end[1], end[2], 0, 1, 0, way, 0.1, 0, r * 0.8, r * 0.7, 1.8); } }
  for (let i = 0; i < 16; i++) { const p = at(random()); green.colour(mixColour(C.oliveDeep, C.oliveSun, random())).stroke(p[0], p[1] + thick * 0.84, p[2] + (random() - 0.5) * 0.2, 1, 0, random() - 0.5, 0, 1, (random() - 0.5) * 0.5, 0.35 + random() * 0.35, 0.18, 1.6, 0, 0.05); }
  for (let i = 0; i < 18; i++) { const t = 0.1 + 0.27 * Math.floor(i / 6) + 0.05 * (i % 6) * (0.6 + 0.6 * random()), p = at(t), s = Math.floor(i / 3) % 2 ? -1 : 1, up = (0.15 + 0.7 * random()) * thick, size = 0.13 + random() * 0.15; cap(green, random, p[0], p[1] + up, p[2] + s * (Math.sqrt(Math.max(0.02, wide(t) ** 2 - up * up)) + size * 0.25), size, [0, 0, s]); }
}
// Knees: roots that come up for air, like a small crowd of stumps.
function knees(random, layer, variant) {
  const wash = layer(4, { reach: 60, inner: 8, shut: true }), mid = layer(4, { reach: 26, inner: ARM.gone, shut: true }), arm = layer(1, ARM.skin), line = layer(1, ARM.line);
  for (let i = 0; i < [6, 4, 8][variant]; i++) {
    const a = i * 2.39996, r = i ? 0.24 + 0.5 * Math.sqrt(i / 7) : 0, x = Math.cos(a) * r, z = Math.sin(a) * r, h = (0.26 + 0.42 * random()) * (i ? 1 : 1.5), knee = (t) => [x + 0.07 * t, h * t - 0.1, z + 0.05 * t * Math.sin(i)], wide = (t) => mix(0.16, 0.075, t ** 0.7) * (t > 0.92 ? 0.7 : 1);
    tube(wash, random, knee, wide, { pieces: 2, sides: 3 }); tube(mid, random, knee, wide, { pieces: 4, sides: 6, alpha: 1.9 });
    for (const into of [mid, arm]) into.colour(C.barkSun).dab(x + 0.07, h - 0.1, z + 0.05 * Math.sin(i), 0, 1, 0, 0.13, 1.8, 1.1);
    barkSkin(arm, line, spotsOn(arm, knee, wide, { long: 0.17, broad: 0.07 }), { long: 0.17, wide: 0.07, mossy: 0.2 });
  }
}

export const PLANTS = { stilt, rootfoot, vault, snag, cattail, reedbed, sedge, lotus, pads, iris, sunklog, knees };
