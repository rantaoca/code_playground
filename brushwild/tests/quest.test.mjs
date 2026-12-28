import test from 'node:test';
import assert from 'node:assert/strict';
import { newState } from '../src/core.js';
import { rng } from '../src/lib/random.js';
import { pack, unpack } from '../src/save.js';
import * as rules from '../src/quest/rules.js';
import { hold, letGo } from '../src/survive/rules.js';
import { files, life } from './life.mjs';

const { altarTakes, carve, engrave, givenFor, hasMap, hintAt, isCarved, isCovered, isOpen, leavePart, lookAtBait, lookAtDoor, makeMap, mapExists, mended, missing, newQuest, notches, objective, offer, partChance, pushIn, putInNiche, questBook, readWall, settle, takeFromNiche } = rules;
const small = questBook(files);
// The smallest game there can be: one zone with a totem, one floor, one part.
const tiny = { ...small, totems: 1, floors: small.floors.slice(0, 1), parts: { valve: small.parts.valve } };
// The whole game as the plan has it: four of everything. The rules must already count with that.
const whole = {
  ...small, totems: 4,
  floors: ['boar', 'deer', 'toad', 'lizard'].map((animal) => ({ animal, look: '', wall: '' })),
  animals: { boar: { bait: 'coconut' }, deer: { bait: 'fig' }, toad: { bait: 'mooncap' }, lizard: { bait: 'truffle' } },
  foods: { coconut: { name: 'coconut' }, fig: { name: 'night fig' }, mooncap: { name: 'mooncap' }, truffle: { name: 'ash truffle' } },
  parts: { valve: { from: 'boar', floor: 1 }, gauge: { from: 'deer', floor: 2 }, coil: { from: 'toad', floor: 3 }, handle: { from: 'lizard', floor: 4, last: true } },
};
const begin = (seed = 1) => { const state = newState(seed); state.things = { lying: [] }; state.player = {}; return state; };
const at = (state, book) => objective(state, book).text;

test('the temple only asks for animals of finished zones, and its carvings show no others', () => {
  const finished = files['data/zones.json'].map((name) => files[`data/zones/${name}.json`]).filter((zone) => zone.totem);
  assert.equal(small.floors.length, finished.length, 'one floor for each zone with a totem');
  small.floors.forEach(({ animal }, i) => { assert.ok(finished[i].animals.some(({ kind }) => kind === animal), `no finished zone has a ${animal}`); assert.ok(Object.hasOwn(small.foods, small.animals[animal].bait)); });
  const { spots } = life('carved').scene.inside; assert.deepEqual(spots.baits.map(({ floor }) => floor), small.floors.map((_, i) => i + 1));
});

test('with one zone the ? shows the right sentence in every state, word for word', () => {
  const state = begin(), say = (text) => assert.equal(at(state, tiny), text);
  say('Find something sharp.'); state.hands.right = 'knife';
  say('Look at the temple door.'); hold(state, { kind: 'leather', of: 'boar' }); say('Look at the temple door.');
  assert.equal(lookAtDoor(state), true); assert.equal(lookAtDoor(state), false); say('Take the leather to the temple door and copy the map.');
  state.things.lying.push(letGo(state)); say('Get leather from a boar.'); hold(state, state.things.lying.pop());
  assert.equal(makeMap(state), true);
  say('Find the totem at the X. Letters found: 0 of 1.');
  state.things.lying.push(letGo(state)); say('Find the totem at the X. Letters found: 0 of 1.'); assert.equal(engrave(state, 1), 'bare');
  state.things.lying.length = 0; say('Get leather from a boar.'); hold(state, { kind: 'map', of: '' });
  assert.equal(altarTakes(state, tiny), null); assert.equal(offer(state, tiny), null); assert.equal(carve(state, tiny, 1), 'known');
  assert.equal(engrave(state, 1), 'cut'); assert.equal(engrave(state, 1), 'known');
  say('Carve the letter into the temple door.'); assert.equal(altarTakes(state, tiny), null, 'the door is still closed');
  const map = letGo(state); assert.equal(carve(state, tiny, 1), 'bare'); hold(state, map); assert.equal(carve(state, tiny, 1), 'opens'); assert.equal(carve(state, tiny, 1), 'known');
  say('Lay the map on the altar.');
  assert.equal(lookAtBait(state, tiny, 1), false); assert.deepEqual(offer(state, tiny), { took: 'map', floor: 1, opens: 0 });
  say('Bring boar meat to the altar: 0 of 3.');
  hold(state, { kind: 'meat', of: 'boar' }); offer(state, tiny); say('Bring boar meat to the altar: 1 of 3.');
  assert.equal(lookAtBait(state, tiny, 1), true); say('Bring boar meat to the altar: 1 of 3. Bait: coconut.');
  hold(state, { kind: 'meat', of: 'boar' }); offer(state, tiny); assert.equal(readWall(state, tiny, 1), false);
  hold(state, { kind: 'meat', of: 'boar' }); assert.deepEqual(offer(state, tiny), { took: 'meat', floor: 1, opens: 1 });
  say('Go down and read the wall on floor 1.'); readWall(state, tiny, 1);
  say('Mend the machine. Parts: 0 of 1.');
  state.quest.left.push('valve'); hold(state, { kind: 'valve', of: '' }); assert.equal(pushIn(state, tiny, 'valve'), 'fits');
  say('Mend the machine. Parts: 1 of 1.'); assert.ok(mended(state, tiny)); state.quest.ended = true;
  say('The end, for now.');
});

