// Your two hands and what they hold, drawn as solid figures. The knife in the sand uses the same shape as the one in your hand.
import * as THREE from 'three';
import { clamp, hex, mix, mixColour, smooth, TAU } from '../lib/math.js';
import { Figure, FigureShape } from '../look/figures.js';

const SKIN = hex('#dba884'), LINEN = hex('#f1e7d3'), SEAM = hex('#c7b59c'), STEEL = hex('#e3ebee'), EDGE = hex('#ffffff'), CORD = hex('#7d4450'), CORD_LIGHT = hex('#b98a86'), BRASS = hex('#cdb27a');
const VERT = 'src/look/shaders/figure.vert.glsl', FRAG = 'src/look/shaders/figure.frag.glsl', STAR = 'src/look/shaders/star.glsl';

// One hand: forearm, palm, then three bones for each finger, thumb first. In its own space the fingers point to -z,
// the back of the hand faces +y, and the thumb of the right hand is on the -x side.
const PER_HAND = 17;
const FINGERS = [
  { at: [-0.034, -0.008, -0.022], long: [0.036, 0.03, 0.024], wide: 0.0118, out: 0.75 },
  { at: [-0.0295, 0.003, -0.086], long: [0.041, 0.025, 0.021], wide: 0.0098, out: 0.07 },
  { at: [-0.01, 0.005, -0.091], long: [0.045, 0.029, 0.022], wide: 0.0102, out: 0.01 },
  { at: [0.0098, 0.004, -0.087], long: [0.041, 0.027, 0.021], wide: 0.0096, out: -0.05 },
  { at: [0.0285, 0.0, -0.078], long: [0.033, 0.02, 0.018], wide: 0.0086, out: -0.13 },
];
// How far each joint bends, in radians. out spreads the finger sideways, roll turns the thumb against the others.
const POSES = {
  rest: { thumb: [0.35, 0.3, 0.25], fingers: [[0.35, 0.45, 0.3], [0.45, 0.55, 0.35], [0.52, 0.62, 0.4], [0.6, 0.66, 0.4]] },
  grip: { thumb: [0.75, 0.55, 0.5], fingers: [[1.15, 1.25, 0.7], [1.22, 1.35, 0.75], [1.28, 1.38, 0.75], [1.32, 1.35, 0.7]] },
  reach: { thumb: [0.1, 0.2, 0.1], fingers: [[0.15, 0.3, 0.2], [0.18, 0.32, 0.2], [0.22, 0.34, 0.2], [0.3, 0.36, 0.2]] },
};

function handShape(shape, first, mirror) {
  const m = ([x, y, z]) => [x * mirror, y, z];
  // Strips of linen around the forearm and wrist, each a little over the next.
  const strips = 13;
  for (let i = 0; i < strips; i++) {
    const a = i / strips, b = (i + 1) / strips, z = (t) => mix(0.3, 0.012, t), y = (t) => mix(-0.012, 0, t), r = (t) => mix(0.047, 0.0305, t);
    shape.limb(first, m([0, y(a), z(a)]), m([0, y(b), z(b) - 0.002]), r(a) + 0.0016, r(b) - 0.0006, mixColour(LINEN, SEAM, i % 3 === 1 ? 0.35 : i % 3 * 0.08), { detail: 2.1, flat: 0.86, caps: false });
    shape.limb(first, m([0, y(b), z(b) + 0.002]), m([0, y(b), z(b)]), r(b) + 0.0012, r(b) + 0.0012, SEAM, { detail: 3.4, flat: 0.86, caps: false });
  }
  shape.limb(first + 1, m([0.004, 0, -0.012]), m([-0.001, 0.001, -0.07]), 0.0335, 0.0415, SKIN, { detail: 1.8, flat: 0.42 });
  shape.limb(first + 1, m([0, -0.002, 0.03]), m([0.002, 0, -0.01]), 0.0265, 0.03, SKIN, { detail: 1.5, flat: 0.74 });
  shape.limb(first + 1, m([-0.018, -0.008, -0.004]), m([-0.03, -0.009, -0.03]), 0.017, 0.0145, SKIN, { detail: 1.2 }); // the ball of the thumb
  FINGERS.forEach(({ long, wide }, f) => long.forEach((l, k) => {
    const nail = (t, w) => (k === 2 && t > 0.45 && Math.sin(w) > 0.72 ? mixColour(SKIN, [1, 0.93, 0.9], 0.6) : SKIN);
    shape.limb(first + 2 + f * 3 + k, [0, 0, 0], [0, 0, -l], wide * (1 - k * 0.09), wide * (0.95 - k * 0.12), nail, { detail: 1.15 });
  }));
}

