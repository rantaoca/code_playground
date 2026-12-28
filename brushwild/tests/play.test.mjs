// The quest played with the game's own modules: walking, hands, saving and what each button does at each place.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newState } from '../src/core.js';
import { rng } from '../src/lib/random.js';
import * as rules from '../src/quest/rules.js';
import { whereIs } from '../src/quest/where.js';
import { makeSaves } from '../src/save.js';
import { files, life, read } from './life.mjs';

const SEED = 'quest', book = rules.questBook(files), LETTERS = Array.from({ length: book.totems }, (_, i) => i + 1), FLOORS = book.floors.map((_, i) => i + 1), PARTS = Object.keys(book.parts), store = () => { const kept = new Map(); return { get: (name) => (kept.has(name) ? JSON.parse(kept.get(name)) : null), set: (name, value) => kept.set(name, JSON.stringify(value)) }; };

// Someone on the island who can go anywhere at once, but does everything else with the buttons.
function tester(state = newState(SEED)) {
  let a = life(SEED, state, {}, { story: true, start: !state.awake });
  const me = {
    get a() { return a; }, get s() { return a.state; }, get q() { return a.state.quest; }, get inside() { return a.scene.inside; }, get now() { return a.core.get('quest').now; }, get near() { a.run(0.12); return a.live.near; },
    reload() { const kept = store(); makeSaves(kept).write(a.state); const next = newState(SEED); assert.ok(makeSaves(kept).restore(next, files)); a = life(SEED, next, {}, { story: true, start: next.hands.right === 'knife' }); a.run(0.2); },
    // Stands somewhere and looks at a place. Only where you could walk to.
    at(room, u, v, look, y = null) {
      if (room && !me.inside.reached().has(room)) return false;
      const spot = me.inside.world(u, v), to = me.inside.world(...look); assert.ok(!room || me.inside.stand(u, v, me.inside.floorIn(me.inside.byName.get(room), v)), `${room} ${u} ${v}`);
      Object.assign(a.p, { x: spot.x, z: spot.z, room, vx: 0, vz: 0 }); a.p.y = room ? me.inside.floorAt(room, spot.x, spot.z) : a.scene.island.floor(spot.x, spot.z);
      a.p.yaw = Math.atan2(spot.x - to.x, spot.z - to.z); a.p.pitch = y === null ? 0 : Math.atan2(y - a.p.y - 1.62, Math.hypot(spot.x - to.x, spot.z - to.z)); a.run(0.12); return true;
    },
    out(x, z, to, pitch = -0.3) { Object.assign(a.p, { x, z, room: null, vx: 0, vz: 0, pitch }); a.p.y = a.scene.island.floor(x, z); a.p.yaw = Math.atan2(x - to.x, z - to.z); a.run(0.12); },
    totem(i = 0) { const one = a.scene.totems[i]; me.out(one.x + one.face.x * 1.5, one.z + one.face.z * 1.5, one, 0); },
    altar() { const { altar } = me.inside.spots; return me.at('hall', altar.u, altar.v1 + 0.6, [altar.u, altar.v], altar.y + 1); },
    wall(floor) { const one = me.inside.spots.walls[floor - 1]; return me.at(one.room, one.u, one.v + one.face * 2, [one.u, one.v], one.y); },
    carving(floor) { const one = me.inside.spots.baits[floor - 1]; return me.at(one.room, one.u, one.v + one.face * 1, [one.u, one.v], one.y); },
    niche(i) { const one = me.inside.spots.niches[i]; return me.at('hall', one.u, one.v + 1, [one.u, one.v], one.y); },
    bench() { const one = me.inside.spots.bench; return me.at(one.room, one.u + 1, one.v, [one.u, one.v], one.y + 0.9); },
    socket(i) { const one = me.inside.spots.sockets, u = one.u + (i - (Object.keys(book.parts).length - 1) / 2) * one.gap; return me.at(one.room, u, one.v + one.face * 1, [u, one.v], one.y + 0.95); },
    // In front of the door, or of a slot in it. Outside, wherever you can walk to.
    door(far = 2.4) { const { door } = me.inside.spots, at = me.inside.world(door.u, door.v + far); me.out(at.x, at.z, me.inside.world(door.u, door.v), 0); return !me.q.open; },
    hunt(kind = 'boar') { const x = a.p.room ? 0 : a.p.x, at = a.p.room ? a.scene.island.place(12, 3) : { x, z: a.p.z }; if (a.p.room) me.out(at.x, at.z, { x: at.x, z: at.z - 1 }); a.core.emit('leaves', { at: { x: a.p.x, z: a.p.z - 1.2, yaw: 0 }, state: { kind } }); a.run(0.2); },
    // Holds the button at the door, for as long as it takes to copy the map.
    make(seconds = 6) { a.input.hold('touch', true); a.press('touch', seconds); a.input.hold('touch', false); a.run(0.1); },
    touch: (seconds = 1.2) => a.press('touch', seconds),
    // Takes a thing that lies around, with the same button as anything else.
    fetch(kind, of = null) {
      const right = (x) => x?.kind === kind && (!of || x.of === of);
      for (let i = 0; i < 40 && !right(me.s.hands.left); i++) {
        const one = me.s.things.lying.find(right); if (!one) return false;
        if (me.s.hands.left) { const at = a.scene.island.place(9 + i, 6); me.out(at.x, at.z, { x: at.x, z: at.z - 1 }); a.press('drop', 0.6); }
        if (one.room) { const { u, v } = me.inside.local(one.x, one.z); let ok = false; for (let k = 0; k < 24 && !ok; k++) { const w = k / 8 * 6.283, r = k < 8 ? 0.25 : k < 16 ? 0.6 : 1; if (me.inside.stand(u + Math.cos(w) * r, v + Math.sin(w) * r, one.y)?.name === one.room) ok = me.at(one.room, u + Math.cos(w) * r, v + Math.sin(w) * r, [u, v], one.y); } } else me.out(one.x + 0.05, one.z, one, -1.4);
        if (me.near?.what === 'lying' || me.near?.takes) me.touch(); else a.run(0.3);
      }
      return right(me.s.hands.left);
    },
    free() { if (me.s.hands.left) { const at = a.scene.island.place(12, 5); me.out(at.x, at.z, { x: at.x, z: at.z - 1 }); a.press('drop', 0.6); } },
  };
  return me;
}

