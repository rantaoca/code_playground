import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, STEP } from '../src/core.js';
import { hashText, rng } from '../src/lib/random.js';
import { makeWalker } from '../src/player/walk.js';
import { lieAt, restingPlace } from '../src/survive/ground.js';
import { about } from '../src/survive/rules.js';
import { TIDE } from '../src/world/island.js';
import { makeScene } from '../src/world/scene.js';
import { island, life, read, scenes, zonesNow } from './life.mjs';

const tuning = read('tuning.json'), quest = read('data/quest.json'), zones = zonesNow, foods = read('data/foods.json'), kinds = read('data/things.json');
const holds = (state) => state.hands.left && `${state.hands.left.kind}/${state.hands.left.of}`;

test('coconuts grow on every island, near where you wake, and the same ones for the same seed', () => {
  const counts = [];
  for (let n = 0; n < 8; n++) {
    const scene = makeScene(hashText(`food ${n}`), tuning.island, zones, quest), food = scene.foodPlants(foods), all = food.filter((one) => one.of === 'coconut'), plants = all.filter((one) => !one.high), { start } = scene.island;
    counts.push(`${plants.length} low and ${all.length - plants.length} tall`);
    assert.ok(plants.length >= 30 && plants.length < 260, `${plants.length} palms`);
    assert.ok(plants.some((one) => Math.hypot(one.x - start.x, one.z - start.z) < 20), 'one close to where you wake');
    assert.equal(new Set(food.map((one) => one.id)).size, food.length);
    const again = makeScene(hashText(`food ${n}`), tuning.island, zones, quest);
    again.plantsIn(0, 0); // the order in which land is looked at doesn't matter
    assert.deepEqual(again.foodPlants(foods), food);
    // Each one is a plant that is really drawn there, and its fruit hangs within reach.
    for (const one of plants) {
      let found = false;
      scene.near(one.x, one.z, 1, (plant) => { if (plant.kind === 'lowpalm' && plant.x === one.x && plant.z === one.z) found = true; });
      assert.ok(found, `${one.id} is drawn`);
      for (const fruit of one.fruits) assert.ok(fruit.y - one.y > 0.9 && fruit.y - one.y < 1.8 && Math.hypot(fruit.x - one.x, fruit.z - one.z) < 0.6);
    }
    // Some of the tall palms carry a cluster under their crown, far out of reach. The rest are bare.
    let palms = 0, bearing = 0; const { x0, x1, z0, z1 } = { x0: -512, x1: 512, z0: -512, z1: 512 };
    for (let x = x0; x < x1; x += 16) for (let z = z0; z < z1; z += 16) for (const plant of scene.plantsIn(Math.floor(x / 16), Math.floor(z / 16))) if (plant.kind === 'palm') { palms++; if (all.some((one) => one.high && one.x === plant.x && one.z === plant.z)) bearing++; }
    assert.equal(bearing, all.length - plants.length); assert.ok(bearing / palms > 0.3 && bearing / palms < 0.6, `${bearing} of ${palms} tall palms`);
    for (const one of all.filter((plant) => plant.high)) for (const fruit of one.fruits) assert.ok(fruit.y - one.y > 4, `${one.id} hangs ${fruit.y - one.y} m high`);
  }
  console.log(`# palms with coconuts on 8 islands: ${counts.join(', ')}`);
});

test('a coconut is picked, eaten and gone, the palm stays bare until it grows back, and only eating heals', () => {
  const { state, p, press, toFood, live, said, run, did } = life();
  p.health = 40; p.water = 30;
  const plant = toFood();
  assert.equal(live.near.what, 'fruit');
  const { id } = live.near;
  press('touch', 1);
  assert.equal(holds(state), 'food/coconut'); assert.equal(live.grown(id), 0);
  const { water } = p;
  press('use', 1); assert.equal(live.guardDown, true); assert.equal(p.health, 40);
  run(3);
  assert.equal(state.hands.left, null); assert.equal(p.health, 55); assert.ok(p.water > water + 30 && p.water <= 100);
  assert.ok(said.includes(foods.coconut.says) && state.known.coconut); assert.equal(live.guardDown, false);
  assert.deepEqual(did.map((d) => d.what).filter((w) => ['knock', 'split', 'scoop', 'sip', 'ate'].includes(w)), ['knock', 'split', 'scoop', 'sip', 'ate']);
  // The others on the same palm are still there. All of them are gone after three.
  for (let i = 0; i < 2; i++) { press('touch', 1); assert.equal(holds(state), 'food/coconut'); state.hands.left = null; }
  assert.ok(plant.fruits.every((_, i) => live.grown(`${plant.id}/${i}`) < 1));
  state.clock += tuning.survive.grows.after + 1;
  assert.equal(live.grown(id), 1);
});

