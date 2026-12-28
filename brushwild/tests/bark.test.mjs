// The skin of a trunk (src/world/bark.js) follows the wood, however far it leans.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../src/lib/random.js';
import { around, skinOf, square } from '../src/world/bark.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

test('the strokes on a leaning trunk run along it, and its rings run square around it', () => {
  for (const lean of [0, 0.3, 0.9]) {
    const l = Math.hypot(lean, 1), along = [lean / l, 1 / l, 0], random = rng(3), strokes = [], lines = [];
    const brush = (list) => { const b = { random, colour: () => b, shift: () => b, stroke: (...a) => { list.push(a); return b; } }; return b; };
    const spots = around({ random }, (t) => [lean * 4 * t, 4 * t, 0], () => 0.2, { long: 0.4, wide: 0.07 });
    for (const { n, d } of spots) { assert.ok(Math.abs(dot(n, d)) < 1e-9 && Math.abs(Math.hypot(...n) - 1) < 1e-9); assert.ok(dot(d, along) > 0.999); }
    const skin = skinOf({ tone: () => [0, 0, 0], dark: [0, 0, 0], sun: [1, 1, 1] });
    skin(brush(strokes), brush(lines), spots, { long: 0.4, wide: 0.07, cracks: 1, rings: 0.1 });
    assert.ok(strokes.length === spots.length && lines.length === spots.length && spots.length > 100);
    // What a stroke does with them: its way loses whatever part points out of the wood (Brush.stroke).
    const way = ([, , , ...a]) => square(a.slice(0, 3), a.slice(3, 6));
    for (const one of strokes) assert.ok(dot(way(one), along) > 0.93, `leaning ${lean}: ${way(one)}`);
    for (const one of lines) assert.ok(Math.abs(dot(way(one), along)) < 0.25, `leaning ${lean}: ${way(one)}`);
  }
});
