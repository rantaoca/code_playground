// Solid walls right behind the painted ones inside the temple, and flat plates with carved writing or pictures. Splats have
// no real depth, so without these you would see rooms through each other. All of it is a few hundred triangles.
import * as THREE from 'three';
import { lightIn, surfacesOf } from '../world/surfaces.js';

const CELL = 1.6, LAP = 0.12;
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// Collects four-sided pieces, given in the temple's directions (u, v, y), and turns them so that they face n.
class Sheets {
  constructor(inside) { this.inside = inside; this.position = []; this.light = []; this.uv = []; this.face = []; }
  quad(points, n, light, uv = [[0, 0], [1, 0], [1, 1], [0, 1]], face = 1) {
    const { temple } = this.inside, w = points.map(([u, v, y]) => { const { x, z } = this.inside.world(u, v); return [x, y, z]; }), f = [temple.along.x * n[0] + temple.front.x * n[1], n[2], temple.along.z * n[0] + temple.front.z * n[1]];
    const e = (a, b) => a.map((x, i) => x - b[i]), up = cross(e(w[1], w[0]), e(w[2], w[0])), order = up[0] * f[0] + up[1] * f[1] + up[2] * f[2] > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const i of order) { this.position.push(...w[i]); this.light.push(...light[i]); this.uv.push(...uv[i]); this.face.push(face); }
  }
  geometry() {
    const g = new THREE.BufferGeometry(), put = (name, list, size) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), size));
    put('position', this.position, 3); put('light', this.light, 3); put('uv', this.uv, 2); put('face', this.face, 1);
    return g;
  }
}

