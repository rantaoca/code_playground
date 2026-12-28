// A piece of hide: blank leather, or the map once it is scored. Both are this one sheet, so nothing about it jumps when the
// knife is done. In metres from its middle: x right, y up, and z towards whoever reads it. Its pale flesh side faces z.
import * as THREE from 'three';
import { clamp, hex, smooth, TAU } from '../lib/math.js';
import { rng } from '../lib/random.js';
import { SHEET } from './chart.js';

// The picture on it reaches a little beyond the sheet, because the edge isn't straight.
export const FULL = { wide: SHEET.wide + 0.026, tall: SHEET.tall + 0.03 };
const REACH = 0.016; // how far from the edge the shape is known, in metres

// The torn edge, once around: long bays, small jags, and a few deep tears at the corners, where no line of the map runs.
const OUTLINE = (() => {
  const random = rng(31), points = [], n = 168, wide = SHEET.wide / 2 + 0.0045, tall = SHEET.tall / 2 + 0.0075, waves = Array.from({ length: 3 }, () => random() * TAU), tears = [0.86, 2.2, 2.52, 5.42, 0.62].map((w) => [w, 0.011 + random() * 0.008]);
  for (let i = 0; i < n; i++) {
    const w = i / n * TAU, c = Math.cos(w), s = Math.sin(w), r = 1 / (Math.abs(c / wide) ** 7 + Math.abs(s / tall) ** 7) ** (1 / 7);
    let off = 0.0022 * Math.sin(w * 5 + waves[0]) + 0.0018 * Math.sin(w * 11 + waves[1]) + 0.0012 * Math.sin(w * 23 + waves[2]) + (random() - 0.5) * 0.0042;
    for (const [at, deep] of tears) off -= deep * Math.max(0, 1 - Math.abs(((w - at + TAU * 1.5) % TAU) - Math.PI) / 0.052);
    off -= 0.0105 * Math.exp(-(((w - 4.19) / 0.17) ** 2)); // a bay where your thumb goes over the edge
    points.push([c * (r + off), s * (r + off)]);
  }
  return points;
})();

// Each of its sides: where it begins, how far it goes, and that squared.
const SIDES = Float64Array.from(OUTLINE.flatMap(([bx, by], i) => { const [ax, ay] = OUTLINE.at(i - 1), dx = bx - ax, dy = by - ay; return [ax, ay, dx, dy, dx * dx + dy * dy, by]; }));

// How far a point is inside the torn edge, in metres. Below 0 it is off the sheet.
export function insideHide(x, y) {
  let least = 1e9, odd = false;
  for (let i = 0; i < SIDES.length; i += 6) {
    const px = x - SIDES[i], py = y - SIDES[i + 1], dx = SIDES[i + 2], dy = SIDES[i + 3], along = (px * dx + py * dy) / SIDES[i + 4], t = along > 1 ? 1 : along > 0 ? along : 0, ex = px - dx * t, ey = py - dy * t, d = ex * ex + ey * ey;
    if (d < least) least = d;
    if ((py < 0) !== (SIDES[i + 5] > y) && px < dx * py / dy) odd = !odd;
  }
  return Math.sqrt(least) * (odd ? 1 : -1);
}

// Where the hand is on the sheet: the middle of the palm, and the way its fingers point. src/player/doing.js pinches it there.
const HAND = { x: -0.09, y: -0.12, c: Math.cos(0.62), s: Math.sin(0.62) };
// How far the sheet is bent out of its plane at a point. The rim curls towards you, except where you hold it. When it hangs
// low (low is 1), its far end and its sides sag. Raised to be read (0), it is all but flat.
export function bend(x, y, low) {
  const dx = x - HAND.x, dy = y - HAND.y, along = dx * HAND.s + dy * HAND.c, across = dx * HAND.c - dy * HAND.s;
  const rim = Math.min(SHEET.wide / 2 - Math.abs(x), SHEET.tall / 2 - Math.abs(y)), held = 1 - smooth(0.05, 0.105, Math.hypot(dx, dy)), w = Math.atan2(y, x);
  const curl = 0.014 * Math.max(0, 1 - Math.max(rim, -0.01) / 0.026) ** 2 * (0.62 + 0.38 * Math.sin(w * 3 + 1.1) + 0.3 * Math.sin(w * 7)) * (1 - held);
  const far = Math.max(0, along - 0.105), side = Math.max(0, Math.abs(across) - 0.052);
  return curl - low * (1.75 * far * far + 1.5 * side * side + 0.35 * far * side);
}

