// The template library: every plant and rock is painted once here and then reused all over the island,
// each copy with its own turn, size and tint. To add one, add a function and name it in a zone's data file.
//
// Each function gets a variant's random numbers and `layer(perStroke, options)`, which starts a new layer of strokes.
// Layers add up: the first is seen from far away, the later ones only close by. reach is in metres.
import { hex, mix, mixColour } from '../lib/math.js';
import { ARM, around, skinOf, square } from './bark.js';
import { trunkOf } from './palm.js';

const UP = [0, 1, 0];
export const C = Object.fromEntries(Object.entries({
  leafSun: '#d3d878', leaf: '#93b356', leafMid: '#6a9652', leafDeep: '#3f7459', leafCool: '#3d6a72', leafShade: '#405f7c',
  bark: '#b59a84', barkSun: '#dcc6a8', barkShade: '#7d6f7d', husk: '#8a7358',
  grape: '#6fb57c', grapeSun: '#c4ecae', grapeDeep: '#3f7f64', kelp: '#335f52', kelpSun: '#6da387',
  rock: '#b1a69f', rockSun: '#e9dfcf', rockShade: '#7a778f', rockDeep: '#5f6080', moss: '#8fa566',
  wood: '#cbb9a6', woodSun: '#ece0cd', woodShade: '#928799',
  straw: '#e6d596', white: '#fffaf0', cream: '#fbeecb', pink: '#e8879f', rose: '#c9587c', lilac: '#a99ad6', blue: '#7fa2dd', yellow: '#f2d15c',
  shell: '#fff3e6', shellPink: '#eec3bb', star: '#cf7f86', pebble: '#a9a1a6', wetSand: '#cfb294', sandDeep: '#a98f86', sandLit: '#fbf0da', foam: '#f2f7f2', sky: '#b7c9d6', silt: '#857a85', siltDark: '#5f5769',
}).map(([k, v]) => [k, hex(v)]));

// A point on a frond: it rises from the crown, arches over and hangs down.
const frond = (dir, long, rise, fall, t) => [dir[0] * long * (t - 0.12 * t * t), rise * long * t - fall * long * t * t, dir[1] * long * (t - 0.12 * t * t)];
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// The crown of a palm: fronds that rise, arch over and hang down, with leaflets on both sides.
export function fronds(random, { far, mid, near }, crown, { count, short, full }) {
  for (let i = 0; i < count; i++) {
    const young = i % 3 === 0, a = i / count * 6.283 * 1.618 * 3 + random() * 0.35, dir = [Math.cos(a), Math.sin(a)];
    const long = (young ? short : full) * (0.88 + 0.26 * random()), rise = young ? 0.95 + 0.25 * random() : 0.42 + 0.3 * random(), fall = young ? 0.85 : 0.95 + 0.4 * random();
    const at = (t) => { const p = frond(dir, long, rise, fall, t); return [crown[0] + p[0], crown[1] + p[1], crown[2] + p[2]]; };
    const across = [-dir[1], 0, dir[0]];
    for (let k = 0; k < 4; k++) {
      const t = (k + 0.45) / 4, p = at(t), d = minus(at(t + 0.1), at(t - 0.1)), n = unit(cross(across, d)), up = n[1] < 0 ? n.map((x) => -x) : n;
      const tone = mixColour(young ? C.leafSun : C.leaf, C.leafMid, 0.25 + 0.45 * t + 0.2 * random());
      const wide = long * 0.24 * Math.sin(Math.PI * Math.min(1, t * 0.85 + 0.13));
      far.colour(mixColour(C.leafCool, C.leafDeep, random())).shift(random() * 0.03);
      far.stroke(p[0], p[1] - 0.2, p[2], ...d, ...up, long * 0.34, wide * 1.1, 1.05);
      far.colour(tone).shift(far.random.bell() * 0.04, 0.015);
      far.stroke(p[0], p[1], p[2], ...d, ...up, long * 0.33, wide * 0.7, 1.15);
    }
    for (let k = 2; k < 19; k++) for (const s of [-1, 1]) { // Leaflets hang from both sides of the rib.
      const t = (k + random() * 0.6) / 19, p = at(t), d = unit(minus(at(t + 0.06), at(t - 0.02)));
      const leaf = long * 0.29 * Math.sin(Math.PI * Math.min(1, t * 0.8 + 0.18)) * (0.8 + 0.4 * random());
      const hang = 0.35 + 0.9 * t + 0.35 * random();
      const w = unit([across[0] * s + d[0] * 0.75, d[1] * 0.75 - hang, across[2] * s + d[2] * 0.75]);
      const into = k % 3 === 0 ? near : mid;
      into.colour(mixColour(s > 0 ? C.leafSun : C.leaf, C.leafDeep, Math.min(1, 0.12 + 0.55 * random() + (young ? 0 : 0.18)))).shift(random() * 0.05);
      into.stroke(p[0] + w[0] * leaf * 0.5, p[1] + w[1] * leaf * 0.5, p[2] + w[2] * leaf * 0.5, ...w, ...unit(cross(w, d)), leaf, 0.115, 1.15, 0, 0.05);
    }
  }
}

// A trunk you stand right in front of: strokes that lie on it all around, so its sides are sharp. It takes over from the long,
// wide strokes of the same piece, which are a layer of their own and go as you come near.
export function bark(brush, random, at, radius, from, to, rings, per, up = false) {
  for (let i = 0; i < rings; i++) {
    const t = mix(from, to, (i + 0.5) / rings), m = at(t), high = (at(to)[1] - at(from)[1]) / rings, r = radius(t), turn = random() * 6.283;
    for (let k = 0; k < per; k++) {
      const a = turn + k / per * 6.283, x = Math.cos(a), z = Math.sin(a), light = x * -0.6 + z * 0.8 + brush.random.bell() * 0.25, tone = light > 0 ? mixColour(C.bark, C.barkSun, Math.min(1, light)) : mixColour(C.bark, C.barkShade, Math.min(1, -light * 1.2));
      const round = r * 6.283 / per;
      brush.colour(tone).shift(brush.random.bell() * 0.03);
      if (up) brush.stroke(m[0] + x * r, m[1], m[2] + z * r, (random() - 0.5) * 0.15, 1, (random() - 0.5) * 0.15, x, 0, z, high * 2.6, round * 1.35, 1.5);
      else brush.stroke(m[0] + x * r, m[1], m[2] + z * r, -z, 0, x, x, 0, z, round * 1.7, high * 1.6, 1.5);
      if (random() < 0.3) brush.colour(random() < 0.75 ? C.barkShade : C.barkSun).stroke(m[0] + x * (r + 0.008), m[1] - high * 0.4, m[2] + z * (r + 0.008), ...(up ? [(random() - 0.5) * 0.2, 1, (random() - 0.5) * 0.2] : [-z, 0.05, x]), x, 0, z, up ? high * 1.6 : round * 1.2, 0.028, 1.2);
    }
  }
}

