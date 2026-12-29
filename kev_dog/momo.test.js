import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ANIMATION, makeActor } from './momo.js';
import { names } from './dog.js';

const { width, height, columns, animations } = JSON.parse(readFileSync(new URL('momo/animations.json', import.meta.url)));
const show = (actor, count) => Array.from({ length: count }, () => actor.next());

test('every reaction has its own animation, and all pictures exist', () => {
  assert.deepEqual(Object.keys(ANIMATION), names);
  assert.equal(new Set(Object.values(ANIMATION)).size, names.length);
  for (const [reaction, name] of Object.entries(ANIMATION)) assert.ok(animations[name], reaction);
  const png = readFileSync(new URL('momo/momo.png', import.meta.url)), last = Math.max(...Object.values(animations).flatMap(({ start, loop }) => [...start, ...loop]));
  assert.equal(png.readUInt32BE(16), columns * width);
  assert.equal(png.readUInt32BE(20), Math.ceil((last + 1) / columns) * height);
});

const small = {
  idle: { start: [], loop: [0, 1] },
  listen: { start: [], loop: [2] },
  sit: { start: [10, 11], loop: [12, 13], back: true },
  lie: { start: [10, 11, 20], loop: [21], back: true },
  beg: { start: [10, 11], loop: [30], back: true, seconds: 0.5 },
  wag: { start: [40], loop: [41, 42], seconds: 0.5 },
};

test('he sits down, stays sitting while he listens, and gets up again', () => {
  const actor = makeActor(small, 'idle');
  assert.deepEqual(show(actor, 3), [0, 1, 0]);
  actor.play('sit');
  assert.deepEqual(show(actor, 5), [10, 11, 12, 13, 12]);
  actor.play('listen');
  actor.play('sit');
  assert.deepEqual(show(actor, 2), [13, 12]);
  actor.play('wag');
  assert.deepEqual(show(actor, 8), [11, 10, 40, 41, 42, 41, 0, 1]);
});

test('he goes from sitting to lying without standing up, and gets up by himself after begging', () => {
  const actor = makeActor(small, 'idle');
  actor.play('sit');
  show(actor, 3);
  actor.play('lie');
  assert.deepEqual(show(actor, 2), [20, 21]);
  actor.play('beg');
  assert.deepEqual(show(actor, 7), [20, 30, 30, 30, 11, 10, 0]);
});

test('with less motion, he holds one picture', () => {
  const actor = makeActor(small, 'idle', { still: true });
  assert.deepEqual(show(actor, 2), [0, 0]);
  actor.play('sit');
  assert.deepEqual(show(actor, 2), [12, 12]);
});
