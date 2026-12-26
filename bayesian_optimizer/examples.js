/*
 * Ready-made setups. To add one, append an object: `experiment` prefills the
 * setup form, and the optional `simulate(settings, rng)` powers sample data.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Examples = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const coffee = {
    id: 'coffee',
    title: 'Coffee machine',
    blurb: 'Dial in espresso by taste: grind, dose, drink weight, temperature, and pre-infusion.',
    experiment: {
      name: 'Coffee machine',
      goal: 'max',
      metric: { name: 'Taste score', unit: '', min: 1, max: 10 },
      params: [
        { id: 'grind', name: 'Grind setting', type: 'number', min: 1, max: 20, step: 1, unit: '' },
        { id: 'dose', name: 'Coffee dose', type: 'number', min: 14, max: 20, step: 0.5, unit: 'g' },
        { id: 'yield', name: 'Drink weight', type: 'number', min: 25, max: 50, step: 1, unit: 'g' },
        { id: 'temp', name: 'Water temperature', type: 'number', min: 88, max: 96, step: 1, unit: '°C' },
        { id: 'preinfusion', name: 'Pre-infusion', type: 'choice', options: ['Off', 'On'] },
      ],
    },
    sampleRuns: 14,
    // Made-up taste formula: under-extracted shots taste sour, over-extracted
    // ones bitter, and weak or overly strong shots lose points too.
    simulate(s, rng) {
      const extraction = -0.16 * (s.grind - 8) + 0.13 * (s.temp - 92.5) + 1.5 * (s.yield / s.dose - 2.1);
      const strength = (s.dose - 18) / 2.2;
      const taste =
        9 - 2.1 * extraction ** 2 - 0.7 * strength ** 2 - 0.03 * (s.grind - 8) ** 2 - (s.preinfusion === 'On' ? 0 : 0.6);
      const mood = rng ? (rng() + rng() + rng() - 1.5) * 0.6 : 0;
      const score = Math.min(10, Math.max(1, taste + mood));
      return rng ? Math.round(score * 2) / 2 : score;
    },
  };

  const comparison = {
    ...coffee,
    id: 'coffee-compare',
    title: 'Coffee by comparison',
    blurb: 'The same machine, without scores. After each cup, say if it beat your best so far.',
    experiment: { ...coffee.experiment, name: 'Coffee by comparison', feedback: 'compare', metric: undefined },
    sampleRuns: 12,
  };

  return [coffee, comparison];
});