const wood = (light) => (light > 0 ? mixColour(C.bark, C.barkSun, Math.min(1, light)) : mixColour(C.bark, C.barkShade, Math.min(1, -light)));
const skin = skinOf({ tone: wood, dark: C.barkShade, sun: C.barkSun, lit: [-0.6, 0.8] });

function palm(random, layer, variant) {
  const trunk = trunkOf(variant), crown = trunk(1);
  const far = layer(7, { reach: 1e4, sway: 0.011 }), mid = layer(4, { reach: 62, sway: 0.011 }), near = layer(4, { reach: 22, sway: 0.011 }), low = layer(7, { reach: 1e4, inner: 9, sway: 0.011 }), stem = layer(4, { reach: 22, inner: ARM.gone, sway: 0.011 }), arm = layer(1, { ...ARM.skin, sway: 0.011 }), line = layer(1, { ...ARM.line, sway: 0.011 });
  for (let i = 0; i < 7; i++) {
    const into = i < 3 ? low : far;
    const a = trunk(i / 7), b = trunk((i + 1) / 7), d = minus(b, a), m = trunk((i + 0.5) / 7), wide = mix(0.44, 0.24, i / 7);
    into.colour(mixColour(C.barkSun, C.bark, 0.35 + 0.3 * random()));
    into.stroke(m[0] - 0.05, m[1], m[2] + 0.04, ...d, ...square([0.6, 0, 0.8], d), 1.6, wide, 1.4);
    into.colour(C.barkShade);
    into.stroke(m[0] + wide * 0.3, m[1], m[2] - 0.06, ...d, ...square([0.8, 0, -0.5], d), 1.5, wide * 0.6, 1.1);
  }
  const thick = (t) => mix(0.215, 0.105, t / 0.44), rough = { to: 0.44, long: 0.4, wide: 0.07, cracks: 1, rings: 0.1 };
  bark(stem, random, trunk, thick, 0, 0.44, 26, 6); skin(arm, line, around(arm, trunk, thick, rough), rough);
  for (let i = 0; i < 26; i++) { // Rings on the trunk.
    const m = trunk((i + random()) / 27), a = random() * 6.28, w = mix(0.2, 0.12, i / 26);
    near.colour(random() < 0.6 ? C.barkShade : C.barkSun).shift(near.random.bell() * 0.05);
    near.stroke(m[0] + Math.cos(a) * w, m[1], m[2] + Math.sin(a) * w, -Math.sin(a), 0.1, Math.cos(a), Math.cos(a), 0, Math.sin(a), 0.32, 0.06, 1);
  }
  fronds(random, { far, mid, near }, crown, { count: 13, short: 2.9, full: 3.7 });
  for (let i = 0; i < 5; i++) {
    const a = i * 1.35 + variant, x = crown[0] + Math.cos(a) * 0.24, z = crown[2] + Math.sin(a) * 0.24;
    mid.colour(mixColour(C.leafMid, C.leafDeep, random())).dab(x, crown[1] - 0.28, z, Math.cos(a), 0.2, Math.sin(a), 0.27, 1.5, 1.1);
    near.colour(C.cream).dab(x + Math.cos(a) * 0.1, crown[1] - 0.2, z + Math.sin(a) * 0.1, Math.cos(a), 0.6, Math.sin(a), 0.08, 1);
  }
}

// A young palm no taller than you, so its coconuts hang within reach. The coconuts are solid things, drawn elsewhere
// (data/foods.json says where they hang). Its fronds rise steeply, which leaves the view on them open.
function lowpalm(random, layer, variant) {
  const far = layer(6, { reach: 95, sway: 0.018 }), mid = layer(4, { reach: 42, sway: 0.018 }), near = layer(4, { reach: 14, sway: 0.018 }), low = layer(6, { reach: 95, inner: 7, sway: 0.018 }), stem = layer(4, { reach: 14, inner: ARM.gone, sway: 0.018 }), arm = layer(1, { ...ARM.skin, sway: 0.018 }), line = layer(1, { ...ARM.line, sway: 0.018 });
  const lean = [0.16, -0.12][variant], crown = [lean, 1.9, 0.04];
  for (let i = 0; i < 4; i++) {
    const t = (i + 0.5) / 4, x = lean * t * t, y = 1.82 * t, wide = mix(0.36, 0.2, t);
    low.colour(mixColour(C.barkSun, C.bark, 0.35 + 0.3 * random())).stroke(x - 0.03, y, 0.03, lean * t, 1, 0, 0.6, 0, 0.8, 0.6, wide, 1.4);
    low.colour(C.barkShade).stroke(x + wide * 0.3, y, -0.05, lean * t, 1, 0, 0.8, 0, -0.5, 0.5, wide * 0.6, 1.1);
  }
  const trunk = (t) => [lean * t * t, 1.86 * t, 0], thick = (t) => mix(0.17, 0.1, t), rough = { long: 0.3, wide: 0.06, cracks: 1, rings: 0.08 };
  bark(stem, random, trunk, thick, 0, 1, 17, 5); skin(arm, line, around(arm, trunk, thick, rough), rough);
  for (let i = 0; i < 16; i++) { // the rough stumps of old fronds
    const t = (i + random()) / 17, a = i * 2.4, w = mix(0.17, 0.11, t);
    near.colour(random() < 0.55 ? C.barkShade : C.barkSun).stroke(lean * t * t + Math.cos(a) * w, 1.82 * t, Math.sin(a) * w, -Math.sin(a), 0.5, Math.cos(a), Math.cos(a), 0.2, Math.sin(a), 0.2, 0.07, 1.1);
  }
  fronds(random, { far, mid, near }, crown, { count: 10, short: 1.55, full: 2.05 });
}

