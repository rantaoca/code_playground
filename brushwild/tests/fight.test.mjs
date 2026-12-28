import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildAnimal } from '../src/animals/build.js';
import { makeMover } from '../src/animals/mover.js';
import { rigFor } from '../src/animals/kinds.js';
import { Core, newState, STEP } from '../src/core.js';
import { Fight } from '../src/fight/fight.js';
import { nextBeat, score } from '../src/fight/score.js';
import { judge, windows } from '../src/fight/timing.js';
import { Presses } from '../src/input/presses.js';
import { rng } from '../src/lib/random.js';
import { FULL, newMoves, slowed, stepMoves } from '../src/player/moves.js';
import { fly } from '../src/animals/flight.js';
import { makeWalker } from '../src/player/walk.js';

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const tuning = read('tuning.json'), boar = read('data/animals/boar.json'), KINDS = [boar, read('data/animals/deer.json'), read('data/animals/panther.json'), read('data/animals/toad.json'), read('data/animals/crane.json')], ORDER = { parry: 0, dodge: 1 };
// The temple's animals so far, in the order of their floors, and the crane.
const made = new Map(), animal = (seed, kind = boar) => { const key = `${kind.name} ${seed}`; if (!made.has(key)) made.set(key, buildAnimal(kind, seed)); return made.get(key); };
// An endless flat field without water or trees.
const field = { island: { floor: () => 0, inland: () => 99, pondEdge: () => 99, waterAt: () => -100, zones: { slow: () => 1, thirst: () => 1, water: () => -100, blocks: [] }, cliffAt: () => 0, pond: { level: -9 }, temple: { foot: 1, local: () => ({ u: 99, v: 99 }) }, coast: () => 999 }, solids() {} };

// For one that dives there is a pool every 9 metres. The rest of the field stays dry.
const pools = (x, z, near, far) => { const list = [], i = Math.round(x / 9 - 0.5), j = Math.round(z / 9 - 0.5); for (let a = i - 2; a <= i + 2; a++) for (let b = j - 2; b <= j + 2; b++) { const one = { x: (a + 0.5) * 9, z: (b + 0.5) * 9, key: `${a},${b}` }, d = Math.hypot(one.x - x, one.z - z); if (d >= near && d <= far) list.push({ ...one, far: d }); } return list.sort((a, b) => a.far - b.far); };

