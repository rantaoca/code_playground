/* Screens, forms, and storage. The maths lives in optimizer.js, the drawing in charts.js, the syncing in sync.js. */
(function () {
  'use strict';

  const KEY = 'bayesian-optimizer.v1';
  const main = document.getElementById('app');
  const toastBox = document.getElementById('toast');

  // ---------- DOM helper. Strings become text nodes, never HTML. ----------

  function h(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else if (k === 'value' || k === 'checked' || k === 'disabled') node[k] = v;
      else node.setAttribute(k, v);
    }
    node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
    return node;
  }

  const uid = (prefix) => `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  // ---------- Storage ----------

  // What the last sync saw, kept in the same record as the experiments. If one is lost, so is the
  // other, and a lost list never looks like the user deleted everything.
  let synced = { user: null, seen: {} };

  function load() {
    let raw = null;
    synced = { user: null, seen: {} };
    try {
      raw = localStorage.getItem(KEY);
      if (!raw) return [];
      const data = JSON.parse(raw);
      const list = data.experiments.map(cleanExperiment);
      if (data.synced && data.synced.user && data.synced.seen) synced = data.synced;
      return list;
    } catch (e) {
      // Keep unreadable data around instead of overwriting it on the next save.
      try {
        if (raw) localStorage.setItem(`${KEY}.unreadable`, raw);
      } catch (_) {}
      return [];
    }
  }

  const store = () => localStorage.setItem(KEY, JSON.stringify({ experiments, synced }));

  function save() {
    try {
      store();
      syncSoon();
    } catch (e) {
      toast("This browser didn't save your changes. Export the experiment to keep a copy.");
    }
  }

  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

  // ---------- Comparisons: runs without scores ----------

  const VERDICTS = [['better', 'Better'], ['same', 'About the same'], ['worse', 'Worse']];
  const NOT_COMPARED = { against: null, outcome: null };
  const compares = (exp) => exp.feedback === 'compare';

  // A comparison means nothing once the other run is gone.
  const dropLostComparisons = (runs) =>
    runs.map((r) => (r.against && !runs.some((o) => o !== r && o.id === r.against) ? { ...r, ...NOT_COMPARED } : r));

  // Checks and normalizes anything that comes from storage or an imported file.
  function cleanExperiment(data) {
    const fail = (why) => {
      throw new Error(why);
    };
    if (!data || typeof data !== 'object' || !Array.isArray(data.params) || !data.params.length || !Array.isArray(data.runs)) {
      fail("This file isn't an exported experiment.");
    }
    const params = data.params.map((p) => {
      const base = { id: String(p.id), name: String(p.name || 'Setting'), type: p.type };
      if (p.type === 'choice') {
        if (!Array.isArray(p.options) || p.options.length < 2) fail(`"${base.name}" needs at least two options.`);
        return { ...base, options: p.options.map(String) };
      }
      if (!['number', 'log'].includes(p.type) || !isNum(p.min) || !isNum(p.max) || !(p.max > p.min) || (p.type === 'log' && !(p.min > 0))) {
        fail(`"${base.name}" has an unusable range.`);
      }
      return { ...base, min: p.min, max: p.max, step: isNum(p.step) && p.step > 0 ? p.step : null, unit: String(p.unit || '') };
    });
    const feedback = data.feedback === 'compare' ? 'compare' : 'score';
    const cleanSettings = (s) => {
      const out = {};
      for (const p of params) {
        const v = s ? s[p.id] : undefined;
        if (p.type === 'choice' ? typeof v !== 'string' : !isNum(v) || (p.type === 'log' && v <= 0)) return null;
        out[p.id] = v;
      }
      return out;
    };
    const runs = data.runs.map((r, i) => {
      const settings = cleanSettings(r.settings);
      if (!settings || (feedback === 'score' && !isNum(r.result))) fail(`Run ${i + 1} is missing a value.`);
      const run = { id: String(r.id || uid('r')), settings, note: String(r.note || ''), at: isNum(r.at) ? r.at : 0 };
      if (feedback === 'score') return { ...run, result: r.result };
      const answered = r.against && VERDICTS.some(([outcome]) => outcome === r.outcome);
      return answered ? { ...run, against: String(r.against), outcome: r.outcome } : { ...run, ...NOT_COMPARED };
    });
    const metric = data.metric || {};
    return {
      id: /^[\w-]{1,64}$/.test(data.id || '') ? String(data.id) : uid('e'),
      name: String(data.name || 'Experiment'),
      feedback,
      goal: data.goal === 'min' ? 'min' : 'max',
      metric: {
        name: String(metric.name || 'Result'),
        unit: String(metric.unit || ''),
        min: isNum(metric.min) ? metric.min : null,
        max: isNum(metric.max) ? metric.max : null,
      },
      params,
      runs: dropLostComparisons(runs),
      skipped: (Array.isArray(data.skipped) ? data.skipped : []).map(cleanSettings).filter(Boolean),
      draft: data.draft ? cleanSettings(data.draft) : null,
      seed: isNum(data.seed) ? data.seed : 1,
      example: data.example ? String(data.example) : null,
    };
  }

  let experiments = load();

  const SYNC_TEXT = { off: 'Sign in', busy: 'Syncing…', done: 'Synced', offline: 'Offline', signedOut: 'Sign in again', failed: 'Not synced' };
  let syncState = Account.available && Account.remembered() ? 'busy' : 'off';
  let syncTimer = null;
  function syncSoon() {
    if (!Account.available || !Account.remembered()) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(syncNow, 1500);
  }

  const find = (id) => experiments.find((e) => e.id === id);

  // ---------- Formatting ----------

  function num(v, digits = 6) {
    const a = Math.abs(v);
    if (a !== 0 && (a >= 1e9 || a < 1e-6)) return Number(v.toPrecision(3)).toExponential().replace('e+', 'e');
    return v.toLocaleString(undefined, { maximumFractionDigits: a < 0.001 ? 9 : digits });
  }

  const withUnit = (text, unit) => (unit ? text + (/^[%°]/.test(unit) ? '' : ' ') + unit : text);

  function settingText(param, v, unit = true) {
    if (param.type === 'choice') return v;
    return withUnit(num(v, 9), unit ? param.unit : '');
  }

  // For values between the user's steps, such as points along a chart.
  function roundedSetting(param, v) {
    if (param.type === 'choice') return v;
    const r = param.type === 'log' ? Number(v.toPrecision(2)) : Number(v.toFixed(Optimizer.decimals(param)));
    return settingText(param, r);
  }

  const resultText = (exp, v) => withUnit(num(v), exp.metric.unit);

  // Shows only the digits the uncertainty supports: 8.6 when sd is 0.8, 0.214 when
  // it's 0.01. The spread of results caps it for near-perfect predictions.
  function predictionText(exp, v, sd) {
    const results = exp.runs.map((r) => r.result);
    const spread = Math.max(...results) - Math.min(...results) || Math.abs(results[0]) || 1;
    const digits = Math.min(9, Math.max(0, Math.ceil(-Math.log10(Math.max(sd, spread / 1000) / 2))));
    return withUnit(num(Number(v.toFixed(digits)), digits), exp.metric.unit);
  }

  function gainText(exp, gain) {
    const rough = Number(gain.toPrecision(Number(gain.toExponential()[0]) < 3 ? 2 : 1));
    return withUnit(num(rough, 9), exp.metric.unit);
  }

  function toLimits(exp, v) {
    const { min, max } = exp.metric;
    return Math.min(isNum(max) ? max : Infinity, Math.max(isNum(min) ? min : -Infinity, v));
  }

  // 80% range. `sd` picks between one new run and the underlying average.
  function likely(exp, p, sd) {
    return {
      sd,
      mean: toLimits(exp, p.mean),
      low: toLimits(exp, p.mean - Optimizer.Z80 * sd),
      high: toLimits(exp, p.mean + Optimizer.Z80 * sd),
    };
  }

  function limitsHint(exp) {
    const { min, max } = exp.metric;
    if (isNum(min) && isNum(max)) return `${num(min)} to ${num(max)}`;
    if (isNum(min)) return `${num(min)} or more`;
    if (isNum(max)) return `${num(max)} or less`;
    return '';
  }

  const lower = (s) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

  const bestRunIndex = Optimizer.bestRunIndex;

  const percent = (p) => (p < 0.01 ? 'under 1%' : p > 0.99 ? 'over 99%' : `${Math.round(p * 100)}%`);

  function comparisonText(exp, index) {
    const run = exp.runs[index];
    if (!run.outcome) return index === 0 ? 'First run' : 'Not compared';
    const other = `run ${exp.runs.findIndex((r) => r.id === run.against) + 1}`;
    return { better: `Better than ${other}`, same: `About the same as ${other}`, worse: `Worse than ${other}` }[run.outcome];
  }

  // ---------- Toast ----------

  let toastTimer;
  function toast(text, undo) {
    clearTimeout(toastTimer);
    toastBox.replaceChildren(
      h('span', null, text),
      ...(undo
        ? [h('button', { type: 'button', onclick: () => { toastBox.hidden = true; undo(); } }, 'Undo')]
        : [])
    );
    toastBox.hidden = false;
    toastTimer = setTimeout(() => (toastBox.hidden = true), undo ? 8000 : 5000);
  }

  // ---------- Analysis, cached until something it depends on changes ----------

  const cache = new Map();
  function signature(exp) {
    return JSON.stringify([exp.feedback, exp.goal, exp.seed, exp.params, exp.skipped, exp.runs.map((r) => [r.settings, r.result, r.outcome && [r.id, r.against, r.outcome]])]);
  }
  const isCached = (exp) => cache.has(exp.id) && cache.get(exp.id).key === signature(exp);
  function analysisOf(exp) {
    if (!isCached(exp)) cache.set(exp.id, { key: signature(exp), value: Optimizer.analyze(exp, exp.skipped) });
    return cache.get(exp.id).value;
  }

  // Lets the browser paint a "working" state before the maths blocks it.
  const afterPaint = (fn) => requestAnimationFrame(() => setTimeout(fn, 0));

  // ---------- Routing ----------

  function route() {
    const [page, id, sub] = location.hash.replace(/^#\/?/, '').split('/');
    const exp = page === 'run' ? find(id) : null;
    if (page === 'new') {
      const example = Examples.find((e) => e.id === id);
      show(setupView(null, example), 'New experiment');
    } else if (exp && sub === 'setup') show(setupView(exp), `Edit ${exp.name}`);
    else if (exp && isCached(exp)) show(experimentView(exp), exp.name);
    else if (exp) {
      show([h('p', { class: 'muted' }, 'Working out your next run…')], exp.name);
      afterPaint(() => location.hash.startsWith(`#/run/${exp.id}`) && show(experimentView(exp), exp.name));
    } else show(homeView(), '');
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }

  function show(nodes, title) {
    main.replaceChildren(...nodes.filter(Boolean));
    document.title = title ? `${title} · Bayesian Optimizer` : 'Bayesian Optimizer';
  }

  function go(hash) {
    if (location.hash === hash) route();
    else location.hash = hash;
  }

  // ---------- Home ----------

  function homeView() {
    const file = h('input', { type: 'file', accept: '.json,application/json', hidden: '', onchange: importFile });
    return [
      h('div', { class: 'top' },
        h('a', { class: 'back', href: '../' }, '← Coding playground'),
        Account.available && h('a', { class: 'back', id: 'sync', href: '../account/?from=bayesian_optimizer' }, SYNC_TEXT[syncState])),
      h('header', { class: 'page-head' },
        h('div', null,
          h('h1', null, 'Bayesian Optimizer', h('span', { class: 'dot', 'aria-hidden': 'true' }, '.')),
          h('p', { class: 'muted' }, 'Find the best settings for anything you can score or compare, in fewer tries.'))),
      experiments.length > 0 &&
        h('section', null,
          h('div', { class: 'section-head' }, h('h2', null, 'Your experiments')),
          h('ul', { class: 'cards' }, experiments.map((exp) => {
            const best = bestRunIndex(exp);
            return h('li', { style: 'display:grid' },
              h('a', { class: 'card', href: `#/run/${exp.id}` },
                h('h3', null, exp.name),
                h('p', { class: 'muted small' },
                  best < 0 ? 'No runs yet'
                    : `${plural(exp.runs.length, 'run')}. ${compares(exp) ? `Best so far: run ${best + 1}` : `Best ${lower(exp.metric.name)}: ${resultText(exp, exp.runs[best].result)}`}`)));
          }))),
      h('section', null,
        h('div', { class: 'section-head' }, h('h2', null, experiments.length ? 'Start another' : 'Start an experiment')),
        h('div', { class: 'cards' },
          h('div', { class: 'card' },
            h('h3', null, 'Your own'),
            h('p', { class: 'muted small' }, 'Bread, running pace, ad copy, model training: anything with settings to change and results you can score or compare.'),
            h('div', { class: 'actions' }, h('a', { class: 'button primary', href: '#/new' }, 'New experiment'))),
          Examples.map((ex) =>
            h('div', { class: 'card' },
              h('h3', null, `Example: ${lower(ex.title)}`),
              h('p', { class: 'muted small' }, ex.blurb),
              h('div', { class: 'actions' },
                h('a', { class: 'button', href: `#/new/${ex.id}` }, 'Use this setup'),
                ex.simulate && h('button', { type: 'button', class: 'plain', onclick: (e) => createSample(ex, e.target) }, 'See sample data')))))),
      h('section', null,
        h('div', { class: 'section-head' }, h('h2', null, 'How it works')),
        h('ol', { class: 'steps' },
          h('li', null, h('strong', null, '1. List what you can change'), h('span', { class: 'muted' }, 'Give each setting a range, or a set of choices.')),
          h('li', null, h('strong', null, '2. Try the suggested run'), h('span', { class: 'muted' }, 'Early suggestions cover your ranges. Later ones learn from every result.')),
          h('li', null, h('strong', null, '3. Say how it went'), h('span', { class: 'muted' }, 'Give it a score, or say if it beat your best so far. Then repeat.')))),
      h('section', { class: 'small muted' },
        h('p', null, syncState === 'off'
          ? 'Experiments are saved in this browser only. To move one to another device, export it there and import the file here.'
          : 'Experiments are saved in this browser and synced to your account.'),
        file,
        h('button', { type: 'button', class: 'plain', style: 'margin-left:-8px', onclick: () => file.click() }, 'Import an experiment')),
    ];
  }

  async function importFile(event) {
    const [file] = event.target.files;
    if (!file) return;
    try {
      let data;
      try {
        data = JSON.parse(await file.text());
      } catch (e) {
        throw new Error("This file isn't an exported experiment.");
      }
      const exp = cleanExperiment(data);
      if (find(exp.id)) exp.id = uid('e');
      experiments.unshift(exp);
      save();
      go(`#/run/${exp.id}`);
    } catch (e) {
      toast(`Import failed. ${e.message}`);
      event.target.value = '';
    }
  }

  function createSample(example, button) {
    button.disabled = true;
    button.textContent = 'Simulating…';
    afterPaint(() => {
      const exp = cleanExperiment({ ...structuredClone(example.experiment), id: uid('e'), name: `${example.title} (sample data)`, runs: [], seed: 7, example: example.id });
      for (let i = 0; i < example.sampleRuns; i++) {
        const { settings } = Optimizer.analyze(exp).next;
        exp.runs.push({ id: uid('r'), settings, ...simulateAnswer(exp, example, settings), note: '', at: Date.now() });
      }
      experiments.unshift(exp);
      save();
      go(`#/run/${exp.id}`);
    });
  }

  // A made-up answer from the example's formula: a score, or a comparison with the best run.
  function simulateAnswer(exp, example, settings) {
    const rng = Optimizer.makeRng('simulate', exp.seed, exp.runs.length);
    const result = example.simulate(settings, rng);
    if (!compares(exp)) return { result };
    const best = exp.runs[bestRunIndex(exp)];
    if (!best) return NOT_COMPARED;
    const gap = result - example.simulate(best.settings, rng);
    return { against: best.id, outcome: gap > 0 ? 'better' : gap < 0 ? 'worse' : 'same' };
  }

  // ---------- Experiment ----------

  function experimentView(exp) {
    const analysis = analysisOf(exp);
    const goalText = compares(exp) ? 'Each run is compared with your best.' : `${exp.goal === 'min' ? 'Lowest' : 'Highest'} ${lower(exp.metric.name)} wins.`;
    return [
      h('a', { class: 'back', href: '#/' }, '← All experiments'),
      h('header', { class: 'page-head' },
        h('div', null, h('h1', null, exp.name), h('p', { class: 'muted' }, `${goalText} ${plural(exp.runs.length, 'run')} so far.`)),
        h('div', { class: 'actions' },
          h('a', { class: 'button', href: `#/run/${exp.id}/setup` }, 'Edit setup'),
          h('button', { type: 'button', class: 'plain', onclick: () => download(`${exp.name}.json`, 'application/json', JSON.stringify(exp, null, 2)) }, 'Export'),
          h('button', { type: 'button', class: 'plain', onclick: () => removeExperiment(exp) }, 'Delete'))),
      exp.example && h('p', { class: 'notice' }, 'Sample data. The results come from a made-up taste formula, not real coffee.'),
      h('div', { class: 'bench' }, nextPanel(exp, analysis), bestPanel(exp, analysis)),
      exp.runs.length > 1 && !compares(exp) && progressSection(exp),
      analysis.model && effectsSection(exp, analysis),
      exp.runs.length > 0 && runsSection(exp),
    ];
  }

  function rerender(exp, focus) {
    show(experimentView(exp), exp.name);
    if (focus) document.getElementById('next-heading').focus();
  }

  // Applies a change to the runs, then recomputes everything with an undo.
  function changeRuns(exp, message, change) {
    const before = { runs: exp.runs.slice(), skipped: exp.skipped, draft: exp.draft };
    change();
    exp.skipped = [];
    exp.draft = null;
    save();
    afterPaint(() => {
      rerender(exp, true);
      toast(typeof message === 'function' ? message() : message, () => {
        Object.assign(exp, before);
        save();
        if (location.hash === `#/run/${exp.id}`) afterPaint(() => rerender(exp, true));
      });
    });
  }

  function removeExperiment(exp) {
    const index = experiments.indexOf(exp);
    experiments.splice(index, 1);
    save();
    go('#/');
    toast(`Deleted ${exp.name}.`, () => {
      experiments.splice(index, 0, exp);
      save();
      route();
    });
  }

  /* One control per setting. Returns { node, read, set }. */
  function dial(exp, param, value, onchange) {
    if (param.type === 'choice') {
      const name = uid('choice');
      const options = param.options.includes(value) ? param.options : [...param.options, value];
      const inputs = options.map((o) => h('input', { type: 'radio', name, value: o, checked: o === value, onchange }));
      return {
        node: h('fieldset', { class: 'dial' },
          h('legend', { class: 'dial-name' }, param.name),
          h('div', { class: 'pills' }, inputs.map((input, i) => h('label', null, input, h('span', null, options[i]))))),
        read: () => options[inputs.findIndex((i) => i.checked)],
      };
    }

    const id = uid('dial');
    const isLog = param.type === 'log';
    const res = param.step || null;
    const count = isLog ? 200 : Math.max(1, Math.round((Optimizer.snap(param, param.max) - param.min) / (res || Math.pow(10, Math.floor(Math.log10((param.max - param.min) / 100))))));
    const unitAt = (i) => (isLog ? i / count : Optimizer.toUnit(param, param.min + (i / count) * (Optimizer.snap(param, param.max) - param.min)));
    const indexOf = (v) => {
      const top = isLog ? 1 : Optimizer.toUnit(param, Optimizer.snap(param, param.max));
      return Math.round((Math.min(top, Math.max(0, v > 0 || !isLog ? Optimizer.toUnit(param, v) : 0)) / top) * count);
    };

    const slider = h('input', { type: 'range', min: 0, max: count, step: 1, 'aria-label': `${param.name} slider` });
    slider.value = indexOf(value);
    const box = h('input', { type: 'number', id, step: 'any', inputmode: param.min >= 0 ? 'decimal' : undefined, value: String(value), autocomplete: 'off' });
    const describe = () => slider.setAttribute('aria-valuetext', box.value === '' ? '' : settingText(param, Number(box.value)));
    describe();
    slider.addEventListener('input', () => {
      box.value = String(Optimizer.snap(param, Optimizer.fromUnit(param, unitAt(Number(slider.value)))));
      describe();
      onchange();
    });
    box.addEventListener('input', () => {
      if (box.value !== '') slider.value = indexOf(Number(box.value));
      describe();
      onchange();
    });

    const best = bestRunIndex(exp);
    const marks = exp.runs.map((r, i) => ({ u: Optimizer.toUnit(param, r.settings[param.id]), best: i === best }))
      .filter((m) => m.u >= 0 && m.u <= 1)
      .sort((a, b) => a.best - b.best)
      .map((m) => Charts.el('line', { x1: `${m.u * 100}%`, x2: `${m.u * 100}%`, y1: m.best ? 5 : 8, y2: m.best ? 23 : 20, stroke: m.best ? 'var(--accent)' : 'var(--muted-dot)', 'stroke-width': m.best ? 3 : 1.5 }));
    const track = h('div', { style: 'position:absolute;inset:0 9px' },
      Charts.el('svg', { 'aria-hidden': 'true' }, Charts.el('line', { x1: 0, x2: '100%', y1: 14, y2: 14, stroke: 'var(--line-strong)' }), ...marks));

    return {
      node: h('div', { class: 'dial' },
        h('label', { class: 'dial-name', for: id }, param.name, ' ', h('span', { class: 'hint' }, `${num(param.min, 9)} to ${num(param.max, 9)}`)),
        h('div', { class: `dial-value${param.unit ? '' : ' no-unit'}` }, box, param.unit && h('span', null, param.unit)),
        h('div', { class: 'track' }, track, slider)),
      read: () => {
        const v = box.value === '' ? NaN : Number(box.value);
        const ok = Number.isFinite(v) && (!isLog || v > 0);
        box.setAttribute('aria-invalid', String(!ok));
        if (!ok) throw Object.assign(new Error(`Enter a ${isLog ? 'number above 0' : 'number'} for ${param.name}.`), { field: box });
        return v;
      },
    };
  }

  function noteField(note) {
    const input = h('input', { type: 'text', id: uid('note'), value: note || '', maxlength: 300, autocomplete: 'off' });
    return {
      node: h('div', { class: 'field' }, h('label', { for: input.id }, 'Note ', h('span', { class: 'hint' }, 'optional')), input),
      read: () => input.value.trim(),
    };
  }

  function resultFields(exp, value, note) {
    const hint = limitsHint(exp);
    const id = uid('result');
    const input = h('input', {
      type: 'number', id, step: 'any', autocomplete: 'off', value: value === undefined ? '' : String(value),
      inputmode: isNum(exp.metric.min) && exp.metric.min >= 0 ? 'decimal' : undefined,
    });
    const notes = noteField(note);
    const label = exp.metric.unit ? `${exp.metric.name} (${exp.metric.unit})` : exp.metric.name;
    return {
      node: h('div', { class: 'log-result' },
        h('div', { class: 'field' }, h('label', { for: id }, label, hint && h('span', { class: 'hint' }, ` ${hint}`)), input),
        notes.node),
      read() {
        const v = input.value === '' ? NaN : Number(input.value);
        const { min, max } = exp.metric;
        const ok = Number.isFinite(v) && !(isNum(min) && v < min) && !(isNum(max) && v > max);
        input.setAttribute('aria-invalid', String(!ok));
        if (!ok) throw Object.assign(new Error(`Enter the ${lower(exp.metric.name)}${hint ? `: ${hint}` : ' as a number'}.`), { field: input });
        return { result: v, note: notes.read() };
      },
    };
  }

  // For editing a compared run. The first run has nothing to compare with.
  function verdictFields(exp, run) {
    const notes = noteField(run.note);
    const other = exp.runs.find((r) => r.id === run.against) || (exp.runs[0] !== run && exp.runs[bestRunIndex(exp)]);
    const name = uid('verdict');
    const inputs = VERDICTS.map(([outcome]) => h('input', { type: 'radio', name, value: outcome, checked: outcome === run.outcome }));
    return {
      node: h('div', null,
        other && h('fieldset', { style: 'margin-bottom:16px' },
          h('legend', { style: 'margin-bottom:8px' }, `Compared with run ${exp.runs.indexOf(other) + 1}`),
          h('div', { class: 'pills' }, inputs.map((input, i) => h('label', null, input, h('span', null, VERDICTS[i][1]))))),
        h('div', { style: 'margin-bottom:16px' }, notes.node)),
      read() {
        const picked = inputs.find((i) => i.checked);
        return { ...(other && picked ? { against: other.id, outcome: picked.value } : NOT_COMPARED), note: notes.read() };
      },
    };
  }

  function runForm(exp, start, onchange) {
    const dials = exp.params.map((p) => ({ param: p, ...dial(exp, p, start[p.id], onchange) }));
    return {
      nodes: dials.map((d) => d.node),
      read: () => Object.fromEntries(dials.map((d) => [d.param.id, d.read()])),
    };
  }

  function showError(box, e) {
    if (!e.field) throw e;
    box.textContent = e.message;
    e.field.focus();
  }

  const sameSettings = (exp, a, b) => exp.params.every((p) => a[p.id] === b[p.id]);

  function nextPanel(exp, analysis) {
    const { next, model } = analysis;
    const number = exp.runs.length + 1;
    const best = bestRunIndex(exp);
    const reason = h('p', { class: 'muted' });
    const forecast = h('p');
    const error = h('p', { class: 'error', role: 'alert' });
    const reset = h('button', { type: 'button', class: 'plain', onclick: () => { exp.draft = null; save(); rerender(exp, true); } }, 'Back to the suggestion');
    const other = h('button', { type: 'button', class: 'plain', onclick: () => {
      exp.skipped = exp.skipped.concat(next.settings);
      exp.draft = null;
      save();
      other.disabled = true;
      afterPaint(() => rerender(exp, true));
    } }, 'Suggest something else');

    function describe(settings) {
      const own = !sameSettings(exp, settings, next.settings);
      reset.hidden = !own;
      other.hidden = own;
      const warmup = Optimizer.warmupRuns(exp);
      if (own) reason.textContent = 'Your own settings.';
      else if (next.repeatOf >= 0) reason.textContent = `Same settings as run ${next.repeatOf + 1}. A repeat shows how much results vary on their own.`;
      else if (next.phase === 'warmup') {
        reason.textContent = number === 1
          ? `Warm-up run 1 of ${warmup}: start in the middle of your ranges.`
          : `Warm-up run ${number} of ${warmup}: spread out to cover your ranges.`;
      } else if (next.phase === 'explore') reason.textContent = 'Exploring: little is known about this combination yet.';
      else reason.textContent = 'Refining: close to settings that have done well.';
      if (model && compares(exp)) forecast.textContent = `Chance it beats run ${best + 1}: ${percent(model.predict(settings).chance)}.`;
      else if (model) {
        const p = model.predict(settings);
        const r = likely(exp, p, p.runSd);
        forecast.textContent = `Predicted ${lower(exp.metric.name)}: ${predictionText(exp, r.mean, r.sd)}, likely ${predictionText(exp, r.low, r.sd)} to ${predictionText(exp, r.high, r.sd)}.`;
      }
    }

    const form = runForm(exp, exp.draft || next.settings, () => {
      let settings;
      try {
        settings = form.read();
      } catch (e) {
        return; // Half-typed number. Saving reports it.
      }
      error.textContent = '';
      describe(settings);
      exp.draft = sameSettings(exp, settings, next.settings) ? null : settings;
      save();
    });
    describe(exp.draft || next.settings);

    // Reads the settings and the answer, then saves them as a new run.
    const saveWith = (answer) => (event) => {
      let run;
      try {
        const settings = form.read();
        run = { id: uid('r'), settings, note: '', at: Date.now(), ...answer(settings) };
      } catch (err) {
        showError(error, err);
        return;
      }
      const button = event.submitter || event.currentTarget;
      panel.querySelectorAll('button').forEach((b) => (b.disabled = true));
      button.textContent = 'Working out the next run…';
      changeRuns(exp, () => savedText(exp), () => { exp.runs = exp.runs.concat(run); });
    };

    const example = Examples.find((e) => e.id === exp.example);
    const extras = [
      example && example.simulate && h('button', { type: 'button', onclick: saveWith((settings) => simulateAnswer(exp, example, settings)) }, 'Simulate this run'),
      other,
      reset,
    ];
    let answers;
    let submit = null;
    if (compares(exp) && best >= 0) {
      const notes = noteField();
      const against = exp.runs[best].id;
      answers = [
        notes.node,
        h('fieldset', { class: 'verdict' },
          h('legend', null, `How was it compared with run ${best + 1}, your best so far?`),
          h('div', { class: 'actions' }, VERDICTS.map(([outcome, label]) =>
            h('button', { type: 'button', onclick: saveWith(() => ({ against, outcome, note: notes.read() })) }, label)))),
        error,
        h('div', { class: 'actions', style: 'margin-top:12px' }, extras),
      ];
    } else {
      const fields = compares(exp) ? noteField() : resultFields(exp);
      submit = saveWith(() => (compares(exp) ? { ...NOT_COMPARED, note: fields.read() } : fields.read()));
      answers = [
        fields.node,
        error,
        h('div', { class: 'actions', style: compares(exp) && 'margin-top:16px' }, h('button', { type: 'submit', class: 'primary' }, compares(exp) ? 'Save run 1' : 'Save result'), extras),
      ];
    }

    const panel = h('form', {
      class: 'panel next', novalidate: '', 'aria-labelledby': 'next-heading',
      onsubmit(e) {
        e.preventDefault();
        if (submit) submit(e);
      },
    },
      h('h2', { id: 'next-heading', tabindex: '-1' }, `Run ${number}`),
      reason,
      model && forecast,
      h('div', { class: 'dials' }, form.nodes),
      answers,
      h('p', { class: 'small muted', style: 'margin-top:12px' }, 'Used different settings? Change them above before saving.'));
    return panel;
  }

  function savedText(exp) {
    const index = exp.runs.length - 1;
    const isBest = index > 0 && bestRunIndex(exp) === index;
    const text = `Run ${index + 1} saved`;
    if (!compares(exp)) return `${text}: ${resultText(exp, exp.runs[index].result)}.${isBest ? ' New best.' : ''}`;
    if (index === 0) return `${text}.`;
    return isBest ? `${text} as your new best.` : `${text}: ${lower(comparisonText(exp, index))}.`;
  }

  function bestPanel(exp, { best, next, model }) {
    const index = bestRunIndex(exp);
    if (index < 0) {
      return h('section', { class: 'panel best', style: 'margin-top:0' }, h('h2', null, 'Best settings'), h('p', { class: 'muted' }, 'Your best run will show up here once you save a result.'));
    }
    const run = exp.runs[index];
    const remaining = Optimizer.warmupRuns(exp) - exp.runs.length;
    let gain = null;
    if (model && compares(exp)) {
      gain = sameSettings(exp, best.settings, run.settings)
        ? `Run ${index + 1} is also the predicted best.`
        : `The predicted best has a ${percent(best.prediction.chance)} chance of beating run ${index + 1}.`;
    } else if (model) {
      gain = next.expectedGain < 0.015 * model.sd
        ? 'Another run probably won\'t help much. This could be a good place to stop.'
        : `Another run should ${exp.goal === 'min' ? 'lower' : 'raise'} your best by about ${gainText(exp, next.expectedGain)} on average.`;
    }
    const p = best && !compares(exp) && likely(exp, best.prediction, best.prediction.runSd);
    return h('section', { class: 'panel best', style: 'margin-top:0' },
      h('h2', null, 'Best settings'),
      h('div', { class: 'scroll' }, h('table', null,
        h('thead', null, h('tr', null,
          h('th', null, h('span', { class: 'visually-hidden' }, 'Setting')),
          h('th', { scope: 'col' }, `Best run (${index + 1})`),
          best && h('th', { scope: 'col' }, 'Predicted best'))),
        h('tbody', null,
          !compares(exp) && h('tr', { class: 'score' },
            h('th', { scope: 'row' }, exp.metric.name),
            h('td', null, resultText(exp, run.result)),
            best && h('td', null, predictionText(exp, p.mean, p.sd), h('small', null, `likely ${predictionText(exp, p.low, p.sd)} to ${predictionText(exp, p.high, p.sd)}`))),
          exp.params.map((param) => h('tr', null,
            h('th', { scope: 'row' }, param.name),
            h('td', null, settingText(param, run.settings[param.id])),
            best && h('td', null, settingText(param, best.settings[param.id]))))))),
      best
        ? [
            h('p', { class: 'small muted' }, compares(exp)
              ? 'One comparison can be lucky. The predicted best weighs all of them.'
              : 'One result can be lucky. The predicted best weighs every run, so its score can be lower than your best run.'),
            h('p', { class: 'small', style: 'margin-top:10px' }, gain),
            h('div', { class: 'actions', style: 'margin-top:16px' }, h('button', { type: 'button', onclick: () => {
              exp.draft = { ...best.settings };
              save();
              rerender(exp, true);
            } }, 'Try the predicted best')),
          ]
        : h('p', { class: 'small muted' }, `A predicted best appears after ${plural(remaining, 'more run')}.`));
  }

  function progressSection(exp) {
    const key = (shape, text) => h('span', null, shape, text);
    return h('section', null,
      h('div', { class: 'section-head' }, h('h2', null, `${exp.metric.name} by run`)),
      h('div', { class: 'legend' },
        key(Charts.el('svg', { width: 10, height: 10, 'aria-hidden': 'true' }, Charts.el('circle', { cx: 5, cy: 5, r: 4, fill: 'var(--muted-dot)' })), 'Each run'),
        key(Charts.el('svg', { width: 18, height: 10, 'aria-hidden': 'true' }, Charts.el('line', { x1: 1, x2: 17, y1: 5, y2: 5, stroke: 'var(--ink)', 'stroke-width': 1.5 })), 'Best so far'),
        key(Charts.el('svg', { width: 12, height: 12, 'aria-hidden': 'true' }, Charts.el('circle', { cx: 6, cy: 6, r: 5, fill: 'var(--accent)' })), 'Best run')),
      Charts.progress({
        results: exp.runs.map((r) => r.result),
        goal: exp.goal,
        bestIndex: bestRunIndex(exp),
        limits: exp.metric,
        label: exp.metric.name,
        format: (v) => resultText(exp, v),
        details: (i) => exp.runs[i].note,
      }));
  }

  // One small chart per setting. With comparisons there is no score to plot, so the
  // charts show the chance of beating the best run instead.
  function effectsSection(exp, { model, best }) {
    const chances = compares(exp);
    const rival = `run ${bestRunIndex(exp) + 1}`;
    const point = (p) => (chances ? { mean: 100 * p.chance } : likely(exp, p, p.sd));
    const effects = exp.params.map((param) => {
      const curve = Optimizer.slice(model, param, best.settings).map((c) => ({ value: c.value, ...point(c) }));
      const means = curve.map((c) => c.mean);
      return { param, curve, size: Math.max(...means) - Math.min(...means) };
    }).sort((a, b) => b.size - a.size);
    const heights = exp.runs.map((r) => (chances ? point(model.predict(r.settings)).mean : r.result));
    const peak = point(best.prediction).mean;
    // One shared scale, so a flat line really means a small effect.
    const domain = Charts.paddedDomain(heights.concat(peak, effects.flatMap((e) => e.curve.map((c) => c.mean))), chances ? { min: 0, max: 100 } : exp.metric);
    return h('section', null,
      h('div', { class: 'section-head' },
        h('h2', null, chances ? `How each setting affects the chance of beating ${rival}` : `How each setting affects ${lower(exp.metric.name)}`),
        h('span', { class: 'small muted' }, 'Biggest effect first')),
      h('p', { class: 'muted small', style: 'margin-bottom:24px' },
        'Each line changes one setting and keeps the others at the predicted best, marked in orange. ',
        chances
          ? `Gray dots are estimates for your runs, which varied the other settings too. ${rival[0].toUpperCase()}${rival.slice(1)} itself sits at 50%.`
          : 'The shaded band is the likely range. Gray dots are your runs, which varied the other settings too.'),
      h('div', { class: 'effects' }, effects.map(({ param, curve }) =>
        h('div', null,
          h('h3', null, param.name, param.unit && h('span', { class: 'hint' }, ` (${param.unit})`)),
          Charts.effect({
            param, curve, domain,
            runs: exp.runs.map((r, i) => ({ value: r.settings[param.id], result: heights[i] })),
            best: { value: best.settings[param.id], mean: peak },
            label: chances ? `Chance of beating ${rival}` : `Predicted ${lower(exp.metric.name)}`,
            position: (v) => Optimizer.toUnit(param, v),
            axisTicks: settingTicks(param),
            unit: chances ? '%' : '',
            format: (v, sd) => (chances ? percent(v / 100) : predictionText(exp, v, sd)),
            formatValue: (v) => roundedSetting(param, v),
          })))));
  }

  function settingTicks(param) {
    if (param.type === 'choice') return [];
    if (param.type === 'number') return Charts.ticks(param.min, param.max, 5);
    const lo = Math.ceil(Math.log10(param.min) - 1e-9);
    const hi = Math.floor(Math.log10(param.max) + 1e-9);
    if (hi - lo < 1) return [param.min, param.max];
    const every = Math.ceil((hi - lo) / 5);
    return Array.from({ length: Math.floor((hi - lo) / every) + 1 }, (_, i) => Number(`1e${lo + i * every}`));
  }

  function runsSection(exp) {
    const best = bestRunIndex(exp);
    const rows = exp.runs.map((r, i) => h('tr', null,
      h('th', { scope: 'row' }, String(i + 1), i === best && h('span', { class: 'tag' }, 'Best')),
      h('td', null, compares(exp) ? comparisonText(exp, i) : h('strong', null, resultText(exp, r.result))),
      exp.params.map((p) => h('td', null, settingText(p, r.settings[p.id]))),
      h('td', { class: 'note' }, r.note),
      h('td', { class: 'row-actions' },
        h('button', { type: 'button', class: 'plain', 'aria-label': `Edit run ${i + 1}`, onclick: () => editRun(exp, i) }, 'Edit'),
        h('button', { type: 'button', class: 'plain', 'aria-label': `Delete run ${i + 1}`, onclick: () => deleteRun(exp, i) }, 'Delete')))).reverse();
    return h('section', null,
      h('div', { class: 'section-head' }, h('h2', null, 'Runs'),
        h('button', { type: 'button', class: 'plain', onclick: () => download(`${exp.name}.csv`, 'text/csv', toCsv(exp)) }, 'Download CSV')),
      h('div', { class: 'scroll', tabindex: '0', role: 'region', 'aria-label': 'Runs table' }, h('table', { class: 'runs' },
        h('thead', null, h('tr', null,
          ['Run', compares(exp) ? 'Comparison' : exp.metric.name, ...exp.params.map((p) => p.name), 'Note'].map((t) => h('th', { scope: 'col' }, t)),
          h('th', null, h('span', { class: 'visually-hidden' }, 'Actions')))),
        h('tbody', null, rows))));
  }

  function deleteRun(exp, index) {
    const run = exp.runs[index];
    const lost = exp.runs.filter((r) => r.against && r.against === run.id).length;
    changeRuns(exp, `Run ${index + 1} deleted${lost ? `, along with ${plural(lost, 'comparison')} with it` : ''}.`, () => {
      exp.runs = dropLostComparisons(exp.runs.filter((r) => r !== run));
    });
  }

  function editRun(exp, index) {
    const run = exp.runs[index];
    const error = h('p', { class: 'error', role: 'alert' });
    const form = runForm(exp, run.settings, () => {});
    const result = compares(exp) ? verdictFields(exp, run) : resultFields(exp, run.result, run.note);
    const dialog = h('dialog', { 'aria-labelledby': 'edit-heading', onclose: () => dialog.remove() },
      h('form', { novalidate: '', onsubmit(e) {
        e.preventDefault();
        try {
          const settings = form.read();
          const changed = { ...run, settings, ...result.read() };
          dialog.close();
          changeRuns(exp, `Run ${index + 1} updated.`, () => { exp.runs = exp.runs.map((r) => (r === run ? changed : r)); });
        } catch (err) {
          showError(error, err);
        }
      } },
        h('h2', { id: 'edit-heading' }, `Edit run ${index + 1}`),
        h('div', { class: 'dials' }, form.nodes),
        result.node,
        error,
        h('div', { class: 'actions' },
          h('button', { type: 'submit', class: 'primary' }, 'Save changes'),
          h('button', { type: 'button', class: 'plain', onclick: () => dialog.close() }, 'Cancel'))));
    document.body.append(dialog);
    dialog.showModal();
  }

  function toCsv(exp) {
    const cell = (v) => (/[",\n\r]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
    const title = (name, unit) => (unit ? `${name} (${unit})` : name);
    const head = ['Run', ...exp.params.map((p) => title(p.name, p.unit)), compares(exp) ? 'Comparison' : title(exp.metric.name, exp.metric.unit), 'Note'];
    const rows = exp.runs.map((r, i) => [i + 1, ...exp.params.map((p) => r.settings[p.id]), compares(exp) ? comparisonText(exp, i) : r.result, r.note]);
    return [head, ...rows].map((row) => row.map(cell).join(',')).join('\r\n');
  }

  function download(name, type, text) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = h('a', { href: url, download: name.replace(/[\\/:*?"<>|]+/g, '-') });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---------- Setup form (new and edit) ----------

  function field(labelText, hint, input) {
    input.id = input.id || uid('f');
    return h('div', { class: 'field' }, h('label', { for: input.id }, labelText, hint && h('span', { class: 'hint' }, ` ${hint}`)), input);
  }
  const textInput = (value, attrs) => h('input', { type: 'text', value: value || '', autocomplete: 'off', ...attrs });
  const numberInput = (value) => h('input', { type: 'number', step: 'any', autocomplete: 'off', value: isNum(value) ? String(value) : '' });

  function problem(input, message) {
    input.setAttribute('aria-invalid', 'true');
    return Object.assign(new Error(message), { field: input });
  }
  function readNumber(input, message, required = true) {
    if (input.value === '' && !input.validity.badInput) {
      if (!required) return null;
      throw problem(input, message);
    }
    const v = Number(input.value);
    if (input.validity.badInput || !Number.isFinite(v)) throw problem(input, message);
    return v;
  }

  function paramEditor(param, { hasRuns, onremove }) {
    const isExisting = Boolean(param.id);
    const p = { type: 'number', ...param };
    const name = textInput(p.name, { maxlength: 60 });
    const types = [['number', 'Number'], ['log', 'Number, log scale'], ['choice', 'Choice']]
      .filter(([t]) => !(hasRuns && isExisting) || (t === 'choice') === (p.type === 'choice'));
    const type = h('select', { disabled: types.length === 1 }, types.map(([v, t]) => h('option', { value: v }, t)));
    type.value = p.type;
    const min = numberInput(p.min);
    const max = numberInput(p.max);
    const step = numberInput(p.step);
    const unit = textInput(p.unit, { maxlength: 12 });
    const options = textInput((p.options || []).join(', '));
    const earlier = hasRuns && !isExisting ? textInput('') : null;

    const numeric = h('div', { class: 'grid-4' }, field('Lowest', '', min), field('Highest', '', max), field('Step', 'optional', step), field('Unit', 'optional', unit));
    const choice = field('Options', 'separated by commas', options);
    const logHint = h('p', { class: 'small muted' }, 'Use a log scale when the range spans several powers of ten, such as 0.0001 to 1.');
    const sync = () => {
      numeric.hidden = type.value === 'choice';
      numeric.style.display = numeric.hidden ? 'none' : '';
      choice.style.display = type.value === 'choice' ? '' : 'none';
      logHint.hidden = type.value !== 'log';
    };
    type.addEventListener('change', sync);
    sync();

    const node = h('fieldset', { class: 'param stack' },
      h('legend', { class: 'visually-hidden' }, 'Setting'),
      h('div', { class: 'grid-2' }, field('Setting', '', name), field('Type', '', type)),
      logHint, numeric, choice,
      earlier && field('Value in your earlier runs', '', earlier),
      h('div', null, h('button', { type: 'button', class: 'plain', style: 'margin-left:-8px', onclick: () => onremove(node) }, 'Remove setting')));

    return {
      node,
      name,
      read(taken) {
        const title = name.value.trim();
        if (!title) throw problem(name, 'Name every setting.');
        if (taken.has(title.toLowerCase())) throw problem(name, `Two settings are called "${title}". Rename one.`);
        taken.add(title.toLowerCase());
        const out = { id: p.id || uid('p'), name: title, type: type.value };
        if (out.type === 'choice') {
          out.options = [...new Set(options.value.split(',').map((o) => o.trim()).filter(Boolean))];
          if (out.options.length < 2) throw problem(options, `Give "${title}" at least two different options.`);
        } else {
          out.min = readNumber(min, `Enter the lowest value for "${title}".`);
          out.max = readNumber(max, `Enter the highest value for "${title}".`);
          out.step = readNumber(step, `Enter the step for "${title}" as a number, or leave it empty.`, false);
          out.unit = unit.value.trim();
          if (!(out.max > out.min)) throw problem(max, `The highest value for "${title}" must be above the lowest.`);
          if (out.type === 'log' && !(out.min > 0)) throw problem(min, `A log scale can't include 0. Raise the lowest value for "${title}".`);
          if (out.step !== null && !(out.step > 0 && out.step <= out.max - out.min)) throw problem(step, `The step for "${title}" must be above 0 and fit inside the range.`);
        }
        let past;
        if (earlier) {
          past = earlier.value.trim();
          if (out.type === 'choice') {
            if (!out.options.includes(past)) throw problem(earlier, `Enter which "${title}" option your earlier runs used: ${out.options.join(', ')}.`);
          } else {
            past = past === '' ? NaN : Number(past);
            if (!Number.isFinite(past) || (out.type === 'log' && past <= 0)) throw problem(earlier, `Enter the "${title}" value your earlier runs used.`);
          }
        }
        return { param: out, past };
      },
    };
  }

  function setupView(exp, example) {
    const isNew = !exp;
    const start = exp || (example ? example.experiment : { name: '', goal: 'max', metric: {}, params: [{}, {}] });
    const hasRuns = Boolean(exp && exp.runs.length);
    const name = textInput(start.name, { maxlength: 80 });
    const metric = start.metric || {};
    const metricName = textInput(metric.name, { maxlength: 60 });
    const metricUnit = textInput(metric.unit, { maxlength: 12 });
    const metricMin = numberInput(metric.min);
    const metricMax = numberInput(metric.max);
    const feedbacks = [['score', 'Give it a score'], ['compare', 'Compare it with my best']].map(([value, label]) => ({
      input: h('input', { type: 'radio', name: 'feedback', value, checked: (start.feedback || 'score') === value, disabled: hasRuns, onchange: () => syncFeedback() }),
      label,
    }));
    const feedback = () => feedbacks.find((f) => f.input.checked).input.value;
    const goals = [['max', 'Higher is better'], ['min', 'Lower is better']].map(([value, label]) => ({
      input: h('input', { type: 'radio', name: 'goal', value, checked: start.goal === value }),
      label,
    }));
    const error = h('p', { class: 'error', role: 'alert' });
    const list = h('div', { class: 'stack' });
    let editors = [];
    const add = (param) => {
      const editor = paramEditor(param, {
        hasRuns,
        onremove(node) {
          if (editors.length === 1) {
            error.textContent = 'Keep at least one setting.';
            return;
          }
          editors = editors.filter((e) => e.node !== node);
          node.remove();
          addButton.focus();
        },
      });
      editors.push(editor);
      list.append(editor.node);
      return editor;
    };
    const addButton = h('button', { type: 'button', onclick: () => add({}).name.focus() }, 'Add a setting');
    start.params.forEach(add);

    function readMetric() {
      if (!metricName.value.trim()) throw problem(metricName, 'Say what you will measure.');
      const min = readNumber(metricMin, 'Enter the lowest possible result as a number, or leave it empty.', false);
      const max = readNumber(metricMax, 'Enter the highest possible result as a number, or leave it empty.', false);
      if (min !== null && max !== null && !(max > min)) throw problem(metricMax, 'The highest possible result must be above the lowest.');
      return { name: metricName.value.trim(), unit: metricUnit.value.trim(), min, max };
    }

    function read() {
      form.querySelectorAll('[aria-invalid]').forEach((n) => n.removeAttribute('aria-invalid'));
      if (!name.value.trim()) throw problem(name, 'Name your experiment.');
      const metric = feedback() === 'score' ? readMetric() : {};
      const taken = new Set();
      const read = editors.map((e) => ({ editor: e, ...e.read(taken) }));
      const runs = (exp ? exp.runs : []).map((r) => {
        const settings = {};
        for (const { param, past, editor } of read) {
          settings[param.id] = past === undefined ? r.settings[param.id] : past;
          if (param.type === 'log' && !(settings[param.id] > 0)) throw problem(editor.name, `Some runs used 0 or less for "${param.name}", so it can't use a log scale.`);
        }
        return { ...r, settings };
      });
      return {
        name: name.value.trim(),
        feedback: feedback(),
        goal: feedback() === 'score' ? goals.find((g) => g.input.checked).input.value : 'max',
        metric,
        params: read.map((r) => r.param),
        runs,
        skipped: [],
        draft: null,
      };
    }

    const pills = (choices) => h('div', { class: 'pills' }, choices.map((c) => h('label', null, c.input, h('span', null, c.label))));
    const feedbackHint = h('p', { class: 'muted small' });
    const scoreFields = h('div', { class: 'stack' },
      h('div', { class: 'grid-2' }, field('Result', 'a score, a time, a count', metricName), field('Unit', 'optional', metricUnit)),
      h('fieldset', null, h('legend', { class: 'visually-hidden' }, 'Goal'), pills(goals)),
      h('div', { class: 'grid-2' }, field('Lowest possible', 'optional', metricMin), field('Highest possible', 'optional', metricMax)));
    function syncFeedback() {
      scoreFields.hidden = feedback() !== 'score';
      feedbackHint.textContent = hasRuns ? 'This is fixed once an experiment has runs.'
        : feedback() === 'score' ? 'Pick this if you can put a number on it. A score teaches more than a comparison, so you need fewer runs.'
        : 'You only say if a run was better, worse, or about the same as your best so far. Pick this for things that are hard to score.';
    }
    syncFeedback();

    const cancel = isNew ? '#/' : `#/run/${exp.id}`;
    const form = h('form', { class: 'setup', novalidate: '', onsubmit(e) {
      e.preventDefault();
      error.textContent = '';
      let data;
      try {
        data = read();
      } catch (err) {
        showError(error, err);
        return;
      }
      if (isNew) {
        exp = cleanExperiment({ ...data, id: uid('e'), seed: Math.floor(Math.random() * 1e9) });
        experiments.unshift(exp);
      } else {
        // A changed setup may no longer match the made-up formula.
        if (exp.example && JSON.stringify(data.params.map((p) => [p.id, p.options])) !== JSON.stringify(exp.params.map((p) => [p.id, p.options]))) exp.example = null;
        Object.assign(exp, cleanExperiment({ ...exp, ...data }));
      }
      save();
      go(`#/run/${exp.id}`);
    } },
      h('section', { class: 'stack' },
        field('Experiment name', '', name)),
      h('section', { class: 'stack' },
        h('div', { class: 'section-head', style: 'margin-bottom:0' }, h('h2', null, 'How you judge a run')),
        h('fieldset', null, h('legend', { class: 'visually-hidden' }, 'How you judge a run'), pills(feedbacks)),
        feedbackHint,
        scoreFields),
      h('section', { class: 'stack' },
        h('div', { class: 'section-head', style: 'margin-bottom:0' }, h('h2', null, 'What you can change')),
        h('p', { class: 'muted small' }, 'Start with the settings you think matter most. Each extra one takes more runs to learn.'),
        list,
        h('div', null, addButton)),
      h('section', { class: 'stack', style: 'margin-top:32px' },
        error,
        h('div', { class: 'actions' },
          h('button', { type: 'submit', class: 'primary' }, isNew ? 'Create experiment' : 'Save changes'),
          h('a', { class: 'button', href: cancel }, 'Cancel'))));

    return [
      h('a', { class: 'back', href: cancel }, isNew ? '← All experiments' : `← ${exp.name}`),
      h('h1', null, isNew ? 'New experiment' : 'Edit setup'),
      hasRuns && h('p', { class: 'notice' }, `Your ${plural(exp.runs.length, 'run')} will be kept. Suggestions update to match the new setup.`),
      form,
    ];
  }

  // ---------- Start ----------

  main.tabIndex = -1;
  window.addEventListener('hashchange', route);
  // Another tab changed something: pick it up instead of overwriting it later.
  // Open screens hold on to their experiment, so update it in place rather than swapping it.
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    const before = new Map(experiments.map((x) => [x.id, x]));
    experiments = load().map((x) => (before.has(x.id) ? Object.assign(before.get(x.id), x) : x));
    if (!location.hash.includes('/setup') && !location.hash.startsWith('#/new')) route();
  });
  route();

  // ---------- Sync. Everything works without it. ----------

  const device = {
    get: (id) => (find(id) ? cleanExperiment(find(id)) : null),
    ids: () => experiments.map((e) => e.id),
    get seen() { return synced.seen; },
    clean(id, data) {
      try {
        return cleanExperiment({ ...data, id });
      } catch (e) {
        return null;
      }
    },
    put(id, exp) {
      touched.add(id);
      if (find(id)) Object.assign(find(id), exp);
      else experiments.unshift(exp);
    },
    drop(id) {
      touched.add(id);
      experiments = experiments.filter((e) => e.id !== id);
    },
    split(id) {
      const exp = find(id);
      experiments.splice(experiments.indexOf(exp) + 1, 0, { ...structuredClone(exp), id: uid('e'), name: `${exp.name} (other version)` });
      toast(`${exp.name} changed on two devices, so both versions were kept.`);
    },
    remember: store,
  };

  const touched = new Set();
  let running = false;
  let queued = false;

  function setSync(state) {
    syncState = state;
    const link = document.getElementById('sync');
    if (link) link.textContent = SYNC_TEXT[state];
  }

  // Two tabs syncing at once would add things twice.
  const alone = (work) => (navigator.locks ? navigator.locks.request('bayesian-optimizer.sync', work) : work());

  async function syncNow() {
    clearTimeout(syncTimer);
    syncTimer = null;
    if (!Account.available || !Account.remembered()) return setSync('off');
    if (running) {
      queued = true;
      return;
    }
    running = true;
    setSync('busy');
    let state = 'done';
    try {
      await alone(async () => {
        const session = await Account.session();
        if (!session) return void (state = 'signedOut');
        if (synced.user !== session.user.id) synced = { user: session.user.id, seen: {} };
        await Sync.run(device, (path, options) => Account.table('bayesian_optimizer', path, options));
      });
    } catch (e) {
      state = { OFFLINE: 'offline', SIGNED_OUT: 'signedOut' }[e.code] || 'failed';
      if (state === 'failed') toast(`Couldn't sync everything. It's still saved on this device. ${e.message}`);
    }
    running = false;
    setSync(state);
    showSynced();
    if (queued) {
      queued = false;
      syncSoon();
    }
  }

  // Redraws the screen if a sync changed what's on it, unless that would lose something being typed.
  function showSynced() {
    if (!touched.size) return;
    const [page, id, sub] = location.hash.replace(/^#\/?/, '').split('/');
    const mine = touched.has(id);
    touched.clear();
    if (page === 'new' || document.querySelector('dialog[open]')) return;
    if (page === 'run' && !mine) return;
    if (page === 'run' && !find(id)) {
      go('#/');
      toast('That experiment was deleted on another device.');
      return;
    }
    const field = document.activeElement;
    if (sub === 'setup' || (field && field.matches('input[type="text"], input[type="number"]') && field.value)) return;
    const y = window.scrollY;
    if (page === 'run') show(experimentView(find(id)), find(id).name);
    else show(homeView(), '');
    window.scrollTo(0, y);
  }

  syncNow();
  window.addEventListener('online', syncNow);
  window.addEventListener('pageshow', (e) => e.persisted && syncNow());
  document.addEventListener('visibilitychange', () => (!document.hidden || syncTimer) && syncNow());
})();