// Leaves on a rounded clump: dark and cool below, bright on top.
export function clump(brush, random, cx, cy, cz, rx, ry, count, size, options = {}) {
  const { dark = C.leafCool, body = C.leafMid, sun = C.leafSun, shell = 0.8, long = 1.7, alpha = 1.25 } = options;
  for (let i = 0; i < count; i++) {
    const y = 1 - 1.75 * ((i + 0.5) / count) , r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996 + random();
    const n = [Math.cos(a) * r, y, Math.sin(a) * r], k = shell + (1 - shell) * random();
    const high = y * 0.5 + 0.5 + brush.random.bell() * 0.22;
    brush.colour(high < 0.45 ? mixColour(dark, body, Math.max(0, high / 0.45)) : mixColour(body, sun, Math.min(1, (high - 0.45) / 0.5))).shift(brush.random.bell() * 0.035);
    brush.dab(cx + n[0] * rx * k, cy + n[1] * ry * k, cz + n[2] * rx * k, n[0], n[1] + 0.35, n[2], size * (0.75 + 0.5 * random()), alpha, long);
  }
}

function tree(random, layer, variant) {
  const tall = [7.2, 9.4, 6.2][variant], spread = [3.6, 3.9, 4.2][variant];
  const far = layer(6, { reach: 1e4, sway: 0.006 }), mid = layer(4, { reach: 58, sway: 0.008 }), near = layer(3, { reach: 20, sway: 0.009 }), low = layer(6, { reach: 1e4, inner: 11, sway: 0.006 }), stem = layer(3, { reach: 20, inner: ARM.gone, sway: 0.006 }), arm = layer(1, { ...ARM.skin, sway: 0.006 }), line = layer(1, { ...ARM.line, sway: 0.006 });
  const bough = (from, to, wide, into = far) => {
    const d = minus(to, from), m = [0, 1, 2].map((i) => (from[i] + to[i]) / 2), long = Math.hypot(...d);
    into.colour(mixColour(C.bark, C.barkSun, random() * 0.6)).stroke(m[0], m[1], m[2] + 0.03, ...d, ...square([0.5, 0, 0.8], d), long * 1.15, wide, 1.4);
    into.colour(C.barkShade).stroke(m[0] + wide * 0.32, m[1], m[2] - 0.03, ...d, ...square([0.8, 0, -0.4], d), long * 1.1, wide * 0.55, 1.2);
  };
  const fork = [0.3, tall * 0.42, 0.1];
  bough([0, -0.3, 0], [0.16, tall * 0.22, 0.02], 0.72, low);
  bough([0.16, tall * 0.2, 0.02], fork, 0.55, low);
  const trunk = (t) => [mix(0, fork[0], t * t), tall * 0.44 * t - 0.1, fork[2] * t], thick = (t) => mix(0.34, 0.25, t), rough = { long: 0.42, wide: 0.08 };
  bark(stem, random, trunk, thick, 0, 1, 18, 9, true); skin(arm, line, around(arm, trunk, thick, rough), rough);
  const tops = variant === 1 ? 9 : 8;
  for (let i = 0; i < tops; i++) {
    const a = i * 2.39996 + 0.4, ring = i === 0 ? 0.15 : Math.sqrt(i / tops) * 1.02;
    const x = Math.cos(a) * spread * ring, z = Math.sin(a) * spread * ring, y = tall * (0.98 - 0.36 * ring * ring) + (random() - 0.5) * 0.8;
    const wide = spread * (0.5 - 0.08 * ring) * (0.9 + 0.3 * random()), high = wide * 0.62;
    if (i % 2 === 0) bough(fork, [x * 0.7, y - high * 0.4, z * 0.7], 0.24);
    clump(far, random, x, y, z, wide * 0.85, high * 0.85, 9, wide * 0.72, { shell: 0.7, long: 1.5, alpha: 1.35 });
    clump(mid, random, x, y, z, wide * 1.02, high * 1.05, 34, wide * 0.27, { shell: 0.88 });
    clump(near, random, x, y, z, wide * 1.08, high * 1.1, 60, 0.21, { shell: 0.92, long: 2 });
  }
}

function bush(random, layer, variant) {
  const far = layer(6, { reach: 130, inner: 14, sway: 0.012 }), mid = layer(4, { reach: 42, sway: 0.016 }), near = layer(3, { reach: 13, sway: 0.02 });
  const look = [{}, { sun: C.leaf, body: C.leafDeep, dark: C.leafShade }, { sun: C.straw, body: C.leaf }][variant];
  const lumps = [[0, 0.62, 0, 0.95], [0.75, 0.42, 0.25, 0.66], [-0.62, 0.4, -0.35, 0.72], [0.1, 0.36, -0.78, 0.6]];
  for (const [x, y, z, r] of lumps.slice(0, variant === 2 ? 3 : 4)) {
    clump(far, random, x, y, z, r * 0.8, r * 0.7, 7, r * 0.72, { ...look, shell: 0.65, alpha: 1.35 });
    // Near you, the soft middle is dark and lies deeper, and leaves cover it.
    clump(mid, random, x, y, z, r * 0.68, r * 0.6, 8, r * 0.62, { dark: C.leafShade, body: C.leafDeep, sun: C.leafDeep, shell: 0.7, alpha: 1.3 });
    clump(mid, random, x, y, z, r, r * 0.86, 44, r * 0.25, { ...look, shell: 0.88 });
    clump(near, random, x, y, z, r * 1.04, r * 0.92, 80, 0.115, { ...look, shell: 0.92, long: 1.9 });
  }
}

function rock(random, layer, variant) { boulder(random, layer, [[0.95, 0.62, 0.75], [0.75, 0.5, 0.8], [1.15, 0.85, 0.85]][variant]); }