// Does what the ? says, once.
function follow(me) {
  if (me.a.p.health <= 0) me.a.run(3);
  me.a.p.water = 90;
  const { id } = me.now, [what, floor] = id.split(' '), { s, q } = me;
  if (what === 'knife') { const { knife } = me.a.scene.island; me.out(knife.x + 0.6, knife.z, knife, -0.6); me.touch(2); }
  else if (what === 'door') { assert.ok(me.door()); assert.equal(me.near?.label, 'Look'); me.touch(0.3); }
  else if (what === 'leather') { if (!s.things.lying.some((one) => one.kind === 'leather')) { me.free(); me.hunt(); } assert.ok(me.fetch('leather'), 'no leather'); }
  else if (what === 'copy') { me.door(); assert.equal(me.near?.label, 'Copy the map'); me.make(); }
  else if (what === 'totems') { assert.ok(me.fetch('map'), 'no map'); for (const totem of me.a.scene.totems) if (!q.letters.includes(totem.notch)) { me.totem(totem.i); assert.equal(me.near?.label, 'Cut the letter into the map'); me.touch(4.5); if (!s.hands.left) return; } }
  else if (what === 'carve') { assert.ok(me.fetch('map'), 'no map'); me.door(); assert.match(String(me.near?.label), /^Cut the letters? into the door$/); me.touch(6); me.a.run(8); }
  else if (what === 'altar') { assert.ok(me.fetch('map'), 'no map'); for (let i = 0; i < 5 && !me.inside.way.open; i++) me.a.run(1); assert.ok(me.altar(), 'the altar is out of reach'); assert.equal(me.near?.label, 'Lay the map on the altar'); me.touch(); }
  else if (what === 'offer') { const { animal } = book.floors[Number(floor) - 1], good = (one) => one?.kind === 'meat' && one.of === animal; if (!s.things.lying.some(good) && !good(s.hands.left)) { me.free(); me.hunt(animal); } assert.ok(me.fetch('meat', animal), 'no meat'); me.altar(); assert.equal(me.near?.label, 'Lay the meat on the altar'); me.touch(); me.a.run(4); }
  else if (what === 'read') { me.a.run(4); assert.ok(me.wall(Number(floor)), 'the wall is out of reach'); assert.equal(me.near?.label, 'Read the wall'); me.touch(); me.a.run(4); }
  else if (what === 'mend') {
    const part = Object.keys(book.parts).find((name) => !q.sockets.includes(name)), i = Object.keys(book.parts).indexOf(part); me.a.run(4);
    if (s.hands.left?.kind !== part) {
      if (q.niche.includes(part)) { me.free(); assert.ok(me.niche(i)); me.touch(); } else if (s.things.lying.some((one) => one.kind === part)) assert.ok(me.fetch(part)); else { assert.ok(!q.left.includes(part), `${part} is lost`); me.hunt(book.parts[part].from); }
      return;
    }
    assert.ok(me.socket(i), 'the machine is out of reach'); me.touch(); me.a.run(6);
  } else assert.equal(what, 'end');
}

