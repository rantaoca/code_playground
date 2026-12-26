// Run with: node --test bayesian_optimizer/optimizer.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const O = require('./optimizer.js');
const [coffee] = require('./examples.js');

const number = (id, min, max, step) => ({ id, name: id, type: 'number', min, max, step });

function optimize({ params, goal = 'max', truth, measure = truth, runs, seed = 1 }) {
  const exp = { goal, seed, params, runs: [] };
  const rng = O.makeRng('noise', seed);
  for (let i = 0; i < runs; i++) {
    const { settings } = O.analyze(exp).next;
    exp.runs.push({ settings, result: measure(settings, rng) });
  }
  return { exp, best: O.analyze(exp).best };
}

test('finds a peak in two settings', () => {
  const truth = (s) => 10 - (s.x - 7) ** 2 - (s.y - 2) ** 2;
  const { best } = optimize({ params: [number('x', 0, 10, 0.5), number('y', 0, 10, 0.5)], truth, runs: 14 });
  assert.ok(truth(best.settings) > 9.4, JSON.stringify(best.settings));
});

test('minimizes, and reports predictions in the original units', () => {
  const truth = (s) => 100 + 5 * (s.x - 3) ** 2;
  const { best } = optimize({ params: [number('x', 0, 10)], goal: 'min', truth, runs: 10 });
  assert.ok(Math.abs(best.settings.x - 3) < 0.4, `x=${best.settings.x}`);
  assert.ok(Math.abs(best.prediction.mean - 100) < 3, `mean=${best.prediction.mean}`);
});

test('handles a log-scale setting and a choice together', () => {
  const params = [{ id: 'rate', type: 'log', min: 1e-5, max: 1 }, { id: 'kind', type: 'choice', options: ['a', 'b', 'c'] }];
  const truth = (s) => -Math.abs(Math.log10(s.rate) + 2.7) - (s.kind === 'b' ? 0 : 0.7);
  const { best } = optimize({ params, truth, runs: 15 });
  assert.equal(best.settings.kind, 'b');
  assert.ok(Math.abs(Math.log10(best.settings.rate) + 2.7) < 0.3, `rate=${best.settings.rate}`);
});

test('coffee example: gets close to the best cup with noisy tasting', () => {
  const truth = (s) => coffee.simulate(s);
  const scores = [1, 2, 3, 4, 5].map((seed) => truth(optimize({ params: coffee.experiment.params, truth, measure: coffee.simulate, runs: 22, seed }).best.settings));
  scores.sort((a, b) => a - b);
  assert.ok(scores[2] > 8.4, `median true score ${scores[2]} of 9`); // 8.4 is the most you can get with pre-infusion off
});

test('suggestions stay on the grid and inside the range', () => {
  const params = [number('a', 0.1, 0.95, 0.1), number('b', -5, 5), { id: 'c', type: 'choice', options: ['x', 'y'] }];
  const { exp } = optimize({ params, truth: (s) => s.a + s.b, runs: 12 });
  for (const { settings } of exp.runs) {
    assert.ok([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9].includes(settings.a), `a=${settings.a}`);
    assert.ok(settings.b >= -5 && settings.b <= 5);
    assert.ok(['x', 'y'].includes(settings.c));
  }
});

test('the same experiment always gives the same suggestion', () => {
  const { exp } = optimize({ params: [number('x', 0, 1), number('y', 0, 1)], truth: (s) => s.x * s.y, runs: 7 });
  assert.deepEqual(O.analyze(exp).next.settings, O.analyze(structuredClone(exp)).next.settings);
});

test('skipping a suggestion gives a different one', () => {
  for (const runs of [0, 2, 8]) {
    const { exp } = optimize({ params: [number('x', 0, 10, 1), number('y', 0, 10, 1)], truth: (s) => -((s.x - 4) ** 2) - s.y, runs });
    const first = O.analyze(exp).next.settings;
    assert.notDeepEqual(O.analyze(exp, [first]).next.settings, first, `after ${runs} runs`);
  }
});

