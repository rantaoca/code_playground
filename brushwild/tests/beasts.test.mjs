// An animal with another body plan, its own attack pattern and a food of its own, all made up for this test (tests/made/skipper.js),
// plug into every place the guide in AGENTS.md names. Also: what every kind in data/animals has to bring.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { buildAnimal } from '../src/animals/build.js';
import { BEHAVE, PLANS, rigFor } from '../src/animals/kinds.js';
import { DISC } from '../src/animals/skin.js';
import { hashText } from '../src/lib/random.js';
import { makeScene } from '../src/world/scene.js';
import { files, life, read, scenes } from './life.mjs';
import { behave, skipper, winged } from './made/skipper.js';

const boar = files['data/animals/boar.json'], bird = skipper(boar); PLANS.winged = winged; BEHAVE.skipper = behave;
const kinds = [...readdirSync(new URL('../data/animals/', import.meta.url)).map((name) => read(`data/animals/${name}`)), bird];
// Moves and moods that fights, bait, flight and death ask of every kind by name.
const MOVES = ['scent', 'eat', 'look', 'sniff', 'shake', 'notice', 'greet', 'pant', 'yield', 'brake', 'parried', 'hurt', 'stunned', 'beaten'], MOODS = ['calm', 'alert', 'angry', 'stunned', 'friendly', 'hurt', 'tired', 'beaten'];

for (const kind of kinds) test(`${kind.name}: its file has all that the rest of the game asks for`, () => {
  assert.ok(PLANS[kind.plan], `a body plan called ${kind.plan}`); assert.ok(BEHAVE[kind.behaves], `a behaviour called ${kind.behaves}`);
  for (const mood of MOODS) assert.ok(kind.moods[mood], `a mood called ${mood}`);
  if (!kind.fight) return;
  const { patterns, rise, open } = kind.fight, asked = Object.values(patterns).flatMap(({ pose, beats }) => [pose, ...beats.map(({ move }) => move)]);
  for (const move of new Set([...MOVES, rise.move, open.move, ...asked])) assert.ok(kind.moves[move], `a move called ${move}`);
  for (const { beats } of Object.values(patterns)) for (const { move, ask } of beats) { assert.ok(kind.moves[move].attack, `${move} is an attack`); assert.ok(['parry', 'dodge', 'still'].includes(ask)); }
});

test('another body plan makes its own bones, skin, coat and way of moving', () => {
  const list = Array.from({ length: 6 }, (_, i) => buildAnimal(bird, i + 1)); assert.deepEqual(list[0], buildAnimal(bird, 1));
  for (const animal of list) {
    for (const discs of animal.discs) assert.ok(discs.length > DISC * 25 && discs.every(Number.isFinite));
    let low = 1e9; for (let i = 0; i < animal.discs[0].length; i += DISC) low = Math.min(low, animal.discs[0][i + 1]); assert.ok(low > -0.03 && low < 0.05, `it stands on the ground: ${low}`);
    assert.ok(animal.bones.length < 40 && animal.face.eye.every(Number.isFinite)); assert.equal(animal.legs.length, 2);
    // What is sent from a worker has to be plain data.
    assert.deepEqual(structuredClone(animal).traits, animal.traits);
  }
  const rig = rigFor(list[0], bird, 1), at = { x: 0, z: 0, yaw: 0, speed: 1, turn: 0, up: 0 }, out = new Float32Array(list[0].bones.length * 12), tip = () => rig.point(rig.index.tipR, list[0].bones[rig.index.tipR].at)[1];
  rig.place(0, 0, 0, () => 0); let high = 0, wing = [1e9, -1e9];
  for (let i = 0; i < 240; i++) { at.z -= 1 / 60; rig.update(1 / 60, at, () => 0); high = Math.max(high, rig.y); }
  assert.ok(high > 0.1, 'it hops'); at.up = 3;
  for (let i = 0; i < 240; i++) { rig.update(1 / 60, at, () => 0); if (i > 120) { const y = tip(); wing = [Math.min(wing[0], y), Math.max(wing[1], y)]; } }
  assert.ok(rig.lifted === 3 && wing[1] - wing[0] > 0.12, `it flies and flaps: ${wing}`); rig.write(out); assert.ok(out.every(Number.isFinite));
  rig.play('peck', { hit: 0.5, strike: 0.1, after: 0.3 }); let hit = 0; for (let i = 1; i < 90; i++) { if (rig.step(1 / 60) === 'hit') hit = i / 60; rig.update(1 / 60, at, () => 0); } assert.ok(Math.abs(hit - 0.5) < 0.02);
});

