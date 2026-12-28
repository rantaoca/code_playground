import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { Core, newState } from '../src/core.js';
import { FigureShape } from '../src/look/figures.js';
import hands from '../src/player/hands.js';
import { newMoves } from '../src/player/moves.js';
import { addThing } from '../src/survive/shapes.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const strokesOf = (mesh) => Float32Array.from(mesh.geometry.getAttribute('place').data.array, THREE.DataUtils.fromHalfFloat);

// How far the nearest of these points (x, y, z, one after the other) is from the skin of a rounded stick along -z, once the matrix has
// put them where it is. In plain numbers, since this is asked a few hundred million times.
const points = (discs) => Float64Array.from(discs.flatMap(({ at }) => [at.x, at.y, at.z]));
function nearest(list, e, long, from, to, least) {
  for (let i = 0; i < list.length; i += 3) {
    const a = list[i], b = list[i + 1], c = list[i + 2], x = e[0] * a + e[4] * b + e[8] * c + e[12], y = e[1] * a + e[5] * b + e[9] * c + e[13], z = e[2] * a + e[6] * b + e[10] * c + e[14], t = Math.min(1, Math.max(0, -z / long)), off = z + t * long, wide = from + (to - from) * t, reach = least + wide, far = x * x + y * y + off * off;
    if (reach < 0 || far < reach * reach) least = Math.min(least, Math.sqrt(far) - wide);
  }
  return least;
}

// The real hands, without a screen. wide is the shape of the screen, which decides where the hands are held.
function hold(wide) {
  const files = { ...Object.fromEntries(['tuning.json', 'data/foods.json', 'data/things.json'].map((path) => [path, JSON.parse(read(path))])), ...Object.fromEntries(['star', 'figure.vert', 'figure.frag'].map((name) => [`src/look/shaders/${name}.glsl`, read(`src/look/shaders/${name}.glsl`)])) };
  const core = new Core({ files, state: newState('x'), onError: (e) => { throw e; } }), { state, shared } = core;
  Object.assign(shared, { camera: new THREE.PerspectiveCamera(wide < 1 ? 70 : 60, wide, 0.05, 1200), world: new THREE.Scene(), figures: new THREE.Scene(), scene: { island: { sun: { x: 0.5, y: 0.7, z: 0.5 }, knife: { yaw: 0 } } }, stillness: false });
  state.player = { x: 0, z: 0, yaw: 0, pitch: 0, speed: 0, pace: 0, stride: 0, dodge: null, ...newMoves() };
  state.things.knife = { x: 0, y: 0, z: 0, taken: true }; state.hands.right = 'knife'; state.mode = 'play';
  const live = hands.start(core), [hand, knife] = shared.figures.children.map((mesh) => {
    const array = strokesOf(mesh), discs = [];
    for (let i = 0; i < array.length; i += 16) discs.push({ at: new THREE.Vector3(array[i], array[i + 1], array[i + 2]), r: array[i + 3], bone: array[i + 7], limb: array[i + 15] });
    return { discs, bones: mesh.material.uniforms.bones.value, limbs: mesh.material.uniforms.limbs.value.image.data };
  });
  // The three bones of the right thumb, as rounded sticks, in metres.
  const thumb = [2, 3, 4].flatMap((bone) => [...new Set(hand.discs.filter((d) => d.bone === bone).map((d) => d.limb))].slice(0, 1).map((limb) => { const l = hand.limbs.subarray(limb * 16, limb * 16 + 16); return { bone, long: l[7], from: l[3], to: l[12] }; }));
  assert.equal(thumb.length, 3); assert.ok(thumb.every((t) => t.long > 0.015 && t.from > 0.007));
  const blade = knife.discs.filter((d) => d.at.y > 0.062), grip = knife.discs.filter((d) => d.at.y <= 0.062), v = new THREE.Vector3(), back = new THREE.Matrix4();
  // How far the nearest of these discs is from the skin of the thumb. Below 0 is inside.
  const flat = new Map([blade, grip].map((discs) => [discs, points(discs)]));
  const gap = (discs) => {
    let least = 1;
    for (const { bone, long, from, to } of thumb) least = nearest(flat.get(discs), back.copy(hand.bones[bone]).invert().multiply(knife.bones[0]).elements, long, from, to, least);
    return least * 1000;
  };
  const run = (seconds, each) => { let worst = 99, off = -99; for (let t = 0; t < seconds; t += 1 / 60) { each?.(t); state.clock += 1 / 60; live.frame(1 / 60, 0.5); shared.camera.updateMatrixWorld(); worst = Math.min(worst, gap(blade)); off = Math.max(off, gap(grip)); } return { worst, off }; };
  run(1);
  return { core, p: state.player, run, hand, live, knife, blade };
}