// A rock of this size: half of its width, height and depth. Returns where its surface lies in a direction, and which way it faces there.
function boulder(random, layer, /** @type {number[]} */ S, wet = false) {
  // The widest strokes go as you come near, or it would be a soft heap in front of you. The next ones lie a little deeper and
  // fill it, and the fine ones on them make its faces.
  const far = layer(6, { reach: 1e4, inner: 15, still: true }), mid = layer(5, { reach: 40, still: true, inner: 3 }), near = layer(3, { reach: 13, still: true }), close = layer(3, { reach: 5.5, still: true, bias: -0.12 });
  const lift = S[1] * 0.25;
  // Flat faces: points on a ball are pulled towards a few random planes.
  const planes = Array.from({ length: 9 }, () => { const n = unit([random() * 2 - 1, random() * 1.4 - 0.35, random() * 2 - 1]); return { n, d: 0.72 + random() * 0.22, tone: random() - 0.5 }; });
  const face = (/** @type {number[]} */ n) => { // the plane a ray through n meets first, and the next one
    let best = 1.02, next = 1e9; /** @type {any} */ let plane = null, other = null;
    for (const p of planes) { const c = p.n[0] * n[0] + p.n[1] * n[1] + p.n[2] * n[2], k = c > 0.05 ? p.d / c : 1e9; if (k < best) { next = best; other = plane; best = k; plane = p; } else if (k < next) { next = k; other = p; } }
    return { k: best, n: unit((plane?.n ?? n).map((v, i) => v / S[i])), tone: plane?.tone ?? 0, plane, other: next < best * 1.045 ? other : null };
  };
  const lay = (brush, /** @type {number[]} */ n, d, normal, /** @type {number} */ long, /** @type {number} */ wide, alpha, deep = 1) => {
    const lean = d[0] * normal[0] + d[1] * normal[1] + d[2] * normal[2], along = unit(d.map((v, i) => v - normal[i] * lean)), side = unit([normal[1] * d[2] - normal[2] * d[1], normal[2] * d[0] - normal[0] * d[2], normal[0] * d[1] - normal[1] * d[0]]);
    let at = n.map((v, i) => v * S[i]);
    // No end of a stroke sticks out over the edge of the rock: it moves in, and gets shorter if that isn't enough.
    for (let turn = 0; turn < 8; turn++) {
      let most = 0; const move = [0, 0, 0];
      for (const [way, half] of /** @type {[number[], number][]} */ ([[along, long * 0.46], [along, -long * 0.46], [side, wide * 0.46], [side, -wide * 0.46]])) {
        const u = at.map((v, i) => (v + way[i] * half) / S[i]), size = Math.hypot(...u), out = size - face(u.map((v) => v / size)).k;
        if (out > 0.012) { most = Math.max(most, out); for (let i = 0; i < 3; i++) move[i] -= way[i] * Math.sign(half) * out; }
      }
      if (!most) break;
      if (turn > 1) { long *= 0.8; wide *= 0.85; }
      const u = at.map((v, i) => (v + move[i]) / S[i]), size = Math.hypot(...u), k = face(u.map((v) => v / size)).k; at = u.map((v, i) => v / size * k * S[i]);
    }
    brush.stroke(at[0] * deep, at[1] * deep + lift, at[2] * deep, ...along, ...normal, long, wide, alpha);
  };
  const paint = (brush, count, size, wide, alpha, deep, detail, lines = 0) => {
    for (let i = 0; i < count; i++) {
      const y = 1 - 1.35 * ((i + 0.5) / count), r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996 + random() * 0.5;
      const n = [Math.cos(a) * r, y, Math.sin(a) * r], f = face(n), up = f.n[1] + brush.random.bell() * 0.04 + f.tone * (wet ? 1 : 0.6);
      // Bright above, grey-violet at the sides, dark where it meets the ground.
      let tone = up > 0.62 ? mixColour(C.rock, C.rockSun, Math.min(1, (up - 0.62) * 3)) : mixColour(C.rockShade, C.rock, Math.max(0, up + 0.25) / 0.87 * 0.85);
      if (y < 0) tone = mixColour(tone, C.rockDeep, Math.min(0.7, -y * 2.2));
      if (wet) tone = mixColour(tone, C.rockDeep, 0.5 - 0.25 * Math.max(0, f.tone) + 0.35 * Math.max(0, 0.15 - y));
      if (detail && random() < 0.12) tone = mixColour(tone, up > 0.4 ? C.moss : C.rockDeep, 0.45);
      brush.colour(tone).shift(brush.random.bell() * (lines ? 0.06 : 0.03));
      const d = Math.abs(f.n[1]) > 0.75 ? [1, 0, random() - 0.5] : [random() * 0.5 - 0.25, 1, random() * 0.5 - 0.25];
      if (random() < lines) { brush.shift(random() < 0.6 ? -0.12 : 0.09); lay(brush, n.map((v) => v * f.k), d, f.n, size * 2, size * 0.14, 1, deep + 0.006); } // fine lines on it
      else lay(brush, n.map((v) => v * f.k), d, f.n, size * (1 + random() * 0.6), size * wide, alpha, deep);
    }
  };
  // Where two faces meet, the light catches the edge above, and below it lies a dark crack.
  const edges = (brush, count, long, wide) => {
    for (let i = 0; i < 900 && count > 0; i++) {
      const y = 0.95 - 1.1 * random(), a = random() * 6.283, r = Math.sqrt(1 - y * y), n = [Math.cos(a) * r, y, Math.sin(a) * r], f = face(n); if (!f.plane || !f.other) continue;
      const p = f.plane.n, q = f.other.n, d = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]].map((v, k) => v * S[k]); if (Math.hypot(...d) < 0.2) continue;
      const lit = Math.max(p[1], q[1]) > 0.35; count--;
      brush.colour(lit ? (wet ? mixColour(C.rock, C.rockSun, 0.1) : mixColour(C.rockSun, C.white, 0.3)) : C.rockDeep).shift(brush.random.bell() * 0.03);
      lay(brush, n.map((v) => v * f.k * 1.006), d, unit([0, 1, 2].map((k) => (p[k] + q[k]) / S[k])), long * (0.7 + 0.6 * random()), wide, wet && lit ? 0.6 : 1.3);
    }
  };
  paint(far, 20, S[0] * 0.62, 0.78, 1.7, 1, false);
  paint(mid, 66, S[0] * 0.42, 0.75, 1.7, 0.93, false);
  paint(near, 170, S[0] * 0.27, 0.6, 1.5, wet ? 0.985 : 1, true); if (!wet) edges(near, 30, S[0] * 0.3, S[0] * 0.034);
  // Right in front of you: short strokes that keep to their face, so each face is a plane with its own light.
  paint(close, 760, S[0] * 0.13, 0.5, 1.6, 1.004, true, 0.25); edges(close, 110, S[0] * 0.15, S[0] * 0.012);
  return (/** @type {number[]} */ way) => { const n = unit(way.map((v, i) => v / S[i])), f = face(n), at = n.map((v, i) => v * f.k * S[i]); return { at: [at[0], at[1] + lift, at[2]], n: f.n }; };
}