test('the game as it is now: a totem and a floor for each zone, and the same sentences', () => {
  const state = begin(), say = (text) => assert.equal(at(state, small), text), many = small.totems; assert.equal(many, 3); assert.equal(small.floors.length, 3); assert.equal(Object.keys(small.parts).length, 3);
  state.hands.right = 'knife'; hold(state, { kind: 'map', of: '' }); say('Find the three totems at the X marks. Letters found: 0 of 3.');
  engrave(state, 2); say('Find the three totems at the X marks. Letters found: 1 of 3.'); assert.equal(carve(state, small, 2), 'cut'); assert.equal(state.quest.open, false);
  engrave(state, 3); say('Find the three totems at the X marks. Letters found: 2 of 3.'); assert.equal(carve(state, small, 3), 'cut'); assert.equal(state.quest.open, false);
  engrave(state, 1); say('Carve the letters into the temple door.'); assert.equal(carve(state, small, 1), 'opens'); offer(state, small);
  ['coconut', 'night fig', 'mooncap'].forEach((bait, i) => {
    const { animal } = small.floors[i]; assert.equal(isCarved(state, small, i + 1), true); if (i < 2) assert.equal(isCarved(state, small, i + 2), false, 'the next bait shows one floor earlier'); say(`Bring ${animal} meat to the altar: 0 of 3.`); lookAtBait(state, small, i + 1);
    for (let n = 0; n < 3; n++) { say(`Bring ${animal} meat to the altar: ${n} of 3. Bait: ${bait}.`); hold(state, { kind: 'meat', of: animal }); offer(state, small); }
    say(`Go down and read the wall on floor ${i + 1}.`); readWall(state, small, i + 1);
  });
  say('Mend the machine. Parts: 0 of 3.');
});

test('with four zones the same rules say what the plan says', () => {
  const state = begin(), say = (text) => assert.equal(at(state, whole), text);
  state.hands.right = 'knife'; hold(state, { kind: 'map', of: '' });
  engrave(state, 3); engrave(state, 1); say('Find the four totems at the X marks. Letters found: 2 of 4.');
  // The door takes the letters you have, in the order of the word, and waits for the rest.
  assert.deepEqual(missing(state), [1, 3]); assert.equal(carve(state, whole, 1), 'cut'); assert.equal(carve(state, whole, 2), 'known'); assert.deepEqual(missing(state), [3]); assert.equal(state.quest.open, false);
  engrave(state, 2); engrave(state, 4); say('Carve the letters into the temple door.'); assert.equal(offer(state, whole), null);
  for (const [notch, did] of [[3, 'cut'], [2, 'cut'], [4, 'opens']]) assert.equal(carve(state, whole, notch), did);
  say('Lay the map on the altar.'); offer(state, whole);
  const names = ['boar', 'deer', 'toad', 'lizard'], baits = ['coconut', 'night fig', 'mooncap', 'ash truffle'];
  names.forEach((animal, i) => {
    assert.ok(isCarved(state, whole, i + 1)); assert.equal(isCarved(state, whole, i + 2), false);
    for (const wrong of names) if (wrong !== animal) { hold(state, { kind: 'meat', of: wrong }); assert.equal(offer(state, whole), null); letGo(state); }
    lookAtBait(state, whole, i + 1);
    for (let n = 0; n < 3; n++) { say(`Bring ${animal} meat to the altar: ${n} of 3. Bait: ${baits[i]}.`); hold(state, { kind: 'meat', of: animal }); offer(state, whole); }
    say(`Go down and read the wall on floor ${i + 1}.`); assert.ok(isOpen(state, whole, i + 1)); readWall(state, whole, i + 1);
  });
  say('Mend the machine. Parts: 0 of 4.');
  // A part in a wrong socket comes back. After two tries its own socket shows the floor.
  hold(state, { kind: 'gauge', of: '' }); assert.equal(isCovered(state, whole, 'handle'), true); assert.equal(pushIn(state, whole, 'handle'), null);
  for (const socket of ['valve', 'coil']) { assert.equal(hintAt(state, whole, 'gauge'), 0); assert.equal(pushIn(state, whole, socket), 'wrong'); assert.equal(state.hands.left.kind, 'gauge'); }
  assert.equal(hintAt(state, whole, 'gauge'), 2); assert.equal(hintAt(state, whole, 'valve'), 0);
  assert.equal(pushIn(state, whole, 'gauge'), 'fits'); say('Mend the machine. Parts: 1 of 4.');
  for (const part of ['coil', 'valve', 'handle']) { hold(state, { kind: part, of: '' }); assert.equal(pushIn(state, whole, part), 'fits'); }
  assert.ok(mended(state, whole));
});

