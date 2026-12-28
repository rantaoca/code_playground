import test from 'node:test';
import assert from 'node:assert/strict';
import { newState } from '../src/core.js';
import { rng } from '../src/lib/random.js';
import { KEPT, makeSaves, pack, unpack, VERSION } from '../src/save.js';
import { files, island, life, read } from './life.mjs';

// A browser's store: only text survives.
const memory = () => { const kept = new Map(); return { kept, get: (name) => { try { return JSON.parse(kept.get(name) ?? 'null'); } catch { return null; } }, set: (name, value) => { kept.set(name, JSON.stringify(value)); } }; };
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// An island where a lot has happened: things picked and dropped, bait laid, a boar beaten and one that ran away.
function busy(seed) {
  const a = life(seed, newState(seed), {}, { herd: true }), { state, p, list, core, run, press, toFood, go } = a;
  p.x = p.z = 999; run(1.5);
  toFood(); press('touch', 1); go(p.x + 4, p.z); press('drop', 1);
  toFood(); press('touch', 1); press('bait', 4); go(p.x + 3, p.z + 1); press('drop', 1);
  toFood(); press('touch', 1);
  p.health = 41; p.water = 63; state.known.coconut = true;
  const [gone, ran] = list;
  gone.state.health = 0; gone.state.lies = 1; state.tally.beaten = 1; state.won.boar = 3;
  p.x = ran.at.x + 3; p.z = ran.at.z; ran.state.health = 2; ran.flee(); run(25, () => ran.state.flee?.stage === 'spent');
  p.x += 0.5; run(0.2);
  assert.equal(ran.state.flee?.stage, 'spent');
  core.each('stop');
  return a;
}
const again = (state) => { const store = memory(), saves = makeSaves(store), next = newState(state.seed); saves.write(state); return { ok: saves.restore(next, files), next, store }; };

test('what a food does to you goes on after a reload, but only what the game knows', () => {
  const { state, p } = life('save 4', newState('save 4'));
  p.effect = { of: 'seagrapes', word: 'Wader', wades: true, lasts: 90, left: 41.5 }; state.known.starkelp = true;
  const { next, store } = again(state); assert.equal(next.player.effect.left, 41.5); assert.equal(next.player.effect.wades, true); assert.equal(next.known.starkelp, true);
  const kept = JSON.parse(store.kept.get('saves')), one = kept.islands?.[0] ?? kept[0], put = (effect) => { const now = JSON.parse(JSON.stringify(kept)); (now.islands?.[0] ?? now[0]).player.effect = effect; store.set('saves', now); const fresh = newState('save 4'); makeSaves(store).restore(fresh, files); return fresh.player.effect; };
  assert.ok(one.player.effect && !('wades' in one.player.effect), 'only which and how long is kept');
  assert.equal(put({ of: 'seagrapes', left: 9999 }).left, 90); for (const bad of [{ of: 'coconut', left: 5 }, { of: 'toString', left: 5 }, { of: 'seagrapes', left: 'x' }, 7, null, []]) assert.equal(put(bad) ?? null, null, JSON.stringify(bad));
});

test('a reload brings everything back: you, your hand, what lies around, and every animal', () => {
  for (const seed of ['save 1', 'save 2', 'save 3']) {
    const { state, p, list } = busy(seed), { ok, next, store } = again(state);
    assert.ok(ok);
    assert.ok(store.kept.get('saves').length < 9000, `${store.kept.get('saves').length} letters`);
    const b = life(seed, next, {}, { herd: true, start: false });
    assert.ok(far(b.p, p) < 0.02 && Math.abs(b.p.yaw - p.yaw) < 0.01); assert.equal(b.p.health, 41); assert.ok(Math.abs(b.p.water - p.water) < 0.01);
    assert.deepEqual(b.state.hands, { right: 'knife', left: { kind: 'food', of: 'coconut' } }); assert.equal(b.state.things.knife.taken, true);
    assert.deepEqual(b.state.things.lying.map(({ id, kind, of, mine }) => ({ id, kind, of, mine })), state.things.lying.map(({ id, kind, of, mine }) => ({ id, kind, of, mine })));
    b.state.things.lying.forEach((one, i) => { const was = state.things.lying[i]; assert.ok(far(one, was) < 0.02 && Math.abs(one.y - was.y) < 0.02); assert.equal(one.wet, was.wet); });
    assert.deepEqual(Object.keys(b.state.things.picked), Object.keys(state.things.picked)); assert.equal(b.live.grown(Object.keys(state.things.picked)[0]) < 1, true);
    assert.deepEqual(b.state.tally, state.tally); assert.deepEqual(b.state.known, state.known); assert.deepEqual(b.state.won, { boar: 3 });
    assert.equal(b.list.length, list.length); assert.ok(b.list.every((me) => me.state.kind !== 'turtle' || me.state.tracks.length > 0), 'turtles are at their food again, with a track');
    for (const [i, me] of b.list.entries()) { const was = state.animals[me.state.id]; assert.equal(me.state.seed, was.seed); assert.ok(me.state.kind === 'turtle' || far(me.state, was) < 0.02); assert.equal(me.state.lies === undefined, was.lies === undefined, `animal ${i}`); }
    const ran = b.list[1]; assert.equal(ran.state.flee.stage, 'spent'); assert.ok(ran.state.trail.length >= 9);
    // Life goes on: it waits there until you find it, and you can eat what you hold.
    b.run(3); assert.equal(ran.state.flee?.stage, 'spent'); assert.ok(far(ran.at, state.animals[ran.state.id]) < 0.3);
    b.press('use', 9); assert.ok(b.p.health > 41); assert.equal(b.state.hands.left, null);
    b.go(ran.at.x + 3, ran.at.z); b.run(1); assert.equal(ran.state.flee, undefined);
    b.core.each('stop');
  }
});

