import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REACTIONS, PROMPT, question, rank, pick } from './dog.js';

const names = Object.keys(REACTIONS);
const chances = (given, rest = 0.001) => Object.fromEntries(names.map((name) => [name, given[name] ?? rest]));

test('every reaction has a hint', () => {
  const { options, descriptions } = question(PROMPT);
  assert.ok(options.length > 40 && options.length <= 255);
  for (const option of options) assert.ok(descriptions[option], option);
});

test('a favorite loses to a reaction that stands out', () => {
  const favorites = [chances({ 'wags his tail': 0.5 })];
  const ranked = rank(chances({ 'wags his tail': 0.4, 'sits down': 0.3 }), favorites);
  assert.equal(ranked[0].reaction, 'sits down');
  assert.ok(Math.abs(ranked.reduce((sum, r) => sum + r.chance, 0) - 1) < 1e-9);
});

test('picks only between close choices', () => {
  const ranked = [{ reaction: 'a', chance: 0.5 }, { reaction: 'b', chance: 0.3 }, { reaction: 'c', chance: 0.1 }];
  const seen = new Set(Array.from({ length: 500 }, () => pick(ranked).reaction));
  assert.deepEqual([...seen].sort(), ['a', 'b']);
});
