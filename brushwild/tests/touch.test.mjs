import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { Core, newState } from '../src/core.js';
import input from '../src/input/input.js';
import { rng } from '../src/lib/random.js';

const tuning = JSON.parse(readFileSync(new URL('../tuning.json', import.meta.url), 'utf8'));

// A phone with nothing on it but the layer that hears fingers. Everything behind it is the real input.
function phone([wide, high], { holds = null, fights = false } = {}) {
  const parts = {}, element = () => { const heard = {}; return { style: {}, classList: { add() {}, remove() {}, toggle() {} }, heard, addEventListener(name, run) { (heard[name] ??= []).push(run); }, removeEventListener() {}, focus() {} }; };
  parts['#stick'] = { ...element(), firstElementChild: element() };
  Object.assign(globalThis, { innerWidth: wide, innerHeight: high, document: { ...element(), querySelector: (name) => (parts[name] ??= element()), pointerLockElement: null, exitPointerLock() {} }, window: element() });
  Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => [] }, configurable: true });
  const core = new Core({ files: { 'tuning.json': tuning }, state: newState('x'), onError: (e) => { throw e; } }), camera = new THREE.PerspectiveCamera(70, wide / high, 0.05, 100), pressed = [], menus = [];
  Object.assign(core.shared, { device: { phone: true }, camera, using: 'touch' }); camera.updateMatrixWorld(); camera.updateProjectionMatrix();
  core.state.hands.right = 'knife'; core.state.hands.left = holds;
  // An animal ahead on the left, and what the hand holds at the lower left, as src/player/hands.js puts it.
  const boar = { rig: { y: -1.6 }, at: { x: -1.2, z: -5 }, size: 1, state: {} };
  core.use({ name: 'animals', order: 5, start: () => ({ list: [boar] }) });
  if (holds) core.shared.leftHand = new THREE.Vector3(-0.118, -0.285, -0.47);
  if (fights) core.shared.foe = boar;
  core.use(input); core.setMode('play');
  core.on('press', (action) => pressed.push(action)); core.on('hand', () => menus.push(1));
  let now = 5000, id = 0;
  const live = core.get('input'), turned = { x: 0, y: 0 }, walked = { most: 0 };
  const send = (type, n, x, y) => { parts['#touch'].heard[type].forEach((run) => run({ type, timeStamp: now, preventDefault() {}, changedTouches: [{ identifier: n, clientX: x, clientY: y }] })); core.each('step', 1 / 120); walked.most = Math.max(walked.most, Math.hypot(live.x, live.z)); };
  // One finger: comes down at the first point and passes all others in so many ms.
  const finger = (points, ms) => { const n = id++; send('touchstart', n, ...points[0]); const parted = points.slice(1); parted.forEach((p) => { now += ms / Math.max(1, parted.length); send('touchmove', n, ...p); }); if (!parted.length) now += ms; send('touchend', n, ...points.at(-1)); const t = live.takeTurn({ x: 0, y: 0 }); turned.x += t.x; turned.y += t.y; };
  return { core, pressed, menus, turned, walked, finger, wait: (ms) => { now += ms; }, clear() { pressed.length = menus.length = 0; turned.x = turned.y = walked.most = 0; } };
}
const SCREENS = [[390, 844], [844, 390], [360, 640]], SOME = 400;

test('a drag on the right turns the view and never attacks, however quick it is, also in a fight', () => {
  const random = rng(4);
  for (const screen of SCREENS) for (const fights of [false, true]) {
    const p = phone(screen, { fights }), [w, h] = screen;
    for (let i = 0; i < SOME; i++) {
      p.wait(600); p.clear();
      const far = 18 + random() * 120, way = random() * 6.283, x = w * (0.62 + 0.25 * random()), y = h * (0.3 + 0.4 * random()), steps = 1 + Math.floor(random() * 8), bent = random() * 2 - 1;
      const at = (t) => [x + Math.cos(way + bent * t) * far * t, y + Math.sin(way + bent * t) * far * t];
      p.finger(Array.from({ length: steps + 1 }, (_, k) => at(k / steps)), 25 + random() * 500);
      assert.deepEqual(p.pressed, [], `${far.toFixed(0)} px in ${steps} steps`); assert.ok(Math.hypot(p.turned.x, p.turned.y) > 0.05, 'the view turns'); assert.equal(p.walked.most, 0);
    }
  }
});

