# Bayesian Optimizer

A static web app that suggests which settings to try next, learns from each result, and works for anything with a measurable outcome. No build step and no dependencies: open `index.html`.

- `optimizer.js`: the engine. No DOM access, so Node can test it.
- `app.js`: screens, forms, and storage. `charts.js`: SVG charts.
- `examples.js`: ready-made setups. Add an example by appending an object.
- Tests: `node --test bayesian_optimizer/optimizer.test.js`

## Design decisions

- **Classic scripts, not ES modules.** The page still works when opened straight from disk, and Node can `require` the engine.
- **Gaussian process averaged over up to 10 fitted models.** With few runs, one best-fit model is overconfident. Averaging cut the average miss by about a quarter in benchmarks.
- **Priors were picked by benchmark** on noisy test functions (Branin, Hartmann 3 and 6, a corner optimum, mixed choices, coffee). Short length scales for numbers won, and long ones for choices, so options share what they learn. Rerun a similar comparison before changing them.
- **Expected improvement is measured against the best modelled run, not the best raw result,** so one lucky score doesn't mislead the search.
- **Warm-up covers the ranges first:** settings + 1 runs, between 3 and 8.
- **Suggestions are seeded.** Reloading the page mid-experiment shows the same suggestion. "Suggest something else" assumes the skipped run would score as predicted, which steers the search elsewhere.
- **Everything runs and stays in the browser** (`localStorage`). Export and import move an experiment between devices.
- **Sample data is always labelled** as made up.