// Every part exists at most once, nothing lies behind a slab that is shut, and the hand holds at most one thing.
function sound(me) {
  me.a.run(0.12);
  const { s, q } = me, open = me.inside.reached();
  for (const part of Object.keys(book.parts)) { const n = Number(s.hands.left?.kind === part) + s.things.lying.filter((one) => one.kind === part).length + Number(q.niche.includes(part)) + Number(q.sockets.includes(part)); assert.equal(n, q.left.includes(part) ? 1 : 0, `${n} of the ${part}`); }
  for (const one of s.things.lying) if (one.room) assert.ok(open.has(one.room), `a ${one.kind} lies behind the slab in ${one.room}`);
  assert.ok(!me.a.p.room || q.open, 'you are inside, and the door is closed');
  if (me.now.text !== rules.objective(s, book).text) me.a.run(0.12); // something was just picked up
  assert.equal(me.now.text, rules.objective(s, book).text);
}

test('from waking up to the end with the buttons, one step after the other', () => {
  const me = tester((() => { const s = newState(SEED); return s; })()), seen = []; me.s.things.knife.taken = false; me.s.hands.right = null; me.a.run(0.2);
  for (let i = 0; i < 90 && me.now.id !== 'end'; i++) { if (seen.at(-1) !== me.now.id) seen.push(me.now.id); follow(me); sound(me); }
  assert.deepEqual(seen, ['knife', 'door', 'leather', 'copy', 'totems', 'carve', 'altar', 'offer 1', 'read 1', 'offer 2', 'read 2', 'offer 3', 'read 3', 'mend']); assert.equal(me.now.text, 'The end, for now.'); assert.ok(me.s.quest.ended);
});

// A save rounds where you stand to a centimetre. Pressed against a wall, that put you a hair into it, and you woke up in the hall.
test('a reload leaves you where you stood, also pressed against a wall', () => {
  const me = tester(), random = rng('walls'); let pressed = 0;
  while (!me.now.id.startsWith('mend')) follow(me);
  for (const { name, u0, u1, v0, v1 } of me.inside.rooms) {
    if (!me.inside.reached().has(name)) continue;
    for (let i = 0; i < 60; i++) {
      const u = u0 + (u1 - u0) * random(), v = v0 + (v1 - v0) * random(), way = random() * Math.PI * 2; if (!me.inside.stand(u, v, me.inside.floorIn(me.inside.byName.get(name), v))) continue;
      me.a.p.water = 90; me.at(name, u, v, [u + Math.sin(way), v + Math.cos(way)]); me.a.input.z = 1; me.a.run(2); me.a.input.z = 0; me.a.run(0.3);
      const { x, z, room } = me.a.p; if (!room) continue;
      me.reload(); pressed++; assert.equal(me.a.p.room, room); assert.ok(Math.hypot(me.a.p.x - x, me.a.p.z - z) < 0.05, `${name}: moved ${Math.hypot(me.a.p.x - x, me.a.p.z - z).toFixed(2)} m`);
    }
  }
  assert.ok(pressed > 100, `only ${pressed} places`);
});