// The knife lies along y: blade up, handle down, its edge towards -z.
function knifeShape(shape, bone) {
  shape.limb(bone, [0, -0.062, 0], [0, 0.052, 0], 0.0125, 0.0115, (t, w) => (Math.abs(((t * 9 + w / TAU * 2) % 1) - 0.5) < 0.17 ? CORD_LIGHT : CORD), { detail: 1.6, flat: 0.75, up: [1, 0, 0] });
  shape.limb(bone, [0, -0.07, 0], [0, -0.064, 0], 0.0145, 0.0145, BRASS, { detail: 1.4, flat: 0.8, up: [1, 0, 0] });
  shape.limb(bone, [0, 0.056, 0.02], [0, 0.056, -0.022], 0.0065, 0.0065, BRASS, { detail: 1.1 });
  // A leaf-shaped blade from many flat discs on two faces that meet at the edge.
  for (let i = 0; i <= 34; i++) {
    const t = i / 34, y = 0.062 + t * 0.172, half = 0.0142 * (t < 0.55 ? 0.8 + 0.2 * Math.sin(t / 0.55 * Math.PI / 2) : Math.cos((t - 0.55) / 0.45 * Math.PI / 2) ** 1.05) + 0.0004, r = 0.0046;
    for (const side of [-1, 1]) for (let z = -half; z <= half + 1e-6; z += Math.max(0.0016, half / 3)) {
      const k = z / half, thick = 0.0032 * (1 - k * k);
      shape.disc(bone, side * thick, y, z - 0.004 * t * t, side * 0.96, 0, k * 0.28, Math.min(r, half * 0.55 + 0.001), k < -0.55 ? EDGE : k > 0.45 ? mixColour(STEEL, [0.62, 0.68, 0.78], 0.55) : STEEL, { along: [0, 1, 0] });
    }
  }
}