// The real clock, body, animal and fight, without a browser. press(action, ms) is a touch at that moment, and like in a
// browser the game hears of it just before the next picture.
function arena({ fps = 60, size = 1, seed = 3, bpm = null, touch = false, relaxed = false, kind = boar, only = null, ...options } = {}) {
  const errors = [], core = new Core({ files: { 'tuning.json': tuning }, state: newState('x'), onError: (e) => errors.push(e) }), presses = new Presses(core), told = [], strikes = [];
  const p = core.state.player = { x: 0, z: 0, y: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, vy: 0, dodge: null, depth: 0, speed: 0, stride: 0, veil: 0, ...newMoves() };
  const walker = makeWalker(field, () => tuning), mover = makeMover(field), rig = rigFor(animal(seed, kind), kind, size), wish = { x: 0, z: 0 }, w = windows(tuning.timing, { touch, relaxed }), ground = () => 0;
  const foe = {
    at: { x: 0, z: -4, yaw: Math.PI, speed: 0, turn: 0, up: 0 }, size, state: {}, entry: { kind }, ground, /** @type {any} */ flight: null, want: null, said: null, led: false, rig, hits: [],
    go(x, z, pace, more = {}) { this.want = { x, z, pace, ...more }; }, stop() { this.want = null; }, face() {}, watch(point) { rig.watch = point; }, mood(name) { rig.mood = name; }, play(name, how) { rig.play(name, how); this.playing = name; },
    step(dt) { if (this.flight) fly(this, dt); else if (!this.led) mover.step(this.at, dt, { want: this.want, face: null }, kind.paces, size); this.said = rig.step(dt); if (this.said === 'hit') this.hits.push(core.state.clock); },
  };
  rig.place(0, -4, Math.PI, ground);
  const fight = new Fight({ foe, you: p, kind, tuning, windows: () => w, random: rng(5), time: core, only, dives: kind.dives ? pools : undefined, tell: (name, detail) => { told.push({ name, detail, clock: core.state.clock }); if (name === 'strike') strikes.push({ ...detail, clock: core.state.clock }); }, ...options });
  const tempo = bpm ?? kind.fight.bpm;
  fight.bpm = tempo;
  const hits = [], take = (action, use) => presses.take(action, tuning.input.memory / 1000, !use);
  core.use({ name: 'all', start: () => ({
    step(dt) {
      const { clock } = core.state;
      const dodge = stepMoves(p, dt, clock, take, { ...tuning.moves, dodgeTime: tuning.walk.dodgeTime }, w, { strike: (attack) => hits.push(fight.strike(attack)) }), k = slowed(p);
      walker.step(p, dt, { x: wish.x * k, z: wish.z * k }, dodge ? { x: dodge.x ?? 1, z: dodge.z ?? 0 } : null);
      foe.step(dt); if (!fight.over) fight.step(dt, clock);
      p.yaw = Math.atan2(-(foe.at.x - p.x), -(foe.at.z - p.z));
      // Nobody stands inside an animal.
      const d = Math.hypot(p.x - foe.at.x, p.z - foe.at.z), r = 0.42 * size + 0.3;
      if (d < r) { p.x += (p.x - foe.at.x) / d * (r - d); p.z += (p.z - foe.at.z) / d * (r - d); }
    },
  }) });
  core.setMode('play');
  const queue = [];
  let now = 1000;
  const picture = () => { now += 1000 / fps; for (let i = 0; i < queue.length; i++) if (queue[i].arrives <= now) { const [one] = queue.splice(i--, 1); presses.add(one.action, one.time, one.more, now); if (fight.waiting) fight.pressed(one.action); } core.frame(now); };
  return {
    core, p, foe, fight, told, strikes, hits, wish, errors, presses, picture, w,
    get now() { return now; },
    press(action, time = now, { more = null, late = 0 } = {}) { queue.push({ action, time, more, arrives: time + late }); },
    // Runs until something is true. Fails if it takes longer than this many seconds.
    until(yes, seconds = 30) { const end = now + seconds * 1000; while (!yes()) { picture(); assert.ok(now < end, 'took too long'); } assert.deepEqual(errors, []); },
    run(seconds, each) { const end = now + seconds * 1000; while (now < end && !fight.over) { each?.(); picture(); } assert.deepEqual(errors, []); },
    // The real moment of a strike that hasn't come yet.
    moment: (note) => core.until(note.lands),
  };
}

// Waits for the strike that asks for this, and answers so many milliseconds after it (before, if negative). Returns what the game made of it.
function answer(options, asks, did, off, { late = 0 } = {}) {
  const a = arena(options), { fight } = a;
  a.until(() => fight.note?.ask === asks && fight.note.lands - a.core.state.clock < 0.45);
  const { note } = fight, moment = a.moment(note), full = a.p.health;
  if (did) a.press(did, moment + off, { late });
  a.until(() => a.now > moment + 700, 3);
  return { ...a, entry: fight.log.at(-1), lost: full - a.p.health, balance: a.foe.state.balance, harm: note.harm, all: a };
}

test('a press gets the game time of the moment it was made, through freezes and slow motion', () => {
  for (const fps of [30, 60, 120, 144]) {
    const core = new Core({ files: {}, state: newState('x') });
    const at = {};
    core.use({ name: 'a', start: () => ({ step() {
      const n = Math.round(core.state.clock / STEP);
      if (n === 60) core.freeze(0.1);
      if (n === 120) core.setPace(0.4);
      if (n === 168) core.setPace(1);
    } }) });
    core.setMode('play');
    // The first picture counts as 1/60 s. After that: 0.5 s, 0.1 s frozen, 0.5 s, then 0.4 s of game time in 1 s.
    core.frame(1000); const from = 1000 - core.state.clock * 1000 - core.lag * 1000;
    for (let i = 1; i * 1000 / fps < 3000; i++) core.frame(1000 + i * 1000 / fps);
    for (const [real, game] of [[2900, null], [2800, null]]) at[real] = core.when(from + real) - game;
    const end = core.state.clock + core.lag;
    // 3 s of real time minus the freeze and what slow motion took away
    const expect = (real) => (real < 500 ? real : real < 600 ? 500 : real < 1100 ? real - 100 : real < 2100 ? 1000 + (real - 1100) * 0.4 : real - 700) / 1000;
    assert.ok(Math.abs(end - expect(1000 + Math.floor((3000 - 1e-6) * fps / 1000) * 1000 / fps - from)) < 0.001, `${fps} fps: ${end}`);
    for (const real of [2900, 2800]) assert.ok(Math.abs(at[real] - expect(real)) < 0.001, `${fps} fps: ${at[real]} for ${real}`);
  }
});