test('survives awkward data', () => {
  const x = number('x', 0, 10, 1);
  const run = (settings, result) => ({ settings, result });
  const cases = {
    identicalResults: [[x], [1, 5, 9, 3].map((v) => run({ x: v }, 5))],
    repeatedSettings: [[x], [5, 5, 5, 5].map((v, i) => run({ x: v }, i))],
    outsideRange: [[x], [-20, 5, 40, 7].map((v) => run({ x: v }, v))],
    removedOption: [[{ id: 'c', type: 'choice', options: ['a', 'b'] }], ['a', 'b', 'gone', 'gone'].map((v, i) => run({ c: v }, i))],
    hugeValues: [[x], [1, 5, 9, 3].map((v) => run({ x: v }, v * 1e12))],
  };
  for (const [name, [params, runs]] of Object.entries(cases)) {
    const { next, best } = O.analyze({ goal: 'max', seed: 1, params, runs });
    for (const v of [next.prediction.mean, next.prediction.runSd, next.expectedGain, best.prediction.mean]) assert.ok(Number.isFinite(v), name);
    if (params[0].type === 'choice') assert.ok(params[0].options.includes(best.settings.c), 'never suggests a removed option');
    else assert.ok(next.settings.x >= 0 && next.settings.x <= 10, name);
  }
});

test('gradient matches finite differences', () => {
  const { objective, priors, squaredDiffs, buildSpace } = O._internal;
  const { exp } = optimize({ params: coffee.experiment.params, truth: coffee.simulate, runs: 6 });
  const space = buildSpace(exp.params, exp.runs);
  const X = exp.runs.map((r) => space.encode(r.settings));
  const diffs = squaredDiffs(space, X);
  const y = Float64Array.from(exp.runs, (r) => (r.result - 6) / 2);
  const prior = priors(space);
  const theta = [-0.3, 0.1, 0.4, -0.2, 0.2, 0.1, -2];
  const { grad } = objective(theta, diffs, y, prior);
  theta.forEach((_, i) => {
    const at = (d) => objective(theta.map((t, j) => (j === i ? t + d : t)), diffs, y, prior).value;
    assert.ok(Math.abs((at(1e-5) - at(-1e-5)) / 2e-5 - grad[i]) < 1e-5, `theta[${i}]`);
  });
});

test('log expected improvement is continuous across its two formulas', () => {
  const a = O.logExpectedImprovement(-5.999, 1, 0);
  const b = O.logExpectedImprovement(-6.001, 1, 0);
  assert.ok(Math.abs(a - b) < 0.02, `${a} vs ${b}`);
});

// ---------- Comparisons ----------

// Runs the app's loop, answering each comparison from a hidden score.
function optimizeByComparing({ params, truth, runs, seed = 1, sameWithin = 0 }) {
  const exp = { feedback: 'compare', goal: 'max', seed, params, runs: [] };
  for (let i = 0; i < runs; i++) {
    const { settings } = O.analyze(exp).next;
    const best = exp.runs[O.bestRunIndex(exp)];
    const gap = best ? truth(settings) - truth(best.settings) : 0;
    const outcome = Math.abs(gap) <= sameWithin ? 'same' : gap > 0 ? 'better' : 'worse';
    exp.runs.push({ id: `r${i}`, settings, ...(best ? { against: best.id, outcome } : { against: null, outcome: null }) });
  }
  return { exp, ...O.analyze(exp) };
}

test('comparisons: finds a hidden number', () => {
  const misses = [1, 2, 3, 4, 5].map((seed) => {
    const { best } = optimizeByComparing({ params: [number('x', 0, 100, 1)], truth: (s) => -Math.abs(s.x - 37), runs: 12, seed });
    return Math.abs(best.settings.x - 37);
  });
  misses.sort((a, b) => a - b);
  assert.ok(misses[2] <= 3, `misses ${misses}`);
});

test('comparisons: handles a log-scale setting and a choice together', () => {
  const params = [{ id: 'rate', type: 'log', min: 1e-5, max: 1 }, { id: 'kind', type: 'choice', options: ['a', 'b', 'c'] }];
  const truth = (s) => -Math.abs(Math.log10(s.rate) + 2.7) - (s.kind === 'b' ? 0 : 0.7);
  const { best } = optimizeByComparing({ params, truth, runs: 16 });
  assert.equal(best.settings.kind, 'b');
  assert.ok(Math.abs(Math.log10(best.settings.rate) + 2.7) < 0.5, `rate=${best.settings.rate}`);
});