test('the seed gives every totem its own notch', () => {
  const orders = new Set();
  for (let seed = 0; seed < 200; seed++) { const list = notches(seed, 4); assert.deepEqual([...list].sort(), [1, 2, 3, 4]); assert.deepEqual(notches(seed, 4), list); orders.add(list.join('')); }
  assert.equal(orders.size, 24); assert.deepEqual(notches(5, 1), [1]);
});

test('10,000 hunts match the odds for a part, and none needs more than 30 animals', () => {
  const counts = new Array(31).fill(0), hunts = 10000, { odds } = small;
  for (let n = 0; n < hunts; n++) {
    let state = begin(`hunt ${n}`), animals = 1;
    while (!leavePart(state, small, 'boar')) {
      animals++;
      assert.equal(state.quest.misses.boar, animals - 1);
      // Now and then the game is closed in between. The misses are still there.
      if (n % 5 === 0 && animals % 3 === 0) { const data = JSON.parse(JSON.stringify(pack(Object.assign(state, { player: { x: 1, z: 1, yaw: 0, pitch: 0, health: 90, water: 90 } })))); state = begin(state.seed); assert.ok(unpack(data, state, files)); }
    }
    assert.ok(animals <= odds.most); counts[animals]++;
    assert.equal(leavePart(state, small, 'boar'), null, 'it comes only once');
  }
  let still = 1, worst = 0;
  for (let k = 1; k <= 30; k++) {
    const expected = still * partChance(k - 1, odds), spread = Math.sqrt(expected * (1 - expected) / hunts);
    worst = Math.max(worst, Math.abs(counts[k] / hunts - expected) / Math.max(spread, 1e-4));
    still *= 1 - partChance(k - 1, odds);
  }
  assert.ok(worst < 4, `off by ${worst.toFixed(1)} standard deviations`);
  assert.equal(partChance(0, odds), odds.chance); assert.equal(partChance(9, odds), odds.chance); assert.ok(Math.abs(partChance(10, odds) - odds.chance - 0.05) < 1e-9); assert.equal(partChance(29, odds), 1);
  assert.equal(partChance(29, { ...odds, grows: 0 }), 1, 'the 30th always');
  const longest = counts.findLastIndex((n) => n > 0), mean = counts.reduce((sum, n, k) => sum + n * k, 0) / hunts;
  console.log(`# parts: ${(counts[1] / 100).toFixed(1)}% from the first animal, ${mean.toFixed(2)} animals on average, ${longest} at most`);
});

test('an animal without a part leaves none and counts nothing', () => {
  const state = begin(); assert.equal(leavePart(state, small, 'crab'), null); assert.deepEqual(state.quest.misses, {});
});

// A small world without places: what lies around, and what you can do. Everything random goes through the real rules.
function world(seed, book) {
  const random = rng(seed), state = begin(seed), lying = () => state.things.lying, { quest } = { get quest() { return state.quest; } };
  void quest;
  const me = {
    state, random,
    beat(kind) { if (!mapExists(state)) lying().push({ kind: 'leather', of: kind }); lying().push({ kind: 'meat', of: kind }); const part = leavePart(state, book, kind); if (part) lying().push({ kind: part, of: '' }); },
    pick(find) { const i = lying().findIndex(find); if (i < 0 || state.hands.left) return false; hold(state, lying()[i]); lying().splice(i, 1); return true; },
    drop() { const thing = letGo(state); if (thing) lying().push(thing); },
    lose(kind) { state.things.lying = lying().filter((one) => one.kind !== kind); },
    // What the world never gives back by itself: rubbish that animals left. Parts are never cleared away.
    clear() { state.things.lying = lying().filter((one) => Object.hasOwn(book.parts, one.kind)); },
    load() {
      const data = JSON.parse(JSON.stringify({ quest: state.quest, hands: state.hands, things: state.things, tally: state.tally }));
      Object.assign(state, data); settle(state, book);
    },
  };
  return me;
}
const parts = (state, book) => Object.keys(book.parts).map((name) => (state.hands.left?.kind === name ? 1 : 0) + state.things.lying.filter((one) => one.kind === name).length + state.quest.niche.filter((one) => one === name).length + state.quest.sockets.filter((one) => one === name).length);