test('in any order of actions the hand holds at most one thing, nothing gets lost or doubled, and health never rises without food', () => {
  let eaten = 0, tried = 0;
  for (let n = 0; n < 12; n++) {
    const a = life(`order ${n % 3}`), { core, state, p, live, run, toFood, go, scene } = a, random = rng(n + 1);
    // Every thing that exists: in the hand, on the ground, and hanging on a palm.
    const count = () => (state.hands.left ? 1 : 0) + state.things.lying.length;
    let made = 0, used = 0, health = p.health, ate = false;
    core.on('did', ({ what, from }) => { if (what === 'picked' && (from === 'fruit' || from === 'palm')) made++; if (what === 'ate') { used++; eaten++; ate = true; } if (what === 'left') made += 2; });
    p.health = 30;
    health = 30;
    for (let k = 0; k < 160; k++) {
      const what = random.pick(['touch', 'touch', 'use', 'drop', 'bait', 'dodge', 'walk', 'food', 'beast', 'hurt', 'wait', 'pond']);
      let before = holds(state);
      if (what === 'food') toFood(Math.floor(random() * 3));
      else if (what === 'walk') go(p.x + random.range(-2, 2), p.z + random.range(-2, 2), random() * 6);
      else if (what === 'pond') { const { pond } = scene.island; go(pond.x + pond.radius + 1.2, pond.z, Math.PI / 2); }
      else if (what === 'beast') core.emit('leaves', { at: { x: p.x + 1, z: p.z + 1, yaw: 0 }, state: { kind: 'boar' } });
      else if (what === 'hurt') { p.health = Math.max(5, p.health - 9); health = p.health; core.emit('fight', { name: 'wound', detail: { share: 1 } }); }
      else if (what === 'dodge') core.emit('dodge');
      else { tried++; core.emit('press', what); }
      run(random() < 0.4 ? random() * 0.5 : random() * 4, () => {
        const { left } = state.hands;
        assert.ok(left === null || (typeof left.kind === 'string' && !Array.isArray(left) && Object.keys(left).length === 2), 'one thing or none');
        assert.ok(p.health <= health || ate, `health rose from ${health} to ${p.health} after ${what}`);
        health = p.health; ate = false;
        const now = holds(state);
        if (before && now && now !== before) assert.equal(now, before.replace('food/', 'bait/'), 'a full hand picks nothing up');
        before = now;
      });
      if (state.things.lying.length < tuning.survive.most) assert.equal(count(), made - used, `after ${what}: ${count()} things, but ${made} were picked or left and ${used} eaten`);
      else break;
    }
  }
  assert.ok(eaten > 5 && tried > 400, `${eaten} eaten in ${tried} tries`);
});

test('with a full hand you are told what to drop first, and meat and bait cannot be eaten', () => {
  const { state, p, press, toFood, said, core, live } = life();
  toFood(); press('touch', 1); press('touch', 1);
  assert.equal(said.at(-1), 'Hand full. Drop the coconut first.');
  press('bait', 3); assert.equal(holds(state), 'bait/coconut');
  p.health = 50; press('use', 4); assert.equal(holds(state), 'bait/coconut'); assert.equal(p.health, 50);
  toFood(); press('touch', 1); assert.equal(said.at(-1), 'Hand full. Drop the coconut bait first.');
  press('drop', 1); assert.equal(state.hands.left, null); assert.equal(state.things.lying[0].kind, 'bait');
  state.things.lying.length = 0;
  core.emit('leaves', { at: { x: p.x - 1.2, z: p.z, yaw: 0 }, state: { kind: 'boar' } });
  assert.deepEqual(state.things.lying.map((one) => one.kind).sort(), ['leather', 'meat']);
  const meat = state.things.lying.find((one) => one.kind === 'meat');
  p.x = meat.x + 0.6; p.z = meat.z; p.yaw = Math.PI / 2; core.each('step', STEP); press('touch', 1);
  if (state.hands.left?.kind !== 'meat') { press('drop', 1); state.things.lying = state.things.lying.filter((one) => one.kind !== 'leather'); press('touch', 1); }
  assert.equal(holds(state), 'meat/boar');
  for (const action of ['use', 'bait']) { press(action, 4); assert.equal(holds(state), 'meat/boar'); assert.equal(p.health, 50); }
  assert.equal(live.guardDown, false);
});

