# Bayesian Optimizer

A static web app that suggests which settings to try next, learns from each result, and works for anything you can score or compare. No build step and no dependencies: open `index.html`.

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
- **Two ways to judge a run.** Scores suit anything you can rate or measure. Comparisons ("better", "about the same", "worse" than your best so far) suit things that are hard to score. The choice is fixed once an experiment has runs, since neither converts cleanly to the other.
- **Comparisons are always against the best run so far,** so each answer needs only one new run and one thing to remember. The best run is the latest winner, which matches what the user just said, even if the model disagrees.
- **Comparison model: a preferential Gaussian process.** Probit likelihood on the gap between two runs, Laplace approximation, and "about the same" counted as half a win each way. The next run maximizes expected improvement over the best run, using the uncertainty of the gap itself.
- **Comparison mode explores less than scoring:** 3 warm-up runs, half the uncertainty, and more expected noise. All three were picked by benchmark on Branin, Hartmann 3, coffee, and a mixed log-scale and choice problem.
- **Orange means "best":** the best run's tick, dot, and tag, and the predicted best on each chart. The only other uses are the title's full stop and the outline on a field that needs fixing.
- **Everything runs and stays in the browser** (`localStorage`). Export and import move an experiment between devices.
- **Sample data is always labelled** as made up.