// tests/made/saves-1.json was written by the game while its island was 300 m across, saves-2.json when it had one totem, just
// before the jungle, and saves-3.json when it had two, just before the marsh: one save before each step of the quest, and some
// with you and your things in places that have changed.
test('saves from before the large island, the jungle and the marsh: at every step of the quest you can go on to the end', () => {
  // What there is to do now where the game had fewer totems, floors and parts.
  const later = (floors) => ({ carve: 'totems', mend: `offer ${floors + 1}`, end: `offer ${floors + 1}` }), all = Array.from({ length: book.totems }, (_, i) => i + 1);
  for (const [version, floors] of [[1, 1], [2, 1], [3, 2]]) for (const { what, save } of read(`tests/made/saves-${version}.json`).filter((one) => one.save.seed === SEED)) {
    const kept = store(), next = newState(SEED); kept.set('saves', [save]); assert.ok(makeSaves(kept).restore(next, files)); assert.equal(next.from, version);
    const me = tester(next), { quest: was } = save, { totems, island } = me.a.scene, dealt = rules.notches(island.seed, floors), same = (list) => list.map((n) => totems[dealt.indexOf(n)].notch).sort(); assert.equal(me.s.from, undefined); assert.equal(me.now.id, later(floors)[what] ?? what); sound(me);
    for (const name of ['open', 'laid', 'given', 'sockets', 'niche', 'left', 'looked', 'read']) assert.deepEqual(me.q[name], was[name], `${what}: ${name}`);
    // An open door stays open, with every letter there is now. Otherwise the letters you have are still those of the same totems.
    assert.deepEqual(me.q.letters, was.open ? all : same(was.letters), what); assert.deepEqual(me.q.word, was.open ? all : same(was.word), what); assert.equal(me.q.ended, false);
    for (let i = 0; i < 90 && me.now.id !== 'end'; i++) { follow(me); sound(me); }
    assert.equal(me.now.id, 'end', `${what}: stuck at ${me.now.id}`);
  }
});

test('a totem can only be cut into a map in your hand, and touching it without one changes nothing', () => {
  const me = tester(); me.totem();
  for (const kind of [null, 'leather', 'meat']) { me.s.hands.left = kind ? { kind, of: 'boar' } : null; assert.equal(me.near?.label, 'Touch the stone'); me.a.said.length = 0; me.touch(4); assert.deepEqual(me.a.said, ['Nothing to write on.']); assert.deepEqual(me.q.letters, []); }
  me.s.hands.left = { kind: 'map', of: '' }; me.totem(); me.touch(1.5); me.a.core.emit('dodge'); me.a.press('dodge', 0.1); // breaking it off cuts nothing
  if (!me.q.letters.length) { me.a.run(2); me.totem(); me.touch(4.5); }
  assert.deepEqual(me.q.letters, [me.a.scene.totems[0].notch]); assert.notEqual(me.near?.what, 'totem');
});

test('leather becomes a map only at the door, after a look at it, for as long as you hold the button', () => {
  const me = tester(), { a } = me, leather = () => { me.s.hands.left = { kind: 'leather', of: 'boar' }; };
  leather(); me.out(8, 60, { x: 0, z: 0 }); assert.equal(a.live.does, null, 'away from the door it can only be dropped'); me.make(6); a.press('use', 5); assert.equal(me.s.hands.left.kind, 'leather');
  // Before you have looked, you can only look. Then the idea is said once, and copying is offered at once.
  me.door(); assert.equal(me.near?.label, 'Look'); const read = []; a.core.on('read', ({ text }) => read.push(text)); a.said.length = 0; me.touch(3);
  assert.deepEqual(read, [`${book.entrance}\n\n\n\nThis door wants a word.\n\nIts letters stand where the crosses are.`]); assert.deepEqual(a.said, ['I could copy this map onto some leather.']); assert.ok(me.q.looked);
  assert.equal(me.near?.label, 'Copy the map'); me.reload(); me.door(); assert.equal(me.near?.label, 'Copy the map'); a.said.length = 0; a.run(3); assert.deepEqual(a.said, []);
  // Letting go keeps what is cut.
  me.make(1.6); assert.equal(me.s.hands.left.kind, 'leather'); const { score } = me.a.core.shared.quest; assert.ok(score > 1.4 && score < 1.8, String(score));
  me.make(1); assert.equal(me.s.hands.left.kind, 'leather'); me.make(3); assert.equal(me.s.hands.left.kind, 'map');
  // It is open right away, and closing and opening it is the same button.
  assert.equal(me.a.core.shared.raised, true); me.a.press('use', 0.5); assert.equal(me.a.core.shared.raised, false); me.a.press('use', 0.5); assert.equal(me.a.core.shared.raised, true);
});