// A rock on a tidal shelf with a sea grape on it: one plant that is rooted on top. Its runners creep down the sides, thick with
// leaves, and four of them end where a string of beads hangs. The strings are solid things (data/foods.json says where they
// hang), so a picked plant is left with its runners.
const STRINGS = [[0.68, 0.62, 0.24], [-0.16, 0.62, 0.68], [-0.66, 0.62, -0.24], [0.2, 0.62, -0.66]];
function graperock(random, layer) {
  const surface = boulder(random, layer, [0.86, 0.72, 0.82], true), mid = layer(5, { reach: 40, still: true, bias: -0.24 }), near = layer(4, { reach: 15, still: true, bias: -0.36 }); // over the strokes of the rock
  const leaf = (at, d, n, /** @type {number} */ long, /** @type {number} */ light) => { // a dark blade with its lit half on it
    const m = at.map((v, i) => v + d[i] * long * 0.5 + n[i] * 0.022), side = unit(cross(d, n)), lean = unit(d.map((v, i) => v + n[i] * 0.25));
    near.colour(mixColour(C.grapeDeep, C.grape, light * 0.6)).stroke(m[0], m[1], m[2], ...lean, ...n, long, long * 0.52, 1.5);
    near.colour(mixColour(C.grape, C.grapeSun, light)).stroke(m[0] + side[0] * long * 0.1 + n[0] * 0.012, m[1] + side[1] * long * 0.1 + n[1] * 0.012, m[2] + side[2] * long * 0.1 + n[2] * 0.012, ...lean, ...n, long * 0.8, long * 0.2, 1.3);
  };
  const root = [0.05, 1, -0.04], ends = STRINGS.map(([x, y, z]) => ({ to: [x, y - 0.18, z], strong: 1 }));
  for (let i = 0; i < 4; i++) { const a = STRINGS[i], b = STRINGS[(i + 1) % 4]; ends.push({ to: [(a[0] + b[0]) * 0.8, 0.1 + 0.25 * random(), (a[2] + b[2]) * 0.8], strong: 0.7 }); } // and one in between
  for (const { to, strong } of ends) {
    const steps = Math.round(13 * (strong < 1 ? 0.85 : 1)), swing = (random() < 0.5 ? -1 : 1) * (0.14 + 0.1 * random()), over = unit(cross(to, [0, 1, 0]));
    let last = surface(root).at;
    for (let k = 1; k <= steps; k++) {
      const t = k / steps, off = swing * Math.sin(t * Math.PI) + 0.05 * Math.sin(t * 9 + swing * 20) * (1 - t), { at, n } = surface(root.map((v, i) => v * (1 - t) + to[i] * t + over[i] * off));
      const d = minus(at, last), l = Math.hypot(...d) || 0.01, way = d.map((v) => v / l), side = unit(cross(way, n)), m = at.map((v, i) => (v + last[i]) / 2 + n[i] * 0.012);
      if (k % 2) { mid.colour(mixColour(C.leafShade, C.grapeDeep, 0.55 + 0.4 * random())).stroke(m[0], m[1], m[2], ...way, ...n, l * 2.6, 0.2 * strong * (1.15 - 0.5 * t), 1.5); }
      else mid.colour(mixColour(C.grapeDeep, C.grape, 0.4 + 0.5 * random())).dab(m[0] + n[0] * 0.02, m[1] + n[1] * 0.02, m[2] + n[2] * 0.02, ...n, 0.1 * strong, 1.3, 1.5);
      near.colour(C.grapeDeep).shift(-0.05).stroke(m[0] + n[0] * 0.02, m[1] + n[1] * 0.02, m[2] + n[2] * 0.02, ...way, ...n, l * 1.35, 0.03, 1.6);
      for (const s of [-1, 1]) leaf(m, unit(way.map((v, i) => v * (0.5 + 0.3 * random()) + side[i] * s)), n, (0.115 - 0.035 * t) * (0.85 + 0.35 * random()) * (0.75 + 0.25 * strong), 0.25 + 0.75 * random() * Math.max(0.2, n[1]));
      last = at;
    }
    if (strong === 1) for (let q = 0; q < 3; q++) { const { at, n } = surface(to), a = q * 2.1 + random(), side = unit(cross(n, [0, 1, 0])), up = cross(side, n); leaf(at, unit(side.map((v, i) => v * Math.cos(a) - up[i] * Math.sin(a))), n, 0.1, 0.4 + 0.5 * random()); } // leaves over the string's stem
  }
  for (let i = 0; i < 16; i++) { // the crown where they all begin
    const a = i * 2.39996, r = 0.03 + 0.012 * i, { at, n } = surface([root[0] + Math.cos(a) * r, 1, root[2] + Math.sin(a) * r]);
    if (i % 3 === 0) mid.colour(mixColour(C.grapeDeep, C.leafShade, random() * 0.5)).dab(at[0], at[1] + 0.01, at[2], ...n, 0.2, 1.3, 1.5);
    leaf(at, [Math.cos(a), 0.35, Math.sin(a)], n, 0.13, 0.45 + 0.55 * random());
  }
}

// Star kelp in a tide pool: dark blades that stand and lean in the water. The ribbons that float on it are solid things.
function kelp(random, layer) {
  const far = layer(5, { reach: 60, sway: 0.05, bias: -0.3 }), near = layer(3, { reach: 16, sway: 0.05, bias: -0.34 }); // over the water
  for (let i = 0; i < 7; i++) {
    const a = i * 2.39996 + random() * 0.6, r = 0.1 + 0.42 * Math.sqrt(i / 7), x = Math.cos(a) * r, z = Math.sin(a) * r, d = [Math.cos(a), 0.12, Math.sin(a)], long = 0.42 + 0.25 * random();
    far.colour(mixColour(C.kelp, C.kelpSun, random() * 0.5)).stroke(x, 0, z, ...d, 0, 1, 0, long, 0.085, 1.5);
    for (let k = -2; k < 3; k++) for (const s of [-1, 1]) near.colour(mixColour(C.kelp, C.kelpSun, 0.15 + 0.5 * random())).stroke(x + d[0] * k * long * 0.17 - s * d[2] * 0.032, 0.001, z + d[2] * k * long * 0.17 + s * d[0] * 0.032, d[0] - s * d[2] * 0.7, 0, d[2] + s * d[0] * 0.7, 0, 1, 0, 0.09, 0.034, 1.5); // its ruffled edge
    near.colour(C.kelpSun).stroke(x, 0.004, z, ...d, 0, 1, 0, long * 0.9, 0.018, 1);
    near.colour(mixColour(C.kelp, C.rockDeep, 0.3)).stroke(x - d[2] * 0.045, 0.002, z + d[0] * 0.045, ...d, 0, 1, 0, long * 0.8, 0.014, 1);
  }
}

