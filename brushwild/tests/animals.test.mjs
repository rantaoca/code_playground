import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import boar from '../src/animals/behave/boar.js';
import { buildAnimal, describe } from '../src/animals/build.js';
import { ORANGE, toHsl } from '../src/animals/coat.js';
import { makeMover } from '../src/animals/mover.js';
import { rigFor } from '../src/animals/kinds.js';
import { GAITS } from '../src/animals/plans/four-legged.js';
import { DISC } from '../src/animals/skin.js';
import { hashText, rng } from '../src/lib/random.js';
import { makeScene } from '../src/world/scene.js';
import { zonesNow } from './life.mjs';

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const tuning = read('tuning.json'), quest = read('data/quest.json'), zones = zonesNow;
// Every kind of animal has to pass, so new ones are checked too.
const kinds = readdirSync(new URL('../data/animals/', import.meta.url)).filter((f) => f.endsWith('.json')).map((f) => read(`data/animals/${f}`));
const made = new Map(), animal = (kind, seed) => { const key = kind.name + seed; if (!made.has(key)) made.set(key, buildAnimal(kind, seed)); return made.get(key); };
const STEP = 1 / 60;

// The colour of the skin at a disc, as the shader paints it.
const colourAt = ({ coat, traits }, i, discs) => {
  const at = [0, 1, 2].map((k) => Math.max(0, Math.min(coat.size[k] - 1, Math.round((discs[i + k] - coat.from[k]) / coat.step)))), o = (at[0] + coat.size[0] * (at[1] + coat.size[1] * at[2])) * 4;
  let c = traits.coat.colours[0];
  for (let layer = 0; layer < 3; layer++) if (coat.data[o + layer] > 127) c = traits.coat.colours[layer + 1];
  return c;
};

// What a glance from the side takes in: the colour at 60 spots from rump to snout and from belly to back, and the build,
// apart from size.
const glance = (kind, seed) => {
  const a = animal(kind, seed), discs = a.discs[0], spots = Array.from({ length: 60 }, () => ({ far: 1e9, c: null }));
  let low = 1e9, high = -1e9, top = 0, wide = 0;
  for (let i = 0; i < discs.length; i += DISC) { low = Math.min(low, discs[i + 2]); high = Math.max(high, discs[i + 2]); top = Math.max(top, discs[i + 1]); wide = Math.max(wide, Math.abs(discs[i])); }
  for (let i = 0; i < discs.length; i += DISC) {
    if (discs[i + 16] > 1 || discs[i + 4] < 0.2) continue;
    const u = (discs[i + 2] - low) / (high - low) * 12, v = discs[i + 1] / a.tall * 5, col = Math.min(11, Math.floor(u)), row = Math.min(4, Math.floor(v)), spot = spots[col * 5 + row], far = Math.hypot(u - col - 0.5, v - row - 0.5);
    if (far < spot.far) { spot.far = far; spot.c = colourAt(a, i, discs); }
  }
  return { size: a.traits.size, coat: spots.map((s) => s.c), shape: Object.values(a.traits.parts).flatMap((p) => [p.long, p.thick]).concat(high - low, top, wide) };
};
const coatGap = (a, b) => { let sum = 0, n = 0; a.coat.forEach((c, i) => { const d = b.coat[i]; if (c && d) { sum += Math.hypot(c[0] - d[0], c[1] - d[1], c[2] - d[2]); n++; } }); return sum / n; };
const shapeGap = (a, b) => Math.sqrt(a.shape.reduce((s, v, i) => s + (v / b.shape[i] - 1) ** 2, 0) / a.shape.length);