test('a hit or a dodge breaks off eating and cutting, and the food stays in your hand', () => {
  const { state, p, core, run, toFood, press } = life();
  p.health = 50; toFood(); press('touch', 1);
  for (const [action, end] of [['use', () => core.emit('dodge')], ['bait', () => core.emit('fight', { name: 'wound', detail: { share: 1 } })], ['use', () => core.emit('press', 'use')]]) {
    core.emit('press', action); run(1); assert.ok(core.shared.doing); end(); assert.equal(core.shared.doing, null);
    run(4); assert.equal(holds(state), 'food/coconut'); assert.equal(p.health, 50);
  }
});

test('thirst runs out in about 8 minutes of walking, then health drains slowly, and only the pond quenches it', () => {
  const { p, run, input, go, scene, live, press, core, state } = life(), { pond } = scene.island;
  let time = 0;
  const empty = (how) => { p.water = 100; p.health = 100; time = 0; while (p.water > 0) { p.speed = how; core.get('things').step(0.05); time += 0.05; } return time / 60; };
  const [still, walk, fast] = [0, 2.5, 5.2].map(empty);
  assert.ok(Math.abs(walk - 8) < 0.1 && still > walk && fast < walk, `${still.toFixed(1)}, ${walk.toFixed(1)} and ${fast.toFixed(1)} minutes`);
  core.shared.foe = {}; assert.ok(empty(2.5) < fast); core.shared.foe = null;
  p.water = 0; p.health = 100; p.speed = 0; run(20); assert.ok(p.health < 96 && p.health > 80, `${p.health} after 20 s without water`);
  // Sea water doesn't help.
  const { island } = scene; let x = island.start.x, z = island.start.z;
  while (island.inland(x, z) > -3) { x *= 1.01; z *= 1.01; }
  go(x, z); assert.equal(live.near, null);
  // The pond does, also with a full hand.
  state.hands.left = { kind: 'leather', of: 'boar' };
  go(pond.x + pond.radius + 1, pond.z, Math.PI / 2);
  for (let i = 0; i < 40 && live.near?.what !== 'water'; i++) go(p.x - 0.1, p.z, Math.PI / 2);
  assert.equal(live.near?.what, 'water');
  const { health } = p; core.emit('press', 'touch'); assert.equal(core.shared.doing.what, 'walk'); run(2, () => core.shared.doing.what === 'drink'); run(0.5); assert.equal(live.guardDown, true); run(4);
  assert.ok(p.water > 95); assert.ok(p.health <= health); assert.equal(holds(state), 'leather/boar');
  press('touch', 1); assert.equal(core.shared.doing?.what, 'drink', 'also when you are not thirsty');
  input.z = 1; run(0.2); assert.equal(core.shared.doing, null, 'moving breaks it off'); input.z = 0;
});

