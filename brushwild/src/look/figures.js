// Solid things in anime style: the hands and what they hold. The animals have a finer kind of disc (src/animals), but
// share the ink. A figure is a set of bones with small flat
// discs stuck to them, drawn with depth and an ink outline of steady thickness. No meshes anywhere.
// - FigureShape collects limbs, and covers each with discs no wider than the limb is curved, so none stick out.
// - Figure draws a shape. Light is worked out per pixel from the limb, not from the disc, so neighbouring discs agree.
// - Ink draws all figures into a picture of their own first, then finds the outline there (shaders/ink.glsl).
import * as THREE from 'three';
import { TAU } from '../lib/math.js';

const corners = new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2);
// Sheets of leather have no discs and share one shape, so this stands in for it while their shader is made ready.
const NOTHING = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
const COVER = 0.8; // Half a disc's size as a share of the distance between discs. Below 0.75 holes appear.
const FINEST = 0.0005;

// Shapes are given in the space of a bone, in metres.
export class FigureShape {
  constructor() { this.discs = []; this.limbs = []; this.times = 1; }

  // A limb from a to b, with its own radius at each end and round caps. flat below 1 squashes it along the direction `up`.
  // paint(t, angle) gives the colour at t (0 to 1 along the limb). A radius of 0 ends in a clean point.
  // bevel turns it into a blade: flat sides, a ground edge on one side and a spine on the other, split by straight lines.
  // below leaves out all that is higher than this, for a shell that is cut open. above does the opposite, for the cap of a mushroom.
  limb(bone, a, b, ra, rb, paint, { detail = 1, flat = 1, up = [0, 1, 0], caps = true, bevel = 0, below = Infinity, above = -Infinity } = {}) {
    const from = new THREE.Vector3().fromArray(a), axis = new THREE.Vector3().fromArray(b).sub(from), long = axis.length();
    axis.normalize();
    const v = new THREE.Vector3().fromArray(up).addScaledVector(axis, -axis.dot(new THREE.Vector3().fromArray(up))).normalize(), u = new THREE.Vector3().crossVectors(v, axis);
    const id = this.limbs.length / 16, step = Math.max(ra, rb) * 0.42 / detail, colour = typeof paint === 'function' ? paint : () => paint;
    this.limbs.push(...a, ra, axis.x, axis.y, axis.z, long, v.x, v.y, v.z, flat, rb, bevel, caps ? 0 : 1, 0);

    // Rows of discs: where along the limb, how wide the limb is there, and how much of its length the row covers.
    const rows = [], cap = (r, end, way) => {
      const n = Math.max(2, Math.ceil(TAU / 4 * r / step));
      for (let i = 1; i <= n; i++) { const w = (i - 0.5) / n * TAU / 4; rows.push({ s: end + way * r * Math.sin(w), r: r * Math.cos(w), wide: TAU / 4 * r / n, slope: Math.sin(w), way }); }
    };
    const radius = (s) => ra + (rb - ra) * s / long;
    // Rows get closer together where the limb gets thinner, so a point stays a point.
    const marks = [0];
    while (marks.at(-1) < long) marks.push(marks.at(-1) + Math.max(FINEST, Math.min(step, radius(marks.at(-1)) * 0.6)));
    for (let i = 1, k = long / marks.at(-1); i < marks.length; i++) { const s = (marks[i] + marks[i - 1]) / 2 * k; rows.push({ s, r: radius(s), wide: (marks[i] - marks[i - 1]) * k, slope: 0, way: 0 }); }
    if (caps && ra > FINEST) cap(ra, 0, -1);
    if (caps && rb > FINEST) cap(rb, long, 1);

    const p = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3(), lean = (ra - rb) / long;
    rows.forEach(({ s, r, wide, slope, way }, i) => {
      const around = Math.max(6, Math.ceil(TAU * r / Math.min(step, r))), turn = TAU / around;
      for (let j = 0; j < around; j++) {
        const w = (j + (i % 2) * 0.5) * turn, cu = Math.cos(w), cv = Math.sin(w);
        n.copy(u).multiplyScalar(cu).addScaledVector(v, cv / flat);
        if (way) n.multiplyScalar(Math.sqrt(1 - slope * slope)).addScaledVector(axis, way * slope); else n.addScaledVector(axis, lean);
        n.normalize();
        // Along the limb as it lies on the surface, and how far the next disc around is.
        t.copy(axis).addScaledVector(n, -axis.dot(n)).normalize();
        const next = r * Math.hypot(cv, cu * flat) * turn;
        p.copy(from).addScaledVector(axis, s).addScaledVector(u, cu * r).addScaledVector(v, cv * r * flat);
        if (p.y > below || p.y < above) continue;
        this.disc(bone, p.x, p.y, p.z, n.x, n.y, n.z, wide * COVER, colour(Math.min(1, Math.max(0, s / long)), w), { along: [t.x, t.y, t.z], across: Math.max(next, wide * 0.12) * COVER, limb: id });
      }
    });
    return this;
  }

