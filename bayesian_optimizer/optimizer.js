/*
 * Bayesian optimization engine. No dependencies and no DOM access, so it runs
 * in the browser (window.Optimizer) and in Node (require) for tests.
 *
 * Model: Gaussian process, Matern 5/2 kernel, one length scale per setting,
 * learned noise. Next run: expected improvement over the best modelled run.
 *
 * Experiment shape used here:
 *   { feedback: 'score' | 'compare', goal: 'max' | 'min', seed, params: [param], runs: [run] }
 *   param: { id, type: 'number' | 'log' | 'choice', min, max, step, options }
 *   run, scored:   { settings, result }
 *   run, compared: { id, settings, against: id of another run, outcome: 'better' | 'same' | 'worse' }
 *   settings: { [param.id]: number | string }
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Optimizer = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SQRT5 = Math.sqrt(5);
  const LOG_SQRT_2PI = 0.5 * Math.log(2 * Math.PI);
  const Z80 = 1.2816; // half-width of an 80% interval, in standard deviations
  const ENUMERATE_LIMIT = 3000;

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  // ---------- Seeded randomness, so a suggestion is the same after a reload ----------

  function makeRng(...parts) {
    let h = 2166136261;
    for (const ch of parts.join('|')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return function () {
      h = (h + 0x6d2b79f5) | 0;
      let t = Math.imul(h ^ (h >>> 15), 1 | h);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- Settings <-> model coordinates ----------
  // Numbers map to 0..1 across their range. Choices map to an option index and
  // only ever count as "same" or "different".

  function decimalsOf(n) {
    const m = String(n).match(/(?:\.(\d+))?(?:e([+-]?\d+))?$/i);
    return Math.max(0, (m[1] || '').length - Number(m[2] || 0));
  }

  // Smallest increment worth suggesting when the user gave no step.
  function resolution(param) {
    return param.step > 0 ? param.step : Math.pow(10, Math.floor(Math.log10((param.max - param.min) / 100)));
  }

  function decimals(param) {
    return Math.min(10, Math.max(decimalsOf(resolution(param)), param.step > 0 ? decimalsOf(param.min) : 0));
  }

  function snap(param, value) {
    if (param.type === 'choice') return value;
    if (param.type === 'log' && !(param.step > 0)) return clamp(Number(value.toPrecision(3)), param.min, param.max);
    const res = resolution(param);
    const last = Math.floor((param.max - param.min) / res + 1e-9);
    const k = clamp(Math.round((value - param.min) / res), 0, last);
    return Number((param.min + k * res).toFixed(decimals(param)));
  }

  function toUnit(param, value) {
    if (param.type === 'log') return Math.log(value / param.min) / Math.log(param.max / param.min);
    return (value - param.min) / (param.max - param.min);
  }

  function fromUnit(param, u) {
    if (param.type === 'log') return param.min * Math.pow(param.max / param.min, u);
    return param.min + u * (param.max - param.min);
  }

  function buildSpace(params, runs) {
    const dims = params.map((param) => {
      if (param.type !== 'choice') return { param, isChoice: false };
      // Options that were removed later can still appear in old runs.
      const known = param.options.slice();
      for (const r of runs) if (!known.includes(r.settings[param.id])) known.push(r.settings[param.id]);
      return { param, isChoice: true, known, count: param.options.length };
    });
    return {
      dims,
      encode: (settings) =>
        dims.map((d) => (d.isChoice ? d.known.indexOf(settings[d.param.id]) : toUnit(d.param, settings[d.param.id]))),
      decode: (x) => {
        const out = {};
        dims.forEach((d, i) => {
          out[d.param.id] = d.isChoice ? d.known[x[i]] : snap(d.param, fromUnit(d.param, x[i]));
        });
        return out;
      },
    };
  }

  const snapUnit = (d, u) => toUnit(d.param, snap(d.param, fromUnit(d.param, clamp(u, 0, 1))));

  function randomPoint(space, rng) {
    return space.dims.map((d) => (d.isChoice ? Math.floor(rng() * d.count) : snapUnit(d, rng())));
  }

  // Every combination, when the space is small enough to check completely.
  function enumerate(space) {
    const axes = [];
    let total = 1;
    for (const d of space.dims) {
      let axis;
      if (d.isChoice) {
        axis = Array.from({ length: d.count }, (_, i) => i);
      } else {
        if (!(d.param.step > 0)) return null;
        const n = Math.floor((d.param.max - d.param.min) / d.param.step + 1e-9) + 1;
        if (n > ENUMERATE_LIMIT) return null;
        axis = Array.from({ length: n }, (_, i) => toUnit(d.param, snap(d.param, d.param.min + i * d.param.step)));
      }
      total *= axis.length;
      if (total > ENUMERATE_LIMIT) return null;
      axes.push(axis);
    }
    return axes.reduce((points, axis) => points.flatMap((p) => axis.map((v) => p.concat(v))), [[]]);
  }

  // ---------- Linear algebra on flat row-major n*n arrays ----------

  function cholesky(A, n) {
    const L = new Float64Array(n * n);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= i; j++) {
        let s = A[i * n + j];
        for (let k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k];
        if (i === j) {
          if (!(s > 0)) return null;
          L[i * n + i] = Math.sqrt(s);
        } else {
          L[i * n + j] = s / L[j * n + j];
        }
      }
    }
    return L;
  }

  function solveLower(L, n, b) {
    const x = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let s = b[i];
      for (let k = 0; k < i; k++) s -= L[i * n + k] * x[k];
      x[i] = s / L[i * n + i];
    }
    return x;
  }

  function solveUpper(L, n, b) {
    const x = new Float64Array(n);
    for (let i = n - 1; i >= 0; i--) {
      let s = b[i];
      for (let k = i + 1; k < n; k++) s -= L[k * n + i] * x[k];
      x[i] = s / L[i * n + i];
    }
    return x;
  }

  // ---------- Gaussian process ----------
  // theta = [log length scale per setting..., log signal variance, log noise variance]
  // Results are standardized first, so the priors below are unitless.

  // The prior centers were picked by benchmark (see AGENTS.md). Choices start out
  // assumed similar, so each option learns from runs that used the others.

  function priors(space) {
    const D = space.dims.length;
    const p = space.dims.map((d) => ({ mean: Math.log(d.isChoice ? 1.2 : 0.25) + 0.5 * Math.log(D), sd: 0.8 }));
    p.push({ mean: 0, sd: 0.7 });
    p.push({ mean: Math.log(0.02), sd: 1.5 });
    return p;
  }

  // Squared differences per setting; these don't change while fitting.
  function squaredDiffs(space, X) {
    const n = X.length;
    return space.dims.map((d, i) => {
      const out = new Float64Array(n * n);
      for (let a = 0; a < n; a++) {
        for (let b = 0; b < a; b++) {
          const diff = d.isChoice ? (X[a][i] === X[b][i] ? 0 : 1) : X[a][i] - X[b][i];
          out[a * n + b] = out[b * n + a] = diff * diff;
        }
      }
      return out;
    });
  }

  // Lower triangle of the runs' covariance, without noise.
  function covariance(theta, diffs, n, slope) {
    const D = diffs.length;
    const invSq = theta.slice(0, D).map((t) => Math.exp(-2 * t));
    const sf2 = Math.exp(theta[D]);
    const K = new Float64Array(n * n);
    for (let a = 0; a < n; a++) {
      for (let b = 0; b <= a; b++) {
        let r2 = 0;
        for (let i = 0; i < D; i++) r2 += diffs[i][a * n + b] * invSq[i];
        const s = SQRT5 * Math.sqrt(r2);
        const e = sf2 * Math.exp(-s);
        K[a * n + b] = e * (1 + s + (5 / 3) * r2);
        if (slope) slope[a * n + b] = (5 / 3) * e * (1 + s);
      }
    }
    return { K, invSq };
  }

  function factorize(theta, diffs, y, slope) {
    const n = y.length;
    const sn2 = Math.exp(theta[diffs.length + 1]);
    const { K, invSq } = covariance(theta, diffs, n, slope);
    for (let a = 0; a < n; a++) K[a * n + a] += sn2 + 1e-8;
    const L = cholesky(K, n);
    if (!L) return null;
    const z = solveLower(L, n, y);
    let value = -n * LOG_SQRT_2PI;
    for (let a = 0; a < n; a++) value -= 0.5 * z[a] * z[a] + Math.log(L[a * n + a]);
    return { K, L, z, value, invSq, sn2 };
  }

  function logPrior(theta, prior) {
    return theta.reduce((acc, t, i) => acc - 0.5 * ((t - prior[i].mean) / prior[i].sd) ** 2, 0);
  }

  function logPosterior(theta, diffs, y, prior) {
    const f = factorize(theta, diffs, y);
    return f ? f.value + logPrior(theta, prior) : -Infinity;
  }

  // Log posterior of theta and its gradient.
  function objective(theta, diffs, y, prior) {
    const D = diffs.length;
    const n = y.length;
    const slope = new Float64Array(n * n);
    const f = factorize(theta, diffs, y, slope);
    if (!f) return null;
    const { K, L, invSq, sn2 } = f;
    const alpha = solveUpper(L, n, f.z);

    // Inverse of L, then W = alpha alpha' - K^-1 (lower triangle).
    const Li = new Float64Array(n * n);
    for (let c = 0; c < n; c++) {
      Li[c * n + c] = 1 / L[c * n + c];
      for (let r = c + 1; r < n; r++) {
        let s = 0;
        for (let k = c; k < r; k++) s -= L[r * n + k] * Li[k * n + c];
        Li[r * n + c] = s / L[r * n + r];
      }
    }
    const grad = new Float64Array(D + 2);
    for (let a = 0; a < n; a++) {
      for (let b = 0; b <= a; b++) {
        let inv = 0;
        for (let k = a; k < n; k++) inv += Li[k * n + a] * Li[k * n + b];
        const w = (alpha[a] * alpha[b] - inv) * (a === b ? 0.5 : 1);
        const ws = w * slope[a * n + b];
        for (let i = 0; i < D; i++) grad[i] += ws * diffs[i][a * n + b] * invSq[i];
        grad[D] += w * (a === b ? K[a * n + b] - sn2 - 1e-8 : K[a * n + b]);
        if (a === b) grad[D + 1] += w * sn2;
      }
    }
    for (let i = 0; i < theta.length; i++) grad[i] -= (theta[i] - prior[i].mean) / prior[i].sd ** 2;
    return { value: f.value + logPrior(theta, prior), grad };
  }

  // iRprop-: robust, needs no line search, and only uses gradient signs.
  function maximize(start, evaluate, iterations) {
    let theta = start.slice();
    let best = null;
    const step = theta.map(() => 0.2);
    let prev = theta.map(() => 0);
    for (let it = 0; it < iterations; it++) {
      const res = evaluate(theta);
      if (!res) break;
      if (!best || res.value > best.value) best = { theta: theta.slice(), value: res.value };
      let moved = 0;
      theta = theta.map((t, i) => {
        let g = res.grad[i];
        if (g * prev[i] > 0) step[i] = Math.min(step[i] * 1.2, 1);
        else if (g * prev[i] < 0) {
          step[i] *= 0.5;
          g = 0;
        }
        prev[i] = g;
        const next = clamp(t + Math.sign(g) * step[i], -12, 6);
        moved = Math.max(moved, Math.abs(next - t), step[i]);
        return next;
      });
      if (moved < 1e-3) break;
    }
    return best;
  }

  // Slice sampling, one coordinate at a time. With few runs, many different
  // models explain the results; averaging over a handful avoids betting on one.
  function sampleThetas(start, logDensity, rng, count, burnIn = 1) {
    const out = [];
    let theta = start.slice();
    let current = logDensity(theta);
    for (let round = 0; round < count + burnIn; round++) {
      for (let i = 0; i < theta.length; i++) {
        const level = current + Math.log(1 - rng());
        const at = (v) => {
          const t = theta.slice();
          t[i] = v;
          return logDensity(t);
        };
        const width = 1.5;
        let lo = theta[i] - width * rng();
        let hi = lo + width;
        for (let k = 0; k < 3 && at(lo) > level; k++) lo -= width;
        for (let k = 0; k < 3 && at(hi) > level; k++) hi += width;
        for (let k = 0; k < 20; k++) {
          const v = lo + rng() * (hi - lo);
          const value = at(v);
          if (value > level) {
            theta = theta.slice();
            theta[i] = v;
            current = value;
            break;
          }
          if (v < theta[i]) lo = v;
          else hi = v;
        }
      }
      if (round >= burnIn) out.push(theta.slice());
    }
    return out;
  }

  function fit(experiment) {
    const { params, runs } = experiment;
    const sign = experiment.goal === 'min' ? -1 : 1;
    const space = buildSpace(params, runs);
    const X = runs.map((r) => space.encode(r.settings));
    const raw = runs.map((r) => sign * r.result);
    const n = raw.length;
    const mean = raw.reduce((a, b) => a + b, 0) / n;
    const sd = Math.sqrt(raw.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, n - 1)) || 1;
    const y = Float64Array.from(raw, (v) => (v - mean) / sd);

    const D = params.length;
    const prior = priors(space);
    const diffs = squaredDiffs(space, X);
    const center = prior.map((p) => p.mean);
    const starts = [center];
    if (n <= 120) {
      starts.push(center.map((c, i) => (i < D ? c - 0.8 : i === D + 1 ? c - 2 : c)));
      starts.push(center.map((c, i) => (i < D ? c + 0.8 : i === D + 1 ? c + 2 : c)));
    }
    let best = null;
    for (const s of starts) {
      const res = maximize(s, (t) => objective(t, diffs, y, prior), n <= 120 ? 60 : 30);
      if (res && (!best || res.value > best.value)) best = res;
    }
    const mode = best ? best.theta : center;
    const rng = makeRng('model', experiment.seed || 0, n);
    const thetas = sampleThetas(mode, (t) => logPosterior(t, diffs, y, prior), rng, sampleCount(n));
    return makeModel({ space, X, y, mean, sd, sign, thetas: [mode, ...thetas] });
  }

  // Fitting cost grows with the cube of the run count, so sample less later on,
  // when the results themselves pin the model down.
  const sampleCount = (n) => (n <= 40 ? 9 : n <= 80 ? 5 : n <= 120 ? 2 : 0);

  function makeKernel(space, theta) {
    const D = space.dims.length;
    const invSq = theta.slice(0, D).map((t) => Math.exp(-2 * t));
    const isChoice = space.dims.map((d) => d.isChoice);
    const sf2 = Math.exp(theta[D]);
    return (a, b) => {
      let r2 = 0;
      for (let i = 0; i < D; i++) {
        const diff = isChoice[i] ? (a[i] === b[i] ? 0 : 1) : a[i] - b[i];
        r2 += diff * diff * invSq[i];
      }
      const s = SQRT5 * Math.sqrt(r2);
      return sf2 * (1 + s + (5 / 3) * r2) * Math.exp(-s);
    };
  }

  // One Gaussian process with fixed theta. Works in standardized units.
  function makeProcess(space, X, y, theta) {
    const D = space.dims.length;
    const n = X.length;
    const kernel = makeKernel(space, theta);
    const sf2 = Math.exp(theta[D]);
    const sn2 = Math.exp(theta[D + 1]);

    let L = null;
    for (let jitter = 1e-8; !L; jitter *= 10) {
      const A = new Float64Array(n * n);
      for (let a = 0; a < n; a++) {
        for (let b = 0; b <= a; b++) A[a * n + b] = kernel(X[a], X[b]);
        A[a * n + a] += sn2 + jitter;
      }
      L = cholesky(A, n);
    }
    const alpha = solveUpper(L, n, solveLower(L, n, y));
    const k = new Float64Array(n);

    function meanAt(x) {
      let mu = 0;
      for (let a = 0; a < n; a++) mu += kernel(x, X[a]) * alpha[a];
      return mu;
    }

    function at(x) {
      let mu = 0;
      for (let a = 0; a < n; a++) {
        k[a] = kernel(x, X[a]);
        mu += k[a] * alpha[a];
      }
      const v = solveLower(L, n, k);
      let variance = sf2;
      for (let a = 0; a < n; a++) variance -= v[a] * v[a];
      return { mu, sd: Math.sqrt(Math.max(variance, 1e-12)) };
    }

    return {
      sf2,
      sn2,
      meanAt,
      at,
      // Each sampled model has its own incumbent: the best of the runs in `tried`.
      logGain(tried) {
        const best = Math.max(...tried.map(meanAt));
        return (x) => {
          const { mu, sd } = at(x);
          return logExpectedImprovement(mu, sd, best);
        };
      },
    };
  }

  const average = (list, get) => list.reduce((acc, item) => acc + get(item), 0) / list.length;

  function makeModel({ space, X, y, mean, sd, sign, thetas }) {
    const processes = thetas.map((theta) => makeProcess(space, X, y, theta));
    const noise = average(processes, (p) => p.sn2);
    const signalSd = Math.sqrt(average(processes, (p) => p.sf2));

    // Standardized, higher is better. sd is uncertainty about the true average.
    function posterior(x) {
      const each = processes.map((p) => p.at(x));
      const mu = average(each, (p) => p.mu);
      return { mu, sd: Math.sqrt(average(each, (p) => p.sd ** 2 + (p.mu - mu) ** 2)) };
    }

    return {
      space,
      X,
      sd,
      processes,
      // 0 to 1: how little is known here, compared with knowing nothing.
      uncertainty: (x) => posterior(x).sd / signalSd,
      meanAt: (x) => average(processes, (p) => p.meanAt(x)),
      // In the user's units. sd: the true average. runSd: a single new run.
      predict(settings) {
        const p = posterior(space.encode(settings));
        return {
          mean: sign * (p.mu * sd + mean),
          sd: p.sd * sd,
          runSd: Math.sqrt(p.sd * p.sd + noise) * sd,
        };
      },
      // Same model, pretending `points` came out exactly as predicted. Expected
      // improvement near them drops, which steers the search somewhere else.
      assuming(points) {
        if (!points.length) return this;
        const extra = points.map((s) => space.encode(s));
        const filled = Float64Array.from([...y, ...extra.map((x) => posterior(x).mu)]);
        return makeModel({ space, X: X.concat(extra), y: filled, mean, sd, sign, thetas });
      },
    };
  }

  // ---------- Learning from comparisons ----------
  // Same Gaussian process, but nobody ever sees its values. Each answer says which
  // of two runs came out ahead, so the data are gaps between runs. The probit
  // likelihood makes the posterior non-Gaussian; Laplace's method approximates it
  // (Rasmussen & Williams, algorithms 3.1 and 3.2, applied to the gaps).

  // One answer says little about untried corners. Counting only half the uncertainty
  // keeps the search near what has won so far. Picked by benchmark (see AGENTS.md).
  const DUEL_CURIOSITY = 0.5;

  const WIN_SHARE = { better: 1, same: 0.5, worse: 0 }; // "about the same" is half a win each

  function duelsOf(runs) {
    return runs.flatMap((r, a) => {
      const b = runs.findIndex((o) => o.id === r.against);
      return r.outcome && b >= 0 ? [{ a, b, share: WIN_SHARE[r.outcome] }] : [];
    });
  }

  // The best score, or the latest run that won its comparison. -1 without runs.
  function bestRunIndex({ feedback, goal, runs }) {
    let best = runs.length ? 0 : -1;
    runs.forEach((r, i) => {
      if (feedback === 'compare' ? r.outcome === 'better' : goal === 'min' ? r.result < runs[best].result : r.result > runs[best].result) best = i;
    });
    return best;
  }

  // Log of the normal CDF, with its first and second derivatives.
  function logNormalCdf(z) {
    const iz2 = 1 / (z * z);
    const value =
      z > -6
        ? Math.log(0.5 * erfc(-z / Math.SQRT2))
        : -0.5 * z * z - LOG_SQRT_2PI - Math.log(-z) + Math.log(1 - iz2 + 3 * iz2 * iz2);
    const slope = Math.exp(-0.5 * z * z - LOG_SQRT_2PI - value);
    return { value, slope, bend: -slope * (z + slope) };
  }

  // Log likelihood of the answers given the gaps, with slope and curvature per gap.
  function duelLikelihood(gaps, duels, scale) {
    const slope = new Float64Array(duels.length);
    const curve = new Float64Array(duels.length);
    let value = 0;
    duels.forEach(({ share }, c) => {
      for (const [sign, weight] of [[1, share], [-1, 1 - share]]) {
        if (!weight) continue;
        const p = logNormalCdf((sign * gaps[c]) / scale);
        value += weight * p.value;
        slope[c] += (weight * sign * p.slope) / scale;
        curve[c] -= (weight * p.bend) / (scale * scale);
      }
    });
    return { value, slope, curve };
  }

  // Newton's method for the most likely gaps. K: lower triangle over the runs.
  function solveDuels(K, n, duels, scale) {
    const m = duels.length;
    const k = (i, j) => (i >= j ? K[i * n + j] : K[j * n + i]);
    const G = new Float64Array(m * m);
    duels.forEach((p, c) => duels.forEach((q, d) => {
      G[c * m + d] = k(p.a, q.a) - k(p.a, q.b) - k(p.b, q.a) + k(p.b, q.b);
    }));
    const timesG = (v) => {
      const out = new Float64Array(m);
      for (let c = 0; c < m; c++) for (let d = 0; d < m; d++) out[c] += G[c * m + d] * v[d];
      return out;
    };

    const state = (weights) => {
      const gaps = timesG(weights);
      const lik = duelLikelihood(gaps, duels, scale);
      return { weights, gaps, ...lik, score: lik.value - 0.5 * weights.reduce((sum, w, c) => sum + w * gaps[c], 0) };
    };
    const factor = ({ curve }) => {
      const root = curve.map(Math.sqrt);
      const B = new Float64Array(m * m);
      for (let c = 0; c < m; c++) {
        for (let d = 0; d <= c; d++) B[c * m + d] = G[c * m + d] * root[c] * root[d];
        B[c * m + c] += 1;
      }
      return { root, L: cholesky(B, m) };
    };

    let now = state(new Float64Array(m));
    for (let it = 0; it < 40; it++) {
      const { root, L } = factor(now);
      if (!L) return null;
      const b = now.gaps.map((g, c) => now.curve[c] * g + now.slope[c]);
      const inner = solveUpper(L, m, solveLower(L, m, timesG(b).map((v, c) => v * root[c])));
      const target = b.map((v, c) => v - root[c] * inner[c]);
      // Halve the step when it overshoots, which only happens with almost no noise.
      let next = null;
      for (let t = 1; t > 1e-3 && !(next && next.score >= now.score); t /= 2) {
        next = state(now.weights.map((w, c) => w + t * (target[c] - w)));
      }
      const gained = next.score - now.score;
      if (gained > 0) now = next;
      if (!(gained > 1e-7)) break;
    }
    const { root, L } = factor(now);
    if (!L) return null;
    let evidence = now.score;
    for (let c = 0; c < m; c++) evidence -= Math.log(L[c * m + c]);
    return { weights: now.weights, root, L, evidence };
  }

  const duelScale = (theta) => Math.sqrt(2 * Math.exp(theta[theta.length - 1])); // both runs vary on their own

  function fitDuels(experiment) {
    const { params, runs } = experiment;
    const space = buildSpace(params, runs);
    const X = runs.map((r) => space.encode(r.settings));
    const duels = duelsOf(runs);
    const D = params.length;
    const n = runs.length;
    const diffs = squaredDiffs(space, X);
    // Answers carry no scale of their own, so the signal variance is fixed at 1.
    // People compare less precisely than they score, so more noise is expected.
    const full = (t) => [...t.slice(0, D), 0, t[D]];
    const prior = [...priors(space).slice(0, D), { mean: Math.log(0.1), sd: 1 }];
    const logDensity = (t) => {
      const theta = full(t);
      const solved = solveDuels(covariance(theta, diffs, n).K, n, duels, duelScale(theta));
      return solved ? solved.evidence + logPrior(t, prior) : -Infinity;
    };
    const rng = makeRng('duels', experiment.seed || 0, n);
    const thetas = sampleThetas(prior.map((p) => p.mean), logDensity, rng, Math.max(1, sampleCount(n)), 3).map(full);
    const best = X[bestRunIndex(experiment)];
    return makeDuelModel(space, X, thetas.map((theta) => makeDuelProcess(space, X, duels, best, theta, covariance(theta, diffs, n).K)));
  }

  // Everything is relative to `best`, the run the next one is compared with.
  function makeDuelProcess(space, X, duels, best, theta, K) {
    const kernel = makeKernel(space, theta);
    const m = duels.length;
    const scale = duelScale(theta);
    const { weights, root, L } = solveDuels(K, X.length, duels, scale);

    // Covariance between the value at x and each compared gap.
    const k = new Float64Array(X.length);
    const link = (x) => {
      for (let i = 0; i < k.length; i++) k[i] = kernel(x, X[i]);
      const g = new Float64Array(m);
      for (let c = 0; c < m; c++) g[c] = k[duels[c].a] - k[duels[c].b];
      return g;
    };
    const meanFrom = (g) => {
      let mu = 0;
      for (let c = 0; c < m; c++) mu += g[c] * weights[c];
      return mu;
    };
    const base = (x, g) => solveLower(L, m, g.map((v, c) => v * root[c]));

    // explained(x): what the data say about x, as a vector. Covariance after seeing
    // the data is kernel(x, z) minus the dot product of explained(x) and explained(z).
    function build(explained) {
      const gBest = link(best);
      const eBest = explained(best, gBest);
      const muBest = meanFrom(gBest);
      const overBest = (x) => {
        const g = link(x);
        const e = explained(x, g);
        let variance = 2 * (kernel(best, best) - kernel(x, best));
        for (let i = 0; i < e.length; i++) variance -= (e[i] - eBest[i]) ** 2;
        return { mu: meanFrom(g) - muBest, sd: Math.sqrt(Math.max(variance, 1e-12)) };
      };
      return {
        meanAt: (x) => meanFrom(link(x)),
        overBest,
        // Chance that a new run at x beats the best run when compared side by side.
        chanceAt(x) {
          const { mu, sd } = overBest(x);
          return Math.exp(logNormalCdf(mu / Math.hypot(sd, scale)).value);
        },
        logGain: () => (x) => {
          const { mu, sd } = overBest(x);
          return logExpectedImprovement(mu, sd * DUEL_CURIOSITY, 0);
        },
        // The same process, once z turned out exactly as much better or worse as predicted.
        knowing(z) {
          const eGap = explained(z, link(z)).map((v, i) => v - eBest[i]);
          const { sd } = overBest(z);
          return build((x, g) => {
            const e = explained(x, g);
            let shared = kernel(x, z) - kernel(x, best);
            for (let i = 0; i < e.length; i++) shared -= e[i] * eGap[i];
            return Float64Array.of(...e, shared / Math.hypot(sd, 1e-4));
          });
        },
      };
    }
    return build(base);
  }

  function makeDuelModel(space, X, processes) {
    return {
      space,
      X,
      sd: 1,
      processes,
      meanAt: (x) => average(processes, (p) => p.meanAt(x)),
      uncertainty: (x) => average(processes, (p) => p.overBest(x).sd) / Math.SQRT2,
      predict: (settings) => ({ chance: average(processes, (p) => p.chanceAt(space.encode(settings))) }),
      assuming(points) {
        const known = points.map((s) => space.encode(s));
        return makeDuelModel(space, X, processes.map((p) => known.reduce((q, z) => q.knowing(z), p)));
      },
    };
  }

  // ---------- Choosing the next run ----------

  // Complementary error function with small *relative* error (Numerical Recipes).
  function erfc(x) {
    const z = Math.abs(x);
    const t = 1 / (1 + 0.5 * z);
    const poly = [
      -1.26551223, 1.00002368, 0.37409196, 0.09678418, -0.18628806, 0.27886807, -1.13520398, 1.48851587, -0.82215223,
      0.17087277,
    ].reduceRight((acc, c) => acc * t + c, 0);
    const r = t * Math.exp(-z * z + poly);
    return x >= 0 ? r : 2 - r;
  }

  // log E[max(f - best, 0)]. The log keeps far-away candidates comparable
  // where plain expected improvement would round to zero.
  function logExpectedImprovement(mu, sd, best) {
    const z = (mu - best) / sd;
    const logPhi = -0.5 * z * z - LOG_SQRT_2PI;
    if (z > -6) return Math.log(Math.exp(logPhi) + z * 0.5 * erfc(-z / Math.SQRT2)) + Math.log(sd);
    const iz2 = 1 / (z * z);
    return logPhi + Math.log(iz2 * (1 - 3 * iz2 + 15 * iz2 * iz2)) + Math.log(sd);
  }

  // Expected improvement, averaged over the sampled models. With comparisons this is
  // the expected utility of the better of the two runs, with one of them fixed.
  function acquisition(model, tried) {
    const gains = model.processes.map((p) => p.logGain(tried));
    return (x) => {
      const logs = gains.map((gain) => gain(x));
      const top = Math.max(...logs);
      return top + Math.log(average(logs, (l) => Math.exp(l - top)));
    };
  }

  function neighbours(space, x, delta) {
    const out = [];
    space.dims.forEach((d, i) => {
      const tryValue = (v) => {
        if (v !== x[i]) out.push(x.map((old, j) => (j === i ? v : old)));
      };
      if (d.isChoice) {
        for (let k = 0; k < d.count; k++) tryValue(k);
        return;
      }
      for (const dir of [-1, 1]) {
        let v = snapUnit(d, x[i] + dir * delta);
        if (Math.abs(v - x[i]) < 1e-12) {
          // Smaller than one step: move one whole step instead.
          const raw = fromUnit(d.param, x[i]) + dir * resolution(d.param);
          v = snapUnit(d, toUnit(d.param, clamp(raw, d.param.min, d.param.max)));
        }
        tryValue(v);
      }
    });
    return out;
  }

  function searchSpace(space, score, rng, seeds) {
    const all = enumerate(space);
    const rate = (x) => ({ x, value: score(x) });
    if (all) return all.map(rate).reduce((a, b) => (b.value > a.value ? b : a));

    const D = space.dims.length;
    const pool = [];
    for (let i = 0; i < Math.min(2000, 400 * D); i++) pool.push(randomPoint(space, rng));
    for (const s of seeds) {
      const inside = s.map((v, i) => (space.dims[i].isChoice ? Math.min(v, space.dims[i].count - 1) : snapUnit(space.dims[i], v)));
      pool.push(inside);
      for (let k = 0; k < 20; k++) {
        pool.push(
          inside.map((v, i) => {
            const d = space.dims[i];
            if (d.isChoice) return rng() < 0.2 ? Math.floor(rng() * d.count) : v;
            return snapUnit(d, v + (rng() + rng() + rng() - 1.5) * 0.2);
          })
        );
      }
    }
    const top = pool
      .map(rate)
      .sort((a, b) => b.value - a.value)
      .slice(0, 8);
    let best = top[0];
    for (let current of top) {
      for (let delta = 0.1; delta > 0.002; ) {
        const better = neighbours(space, current.x, delta)
          .map(rate)
          .reduce((a, b) => (b.value > a.value ? b : a), current);
        if (better.value > current.value + 1e-9) current = better;
        else delta /= 2;
      }
      if (current.value > best.value) best = current;
    }
    return best;
  }

  // Runs used to cover the ranges before the model takes over. Comparisons skip ahead
  // sooner: a far-off run that loses teaches little.
  const warmupRuns = ({ feedback, params }) => (feedback === 'compare' ? 3 : clamp(params.length + 1, 3, 8));

  // The first run is the middle of every range. Later warm-up runs are the
  // random candidate farthest from everything tried so far.
  function spreadOut(space, taken, rng) {
    if (!taken.length) return space.dims.map((d) => (d.isChoice ? 0 : snapUnit(d, 0.5)));
    let best = null;
    for (let c = 0; c < 12 * taken.length + 12; c++) {
      const x = randomPoint(space, rng);
      let nearest = Infinity;
      for (const t of taken) {
        let d2 = 0;
        space.dims.forEach((d, i) => {
          d2 += d.isChoice ? (x[i] === t[i] ? 0 : 0.25) : (x[i] - t[i]) ** 2;
        });
        nearest = Math.min(nearest, d2);
      }
      if (!best || nearest > best.nearest) best = { x, nearest };
    }
    return best.x;
  }

  function topRuns(model, count) {
    return model.X.map((x) => ({ x, mu: model.meanAt(x) }))
      .sort((a, b) => b.mu - a.mu)
      .slice(0, count);
  }

  /*
   * Everything the app needs after a change:
   *   next: { settings, phase: 'warmup' | 'explore' | 'refine', prediction, expectedGain, repeatOf }
   *   best: { settings, prediction } or null during warm-up
   *   model: or null during warm-up
   * prediction: { mean, sd, runSd } for scores, { chance } of beating the best run for comparisons.
   * `skipped` lists suggestions the user turned down since the last result.
   */
  function analyze(experiment, skipped = []) {
    const { params, runs } = experiment;
    const rng = makeRng(experiment.seed || 0, runs.length, skipped.length);
    const space = buildSpace(params, runs);
    const repeatOf = (settings) => runs.findIndex((r) => params.every((p) => r.settings[p.id] === settings[p.id]));

    if (runs.length < warmupRuns(experiment)) {
      const taken = runs.map((r) => space.encode(r.settings)).concat(skipped.map((s) => space.encode(s)));
      const settings = space.decode(spreadOut(space, taken, rng));
      return { next: { settings, phase: 'warmup', prediction: null, expectedGain: null, repeatOf: repeatOf(settings) }, best: null, model: null };
    }

    const model = experiment.feedback === 'compare' ? fitDuels(experiment) : fit(experiment);
    const seeds = topRuns(model, 5);

    const bestPoint = searchSpace(model.space, model.meanAt, rng, seeds.map((s) => s.x));
    const bestSettings = model.space.decode(bestPoint.x);

    const guided = model.assuming(skipped);
    const nextPoint = searchSpace(
      model.space,
      acquisition(guided, model.X),
      rng,
      seeds.map((s) => s.x).concat([bestPoint.x])
    );
    const settings = model.space.decode(nextPoint.x);

    return {
      next: {
        settings,
        phase: model.uncertainty(nextPoint.x) > 0.6 ? 'explore' : 'refine',
        prediction: model.predict(settings),
        expectedGain: Math.exp(nextPoint.value) * model.sd,
        repeatOf: repeatOf(settings),
      },
      best: { settings: bestSettings, prediction: model.predict(bestSettings) },
      model,
    };
  }

  // Predicted result along one setting while the others stay at `base`.
  function slice(model, param, base, points = 49) {
    const values =
      param.type === 'choice'
        ? param.options
        : Array.from({ length: points }, (_, i) => fromUnit(param, i / (points - 1)));
    return values.map((value) => ({ value, ...model.predict({ ...base, [param.id]: value }) }));
  }

  return {
    Z80,
    analyze,
    fit,
    bestRunIndex,
    slice,
    snap,
    decimals,
    toUnit,
    fromUnit,
    makeRng,
    warmupRuns,
    logExpectedImprovement,
    _internal: { objective, priors, squaredDiffs, buildSpace, enumerate, fitDuels, solveDuels },
  };
});