test('the blade never touches the thumb, and the thumb stays on the handle, in everything the hand does', () => {
  const found = {}, note = (name, { worst, off }) => { found[name] = [Math.min(worst, found[name]?.[0] ?? 99), Math.max(off, found[name]?.[1] ?? -99)]; };
  for (const wide of [390 / 844, 844 / 390, 1.6]) {
    const { core, p, run } = hold(wide), { length, hit } = core.tuning.moves.swing;
    note('at rest', run(1));
    p.pace = 5; note('walking', run(1.5, () => { p.stride += 5 / 60; })); p.pace = 0;
    note('turning', run(1.5, (t) => { p.yaw += 0.09 * Math.sin(t * 5); p.pitch = 0.5 * Math.sin(t * 7); })); p.pitch = 0;
    note('dodging', run(0.6, (t) => { p.dodge = t < 0.28 ? { t } : null; }));
    for (let i = 0; i < 12; i++) for (const bounced of [false, true]) {
      const w = i / 12 * Math.PI * 2;
      note(bounced ? 'attack that bounces off' : 'attack', run(0.9, (t) => { p.attack = t < length ? { t, x: Math.cos(w), y: Math.sin(w), n: 0, struck: t > hit, bounced: bounced && t > hit } : null; }));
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

// Everything the left hand can hold, now and later: whatever stands in the data files.
const foods = JSON.parse(read('data/foods.json')), things = JSON.parse(read('data/things.json'));
const HOLDS = [...Object.keys(foods).flatMap((of) => ['food', 'bait'].map((kind) => ({ kind, of }))), ...Object.keys(things).filter((kind) => kind !== 'bait' && !things[kind].sheet).map((kind) => ({ kind, of: 'boar' }))]; // sheets have their own test below

test('nothing you hold cuts into your fingers, and none of it floats', () => {
  const lines = [], whole = new Map();
  for (const thing of HOLDS) for (const wide of [390 / 844, 1.6]) {
    const { core, run, hand, live, blade, knife } = hold(wide), name = thing.kind === 'food' ? thing.of : `${thing.of} ${thing.kind}`, food = foods[thing.of];
    core.state.hands.left = thing; run(1);
    const { figure } = (live.parts.made.get(`${thing.kind}/${thing.of}`) ?? live.parts.made.get(thing.kind)), array = strokesOf(figure.object), discs = [], bones = figure.bones;
    for (let i = 0; i < array.length; i += 16) discs.push({ at: new THREE.Vector3(array[i], array[i + 1], array[i + 2]), bone: array[i + 7] });
    // Every bone of the left hand's fingers as a rounded stick, and its palm as a flat one.
    const sticks = Array.from({ length: 15 }, (_, i) => i + 19).map((bone) => { const l = hand.limbs.subarray(hand.discs.find((d) => d.bone === bone).limb * 16); return { bone, finger: Math.floor((bone - 19) / 3), long: l[7], from: l[3], to: l[12] }; });
    // How far these points are from the skin of each finger, thumb first. Below 0 is inside. Then the palm.
    const byBone = new Map(), sorted = (list) => { if (!byBone.has(list)) byBone.set(list, [...new Set(list.map((one) => one.bone))].map((bone) => ({ bone, points: points(list.filter((one) => one.bone === bone)) }))); return byBone.get(list); }, turned = new THREE.Matrix4();
    const gaps = (list, matrix) => {
      const least = [1, 1, 1, 1, 1, 1], mine = matrix ? [{ bone: 0, points: whole.get(list) ?? whole.set(list, points(list)).get(list) }] : sorted(list);
      for (const part of mine) {
        const m = matrix ?? bones[part.bone];
        if (!m.elements[0] && !m.elements[1] && !m.elements[2]) continue; // this part is hidden
        for (const { bone, finger, long, from, to } of sticks) least[finger] = nearest(part.points, turned.copy(hand.bones[bone]).invert().multiply(m).elements, long, from, to, least[finger]);
        const e = turned.copy(hand.bones[18]).invert().multiply(m).elements;
        for (let i = 0; i < part.points.length; i += 3) {
          const [a, b, c] = [part.points[i], part.points[i + 1], part.points[i + 2]], x = e[0] * a + e[4] * b + e[8] * c + e[12], y = e[1] * a + e[5] * b + e[9] * c + e[13], z = e[2] * a + e[6] * b + e[10] * c + e[14];
          if (z > -0.012 || z < -0.07 || Math.abs(x) > 0.026) continue;
          const r = 0.0335 + 0.008 * (-0.012 - z) / 0.058;
          least[5] = Math.min(least[5], -0.42 * Math.sqrt(r * r - x * x) - y);
        }
      }
      return least.map((g) => g * 1000);
    };
    const still = gaps(discs), deep = Math.min(...still), touching = still.filter((g) => g < 2.5).length;
    lines.push(`${name} ${still.map((g) => g.toFixed(1)).join(' ')}`);
    assert.ok(deep > -3, `${name}: ${deep.toFixed(1)} mm inside your hand (${still.map((g) => g.toFixed(1))})`);
    assert.ok(touching >= (thing.kind === 'bait' ? 1 : food?.hold.way === 'hang' ? 2 : 3), `${name}: only ${touching} fingers touch it (${still.map((g) => g.toFixed(1))})`);
    if (thing.kind !== 'food') continue;
    // Eating it and cutting it up: neither the blade nor the thing goes into a finger on the way.
    for (const [what, long] of [['eat', food.eat.long], ['cut', core.tuning.survive.cut.long]]) {
      // What you wind up goes into your fist, so it only has to fit again once it is rolled up and your fingers have opened around it.
      const wound = what === 'eat' ? food.eat.moves.find(([move]) => move === 'roll')?.[1] ?? 0 : 0;
      let blades = 99, whole = still, when = 0;
      core.shared.doing = { what, t: 0, long, step: 0, thing };
      run(long, (t) => {
        core.shared.doing.t = t; if (what === 'cut' && t > core.tuning.survive.cut.done) core.shared.doing.made = true;
        const near = Math.min(...gaps(blade, knife.bones[0])); if (near < blades) { blades = near; when = t; }
        if (!wound || t > wound + 0.15) whole = gaps(discs).map((g, i) => Math.min(g, whole[i]));
      });
      core.shared.doing = null; run(0.5);
      lines.push(`${what} ${name}: blade ${blades.toFixed(1)} at ${when.toFixed(2)} s, the thing ${whole.map((g) => g.toFixed(1)).join(' ')}`);
      assert.ok(blades > 1.5, `${what} ${name}: the blade comes within ${blades.toFixed(1)} mm of a finger after ${when.toFixed(2)} s`);
      assert.ok(Math.min(...whole) > -3, `${what} ${name}: ${Math.min(...whole).toFixed(1)} mm inside your hand (${whole.map((g) => g.toFixed(1))})`);
    }
  }
  console.log(`# from what you hold to thumb, four fingers and palm, in mm: ${lines.join(' | ')}`);
});

// Which parts of the picture these discs and the ink around them cover (see Ink in figures.js), as a grid with this many rows.
const v = new THREE.Vector3();
function covered({ discs, bones }, { fov, aspect }, rows) {
  const across = Math.round(rows * aspect), grid = new Uint8Array(rows * across), high = Math.tan(fov * Math.PI / 360), k = rows / 2 / high, ink = Math.max(rows, across) * 0.0016;
  for (const { at, r, bone } of discs) {
    v.copy(at).applyMatrix4(bones[bone]);
    if (v.z > -0.05) continue;
    const x = across / 2 - v.x / v.z * k, y = rows / 2 - v.y / v.z * k, wide = r / -v.z * k + ink;
    for (let i = Math.max(0, Math.ceil(x - wide)); i <= Math.min(across - 1, x + wide); i++) for (let j = Math.max(0, Math.ceil(y - wide)); j <= Math.min(rows - 1, y + wide); j++) if (Math.hypot(i - x, j - y) <= wide) grid[j * across + i] = 1;
  }
  return { grid, across };
}
// How many parts of the grid are empty but shut in on all sides. Less than 2 by 2 is only the grain of the grid, in a narrow corner.
function holes({ grid, across }) {
  const rows = grid.length / across, open = grid.slice(), todo = [];
  const go = (i, j) => { if (i >= 0 && j >= 0 && i < across && j < rows && !open[j * across + i]) { open[j * across + i] = 1; todo.push([i, j]); } };
  for (let i = 0; i < across; i++) { go(i, 0); go(i, rows - 1); }
  for (let j = 0; j < rows; j++) { go(0, j); go(across - 1, j); }
  while (todo.length) { const [i, j] = todo.pop(); for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) go(i + x, j + y); }
  return open.reduce((n, cell, i) => n + (cell || open[i + 1] || open[i + across] || open[i + across + 1] ? 0 : 1), 0);
}

test('two hands scoop up water without cutting into each other, and nothing shows between them', () => {
  const lines = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3(), back = [new THREE.Matrix4(), new THREE.Matrix4()];
  for (const wide of [390 / 844, 844 / 390, 1.6]) for (const thing of [null, { kind: 'leather', of: 'boar' }]) {
    const { core, run, hand, live } = hold(wide), { shared, state } = core, { drink } = core.tuning.survive, { bones } = hand, name = `${wide.toFixed(1)}${thing ? ', one hand full' : ''}`;
    state.hands.left = thing; run(1);
    // Every bone of the fingers as a rounded stick, and points on the skin of every finger.
    const sticks = [2, 19].map((first) => Array.from({ length: 15 }, (_, i) => first + i).map((bone) => { const l = hand.limbs.subarray(hand.discs.find((one) => one.bone === bone).limb * 16); return { bone, long: l[7], from: l[3], to: l[12] }; }));
    const palm = [1, 18].map((bone) => { const l = hand.limbs.subarray(hand.discs.find((one) => one.bone === bone).limb * 16); return { a: new THREE.Vector3(l[0], l[1], l[2]), from: l[3], axis: new THREE.Vector3(l[4], l[5], l[6]), long: l[7], up: new THREE.Vector3(l[8], l[9], l[10]), flat: l[11], to: l[12] }; });
    const skin = [2, 19].map((first) => hand.discs.filter((one, i) => one.bone >= first && one.bone < first + 15 && i % 5 === 0));
    const measure = () => {
      let fingers = 1, palms = 1;
      for (const one of sticks[0]) for (const other of sticks[1]) {
        a.set(0, 0, 0).applyMatrix4(bones[one.bone]); b.set(0, 0, -one.long).applyMatrix4(bones[one.bone]).sub(a); c.set(0, 0, 0).applyMatrix4(bones[other.bone]); d.set(0, 0, -other.long).applyMatrix4(bones[other.bone]).sub(c); const l = d.lengthSq();
        for (let i = 0; i <= 6; i++) {
          const k = i / 6, x = a.x + b.x * k - c.x, y = a.y + b.y * k - c.y, z = a.z + b.z * k - c.z, t = Math.min(1, Math.max(0, (x * d.x + y * d.y + z * d.z) / l)), u = x - d.x * t, v = y - d.y * t, w = z - d.z * t;
          fingers = Math.min(fingers, Math.sqrt(u * u + v * v + w * w) - (one.from + (one.to - one.from) * k) - (other.from + (other.to - other.from) * t));
        }
      }
      // The palm is a flat round limb: how far a point is from its axis, along it, and up from its flat side.
      for (const mine of [0, 1]) back[mine].copy(bones[mine ? 1 : 18]).invert();
      for (const mine of [0, 1]) for (const { at, bone } of skin[mine]) {
        const p = palm[mine ? 0 : 1];
        v.copy(at).applyMatrix4(bones[bone]).applyMatrix4(back[mine]).sub(p.a);
        const s = v.dot(p.axis), t = Math.min(1, Math.max(0, s / p.long)), end = s - t * p.long, up = v.dot(p.up), side = Math.sqrt(Math.max(0, v.lengthSq() - s * s - up * up)), far = Math.hypot(side, up / p.flat, end);
        palms = Math.min(palms, (far - p.from - (p.to - p.from) * t) * far / Math.hypot(side, up / p.flat ** 2, end));
      }
      return [fingers * 1000, palms * 1000];
    };
    let fingers = 99, palms = 99, when = 0, shut = 0, frame = 0;
    shared.doing = { what: 'drink', t: 0, long: drink.long, step: 0 };
    run(drink.long + 0.5, (t) => {
      if (t > drink.long) shared.doing = null; else shared.doing.t = t;
      const [f, p] = measure();
      if (Math.min(f, p) < Math.min(fingers, palms)) when = t;
      fingers = Math.min(fingers, f); palms = Math.min(palms, p);
      // Once they have met, no ground shows through between them.
      if (!thing && f < 1.5 && frame++ % 3 === 0) shut = Math.max(shut, holes(covered(hand, shared.camera, 420)));
      // Between scooping it up and drinking it, there is water in your hands, and they touch.
      if (drink.cups.some((cup, i) => t > cup + 0.05 && t < drink.sips[i])) { assert.ok(live.parts.water.object.visible, `${name}: no water after ${t.toFixed(2)} s`); assert.ok(thing || f < 1.5, `${name}: a gap of ${f.toFixed(1)} mm after ${t.toFixed(2)} s`); }
    });
    lines.push(`${name}: ${fingers.toFixed(1)} and ${palms.toFixed(1)}, holes ${shut}`);
    assert.ok(fingers > -1, `${name}: two fingers cut ${-fingers.toFixed(1)} mm into each other after ${when.toFixed(2)} s`);
    assert.ok(palms > -1, `${name}: a finger is ${-palms.toFixed(1)} mm inside the other palm after ${when.toFixed(2)} s`);
    assert.equal(shut, 0, `${name}: you can see through between your hands`);
  }
  console.log(`# drinking, from the fingers of one hand to the fingers and the palm of the other, in mm: ${lines.join(' | ')}`);
});

test('your right wrist bends no further than a real one while you eat and cut, and the sleeve stays small', () => {
  const lines = [], a = new THREE.Vector3(), b = new THREE.Vector3();
  for (const wide of [390 / 844, 844 / 390, 1.6]) for (const [of, food] of Object.entries(foods)) for (const what of ['eat', 'cut']) {
    const { core, run, hand } = hold(wide), { shared, state } = core, { cut } = core.tuning.survive, long = what === 'eat' ? food.eat.long : cut.long, sleeve = { bones: hand.bones, discs: hand.discs.filter((one) => one.bone === 0) }, thing = { kind: 'food', of };
    state.hands.left = thing; run(1);
    let most = 0, share = 0, when = 0, frame = 0;
    shared.doing = { what, t: 0, long, step: 0, thing };
    run(long + 0.5, (t) => {
      if (t > long) shared.doing = null; else { shared.doing.t = t; if (what === 'cut' && t > cut.done) shared.doing.made = true; }
      const bend = a.setFromMatrixColumn(hand.bones[0], 2).angleTo(b.setFromMatrixColumn(hand.bones[1], 2)) * 180 / Math.PI;
      if (bend > most) { most = bend; when = t; }
      if (frame++ % 4 === 0) { const { grid } = covered(sleeve, shared.camera, 150); share = Math.max(share, grid.reduce((n, cell) => n + cell, 0) / grid.length); }
    });
    lines.push(`${what} ${of} at ${wide.toFixed(1)}: ${most.toFixed(0)}°, ${(share * 100).toFixed(1)}%`);
    assert.ok(most < 35, `${what} ${of}: your wrist bends ${most.toFixed(0)}° after ${when.toFixed(2)} s`);
    assert.ok(share < 0.07, `${what} ${of}: your sleeve covers ${(share * 100).toFixed(1)}% of the picture`);
  }
  console.log(`# how far the right wrist bends, and how much of the picture its sleeve covers: ${lines.join(' | ')}`);
});

test('no food has a colour near the orange that warns you', () => {
  for (const [name, { colours }] of [...Object.entries(foods), ...Object.entries(things)]) for (const [part, hex] of Object.entries(colours ?? {})) {
    const c = new THREE.Color(hex).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace), off = Math.abs(((c.h * 360 - 21 + 540) % 360) - 180);
    assert.ok(off > 25 || c.s < 0.6 || c.l < 0.2 || c.l > 0.85, `${name}, ${part}: ${hex} is close to #ea580c`);
  }
});

test('things are cheap to draw: a coconut once had more discs than ten boars', () => {
  const foods = JSON.parse(read('data/foods.json')), kinds = JSON.parse(read('data/things.json')), list = [...Object.values(foods).flatMap((food) => [food, { ...food, shape: food.bait }]), ...Object.values(kinds).filter((kind) => kind.shape)];
  for (const { name, shape, colours } of list) {
    const discs = (fine) => addThing(new FigureShape(), 0, shape, colours, fine).discs.length / 16;
    assert.ok(discs(1) < 4000, `${name} in the hand: ${discs(1)} discs`); assert.ok(discs(0.55) < 2000, `${name} on the ground: ${discs(0.55)} discs`);
  }
  const one = addThing(new FigureShape(), 0, foods.coconut.shape, foods.coconut.colours), n = one.discs.length, limbs = one.limbs.length / 16, all = one.repeat(3).packed(), at = (i) => THREE.DataUtils.fromHalfFloat(all.discs[i]);
  assert.equal(all.discs.length, 3 * n); assert.equal(all.limbs.length, 3 * 16 * limbs);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const want = i % 16 === 7 ? k : i % 16 === 15 && one.discs[i] >= 0 ? one.discs[i] + k * limbs : one.discs[i]; if (Math.abs(at(k * n + i) - want) > 0.0005 * Math.max(1, 2 * Math.abs(want))) assert.fail(`disc ${i} of copy ${k}: ${at(k * n + i)} instead of ${want}`); }
});

// Making the map, holding it up and cutting a letter into it, with the real lines of a real map.
const { cutAt, makeChart } = await import('../src/quest/chart.js'), { bend, insideHide } = await import('../src/quest/hide.js'), { island } = await import('./life.mjs');
test('a sheet, blank or scored, low or raised, lies between thumb and fingers, the knife follows its lines, and nothing cuts into anything', () => {
  const chart = makeChart(island('hands')), lines = [], lows = [], v = new THREE.Vector3(), w = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), unsheet = new THREE.Matrix4(), notch = chart.crosses[0].notch;
  for (const wide of [390 / 844, 844 / 390, 1.6]) {
    const { core, run, hand, knife, live } = hold(wide), { shared, state } = core, { score, engrave } = core.tuning.quest; shared.chart = chart;
    // Points on the skin of a hand, its fingers and its palm, each with its radius.
    const skin = (first) => hand.discs.filter((d, i) => d.bone >= first + 1 && d.bone < first + 17 && i % 3 === 0), left = skin(17), right = skin(0), sleeve = (bone) => ({ bones: hand.bones, discs: hand.discs.filter((one) => one.bone === bone) });
    const bends = (first) => a.setFromMatrixColumn(hand.bones[first], 2).angleTo(b.setFromMatrixColumn(hand.bones[first + 1], 2)) * 180 / Math.PI, top = new THREE.Vector3(0, 0.236, 0);
    let through = -99, thumbUp = 0, shut = -9, clear = 99, grip = [99, 99], over = 99, off = 0, leftBend = 0, rightBend = 0, share = 0, hidden = 0;
    const measure = (cutting) => {
      if (!shared.sheet) return;
      unsheet.copy(shared.sheet).invert(); const near = [99, 99, 99, 99, 99];
      for (const d of left) {
        v.copy(d.at).applyMatrix4(hand.bones[d.bone]).applyMatrix4(unsheet);
        if (insideHide(v.x, v.y) < 0.001) continue;
        v.z -= bend(v.x, v.y, shared.sheetLow);
        const finger = Math.floor((d.bone - 19) / 3), front = d.bone >= 19 && finger === 0; // the thumb is in front, all else behind
        through = Math.max(through, (front ? -v.z : v.z) * 1000); if (front) thumbUp = Math.max(thumbUp, insideHide(v.x, v.y) * 1000); if (d.bone >= 19) near[finger] = Math.min(near[finger], Math.abs(v.z) * 1000);
      }
      grip = [Math.min(grip[0], near[0]), Math.min(grip[1], Math.max(...near.slice(1, 4)))];
      leftBend = Math.max(leftBend, bends(17));
      // The knife stays clear of the sheet on one side of it, except where it cuts.
      if (!shared.doing) for (const d of knife.discs) { v.copy(d.at).applyMatrix4(knife.bones[0]).applyMatrix4(unsheet); if (insideHide(v.x, v.y) > 0) clear = Math.min(clear, Math.abs(v.z - bend(v.x, v.y, shared.sheetLow)) * 1000); }
      if (!cutting) return;
      for (const d of right) { v.copy(d.at).applyMatrix4(hand.bones[d.bone]).applyMatrix4(unsheet); if (insideHide(v.x, v.y) > 0) over = Math.min(over, v.z * 1000); }
      const { share: k } = shared.doing; if (k > 0.03 && k < 1) { chart.tip(shared.chartLines, k, w); v.copy(top).applyMatrix4(knife.bones[0]).applyMatrix4(unsheet); off = Math.max(off, Math.hypot(v.x - w.x, v.y - w.y) * 1000); if (w.up === 0) hidden = Math.max(hidden, Math.abs(v.z) * 1000); }
      rightBend = Math.max(rightBend, bends(0));
      const { grid } = covered(sleeve(0), shared.camera, 120); share = Math.max(share, grid.reduce((n, cell) => n + cell, 0) / grid.length);
    };
    const work = (what, tuning, key, thing) => {
      shared.chartLines = chart.lines([], key); state.hands.left = thing; run(0.6); shared.doing = { what, t: 0, long: tuning.long, step: 0, share: 0, thing };
      run(tuning.long, (t) => { Object.assign(shared.doing, { t, share: cutAt(t, tuning) }); if (t > tuning.done) { shared.doing.made = true; state.hands.left = { kind: 'map', of: '' }; shared.raised = true; } if (t > 0.45) measure(!shared.doing.made); });
      shared.doing = null; run(0.8, () => measure(false));
    };
    work('score', score, 'land', { kind: 'leather', of: 'boar' }); work('engrave', engrave, notch, { kind: 'map', of: '' });
    state.player.pace = 5; run(1.2, () => { state.player.stride += 5 / 60; state.player.yaw += 0.03; measure(false); }); assert.ok(shared.sheet);
    const cover = covered({ bones: hand.bones, discs: hand.discs.filter((d) => d.bone === 17) }, shared.camera, 150), sleeveLeft = cover.grid.reduce((n, cell) => n + cell, 0) / cover.grid.length;
    // All of the map is in the picture while you read it: the coast, every X and every letter.
    { const { camera } = shared, view = camera.projectionMatrix.clone().multiply(camera.matrixWorld.clone().invert()); for (const { points } of chart.lines([notch], null)) for (const [x, y] of points) { v.set(x, y, 0).applyMatrix4(shared.sheet).applyMatrix4(view); shut = Math.max(shut, Math.abs(v.x), Math.abs(v.y)); } }
    // Carried low, and on its way up and down, as a map and as leather.
    const middle = new THREE.Vector3(); let jump = 0, last = null;
    const watch = () => { measure(false); middle.setFromMatrixPosition(shared.sheet); if (last) jump = Math.max(jump, middle.distanceTo(last) * 1000); (last ??= new THREE.Vector3()).copy(middle); };
    state.player.pace = 0; state.player.yaw = 0; run(0.5);
    for (const [kind, raised] of [['map', false], ['leather', false], ['map', true], ['map', false]]) { state.hands.left = { kind, of: '' }; shared.raised = raised; run(1, watch); assert.equal(shared.sheetLow, raised ? 0 : 1); }
    assert.ok(jump < 45, `the sheet jumps ${jump.toFixed(0)} mm`);
    // Low, it leaves the way in front of you free.
    shared.sheetLow = 1; const shade = new Set(); let high = -9;
    for (let x = -0.11; x < 0.115; x += 0.004) for (let y = -0.13; y < 0.135; y += 0.004) { v.set(x, y, bend(x, y, 1)).applyMatrix4(shared.sheet).applyMatrix4(shared.camera.matrixWorldInverse.copy(shared.camera.matrixWorld).invert()).applyMatrix4(shared.camera.projectionMatrix); high = Math.max(high, v.y); shade.add(`${Math.round(v.x * 25)},${Math.round(v.y * 25)}`); }
    const covers = [...shade].filter((one) => one.split(',').every((k) => Math.abs(Number(k)) <= 25)).length / 51 ** 2;
    lows.push(`${wide.toFixed(1)}: up to ${((high + 1) * 50).toFixed(0)}% of the height, ${(covers * 100).toFixed(0)}% of the picture`);
    assert.ok(high < -0.08 && covers < 0.14, `${wide}: the low sheet reaches ${high.toFixed(2)} and covers ${covers.toFixed(2)}`);
    lines.push(`${wide.toFixed(1)}: ${through.toFixed(1)} mm through the sheet, the thumb ${thumbUp.toFixed(0)} mm onto it, lines up to ${shut.toFixed(2)} of the picture, thumb ${grip[0].toFixed(1)} and fingers ${grip[1].toFixed(1)} mm from it, wrists ${leftBend.toFixed(0)}° and ${rightBend.toFixed(0)}°, right hand ${over.toFixed(0)} mm above it, knife ${off.toFixed(1)} mm beside and ${hidden.toFixed(1)} mm off the line, sleeves ${(sleeveLeft * 100).toFixed(1)}% and ${(share * 100).toFixed(1)}%`);
    assert.ok(through < 0.2, `${wide}: a finger goes ${through.toFixed(1)} mm through the map`); assert.ok(thumbUp < 24, `${wide}: the thumb covers ${thumbUp.toFixed(0)} mm of the map`); assert.ok(shut < 0.97, `${wide}: the map reaches ${shut.toFixed(2)} of the way to the edge of the picture`); assert.ok(Math.max(...grip) < 3, `${wide}: it isn't held: ${grip}`);
    assert.ok(clear > 2, `${wide}: the knife comes within ${clear.toFixed(1)} mm of the sheet`);
    assert.ok(leftBend < 38 && rightBend < 35, `${wide}: wrists bend ${leftBend.toFixed(0)}° and ${rightBend.toFixed(0)}°`); assert.ok(over > 4, `${wide}: your right hand is ${over.toFixed(1)} mm above the map`);
    assert.ok(off < 14 && hidden < 6, `${wide}: the knife is ${off.toFixed(1)} mm from the line`); assert.ok(share < 0.07 && sleeveLeft < 0.07, `${wide}: sleeves cover ${share} and ${sleeveLeft}`);
  }
  console.log(`# the open map, by shape of screen: ${lines.join(' | ')}\n# carried low: ${lows.join(' | ')}`);
});

