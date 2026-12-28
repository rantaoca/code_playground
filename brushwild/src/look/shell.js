// Draws the solid, painted stone of the temple, and flat plates with carved writing or pictures. Splats have no real depth
// and no sharp edges, so walls, floors, steps, door frames and the altar are solid, with the brush marks in their shader.
import * as THREE from 'three';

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

// Seen from outside, only what lies within the doorway shows, just like the splats in there. painter: src/look/painter.js.
export const within = (painter, camera) => ({ frame: painter.uniforms.frame, through: painter.uniforms.through, owl: painter.uniforms.owl, eye: { value: camera.position } });
const anywhere = () => ({ frame: { value: Array.from({ length: 4 }, () => new THREE.Vector3()) }, through: { value: 0 }, owl: { value: 0 }, eye: { value: new THREE.Vector3() } });

// The brush marks that all painted stone shares, from what a worker painted (src/world/strokes.js).
export function marksOf({ data, size }) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

// Painted stone with ink along its edges, from the shapes of src/world/stones.js. shaders: { stone, line }.
// colours: { ramp, other, moss, mistColour, mistReach, painted, pixel }, the last four as uniforms that others keep up to date.
export function stoneOf(shapes, marks, shaders, { ramp, other = ramp, moss, wood, linen, green, ink, wires = wood, ...shared }) {
  const V = (a) => new THREE.Vector3(...a), group = new THREE.Group(), all = { ...anywhere(), neon: { value: 1 }, lamp: { value: [new THREE.Vector3(), new THREE.Vector3(0, 1, 0)] }, lampColour: { value: new THREE.Vector3() }, ...shared };
  const make = (part, sizes, text, uniforms, more) => {
    const g = new THREE.BufferGeometry(), [vertexShader, fragmentShader] = text.split('//--');
    for (const [name, size] of Object.entries(sizes)) g.setAttribute(name, new THREE.BufferAttribute(part[name], size));
    g.setIndex(new THREE.BufferAttribute(part.index, 1)); g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms: { ...all, ...uniforms }, ...more }));
    mesh.frustumCulled = false; group.add(mesh);
    return mesh;
  };
  make(shapes.faces, { position: 3, normal: 3, lit: 4, at: 2, cell: 4 }, shaders.stone, { strokes: { value: marks }, ramp: { value: ramp.map(V) }, other: { value: other.map(V) }, wood: { value: wood.map(V) }, linen: { value: linen.map(V) }, wires: { value: wires.map(V) }, mossDark: { value: V(green[0]) }, mossLight: { value: V(green[1]) }, moss: { value: moss } }, {}).renderOrder = -4;
  make(shapes.lines, { position: 3, other: 3, side: 3 }, shaders.line, { ink: { value: V(ink) } }, { transparent: true, depthWrite: false, side: THREE.DoubleSide }).renderOrder = -3;
  return group;
}

// The glow around a tube of light. uniforms: { lamp, lampColour, neon, eye }, as in the stone it lights.
export function haloOf(shader, uniforms) {
  const [vertexShader, fragmentShader] = shader.split('//--'), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const mesh = new THREE.Mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  mesh.frustumCulled = false; mesh.renderOrder = 19; mesh.visible = false;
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
  return new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms: { picture: { value: picture }, texel: { value: new THREE.Vector2(1.6 / picture.image.width, 1.6 / picture.image.height) }, deep: { value: V(deep) }, edge: { value: V(edge) }, glow: { value: V(glow) }, done: { value: 1 }, shine: { value: 0 }, dim: { value: 1 }, ...anywhere() } });
}

// A canvas as a picture for such a plate.
export function pictureOf(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4;
  return t;
}