test('anywhere in the pond and up to 2.5 m around it you can drink, whichever way you look, thirsty or not', () => {
  let spots = 0, edge = -9, dries = 0, wets = 0;
  for (let n = 0; n < 4; n++) {
    const { p, run, go, scene, live, press, core, state } = life(`drink ${n}`), { pond, pondEdge, floor } = scene.island;
    // Nothing else lies or hangs there.
    for (const plant of live.plants) for (let i = 0; i < plant.fruits.length; i++) state.things.picked[`${plant.id}/${i}`] = Math.round(state.clock);
    for (let r = 0; r < pond.radius + 9; r += 0.8) for (let k = 0; k < 12; k++) {
      const w = k / 12 * Math.PI * 2 + r, x = pond.x + Math.cos(w) * r, z = pond.z + Math.sin(w) * r;
      let inPlant = false; scene.solids(x, z, 4, (plant, wide) => { if (Math.hypot(plant.x - x, plant.z - z) < wide) inPlant = true; });
      if (pondEdge(x, z) > 2.5 || inPlant) continue;
      go(x, z, k * 1.7 + r); Object.assign(p, { water: k % 2 ? 100 : 20, pitch: (k % 5 - 2) * 0.5 }); run(0.1);
      assert.equal(live.near?.what, 'water', `${pondEdge(x, z).toFixed(1)} m from the edge, looking ${p.yaw.toFixed(1)}`); spots++;
      if (spots % 9) continue;
      // From further away you first walk to the water's edge, at walking speed, and then you look at the water ahead of you.
      const dry = pondEdge(x, z) > tuning.survive.drink.edge + 0.12, before = p.water; let fast = 0, took = 0; press('touch', 0.02); assert.equal(core.shared.doing?.what, dry ? 'walk' : 'drink');
      run(4, () => { if (core.shared.doing?.what !== 'walk') return true; took += 1 / 120; fast = Math.max(fast, p.speed); });
      assert.equal(core.shared.doing?.what, 'drink'); assert.ok(fast < 3.6 && took < 2.2, `walked ${took.toFixed(1)} s at ${fast.toFixed(1)} m/s`); run(1);
      const ahead = { x: p.x - Math.sin(p.yaw) * 0.6, z: p.z - Math.cos(p.yaw) * 0.6 }; edge = Math.max(edge, pondEdge(p.x, p.z)); if (dry) { dries++; if (scene.island.waterAt(ahead.x, ahead.z) - floor(ahead.x, ahead.z) > 0.03) wets++; }
      assert.ok(p.water >= before - 1, 'breaks nothing'); run(3.4); assert.ok(p.water > 60 || k % 2, `${p.water} water after drinking at ${floor(x, z).toFixed(1)}`);
    }
    // A thing that lies there is offered while you look at it, and water otherwise.
    const lies = { id: 9001, kind: 'meat', of: 'boar', x: pond.x + pond.radius * 0.4, y: floor(pond.x + pond.radius * 0.4, pond.z), z: pond.z, yaw: 0 };
    state.things.lying.push(lies); go(lies.x + 1.1, lies.z, Math.PI / 2); p.pitch = Math.atan2(lies.y - p.y - tuning.body.eyes, 1.1); run(0.1);
    const seen = live.near?.what; p.yaw = -Math.PI / 2; run(0.1); assert.equal(live.near?.what, 'water');
    assert.equal(seen, 'lying');
  }
  assert.ok(spots > 200, `${spots} spots`); assert.ok(dries > 12 && wets === dries && edge < -0.3, `${wets} of ${dries} times there was water in front of you, at most ${edge.toFixed(2)} m from the edge`);
  console.log(`# drinking: walked to the water ${dries} times, at least ${(-edge).toFixed(2)} m into the pond`);
});

test('the knife knocks a coconut down from a tall palm into your hand, and nothing is lost if that is broken off', () => {
  let tried = 0;
  for (let n = 0; n < 8; n++) {
    const { p, state, press, go, live, said, core, run, did } = life(`tall ${n % 4}`), high = live.plants.filter((one) => one.high), plant = high[n * 7 % high.length], w = n * 1.3;
    const stand = () => { state.things.lying.length = 0; go(plant.stem.x + Math.sin(w) * 1.6, plant.stem.z + Math.cos(w) * 1.6, w); return live.near; };
    if (stand()?.what !== 'palm') continue; // a low palm or another thing is closer
    tried++; const ripe = () => plant.fruits.filter((_, i) => live.grown(`${plant.id}/${i}`) >= 1).length, all = ripe();
    state.hands.left = { kind: 'leather', of: 'boar' }; press('touch', 2); assert.equal(said.at(-1), 'Hand full. Drop the leather first.'); assert.equal(holds(state), 'leather/boar');
    state.hands.left = null; state.hands.right = null; press('touch', 2); assert.equal(said.at(-1), 'You need the knife for that.'); assert.equal(state.hands.left, null); state.hands.right = 'knife';
    for (const end of [() => core.emit('dodge'), () => core.emit('fight', { name: 'wound', detail: { share: 1 } })]) for (const after of [0.2, 0.7, 1.0]) {
      stand(); press('touch', after); assert.equal(core.shared.doing?.what, 'whack'); assert.equal(live.guardDown, true); end(); run(2);
      assert.equal(state.hands.left, null); assert.equal(ripe(), all, 'nothing is lost');
    }
    stand(); did.length = 0; press('touch', 1.35); assert.equal(holds(state), 'food/coconut'); assert.equal(ripe(), all - 1); assert.equal(core.shared.doing, null, 'over within 1.3 s'); assert.equal(did.filter((one) => one.what === 'whack').length, 2);
    // One after another, until the palm is bare.
    for (let k = 1; k < all; k++) { state.hands.left = null; stand(); press('touch', 1.4); assert.equal(holds(state), 'food/coconut'); }
    state.hands.left = null; assert.notEqual(stand()?.plant, plant); assert.equal(ripe(), 0);
  }
  assert.ok(tried >= 5, `${tried} tall palms tried`);
});