test('the door takes the letters from the map in your hand, opens for good, and nobody gets in before', () => {
  const me = tester(), { spots, way } = me.inside, { island } = me.a.scene; const most = LETTERS.slice(1); me.q.looked = true; me.q.letters = [...LETTERS]; me.q.word = [...most];
  // Without the map in hand it only says where the letters are.
  me.s.things.lying.push({ id: 900, kind: 'map', of: '', x: 5, y: island.floor(5, 60), z: 60, yaw: 0, mine: true });
  for (const left of [null, { kind: 'meat', of: 'boar' }]) { me.s.hands.left = left; me.door(); assert.equal(me.near?.label, 'Cut the letter into the door'); me.a.said.length = 0; me.touch(1); assert.deepEqual(me.a.said, ['The letters are on the map.']); assert.deepEqual(me.q.word, most); }
  me.s.things.lying = []; me.s.hands.left = { kind: 'map', of: '' };
  // Walking, dodging and swimming at it from every side. Every place you get to is outside.
  const random = rng(8), leap = (yes) => { let left = yes ? 1 : 0; me.a.input.take = (action, keep) => { if (action !== 'dodge' || !left) return null; if (!keep) left = 0; return { at: me.s.clock, way: null, x: me.a.input.x, z: me.a.input.z }; }; }; let tries = 0, nearest = 99, dodged = 0; me.a.core.on('dodge', () => dodged++);
  for (let i = 0; i < 160; i++) {
    const u = (random() - 0.5) * 9, v = spots.door.v + 0.5 + random() * 5, at = me.inside.world(u, v); me.out(at.x, at.z, me.inside.world((random() - 0.5) * 3, 30), 0);
    for (let k = 0; k < 4; k++) { me.a.input.z = 1; me.a.input.x = random() * 2 - 1; leap(k % 2); me.a.run(0.4); tries++; const { u, v } = me.inside.local(me.a.p.x, me.a.p.z); assert.equal(me.a.p.room, null, `inside at ${u.toFixed(2)}, ${v.toFixed(2)}`); if (Math.abs(u) < 3) nearest = Math.min(nearest, v - me.inside.temple.porch.out); }
    me.a.input.z = me.a.input.x = 0;
  }
  leap(false); assert.ok(dodged > 200, `${dodged} dodges`);
  assert.ok(nearest > 0.1 && nearest < 0.6, `you get to ${nearest.toFixed(2)} m from its front`); assert.equal(me.inside.reached().size, 0);
  // Cutting can be broken off, and then nothing is cut.
  me.door(); me.touch(1.4); assert.equal(me.a.core.shared.doing.what, 'etch'); me.a.core.emit('dodge'); me.a.run(4); assert.deepEqual(me.q.word, most); assert.equal(way.open, false);
  me.door(); me.touch(0.4); let t = 0; while (!me.q.open && t < 8) { me.a.run(0.1); t += 0.1; }
  assert.ok(t < 6, `the letter took ${t.toFixed(1)} s`); assert.equal(way.open, false); assert.equal(me.a.p.room, null);
  // While it opens you can walk, and before it is down you are not inside.
  let long = 0; me.a.run(0.6); const from = { x: me.a.p.x, z: me.a.p.z }; me.a.input.z = -1; me.a.run(0.5); me.a.input.z = 0; assert.ok(Math.hypot(me.a.p.x - from.x, me.a.p.z - from.z) > 0.6, 'you can move');
  while (!way.open && long < 6) { me.a.run(0.1); long += 0.1; } assert.ok(long > 1 && long < 4, `it opened after ${(long + 1.1).toFixed(1)} s`);
  for (let i = 0; i < 40 && !me.a.p.room; i++) { me.a.p.yaw = Math.atan2(me.a.p.x - me.inside.world(0, 24).x, me.a.p.z - me.inside.world(0, 24).z); me.a.input.z = 1; me.a.run(0.1); } me.a.input.z = 0; assert.ok(me.a.p.room, 'in');
  me.reload(); assert.ok(me.inside.way.open); assert.equal(me.a.core.shared.quest.door, 1);
  console.log(`# ${tries} runs and ${dodged} dodges at the closed door: at best ${nearest.toFixed(2)} m from its front`);
});

test('a save from inside a temple whose door was never opened puts you and your things in front of it', () => {
  const me = tester(), at = me.inside.world(1, 26); me.q.letters = [...LETTERS];
  Object.assign(me.a.p, { x: at.x, z: at.z, room: 'hall', y: me.inside.ground }); me.s.things.lying = [{ id: 901, kind: 'map', of: '', room: 'hall', ...me.inside.world(-2, 27), y: me.inside.ground, yaw: 0, mine: true }];
  me.reload(); assert.equal(me.a.p.room, null); const { v } = me.inside.local(me.a.p.x, me.a.p.z); assert.ok(v > me.inside.temple.porch.out); assert.ok(!me.s.things.lying[0].room); assert.ok(me.fetch('map')); assert.equal(me.now.id, 'carve');
});

