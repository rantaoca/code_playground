import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Core, newState } from '../src/core.js';
import { FigureShape } from '../src/look/figures.js';
import { rng } from '../src/lib/random.js';
import { Quality } from '../src/quality.js';
import { judge } from '../src/ui/judge.js';

const tuning = JSON.parse(readFileSync(new URL('../tuning.json', import.meta.url), 'utf8'));
const makeCore = () => { const errors = []; return { errors, core: new Core({ files: {}, state: newState('x'), onError: (e) => errors.push(e.message) }) }; };

test('a module that fails to start leaves the old one running', () => {
  const { core, errors } = makeCore();
  core.use({ name: 'a', start: () => ({ version: 1 }) });
  assert.equal(core.use({ name: 'a', start: () => { throw new Error('bad edit'); } }), false);
  assert.equal(core.get('a').version, 1);
  assert.deepEqual(errors, ['bad edit']);
});

test('a module that breaks while running goes back to its last version', () => {
  const { core, errors } = makeCore();
  core.use({ name: 'a', start: () => ({ version: 1, frame() {} }) });
  core.use({ name: 'a', start: () => ({ version: 2, frame() { throw new Error('later'); } }) });
  core.frame(16); core.frame(32);
  assert.equal(core.get('a').version, 1);
  assert.deepEqual(errors, ['later']);
});

test('replacing a module starts everything built on it again, in the right order', () => {
  const { core } = makeCore(), log = [];
  const add = (name, order, after) => core.use({ name, order, after, start() { log.push(`+${name}`); return { stop: () => log.push(`-${name}`) }; } });
  add('look', 90); add('world', 40, ['look']); add('player', 20, ['world']); add('hands', 30, ['look', 'player']); add('ui', 95);
  log.length = 0;
  add('look', 90);
  assert.deepEqual(log, ['-hands', '-player', '-world', '-look', '+look', '+world', '+player', '+hands']);
  assert.deepEqual([...core.modules.keys()], ['player', 'hands', 'world', 'look', 'ui']);
});

test('game time is the same at 30, 60 and 120 frames a second', () => {
  const steps = [30, 60, 120].map((fps) => {
    const { core } = makeCore();
    let n = 0;
    core.use({ name: 'a', start: () => ({ step() { n++; } }) });
    core.setMode('play');
    for (let i = 1; i <= fps * 2; i++) core.frame(1000 + i * 1000 / fps);
    return n;
  });
  assert.ok(Math.max(...steps) - Math.min(...steps) <= 5, steps.join(', '));
});

const phone = () => new Quality({ ...tuning.quality.phone, patience: tuning.quality.patience });
const feed = (q, ms, seconds) => { for (let t = 0; t < seconds * 1000; t += ms) q.beat(ms); };

test('quality gives up resolution first, then splats, then far grass and mist', () => {
  for (const { levels } of [tuning.quality.phone, tuning.quality.computer]) for (let i = 1; i < levels.length; i++) {
    const a = levels[i - 1], b = levels[i];
    assert.ok(b.scale <= a.scale && b.splats <= a.splats && b.far <= a.far, `level ${i + 1} is never better than the one before`);
  }
  const { levels, start } = tuning.quality.phone;
  assert.equal(levels[start].splats, 300000);
  for (const l of levels) assert.ok(l.scale >= 0.75 && l.scale <= 1.5 && l.splats >= 150000 && l.splats <= 500000);
  assert.ok(levels.findIndex((l) => l.splats < 300000) > levels.findIndex((l) => l.scale <= 0.8));
});

test('slow frames lower the quality, fast ones raise it again', () => {
  const q = phone(), start = q.level;
  feed(q, 16.7, 3);
  assert.equal(q.level, start, 'smooth frames change nothing at once');
  feed(q, 25, 4);
  assert.ok(q.level > start);
  const low = q.level;
  feed(q, 16.7, 40);
  assert.ok(q.level < low);
});

test('a phone that cannot hold 60 fps settles at an even 30', () => {
  const q = phone();
  feed(q, 28, 40);
  assert.equal(q.level, q.levels.length - 1);
  assert.equal(q.locked, true);
  assert.equal(q.rest, 2);
});

test('a level that turns out too heavy is tried less and less often', () => {
  const q = phone();
  let changes = 0;
  // A made-up phone that is smooth from level 5 down, and slow above it.
  for (let t = 0; t < 600000;) { const ms = q.level < 4 ? 25 : 16.7; if (q.beat(ms)) changes++; t += ms; }
  assert.ok(changes < 24, `${changes} changes in 10 minutes`);
});