function hideGeometry() {
  const nx = 30, ny = 34, uv = [], index = [], g = new THREE.BufferGeometry(), at = (low) => {
    const out = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const x = (i / nx - 0.5) * FULL.wide, y = (j / ny - 0.5) * FULL.tall; out.push(x, y, bend(x, y, low)); }
    return new THREE.Float32BufferAttribute(out, 3);
  };
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) uv.push(i / nx, j / ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; index.push(a, b, d, a, d, c); }
  g.setIndex(index); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('position', at(1)); g.computeVertexNormals(); g.setAttribute('low3', g.getAttribute('position')); g.setAttribute('lowNormal', g.getAttribute('normal'));
  g.deleteAttribute('normal'); g.setAttribute('position', at(0)); g.computeVertexNormals();
  return g;
}

// How far each point is from the edge, as a small picture: the same as insideHide(), but quicker, because further in than
// REACH it is all the same. Half of the range is outside, half inside.
function edgePicture(wide = 132) {
  const tall = Math.round(wide * FULL.tall / FULL.wide), far = new Float32Array(wide * tall).fill(REACH), data = new Uint8Array(wide * tall);
  const X = (i) => ((i + 0.5) / wide - 0.5) * FULL.wide, Y = (j) => ((j + 0.5) / tall - 0.5) * FULL.tall, I = (x) => (x / FULL.wide + 0.5) * wide - 0.5, J = (y) => (y / FULL.tall + 0.5) * tall - 0.5;
  const crossings = Array.from({ length: tall }, () => /** @type {number[]} */ ([]));
  OUTLINE.forEach(([bx, by], n) => {
    const [ax, ay] = OUTLINE.at(n - 1), dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    for (let j = Math.max(0, Math.ceil(J(Math.min(ay, by) - REACH))); j <= Math.min(tall - 1, J(Math.max(ay, by) + REACH)); j++) {
      const y = Y(j);
      if ((ay > y) !== (by > y)) crossings[j].push(dx * (y - ay) / dy + ax);
      for (let i = Math.max(0, Math.ceil(I(Math.min(ax, bx) - REACH))); i <= Math.min(wide - 1, I(Math.max(ax, bx) + REACH)); i++) {
        const x = X(i), t = clamp(((x - ax) * dx + (y - ay) * dy) / l), d = Math.hypot(x - ax - dx * t, y - ay - dy * t), k = j * wide + i;
        if (d < far[k]) far[k] = d;
      }
    }
  });
  for (let j = 0; j < tall; j++) for (let i = 0; i < wide; i++) { const x = X(i), k = j * wide + i; let side = -0.5; for (const c of crossings[j]) if (x < c) side = -side; data[k] = Math.round((far[k] / REACH * side + 0.5) * 255); }
  return { data, wide, tall };
}
function edgeTexture() {
  const { data, wide, tall } = edgePicture();
  const texture = new THREE.DataTexture(data, wide, tall, THREE.RedFormat); texture.minFilter = texture.magFilter = THREE.LinearFilter; texture.unpackAlignment = 1; texture.needsUpdate = true;
  return texture;
}

// The material of one sheet. All of them share the same two pictures.
export function makeHides({ shader, colours, picture, sun, texel }) {
  const [vertexShader, fragmentShader] = shader.split('//--'), geometry = hideGeometry(), edge = { value: edgeTexture() }, V = (name) => new THREE.Vector3(...hex(colours[name])), made = [];
  const shared = { picture: { value: picture }, edge, suede: { value: V('suede') }, hide: { value: V('hide') }, hair: { value: V('dark') }, ink: { value: new THREE.Vector3(...hex('#5a3d44')) }, sun: { value: sun }, texel: { value: texel }, size: { value: new THREE.Vector2(FULL.wide, FULL.tall) }, reach: { value: REACH } };
  const material = (more = {}) => { const one = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, side: THREE.DoubleSide, uniforms: { ...shared, you: { value: new THREE.Vector3(9, 9, 0) }, done: { value: 1 }, blank: { value: 0 }, low: { value: 0 }, ...more } }); made.push(one); return one; };
  const mesh = (of) => { const one = new THREE.Mesh(geometry, of); one.frustumCulled = false; one.matrixAutoUpdate = false; one.visible = false; one.userData.fresh = true; return one; };
  return { material, mesh, dispose() { geometry.dispose(); edge.value.dispose(); for (const one of made) one.dispose(); } };
}