test('there is one map: no second can be made, animals leave no more leather, and trying says where it is', () => {
  const me = tester(), { a } = me, { pond, temple } = a.scene.island; me.q.looked = true;
  // Leather that is left over from before: picking it up says where the map is, and the door doesn't offer to copy it again.
  const say = (at) => { me.s.hands.left = { kind: 'leather', of: 'boar' }; a.said.length = 0; if (at) me.out(...at); a.core.emit('hand'); me.door(); assert.notEqual(me.near?.label, 'Copy the map'); me.make(6); assert.equal(me.s.hands.left.kind, 'leather'); assert.equal(a.live.does, null); return a.said[0]; };
  me.s.things.lying.push({ id: 900, kind: 'leather', of: 'boar', x: 5, y: a.scene.island.floor(5, 5), z: 5, yaw: 0, mine: true });
  me.s.hands.left = { kind: 'leather', of: 'boar' }; me.door(); me.make(6); assert.equal(me.s.hands.left.kind, 'map');
  const put = (x, z) => { me.s.things.lying = me.s.things.lying.filter((one) => one.kind !== 'map'); me.s.hands.left = { kind: 'map', of: '' }; me.out(x, z, { x: 0, z: 0 }); a.press('drop', 0.6); };
  put(pond.x + pond.radius + 2, pond.z); assert.match(say(), /^You already have a map\. It lies near a pond, \d+ steps from where you woke up\.$/);
  const door = temple.world(6, temple.foot + 5); put(door.x, door.z); assert.equal(say(), 'You already have a map. It lies near the temple.');
  me.s.hands.left = null; me.hunt(); assert.deepEqual(me.s.things.lying.map((one) => one.kind).sort(), ['leather', 'map', 'meat']);
  me.s.things.lying = []; me.q.laid = me.q.open = true; assert.equal(say(), 'You already have a map. It lies on the altar.');
});

test('a map dropped anywhere, or lost by dying anywhere, can be found, reached and picked up again', () => {
  const me = tester(), { a } = me, random = rng(31), { island } = a.scene, lines = new Set(); let sea = 0;
  for (let i = 0; i < 260; i++) {
    const w = random() * 6.283, r = i % 6 === 0 ? island.coast(Math.cos(w), Math.sin(w)) + 30 * random() : Math.sqrt(random()) * island.coast(Math.cos(w), Math.sin(w));
    me.s.things.lying = []; me.s.hands.left = { kind: 'map', of: '' }; me.out(Math.cos(w) * r, Math.sin(w) * r, { x: 0, z: 0 });
    if (Math.abs(island.temple.local(a.p.x, a.p.z).u) < island.temple.foot && Math.abs(island.temple.local(a.p.x, a.p.z).v) < island.temple.foot) continue;
    a.run(0.6); if (i % 3) a.press('drop', 0.6); else { a.p.health = 0; a.core.emit('fallen'); a.p.health = 100; a.run(0.1); }
    assert.equal(me.s.hands.left, null); const [one] = me.s.things.lying; assert.equal(one.kind, 'map'); assert.ok(one.mine, 'it is never cleared away'); if (one.wet) sea++;
    lines.add(whereIs(a.scene, one).replace(/\d+/, 'some')); assert.ok(Math.hypot(one.x - a.p.x, one.z - a.p.z) < (island.inland(a.p.x, a.p.z) < -38 ? 60 : 1.1), 'right where you stood');
    assert.ok(me.fetch('map'), `it can't be picked up at ${one.x.toFixed(0)}, ${one.z.toFixed(0)}`);
  }
  assert.ok(sea > 10); console.log(`# 260 maps dropped, ${sea} of them on water, and all picked up again. What the game says: ${[...lines].join(' ')}`);
});

test('the altar takes meat before the map, and one piece at a time', () => {
  const me = tester(); me.q.letters = [...LETTERS]; me.q.word = [...LETTERS]; me.q.open = true; me.reload();
  for (let i = 1; i <= book.need; i++) { me.s.hands.left = { kind: 'meat', of: 'boar' }; assert.ok(me.altar()); me.touch(); assert.equal(rules.givenFor(me.s, 1), i); assert.equal(me.s.hands.left, null); }
  me.s.hands.left = { kind: 'meat', of: 'boar' }; assert.notEqual(me.near?.what, 'altar'); assert.ok(!me.inside.reached().has('floor 1'));
  me.s.hands.left = { kind: 'map', of: '' }; me.altar(); me.touch(); assert.ok(me.q.laid); me.a.run(4); assert.ok(me.inside.reached().has('floor 1'));
});