test('every line of every map lies on the leather, clear of its torn edge', () => {
  let least = 1;
  for (let n = 0; n < 40; n++) { const chart = makeChart(island(`edge ${n}`)); for (const { what, points } of chart.lines([], 'land')) for (const [x, y] of points) { const gap = insideHide(x, y); least = Math.min(least, gap); assert.ok(gap > 0.002, `island ${n}: the ${what} at ${x.toFixed(3)}, ${y.toFixed(3)} is ${(gap * 1000).toFixed(1)} mm inside`); } }
  // So do the four letters of the finished game.
  for (let k = 0; k < 4; k++) for (const x of [-0.015, 0.015]) for (const y of [-0.03, 0.019]) assert.ok(insideHide((k - 1.5) * 0.052 + x, 0.101 + y) > 0.002, `letter ${k + 1}`);
  console.log(`# from the lines of a map to the torn edge: at least ${(least * 1000).toFixed(1)} mm`);
});

// Cutting a letter into the door of the temple: the point of the knife stays right on the line you see being cut.
const { tipOf } = await import('../src/quest/chart.js'), { doorPlan } = await import('../src/quest/door.js');
test('the knife follows each letter in the door, with straight wrists and little sleeve', () => {
  const lines = [], v = new THREE.Vector3(), w = {}, a = new THREE.Vector3(), b = new THREE.Vector3(), unseen = new THREE.Matrix4(), top = new THREE.Vector3(0, 0.236, 0);
  for (const wide of [390 / 844, 844 / 390, 1.6]) for (const sign of 'WARD') {
    const plan = doorPlan(makeChart(island('hands')), [{ notch: 1, letter: sign }]), { core, run, hand, knife } = hold(wide), { shared, state } = core, { etch } = core.tuning.quest; shared.chart = makeChart(island('hands')); shared.chartLines = shared.chart.lines([1], null);
    state.hands.left = { kind: 'map', of: '' }; run(0.6);
    const [slot] = plan.slots, surface = new THREE.Matrix4().multiplyMatrices(shared.camera.matrixWorld, new THREE.Matrix4().makeTranslation(-slot.x, 0.1 - slot.y, -1.03)), cuts = plan.letter(1);
    shared.doing = { what: 'etch', t: 0, long: etch.long, step: 0, share: 0, surface, lines: cuts }; let off = 0, bend = 0, share = 0, jump = 0, when = 0, last = null;
    run(etch.long, (t) => {
      Object.assign(shared.doing, { t, share: cutAt(t, etch) }); if (t > etch.done) shared.doing.made = true;
      v.copy(top).applyMatrix4(knife.bones[0]); if (last && last.distanceTo(v) * 1000 > jump) { jump = last.distanceTo(v) * 1000; when = t; } (last ??= new THREE.Vector3()).copy(v);
      if (t < 0.6) return;
      bend = Math.max(bend, a.setFromMatrixColumn(hand.bones[0], 2).angleTo(b.setFromMatrixColumn(hand.bones[1], 2)) * 180 / Math.PI);
      const { grid } = covered({ bones: hand.bones, discs: hand.discs.filter((one) => one.bone === 0) }, shared.camera, 120); share = Math.max(share, grid.reduce((n, cell) => n + cell, 0) / grid.length);
      const { share: k } = shared.doing; if (k < 0.04 || k >= 1) return;
      // As you see it: both points moved to the stone along your line of sight.
      unseen.copy(shared.camera.matrixWorld).invert(); v.applyMatrix4(unseen); tipOf(cuts, k, w); a.set(w.x, w.y, 0.004 + 0.05 * w.up).applyMatrix4(surface).applyMatrix4(unseen);
      off = Math.max(off, Math.hypot(v.x / v.z - a.x / a.z, v.y / v.z - a.y / a.z) * -a.z * 1000);
    });
    lines.push(`${wide.toFixed(1)} ${sign}: ${off.toFixed(0)} mm, ${bend.toFixed(0)}°, ${(share * 100).toFixed(1)}%`);
    assert.ok(off < 34, `${wide} ${sign}: the knife is ${off.toFixed(0)} mm from where the letter appears`); assert.ok(bend < 38, `${wide} ${sign}: the wrist bends ${bend.toFixed(0)}°`); assert.ok(share < 0.09, `${wide} ${sign}: the sleeve covers ${share.toFixed(3)}`); assert.ok(jump < 70, `${wide} ${sign}: the knife jumps ${jump.toFixed(0)} mm at ${when.toFixed(2)} s`);
  }
  console.log(`# cutting into the door: ${lines.join(', ')}`);
});
