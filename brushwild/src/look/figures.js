// Solid things in anime style: hands, the knife, and later the animals. A figure is a set of bones with small flat
// discs stuck to them, drawn with depth and an ink outline of steady thickness. No meshes anywhere.
import * as THREE from 'three';
import { TAU } from '../lib/math.js';

const corners = new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2);

// Collects discs. Shapes are given in the space of a bone, in metres.
export class FigureShape {
  constructor() { this.discs = []; }

  disc(bone, x, y, z, nx, ny, nz, radius, colour, { along = [0, 0, 1], round = 0, dark = 0 } = {}) {
    this.discs.push(x, y, z, radius, nx, ny, nz, bone, along[0], along[1], along[2], round, colour[0], colour[1], colour[2], dark);
    return this;
  }

  // A limb from a to b, with its own radius at each end and round caps. flat below 1 squashes it along the direction `up`.
  // paint(t, angle) gives the colour at t (0 to 1 along the limb), and may change from disc to disc.
  limb(bone, a, b, ra, rb, paint, { detail = 1, flat = 1, up = [0, 1, 0], caps = true } = {}) {
    const axis = new THREE.Vector3().fromArray(b).sub(new THREE.Vector3().fromArray(a)), long = axis.length();
    axis.normalize();
    const v = new THREE.Vector3().fromArray(up).addScaledVector(axis, -axis.dot(new THREE.Vector3().fromArray(up))).normalize(), u = new THREE.Vector3().crossVectors(v, axis);
    const size = Math.max(ra, rb) * 0.42 / detail, from = caps ? -ra : 0, to = caps ? long + rb : long;
    const rows = Math.max(2, Math.ceil((to - from) / (size * 0.95)));
    const p = new THREE.Vector3(), n = new THREE.Vector3(), colour = typeof paint === 'function' ? paint : () => paint;
    for (let i = 0; i <= rows; i++) {
      const s = from + (to - from) * i / rows, t = Math.min(1, Math.max(0, s / long));
      let r = ra + (rb - ra) * t, lean = (ra - rb) / long;
      if (s < 0) { const k = Math.min(0.999, -s / ra); r = ra * Math.sqrt(1 - k * k); lean = -k / Math.sqrt(1 - k * k); }
      if (s > long) { const k = Math.min(0.999, (s - long) / rb); r = rb * Math.sqrt(1 - k * k); lean = k / Math.sqrt(1 - k * k); }
      const around = Math.max(1, Math.ceil(TAU * r / (size * 0.95)));
      for (let j = 0; j < around; j++) {
        const w = (j + (i % 2) * 0.5) / around * TAU, cu = Math.cos(w), cv = Math.sin(w);
        n.copy(u).multiplyScalar(cu).addScaledVector(v, cv / flat).normalize().addScaledVector(axis, lean).normalize();
        p.fromArray(a).addScaledVector(axis, s).addScaledVector(u, cu * r).addScaledVector(v, cv * r * flat);
        this.disc(bone, p.x, p.y, p.z, n.x, n.y, n.z, size * 1.12, colour(t, w), { along: [axis.x, axis.y, axis.z], round: Math.min(flat / (Math.max(r, size * 0.5) * (cv * cv + flat * flat * cu * cu) ** 1.5), 0.9 / size) });
      }
    }
    return this;
  }
}

export class Figure {
  constructor(shape, boneCount, { vertex, fragment, ink = 0.0016 }) {
    const data = new Float32Array(shape.discs), buffer = new THREE.InstancedInterleavedBuffer(data, 16);
    const geometry = this.geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('corner', corners);
    ['place', 'facing', 'along', 'tint'].forEach((name, i) => geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4)));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.instanceCount = data.length / 16;
    this.bones = Array.from({ length: boneCount }, () => new THREE.Matrix4());
    this.sun = new THREE.Vector3(0, 1, 0);
    this.object = new THREE.Group();
    this.materials = [ink, 0].map((thick, i) => {
      const material = new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3, vertexShader: vertex, fragmentShader: fragment, side: THREE.DoubleSide, defines: { BONES: boneCount },
        uniforms: { bones: { value: this.bones }, ink: { value: thick }, sun: { value: this.sun }, inkColour: { value: new THREE.Color(0.13, 0.11, 0.17) } },
      });
      if (thick) material.side = THREE.BackSide; // Only discs that face away, so ink shows just around the edge.
      const mesh = new THREE.Mesh(geometry, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = -5 + i;
      this.object.add(mesh);
      return material;
    });
  }

  get discs() { return this.geometry.instanceCount; }

  setShaders(vertex, fragment) { for (const m of this.materials) { m.vertexShader = vertex; m.fragmentShader = fragment; m.needsUpdate = true; } }

  dispose() { this.object.removeFromParent(); this.geometry.dispose(); for (const m of this.materials) m.dispose(); }
}
