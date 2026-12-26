# Bayesian Optimizer

A static web app that suggests which settings to try next, learns from each result, and works for anything you can score or compare. No build step and no dependencies: open `index.html`.

- `optimizer.js`: the engine. No DOM access, so Node can test it.
- `app.js`: screens, forms, and storage. `charts.js`: SVG charts.
- `examples.js`: ready-made setups. Add an example by appending an object.
- `sync.js`: works out what to send and fetch when signed in. No DOM or network of its own, so Node can test it. Tables are in `db/`.
- Tests: `node --test bayesian_optimizer/*.test.js`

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
- **In charts, sliders, and tables, orange means "best":** the best run's tick, dot, and tag, and the predicted best. Chart lines stay black so it stands out. Elsewhere it follows the site's look, plus the outline of the next run's panel and of a field that needs fixing.
- **The browser's copy (`localStorage`) comes first.** The app works signed out and offline. Signing in syncs that copy to Neon, and signing out leaves it in place.
- **Sync never loses a run.** If two devices changed the same experiment, both versions are kept, one as "(other version)". An edit beats a delete.
- **Each experiment is one row,** stored as JSON, since the app always loads whole experiments. A version number stops a device from overwriting a change it hasn't seen.
- **Deleting empties the row but keeps it,** so other devices learn about the delete.
- **A half-made run stays on its device** until it's saved.
- **Sample data is always labelled** as made up.