function log(random, layer, variant) {
  const far = layer(7, { reach: 90, still: true }), near = layer(4, { reach: 18, still: true });
  const long = [3.4, 2.4][variant], bend = 0.25;
  for (let i = 0; i < 5; i++) {
    const t = (i + 0.5) / 5 - 0.5, x = t * long, y = 0.17 + 0.05 * Math.sin(t * 5), z = bend * t * t * 3, w = mix(0.3, 0.17, i / 5);
    far.colour(mixColour(C.wood, C.woodSun, random())).stroke(x, y + 0.08, z, 1, 0.04, t * bend * 6, 0, 1, 0.3, long / 4, w, 1.4);
    far.colour(C.woodShade).stroke(x, y - 0.05, z + 0.12, 1, 0.02, t * bend * 6, 0, 0.2, 1, long / 4, w * 0.8, 1.3);
    far.colour(C.woodShade).stroke(x, y - 0.05, z - 0.12, 1, 0.02, t * bend * 6, 0, 0.2, -1, long / 4, w * 0.8, 1.3);
    for (let k = 0; k < 7; k++) near.colour(k % 2 ? C.woodShade : C.white).stroke(x + (random() - 0.5) * 0.7, y + 0.13, z + (random() - 0.5) * 0.2, 1, 0, t * bend * 6, 0, 1, 0, 0.5, 0.025, 0.9);
  }
  far.colour(C.wood).stroke(long * 0.16, 0.42, 0.1, 0.35, 1, 0.2, 0, 0, 1, 0.75, 0.12, 1.3);
}

// Upright blades fanning out from one spot. Tips are lighter than the foot.
export function blades(brush, random, count, tall, wide, fan, foot, tip, spread = 0.12) {
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996 + random(), out = fan * (0.35 + 0.65 * random()), h = tall * (0.7 + 0.45 * random());
    const x = Math.cos(a) * spread * random(), z = Math.sin(a) * spread * random();
    const d = [Math.cos(a) * out + 0.12, 1, Math.sin(a) * out + 0.05], n = [-Math.sin(a), 0, Math.cos(a)];
    const face = random() < 0.5 ? unit([Math.cos(a), -out, Math.sin(a)]) : n;
    brush.colour(mixColour(foot, tip, 0.2 + 0.8 * random())).shift(brush.random.bell() * 0.03);
    brush.stroke(x + d[0] * h * 0.45, h * 0.46, z + d[2] * h * 0.45, ...d, ...face, h * Math.hypot(1, out), wide, 1.15, 0, h * 0.1 * out);
  }
}

function grass(random, layer, variant) {
  const [foot, tip] = [[C.leafMid, C.leafSun], [C.leafDeep, C.leaf], [C.leaf, C.straw], [C.leafCool, C.leafMid]][variant];
  blades(layer(5, { reach: 30, inner: 5, sway: 0.09 }), random, 4, 0.46, 0.17, 0.42, foot, tip);
  blades(layer(3, { reach: 12, sway: 0.09 }), random, 16, 0.52, 0.034, 0.6, foot, tip);
}

function tallgrass(random, layer, variant) {
  const [foot, tip] = [[C.leafMid, C.straw], [C.leaf, C.leafSun], [C.leafDeep, C.straw]][variant];
  blades(layer(5, { reach: 38, inner: 7, sway: 0.08 }), random, 5, 0.95, 0.2, 0.3, foot, tip, 0.25);
  const near = layer(3, { reach: 15, sway: 0.08 });
  blades(near, random, 20, 1.05, 0.036, 0.42, foot, tip, 0.28);
  for (let i = 0; i < 4; i++) { // Seed heads.
    const a = random() * 6.28, r = 0.1 + random() * 0.3, h = 0.95 + random() * 0.25;
    near.colour(mixColour(C.straw, C.cream, random())).stroke(Math.cos(a) * r + 0.12, h, Math.sin(a) * r, 0.35, 1, 0.1, -Math.sin(a), 0, Math.cos(a), 0.24, 0.05, 1.2);
  }
}

function flower(random, layer, variant) {
  const [petal, heart, tint] = [[C.white, C.yellow, C.cream], [C.pink, C.rose, C.white], [C.lilac, C.yellow, C.blue]][variant];
  const far = layer(4, { reach: 26, sway: 0.08 }), near = layer(3, { reach: 11, sway: 0.08 });
  blades(far, random, 4, 0.32, 0.16, 0.5, C.leafDeep, C.leaf);
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4 + random(), r = 0.08 + random() * 0.26, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.32 + random() * 0.2;
    far.colour(mixColour(petal, tint, random() * 0.6)).dab(x, h, z, x, 0.8, z, 0.12, 1.4, 1.15);
    near.colour(C.leafDeep).stroke(x * 0.8, h * 0.5, z * 0.8, x * 0.4, 1, z * 0.4, 0, 0, 1, h, 0.018, 1);
    for (let k = 0; k < 5; k++) {
      const b = k * 1.2566 + a, px = Math.cos(b), pz = Math.sin(b);
      near.colour(mixColour(petal, tint, random() * 0.5)).stroke(x + px * 0.05, h + 0.02, z + pz * 0.05, px, 0.25, pz, -px * 0.2, 1, -pz * 0.2, 0.1, 0.06, 1.3);
    }
    near.colour(heart).dab(x, h + 0.035, z, 0, 1, 0, 0.035, 1.4, 1);
  }
}