test('120 Hz screens still aim for 60 pictures a second', () => {
  const q = phone();
  feed(q, 8.3, 3);
  assert.equal(q.rest, 2);
});

// A made-up screen, and a graphics chip that works on one picture after the other. The game gets a turn whenever fewer than
// `queue` pictures wait for the chip, as in a browser.
const screen = (q, { turn, work, seconds, wobble = 0, queue = 1 }) => {
  const random = rng(5), seen = { drawn: 0, pauses: 0, longest: 0 }, jobs = []; let last = 0, beat = 0, drew = 0;
  for (let t = turn; t < seconds * 1000; t += turn) {
    while (jobs.length && jobs[0] <= t) jobs.shift();
    if (jobs.length >= queue) continue;
    q.beat(t - last + (random() - 0.5) * wobble); last = t; if (q.asking) seen.pauses++;
    if (++beat % q.rest) continue;
    jobs.push(Math.max(t, jobs.at(-1) ?? 0) + (typeof work === 'function' ? work(q) : work) - 0.01); seen.drawn++; seen.longest = Math.max(seen.longest, t - drew); drew = t;
  }
  return { ...seen, fps: seen.drawn / seconds };
};

test('a screen in low power mode shows 30 pictures a second, and that costs no quality', () => {
  for (const wobble of [0, 3]) {
    const q = phone(), start = q.level, first = screen(q, { turn: 33.3, work: 12, seconds: 3, wobble }); assert.ok(q.period > 30 && !q.locked && q.rest === 1 && q.level <= start, `level ${q.level}`); assert.ok(first.longest < 300, `it stood still for ${first.longest.toFixed(0)} ms`);
    const later = screen(q, { turn: 33.3, work: 14, seconds: 300, wobble }); assert.ok(q.level <= start && !q.locked); assert.ok(later.fps > 29.8, `${later.fps.toFixed(1)} fps`); assert.ok(later.longest < 110 && later.pauses <= 6, `${later.pauses} pauses, ${later.longest.toFixed(0)} ms`);
    // Too much even for 30 a second: it gives up quality, but never shows fewer.
    screen(q, { turn: 33.3, work: 45, seconds: 30, wobble }); assert.ok(q.level > start && q.rest === 1);
    // Switched off, it's known within two seconds, also if the game is too slow for the screen just then.
    screen(q, { turn: 16.7, work: 10, seconds: 3, wobble }); assert.ok(q.period < 17 && q.rest === 1);
  }
  const q = phone(); screen(q, { turn: 33.3, work: 12, seconds: 20 }); screen(q, { turn: 16.7, work: 22, seconds: 125 }); assert.ok(q.period < 17, 'within two minutes');
});

test('a slow game is never taken for a slow screen', () => {
  for (const work of [17, 20, 25, 30, 33, 36, 40, 50, 70]) for (const turn of [16.7, 8.33, 11.1]) for (const wobble of [0, 3]) for (const queue of [1, 2, 3]) {
    const q = phone(); let wrong = 0, lowest = 0;
    const got = screen(q, { turn, work: () => { if (q.period > 30) wrong++; lowest = Math.max(lowest, q.level); return work; }, seconds: 200, wobble, queue }); assert.equal(wrong, 0, `${work} ms on a screen with ${(1000 / turn).toFixed(0)}, queue ${queue}`);
    if (work > turn * Math.round(16.7 / turn) * 1.25) assert.equal(lowest, q.levels.length - 1, `${work} ms, ${turn}, queue ${queue}: it gives up what it can`); assert.ok(got.pauses < 30, `${work} ms: ${got.pauses} turns undrawn to find out`);
  }
});

test('it never leaves pictures undrawn in a fight', () => {
  // A turn that comes late, and the next one early, don't change its mind.
  { const q = phone(); for (let i = 0; i < 300; i++) q.beat(i % 5 === 3 ? 46 : i % 5 === 4 ? 20.6 : 33.3); assert.ok(q.period > 30 && q.rest === 1 && q.level <= q.start); }
  const q = phone(); q.may = false; const { pauses } = screen(q, { turn: 33.3, work: 12, seconds: 20 }); assert.equal(pauses, 0);
  q.may = true; screen(q, { turn: 33.3, work: 12, seconds: 5 }); assert.ok(q.period > 30 && q.rest === 1 && !q.locked && q.level <= q.start, 'and finds out afterwards');
  q.ask(6); q.may = false; assert.ok(q.beat(33.3)); assert.equal(q.rest, 1);
});

