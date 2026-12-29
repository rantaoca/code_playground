import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { inputsFor } from './player.js';

test('works out the inputs that depend on the question', () => {
  // state, a word, question, a word, decide, and one empty place.
  const [atQuestion, sameSide, inState, words, canSee, atDecision] = inputsFor([151659, 7, 151660, 8, 151661], 6);
  assert.deepEqual([...atQuestion], [0, 0, 1, 0, 0, 0]);
  assert.deepEqual([...inState], [1, 1, 0, 0, 0, 0]);
  assert.deepEqual([...atDecision], [0, 0, 0, 0, 1, 0]);
  assert.deepEqual([...new BigInt64Array(words.buffer)], [151659n, 7n, 151660n, 8n, 151661n, 151643n]);
  const rows = (table) => Array.from({ length: 6 }, (_, i) => [...table.slice(i * 6, i * 6 + 6)].join(''));
  assert.deepEqual(rows(sameSide), ['110000', '110000', '001111', '001111', '001111', '001111']);
  assert.deepEqual(rows(canSee), ['110000', '110000', '111111', '111111', '111111', '111111']);
});

for (const name of readdirSync(new URL('recordings/', import.meta.url))) {
  test(`${name} is complete`, () => {
    const { size, buffers, weights, small, own, pipelines, uniforms, steps, answer } = JSON.parse(readFileSync(new URL(`recordings/${name}`, import.meta.url)));
    const inputs = steps.filter(([kind]) => kind === 'input');
    assert.deepEqual(inputs.map(([, , , bytes]) => bytes), inputsFor([], size).map(({ length }) => length));
    for (const [buffer, , length] of [...weights, ...small]) assert.ok(length <= buffers[buffer] && length % 4 === 0);
    assert.ok(weights.every(([, at]) => at % 4 === 0));
    // Every step only reads memory that something has filled.
    const filled = new Set([...weights, ...small, ...own].map(([buffer]) => buffer));
    for (const [kind, first, second] of steps) {
      if (kind === 'copy') assert.ok(filled.has(first));
      if (kind !== 'run') { filled.add(second); continue; }
      const types = pipelines[first].bindings.split(',');
      assert.equal(types.length, second.length);
      const plain = second.map((use) => (Array.isArray(use) ? use[0] : use));
      types.forEach((type, i) => {
        if (type === 'uniform') assert.ok(uniforms[second[i]]);
        if (type === 'read-only-storage') assert.ok(filled.has(plain[i]), `buffer ${plain[i]} is read before it's filled`);
      });
      types.forEach((type, i) => { if (type === 'storage') filled.add(plain[i]); });
    }
    assert.ok(filled.has(answer[0]));
  });
}
