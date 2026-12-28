// What you hold must stay calm on the screen while you walk, at any frame rate: no kink, no jump, never a picture behind.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import hands from '../src/player/hands.js';
import { life, text } from './life.mjs';

const more = Object.fromEntries(['star', 'figure.vert', 'figure.frag'].map((name) => [`src/look/shaders/${name}.glsl`, text(`src/look/shaders/${name}.glsl`)]));
// How long each picture lasts, in steps of 1/120 s.
const PACE = { 'even 60': [2], 'even 30': [4], uneven: [1, 3, 2, 1, 1, 3, 2, 3, 1, 2] }, TALL = 844, LONG = 6;

// Walks, turns, stops and goes on, and notes where a thing is on the screen in each picture, in points of an upright phone.
function walk(pace, held, place, raised = false) {
  const world = life('steady', undefined, more, { story: true }), { core, state, p, input, scene } = world, { shared } = core, { inside, island } = scene, v = new THREE.Vector3();
  Object.assign(shared.painter.uniforms, { mistReach: { value: 0 } }); Object.assign(shared, { camera: new THREE.PerspectiveCamera(70, 390 / 844, 0.05, 1200), world: new THREE.Scene(), figures: new THREE.Scene() });
  core.use(hands); core.use({ name: 'look', order: 90, start: () => ({ frame() { shared.camera.updateMatrixWorld(); } }) });
  state.hands.left = held; state.settings.practised = true; Object.assign(input, { takeTurn: (out) => { const t = steps / 120, spin = t > 1.6 && t < 2.4 ? 1.6 : t > 4.2 && t < 4.6 ? -2.2 : 0; out.x = spin * passed; out.y = 0; return out; } });
  let now = 1000, steps = -1e6, passed = 0;
  const at = (u, w, to, room) => { const a = inside.world(u, w), b = inside.world(...to); Object.assign(p, { ...a, room, y: room ? inside.floorAt(room, a.x, a.z) : island.floor(a.x, a.z), yaw: Math.atan2(a.x - b.x, a.z - b.z) }); };
  if (place === 'steps') { for (const gate of inside.gates) gate.open = true; at(0, 19, [0, 0], 'hall'); } else if (place === 'slope') { const a = island.place(16, 0); Object.assign(p, { x: a.x, z: a.z, y: island.floor(a.x, a.z), yaw: island.yaw }); } else { const a = island.place(-4, -30); Object.assign(p, { x: a.x, z: a.z, y: island.floor(a.x, a.z), yaw: island.yaw + Math.PI / 2 }); }
  const list = [];
  const frame = (n, notes) => {
    now += n * 1000 / 120; steps += n; passed = n / 120; shared.raised = raised; core.frame(now);
    if (!notes) return;
    if (held) v.copy(shared.leftHand); else v.set(0, 0.12, 0).applyMatrix4(shared.figures.children[1].material.uniforms.bones.value[0]);
    v.project(shared.camera); list.push({ t: steps / 120, x: v.x * TALL * 390 / 844 / 2, y: v.y * TALL / 2, eye: shared.camera.position.y });
  };
  for (let i = 0; i < 60; i++) frame(2);
  steps = 0; let far = 0; const from = { x: p.x, z: p.z };
  for (let i = 0; steps < LONG * 120; i++) {
    const t = steps / 120; input.x = 0; input.z = t > 0.3 && (t < 2.6 || t > 3.4) && t < 5.2 ? 1 : 0;
    frame(pace[i % pace.length], true); far = Math.max(far, Math.hypot(p.x - from.x, p.z - from.z));
  }
  // The largest change of its speed on the screen between two pictures, in points per second.
  let kink = 0, eyes = 0, wide = [1e9, -1e9]; for (let i = 2; i < list.length; i++) {
    const [a, b, c] = [list[i - 2], list[i - 1], list[i]], s = (k, l, m) => (m[k] - l[k]) / (m.t - l.t); kink = Math.max(kink, Math.hypot(s('x', b, c) - s('x', a, b), s('y', b, c) - s('y', a, b)));
    eyes = Math.max(eyes, Math.abs(s('eye', b, c) - s('eye', a, b))); wide = [Math.min(wide[0], c.y), Math.max(wide[1], c.y)];
  }
  return { list, kink, eyes, range: wide[1] - wide[0], far };
}

test('what you hold stays calm while you walk, at any frame rate', () => {
  const lines = [], LIMITS = { 'raised map': [60, 8, 3], 'lowered map': [100, 14, 5], coconut: [240, 50, 15], knife: [340, 52, 15] }; // change of speed, way up and down, difference between frame rates
  const where = (list, t) => { const i = Math.max(1, list.findIndex((one) => one.t >= t)), [a, b] = [list[i - 1], list[i]], k = (t - a.t) / (b.t - a.t); return [a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k]; };
  for (const [name, held, raised] of /** @type {[string, any, boolean][]} */ ([['raised map', { kind: 'map', of: '' }, true], ['lowered map', { kind: 'map', of: '' }, false], ['coconut', { kind: 'food', of: 'coconut' }, false], ['knife', null, false]])) for (const place of ['sand', 'slope', 'steps']) {
    const runs = Object.entries(PACE).map(([pace, steps]) => /** @type {[string, ReturnType<typeof walk>]} */ ([pace, walk(steps, held, place, raised)])), [[, first]] = runs, [most, high, differ] = LIMITS[name];
    let apart = 0, when = 0; for (const [, { list }] of runs) for (let t = 0.1; t < LONG - 0.1; t += 0.05) { const [a, b] = [where(first.list, t), where(list, t)]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d > apart) { apart = d; when = t; } }
    lines.push(`${name}, ${place}: ${runs.map(([pace, { kink, range, eyes }]) => `${pace} ${kink.toFixed(0)} (${range.toFixed(0)} pt, eyes ${eyes.toFixed(2)} m/s)`).join(', ')}, at most ${apart.toFixed(1)} pt apart, after ${when.toFixed(1)} s`);
    for (const [pace, { kink, range, eyes, far }] of runs) {
      assert.ok(far > 12, `${place}: walked only ${far.toFixed(0)} m`);
      assert.ok(kink < most, `${name}, ${place}, ${pace}: its speed on the screen jumps by ${kink.toFixed(0)} points per second`);
      assert.ok(range < high, `${name}, ${place}, ${pace}: it moves ${range.toFixed(0)} points up and down`);
      assert.ok(eyes < (pace === 'even 30' ? 1.2 : 1), `${place}, ${pace}: your eyes jump by ${eyes.toFixed(2)} m/s`);
    }
    assert.ok(apart < differ, `${name}, ${place}: ${apart.toFixed(1)} points apart at different frame rates`);
  }
  console.log(`# largest change of speed from one picture to the next, in points per second, and how far it moves up and down:\n# ${lines.join('\n# ')}`);
});