test('strokes reach less far when there are too many splats, and never jump', () => {
  const q = phone();
  let last = q.detail;
  for (let i = 0; i < 600; i++) { const now = q.fit(500000 * q.detail * q.detail, 1 / 60); assert.ok(Math.abs(now - last) < 0.01); last = now; }
  assert.ok(500000 * last * last < 270000 && 500000 * last * last > 220000);
});

test('strokes do not shrink too far while the count of splats is late', () => {
  const q = phone();
  let counted = 500000, countedWith = 1, asked = 1, lowest = 1;
  for (let i = 0; i < 1200; i++) {
    lowest = Math.min(lowest, q.fit(counted, 1 / 60, countedWith));
    if (i % 60 === 59) { counted = 500000 * asked * asked; countedWith = asked; asked = q.detail; } // one count a second, a second late
  }
  assert.ok(lowest > 0.65 && counted < 280000, `fell to ${lowest.toFixed(2)}, ended with ${Math.round(counted)}`);
});

test('the speed test passes a run like the one on a real phone, fails a slow one, and says so if the screen is what is slow', () => {
  const run = { freeze: 40, memory: 2e8, memoryStart: 2e8, splats: 3e5, scale: 1, level: 3, seconds: 60, locked: false };
  assert.equal(judge({ ...run, times: Array(1000).fill(16.7) }).pass, true);
  const mixed = (n, usual, late, slow) => judge({ ...run, times: [...Array(n - late).fill(usual), ...Array(late).fill(slow)] });
  // 59.2 fps on average and 45.2 in the slowest 5%, as the user measured.
  const real = mixed(1000, 16.602, 50, 1000 / 45.25); assert.deepEqual([real.pass, real.rows[0][1], real.rows[1][1]], [true, '59.2 fps', '45.2 fps']);
  // Just below either limit is a fail, and the text never rounds it up to the limit.
  const under = mixed(1000, 1000 / 58.97, 0, 0); assert.deepEqual([under.pass, under.failed, under.rows[0][1]], [false, ['average fps'], '58.9 fps']);
  const jerky = mixed(1000, 16.2, 50, 1000 / 39.9); assert.deepEqual([jerky.pass, jerky.failed], [false, ['slowest 5%']]);
  assert.deepEqual(judge({ ...run, times: Array(1000).fill(33.3), locked: true }).failed, ['average fps', 'slowest 5%'], 'the game can only hold 30 itself');
  // Low power mode shows 30 pictures a second whatever the game does.
  const saving = judge({ ...run, times: Array(1000).fill(33.3), turn: 33.3 }); assert.deepEqual([saving.pass, saving.capped, saving.failed], [null, 30, []]);
  assert.deepEqual(judge({ ...run, times: Array(1000).fill(33.3), turn: 33.3, memory: 5e8 }).pass, false);
  assert.equal(judge({ ...run, times: Array(1000).fill(16.7), turn: 8.33 }).capped, 0);
  const slow = judge({ ...run, freeze: 240, times: [...Array(900).fill(16.7), ...Array(100).fill(50)] });
  assert.deepEqual([slow.pass, slow.failed], [false, ['average fps', 'slowest 5%', 'smooth', 'freeze']]);
  assert.equal(judge({ ...run, times: [] }).pass, false);
});

test('a limb with radius 0 at one end narrows to a point, and no disc sticks out of it', () => {
  const shape = new FigureShape().limb(0, [0, 0, 0], [0, 1, 0], 0.1, 0, [1, 1, 1], { flat: 0.3, up: [1, 0, 0], caps: false });
  let nearest = 1;
  for (let i = 0; i < shape.discs.length; i += 16) {
    const [x, y, z, along] = shape.discs.slice(i, i + 4), across = shape.discs[i + 11], round = 0.1 * (1 - y);
    assert.ok(Math.hypot(x / 0.3, z) < round * 1.01 && Math.max(across, along * 0.1) < Math.max(round, 0.0005), `at ${y}`);
    nearest = Math.min(nearest, 1 - y);
  }
  assert.ok(nearest < 0.01);
});
