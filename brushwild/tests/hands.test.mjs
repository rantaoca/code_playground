import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { Core, newState } from '../src/core.js';
import hands from '../src/player/hands.js';
import { newMoves } from '../src/player/moves.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// The real hands, without a screen. wide is the shape of the screen, which decides where the hands are held.
function hold(wide) {
  const files = { 'tuning.json': JSON.parse(read('tuning.json')), ...Object.fromEntries(['star', 'figure.vert', 'figure.frag'].map((name) => [`src/look/shaders/${name}.glsl`, read(`src/look/shaders/${name}.glsl`)])) };
  const core = new Core({ files, state: newState('x'), onError: (e) => { throw e; } }), { state, shared } = core;
  Object.assign(shared, { camera: new THREE.PerspectiveCamera(wide < 1 ? 70 : 60, wide, 0.05, 1200), world: new THREE.Scene(), figures: new THREE.Scene(), scene: { island: { sun: { x: 0.5, y: 0.7, z: 0.5 }, knife: { yaw: 0 } } }, stillness: false });
  state.player = { x: 0, z: 0, yaw: 0, pitch: 0, speed: 0, stride: 0, dodge: null, ...newMoves() };
  state.things.knife = { x: 0, y: 0, z: 0, taken: true }; state.hands.right = 'knife'; state.mode = 'play';
  const live = hands.start(core), [hand, knife] = shared.figures.children.map((mesh) => {
    const { array } = mesh.geometry.getAttribute('place').data, discs = [];
    for (let i = 0; i < array.length; i += 16) discs.push({ at: new THREE.Vector3(array[i], array[i + 1], array[i + 2]), bone: array[i + 7], limb: array[i + 15] });
    return { discs, bones: mesh.material.uniforms.bones.value, limbs: mesh.material.uniforms.limbs.value.image.data };
  });
  // The three bones of the right thumb, as rounded sticks, in metres.
  const thumb = [2, 3, 4].flatMap((bone) => [...new Set(hand.discs.filter((d) => d.bone === bone).map((d) => d.limb))].slice(0, 1).map((limb) => { const l = hand.limbs.subarray(limb * 16, limb * 16 + 16); return { bone, long: l[7], from: l[3], to: l[12] }; }));
  assert.equal(thumb.length, 3); assert.ok(thumb.every((t) => t.long > 0.02 && t.from > 0.007));
  const blade = knife.discs.filter((d) => d.at.y > 0.062), grip = knife.discs.filter((d) => d.at.y <= 0.062), v = new THREE.Vector3(), back = new THREE.Matrix4();
  // How far the nearest of these discs is from the skin of the thumb. Below 0 is inside.
  const gap = (discs) => {
    let least = 1;
    for (const { bone, long, from, to } of thumb) {
      back.copy(hand.bones[bone]).invert().multiply(knife.bones[0]);
      for (const { at } of discs) {
        v.copy(at).applyMatrix4(back);
        const t = Math.min(1, Math.max(0, -v.z / long)), far = Math.hypot(v.x, v.y, v.z + t * long) - (from + (to - from) * t);
        least = Math.min(least, far);
      }
    }
    return least * 1000;
  };
  const run = (seconds, each) => { let worst = 99, off = -99; for (let t = 0; t < seconds; t += 1 / 60) { each?.(t); state.clock += 1 / 60; live.frame(1 / 60, 0.5); shared.camera.updateMatrixWorld(); worst = Math.min(worst, gap(blade)); off = Math.max(off, gap(grip)); } return { worst, off }; };
  run(1);
  return { core, p: state.player, run };
}

test('the blade never touches the thumb, and the thumb stays on the handle, in everything the hand does', () => {
  const found = {}, note = (name, { worst, off }) => { found[name] = [Math.min(worst, found[name]?.[0] ?? 99), Math.max(off, found[name]?.[1] ?? -99)]; };
  for (const wide of [390 / 844, 844 / 390, 1.6]) {
    const { core, p, run } = hold(wide), { length, hit } = core.tuning.moves.swing;
    note('at rest', run(1));
    p.speed = 5; note('walking', run(1.5, () => { p.stride += 5 / 60; })); p.speed = 0;
    note('turning', run(1.5, (t) => { p.yaw += 0.09 * Math.sin(t * 5); p.pitch = 0.5 * Math.sin(t * 7); })); p.pitch = 0;
    note('dodging', run(0.6, (t) => { p.dodge = t < 0.28 ? { t } : null; }));
    for (let i = 0; i < 12; i++) for (const long of [length, 1.6]) {
      const w = i / 12 * Math.PI * 2;
      note(long > length ? 'attack that bounces off' : 'attack', run(0.8, (t) => { p.attack = t < long ? { t, x: Math.cos(w), y: Math.sin(w), n: 0, struck: t > hit, next: 0.4, length: long } : null; }));
      p.attack = null;
    }
    note('parry', run(0.5, (t) => { p.guard = t < 0.4 ? { from: core.state.clock - t } : null; if (Math.abs(t - 0.2) < 0.01) core.emit('fight', { name: 'judged', detail: { did: 'parry', how: 'perfect' } }); }));
    note('hit by a tusk', run(0.8, (t) => { if (t === 0) core.emit('fight', { name: 'wound', detail: { share: 1 } }); }));
  }
  console.log(`# from blade to thumb, and from thumb to handle at most, in mm: ${Object.entries(found).map(([name, [a, b]]) => `${name} ${a.toFixed(1)} and ${b.toFixed(1)}`).join(', ')}`);
  for (const [name, [blade, grip]] of Object.entries(found)) {
    assert.ok(blade > 1.5, `${name}: the blade comes within ${blade.toFixed(1)} mm of the thumb`);
    assert.ok(grip < 1, `${name}: the thumb floats ${grip.toFixed(1)} mm off the handle`);
  }
});
