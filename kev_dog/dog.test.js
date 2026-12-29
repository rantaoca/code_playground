import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REACTIONS, PROMPT, USUAL, names, question, rank, pick } from './dog.js';

test('every reaction has its own short version and a usual chance', () => {
  const { options } = question(PROMPT);
  assert.ok(options.length > 40 && options.length <= 255);
  assert.equal(new Set(options).size, names.length);
  assert.deepEqual(Object.keys(USUAL), names);
});

test('finds the reaction that stands out, even among favorites', () => {
  for (const wanted of names) {
    // A pretend Kev: his favorites are as likely as always, and one reaction stands out.
    const ranked = rank(Object.fromEntries(names.map((r) => [REACTIONS[r], r === wanted ? 0.6 : USUAL[r] * 0.4])));
    assert.equal(ranked[0].reaction, wanted);
    assert.equal(ranked.length, names.length);
    assert.ok(Math.abs(ranked.reduce((sum, r) => sum + r.chance, 0) - 1) < 1e-9);
  }
});

test('picks only between close choices', () => {
  const ranked = [{ reaction: 'a', chance: 0.5 }, { reaction: 'b', chance: 0.3 }, { reaction: 'c', chance: 0.1 }];
  const seen = new Set(Array.from({ length: 500 }, () => pick(ranked).reaction));
  assert.deepEqual([...seen].sort(), ['a', 'b']);
});