const SOLID = `precision highp float; uniform mat4 viewMatrix, projectionMatrix; in vec3 position, light; out vec3 lit, world; void main() { lit = light; world = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
const FLAT = `precision highp float; uniform vec3 eye, frame[4]; uniform int through; in vec3 lit, world; out vec4 result; void main() { if (through == 1) for (int i = 0; i < 4; i++) if (dot(world - eye, frame[i]) < 0.0) discard; result = vec4(lit, 1.0); }`;

// Seen from outside, only what lies within the doorway shows, just like the splats in there. painter: src/look/painter.js.
export const within = (painter, camera) => ({ frame: painter.uniforms.frame, through: painter.uniforms.through, eye: { value: camera.position } });
const anywhere = () => ({ frame: { value: Array.from({ length: 4 }, () => new THREE.Vector3()) }, through: { value: 0 }, eye: { value: new THREE.Vector3() } });

// The shell of one room, stair or passage, with what stands in it.
export function shellOf(inside, quest, name) {
  const sheets = new Sheets(inside), { bright, colour } = lightIn(inside, quest, name), tone = (p, n) => colour(Math.max(0.12, bright(...p, ...n) * 0.9));
  for (const s of surfacesOf(inside, name)) {
    const back = s.what === 'steps' ? 0.24 : s.what === 'floor' ? 0.03 : 0.07, columns = Math.max(1, Math.ceil(s.A / CELL)), rows = Math.max(1, Math.ceil(s.B / CELL));
    // Cut along the edges of the openings, and leave those out.
    const as = [...new Set([...Array(columns + 1).keys()].map((i) => i / columns * s.A).concat(s.holes.flatMap(([a, b]) => [Math.max(0, a), Math.min(s.A, b)])))].sort((a, b) => a - b), bs = [...new Set([...Array(rows + 1).keys()].map((i) => i / rows * s.B).concat(s.holes.map((h) => Math.min(s.B, h[3]))))].sort((a, b) => a - b);
    as[0] = bs[0] = -LAP; as[as.length - 1] = s.A + LAP; bs[bs.length - 1] = s.B + LAP; // they reach behind each other, so no corner is open
    const at = (a, b) => [0, 1, 2].map((k) => s.o[k] + s.a[k] * a + s.b[k] * b - s.n[k] * back);
    for (let i = 1; i < as.length; i++) for (let j = 1; j < bs.length; j++) {
      const a = (as[i] + as[i - 1]) / 2, b = (bs[j] + bs[j - 1]) / 2;
      if (as[i] - as[i - 1] < 1e-3 || s.holes.some(([h0, h1, , top]) => a > h0 && a < h1 && b < top)) continue;
      const points = [at(as[i - 1], bs[j - 1]), at(as[i], bs[j - 1]), at(as[i], bs[j]), at(as[i - 1], bs[j])];
      sheets.quad(points, s.n, points.map((p) => tone(p, s.n)));
    }
  }
  for (const one of inside.solids) if (one.room === name) {
    const inset = one.name === 'machine' ? 0.2 : one.name === 'pillar' ? 0.17 : 0.07, u0 = one.u0 + inset, u1 = one.u1 - inset, v0 = one.v0 + inset * 0.7, v1 = one.v1 - inset * 0.7, y0 = one.name === 'bench' ? one.y + one.tall - 0.08 : one.y, y1 = one.y + one.tall * (one.name === 'machine' ? 0.74 : 1) - 0.04;
    const box = [[[u0, v0, y0], [u1, v0, y0], [u1, v0, y1], [u0, v0, y1], [0, -1, 0]], [[u0, v1, y0], [u1, v1, y0], [u1, v1, y1], [u0, v1, y1], [0, 1, 0]], [[u0, v0, y0], [u0, v1, y0], [u0, v1, y1], [u0, v0, y1], [-1, 0, 0]], [[u1, v0, y0], [u1, v1, y0], [u1, v1, y1], [u1, v0, y1], [1, 0, 0]], [[u0, v0, y1], [u1, v0, y1], [u1, v1, y1], [u0, v1, y1], [0, 0, 1]]];
    if (one.name !== 'sockets') for (const [a, b, c, d, n] of box) sheets.quad([a, b, c, d], n, [a, b, c, d].map((p) => tone(p, n)));
  }
  const material = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: SOLID, fragmentShader: FLAT, uniforms: anywhere() }), mesh = new THREE.Mesh(sheets.geometry(), material);
  mesh.frustumCulled = false; mesh.renderOrder = -4; mesh.visible = false; mesh.name = name;
  return mesh;
}

// A flat piece of stone with a carved picture on it. place: { u, v, y, wide, tall, face }, seen from the side that face points
// to along v. thick is how far it stands out. light gives the colour at a point.
export function plateOf(inside, place, picture, shader, { thick = 0.07, light, deep = [0.42, 0.4, 0.5], edge = [1.28, 1.25, 1.15], glow = [0, 0, 0] }) {
  const sheets = new Sheets(inside), { u, v, y, wide, tall, face } = place, w = wide / 2, h = tall / 2, front = v + face * thick, back = v - face * 0.05, right = face > 0 ? -1 : 1; // what is right on the picture
  const P = (a, b, d) => [u + a * w * right, d, y + b * h], put = (points, n, uv, k) => sheets.quad(points, n, points.map((p) => light(p, n)), uv, k);
  put([P(-1, -1, front), P(1, -1, front), P(1, 1, front), P(-1, 1, front)], [0, face, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], 1);
  const side = [[0.01, 0.01], [0.02, 0.01], [0.02, 0.02], [0.01, 0.02]];
  put([P(-1, -1, back), P(-1, -1, front), P(-1, 1, front), P(-1, 1, back)], [-right, 0, 0], side, 0.6); put([P(1, -1, back), P(1, -1, front), P(1, 1, front), P(1, 1, back)], [right, 0, 0], side, 0.6);
  put([P(-1, 1, back), P(-1, 1, front), P(1, 1, front), P(1, 1, back)], [0, 0, 1], side, 0.95); put([P(-1, -1, back), P(-1, -1, front), P(1, -1, front), P(1, -1, back)], [0, 0, -1], side, 0.3);
  const mesh = new THREE.Mesh(sheets.geometry(), carved(shader, picture, { deep, edge, glow }));
  mesh.frustumCulled = false; mesh.renderOrder = -3; mesh.visible = false;
  return mesh;
}

function carved(shader, picture, { deep, edge, glow }) {
  const [vertexShader, fragmentShader] = shader.split('//--'), V = (a) => new THREE.Vector3(...a);
  return new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms: { picture: { value: picture }, texel: { value: new THREE.Vector2(1.6 / picture.image.width, 1.6 / picture.image.height) }, deep: { value: V(deep) }, edge: { value: V(edge) }, glow: { value: V(glow) }, done: { value: 1 }, shine: { value: 0 }, ...anywhere() } });
}

// A canvas as a picture for such a plate.
export function pictureOf(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4;
  return t;
}