  // A thin strand from a to b that ends in a point, such as a hair. It has the light and depth of a limb, but needs only a
  // few long discs: some face `up`, away from what it lies on, and some sideways, so that it shows at the edges too.
  strand(bone, a, b, r, colour, { up = [0, 1, 0], flat = 0.6, pieces = 5 } = {}) {
    const from = new THREE.Vector3().fromArray(a), axis = new THREE.Vector3().fromArray(b).sub(from), long = axis.length();
    axis.normalize();
    const v = new THREE.Vector3().fromArray(up); v.addScaledVector(axis, -axis.dot(v)).normalize();
    const u = new THREE.Vector3().crossVectors(v, axis), id = this.limbs.length / 16, along = [axis.x, axis.y, axis.z];
    this.limbs.push(...a, r, ...along, long, v.x, v.y, v.z, flat, 0, 0, 1, 0);
    for (let i = 0; i < pieces; i++) {
      const s = (i + 0.5) / pieces, x = from.x + axis.x * long * s, y = from.y + axis.y * long * s, z = from.z + axis.z * long * s, wide = r * (1 - s) + 0.0002, half = long / pieces * 0.95;
      // On its surface, not inside: there every point knows which way it faces.
      const top = wide * flat, side = i % 4 < 2 ? wide : -wide;
      this.disc(bone, x + v.x * top, y + v.y * top, z + v.z * top, v.x, v.y, v.z, half, colour, { along, across: wide * 1.1, limb: id });
      if (i % 2) this.disc(bone, x + u.x * side, y + u.y * side, z + u.z * side, u.x * Math.sign(side), u.y * Math.sign(side), u.z * Math.sign(side), half * 1.6, colour, { along, across: top, limb: id });
    }
    return this;
  }

  // The same thing again on the next bones, so that `times` of them can be drawn at once. For a thing with one bone.
  repeat(times) { this.times = times; return this; }

  // The discs and limbs as the graphics card gets them. The discs are numbers of 16 bits: exact to a quarter of a
  // millimetre in things this small, in half the memory. One copy is worked out, the others are copies of the result.
  packed() {
    const { discs, limbs, times } = this, n = discs.length, m = limbs.length, half = new Uint16Array(n * times), rods = new Float32Array(Math.max(16, m * times)), { toHalfFloat } = THREE.DataUtils;
    for (let i = 0; i < n; i++) half[i] = toHalfFloat(discs[i]);
    rods.set(limbs);
    for (let bone = 1; bone < times; bone++) {
      const at = n * bone, own = toHalfFloat(bone);
      half.copyWithin(at, 0, n); rods.copyWithin(m * bone, 0, m);
      for (let i = 0; i < n; i += 16) { half[at + i + 7] = own; if (discs[i + 15] >= 0) half[at + i + 15] = toHalfFloat(discs[i + 15] + m / 16 * bone); }
    }
    return { discs: half, limbs: rods };
  }

  // One loose disc. `radius` is its size along the direction `along`, `across` its size the other way.
  disc(bone, x, y, z, nx, ny, nz, radius, colour, { along = [0, 0, 1], across = radius, limb = -1 } = {}) {
    this.discs.push(x, y, z, radius, nx, ny, nz, bone, along[0], along[1], along[2], across, colour[0], colour[1], colour[2], limb);
    return this;
  }
}

