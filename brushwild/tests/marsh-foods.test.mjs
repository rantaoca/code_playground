// What grows in the marsh: lotus root, mooncaps and reed hearts. Where they are, how you get and eat them, and what they do to you.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hashText } from '../src/lib/random.js';
import { makeScene } from '../src/world/scene.js';
import { loadCode } from '../src/world/zones.js';
import { files, life, read, scenes } from './life.mjs';

const ZONES = ['shore', 'meadow', 'jungle', 'marsh'].map((id) => ({ id, ...read(`data/zones/${id}.json`) })), foods = files['data/foods.json'], tuning = files['tuning.json'], NEW = ['lotusroot', 'mooncap', 'reedheart'], span = Math.hypot;
await loadCode(ZONES);
const SEEDS = ['1', '2', '3', 'bot', 'live'];
for (const seed of SEEDS) scenes.set(`bog ${seed}`, makeScene(hashText(seed), tuning.island, ZONES, files['data/quest.json']));

test('each of them grows on every island, within your reach and on ground you can stand on, and a mooncap is never far', () => {
  const lines = [];
  for (const seed of SEEDS) {
    const { scene } = life(`bog ${seed}`), { island } = scene, zone = island.zones.list[3], all = scene.foodPlants(foods), { totem } = zone.ground;
    for (const of of NEW) {
      const list = all.filter((one) => one.of === of); assert.ok(list.length >= 24 && list.length < 90, `${seed}: ${list.length} plants with ${of}`);
      for (const one of list) {
        assert.ok(zone.share(one.x, one.z) > 0, `${seed}: ${of} grows in the marsh and along its border`);
        for (const { x, y, z } of one.fruits) { const high = y - island.height(x, z); assert.ok(high > 0.03 && high < 1.3, `${seed}: ${of} ${high.toFixed(2)} m high`); }
        // Somewhere around it you can stand without swimming, and reach it.
        const [f] = one.fruits; let dry = false; for (let w = 0; w < 6.28 && !dry; w += 0.4) { const x = f.x + Math.cos(w) * 1.2, z = f.z + Math.sin(w) * 1.2; dry = island.waterAt(x, z) - island.floor(x, z) < 0.3; } assert.ok(dry, `${seed}: ${of} is only reached swimming`);
      }
    }
    const caps = all.filter((one) => one.of === 'mooncap'), to = (x, z) => Math.min(...caps.map((one) => span(one.x - x, one.z - z)));
    assert.ok(to(totem.x, totem.z) < 45, `${seed}: ${to(totem.x, totem.z).toFixed(0)} m from the totem`);
    let far = 0, n = 0; for (const trail of island.trails) for (const { x, z } of trail) if (zone.share(x, z) > 0.5) { far += to(x, z); n++; }
    assert.ok(far / n < 40, `${seed}: ${(far / n).toFixed(0)} m from a path`); lines.push(`${caps.length} logs, ${(far / n).toFixed(0)} m from a path`);
  }
  console.log(`# mooncaps: ${lines.join(' | ')}`);
});

test('all three are taken by hand, and only the root needs the knife to open it', () => {
  for (const of of NEW) {
    const g = life('bog 2'), { state, press, toFood, live, said, did, p } = g; state.hands.right = null;
    toFood(0, of); assert.equal(live.near.what, 'fruit', of); assert.equal(live.near.thing.of, of); const { id } = live.near;
    press('touch', 1); assert.equal(state.hands.left?.of, of, of); assert.equal(live.grown(id), 0); assert.equal(did.filter(({ what }) => what === 'whack').length, 0);
    p.health = 40; press('use', 4);
    if (of === 'lotusroot') { assert.match(said.at(-1), /knife/); assert.equal(state.hands.left?.of, of); } else assert.equal(state.hands.left, null, `${of} is eaten without the knife`);
  }
});

const ate = (of, more) => { const g = life(`bog ${more ?? 1}`), { state, p, press, run } = g; p.health = 40; p.water = 50; state.hands.left = { kind: 'food', of }; press('use', 4); run(0.2); return { ...g, healed: p.health - 40, drank: p.water - 50 }; };
test('they heal and water you as their file says, and each effect lasts as long as its file says', () => {
  for (const [of, heals, water, word, lasts] of [['lotusroot', 15, 0, 'Tough', 90], ['mooncap', 35, 0, 'Drowsy', 30], ['reedheart', 5, 20, 'Quenched', 180]]) {
    const { p, healed, drank, state, run } = ate(of);
    assert.equal(state.hands.left, null); assert.ok(Math.abs(healed - heals) < 0.01, `${of} heals ${healed}`); assert.ok(Math.abs(drank - water) < 1.2, `${of}: ${drank} water`);
    assert.equal(p.effect.word, word); assert.ok(p.effect.left > lasts - 5 && p.effect.lasts === lasts, `${p.effect.left}`); run(lasts + 1); assert.equal(p.effect, null);
  }
});

test('Drowsy: you walk a fifth slower. Quenched: you get thirsty half as fast', () => {
  const pace = (of) => { const { p, input, run, go, scene } = ate(of), at = scene.island.place(16, 0); go(at.x, at.z); input.z = 1; run(1); const was = { x: p.x, z: p.z }; run(1); return span(p.x - was.x, p.z - was.z); };
  assert.ok(Math.abs(pace('mooncap') / pace('lotusroot') - foods.mooncap.effect.drowsy) < 0.02);
  const dries = (of) => { const { p, run, go, scene } = ate(of), at = scene.island.place(16, 0); go(at.x, at.z); const was = p.water; run(20); return was - p.water; };
  assert.ok(Math.abs(dries('reedheart') / dries('lotusroot') - foods.reedheart.effect.quenched) < 0.02);
});

test('Tough: a blow takes a quarter less, and the game is told how much that was', () => {
  const blow = (of) => {
    const g = life('bog 1', undefined, {}, { herd: true }), { core, p, run, list, told, go } = g, me = list.find((one) => one.state.kind === 'boar'), at = me.mover.spot(me.at.x + 2, me.at.z); go(at.x, at.z);
    if (of) p.effect = { of, ...foods[of].effect, left: 60, lasts: 90 };
    core.get('fight').begin(me); run(0.1); p.health = 100; const { now } = core.get('fight'), harm = now.wound({ harm: 20 }, 1); return { harm, health: p.health, spared: told.findLast(({ name }) => name === 'wound').detail.spared };
  };
  const plain = blow(null), tough = blow('lotusroot'); assert.ok(plain.harm > 5 && plain.spared === 0, JSON.stringify(plain));
  assert.ok(Math.abs(tough.harm / plain.harm - 0.75) < 1e-6 && Math.abs(tough.harm + tough.spared - plain.harm) < 1e-6 && Math.abs(100 - tough.health - tough.harm) < 1e-6, JSON.stringify([plain, tough]));
});