test('saved while it runs: it is still on the run, or already hiding', () => {
  const a = life('runner', newState('runner'), {}, { herd: true }), { p, list, run } = a; run(0.2);
  const me = list[0]; p.x = me.at.x + 3; p.z = me.at.z; me.state.health = 2; me.flee(); run(2);
  const { ok, next } = again(a.state); assert.ok(ok);
  const b = life('runner', next, {}, { herd: true, start: false }); assert.equal(b.list[0].state.flee.stage, 'run');
  assert.ok(b.run(40, () => b.list[0].state.flee?.stage === 'spent')); assert.ok(b.list[0].state.fled);
});

test('saved in the moment you fell, you wake on the beach', () => {
  const { state, p } = life('fell'); p.health = 0; p.water = 3; p.x += 30;
  const { ok, next } = again(state); assert.ok(ok);
  const b = life('fell', next, {}, { start: false }), { start } = island('fell').island;
  assert.equal(b.p.health, 50); assert.equal(b.p.water, 50); assert.ok(far(b.p, start) < 0.01); assert.equal(b.state.tally.woken, 1);
});

test('no save can stop the game: broken, foreign, newer and older ones', () => {
  const { state } = busy('save 1'), good = pack(state), fresh = JSON.stringify(newState('save 1'));
  const load = (data) => { const store = memory(); store.set('saves', [data]); const next = newState('save 1'), ok = makeSaves(store).restore(next, files); return { ok, next, store }; };
  // What can't be used at all is set aside, and the game starts anew.
  for (const bad of [{ seed: 'save 1' }, { ...good, v: VERSION + 1 }, { ...good, v: 'x' }, { ...good, seed: { toString: 1 } }]) {
    const { ok, next, store } = load(bad); assert.equal(ok, false); assert.equal(JSON.stringify(next), fresh); if (bad.seed === 'save 1') { assert.deepEqual(store.get('saves'), []); assert.ok(store.get('oldsave')); }
  }
  for (const text of ['', '{', '"x"', '[null, 3, "a", [], {}]', '{"seed":1}', '[{"seed":{"toString":1}}]']) { const store = memory(); store.kept.set('saves', text); const next = newState('save 1'), saves = makeSaves(store); assert.doesNotThrow(() => saves.seed); assert.equal(saves.restore(next, files), false); saves.write(state); assert.equal(saves.seed, 'save 1'); }
  // One from before there were things, animals or thirst: the rest is as in a new game.
  const { ok, next } = load({ v: 1, seed: 'save 1', player: { x: 5, z: 6 } }); assert.ok(ok);
  const b = life('save 1', next, {}, { herd: true, start: false }); assert.equal(b.p.health, 100); assert.equal(b.p.water, 100); assert.equal(b.state.things.knife.taken, false); assert.ok(b.list.length > 3); b.run(2);
  // Without a place you stand on the beach, with everything else as it was.
  for (const player of [null, { x: 'NaN', z: 1 }]) { const c = load({ ...good, player }); assert.ok(c.ok); const d = life('save 1', c.next, {}, { start: false }); assert.ok(far(d.p, island('save 1').island.start) < 0.01); assert.ok(d.state.hands.left); }
  // A food that no longer exists is gone from the hand and the ground, and nothing else is.
  const old = structuredClone(good); old.hands.left.of = 'durian'; old.things.lying[0].of = 'durian';
  const cut = load(old); assert.ok(cut.ok); assert.equal(cut.next.hands.left, null); assert.equal(cut.next.things.lying.length, good.things.lying.length - 1);
});