export default {
  name: 'hands',
  order: 30,
  after: ['look', 'player'],
  start(core) {
    const { state, shared, files } = core, { camera, world } = shared;
    const shaders = { vertex: files[VERT], fragment: files[FRAG] };
    const hands = new FigureShape(), blade = new FigureShape();
    handShape(hands, 0, 1); handShape(hands, PER_HAND, -1); knifeShape(blade, 0);
    const figure = new Figure(hands, PER_HAND * 2, shaders), knife = new Figure(blade, 1, shaders);
    const { sun, knife: spot } = shared.scene.island;
    // Things in your hands are lit a little from the front too, so they never turn into dark shapes.
    figure.sun.set(sun.x, sun.y + 0.25, sun.z).normalize(); knife.sun.copy(figure.sun);
    const star = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: files[STAR].split('//--')[0], fragmentShader: files[STAR].split('//--')[1], transparent: true, depthWrite: false,
      uniforms: { centre: { value: new THREE.Vector3() }, size: { value: new THREE.Vector2(0.01, 0.01) }, turn: { value: 0 } },
    }));
    star.frustumCulled = false; star.renderOrder = 20;
    world.add(figure.object, knife.object, star);

    const root = new THREE.Matrix4(), m = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    const make = (out, x, y, z, rx, ry, rz, order = 'YXZ', size = 1) => out.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, /** @type {any} */ (order))), one.setScalar(size));
    const bend = [0, 1].map(() => ({ thumb: [0.3, 0.3, 0.2], fingers: FINGERS.slice(1).map(() => [0.4, 0.5, 0.3]) }));
    const lag = { x: 0, y: 0 };
    let shown = state.mode === 'play' ? 1 : 0, lastYaw = 0, lastPitch = 0;

    // Moves the joints of one hand towards a pose, and places all of its bones.
    const pose = (hand, name, speed, dt) => {
      const goal = POSES[name], now = bend[hand], k = 1 - Math.exp(-speed * dt), first = hand * PER_HAND, mirror = hand ? -1 : 1, { bones } = figure;
      bones[first].copy(root); bones[first + 1].copy(root);
      FINGERS.forEach(({ at, long, out }, f) => {
        const from = f ? goal.fingers[f - 1] : goal.thumb, to = f ? now.fingers[f - 1] : now.thumb;
        for (let j = 0; j < 3; j++) {
          to[j] += (from[j] - to[j]) * k;
          const bone = bones[first + 2 + f * 3 + j];
          if (j === 0) make(m, at[0] * mirror, at[1], at[2], -to[0] * (f ? 1 : 0.45), out * mirror * (f ? 1 : 1 - to[0] * 0.85), f ? 0 : -1.1 * mirror);
          else make(m, 0, 0, -long[j - 1], -to[j], 0, 0);
          bone.multiplyMatrices(j === 0 ? root : bones[first + 1 + f * 3 + j], m);
        }
      });
    };

    return {
      discs: figure.discs + knife.discs,
      file(path) { if (path === VERT || path === FRAG) { figure.setShaders(files[VERT], files[FRAG]); knife.setShaders(files[VERT], files[FRAG]); } },
      frame(dt) {
        const p = state.player, { taking } = shared, holds = state.hands.right === 'knife', still = shared.stillness;
        shown += ((state.mode === 'title' ? 0 : 1) - shown) * (1 - Math.exp(-5 * dt));
        figure.object.visible = shown > 0.02;
        const turnX = clamp((p.yaw - lastYaw) / Math.max(dt, 1e-3) * 0.012, -0.05, 0.05), turnY = clamp((p.pitch - lastPitch) / Math.max(dt, 1e-3) * 0.012, -0.04, 0.04);
        lastYaw = p.yaw; lastPitch = p.pitch;
        const soft = 1 - Math.exp(-9 * dt);
        lag.x += ((still ? 0 : turnX) - lag.x) * soft; lag.y += ((still ? 0 : turnY) - lag.y) * soft;
        const swing = still || !state.settings.bob ? 0 : clamp(p.speed / 5), beat = p.stride * 2.05, breath = still ? 0 : Math.sin(state.clock * 1.4) * 0.003;
        // Hands sit near the lower corners on any screen shape.
        const wide = Math.tan(camera.fov * Math.PI / 360) * camera.aspect, spread = clamp(wide * 0.3, 0.118, 0.25), low = mix(-0.285, -0.178, smooth(0.45, 1.1, wide)), back = mix(-0.47, -0.41, smooth(0.45, 1.1, wide));
        const reach = taking ? Math.sin(clamp(taking.t / 0.95) * Math.PI) ** 1.2 : 0, hide = (1 - shown) * 0.32, dodge = p.dodge ? Math.sin(clamp(p.dodge.t / 0.4) * Math.PI) : 0;
        for (let hand = 0; hand < 2; hand++) {
          const mirror = hand ? -1 : 1, step = Math.sin(beat + (hand ? Math.PI : 0)) * swing, grips = hand === 0 && (holds || (taking?.t ?? 0) > 0.36), r = hand === 0 ? reach : 0;
          const x = spread * mirror + lag.x + step * 0.008 * mirror - r * spread * 0.7, y = low + breath + lag.y - Math.abs(step) * 0.012 - hide - r * 0.12 - dodge * 0.02, z = back - step * 0.035 - r * 0.2 + dodge * 0.04;
          if (hand === 0 && !holds && !taking) make(m, x, y, z, 0.42, 0.2, -0.95);
          else if (hand === 0) make(m, x, y, z, mix(0.42, -0.5, r) + step * 0.05, mix(0.42, 0.1, r), mix(-1.18, -0.9, r));
          else make(m, x, y, z, 0.42 - step * 0.05, -0.2, 0.95);
          root.multiplyMatrices(camera.matrixWorld, m);
          pose(hand, grips ? 'grip' : r > 0.05 ? 'reach' : 'rest', 16, dt);
          if (hand === 0 && holds) {
            // The handle lies across the palm, under the bent fingers, and the blade comes out beside the thumb.
            make(m, 0.0, -0.0265, -0.083, 0.35, 0, Math.PI / 2 + 0.06, 'ZXY');
            knife.bones[0].multiplyMatrices(root, m);
          }
        }
        const { knife: lying } = state.things;
        if (!holds && lying) make(knife.bones[0], lying.x, lying.y + 0.1, lying.z, 0, spot.yaw, Math.PI - 0.5, 'YXZ', 1.35);
        knife.object.visible = !holds || shown > 0.02;

        // A small star of light on it, large enough to notice from anywhere near.
        star.visible = !holds && !lying.taken;
        if (star.visible) {
          const far = camera.position.distanceTo(lying), beat = (state.clock * 0.55) % 1, flash = still ? 0.8 : Math.max(0.35, Math.sin(Math.min(1, beat / 0.55) * Math.PI));
          const u = star.material.uniforms, size = Math.max(0.035, 0.026 * far / 3.2) * (0.5 + 0.75 * flash);
          u.centre.value.set(lying.x + 0.03, lying.y + 0.24, lying.z);
          u.size.value.set(size * camera.projectionMatrix.elements[0], size * camera.projectionMatrix.elements[5]);
          u.turn.value = still ? 0 : flash * 0.35;
        }
      },
      stop() { figure.dispose(); knife.dispose(); star.removeFromParent(); star.geometry.dispose(); star.material.dispose(); },
    };
  },
};