test('a dropped thing lies within reach on dry ground or on the water, wherever you drop it, and never moves', () => {
  let wet = 0, steep = 0, many = 0, furthest = 0;
  for (let n = 0; n < 5; n++) {
    const scene = makeScene(hashText(`drop ${n}`), tuning.island, zones, quest), { island } = scene, { temple, pond } = island, walker = makeWalker(scene, () => tuning), random = rng(n);
    const spots = [];
    for (let i = 0; i < 260; i++) spots.push([random.range(-190, 190), random.range(-190, 190)]);
    for (let i = 0; i < 60; i++) { const w = i / 60 * Math.PI * 2; spots.push([Math.cos(w) * (temple.foot + 1 + i % 5), Math.sin(w) * (temple.foot + 1 + i % 5)], [pond.x + Math.cos(w) * (pond.radius - 2 + i % 6), pond.z + Math.sin(w) * (pond.radius - 2 + i % 6)]); }
    const lying = [];
    for (const [x, z] of spots) {
      // Let the body settle, so it stands somewhere you can really be.
      const p = { x, z, y: island.floor(x, z), yaw: random() * 6.28, pitch: 0, vx: 0, vz: 0, vy: 0, dodge: null, depth: 0, speed: 0, stride: 0, veil: 0 };
      for (let i = 0; i < 100; i++) walker.step(p, 1 / 60, { x: 0, z: i < 20 ? 1 : 0 }, null);
      const at = restingPlace(scene, p, p.yaw, lying);
      many++;
      const { y } = lieAt(island, at.x, at.z), far = Math.hypot(at.x - p.x, at.z - p.z);
      assert.equal(at.y, y); assert.ok(at.y >= island.floor(at.x, at.z) - 1e-6 && at.y >= island.waterAt(at.x, at.z) - 1e-6, 'it does not sink');
      assert.ok(island.inland(at.x, at.z) > -46, 'not far out at sea');
      if (island.inland(p.x, p.z) > -40) { furthest = Math.max(furthest, far); assert.ok(far < 1 && Math.abs(at.y - Math.max(p.y, lieAt(island, p.x, p.z).y)) < 0.7, `${far.toFixed(2)} m away, ${(at.y - p.y).toFixed(2)} m higher`); }
      if (at.wet) wet++; if (Math.abs(island.floor(at.x + 0.5, at.z) - island.floor(at.x - 0.5, at.z)) > 0.35) steep++;
      scene.solids(at.x, at.z, 3, (plant, wide) => assert.ok(Math.hypot(plant.x - at.x, plant.z - at.z) > wide || far < 0.01, 'not inside a trunk or rock'));
      lying.push(at);
    }
  }
  assert.ok(wet > 100 && steep > 10, `${wet} on water, ${steep} on slopes`);
  console.log(`# dropped ${many} things, ${wet} on water and ${steep} on slopes, at most ${furthest.toFixed(2)} m from where you stood`);
});

test('sea grapes grow on the rocks of every tidal shelf, star kelp floats in its pools, and both can be picked', () => {
  const few = [];
  for (let n = 0; n < 6; n++) {
    const scene = makeScene(hashText(`tide ${n}`), tuning.island, zones, quest), { island } = scene, all = scene.foodPlants(foods), of = (name) => all.filter((one) => one.of === name);
    const [grapes, kelp, coconuts] = [of('seagrapes'), of('starkelp'), of('coconut')]; few.push(`${grapes.length} and ${kelp.length}`);
    assert.ok(grapes.length >= 18 && kelp.length >= 18 && grapes.length < coconuts.length && kelp.length < coconuts.length, few.at(-1));
    for (const shelf of island.shelves) assert.ok([...grapes, ...kelp].some((one) => Math.hypot(one.x - shelf.x, one.z - shelf.z) < 27), 'something to eat at every shelf');
    for (const one of grapes) for (const f of one.fruits) assert.ok(f.y - one.y > 0.35 && f.y - one.y < 1 && island.floor(f.x, f.z) < f.y, 'the string hangs free at the side of its rock');
    for (const one of kelp) for (const f of one.fruits) { assert.ok(island.tideEdge(f.x, f.z) < 0, 'in a pool'); assert.ok(Math.abs(f.y - TIDE) < 0.03 && island.floor(f.x, f.z) < TIDE, `on its water: ${f.y}`); }
  }
  console.log(`# rocks with sea grapes and pools with star kelp: ${few.join(', ')}`);
  for (const name of ['seagrapes', 'starkelp']) for (let k = 0; k < 6; k++) {
    const { live, state, toFood, press } = life(`shelf ${k % 2}`), plant = toFood(k, name); assert.equal(live.near?.what, 'fruit', `${name} ${k} is in reach`); assert.ok(live.near.id.startsWith(plant.id) || live.near.of === name);
    press('touch', 1); assert.equal(holds(state), `food/${name}`);
  }
});