test('a short tap attacks once, anywhere on the right and on an animal at the left, also with a trembling finger', () => {
  const random = rng(5);
  for (const screen of SCREENS) for (const fights of [false, true]) {
    const p = phone(screen, { fights }), [w, h] = screen, tremble = ([x, y]) => [[x, y], [x + 8 * (random() - 0.5), y + 8 * (random() - 0.5)], [x + 6 * (random() - 0.5), y + 6 * (random() - 0.5)]];
    for (let i = 0; i < SOME; i++) {
      p.wait(30 + random() * 600); p.clear();
      p.finger(tremble([w * (0.52 + 0.4 * random()), h * (0.1 + 0.8 * random())]), 20 + random() * 200);
      assert.deepEqual(p.pressed, ['attack']); assert.ok(Math.hypot(p.turned.x, p.turned.y) < 0.03);
    }
    // Where the boar is, seen from the eyes: about 1.2 m to the left, 5 m ahead.
    const half = Math.tan(35 * Math.PI / 180), spot = [w / 2 - 1.2 / 5 / half * h / 2, h / 2 + 1.1 / 5 / half * h / 2];
    assert.ok(spot[0] < w / 2);
    p.clear(); p.wait(600); p.finger(tremble(spot), 90); assert.deepEqual(p.pressed, ['attack'], 'on the boar');
    p.clear(); p.wait(600); p.finger([[w * 0.2, h * 0.2]], 90); assert.deepEqual(p.pressed, [], 'not on the open view at the left, where you walk');
    // Without the knife there is nothing to attack with.
    p.core.state.hands.right = null; p.clear(); p.finger([[w * 0.8, h * 0.5]], 90); assert.deepEqual(p.pressed, []);
  }
});

test('a double tap on what your left hand holds opens its menu, and never moves you, dodges or attacks', () => {
  const random = rng(6);
  for (const screen of SCREENS) for (const fights of [false, true]) {
    const p = phone(screen, { holds: { kind: 'food', of: 'coconut' }, fights }), [w, h] = screen, half = Math.tan(35 * Math.PI / 180), hand = [w / 2 - 0.118 / 0.47 / half * h / 2, h / 2 + 0.285 / 0.47 / half * h / 2];
    for (let i = 0; i < SOME; i++) {
      p.wait(900); p.clear();
      const spot = () => { const r = 62 * random(), a = random() * 6.283; return [Math.max(20, hand[0] + Math.cos(a) * r), Math.min(h - 2, hand[1] + Math.sin(a) * r)]; };
      for (let k = 0; k < 2; k++) { const [x, y] = spot(); p.finger([[x, y], [x + 16 * (random() - 0.5), y + 16 * (random() - 0.5)]], 25 + random() * 200); p.wait(30 + random() * 130); }
      assert.equal(p.menus.length, 1, `opens, ${i}`); assert.deepEqual(p.pressed, []); assert.equal(p.walked.most, 0, 'nobody walks');
      // One tap there does nothing at all.
      p.wait(900); p.clear(); p.finger([spot()], 80); assert.deepEqual([p.menus.length, p.pressed.length, p.walked.most], [0, 0, 0]);
      // A drag that begins there walks, and a flick dodges.
      p.wait(900); p.clear(); const [x, y] = spot(); p.finger([[x, y], [x, y - 20], [x, y - 40], [x, y - 60]], 400); assert.ok(p.walked.most > 0.9 && !p.menus.length && !p.pressed.length, 'dragging walks');
      p.wait(900); p.clear(); p.finger([[x, y], [x + 40, y], [x + 80, y]], 60); assert.deepEqual(p.pressed, ['dodge']);
    }
    // With an empty hand there is no menu.
    p.core.state.hands.left = null; p.wait(900); p.clear();
    for (let k = 0; k < 2; k++) { p.finger([hand], 60); p.wait(60); }
    assert.equal(p.menus.length, 0);
  }
});