for (const kind of kinds) {
  test(`${kind.name}: the same seed makes the same animal, down to the last disc`, () => {
    const a = buildAnimal(kind, 5), b = buildAnimal(kind, 5);
    assert.deepEqual(a, b);
    for (const discs of a.discs) assert.ok(discs.length > DISC * 100 && discs.every(Number.isFinite), 'every disc has a place');
    assert.ok(a.discs[0].length > a.discs[1].length * 1.7 && a.discs[1].length > a.discs[2].length * 1.7, 'further away it takes far fewer discs');
  });

  // The tests of rules, trails and fights use bodies without skin and coat (tests/life.mjs), which are 30 times quicker to make.
  test(`${kind.name}: a body that isn't drawn has the very same bones, face and traits`, () => {
    for (let seed = 1; seed <= 20; seed++) { const { discs, coat, ...whole } = animal(kind, seed), { discs: none, coat: bare, ...rest } = buildAnimal(kind, seed, { drawn: false }); assert.deepEqual(rest, whole); assert.ok(discs[0].length > none[0].length && coat.data.length > bare.data.length); }
  });

  test(`${kind.name}: 20 seeds make 20 clearly different animals`, () => {
    const list = Array.from({ length: 20 }, (_, i) => glance(kind, i + 1));
    let coat = 1e9, shape = 1e9;
    for (let i = 0; i < 20; i++) for (let j = 0; j < i; j++) {
      const c = coatGap(list[i], list[j]), s = shapeGap(list[i], list[j]), size = Math.abs(Math.log(list[i].size / list[j].size));
      coat = Math.min(coat, c); shape = Math.min(shape, s);
      // Two with much the same colours must differ in size or build.
      assert.ok(c > 0.2 || (c > 0.12 && (size > 0.1 || s > 0.1)), `${i + 1} and ${j + 1} look alike: coat ${c.toFixed(3)}, shape ${s.toFixed(3)}, size ${size.toFixed(2)}`);
      assert.ok(s > 0.03, `${i + 1} and ${j + 1} have the same build`);
    }
    const sizes = list.map((g) => g.size), [small, large] = kind.size;
    assert.ok(Math.min(...sizes) < small + (large - small) * 0.25 && Math.max(...sizes) > small + (large - small) * 0.75, 'small and large ones');
    console.log(`# ${kind.name}: the two most alike differ by ${(coat * 100).toFixed(0)}% in colour, the two most alike in build by ${(shape * 100).toFixed(0)}%. Sizes ${Math.min(...sizes).toFixed(2)} to ${Math.max(...sizes).toFixed(2)}.`);
  });

  // Orange means one thing in this game: an attack is coming.
  test(`${kind.name}: no coat comes near the warning orange`, () => {
    const [orange] = toHsl(ORANGE);
    for (let seed = 0; seed < 600; seed++) {
      const { colours, eye } = describe(kind, seed).coat;
      for (const c of [...colours, eye]) { const [h, s, l] = toHsl(c), far = Math.min(Math.abs(h - orange), 360 - Math.abs(h - orange)); assert.ok(far > 14 || s < 0.45 || l < 0.2 || l > 0.85, `seed ${seed}: hue ${h.toFixed(0)}, ${(s * 100).toFixed(0)}% strong`); }
    }
  });

  const grounds = { flat: () => 0, 'a slope of 20 degrees': (x, z) => 0.32 * x + 0.17 * z, bumps: (x, z) => Math.sin(x * 1.1) * 0.15 + Math.sin(z * 0.9) * 0.15 };
  const { walk, trot, run } = kind.paces, ways = { walk: [walk.speed, 0], trot: [trot.speed, 0], run: [run.speed, 0], 'walk and turn': [walk.speed, 0.8], 'run and turn': [run.speed, 1], 'turn on the spot': [0, 1.6] };
  test(`${kind.name}: feet on the ground stay put, at every size, on every ground, in every gait`, () => {
    let worst = 0, high = 0;
    for (const size of [0.7, 1, 1.5]) for (const [where, ground] of Object.entries(grounds)) for (const [how, [speed, turn]] of Object.entries(ways)) {
      const a = animal(kind, 1 + Math.round(size * 10)), rig = rigFor(a, kind, size), at = { x: 0, z: 0, yaw: 0.3, speed: 0, turn }, last = [], name = `size ${size}, ${where}, ${how}`;
      rig.place(0, 0, 0.3, ground);
      for (let i = 0; i < 480; i++) {
        at.speed += (speed * Math.sqrt(size) - at.speed) * Math.min(1, STEP * 4); at.yaw += turn * STEP;
        at.x -= Math.sin(at.yaw) * at.speed * STEP; at.z -= Math.cos(at.yaw) * at.speed * STEP;
        rig.update(STEP, at, ground);
        rig.legs.forEach((leg, k) => {
          const p = rig.point(leg.first + 3, leg.foot);
          assert.ok(p.every(Number.isFinite), name);
          if (leg.down) { high = Math.max(high, Math.abs(p[1] - ground(p[0], p[2])) / size); if (last[k]) worst = Math.max(worst, Math.hypot(p[0] - last[k][0], p[1] - last[k][1], p[2] - last[k][2]) / size); } else assert.ok(p[1] - ground(p[0], p[2]) > -0.02 * size, `${name}: a foot in the air is in the ground`);
          last[k] = leg.down ? p : null;
        });
      }
    }
    assert.ok(worst < 0.002, `a foot slid ${(worst * 1000).toFixed(1)} mm`);
    assert.ok(high < 0.01, `a foot stood ${(high * 1000).toFixed(1)} mm off the ground`);
    console.log(`# ${kind.name}: a foot on the ground moves ${(worst * 1000).toFixed(2)} mm at most, and stands ${(high * 1000).toFixed(2)} mm off it at most.`);
  });

  if (kind.plan === 'four-legged') test(`${kind.name}: legs move in the right order and bend the right way`, () => {
    for (const [g, speed] of [[0, walk.speed], [1, trot.speed], [2, run.speed]]) {
      const rig = rigFor(animal(kind, 3), kind, 1), at = { x: 0, z: 0, yaw: 0, speed, turn: 0 }, landed = [], was = rig.legs.map(() => true) , bodies = [];
      rig.place(0, 0, 0, () => 0);
      let most = 0, fewest = 4;
      for (let i = 0; i < 600; i++) {
        at.z -= speed * STEP; rig.update(STEP, at, () => 0);
        if (i < 300) continue;
        const down = rig.legs.filter((l) => l.down).length;
        most = Math.max(most, down); fewest = Math.min(fewest, down); bodies.push(rig.at[1]);
        rig.legs.forEach((leg, k) => {
          if (leg.down && !was[k]) landed.push(k);
          was[k] = leg.down;
          // Every joint bends the way it does at rest. Straight is fine, the other way isn't.
          const bends = (points) => [0, 1].map((j) => { const [p, q, r] = points.slice(j, j + 3); return Math.asin(((q[1] - p[1]) * (r[2] - q[2]) - (q[2] - p[2]) * (r[1] - q[1])) / Math.hypot(q[1] - p[1], q[2] - p[2]) / Math.hypot(r[1] - q[1], r[2] - q[2])); });
          const rest = bends(leg.joints), now = bends([0, 1, 2, 3].map((j) => rig.point(leg.first + j, leg.joints[j])));
          now.forEach((v, j) => { assert.ok(v * Math.sign(rest[j]) > -0.02, `${GAITS[g].name}: joint ${j + 1} of a ${leg.front ? 'front' : 'back'} leg bends ${(v * 57.3).toFixed(0)} degrees, at rest ${(rest[j] * 57.3).toFixed(0)}`); });
        });
      }
      const order = landed.join('');
      if (g === 0) { assert.match(order, /(?:3120){4}/, `walk, back left, front left, back right, front right: ${order}`); assert.ok(fewest >= 2, 'a walk always has two feet down'); }
      if (g === 1) { assert.match(order.replace(/30/g, '03').replace(/21/g, '12'), /(?:0312){3}/, `trot: ${order}`); assert.ok(most <= 3); }
      if (g === 2) { assert.match(order, /(?:3210){3}/, `run: ${order}`); assert.equal(fewest, 0, 'a run has a moment in the air'); }
      assert.ok(Math.max(...bodies) - Math.min(...bodies) > 0.015, `${GAITS[g].name}: the body moves up and down`);
    }
  });

  if (!kind.fight) test(`${kind.name}: never fights, and can hide in its shell`, () => {
    assert.ok(Object.values(kind.moves).every((move) => !move.attack));
    const a = animal(kind, 2), rig = rigFor(a, kind, 1), at = { x: 0, z: 0, yaw: 0, speed: 0, turn: 0 }, { head } = rig.index, snout = [0, a.face.mouth[1], a.face.mouth[0]];
    rig.place(0, 0, 0, () => 0); rig.update(STEP, at, () => 0);
    const out = rig.point(head, snout)[2], flippers = () => Math.max(...rig.legs.map((leg) => { const p = rig.point(leg.first + 3, leg.joints[3]); return Math.hypot(p[0], p[2]); })), wide = flippers();
    rig.play('hide'); for (let i = 0; i < 60; i++) { rig.step(STEP); rig.update(STEP, at, () => 0); }
    assert.ok(rig.point(head, snout)[2] - out > 0.4, `its head goes in: ${rig.point(head, snout)[2] - out}`); assert.ok(flippers() < wide * 0.75, `and so do its flippers: ${wide} ${flippers()}`);
    rig.play('peek'); for (let i = 0; i < 260; i++) { rig.step(STEP); rig.update(STEP, at, () => 0); } assert.ok(Math.abs(rig.point(head, snout)[2] - out) < 0.12, 'and out again');
  });
  else test(`${kind.name}: a strike lands exactly when asked, fast, and after a slow wind-up`, () => {
    const attacks = Object.entries(kind.moves).filter(([, move]) => move.attack);
    assert.ok(attacks.length > 0);
    for (const [name] of attacks) for (const [hit, strike, after] of [[0.6, 0.12, 0.4], [1, 0.15, 0.7], [1.73, 0.2, 1.1]]) {
      const a = animal(kind, 2), rig = rigFor(a, kind, 1), at = { x: 0, z: 0, yaw: 0, speed: 0, turn: 0 }, head = rig.index.head, tip = [a.bones[head].at[0], a.bones[head].at[1], a.bones[head].at[2] - 0.35];
      rig.place(0, 0, 0, () => 0);
      for (let i = 0; i < 60; i++) rig.update(STEP, at, () => 0);
      rig.play(name, { hit, strike, after });
      let landed = null, done = null, before = rig.point(head, tip), wind = 0, fast = 0;
      for (let i = 1; i < 600 && !done; i++) {
        const said = rig.step(1 / 120), t = i / 120;
        if (said === 'hit') landed = t;
        if (said === 'done') done = t;
        if (i % 2) continue;
        rig.update(STEP, at, () => 0);
        const p = rig.point(head, tip), speed = Math.hypot(p[0] - before[0], p[1] - before[1], p[2] - before[2]) / STEP;
        if (t < hit - strike - 0.02) wind = Math.max(wind, speed); else if (t < hit + 0.05) fast = Math.max(fast, speed);
        before = p;
      }
      assert.ok(Math.abs(landed - hit) < 1 / 100, `${name}: asked for ${hit} s, landed at ${landed}`);
      assert.ok(Math.abs(done - hit - after) < 1 / 60, `${name}: should be over at ${hit + after} s, was at ${done}`);
      assert.ok(fast > wind * 1.5, `${name}: the strike (${fast.toFixed(1)} m/s) must be faster than the wind-up (${wind.toFixed(1)} m/s)`);
    }
  });
}

