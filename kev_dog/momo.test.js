import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ANIMATION, makeActor } from './momo.js';
import { REACTIONS } from './dog.js';

const { width, height, animations } = JSON.parse(readFileSync(new URL('momo/animations.json', import.meta.url)));
const show = (actor, count) => Array.from({ length: count }, () => actor.next().join(' '));

test('every animation belongs to a reaction, and its pictures exist', () => {
  for (const [reaction, name] of Object.entries(ANIMATION)) assert.ok(REACTIONS[reaction] && animations[name], reaction);
  for (const [name, { start, loop }] of Object.entries(animations)) {
    const png = readFileSync(new URL(`momo/${name}.png`, import.meta.url));
    assert.equal(png.readUInt32BE(20), height);
    assert.equal(png.readUInt32BE(16) / width, Math.max(...start, ...loop) + 1);
  }
});

const small = {
  idle: { start: [], loop: [0, 1] },
  listen: { start: [], loop: [0] },
  sit: { start: [0, 1], loop: [2, 3], stay: true },
  wag: { start: [0], loop: [1, 2], seconds: 0.5 },
};

test('he sits down, stays sitting while he listens, and gets up again', () => {
  const actor = makeActor(small, 'idle');
  assert.deepEqual(show(actor, 3), ['idle 0', 'idle 1', 'idle 0']);
  actor.play('sit');
  assert.deepEqual(show(actor, 5), ['sit 0', 'sit 1', 'sit 2', 'sit 3', 'sit 2']);
  actor.play('listen');
  actor.play('sit');
  assert.deepEqual(show(actor, 2), ['sit 3', 'sit 2']);
  actor.play('wag');
  assert.deepEqual(show(actor, 8), ['sit 1', 'sit 0', 'wag 0', 'wag 1', 'wag 2', 'wag 1', 'idle 0', 'idle 1']);
});

test('with less motion, he holds one picture', () => {
  const actor = makeActor(small, 'idle', { still: true });
  assert.deepEqual(show(actor, 2), ['idle 0', 'idle 0']);
  actor.play('sit');
  assert.deepEqual(show(actor, 2), ['sit 2', 'sit 2']);
});