test('no order of doing things gets the quest stuck, with reloads and deaths at any moment', () => {
  const RUNS = 400, longest = { steps: 0 }; let deaths = 0, loads = 0, maps = 0, opened = 0;
  for (let run = 0; run < RUNS; run++) {
    // Some begin later in the quest, so that every part of it is played in every order.
    const from = newState(SEED), all = FLOORS, notes = LETTERS; from.hands.right = 'knife'; from.things.knife = { taken: true };
    if (run % 4 > 0) { from.quest.letters = notes.slice(0, 1 + run % book.totems); from.hands.left = { kind: 'map', of: '' }; } if (run % 4 > 1) { from.hands.left = null; Object.assign(from.quest, { looked: true, letters: [...notes], word: [...notes], open: true, laid: true, given: all.map(() => (run % 8 > 5 ? 1 : book.need)) }); } if (run % 4 === 3) { from.quest.read = run % 8 === 3 ? all : []; from.quest.left = Object.keys(book.parts); from.quest.niche = Object.keys(book.parts); }
    const random = rng(run + 700), me = tester(from), sockets = PARTS.map((_, i) => i), pick = (list) => list[Math.floor(random() * list.length)]; me.a.core.onError = (error) => { throw error; };
    const wild = [
      () => me.hunt(), () => me.hunt(pick(book.floors).animal), () => { const one = pick(me.s.things.lying); if (one && !one.room) { me.out(one.x + 0.2, one.z, one, -1); me.touch(0.2 + random()); } }, () => me.a.press('drop', 0.3 + random()), () => { me.door(); me.make(random() * 6); }, () => { me.door(); me.make(6); }, () => { me.door(1 + random() * 4); me.touch(random() * 7); }, () => { me.door(); me.touch(7); }, () => { me.door(3); me.a.press('drop', 0.5); }, () => me.a.press('use', random()), () => { me.totem(); me.touch(random() * 5); }, () => { me.totem(); me.touch(5); },
      () => me.altar() && me.touch(random() * 2), () => me.altar() && me.touch(2), () => me.wall(pick(all)) && me.touch(), () => me.carving(pick(all)) && me.touch(), () => me.niche(pick(sockets)) && me.touch(random() * 2), () => me.bench() && me.touch(random() * 2), () => me.socket(pick(sockets)) && me.touch(random() * 3), () => { me.reload(); loads++; }, () => { me.a.p.health = 0; me.a.run(random() * 4); deaths++; }, () => me.a.press('bait', 0.5), () => { const at = me.a.scene.island.place(10 + random() * 20, random() * 10 - 5); me.out(at.x, at.z, { x: 0, z: 0 }); }, () => me.a.run(random() * 5),
      () => { if (me.at('hall', -2 + random() * 4, 27 + random() * 3, [0, 0])) me.a.press('drop', 0.5); }, () => { if (me.at('floor 1', random() * 4 - 2, -4 + random() * 4, [0, 0])) me.a.press('drop', 0.5); },
    ];
    for (let i = 0, n = 10 + random() * 60; i < n; i++) { try { pick(wild)(); sound(me); } catch (error) { error.message = `run ${run}, step ${i}: ${error.message}`; throw error; } }
    if (me.s.things.lying.some((one) => one.kind === 'map')) maps++; if (me.inside.reached().has('floor 1')) opened++;
    me.a.run(3);
    let steps = 0; for (; steps < 120 && me.now.id !== 'end'; steps++) { try { follow(me); sound(me); if (random() < 0.15) me.reload(); } catch (error) { error.message = `run ${run}, following "${me.now.text}": ${error.message}`; throw error; } }
    assert.equal(me.now.id, 'end', `run ${run} is stuck at "${me.now.text}"`); longest.steps = Math.max(longest.steps, steps);
  }
  console.log(`${RUNS} games in random order: ${deaths} deaths, ${loads} reloads, ${maps} with a map left lying somewhere, ${opened} with floor 1 open. At most ${longest.steps} more steps to the end`);
});