function leafy(random, layer, variant) {
  const far = layer(6, { reach: 60, sway: 0.03 }), near = layer(3, { reach: 16, sway: 0.03 });
  const n = variant ? 7 : 9, big = variant ? 0.62 : 0.46;
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + random() * 0.6, r = 0.16 + 0.4 * Math.sqrt(i / n), h = 0.85 - 0.6 * (i / n) + random() * 0.15;
    const x = Math.cos(a) * r, z = Math.sin(a) * r, d = [Math.cos(a), -0.35, Math.sin(a)], nrm = [Math.cos(a) * 0.35, 1, Math.sin(a) * 0.35];
    far.colour(mixColour(C.leafDeep, C.leafCool, random())).stroke(x * 1.15, h - 0.05, z * 1.15, ...d, ...nrm, big, big * 0.62, 1.4, 0, 0.05);
    far.colour(mixColour(C.leaf, C.leafSun, random() * 0.7)).stroke(x * 1.15 - d[2] * 0.05, h, z * 1.15 + d[0] * 0.05, ...d, ...nrm, big * 0.85, big * 0.34, 1.2, 0, 0.05);
    near.colour(C.leafSun).stroke(x * 1.15, h + 0.02, z * 1.15, ...d, ...nrm, big * 0.9, 0.022, 1.1);
    near.colour(C.leafDeep).stroke(x * 0.55, h * 0.5, z * 0.55, x, h * 1.4, z, -z, 0, x, h, 0.03, 1.1);
  }
}

function reed(random, layer, variant) {
  const far = layer(5, { reach: 60, sway: 0.045 }), near = layer(3, { reach: 18, sway: 0.045 });
  blades(far, random, 4, 1.5, 0.2, 0.16, C.leafDeep, variant ? C.leafSun : C.leaf, 0.16);
  blades(near, random, 10, 1.75, 0.035, 0.24, C.leafMid, C.straw, 0.18);
}

function lily(random, layer, variant) {
  const far = layer(5, { reach: 60, still: true }), near = layer(4, { reach: 18, still: true });
  for (let i = 0; i < 4; i++) {
    const a = i * 2.2 + random(), r = i === 0 ? 0 : 0.34 + random() * 0.25, x = Math.cos(a) * r, z = Math.sin(a) * r, size = 0.4 + random() * 0.2;
    far.colour(mixColour(C.leaf, C.leafDeep, 0.25 + random() * 0.6)).stroke(x, 0.025, z, Math.cos(a), 0, Math.sin(a), ...UP, size, size * 0.86, 1.6);
    near.colour(C.leafSun).stroke(x + 0.04, 0.035, z, Math.cos(a), 0, Math.sin(a), ...UP, size * 0.7, 0.05, 0.9);
  }
  if (variant) for (let k = 0; k < 7; k++) {
    const b = k * 0.8976, px = Math.cos(b), pz = Math.sin(b);
    far.colour(mixColour(C.white, C.pink, 0.15 + random() * 0.35)).stroke(px * 0.07, 0.11, pz * 0.07, px, 0.9, pz, -px, 0.6, -pz, 0.19, 0.09, 1.35);
  }
}

function shells(random, layer, variant) {
  const near = layer(4, { reach: 14, still: true });
  const count = [7, 5, 9][variant];
  for (let i = 0; i < count; i++) {
    const x = (random() - 0.5) * 1.3, z = (random() - 0.5) * 1.3;
    near.colour([C.shell, C.shellPink, C.pebble][Math.floor(random() * 3)]).shift(near.random.bell() * 0.04).dab(x, 0.025, z, 0, 1, 0, 0.05 + random() * 0.05, 1.5, 1.3);
    near.colour(C.rockShade).dab(x + 0.03, 0.006, z + 0.03, 0, 1, 0, 0.06, 0.5, 1.4);
  }
  if (variant === 1) for (let k = 0; k < 5; k++) {
    const b = k * 1.2566;
    near.colour(C.star).stroke(Math.cos(b) * 0.07, 0.03, Math.sin(b) * 0.07, Math.cos(b), 0, Math.sin(b), ...UP, 0.17, 0.055, 1.6);
  }
}

// One print of something that has fled this way: two hoofs pressed into the ground, and grass bent along its path (-z).
// The animal's own colour floats above it, see drift.
function prints(random, layer, variant) {
  const near = layer(4, { reach: 46, still: true }), side = variant % 2 ? 1 : -1;
  for (let i = 0; i < 3; i++) { // bent stalks, pale because you see their undersides
    const x = (random() - 0.5) * 0.7, z = (random() - 0.5) * 0.9, a = (random() - 0.5) * 0.7;
    near.colour(i % 2 ? C.cream : C.straw).shift(near.random.bell() * 0.04).stroke(x, 0.05 + 0.03 * random(), z, Math.sin(a), 0.08, -Math.cos(a), 0, 1, 0.1, 0.62, 0.05, 1.3);
  }
  for (const [x, z] of [[0.13 * side, 0.1], [-0.12 * side, -0.32]]) for (const half of [-1, 1]) {
    near.colour(C.rockDeep).shift(-0.12, 0.03).stroke(x + half * 0.034, 0.035, z, half * 0.12, 0, -1, 0, 1, 0, 0.17, 0.062, 1.7);
  }
}

// The track of a sea turtle: the smooth band its belly leaves, with a low rim on both sides, and the strokes of its flippers.
function haul(random, layer, variant) {
  const near = layer(4, { reach: 60, still: true }), lean = variant % 2 ? 0.05 : -0.05;
  for (const x of [-0.2, 0.2]) near.colour(C.wetSand).shift(near.random.bell() * 0.02).stroke(x + lean, 0.02, 0, 0.03, 0, -1, 0, 1, 0, 0.86, 0.42, 1.15);
  for (const side of [-1, 1]) {
    near.colour(C.sandLit).shift(near.random.bell() * 0.02).stroke(side * 0.44 + lean, 0.035, 0, 0.02, 0, -1, side * 0.4, 1, 0, 0.8, 0.09, 1.1);
    near.colour(C.sandDeep).stroke(side * 0.72, 0.03, 0.06, side, 0, 0.62, 0, 1, 0, 0.62, 0.17, 1.35, side * 0.08);
    near.colour(C.sandLit).stroke(side * 0.76, 0.045, 0.19, side, 0, 0.55, 0, 1, 0.3, 0.5, 0.07, 1.1, side * 0.06);
  }
}

// The print of a large bird: three long toes ahead, a short one behind, one foot in front of the other, and one of its feathers' dabs.
function claws(random, layer, variant) {
  const near = layer(4, { reach: 46, still: true }), side = variant % 2 ? 1 : -1;
  for (const [x, z] of [[0.09 * side, -0.24], [-0.09 * side, 0.26]]) {
    for (const [a, long] of [[-0.62, 0.2], [0, 0.25], [0.62, 0.2], [Math.PI, 0.09]]) { const dx = Math.sin(a), dz = -Math.cos(a); near.colour(C.rockDeep).shift(-0.1, 0.03).stroke(x + dx * long * 0.5, 0.034, z + dz * long * 0.5, dx, 0, dz, 0, 1, 0, long, 0.036, 1.6); }
    near.colour(C.rockDeep).shift(-0.12, 0.03).dab(x, 0.036, z, 0, 1, 0, 0.055, 1.3, 1.5);
  }
}