test('boars live on dry open land, wander, notice you and move away when you come close', () => {
  const kind = kinds.find((k) => k.name === 'Boar');
  for (let n = 0; n < 6; n++) {
    const scene = makeScene(hashText(`island ${n}`), tuning.island, zones, quest), { island } = scene, mover = makeMover(scene), random = rng(n);
    for (const one of zones[0].animals.filter(({ kind }) => kind === 'boar')) {
      const { roam, around, inland } = one, zone = island.zones.list[0], spot = around === undefined ? zone.place(one.ahead, one.across) : island.beside(around, inland), home = mover.home(one, zone), at = { ...home, yaw: 0, speed: 0, turn: 0 }, played = new Set(), dt = 1 / 120;
      assert.ok(Math.hypot(home.x - spot.x, home.z - spot.z) < 12, 'there is room where it lives');
      assert.ok(Math.hypot(home.x - island.start.x, home.z - island.start.z) > 25, 'it does not live where you wake');
      const me = {
        state: { home, roam, doing: 'stand', left: 1 }, at, left: 0, want: null, facing: null,
        go(x, z, pace) { this.want = { x, z, pace }; this.facing = null; this.left = Math.hypot(x - at.x, z - at.z); }, stop() { this.want = null; }, face(yaw) { this.facing = yaw; }, watch() {}, play(name) { played.add(name); }, mood() {},
      };
      let walked = 0, far = 0;
      const live = (seconds, you) => {
        for (let t = 0; t < seconds; t += dt) {
          const { x, z } = at;
          boar(me, { you, mover, random, dt }); me.left = mover.step(at, dt, { want: me.want, face: me.facing }, kind.paces, 1); mover.push(at, 1, []);
          walked += Math.hypot(at.x - x, at.z - z); far = Math.max(far, Math.hypot(at.x - home.x, at.z - home.z));
          assert.ok(mover.free(at.x, at.z, 0), `island ${n}: walked into something at ${at.x.toFixed(1)}, ${at.z.toFixed(1)}`);
        }
      };
      live(120, { x: 999, y: 0, z: 999 });
      assert.ok(walked > 8 && far < roam + 4, `island ${n}: walked ${walked.toFixed(0)} m, up to ${far.toFixed(0)} m from home`);
      assert.ok(!played.has('notice') && played.size > 0);
      // You walk up to it.
      const you = { x: at.x + 7, y: 0, z: at.z };
      live(3, you);
      assert.ok(played.has('notice'), 'it notices you');
      Object.assign(you, { x: at.x + 2, z: at.z });
      live(6, you);
      assert.ok(Math.hypot(at.x - you.x, at.z - you.z) > 4, 'it moves away');
    }
  }
});
