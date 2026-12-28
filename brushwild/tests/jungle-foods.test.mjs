// What grows in the jungle: flame fruit, cacao pods and night figs. Where they are, how you get and eat them, and what they do to you.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hashText } from '../src/lib/random.js';
import { judge, windows } from '../src/fight/timing.js';
import { makeScene } from '../src/world/scene.js';
import { loadCode } from '../src/world/zones.js';
import { files, life, read, scenes } from './life.mjs';

const ZONES = ['shore', 'meadow', 'jungle'].map((id) => ({ id, ...read(`data/zones/${id}.json`) })), foods = files['data/foods.json'], tuning = files['tuning.json'], NEW = ['flamefruit', 'cacao', 'nightfig'], span = Math.hypot;
await loadCode(ZONES);
const SEEDS = ['1', '2', '3', 'bot', 'live'];
for (const seed of SEEDS) scenes.set(`fruit ${seed}`, makeScene(hashText(seed), tuning.island, ZONES, files['data/quest.json']));

test('each of them grows on every island, within your reach, and a night fig is never far', () => {
  const lines = [];
  for (const seed of SEEDS) {
    const { scene } = life(`fruit ${seed}`), { island } = scene, zone = island.zones.list[2], all = scene.foodPlants(foods), { totem } = zone.ground;
    for (const of of NEW) {
      const list = all.filter((one) => one.of === of); assert.ok(list.length >= 14 && list.length < 80, `${seed}: ${list.length} plants with ${of}`);
      for (const one of list) { assert.ok(zone.share(one.x, one.z) > 0, `${seed}: ${of} grows in the jungle and along its border`); for (const { x, y, z } of one.fruits) { const high = y - island.height(x, z); assert.ok(high > 0.55 && high < 2.35, `${seed}: ${of} hangs ${high.toFixed(2)} m high`); } }
    }
    // From wherever a deer lives, and from the place before the totem.
    const figs = all.filter((one) => one.of === 'nightfig'), to = (x, z) => Math.min(...figs.map((one) => span(one.x - x, one.z - z)));
    assert.ok(to(totem.x, totem.z) < 32, `${seed}: ${to(totem.x, totem.z).toFixed(0)} m from the totem`);
    let far = 0, n = 0; for (const trail of island.trails) for (const { x, z } of trail) if (zone.share(x, z) > 0.5) { far += to(x, z); n++; }
    assert.ok(far / n < 50, `${seed}: ${(far / n).toFixed(0)} m from a path`); lines.push(`${figs.length} trees, ${(far / n).toFixed(0)} m from a path`);
  }
  console.log(`# night figs: ${lines.join(' | ')}`);
});

test('flame fruit and night figs are picked by hand, a cacao pod is cut off with the knife', () => {
  for (const of of NEW) {
    const g = life('fruit 2'), { state, press, toFood, live, said, did } = g, cut = of === 'cacao';
    toFood(0, of); assert.equal(live.near.what, 'fruit'); assert.equal(live.near.thing.of, of); const { id } = live.near;
    if (cut) { state.hands.right = null; press('touch', 2); assert.equal(state.hands.left, null); assert.match(said.at(-1), /knife/); state.hands.right = 'knife'; }
    press('touch', cut ? 2.4 : 1); assert.equal(state.hands.left?.of, of, of); assert.equal(live.grown(id), 0);
    assert.equal(did.filter(({ what }) => what === 'whack').length, cut ? 2 : 0);
  }
});

const ate = (of, more) => { const g = life(`fruit ${more ?? 1}`), { state, p, press, run } = g; p.health = 40; p.water = 50; state.hands.left = { kind: 'food', of }; const { water } = p; press('use', 4); run(0.2); return { ...g, healed: p.health - 40, drank: p.water - water }; };
test('they heal and water you as their file says, and each effect lasts 90 seconds, one at a time', () => {
  for (const [of, heals, water, word] of [['flamefruit', 10, 0, 'Quick'], ['cacao', 10, -5, 'Sharp'], ['nightfig', 15, 5, 'Owl']]) {
    const { p, healed, drank, state, run, did } = ate(of);
    assert.equal(state.hands.left, null); assert.ok(Math.abs(healed - heals) < 0.01, `${of} heals ${healed}`); assert.ok(Math.abs(drank - water) < 1.2, `${of}: ${drank} water`);
    assert.equal(p.effect.word, word); assert.ok(p.effect.left > 85 && p.effect.lasts === 90);
    if (of === 'nightfig') assert.deepEqual(did.map(({ what }) => what).filter((what) => ['tear', 'bite', 'split'].includes(what)), ['tear', 'bite', 'bite'], 'torn open by hand');
    state.hands.left = { kind: 'food', of: 'seagrapes' }; g(state, run); assert.equal(p.effect.word, 'Wader'); run(91); assert.equal(p.effect, null);
  }
  function g(state, run) { state.hands.left = null; state.player.effect = { of: 'seagrapes', ...foods.seagrapes.effect, left: 90, lasts: 90 }; run(0.1); }
});

test('Quick: you run a fifth faster, and no faster than a deer', () => {
  const pace = (of) => { const { p, input, run, go, scene } = ate(of), { island } = scene, at = island.place(16, 0); go(at.x, at.z); input.z = 1; run(1); const was = { x: p.x, z: p.z }; run(1); return span(p.x - was.x, p.z - was.z); };
  const quick = pace('flamefruit'), plain = pace('cacao'); assert.ok(Math.abs(quick / plain - 1.2) < 0.02, `${quick.toFixed(2)} and ${plain.toFixed(2)} m/s`);
  assert.ok(tuning.walk.run * foods.flamefruit.effect.quick < 7, 'a deer runs 7.5 m/s');
});

test('Sharp: every window is a fifth wider, and an answer that only counted because of it is marked', () => {
  const { sharp } = foods.cacao.effect, wide = ([a, b]) => b - a;
  for (const touch of [false, true]) for (const relaxed of [false, true]) {
    const a = windows(tuning.timing, { touch, relaxed }), b = windows(tuning.timing, { touch, relaxed, sharp });
    for (const did of ['parry', 'dodge']) for (const how of ['perfect', 'normal']) assert.ok(Math.abs(wide(b[did][how]) / wide(a[did][how]) - 1.2) < 1e-9);
    assert.equal(a.plain, null); assert.deepEqual(b.plain, a);
    const off = a.parry.normal[0] * 1.1; assert.equal(judge(a.parry, off), 'early'); assert.equal(judge(b.parry, off), 'normal');
  }
});

test('Owl: dark and mist hide nothing from you, and there are places in the jungle where that helps', () => {
  assert.equal(foods.nightfig.effect.sees, true);
  for (const seed of SEEDS) {
    const { scene } = life(`fruit ${seed}`), { island } = scene, zone = island.zones.list[2]; let dark = 0, n = 0, paths = 0, m = 0;
    for (let x = -400; x < 400; x += 11) for (let z = -400; z < 400; z += 11) if (zone.share(x, z) > 0.9) { n++; if (island.zones.gloom(x, z, 0) > 0.6) dark++; }
    for (const trail of island.trails) for (const { x, z } of trail) if (zone.share(x, z) > 0.9) { m++; if (island.zones.gloom(x, z, 0) > 0.6) paths++; }
    assert.ok(dark / n > 0.05 && dark / n < 0.35, `${seed}: ${(dark / n * 100).toFixed(0)}% of it is dark`); assert.ok(paths / m < 0.4, `${seed}: ${(paths / m * 100).toFixed(0)}% of its paths`);
  }
});