test('it lives in the game: swims, flies off, fights with its own pattern, leaves its meat, and comes for its own food', () => {
  const foods = { ...files['data/foods.json'], marshberry: { ...files['data/foods.json'].coconut, name: 'marshberry' } }, shore = files['data/zones/shore.json'];
  // The food needs a line in foods.json and one plant that bears it.
  const zone = { ...shore, plants: [...shore.plants, { kind: 'bush', name: 'berries', food: 'marshberry', spacing: 20, chance: 0.6, inland: [15, 400], size: [1, 1], solid: 0.6 }] };
  scenes.set('beasts', makeScene(hashText('beasts'), files['tuning.json'].island, [zone], files['data/quest.json']));
  const { core, p, run, go, scene, live, told, state } = life('beasts', undefined, { 'data/animals/skipper.json': bird, 'data/foods.json': foods, 'data/zones/shore.json': zone }, { herd: true });
  assert.ok(live.plants.filter((plant) => plant.of === 'marshberry').length > 10);
  const { pond } = scene.island, animals = core.get('animals'); go(pond.x + 25, pond.z);
  const me = animals.add({ kind: 'skipper', x: pond.x, z: pond.z, home: { x: pond.x, z: pond.z }, roam: 3, left: 0, behave: true }); run(6);
  assert.ok(me.rig.legs.length === 2 && scene.island.pondEdge(me.at.x, me.at.z) < 0, 'it stays on the pond'); me.rig.update(0.1, me.at, me.ground);
  assert.ok(me.ground(pond.x, pond.z) > scene.island.floor(pond.x, pond.z) + 0.4, 'and floats');
  p.x = me.at.x + 3; let high = 0; run(4, () => { high = Math.max(high, me.at.up); }); assert.ok(high > 2, `it flies off: ${high}`); run(9); assert.equal(me.at.up, 0);
  // Bait of its own food calls it, coconut doesn't.
  const beside = animals.mover.spot(pond.x + 14, pond.z), other = animals.add({ kind: 'skipper', ...beside, home: beside, roam: 3, left: 0, behave: true }), lay = (of) => live.lay({ kind: 'bait', of }, { x: beside.x + 4, z: beside.z, y: scene.island.floor(beside.x + 4, beside.z) }, 0, { mine: true });
  go(pond.x + 45, pond.z); lay('coconut'); assert.ok(run(8, () => other.state.lure?.stage === 'scorn'), 'it turns away from coconut'); run(8); lay('marshberry'); assert.ok(run(30, () => [me, other].some((one) => ['smell', 'come', 'eat'].includes(one.state.lure?.stage))), 'one of them smells its own food');
  // A fight on dry land, by its own pattern and tempo.
  const field = animals.mover.spot(pond.x + 18, pond.z); go(field.x, field.z + 2.5, 0); me.behave = null; me.place(field.x, field.z, Math.PI);
  assert.ok(core.get('fight').begin(me, { practice: false })); run(12);
  assert.ok(told.some((one) => one === 'strike' || one?.name === 'strike') || state.player.health < 100, 'it strikes');
  me.state.health = 0; me.fighting = false; me.state.lies = 0; run(3); assert.ok(state.things.lying.some((one) => one.kind === 'meat' && one.of === 'skipper'), 'its meat has its name');
});