test('a save with any value damaged still starts a game that runs', () => {
  const { state } = busy('save 2'), good = pack(state), random = rng(4), junk = [null, undefined, -1, 1e99, 'x', '__proto__', [], {}, [[]], true, 0, { x: 1 }, NaN];
  let loaded = 0;
  for (let n = 0; n < 160; n++) {
    const data = JSON.parse(JSON.stringify(good));
    for (let k = 0; k < 1 + n % 4; k++) { // somewhere in it, one to four times
      let at = data; for (;;) { const keys = Object.keys(at), key = keys[Math.floor(random() * keys.length)]; if (key === undefined) break; if (typeof at[key] === 'object' && at[key] && random() < 0.8) { at = at[key]; continue; } at[key] = structuredClone(junk[Math.floor(random() * junk.length)]); break; }
    }
    const store = memory(); store.set('saves', [data]);
    const next = newState('save 2'), ok = makeSaves(store).restore(next, files);
    assert.equal(ok, data.v === VERSION && data.seed === 'save 2', 'only a wrong version or island makes all of it useless'); if (ok) loaded++;
    const b = life('save 2', next, {}, { herd: true, start: false }), where = JSON.stringify(data);
    b.run(0.3); if (n % 8 === 0) { b.press('touch', 1); b.press('drop', 1); b.press('use', 5); b.run(4); }
    for (const x of [b.p.x, b.p.y, b.p.z, b.p.yaw, b.p.health, b.p.water]) assert.ok(Number.isFinite(x), where);
    for (const me of b.list) assert.ok(Number.isFinite(me.at.x + me.at.z + me.at.yaw), where);
    b.core.each('stop');
  }
  console.log(`# ${loaded} of 160 damaged saves were used, the others set aside`);
});

test('the last islands are kept apart, the newest first', () => {
  const store = memory(), saves = makeSaves(store);
  assert.equal(saves.seed, null);
  for (let i = 0; i < KEPT + 2; i++) { const { state } = life('save 1'); state.seed = `isle ${i}`; state.player.health = 10 + i; saves.write(state); }
  assert.equal(store.get('saves').length, KEPT); assert.equal(saves.seed, `isle ${KEPT + 1}`);
  const next = newState(`isle ${KEPT}`); assert.ok(saves.restore(next, files)); assert.equal(next.player.health, 10 + KEPT);
  assert.equal(saves.restore(newState('isle 0'), files), false);
});

test('a save from before the temple had a door: with a map you have seen the door, and a map on the altar means that it is open', () => {
  const good = JSON.stringify(pack(busy('save 1').state)), { hands } = JSON.parse(good);
  const load = (quest, more) => { const old = JSON.parse(good); Object.assign(old, more); old.quest = { ...old.quest, ...quest }; delete old.quest.looked; delete old.quest.word; delete old.quest.open; const next = newState('save 1'); assert.ok(unpack(old, next, files)); return next.quest; };
  const kept = ({ looked, word, open, laid }) => ({ looked, word, open, laid }), nothing = { looked: false, word: [], open: false, laid: false };
  assert.deepEqual(kept(load({}, { hands: { ...hands, left: { kind: 'leather', of: 'boar' } } })), nothing);
  assert.deepEqual(kept(load({ letters: [1] }, { hands: { ...hands, left: { kind: 'map', of: '' } } })), { ...nothing, looked: true });
  assert.deepEqual(kept(load({ letters: [1], laid: true, given: [2] }, { hands: { ...hands, left: null } })), { looked: true, word: [1, 2, 3], open: true, laid: true });
});

test('a save from before the quest loads, with the quest at its start and everything else as it was', () => {
  const { state, p } = busy('save 1'), old = pack(state); delete old.quest; delete old.tally.drunk; delete old.tally.dropped; delete old.won; old.tally.spared = 2;
  const store = memory(); store.set('saves', [old]); const next = newState('save 1'); assert.ok(makeSaves(store).restore(next, files));
  assert.deepEqual(next.quest, newState('x').quest); assert.equal(next.tally.beaten, 1); assert.equal(next.tally.drunk, 0); assert.equal(next.won.boar, 3, 'boars you won against count');
  const b = life('save 1', next, {}, { herd: true, start: false }); assert.ok(far(b.p, p) < 0.02 && b.p.room === null); assert.equal(b.state.things.lying.length, state.things.lying.length); b.run(1); b.core.each('stop');
});

