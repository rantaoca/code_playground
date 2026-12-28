// Draws one animal: hands its discs, bones, coat and face to the graphics card.
import * as THREE from 'three';
import { hex } from '../lib/math.js';
import { DISC, MAX_BONES } from './skin.js';

const corners = new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2);
const NAMES = ['place', 'facing', 'along', 'bend', 'paint', 'ends'];

export class AnimalFigure {
  constructor(animal, { vertex, fragment }) {
    this.geometries = animal.discs.map((discs) => {
      const buffer = new THREE.InstancedInterleavedBuffer(discs, DISC), geometry = new THREE.InstancedBufferGeometry();
      geometry.setAttribute('corner', corners);
      NAMES.forEach((name, i) => geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4)));
      geometry.setIndex([0, 1, 2, 0, 2, 3]);
      geometry.instanceCount = discs.length / DISC;
      return geometry;
    });
    const { coat, face } = animal, { colours, eye } = animal.traits.coat, [w, h, d] = coat.size;
    this.blocks = [coat.data, coat.form].map((data) => Object.assign(new THREE.Data3DTexture(data, w, h, d), { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, unpackAlignment: 4, needsUpdate: true }));
    this.bones = new Float32Array(animal.bones.length * 12);
    const vec4 = (...v) => ({ value: new THREE.Vector4(...v) }), out = new THREE.Vector3(...(face?.faces ?? [0, 0, 1])), up = new THREE.Vector3(0, 1, 0).addScaledVector(out, -out.y).normalize(), colour = (c) => new THREE.Color(...c);
    if (face?.tilt) up.addScaledVector(new THREE.Vector3().crossVectors(up, out), face.tilt).normalize(); // slanted eyes, higher at the outside
    this.uniforms = {
      bones: { value: this.bones }, eye: { value: new THREE.Vector3() }, sun: { value: new THREE.Vector3(0, 1, 0) }, size: { value: animal.traits.size }, smear: { value: new THREE.Vector3() }, smearAt: { value: new THREE.Vector3() },
      coat: { value: this.blocks[0] }, form: { value: this.blocks[1] }, coatFrom: { value: new THREE.Vector3(...coat.from).subScalar(coat.step / 2) }, coatScale: { value: new THREE.Vector3(1 / (w * coat.step), 1 / (h * coat.step), 1 / (d * coat.step)) },
      colours: { value: colours.map(colour) }, soft: { value: new THREE.Vector3(...coat.soft) }, eyeColour: { value: colour(eye) }, inkColour: { value: colour(hex('#211c2b')) }, mist: vec4(1, 1, 1, 0), glint: { value: 0 }, pale: { value: 0 }, gone: { value: 0 },
      eyeAt: vec4(...(face?.eye ?? [0, 0, 0]), face?.r ?? 0.001), eyeUp: vec4(up.x, up.y, up.z, face?.flat ?? 0), bold: { value: 0 }, eyeOut: vec4(out.x, out.y, out.z, 0),
      lids: vec4(1, 0, 0, 0.6), brows: vec4(1.2, 0, 0.1, 0), gaze: vec4(0, 0, 0, 0), mouth: vec4(...(face?.mouth ?? [0, 0, 0, 0])), nose: vec4(...(face?.nose ?? [0, 0, 0, 1])),
    };
    this.material = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vertex, fragmentShader: fragment, side: THREE.DoubleSide, defines: { BONES: MAX_BONES }, uniforms: this.uniforms });
    this.object = new THREE.Mesh(this.geometries[0], this.material);
    this.object.frustumCulled = false; // whoever places the animal decides
    this.object.matrixAutoUpdate = false;
    this.level = 0;
  }

  get discs() { return this.geometries[this.level].instanceCount; }

  // Takes over the pose and the face of a rig.
  show(rig) {
    const { face, gaze } = rig, u = this.uniforms, spin = face[8] > 0.5 ? 1 : 0;
    rig.write(this.bones);
    u.size.value = rig.size;
    u.lids.value.set(rig.open, face[1], face[2], face[3]);
    u.brows.value.set(face[4], face[5], face[6], spin);
    u.gaze.value.set(gaze.x, gaze.y, face[7], rig.clock);
    u.smear.value.fromArray(rig.smear); u.smearAt.value.fromArray(rig.smearAt);
    u.glint.value = rig.glint;
    u.bold.value = rig.bold ?? 0;
    u.pale.value = rig.pale; u.gone.value = rig.gone;
  }

  // 0 is the finest. The surface stays the same, so nobody sees the change.
  setLevel(level) { if (level !== this.level) { this.level = level; this.object.geometry = this.geometries[level]; } }

  setShaders(vertex, fragment) { this.material.vertexShader = vertex; this.material.fragmentShader = fragment; this.material.needsUpdate = true; }

  dispose() { this.object.removeFromParent(); for (const g of this.geometries) g.dispose(); this.material.dispose(); for (const b of this.blocks) b.dispose(); }
}