// A wet print of webbed feet: dark where it pressed the ground, with a rim of light, a few drops beside it.
function webs(random, layer, variant) {
  const near = layer(4, { reach: 50, still: true }), side = variant % 2 ? 1 : -1;
  for (const [x, z, long] of [[0.34, -0.22, 0.3], [-0.36, 0.2, 0.42]]) {
    const cx = x * side, turn = Math.sign(cx) * 0.35;
    near.colour(C.siltDark).shift(-0.06).dab(cx, 0.03, z + 0.05, 0, 1, 0, long * 0.42, 1.2, 1.4);
    for (const spread of [-0.62, 0, 0.62]) { const a = turn + spread, dx = Math.sin(a), dz = -Math.cos(a); near.colour(C.siltDark).shift(-0.1).stroke(cx + dx * long * 0.42, 0.036, z + dz * long * 0.42, dx, 0, dz, 0, 1, 0, long * 0.85, 0.085, 1.5); near.colour(C.siltDark).shift(-0.1).dab(cx + dx * long * 0.86, 0.038, z + dz * long * 0.86, 0, 1, 0, 0.075, 1, 1.6); }
    near.colour(C.sky).stroke(cx + 0.03, 0.045, z + 0.1, 1, 0, 0.3, 0, 1, 0, long * 0.42, 0.045, 1.5);
  }
  for (let i = 0; i < 4; i++) near.colour(i % 2 ? C.siltDark : C.sky).dab((random() - 0.5) * 1.1, 0.035, (random() - 0.5) * 1.1, 0, 1, 0, 0.05 + 0.05 * random(), 1.3, 1.5);
}
// Mud that something has stirred up: a cloud that hangs in the water, darkest where it went through, with bubbles at its rim.
function cloud(random, layer) {
  const near = layer(4, { reach: 62, still: true, bias: -0.7 });
  for (let i = 0; i < 13; i++) { const a = i * 2.39996, r = 0.62 * Math.sqrt((i + 0.3) / 13); near.colour(i < 5 ? C.siltDark : C.silt).shift(near.random.bell() * 0.03).dab(Math.cos(a) * r, 0.002 * (13 - i), Math.sin(a) * r * 1.25, 0, 1, 0, 0.34 - 0.14 * r + 0.1 * random(), 1.5, 1.5); }
  for (let i = 0; i < 6; i++) { const a = random() * 6.283, r = 0.45 + 0.3 * random(), size = 0.045 + 0.05 * random(), x = Math.cos(a) * r, z = Math.sin(a) * r; near.colour(C.foam).dab(x, 0.03, z, 0, 1, 0, size, 1.8); near.colour(C.sky).dab(x + size * 0.15, 0.036, z, 0, 1, 0, size * 0.6, 1.8); }
}

// Dabs of paint an animal loses as it runs, drifting in the breeze. White, so each copy takes the animal's colour.
function drift(random, layer) {
  const near = layer(4, { reach: 60, sway: 0.16 });
  for (let i = 0; i < 5; i++) {
    const y = 0.35 + 0.85 * ((i + random()) / 5), a = random() * 6.28, r = 0.12 + 0.3 * random(), size = 0.045 + 0.045 * random();
    near.colour(C.white).shift(near.random.bell() * 0.05).stroke(Math.cos(a) * r, y, Math.sin(a) * r, random() - 0.5, 0.35, -1, Math.cos(a), 0.4, Math.sin(a), size * 3.2, size, 1.5, 0.02);
  }
}

// What moves on water and mud, at 1 m across: see ../look/ripples.js. A ring is broken here and there, as if by a brush that runs dry.
function ring(random, layer, variant) {
  const near = layer(3, { bias: -0.7, from: 0.16 });
  for (const [r, wide, n] of [[0.5, 0.03, 11], [0.36, 0.018, 8]]) for (let i = 0; i < n; i++) {
    const a = (i + 0.3 * random()) / n * 6.283 + variant; if (random() < 0.18) continue;
    near.colour(i % 4 ? C.foam : C.sky).shift(near.random.bell() * 0.02).stroke(Math.cos(a) * r, 0, Math.sin(a) * r, -Math.sin(a), 0, Math.cos(a), 0, 1, 0, 6.283 * r / n * 0.95, wide * (0.7 + 0.6 * random()), 1.6, 0.01);
  }
}
function silt(random, layer) {
  const near = layer(4, { bias: -0.4, from: 0.4 });
  for (let i = 0; i < 10; i++) { const a = i * 2.39996, r = 0.44 * Math.sqrt((i + 0.4) / 10); near.colour(i % 3 ? C.silt : C.siltDark).shift(near.random.bell() * 0.03).dab(Math.cos(a) * r, 0, Math.sin(a) * r, 0, 1, 0, 0.24 + 0.16 * random(), 1.6, 1.5); }
}
function bubbles(random, layer) {
  const near = layer(1, { bias: -0.8, from: 0.8 });
  for (let i = 0; i < 9; i++) { const a = random() * 6.283, r = 0.42 * Math.sqrt(random()), size = 0.05 + 0.07 * random(), x = Math.cos(a) * r, z = Math.sin(a) * r; near.colour(C.siltDark).dab(x, 0, z, 0, 1, 0, size * 1.25, 1.8); near.colour(C.foam).dab(x, 0.012, z, 0, 1, 0, size, 1.8); near.colour(C.sky).dab(x + size * 0.12, 0.018, z, 0, 1, 0, size * 0.6, 1.8); }
}

// Templates no zone asks for by name: { kind: how many variants }. Those in LATER wait until the first land is there.
export const EXTRA = { prints: 2, drift: 3 }, LATER = { ring: 2, silt: 2, bubbles: 2 };

export const PLANTS = { palm, lowpalm, tree, bush, rock, log, grass, tallgrass, flower, leafy, reed, lily, shells, graperock, kelp, prints, haul, webs, claws, cloud, drift, ring, silt, bubbles };