test('comparisons: chances are sensible and suggestions repeatable', () => {
  const { exp, model, best, next } = optimizeByComparing({ params: [number('x', 0, 100, 1)], truth: (s) => -Math.abs(s.x - 37), runs: 12 });
  const chance = (x) => model.predict({ x }).chance;
  assert.ok(Math.abs(model.predict(exp.runs[O.bestRunIndex(exp)].settings).chance - 0.5) < 1e-3, 'the best run is even with itself');
  assert.ok(best.prediction.chance > 0.45 && best.prediction.chance < 1);
  assert.ok(chance(95) < 0.25, `far-off settings should usually lose: ${chance(95)}`);
  assert.deepEqual(O.analyze(structuredClone(exp)).next.settings, next.settings);
  assert.notDeepEqual(O.analyze(exp, [next.settings]).next.settings, next.settings, 'skipping moves on');
});

test('comparisons: the best run is the latest winner', () => {
  const run = (id, against, outcome) => ({ id, settings: { x: 1 }, against, outcome });
  const best = (...runs) => O.bestRunIndex({ feedback: 'compare', runs });
  assert.equal(best(), -1);
  assert.equal(best(run('a', null, null)), 0);
  assert.equal(best(run('a', null, null), run('b', 'a', 'worse'), run('c', 'a', 'same')), 0);
  assert.equal(best(run('a', null, null), run('b', 'a', 'better'), run('c', 'b', 'worse')), 1);
});

test('comparisons: survives awkward data', () => {
  const x = number('x', 0, 10, 1);
  const run = (id, v, against = null, outcome = null) => ({ id, settings: { x: v }, against, outcome });
  const cases = {
    nothingCompared: [run('a', 1), run('b', 5), run('c', 9), run('d', 3)],
    lostOpponent: [run('a', 1), run('b', 5, 'gone', 'better'), run('c', 9, 'a', 'worse')],
    contradictions: [run('a', 1), run('b', 5, 'a', 'better'), run('c', 1, 'b', 'better'), run('d', 5, 'c', 'better'), run('e', 1, 'd', 'better')],
    comparedWithItsOwnSettings: [run('a', 5), run('b', 5, 'a', 'better'), run('c', 5, 'b', 'worse'), run('d', 5, 'b', 'same')],
    allTheSame: [run('a', 1), run('b', 5, 'a', 'same'), run('c', 9, 'a', 'same'), run('d', 3, 'a', 'same')],
  };
  for (const [name, runs] of Object.entries(cases)) {
    const { next, best } = O.analyze({ feedback: 'compare', goal: 'max', seed: 1, params: [x], runs });
    for (const v of [next.prediction.chance, next.expectedGain, best.prediction.chance]) assert.ok(Number.isFinite(v), name);
    assert.ok(next.settings.x >= 0 && next.settings.x <= 10, name);
  }
});

test('comparisons: the fitted gaps are the most likely ones', () => {
  // At the peak, each weight equals the slope of the log likelihood.
  const runs = [[0, 0], [0, 1], [1, 1]];
  const K = Float64Array.from(runs.flatMap((a) => runs.map((b) => Math.exp(-((a[0] - b[0]) ** 2) - (a[1] - b[1]) ** 2))));
  const duels = [{ a: 1, b: 0, share: 1 }, { a: 2, b: 1, share: 0 }, { a: 2, b: 0, share: 0.5 }];
  const scale = 0.4;
  const { weights } = O._internal.solveDuels(K, 3, duels, scale);
  const cov = (i, j) => K[i * 3 + j];
  const gaps = duels.map((p) => duels.reduce((sum, q, c) => sum + weights[c] * (cov(p.a, q.a) - cov(p.a, q.b) - cov(p.b, q.a) + cov(p.b, q.b)), 0));
  const cdf = (z) => { // midpoint rule, independent of the engine's own formula
    let sum = 0;
    for (let i = 0; i < 20000; i++) sum += Math.exp(-0.5 * (-8 + ((i + 0.5) / 20000) * (z + 8)) ** 2);
    return (sum * (z + 8)) / 20000 / Math.sqrt(2 * Math.PI);
  };
  const logLik = (gap, share) => share * Math.log(cdf(gap / scale)) + (1 - share) * Math.log(cdf(-gap / scale));
  duels.forEach(({ share }, c) => {
    const slope = (logLik(gaps[c] + 1e-4, share) - logLik(gaps[c] - 1e-4, share)) / 2e-4;
    assert.ok(Math.abs(slope - weights[c]) < 1e-3, `duel ${c}: slope ${slope}, weight ${weights[c]}`);
  });
});