test('sea grapes let you run through water for a while, star kelp fills you up and dries you out, and neither needs a knife', () => {
  const { core, state, p, press, live, said, run, did, input, scene } = life('wader'), { island } = scene, lasts = tuning.survive.effect;
  const speed = () => { // how fast you get in water up to your chest
    let x = 0, z = 0; for (let far = 0; far < 400; far += 0.5) { const at = island.place(-far, 0); if (island.waterAt(at.x, at.z) - island.floor(at.x, at.z) > 0.95) { ({ x, z } = at); break; } }
    Object.assign(p, { x, z, y: island.floor(x, z), vx: 0, vz: 0, yaw: island.yaw + Math.PI / 2 }); input.z = 1; run(1); const from = [p.x, p.z]; run(1); input.z = 0; return Math.hypot(p.x - from[0], p.z - from[1]);
  };
  const slow = speed(); assert.ok(slow < tuning.walk.run * 0.6, `${slow} m/s`);
  state.hands.right = null; p.health = 50; p.water = 50; state.hands.left = { kind: 'food', of: 'seagrapes' };
  press('use', 0.8); assert.equal(live.guardDown, true); run(2.2); assert.equal(state.hands.left, null);
  assert.equal(p.health, 58); assert.ok(p.water > 58 && p.water <= 60); assert.equal(p.effect.word, 'Wader'); assert.ok(p.effect.left > lasts - 3); assert.ok(said.includes(foods.seagrapes.says));
  assert.deepEqual(did.map((d) => d.what).filter((w) => ['pop', 'ate', 'effect', 'faded'].includes(w)), ['pop', 'pop', 'pop', 'ate', 'effect']);
  const fast = speed(); assert.ok(fast > slow * 1.6 && fast > tuning.walk.run * 0.9, `${fast} instead of ${slow} m/s`);
  // Star kelp has no effect of its own, so what you have goes on. Healing and salt work at once.
  const { left } = p.effect, { water } = p; state.hands.left = { kind: 'food', of: 'starkelp' }; press('use', 3); assert.equal(p.health, 83); assert.ok(p.water < water - 19 && p.water > water - 23); assert.ok(p.effect.left < left && p.effect.left > left - 5);
  // Eating it again starts it anew instead of adding to it, and it ends with a sound.
  state.hands.left = { kind: 'food', of: 'seagrapes' }; press('use', 3); assert.ok(p.effect.left <= lasts && p.effect.left > lasts - 3); run(lasts); assert.equal(p.effect, null); assert.equal(did.filter((d) => d.what === 'faded').length, 1);
  assert.ok(Math.abs(speed() - slow) < 0.2, 'slow again');
  // Dying ends it.
  state.hands.left = { kind: 'food', of: 'seagrapes' }; press('use', 3); assert.ok(p.effect); core.emit('fallen'); assert.equal(p.effect, null);
});

test('when you die, what you held lies where you fell', () => {
  const { state, p, core, go, toFood, press } = life();
  toFood(); press('touch', 1); go(p.x + 3, p.z);
  const { x, z } = p; p.health = 0; core.emit('fallen');
  assert.equal(state.hands.left, null); const [one] = state.things.lying; assert.equal(one.kind, 'food'); assert.ok(Math.hypot(one.x - x, one.z - z) < 1);
});