// Does only what the ? says, with presses that exist. Returns how many steps it took to the end.
function follow(me, book) {
  const { state } = me, q = () => state.quest, empty = () => { if (state.hands.left) me.drop(); };
  for (let step = 1; step < 900; step++) {
    const { id } = objective(state, book), [what, n] = id.split(' '), floor = Number(n);
    if (what === 'end') return step;
    if (what === 'knife') state.hands.right = 'knife';
    else if (what === 'door') assert.ok(lookAtDoor(state)); else if (what === 'leather') { empty(); if (!me.pick((one) => one.kind === 'leather')) me.beat('boar'); } else if (what === 'copy') assert.ok(makeMap(state));
    else if (what === 'carve') { if (state.hands.left?.kind !== 'map') { empty(); assert.ok(me.pick((one) => one.kind === 'map'), 'the map lies somewhere'); } assert.match(carve(state, book, missing(state)[0]), /cut|opens/); }
    else if (what === 'totems') { if (state.hands.left?.kind !== 'map') { empty(); assert.ok(me.pick((one) => one.kind === 'map'), 'the map lies somewhere'); } const next = Array.from({ length: book.totems }, (_, i) => i + 1).find((i) => !q().letters.includes(i)); assert.equal(engrave(state, next), 'cut'); } else if (what === 'altar') { if (state.hands.left?.kind !== 'map') { empty(); assert.ok(me.pick((one) => one.kind === 'map')); } assert.equal(offer(state, book).took, 'map'); } else if (what === 'offer') {
      const { animal } = book.floors[floor - 1], good = (one) => one.kind === 'meat' && one.of === animal;
      if (!state.hands.left || !good(state.hands.left)) { empty(); if (!me.pick(good)) { me.beat(animal); continue; } }
      assert.equal(offer(state, book).took, 'meat');
    } else if (what === 'read') assert.ok(readWall(state, book, floor));
    else if (what === 'mend') {
      if (mended(state, book)) { state.quest.ended = true; continue; }
      const part = Object.keys(book.parts).find((name) => !q().sockets.includes(name) && !isCovered(state, book, name));
      if (state.hands.left?.kind !== part) { empty(); if (!q().left.includes(part)) { me.beat(book.parts[part].from); continue; } assert.ok(me.pick((one) => one.kind === part) || takeFromNiche(state, part), `${part} is there`); }
      assert.equal(pushIn(state, book, part), 'fits');
    }
  }
  return Infinity;
}