test('a pattern is counted in beats, on and off the beat, at any tempo', () => {
  const pattern = { pose: 'brace', beats: [{ at: 1, ask: 'parry', move: 'swipe' }, { at: 2.5, ask: 'still', move: 'swipe' }, { at: 5, ask: 'dodge', move: 'charge', wind: 2 }], open: { at: 6, for: 2, hits: 2 } };
  const s = score(pattern, 10, 60 / 120);
  assert.deepEqual(s.notes.map((n) => n.lands), [10.5, 11.25, 12.5]);
  assert.equal(s.notes[2].winds, 11.5);
  assert.deepEqual([s.opens, s.closes], [13, 14]);
  assert.equal(nextBeat({ from: 1, beat: 0.5 }, 1.6), 2);
  assert.equal(nextBeat({ from: 1, beat: 0.5 }, 2), 2);
});

test('touch gets slightly wider windows, relaxed timing widens all of them', () => {
  const plain = windows(tuning.timing), touch = windows(tuning.timing, { touch: true }), relaxed = windows(tuning.timing, { relaxed: true }), wide = ([a, b]) => b - a;
  assert.ok(Math.abs(wide(plain.parry.perfect) - 0.13) < 1e-9 && Math.abs(wide(plain.parry.normal) - 0.3) < 1e-9 && Math.abs(wide(plain.dodge.perfect) - 0.15) < 1e-9);
  for (const what of ['parry', 'dodge']) for (const how of ['perfect', 'normal']) {
    const a = wide(plain[what][how]), b = wide(touch[what][how]), c = wide(relaxed[what][how]);
    assert.ok(b > a * 1.1 && b < a * 1.35, `${what} ${how} on touch`);
    assert.ok(c > a * 1.4, `${what} ${how}, relaxed`);
    assert.ok(plain[what][how][0] < 0 && plain[what][how][1] > 0, 'before and after the strike');
  }
  // The same press, judged by each.
  assert.deepEqual([plain, touch, relaxed].map((w) => judge(w.parry, -0.1)), ['normal', 'perfect', 'perfect']);
  assert.deepEqual([plain, touch, relaxed].map((w) => judge(w.dodge, -0.32)), ['early', 'normal', 'normal']);
});

// Every result must be the same at every frame rate, down to a millisecond on either side of the border.
const [pp, pn, dp, dn] = [windows(tuning.timing).parry.perfect, windows(tuning.timing).parry.normal, windows(tuning.timing).dodge.perfect, windows(tuning.timing).dodge.normal].map((w) => w.map((s) => s * 1000));
const PARRIES = [[-400, 'early'], [pn[0] - 3, 'early'], [pn[0] + 3, 'normal'], [pp[0] - 3, 'normal'], [pp[0] + 3, 'perfect'], [-20, 'perfect'], [0, 'perfect'], [pp[1] - 3, 'perfect'], [pp[1] + 3, 'normal'], [pn[1] - 3, 'normal'], [pn[1] + 3, 'late'], [200, 'late'], [null, 'none']];
const DODGES = [[-420, 'early'], [dn[0] - 3, 'early'], [dn[0] + 3, 'normal'], [dp[0] - 3, 'normal'], [dp[0] + 3, 'perfect'], [-30, 'perfect'], [dp[1] - 3, 'perfect'], [dp[1] + 3, 'normal'], [dn[1] - 3, 'normal'], [dn[1] + 3, 'late'], [180, 'late'], [null, 'none']];
for (const [asks, list] of [['parry', PARRIES], ['dodge', DODGES]]) test(`early, perfect, normal and late: every ${asks} is judged the same at 30, 60 and 120 fps`, () => {
  for (const [off, want] of list) for (const fps of [30, 60, 120]) {
    const { entry, lost, balance, harm } = answer({ fps }, asks, off === null ? null : asks, off), name = `${asks} at ${off?.toFixed?.(0)} ms, ${fps} fps`;
    // A dodge that started long before takes you out of its way.
    if (asks === 'dodge' && want === 'early') { assert.ok(['early', 'away'].includes(entry.how), `${name}: ${entry.how}`); continue; }
    assert.equal(entry.how, want, name);
    if (off !== null) assert.ok(Math.abs(entry.ms - off) <= 1.01, `${name}: measured as ${entry.ms}`);
    if (want === 'perfect') { assert.equal(lost, 0, name); assert.ok(balance >= tuning.fight.balance[asks].perfect * 0.9, name); } else if (want === 'normal') assert.ok(asks === 'dodge' ? lost === 0 : lost > 0 && lost < harm * 0.5, `${name}: lost ${lost}`); else assert.ok(lost >= harm * 0.95, `${name}: lost ${lost}`);
  }
});