test('another food needs nothing but data', () => {
  const plum = { ...structuredClone(foods.coconut), name: 'plum', heals: 7, water: -10, says: 'Sour.', eat: { long: 1.2, moves: [['bite', 0.5]] } };
  const zone = structuredClone(zones[0]); for (const rule of zone.plants) if (rule.food === 'coconut') rule.food = 'plum'; zone.plants = zone.plants.filter((rule) => !rule.food || rule.food === 'plum');
  const scene = makeScene(5, tuning.island, [zone], quest);
  scenes.set('plum', scene);
  const { state, p, press, toFood, said, did } = life('plum', newState('plum'), { 'data/foods.json': { plum } });
  p.health = 50; p.water = 60; toFood(); press('touch', 1); assert.equal(holds(state), 'food/plum');
  press('use', 2); assert.equal(p.health, 57); assert.ok(p.water < 50); assert.ok(said.includes('Sour.')); assert.ok(did.some((d) => d.what === 'bite'));
  toFood(); press('touch', 1); press('bait', 2); assert.equal(about(state.hands.left, { foods: { plum }, things: kinds }).name, 'plum bait');
});

test('next to a palm you choose with your eyes: down for what you dropped, up for the fruit', () => {
  let tried = 0;
  for (let n = 0; n < 12; n++) {
    const { p, state, press, toFood, run, live } = life(`eyes ${n % 4}`), plant = toFood(n);
    press('touch', 1); if (!state.hands.left || plant.fruits.length < 2) continue;
    press('drop', 1); const [mine] = state.things.lying;
    const look = (at) => { p.yaw = Math.atan2(-(at.x - p.x), -(at.z - p.z)); p.pitch = Math.max(-1.35, Math.atan2(at.y - p.y - tuning.body.eyes, Math.hypot(at.x - p.x, at.z - p.z))); run(0.1); return live.near; };
    assert.equal(look(mine)?.thing.id, mine.id, `palm ${n}`);
    const fruit = plant.fruits.filter((one, i) => live.grown(`${plant.id}/${i}`) >= 1 && Math.hypot(one.x - p.x, one.z - p.z) < tuning.survive.hand.reach)[0];
    if (fruit) { tried++; assert.equal(look(fruit)?.what, 'fruit', `palm ${n}`); }
  }
  assert.ok(tried >= 6, `${tried} palms tried`);
});

test('a fruit on its plant is only offered if it is roughly in the picture, on an upright phone and on a wide screen', () => {
  let offered = 0;
  for (const [aspect, fov, yes, no] of [[0.58, 70, 38, 48], [1.78, 59, 58, 70]]) for (const of of ['coconut', 'seagrapes', 'starkelp', 'flamefruit', 'cacao', 'nightfig', 'lotusroot', 'mooncap', 'reedheart'].filter((of) => zones.some(({ plants = [] }) => plants.some(({ food }) => food === of)))) for (let n = 0; n < 4; n++) {
    const { p, core, run, live, toFood } = life(`sight ${n % 2}`); core.shared.camera = { aspect, fov };
    const plant = toFood(n, of), name = `${of} ${n}, ${aspect}`; p.pitch = 0;
    const [f] = plant.fruits, w = Math.atan2(f.x - plant.x, f.z - plant.z), x = f.x + Math.sin(w) * 1.05, z = f.z + Math.cos(w) * 1.05, ahead = Math.atan2(x - f.x, z - f.z);
    for (let turn = 0; turn <= 180; turn += 2) for (const side of [-1, 1]) {
      Object.assign(p, { x, z, y: plant.y, yaw: ahead + side * turn * Math.PI / 180, vx: 0, vz: 0 }); run(0.12);
      const mine = live.near?.what === 'fruit' && live.near.id.startsWith(`${plant.id}/`), all = plant.fruits.map((one) => Math.hypot(p.x - one.x, p.z - one.z) < 0.32 ? 0 : Math.abs(Math.atan2(Math.sin(Math.atan2(p.x - one.x, p.z - one.z) - p.yaw), Math.cos(Math.atan2(p.x - one.x, p.z - one.z) - p.yaw))) * 180 / Math.PI);
      if (Math.min(...all) > no) assert.ok(!mine, `${name}: offered ${turn} degrees to the side`);
      if (turn < yes && !['lying', 'knife', 'water'].includes(live.near?.what)) { offered++; assert.equal(live.near?.what, 'fruit', `${name}: not offered at ${turn} degrees`); }
    }
  }
  assert.ok(offered > 1500, `${offered}`);
});
