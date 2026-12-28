// Coats, made by code. A coat is a small block of paint that the animal is carved out of, in its rest pose: every point
// of the block says how much of each colour belongs there. So a stripe runs over a shoulder and down a leg without a
// cut, however the legs move, and its edge stays crisp at any distance.
import { clamp, hex, mix, mixColour, smooth } from '../lib/math.js';
import { hash, noise3, rng } from '../lib/random.js';
import { DISC } from './skin.js';

const STEP = 0.03, REACH = 0.08; // metres per point of the block, and the distance from an edge that it can tell

export const ORANGE = hex('#ea580c');
/** @param {number[]} rgb */
export function toHsl([r, g, b]) {
  const high = Math.max(r, g, b), low = Math.min(r, g, b), l = (high + low) / 2, d = high - low;
  if (d < 1e-6) return [0, 0, l];
  return [(high === r ? ((g - b) / d + 6) % 6 : high === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60, d / (1 - Math.abs(2 * l - 1)), l];
}
/** @param {number[]} hsl */
function fromHsl([h, s, l]) {
  const c = (1 - Math.abs(2 * l - 1)) * s, at = (n) => { const k = (n + h / 30) % 12; return l - c / 2 * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [at(0), at(8), at(4)];
}

// The warning colour belongs to danger alone. Anything near it turns grey instead.
function awayFromOrange(rgb) {
  const [h, s, l] = toHsl(rgb), near = Math.min(Math.abs(h - 21), 360 - Math.abs(h - 21));
  return fromHsl([h, Math.min(s, 0.2 + 0.8 * smooth(14, 32, near)), l]);
}

// The choices that make one coat. Everything random about it happens here.
export function pickCoat(kind, seed) {
  const random = rng(seed), { palettes, eyes, nose, light, mark, accent } = kind.coat, palette = Math.floor(random() * palettes.length);
  const turn = random.bell() * 14, bright = random.bell() * 0.05;
  const tones = palettes[palette].map((text) => { const [h, s, l] = toHsl(hex(text)); return awayFromOrange(fromHsl([(h + turn + 360) % 360, s, clamp(l + bright * (l > 0.85 ? 0.3 : 1), 0.08, 0.98)])); });
  // Some kinds wear a palette in several ways: a light pattern with dark drawings, or a skin in the bright tone.
  const way = kind.coat.ways?.[hash(seed, 11) % kind.coat.ways.length], from = way === 'skin' ? 0 : 2;
  if (way) [tones[from], tones[3]] = [tones[3], tones[from]];
  const [base, pale, dark, tip] = tones;
  const snout = random() < 0.6 ? hex(random.pick(nose)) : mixColour(tip, base, 0.35), rose = mixColour(hex('#b5607c'), mixColour(base, dark, 0.3), 0.35);
  return {
    palette, light: random.pick(light), mark: random.pick(mark), accent: random.pick(accent),
    colours: [base, pale, dark, tip, awayFromOrange(snout), hex('#fbf6e6'), mixColour(tip, hex('#2a2632'), 0.6), awayFromOrange(kind.coat.mouth ? hex(kind.coat.mouth) : rose)], eye: hex(random.pick(eyes)),
    // Free numbers for the patterns: how many, how wide, how wild.
    many: random(), wide: random(), wild: random(), high: random(), low: random(), soft: random() < 0.3 ? 1 : 0, seed: hash(seed, 1),
  };
}

export function makeCoat(plan, traits, { kind, discs, bones, index, legs, face, body, skin, shell, shape, lumps }) {
  const step = kind.coat.step ?? STEP; // small plates need finer paint
  const { coat } = traits, wave = noise3(hash(coat.seed, 2)), low = [1e9, 1e9, 1e9], high = [-1e9, -1e9, -1e9];
  for (let i = 0; i < discs.length; i += DISC) for (let k = 0; k < 3; k++) { low[k] = Math.min(low[k], discs[i + k]); high[k] = Math.max(high[k], discs[i + k]); }
  const size = low.map((l, k) => Math.ceil((high[k] - l) / step) + 5), from = low.map((l) => l - 2 * step), data = new Uint8Array(size[0] * size[1] * size[2] * 4), form = new Uint8Array(data.length), at = new Float64Array(7);

  // Landmarks, all in metres ahead (a) and up (y).
  const spine = plan.spine.map((n) => bones[index.get(n)].at), end = -high[2], rump = kind.coat.tail ? -bones[index.get('tail1')].at[2] : end, elbow = plan.low({ bones, legs, index }), nose = -low[2], brow = -spine.at(-1)[2];
  const middle = (a) => { let i = 0; while (i < spine.length - 2 && a > -spine[i + 1][2]) i++; return mix(spine[i][1], spine[i + 1][1], clamp((a + spine[i][2]) / (spine[i][2] - spine[i + 1][2]))); };
  const long = nose - rump, tailAt = bones[index.get('tail1')]?.at, fine = kind.coat.fine ?? 1, small = kind.coat.small ?? 1; // how large the marks are, and those on the face

  // Each pattern tells how far inside it a point is, in metres. Below 0 is outside.
  const bumps = (x, y, z, scale) => wave(x * scale, y * scale, z * scale);
  const cells = (x, y, z, gap, chance, ring) => {
    let best = -1;
    // Spots run deep into the body, so tufts and the skin under them show the same ones.
    const X = x / (gap * 3), Y = y / gap, Z = z / gap;
    for (let i = Math.floor(X - 0.5); i <= X + 0.5; i++) for (let j = Math.floor(Y - 0.5); j <= Y + 0.5; j++) for (let k = Math.floor(Z - 0.5); k <= Z + 0.5; k++) {
      const h = hash(coat.seed, i, j, k);
      if ((h & 255) / 255 > chance) continue;
      const dx = X - i - 0.25 - ((h >>> 8) & 255) / 510, dy = Y - j - 0.25 - ((h >>> 16) & 255) / 510, dz = Z - k - 0.25 - (h >>> 24) / 510, d = Math.sqrt(dx * dx + dy * dy + dz * dz), r = 0.27 + 0.13 * (((h >>> 4) & 255) / 255);
      best = Math.max(best, ring ? 0.075 / Math.sqrt(fine) - Math.abs(d - r) : r - d);
    }
    return best * gap;
  };
  const shapes = {
    none: () => -1,
    belly: (p) => (p.round - mix(0.52, 0.68, coat.low) - (kind.coat.belly ?? 0) + 0.05 * p.slow) * 0.55,
    legs: (p) => mix(0.62, 1.05, coat.low) * elbow - p.y + 0.05 * p.slow,
    front: (p) => p.a - (rump + long * mix(0.38, 0.58, coat.low)) + 0.07 * p.slow - 0.1 * (p.y - elbow),
    back: (p) => rump + long * mix(0.3, 0.46, coat.low) - p.a + 0.07 * p.slow + 0.1 * (p.y - elbow),
    // Stripes from the neck to the rump, like a young boar's.
    lines: (p) => {
      const n = 3 + Math.round(coat.many * 2), u = p.round * 1.35 * n + 0.12 * p.slow, f = Math.abs(u - Math.floor(u) - 0.5), ends = Math.min(p.a - rump - 0.05, brow - 0.02 - p.a);
      return p.round > 0.68 ? -1 : Math.min((mix(0.2, 0.3, coat.wide) - f) * 0.62 / n, ends * 0.4, (0.35 + bumps(p.x, p.y, p.z * 0.6, 7)) * 0.1);
    },
    // Bands around the body that turn into rings on the legs.
    bands: (p) => {
      const n = mix(0.13, 0.24, coat.many), down = smooth(elbow + 0.12, elbow - 0.06, p.y), s = (p.a + 0.3 * (p.y - elbow)) * (1 - down) + p.y * 0.9 * down + 0.05 * (0.4 + coat.wild) * p.slow, f = Math.abs(s / n - Math.floor(s / n) - 0.5);
      return (mix(0.17, 0.27, coat.wide) * (1.15 - 0.55 * p.round) - f) * n;
    },
    spots: (p) => cells(p.x, p.y, p.z, mix(0.12, 0.24, coat.many), 0.85, false) - 0.012 * coat.wide - 0.3 * Math.max(0, p.round - 0.75),
    rosettes: (p) => Math.min(cells(p.x, p.y, p.z, mix(0.17, 0.25, coat.many) * fine, 0.9, true), (0.45 + bumps(p.x, p.y, p.z, 12)) * 0.08) - 0.3 * Math.max(0, p.round - 0.78),
    patches: (p) => (bumps(p.x * 0.8 + 3, p.y, p.z, mix(2.6, 4.2, coat.many)) - mix(0.02, 0.2, coat.wide)) * 0.2,
    saddle: (p) => Math.min((mix(0.3, 0.48, coat.wide) - p.round + 0.05 * p.slow) * 0.5, p.a - rump - long * 0.06, brow - 0.08 - p.a),
    speckles: (p) => (p.round < 0.62 ? cells(p.x, p.y, p.z, 0.085, 0.4 + 0.3 * coat.many, false) - 0.006 : -1),
    socks: (p) => Math.min(Math.abs(p.x) - 0.03, elbow * mix(0.4, 0.8, coat.high) * (0.75 + 0.5 * (((coat.seed >> (p.x > 0 ? 1 : 3) + (p.a > 0 ? 1 : 0)) & 3) / 3)) - p.y + 0.012 * p.slow),
    mask: (p) => (face ? mix(0.1, 0.135, coat.wide) * small - Math.hypot(Math.abs(p.x) - face.eye[0], (p.y - face.eye[1]) * 1.25, (p.z - face.eye[2] - 0.03) * 0.75) + 0.012 * p.slow : -1),
    muzzle: (p) => p.a - mix(brow, nose, mix(0.35, 0.55, coat.wide)) + 0.02 * p.slow,
    collar: (p) => mix(0.05, 0.09, coat.wide) - Math.abs(p.a - brow + 0.13 + 0.15 * (p.y - middle(p.a))) + 0.012 * p.slow,
    // Only the underside, the throat and the inside of the legs, on an animal with long legs.
    under: (p) => {
      const leg = smooth(elbow + 0.16, elbow + 0.02, p.y), low = (p.round - mix(0.7, 0.8, coat.low) + 0.035 * p.slow) * 0.5;
      return mix(low, Math.abs(bones[legs[0].first + 1].at[0]) - 0.012 - Math.abs(p.x) + 0.01 * p.slow, leg);
    },
    // The same on an animal with short legs: only what lies between them.
    between: (p) => Math.min((p.round - mix(0.5, 0.62, coat.low) + 0.04 * p.slow) * 0.55, mix(0.1, 0.125, coat.high) + 0.012 * p.slow - Math.abs(p.x)),
    // For a long tail: its tip, or rings around it. For ears: their backs.
    tip: (p) => end + mix(0.16, 0.34, coat.high) - p.a + 0.02 * p.slow,
    rings: (p) => { const n = mix(0.13, 0.17, coat.many), s = (p.a - end) / n; return p.a > rump - 0.12 ? -1 : (0.24 - Math.abs(s - Math.floor(s) - 0.5)) * n; },
    ears: (p) => p.y - bones[index.get('earR')].at[1] - 0.012,
    // A fawn's spots, in the upper half and never on the neck.
    dapple: (p) => (p.round < 0.56 ? Math.min(cells(p.x, p.y, p.z, mix(0.095, 0.13, coat.many), 1, false) + 0.004, brow - 0.12 - p.a) : -1),
    // The patch around the tail that flashes when an animal runs away.
    rump: (p) => (tailAt ? mix(0.12, 0.165, coat.wide) - Math.hypot(p.x * 0.75, p.y - tailAt[1] + 0.03, p.z - tailAt[2]) + 0.012 * p.slow : -1),
    blaze: (p) => Math.min(mix(0.03, 0.055, coat.wide) * small * (1.2 - 0.6 * smooth(brow, nose, p.a)) - Math.abs(p.x), p.a - brow + 0.05, p.y - middle(p.a) + 0.02),
  };
  Object.assign(shapes, plan.coats?.({ coat, cells, bumps, middle, rump, long, brow, nose, elbow, face, bones, index, legs, kind, skin, shell, shape, lumps }));
  const layers = [coat.light, coat.mark, coat.accent].map((names) => names.split('+').map((name) => shapes[name]));

  // Only paint near the skin: mark the points of the block that some disc touches.
  const touched = new Uint8Array(size[0] * size[1] * size[2]);
  for (let i = 0; i < discs.length; i += DISC) {
    const r = Math.max(discs[i + 3], discs[i + 7]) + step * 1.5, lo = [0, 1, 2].map((k) => Math.max(0, Math.floor((discs[i + k] - r - from[k]) / step))), hi = [0, 1, 2].map((k) => Math.min(size[k] - 1, Math.ceil((discs[i + k] + r - from[k]) / step))), thick = shell && discs[i + 19] === 1 ? discs[i + 7] * discs[i + 12] : 0; // fine paint has to reach the outside of a flipper
    for (let z = lo[2]; z <= hi[2]; z++) for (let y = lo[1]; y <= hi[1]; y++) for (let x = lo[0]; x <= hi[0]; x++) {
      // The flat side of the disc only: far from it in the direction it faces there is no skin.
      const off = (from[0] + x * step - discs[i]) * discs[i + 4] + (from[1] + y * step - discs[i + 1]) * discs[i + 5] + (from[2] + z * step - discs[i + 2]) * discs[i + 6];
      if (Math.abs(off) < step * 2 + thick) touched[x + size[0] * (y + size[1] * z)] = 1;
    }
  }
  const p = { x: 0, y: 0, z: 0, a: 0, round: 0, slow: 0, up: 0 };
  for (let k = 0, i = 0; k < size[2]; k++) for (let j = 0; j < size[1]; j++) for (let l = 0; l < size[0]; l++, i++) {
    if (!touched[i]) continue;
    p.x = from[0] + l * step; p.y = from[1] + j * step; p.z = from[2] + k * step; p.a = -p.z;
    p.round = Math.atan2(Math.abs(p.x), p.y - middle(p.a)) / Math.PI; // 0 on the back, 1 under the belly
    p.slow = wave(p.x * 5, p.y * 5, p.z * 5);
    // Flippers are thinner than the paint is fine, so there the light is read a little higher up.
    body.slope([p.x, shell && Math.abs(p.x) > Math.abs(bones[legs[0].first + 1].at[0]) ? p.y + step * 0.8 : p.y, p.z], at);
    p.up = at[4]; // 1 where the skin faces up
    for (let c = 0; c < 3; c++) form[i * 4 + c] = 128 + 127 * at[3 + c];
    for (let c = 0; c < 3; c++) { let far = -1; for (const shape of layers[c]) far = Math.max(far, shape(p)); data[i * 4 + c] = 255 * clamp(0.5 + far / (2 * REACH)); }
  }
  // Wide washes may fade softly, the others have clean edges.
  return { size, from, step, data, form, soft: [coat.soft && !shell && !['belly', 'under', 'between'].includes(coat.light) ? 0.45 : 0, 0, 0] };
}