test('a press that reaches the game late still counts from when the finger touched', () => {
  for (const [asks, off] of [['parry', 20], ['parry', -5], ['dodge', 25]]) for (const late of [40, 90]) {
    const { entry, lost, all } = answer({ fps: 60 }, asks, asks, off, { late });
    assert.equal(entry.how, 'perfect', `${asks} at ${off} ms, ${late} ms late: ${entry.how}`);
    assert.equal(lost, 0);
    assert.equal(all.fight.log.length, ORDER[asks] + 1, 'counted once');
  }
});

test('every strike lands on its beat at 70 and at 140 beats per minute, in the rules and in the body', () => {
  for (const bpm of [70, 140]) for (const fps of [30, 60]) for (const size of [0.7, 1.5]) {
    const a = arena({ bpm, fps, size, gentle: true });
    a.until(() => a.strikes.length >= 6, 60); a.run(0.1);
    const { from, beat } = a.fight.grid, worst = Math.max(...a.strikes.map(({ lands, clock }) => Math.abs(clock - lands)));
    assert.ok(Math.abs(beat - 60 / bpm) < 1e-12);
    for (const { lands, clock } of a.strikes) {
      const beats = (lands - from) / beat;
      assert.ok(Math.abs(beats - Math.round(beats)) < 1e-6, `${bpm}: beat ${beats}`);
      assert.ok(clock >= lands - 1e-6 && clock < lands + STEP + 1e-6, `${bpm}: landed ${((clock - lands) * 1000).toFixed(1)} ms off`);
      assert.ok(a.foe.hits.some((t) => Math.abs(t - clock) < STEP * 1.01), `${bpm}: the body strikes in the same step`);
    }
    if (fps === 60 && size === 1.5) console.log(`# ${bpm} beats per minute: ${a.strikes.length} strikes, at most ${(worst * 1000).toFixed(1)} ms after their beat`);
  }
});

test('it arrives exactly when it strikes, at every size and tempo, also when you walk', () => {
  for (const kind of KINDS) for (const bpm of [70, 140]) for (const size of [0.7, 1, 1.5]) for (const way of [0, 1, -1]) {
    const a = arena({ kind, bpm, size, gentle: true }), { fight } = a;
    let seen = 0;
    while (seen < 4) {
      a.wish.x = way * 0.6;
      a.until(() => a.strikes.length > seen, 30);
      const { length } = a.strikes, far = Math.hypot(a.foe.at.x - a.p.x, a.foe.at.z - a.p.z);
      const { move, reach = 0 } = a.strikes[length - 1], most = Math.max(fight.reach, reach); // a tongue strikes from afar, everything else touches you
      if (!way) assert.ok(far < most + 0.35, `${move}, size ${size}, ${bpm}: ${far.toFixed(2)} m away, reaches ${most.toFixed(2)}`);
      assert.ok(far > 0.42 * size + 0.2, `stands ${far.toFixed(2)} m from you`);
      seen = length;
    }
  }
});