export class Figure {
  constructor(shape, boneCount, { vertex, fragment }) {
    const { discs: data, limbs } = shape.packed(), buffer = Object.assign(new THREE.InstancedInterleavedBuffer(data, 16), { isFloat16BufferAttribute: true });
    const geometry = this.geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('corner', corners);
    ['place', 'facing', 'along', 'tint'].forEach((name, i) => geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4)));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.instanceCount = data.length / 16;
    this.bones = Array.from({ length: boneCount }, () => new THREE.Matrix4());
    this.sun = new THREE.Vector3(0, 1, 0);
    // The limbs themselves, four texels each, for the light.
    this.limbs = new THREE.DataTexture(limbs, 4, limbs.length / 16, THREE.RGBAFormat, THREE.FloatType);
    this.limbs.needsUpdate = true;
    this.material = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: vertex, fragmentShader: fragment, side: THREE.DoubleSide, defines: { BONES: boneCount },
      uniforms: { bones: { value: this.bones }, limbs: { value: this.limbs }, sun: { value: this.sun } },
    });
    this.object = new THREE.Mesh(geometry, this.material);
    this.object.frustumCulled = false;
    this.object.userData.fresh = true; // see Ink.draw
  }

  get discs() { return this.geometry.instanceCount; }

  setShaders(vertex, fragment) { this.material.vertexShader = vertex; this.material.fragmentShader = fragment; this.material.needsUpdate = true; }

  dispose() { this.object.removeFromParent(); this.geometry.dispose(); this.material.dispose(); this.limbs.dispose(); }
}

// Draws every figure in `scene` once, then puts them in the world with their outline. Because the line is found in the
// finished shape, it is equally thick and unbroken around anything, near or far.
export class Ink {
  constructor(pass, colour, { mistColour, mistReach } = { mistColour: { value: colour }, mistReach: { value: 1e9 } }) {
    this.scene = new THREE.Scene();
    this.target = new THREE.WebGLRenderTarget(4, 4, { stencilBuffer: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.target.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.target.scissorTest = true;
    this.mesh = pass('ink', {
      figures: { value: this.target.texture }, depth: { value: this.target.depthTexture }, part: { value: new THREE.Vector2(1, 1) }, texel: { value: new THREE.Vector2(1, 1) },
      planes: { value: new THREE.Vector2(0.05, 1000) }, wide: { value: 1.5 }, pixel: { value: 0.001 }, inkColour: { value: colour }, mistColour, mistReach, dim: { value: new THREE.Vector3(1, 1, 1) },
    });
    // Writes the depth of the figures too, so that splats can pass in front of them.
    Object.assign(this.mesh.material, { depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth });
    this.mesh.renderOrder = -5;
    this.begun = false;
  }

  resize(width, height) { this.target.setSize(width, height); }

  // Inside the temple the solid walls hide figures, not the strokes on them. So figures are drawn after the strokes, and a
  // bowl isn't covered by the stone it stands on.
  follow(inside) { this.mesh.renderOrder = inside ? 5 : -5; Object.assign(this.mesh.material, { transparent: inside, depthFunc: inside ? THREE.LessEqualDepth : THREE.AlwaysDepth }); }

  // Call before drawing the world. w and h are the part of the buffer in use.
  draw(renderer, camera, w, h) {
    this.mesh.visible = this.scene.children.some((figure) => figure.visible);
    this.mesh.material.uniforms.pixel.value = 2 / camera.projectionMatrix.elements[5] / h;
    // The first time a figure is drawn, its discs and shader are sent to the graphics card, and the picture is late. So
    // that happens early, with none of its discs drawn: all of them in the very first picture, which nobody plays yet,
    // and later one new figure in each picture.
    const early = [], most = this.begun ? 1 : 1e9;
    this.begun = true;
    for (const figure of /** @type {any[]} */ (this.scene.children)) {
      const { userData, geometry } = figure;
      if (!userData.fresh || (early.length >= most && !figure.visible)) continue;
      userData.fresh = false;
      if (!figure.visible) { early.push([figure, geometry, geometry.instanceCount]); if (geometry.isInstancedBufferGeometry) geometry.instanceCount = 0; else figure.geometry = NOTHING; figure.visible = true; }
    }
    if (!this.mesh.visible && !early.length) return;
    const { target } = this, u = this.mesh.material.uniforms;
    target.viewport.set(0, 0, w, h);
    target.scissor.set(0, 0, w, h);
    renderer.setRenderTarget(target);
    renderer.clear(true, true, false);
    renderer.render(this.scene, camera);
    for (const [figure, geometry, count] of early) { figure.visible = false; figure.geometry = geometry; if (geometry.isInstancedBufferGeometry) geometry.instanceCount = count; }
    u.part.value.set(w / target.width, h / target.height);
    u.texel.value.set(1 / target.width, 1 / target.height);
    u.planes.value.set(camera.near, camera.far);
    u.wide.value = Math.max(1.3, Math.max(w, h) * 0.0016);
  }

  dispose() { this.target.depthTexture.dispose(); this.target.dispose(); this.mesh.material.dispose(); }
}
