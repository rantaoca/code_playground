// What only the giant toad does: hop with both back legs, throw its tongue as far as the game asks, and leap without
// leaving its feet behind.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildAnimal } from '../src/animals/build.js';
import squat from '../src/animals/plans/squat.js';
import { DISC } from '../src/animals/skin.js';

const kind = JSON.parse(readFileSync(new URL('../data/animals/toad.json', import.meta.url), 'utf8')), STEP = 1 / 60, flat = () => 0;
const toad = buildAnimal(kind, 3);
const stand = (size = 1) => { const rig = new squat.Rig(toad, kind, size), at = { x: 0, z: 0, yaw: 0, speed: 0, turn: 0 }; rig.place(0, 0, 0, flat); for (let i = 0; i < 60; i++) rig.update(STEP, at, flat); return { rig, at }; };
// How far apart the bones of a leg come, in metres of a normal toad.
const torn = (rig) => Math.max(...rig.legs.flatMap(({ first, a, b, c }) => [a, b, c].map((long, k) => { const p = (i) => rig.at.slice((first + i) * 3, (first + i) * 3 + 3), [u, v] = [p(k), p(k + 1)]; return Math.abs(Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]) - long); })));

test('Giant toad: it crawls one foot at a time, and hops with both back legs at once and a moment in the air', () => {
  for (const [pace, together] of [['walk', false], ['trot', true], ['run', true]]) {
    const { rig, at } = stand(), was = rig.legs.map(() => true), left = [];
    at.speed = kind.paces[pace].speed;
    let fewest = 4, worst = 0;
    for (let i = 0; i < 480; i++) {
      at.z -= at.speed * STEP; rig.update(STEP, at, flat);
      if (i < 240) continue;
      fewest = Math.min(fewest, rig.legs.filter((l) => l.down).length); worst = Math.max(worst, torn(rig));
      rig.legs.forEach((leg, k) => { if (!leg.down && was[k] && !leg.front) left.push([i, k]); was[k] = leg.down; });
    }
    const apart = left.slice(1).map(([i], n) => i - left[n][0]);
    assert.equal(Math.min(...apart) === 0, together, `${pace}: back feet push off ${together ? 'together' : 'in turn'}`);
    assert.ok(together ? fewest === 0 : fewest >= 2, `${pace}: ${fewest} feet down at least`);
    assert.ok(worst < 0.03, `${pace}: a leg comes apart by ${(worst * 100).toFixed(1)} cm`);
  }
});

test('Giant toad: the tongue goes as far as the game asks when the strike lands, and is back in the mouth afterwards', () => {
  for (const size of [0.7, 1, 1.5]) for (const reach of [1.5, 2.2, 3.5]) {
    const { rig, at } = stand(size), tip = rig.index.tongueTip, mouth = rig.index.tongue0;
    const out = () => { const p = rig.point(tip, rig.bones[tip].at), q = rig.point(mouth, rig.bones[mouth].at); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
    rig.reach = reach; rig.play('tongue', { hit: 1, strike: 0.2, after: 0.8 });
    assert.ok(out() < 0.05, 'in the mouth before');
    let there = 0;
    for (let i = 1; i <= 108; i++) { const said = [rig.step(STEP / 2), rig.step(STEP / 2)]; rig.update(STEP, at, flat); if (said.includes('hit')) there = out(); if (i < 46) assert.ok(out() < 0.05, 'it stays in while the throat swells'); }
    assert.ok(Math.abs(there - reach) < 0.12 * reach, `size ${size}: asked for ${reach} m, was ${there.toFixed(2)} m out`);
    assert.ok(out() < 0.05, 'back in the mouth');
  }
});

test('Giant toad: in every move the legs stay whole, and the feet are on the ground again at the end', () => {
  for (const [name, move] of Object.entries(kind.moves)) {
    const { rig, at } = stand();
    rig.play(name, move.attack ? { hit: 1.4, strike: 0.4, after: 0.8 } : {});
    let worst = 0, when = 0;
    for (let i = 0; i < 260; i++) { rig.step(STEP); rig.update(STEP, at, flat); assert.ok(rig.at.every(Number.isFinite) && rig.turn.every(Number.isFinite), name); const t = torn(rig); if (t > worst) { worst = t; when = i * STEP; } }
    assert.ok(worst < 0.03, `${name}: a leg comes apart by ${(worst * 100).toFixed(1)} cm after ${when.toFixed(2)} s`);
    if (!move.hold && !move.loop) for (const leg of rig.legs) { const p = rig.point(leg.first + 3, leg.foot); assert.ok(leg.down && Math.abs(p[1]) < 0.01, `${name}: a foot stays ${p[1].toFixed(2)} m up`); }
  }
});

test('Giant toad: it lies on its belly, a little above the ground, whatever its build', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { discs: [discs] } = buildAnimal(kind, seed);
    let low = 1;
    for (let i = 0; i < discs.length; i += DISC) if (Math.abs(discs[i]) < 0.25 && Math.abs(discs[i + 2] - 0.1) < 0.2) low = Math.min(low, discs[i + 1]);
    assert.ok(low > -0.02 && low < 0.05, `seed ${seed}: the belly is ${(low * 100).toFixed(1)} cm up`);
  }
});