// Every pattern of every animal of the temple, with the smallest and the largest one, on a phone at 30 pictures a second, whichever way you dodge.
for (const kind of KINDS) test(`${kind.name}: every pattern can be answered without losing health, and each strike arrives on its beat`, () => {
  const names = Object.keys(kind.fight.patterns), poses = new Set(Object.values(kind.fight.patterns).map(({ pose }) => pose)); assert.ok(names.length >= 4); assert.equal(poses.size, names.length, 'each opens with a pose of its own');
  for (const only of names) {
    let furthest = 0, least = 9;
    for (const size of [0.7, 1, 1.5]) for (const touch of [true, false]) for (const [x, z] of [[1, 0], [-1, 0], [0, -1]]) for (const off of [-110, 0, 40]) {
      const a = arena({ kind, only, size, touch, fps: touch ? 30 : 60, won: 9 }), { fight, p } = a, done = new Set(), what = `${only}, size ${size}, ${touch ? 'touch' : 'keys'}, dodging ${x},${z}, ${off} ms`; let played = 0;
      a.until(() => {
        const { note } = fight; if (note && !done.has(note) && note.lands - a.core.state.clock < 0.3) { done.add(note); a.press(note.ask, a.moment(note) + off, { more: { x, z } }); }
        played = a.told.filter((one) => one.name === 'open').length; a.foe.state.balance = 0; return played >= 2 || Boolean(fight.over);
      }, 60);
      if (off === 0) assert.equal(p.health, FULL, `${what}: ${JSON.stringify(fight.log)}`); assert.ok(fight.log.length >= 2 * kind.fight.patterns[only].beats.length && fight.log.every(({ how }) => ['perfect', 'normal', 'away'].includes(how)), `${what}: ${JSON.stringify(fight.log.map(({ how, off: ms }) => [how, ms]))}`);
      for (const { lands, clock } of a.strikes) { assert.ok(Math.abs(clock - lands) < STEP + 1e-6); assert.ok(a.foe.hits.some((t) => Math.abs(t - clock) < STEP * 1.01), `${what}: the body strikes in the same step`); }
      const warned = a.told.filter((one) => one.name === 'warn'); for (const one of warned) least = Math.min(least, one.detail.lands - one.clock);
      furthest = Math.max(furthest, Math.hypot(p.x, p.z));
    }
    assert.ok(least > 0.6, `${only}: warned only ${least.toFixed(2)} s before`);
    // Standing still, all of it arrives.
    for (const size of [0.7, 1, 1.5]) { const a = arena({ kind, only, size, gentle: true, won: 9 }), { length } = kind.fight.patterns[only].beats; let seen = 0; while (seen < 2 * length) { a.until(() => a.strikes.length > seen, 40); assert.ok(a.fight.reaches(a.strikes[seen]), `${only}, size ${size}: strike ${seen + 1} ends ${a.fight.far.toFixed(2)} m from you`); seen++; } }
    console.log(`# ${only}: warned at least ${least.toFixed(2)} s before a strike`);
  }
});

for (const kind of KINDS) test(`${kind.name}: the first one has one pattern, each win may add one, and a new one shows soon`, () => {
  const { patterns } = kind.fight, seen = (won, n = 6, seed = 1, half = 1) => { const fight = new Fight({ foe: { size: 1, state: {}, at: { x: 0, z: -4, yaw: 0 }, entry: { kind }, ground: () => 0, play() {}, stop() {} }, you: { x: 0, z: 0 }, kind, tuning, windows: () => ({}), random: rng(seed), time: {}, won, dives: kind.dives ? pools : undefined }), list = []; fight.clock = 0; fight.half = half; for (let i = 0; i < n; i++) { fight.hole = fight.landed = null; fight.begin(0); list.push(fight.played[0]); } return list; };
  // One that changes halfway has patterns for each half, and each half is learned in the same way.
  for (const half of kind.fight.half ? [1, 2] : [1]) {
    const own = Object.entries(patterns).filter(([, one]) => (one.half ?? half) === half);
    assert.deepEqual([...new Set(seen(0, 20, 1, half))], [own[0][0]]);
    for (const [name, { from = 0 }] of own) { if (!from) continue; assert.ok(!seen(from - 1, 60, 1, half).includes(name), `${name} not yet`); assert.equal(seen(from, 6, 1, half)[1], name, `${name} is the second one of its first fight`); }
    const all = seen(9, 400, 1, half); assert.equal(new Set(all).size, own.length); assert.ok(!all.some((one, i) => one === all[i - 1] && one === all[i - 2]), 'never three times in a row');
    for (const [name] of own) assert.ok(all.filter((one) => one === name).length > 60, name);
  }
});