test('no order of picking up, dropping, dying, reloading, losing the map or offering early gets the quest stuck', () => {
  let most = 0, tried = 0, maps = 0, opened = 0;
  for (const [name, book, times] of /** @type {[string, any, number][]} */ ([['one zone', small, 4000], ['four zones', whole, 2000]])) for (let n = 0; n < times; n++) {
    const me = world(n + 1, book), { state, random } = me, kinds = book.floors.map(({ animal }) => animal), names = Object.keys(book.parts);
    if (random() < 0.9) state.hands.right = 'knife';
    // Two in three begin later, so what comes after the map and after the door is tried in every order too.
    const all = Array.from({ length: book.totems }, (_, i) => i + 1);
    if (n % 3 === 1) { state.quest.letters = all.filter(() => random() < 0.8); hold(state, { kind: 'map', of: '' }); } else if (n % 3 === 2) { Object.assign(state.quest, { letters: [...all], word: [...all], open: true, laid: random() < 0.6 }); if (!state.quest.laid) hold(state, { kind: 'map', of: '' }); }
    settle(state, book);
    for (let k = 0, long = random() * 120; k < long; k++) {
      tried++;
      const what = random.pick(['beat', 'beat', 'pick', 'pick', 'pick', 'drop', 'die', 'load', 'map', 'letter', 'look', 'carve', 'altar', 'altar', 'altar', 'read', 'bait', 'niche', 'take', 'push', 'push', 'losemap', 'clear', 'drink', 'knife']);
      if (what === 'beat') me.beat(random.pick(kinds));
      else if (what === 'pick') me.pick(() => random() < 0.3);
      else if (what === 'drop' || what === 'die') me.drop();
      else if (what === 'load') me.load();
      else if (what === 'map') { if (makeMap(state)) maps++; } else if (what === 'letter') { const before = state.hands.left?.kind, did = engrave(state, 1 + Math.floor(random() * book.totems)); assert.equal(did === 'bare', before !== 'map' || state.hands.right !== 'knife'); } else if (what === 'altar') offer(state, book);
      else if (what === 'look') lookAtDoor(state);
      else if (what === 'carve') { const notch = 1 + Math.floor(random() * book.totems), had = state.quest.letters.includes(notch), done = carve(state, book, notch); assert.ok(!['cut', 'opens'].includes(done) || had); if (state.quest.open) opened++; }
      else if (what === 'read') readWall(state, book, 1 + Math.floor(random() * kinds.length));
      else if (what === 'bait') lookAtBait(state, book, 1 + Math.floor(random() * kinds.length));
      else if (what === 'niche') putInNiche(state, book);
      else if (what === 'take') takeFromNiche(state, random.pick(names));
      else if (what === 'push') pushIn(state, book, random.pick(names));
      else if (what === 'losemap') me.lose('map');
      else if (what === 'clear') me.clear();
      else if (what === 'drink') state.tally.drunk++;
      else state.hands.right = 'knife';
      parts(state, book).forEach((count, i) => assert.equal(count, state.quest.left.includes(names[i]) ? 1 : 0, `${names[i]} is there ${count} times after ${what}`));
      assert.ok(state.things.lying.filter((one) => one.kind === 'map').length + (state.hands.left?.kind === 'map' ? 1 : 0) + (state.quest.laid ? 1 : 0) <= 1, `more than one map after ${what}`);
      for (let floor = 1; floor <= kinds.length; floor++) assert.ok(givenFor(state, floor) <= book.need);
      const { quest: q } = state; assert.equal(q.open, q.word.length === book.totems); assert.ok(q.word.every((n) => q.letters.includes(n))); if (!q.open) assert.ok(!q.laid && !q.given.length, `something lies on the altar behind the closed door after ${what}`);
    }
    const steps = follow(me, book);
    assert.ok(steps < 900, `${name} ${n} is stuck at: ${at(state, book)}`);
    most = Math.max(most, steps);
    assert.ok(!hasMap(state) || state.quest.laid);
  }
  console.log(`# ${tried} random actions in 6000 games, ${maps} maps made, the door opened in ${opened} moments, at most ${most} steps to the end after that`);
});

test('a damaged save still has each part exactly once', () => {
  for (let n = 0; n < 500; n++) {
    const random = rng(n + 3), state = begin(n), some = (list) => list.filter(() => random() < 0.4), names = Object.keys(whole.parts);
    state.quest = { ...newQuest(), left: some(names), niche: some([...names, 'old', 'valve']), sockets: some([...names, 'coil']), letters: [1, 1, 9], word: some([1, 1, 2, 9]), laid: random() < 0.3 };
    for (const name of some(names)) state.things.lying.push({ kind: name, of: '' });
    for (let i = 0; i < 3; i++) if (random() < 0.3) state.things.lying.push({ kind: 'map', of: '' });
    if (random() < 0.5) hold(state, { kind: random.pick([...names, 'map']), of: '' });
    const { left } = state.quest; settle(state, whole);
    parts(state, whole).forEach((count, i) => { assert.equal(count, state.quest.left.includes(names[i]) ? 1 : 0); assert.ok(!left.includes(names[i]) || count === 1); });
    const had = state.things.lying.filter((one) => one.kind === 'map').length + (state.hands.left?.kind === 'map' ? 1 : 0); assert.ok(had <= (state.quest.laid ? 0 : 1), `${had} maps`);
    assert.deepEqual(state.quest.letters, state.quest.laid ? [1, 2, 3, 4] : [1]); assert.equal(state.quest.open, state.quest.laid); assert.ok(state.quest.word.every((n) => state.quest.letters.includes(n)));
    assert.ok(follow({ ...world(n, whole), state, drop() { const thing = letGo(state); if (thing) state.things.lying.push(thing); }, pick(find) { const i = state.things.lying.findIndex(find); if (i < 0 || state.hands.left) return false; hold(state, state.things.lying[i]); state.things.lying.splice(i, 1); return true; }, beat(kind) { state.things.lying.push({ kind: 'leather', of: kind }, { kind: 'meat', of: kind }); const part = leavePart(state, whole, kind); if (part) state.things.lying.push({ kind: part, of: '' }); } }, whole) < 900);
  }
});
