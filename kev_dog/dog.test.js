import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REACTIONS, PROMPT, USUAL, names, makeGroups, question, react, pick } from './dog.js';

test('every reaction has a hint and a usual chance', () => {
  const { options, descriptions } = question(PROMPT, names);
  assert.ok(options.length > 40 && options.length <= 255);
  for (const option of options) assert.ok(descriptions[option], option);
  assert.deepEqual(Object.keys(USUAL), names);
});

test('every reaction is in one group, and no question is big', () => {
  for (const count of [5, 10]) {
    assert.deepEqual(makeGroups(count).flat().sort(), [...names].sort());
    assert.ok(makeGroups(count).every((group) => group.length <= 10));
  }
});

// A pretend Kev: its favorite is always likely, and one reaction stands out for this message.
const pretend = (wanted, sizes = []) => async (message, options) => {
  sizes.push(options.length);
  return Object.fromEntries(options.map((o) => [o, o === wanted ? 0.6 : USUAL[o] * 0.5]));
};

test('finds the reaction that stands out, wherever it is', async () => {
  for (const settings of [{ groups: 5, finalists: 2 }, { groups: 10, finalists: 1 }]) {
    for (const wanted of names) {
      const sizes = [];
      const ranked = await react(pretend(wanted, sizes), 'x', settings);
      assert.equal(ranked[0].reaction, wanted);
      assert.ok(Math.abs(ranked.reduce((sum, r) => sum + r.chance, 0) - 1) < 1e-9);
      assert.ok(sizes.length === settings.groups + 1 && Math.max(...sizes) <= 10);
    }
  }
});

test('picks only between close choices', () => {
  const ranked = [{ reaction: 'a', chance: 0.5 }, { reaction: 'b', chance: 0.3 }, { reaction: 'c', chance: 0.1 }];
  const seen = new Set(Array.from({ length: 500 }, () => pick(ranked).reaction));
  assert.deepEqual([...seen].sort(), ['a', 'b']);
});