test('only a dodge breaks off a swing, no parry counts during one, and a press shortly before its end is remembered', () => {
  const { memory } = tuning.input, { hit, length } = tuning.moves.swing, long = length * 1000;
  for (let wait = 40; wait < long + 60; wait += 25) for (const fps of [30, 60]) {
    const a = arena({ fps }), from = a.now, swung = () => a.p.attack && !a.p.guard && a.p.guardAt < 0;
    a.press('attack', from + 5); a.press('parry', from + 5 + wait);
    a.until(() => a.now > from + wait + 40);
    if (wait < long - 60) assert.ok(swung(), `parry ${wait} ms into the swing, ${fps} fps`);
    a.until(() => a.now > from + long + 90);
    // It counts from the end of the swing, never from before.
    const early = long - wait;
    if (early > memory + 15) assert.ok(!a.p.guard && a.p.guardAt < 0, `forgotten: ${early} ms before the end`);
    if (early < memory - 15) { assert.ok(a.p.guard, `remembered: ${early} ms before the end`); assert.ok(a.core.until(a.p.guardAt) >= from + 5 + long - 1000 * STEP - 1, 'and never counts from inside it'); }
  }
  for (const wait of [10, 60, 110, 200, 400, 560]) {
    const a = arena(), from = a.now;
    a.press('attack', from + 5); a.press('dodge', from + 5 + wait);
    a.until(() => a.now > from + wait + 30);
    assert.equal(a.p.attack, null, `dodge ${wait} ms into the swing`); assert.ok(a.p.dodge);
  }
  // Attack again too early: it comes as soon as the first one allows. Much too early: it is forgotten.
  for (const [early, swings] of [[memory - 15, 2], [memory + 40, 1]]) {
    const a = arena(), from = a.now;
    a.press('attack', from + 5); a.press('attack', from + 5 + length * 1000 - early);
    a.until(() => a.now > from + (length + hit) * 1000 + 60);
    assert.equal(a.p.swings, swings, `${early} ms early`);
  }
});

test('you can always attack: whatever the boar does, and whether or not the last blow did much, each tap swings', () => {
  const a = arena({ gentle: true }), seen = new Set(), { length } = tuning.moves.swing;
  let taps = 0;
  a.p.z = -4 + 2.2;
  while (a.core.state.clock < 40) {
    a.foe.state.health = a.fight.full;
    if (a.p.stagger || a.p.attack) { a.picture(); continue; }
    const before = a.p.swings, phase = a.fight.note?.warned ? 'warning' : a.fight.phase;
    a.press('attack'); a.picture(); a.picture();
    if (a.p.stagger && a.p.swings === before) continue; // hit in the same moment
    assert.equal(a.p.swings, before + 1, `a tap in ${phase}, ${(a.core.state.clock).toFixed(2)} s`); seen.add(phase); taps++;
    a.wish.z = a.fight.far > 1.8 ? 1 : 0;
  }
  assert.ok(taps > 40 / length * 0.6 && ['rise', 'rest', 'pattern', 'warning'].every((one) => seen.has(one)), `${taps} taps in ${[...seen]}`);
  assert.ok(a.hits.filter((how) => how === 'glance').length > 5);
});

// A player made of rules: answers each strike with a chance to be good, and hits when it is open.
function play(a, { skill = 1, hits = true, spares = false, miss = rng(9) }) {
  const { fight, p } = a, done = new Set();
  a.run(240, () => {
    const { note, phase } = fight, clock = a.core.state.clock;
    if (note && !done.has(note) && note.lands - clock < 0.3) { done.add(note); if (miss() < skill) a.press(note.ask, a.moment(note) - 20 + 60 * (miss() - 0.5)); }
    a.wish.z = ['open', 'stun', ...(spares ? [] : ['yield'])].includes(phase) && fight.far > fight.reach + 0.1 ? 1 : 0;
    if (hits && ['open', 'stun', ...(spares ? [] : ['yield'])].includes(phase) && fight.far < 1.9 + 0.5 * a.foe.size && !p.attack && !a.busy) a.press('attack');
  });
  return { over: fight.over, health: p.health, left: a.foe.state.health, seconds: a.core.state.clock, patterns: a.told.filter((t) => t.name === 'pattern').length };
}

for (const kind of KINDS) test(`${kind.name}: someone who answers well wins, someone who only attacks loses, against small and large ones`, () => {
  for (const won of [0, 9]) for (const size of [0.7, 1, 1.5]) {
    const good = play(arena({ kind, size, won }), {}), learner = [1, 2, 3, 4, 5].map((n) => play(arena({ kind, size, seed: 3, won }), { skill: 0.6, miss: rng(n) })), idle = play(arena({ kind, size, won }), { skill: 0, hits: false });
    assert.equal(good.over, 'beaten'); assert.ok(good.health > 80 && good.patterns <= 4, JSON.stringify(good));
    assert.ok(learner.filter((l) => l.over === 'beaten').length >= 4, `most who get 6 of 10 right win: ${learner.map((l) => `${l.over} with ${l.health.toFixed(0)}`)}`);
    assert.equal(idle.over, 'fallen');
    // Attacks as fast as it can, walks up to it, and never answers.
    const a = arena({ kind, size, won });
    let next = 0;
    a.run(240, () => { a.wish.z = a.fight.far > 1.6 + 0.4 * size ? 1 : 0; if (a.now >= next) { next = a.now + 90; a.press('attack'); } });
    assert.equal(a.fight.over, 'fallen', `only attacking, size ${size}`);
    assert.ok(a.foe.state.health > a.fight.full * 0.2, `and not by a hair: ${a.foe.state.health.toFixed(1)} of ${a.fight.full.toFixed(1)} left`);
    console.log(`# ${kind.name}, size ${size}, ${won ? 'all patterns' : 'the first one'}: answering well wins in ${good.seconds.toFixed(0)} s and ${good.patterns} patterns with ${good.health.toFixed(0)} health. 6 of 10 right: ${learner.map((l) => l.health.toFixed(0)).join(', ')} left. Only attacking loses in ${a.core.state.clock.toFixed(0)} s, with ${(a.foe.state.health / a.fight.full * 100).toFixed(0)}% of it left.`);
  }
});

