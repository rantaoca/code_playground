// A second zone, made up for this test alone (tests/made/marsh.*), plugs into every place the guide in AGENTS.md names.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAir } from '../src/look/air.js';
import { hashText } from '../src/lib/random.js';
import { makeWalker, newPlayer } from '../src/player/walk.js';
import { shoreFrom } from '../src/survive/shore.js';
import { makeStudio } from '../src/world/studio.js';
import { files, life, read, scenes } from './life.mjs';
import marsh from './made/marsh.js';

const tuning = files['tuning.json'], quest = files['data/quest.json'], shore = { id: 'shore', ...files['data/zones/shore.json'] }, made = { id: 'marsh', ...read('tests/made/marsh.json'), code: marsh };
const studio = (seed, zones = [shore, made]) => makeStudio(hashText(seed), tuning.island, zones, tuning.layers, quest);
const SEEDS = ['marsh', 'marsh 2', 'marsh 3'];

test('a second zone changes nothing where it is not', () => {
  for (const seed of SEEDS) {
    const with_ = studio(seed), alone = studio(seed, [shore]), { zones, start, pond } = with_.scene.island; let same = 0;
    for (const at of [start, pond, { x: start.x * 0.6, z: start.z * 0.6 }]) {
      assert.equal(zones.weigh(at.x, at.z)[1], 0, 'far from where you wake');
      for (const [name, source] of Object.entries(alone.sources)) source.tiers.forEach((tier, t) => { if (tier.cell > 24 || source.inner) return; for (const key of tier.keys(at.x, at.z, 10)) { assert.deepEqual(with_.patch(name, t, key).words, alone.patch(name, t, key).words, name); same++; } });
      const cell = [[Math.floor(at.x / 16), Math.floor(at.z / 16)]];
      assert.deepEqual(with_.plants(cell), alone.plants(cell));
    }
    assert.ok(same > 10);
  }
});

test('its land, plants and water are its own, and its border is soft', () => {
  for (const seed of SEEDS) {
    const s = studio(seed), { island, plantsIn } = s.scene, { zones } = island, { centre } = zones.list[1];
    assert.ok(zones.weigh(centre.x, centre.z)[1] > 0.99, `${seed}: it covers its middle`);
    // Walk through it on many lines: its share and the ground never jump.
    for (let a = 0; a < 6.28; a += 0.3) {
      let before = null;
      for (let r = 0; r < 90; r += 0.25) {
        const x = centre.x + Math.cos(a) * r, z = centre.z + Math.sin(a) * r; if (island.inland(x, z) < 20) break;
        const [first, second] = zones.weigh(x, z), y = island.height(x, z);
        assert.ok(Math.abs(first + second - 1) < 1e-9);
        if (before) { assert.ok(Math.abs(second - before.share) < 0.06, `${seed}: soft border`); assert.ok(Math.abs(y - before.y) < 0.6, `${seed}: no step in the ground, ${Math.abs(y - before.y)}`); }
        before = { share: second, y };
      }
    }
    const count = { cane: 0, other: 0 };
    for (let i = -10; i < 10; i++) for (let j = -10; j < 10; j++) for (const plant of plantsIn(i, j)) {
      const share = zones.weigh(plant.x, plant.z)[1];
      if (plant.kind === 'cane') { assert.ok(share > 0); count.cane++; } else if (share > 0.999 && plant.rule.zone === 0) assert.fail(`${plant.kind} of the shore stands in the marsh`);
    }
    assert.ok(count.cane > 20, `${seed}: ${count.cane} canes`);
    assert.ok(s.template('cane', 1).length === 2);
    assert.throws(() => s.template('nonsense', 0), /nonsense/);
    // Its pool is one you can drink from, and you walk up to the water by yourself.
    const pool = island.pools[1]; assert.ok(island.pondEdge(pool.x, pool.z) < -3); assert.equal(island.waterAt(pool.x, pool.z), pool.level); assert.ok(island.floor(pool.x, pool.z) < pool.level - 0.4);
    let from = null; for (let a = 0; a < 6.28 && !from; a += 0.4) { const x = pool.x + Math.cos(a) * 8, z = pool.z + Math.sin(a) * 8; from = shoreFrom(s.scene, tuning.body, { x, z }, 0.1); }
    assert.ok(from && Math.abs(island.pondEdge(from.x, from.z)) < 0.4, 'a way to the water');
    // Steam is painted over it and nowhere else.
    const { steam } = s.sources, keys = steam.tiers[0].keys(centre.x, centre.z, 60); assert.ok(keys.length > 3);
    assert.deepEqual(steam.tiers[0].keys(island.start.x, island.start.z, 20), []);
    const patch = s.patch('steam', 0, keys[0]); assert.ok(patch.count > 0 && patch.at.flow.speed > 0);
  }
});

test('its totem carries a letter of its own, within what the zone puts around it', () => {
  for (const seed of SEEDS) {
    const { scene } = studio(seed), { totems, island } = scene; assert.equal(totems.length, 2);
    const mine = totems[1]; assert.ok(island.zones.weigh(mine.x, mine.z)[1] > 0.9); assert.equal(mine.legs.length, 2);
    assert.notEqual(mine.notch, totems[0].notch); assert.ok(quest.word.includes(mine.letter));
    let solid = 0; scene.solids(mine.legs[0].x, mine.legs[0].z, 3, () => { solid++; }); assert.ok(solid > 0, 'its posts are solid');
  }
});

test('it slows you down and makes you thirsty, and its air closes in gradually', () => {
  const { scene } = studio('marsh'), { island } = scene, [first, second] = island.zones.list, walker = makeWalker(scene, () => tuning);
  const pace = (x, z) => { const p = { ...newPlayer(island), x, z, y: island.floor(x, z), yaw: 0 }; for (let i = 0; i < 60; i++) walker.step(p, 1 / 120, { x: 0, z: 1 }, null); return p.speed; };
  let far = 0, mud = 0; for (let a = 0; a < 6.28; a += 0.5) { far = Math.max(far, pace(first.centre.x, first.centre.z)); mud = Math.max(mud, pace(second.centre.x + Math.cos(a) * 12, second.centre.z + Math.sin(a) * 12)); }
  assert.ok(mud < far * 0.85, `${mud} against ${far} m/s`);
  assert.ok(Math.abs(island.zones.thirst(second.centre.x, second.centre.z) - 1.6) < 0.01 && island.zones.thirst(first.centre.x, first.centre.z) === 1);
  const air = makeAir({ tuning }), p = { x: first.centre.x, z: first.centre.z, room: null };
  air.frame(0.016, scene, p); assert.equal(air.air.mistReach, tuning.sky.mistReach);
  Object.assign(p, second.centre); air.frame(0.016, scene, p); assert.ok(air.air.mistReach > tuning.sky.mistReach * 0.9, 'no jump');
  for (let i = 0; i < 600; i++) air.frame(0.016, scene, p);
  assert.ok(Math.abs(air.air.mistReach - 90) < 2 && Math.abs(air.air.light[2] - 0.88) < 0.01);
  p.room = 'door'; assert.equal(air.frame(0.016, scene, p), false, 'the temple keeps it');
});

test('its animals live there', () => {
  scenes.set('marsh', studio('marsh').scene);
  const { list, scene } = life('marsh', undefined, {}, { herd: true }), mine = list.find((one) => one.state.id === 'marsh-boar-0');
  assert.ok(list.length === shore.animals.length + 1 && scene.island.zones.weigh(mine.at.x, mine.at.z)[1] > 0.9);
});
