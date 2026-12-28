import test from 'node:test';
import assert from 'node:assert/strict';
import { INSTRUMENTS, LOOPS, RATE } from '../src/sound/instruments.js';
import { tune } from '../src/sound/tune.js';

const made = new Map(Object.entries(INSTRUMENTS).map(([name, make]) => [name, make()]));

test('every sound is a clean signal: no breaks, not too loud, silent at both ends', () => {
  for (const [name, s] of made) {
    let top = 0, sum = 0;
    for (const x of s) { assert.ok(Number.isFinite(x), name); top = Math.max(top, Math.abs(x)); sum += x; }
    assert.ok(top > 0.1 && top <= 1, `${name}: ${top}`);
    assert.ok(Math.abs(sum / s.length) < 0.03, `${name} leans to one side: ${sum / s.length}`);
    if (!LOOPS.includes(name)) assert.ok(Math.abs(s[0]) < 0.02 && Math.abs(s.at(-1)) < 0.02, `${name} clicks: ${s[0]}, ${s.at(-1)}`);
    else assert.ok(Math.abs(s[0] - s.at(-1)) < 0.12, `${name} has a seam: ${Math.abs(s[0] - s.at(-1))}`);
  }
});

test('what must land on a beat starts at once, and drum and rattle are easy to tell apart', () => {
  const early = (s) => { let top = 0, at = 0; s.forEach((x, i) => { if (Math.abs(x) > top) top = Math.abs(x); }); while (Math.abs(s[at]) < top * 0.5) at++; return at / RATE * 1000; };
  for (const name of ['drum', 'call', 'crack', 'clang', 'block', 'hit', 'wood', 'thump']) assert.ok(early(made.get(name)) < 15, `${name}: ${early(made.get(name)).toFixed(1)} ms`);
  // How often the signal crosses zero in its first 60 ms tells how high it sounds.
  const pitch = (s) => { let n = 0; for (let i = 1; i < RATE * 0.06; i++) if (s[i] > 0 !== s[i - 1] > 0) n++; return n / 2 / 0.06; };
  assert.ok(pitch(made.get('drum')) < 400 && pitch(made.get('crack')) > 1500, `${pitch(made.get('drum'))} and ${pitch(made.get('crack'))} Hz`);
});

test('the tune never stops in a fight, makes room for the strikes, and falls silent when the animal gives up', () => {
  const count = (phase) => Array.from({ length: 16 }, (_, i) => tune(i, phase)).flat();
  for (const phase of ['rest', 'pattern', 'open', 'stun']) for (let i = -3; i < 40; i++) for (const note of tune(i, phase)) assert.ok(INSTRUMENTS[note.sound] && note.loud > 0 && note.loud <= 1);
  assert.ok(!count('pattern').some((n) => n.sound === 'pluck') && count('open').some((n) => n.sound === 'pluck'));
  assert.equal(count('yield').length, 0);
  assert.deepEqual(tune(3, 'rest'), tune(19, 'rest'));
});