// The same player, a little better than the one above, against every animal of the temple, with all of its patterns.
test('a player of steady skill finds the animal of each floor harder than the one before', () => {
  const hard = KINDS.map((kind) => { const all = []; for (const size of [0.8, 1, 1.2]) for (let n = 1; n <= 12; n++) all.push(play(arena({ kind, size, seed: 3, won: 9 }), { skill: 0.7, miss: rng(n) })); const mean = (what) => all.reduce((sum, one) => sum + what(one), 0) / all.length; return { name: kind.name, lost: mean(({ health }) => 100 - Math.max(0, health)), wins: mean(({ over }) => over === 'beaten'), seconds: mean(({ seconds }) => seconds) }; });
  console.log(`# 7 of 10 right: ${hard.map(({ name, lost, wins, seconds }) => `${name} takes ${lost.toFixed(0)}% health and ${seconds.toFixed(0)} s, and is beaten in ${(wins * 100).toFixed(0)}% of the fights`).join('. ')}.`);
  // The crane is nobody's task: it must be harder than the boar and easier than the toad, whose marsh it shares.
  const [crane] = hard.splice(4); assert.ok(crane.lost > hard[0].lost && crane.lost < hard[3].lost * 0.8 && crane.wins > 0.9, JSON.stringify(crane));
  for (let i = 1; i < hard.length; i++) { assert.ok(hard[i].lost > hard[i - 1].lost * 1.1, `${hard[i].name}: ${JSON.stringify(hard)}`); assert.ok(hard[i].wins > 0.6, `${hard[i].name} can be won: ${JSON.stringify(hard)}`); }
});

for (const kind of KINDS) test(`${kind.name}: attacking in any rhythm loses, with or without a parry pressed in between`, () => {
  const left = {};
  for (const won of [0, 9]) for (const size of [0.7, 1, 1.5]) for (const every of [90, 200, 330, 500, 620, 800, 1000, 1500]) for (const cut of [false, true]) {
    const a = arena({ kind, size, won });
    let next = 0, n = 0;
    a.p.x = 0; a.p.z = -4 + 1.75 + 0.5 * size; // it starts with a hit, as in the game
    a.run(240, () => { a.wish.z = a.fight.far > 1.6 + 0.4 * size ? 1 : 0; if (a.now >= next) { next = a.now + every / (cut ? 2 : 1); a.press(cut && n++ % 2 && !a.fight.note?.warned ? 'parry' : 'attack'); } });
    const what = `${cut ? 'attack and parry' : 'only attack'} every ${every} ms, size ${size}${won ? ', all patterns' : ''}`;
    left[what] = a.foe.state.health / a.fight.full;
    if (a.fight.over !== 'fallen') left[what] = -1;
  }
  const [worst, share] = Object.entries(left).sort((x, y) => x[1] - y[1])[0];
  assert.ok(share > 0.2, `${worst}: ${Object.entries(left).filter(([, s]) => s <= 0.2).map(([name, s]) => `${name} ${s.toFixed(2)}`).join('; ')}`);
  console.log(`# attacking in 96 ways loses, with at least ${(share * 100).toFixed(0)}% of the ${kind.name} left (${worst})`);
});