test('saved inside the temple, you stand there again, and so does what you put down', () => {
  const a = life('save 1'), { inside } = a.scene, { p } = a, at = inside.world(1.6, 28); inside.gates.forEach((gate) => { gate.open = true; });
  for (const room of ['hall', 'stairs 1', 'floor 1', 'floor 2', 'machine']) {
    const space = inside.byName.get(room), u = room === 'stairs 1' ? 0.4 : 2.6, v = (space.v0 + space.v1) / 2 - 1.2, { x, z } = inside.world(u, v); Object.assign(p, { x, z, room, y: inside.floorAt(room, x, z) });
    a.state.hands.left = { kind: 'leather', of: 'boar' }; a.press('drop', 1); assert.equal(a.state.hands.left, null);
    const { next } = again(a.state), b = life('save 1', next, {}, { start: false }), last = b.state.things.lying.at(-1), was = a.state.things.lying.at(-1);
    assert.equal(b.p.room, room); assert.ok(Math.abs(b.p.y - p.y) < 0.03); assert.equal(last.room, was.room); assert.ok(Math.abs(last.y - was.y) < 0.03 && !last.wet);
    b.run(0.5); assert.equal(b.p.room, room);
  }
  // A room that doesn't exist: you are outside, never in a wall.
  const data = pack(a.state); data.player.room = 'cellar'; data.things.lying[0].room = 'attic'; const store = memory(); store.set('saves', [data]); const next = newState('save 1'); makeSaves(store).restore(next, files);
  const c = life('save 1', next, {}, { start: false }); c.run(0.5); assert.equal(c.p.room, null); assert.equal(c.state.things.lying[0].room, undefined);
  void at;
});

// saves-2.json has you and your things where the jungle is now: at its totem, in its pool, in a stream, in the rock, in a trunk.
// saves-3.json has them where the marsh is: at its totem, in deep water, in mud, in a trunk. There, everything comes to firm ground.
test('a save from an older island: you, your things and the animals stand at a sensible place on this one', () => {
  let moved = 0, all = 0;
  for (const { what, save } of [1, 2, 3].flatMap((version) => read(`tests/made/saves-${version}.json`)).filter((one) => one.save.seed.startsWith('old'))) {
    const store = memory(), next = newState(save.seed), name = `${save.seed}, ${what}`; store.set('saves', [save]); assert.ok(makeSaves(store).restore(next, files));
    const b = life(save.seed, next, {}, { herd: true, start: false }), { island } = b.scene, { mover } = b.core.get('animals'); b.run(0.5);
    const sane = (one) => island.pondEdge(one.x, one.z) < 0 || island.inland(one.x, one.z) < 6 ? island.inland(one.x, one.z) > -22 && island.cliffAt(one.x, one.z) < 0.4 : mover.free(one.x, one.z, 0.2);
    const marsh = island.zones.list[3], firm = (one) => save.v < 3 || island.zones.at(one.x, one.z) !== marsh.k || (mover.free(one.x, one.z, 0.2) && island.pondEdge(one.x, one.z) > 0 && island.zones.mud(one.x, one.z) < 0.3);
    for (const one of [b.p, ...b.state.things.lying]) assert.ok(firm(one), `${name}: in water or mud at ${one.x}, ${one.z}`);
    if (save.v === 3) assert.deepEqual(b.state.quest.letters, [b.scene.totems[1].notch], `${name}: the letter of the same totem`);
    assert.ok(sane(b.p), `${name}: you stand at ${b.p.x}, ${b.p.z}`); if (far(b.p, save.player) > 1) moved++;
    assert.equal(b.p.health, save.player.health); assert.deepEqual(b.state.hands, save.hands); assert.equal(b.state.quest.looked, true);
    assert.deepEqual(b.state.things.lying.map(({ id, kind, of }) => [id, kind, of]), save.things.lying.map(({ id, kind, of }) => [id, kind, of]));
    for (const one of b.state.things.lying) { all++; assert.ok(sane(one), `${name}: ${one.kind} at ${one.x}, ${one.z}`); if (far(one, save.things.lying.find(({ id }) => id === one.id)) > 1) moved++; }
    for (const me of b.list) { assert.ok(mover.free(me.state.home.x, me.state.home.z, 0.3), `${name}: ${me.state.id} lives in a bad place`); assert.ok(me.state.lies !== undefined || mover.free(me.at.x, me.at.z, 0.2), `${name}: ${me.state.id}`); const was = save.animals[me.state.id]; if (was) { assert.equal(me.state.seed, was.seed); assert.equal(me.state.lies === undefined, was.lies === undefined); } }
    // You can walk away from there.
    const from = { x: b.p.x, z: b.p.z }; b.input.z = 1; b.p.yaw = Math.atan2(b.p.x, b.p.z); b.run(4); assert.ok(far(from, b.p) > 3, `${name}: stuck at ${from.x}, ${from.z}`);
    b.core.each('stop');
  }
  console.log(`# ${moved} of ${all} things and players were moved to a better place`);
});