test('hits at the wrong time do half damage and leave you open, hits on a stunned animal do triple', () => {
  const { knife, balance } = tuning.fight, a = arena(), { fight, foe, p } = a;
  a.until(() => fight.phase === 'pattern');
  p.x = foe.at.x + (p.x - foe.at.x) / fight.far * 2; p.z = foe.at.z + (p.z - foe.at.z) / fight.far * 2;
  const before = foe.state.health;
  a.press('attack');
  a.until(() => a.hits.length);
  assert.equal(a.hits[0], 'glance'); assert.equal(before - foe.state.health, knife.glance); assert.ok(p.exposed > 0);
  // Perfect parries and dodges fill the balance bar until it is stunned.
  let stunned = null;
  const done = new Set();
  while (!stunned) { const { note } = fight; if (note && !done.has(note) && note.lands - a.core.state.clock < 0.3) { done.add(note); a.press(note.ask, a.moment(note) - 10); } a.picture(); if (fight.phase === 'stun') stunned = a.core.state.clock; assert.ok(a.core.state.clock < 40); }
  assert.equal(done.size, Math.ceil(100 / ((balance.parry.perfect + balance.dodge.perfect) / 2)), 'after a few perfect answers');
  assert.equal(foe.playing, 'stunned');
  a.wish.z = 1; a.until(() => fight.far < 1.9); a.wish.z = 0;
  const full = foe.state.health;
  a.press('attack'); a.until(() => a.hits.length === 2);
  assert.ok(['stun', 'mercy'].includes(a.hits[1])); assert.ok(Math.abs(full - foe.state.health - knife.stun) < 1e-9 || foe.state.health <= boar.fight.yields);
});

test('on its last health it gives up. Left alone it leaves, hit again it is beaten', () => {
  for (const spares of [true, false]) {
    const a = arena(), end = play(a, { spares });
    assert.equal(end.over, spares ? 'spared' : 'beaten');
    const { clock } = a.told.find((t) => t.name === 'yield');
    assert.ok(!a.strikes.some((s) => s.clock > clock), 'it never strikes again');
    if (spares) { assert.ok(end.left > 0 && end.left <= boar.fight.yields); assert.ok(a.fight.far > 5, 'and backs away'); }
  }
  // Even three times the damage only makes it give up first.
  const a = arena(); a.foe.state.health = 2;
  a.until(() => a.fight.phase === 'rest'); a.fight.clock = a.core.state.clock; a.fight.stun(); a.fight.far = 1;
  Object.assign(a.p, { x: a.foe.at.x + 1.2, z: a.foe.at.z }); a.p.yaw = Math.PI / 2;
  assert.equal(a.fight.strike({ next: 0, length: 0 }), 'mercy'); assert.ok(a.foe.state.health > 0);
});

test('a fight that breaks off can be picked up again, with the health and balance that were left', () => {
  const a = arena({ size: 1.2 });
  a.until(() => a.fight.phase === 'pattern');
  a.foe.state.health = 3.2; a.foe.state.balance = 40;
  a.fight.end('away');
  const again = new Fight({ foe: a.foe, you: a.p, kind: boar, tuning, windows: () => a.w, random: rng(1), time: a.core });
  assert.equal(again.health, 3.2); assert.equal(a.foe.state.balance, 40); assert.ok(again.full > 6);
  for (let i = 1; i < 400; i++) again.step(STEP, a.core.state.clock + i * STEP);
  assert.equal(again.over, null); assert.ok(again.grid, 'and it goes on fighting'); assert.equal(again.health, 3.2);
});

test('in the practice time waits for the right answer, nothing hurts, and it ends by itself', () => {
  const a = arena({ practice: true }), { fight, core } = a, waits = [];
  for (let i = 0; i < 9000 && fight.practice; i++) {
    a.picture();
    if (fight.waiting) {
      const { ask } = fight.waiting, { clock } = core.state;
      if (waits.at(-1) !== ask) waits.push(ask);
      for (let k = 0; k < 40; k++) a.picture();
      assert.equal(core.state.clock, clock, 'time stands still');
      a.press(ask === 'parry' ? 'attack' : 'parry'); a.picture(); a.picture();
      assert.ok(fight.waiting, 'the wrong button changes nothing');
      a.press(ask); a.picture(); a.picture();
      assert.ok(!fight.waiting);
      assert.equal(fight.log.at(-1)?.how ?? 'perfect', 'perfect');
    }
    a.wish.z = fight.phase === 'open' && fight.far > fight.reach ? 1 : 0;
    if (fight.phase === 'open' && fight.far < 2.3 && !a.p.attack) a.press('attack');
  }
  assert.deepEqual(waits, ['parry', 'dodge']);
  assert.equal(fight.practice, false); assert.equal(a.p.health, FULL); assert.ok(a.foe.state.health > fight.full * 0.7);
});
