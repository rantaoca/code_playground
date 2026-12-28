// Every sound in the game, made by code. Each one is a function that returns samples between -1 and 1, at RATE per
// second. No browser in here, so a worker makes them and the tests can listen to them.
import { clamp, mix, TAU } from '../lib/math.js';
import { rng } from '../lib/random.js';

export const RATE = 32000;

const make = (seconds, at) => { const n = Math.round(seconds * RATE), out = new Float32Array(n); for (let i = 0; i < n; i++) out[i] = at(i / RATE, i); return out; };
const smoothly = (t) => { const k = clamp(t); return k * k * (3 - 2 * k); };
const fall = (t, half) => Math.pow(0.5, t / half);
// A swept filter that lets through what lies around a frequency. kind 0 is low, 1 is the band, 2 is high.
const filter = (kind = 0) => { let low = 0, band = 0; return (x, hertz, sharp = 0.7) => { const f = 2 * Math.sin(Math.PI * Math.min(hertz, RATE / 7) / RATE), high = x - low - band / sharp; band += f * high; low += f * band; return kind === 0 ? low : kind === 1 ? band : high; }; };
// A tone whose pitch slides from one frequency to another.
const slide = (from, to, half) => { let phase = 0; return (t) => { phase += (to + (from - to) * fall(t, half)) / RATE; return Math.sin(phase * TAU); }; };
// Starts and ends silently, and is as loud as asked.
const finish = (out, loud, start = 0.0012, end = 0.02) => {
  let top = 1e-6;
  for (const x of out) top = Math.max(top, Math.abs(x));
  const a = Math.round(start * RATE), b = Math.round(end * RATE), n = out.length;
  for (let i = 0; i < n; i++) out[i] *= loud / top * Math.min(1, i / a) * Math.min(1, (n - 1 - i) / b);
  return out;
};
const drum = ({ from, to, bend, half, skin, seconds, loud }) => () => {
  const random = rng(3), tone = slide(from, to, bend), over = slide(from * 1.59, to * 1.59, bend), low = filter();
  return finish(make(seconds, (t) => Math.tanh((tone(t) * fall(t, half) + over(t) * 0.35 * fall(t, half * 0.45) + low(random() * 2 - 1, 2600) * skin * fall(t, 0.012)) * 1.5)), loud);
};
// A plucked string: noise that runs around a loop and gets softer each time.
const string = ({ hertz, bright, seconds, loud, body = 0 }) => () => {
  const n = RATE / hertz, loop = new Float32Array(Math.floor(n)), random = rng(9), low = filter();
  for (let i = 0; i < loop.length; i++) loop[i] = low(random() * 2 - 1, 5200) * Math.sin(Math.PI * i / loop.length) ** 0.3;
  const mean = loop.reduce((a, b) => a + b, 0) / loop.length;
  for (let i = 0; i < loop.length; i++) loop[i] -= mean; // what doesn't swing would ring on forever
  let k = 0, last = 0;
  return finish(make(seconds, (t) => { const x = loop[k], y = mix(x, last, bright) * 0.9975; last = x; loop[k] = y; k = (k + 1) % loop.length; return x + body * Math.sin(TAU * hertz * t) * fall(t, 0.12); }), loud, 0.0008, 0.12);
};
const metal = (parts, half, noise, seconds, loud) => () => {
  const random = rng(5), high = filter(2);
  return finish(make(seconds, (t) => { let x = 0; for (const [hertz, much, long] of parts) x += Math.sin(TAU * hertz * t + much * 9) * much * fall(t, half * long); return x + high(random() * 2 - 1, 3500) * noise * fall(t, 0.006); }), loud, 0.0006);
};
const air = (seconds, from, to, loud, peak = 0.35) => () => {
  const random = rng(11), band = filter(1);
  return finish(make(seconds, (t) => { const u = t / seconds, swell = u < peak ? (u / peak) ** 2 : ((1 - u) / (1 - peak)) ** 1.6; return band(random() * 2 - 1, mix(from, to, u < peak ? u / peak : 1 - (u - peak) / (1 - peak) * 0.6), 1.6) * swell; }), loud);
};
// A throat: a buzzing tone, shaped by two hollows, with some breath in it.
const voice = ({ seconds, pitch, hollow, rough, breath, shape, loud }) => () => {
  const random = rng(21), one = filter(1), two = filter(1), soft = filter();
  let phase = 0, shiver = 0;
  return finish(make(seconds, (t) => {
    const u = t / seconds; shiver = shiver * 0.995 + (random() - 0.5) * 0.12;
    phase += pitch(u) * (1 + shiver * rough) / RATE;
    const buzz = 1 - 2 * (phase % 1), throb = 1 - rough * 0.45 * (0.5 + 0.5 * Math.sin(phase * TAU / 2)), x = buzz * throb + (random() * 2 - 1) * breath, [a, b] = hollow(u);
    return soft(one(x, a, 3.2) + two(x, b, 4) * 0.6, 4200) * shape(u);
  }), loud, 0.004, 0.05);
};
const swell = (up, down) => (u) => Math.min(1, u / up) * Math.min(1, (1 - u) / down);

export const INSTRUMENTS = {
  // The two that matter most. A low drum means parry, a sharp rattle means dodge.
  drum: drum({ from: 150, to: 62, bend: 0.03, half: 0.16, skin: 0.5, seconds: 0.95, loud: 0.95 }),
  call: drum({ from: 128, to: 78, bend: 0.03, half: 0.09, skin: 0.25, seconds: 0.5, loud: 0.6 }),
  rattle: () => {
    const random = rng(13), high = filter(1), grains = Array.from({ length: 13 }, (_, i) => i * 0.017 + 0.004 * random());
    return finish(make(0.36, (t) => { let e = 0; for (let i = 0; i < grains.length; i++) { const d = t - grains[i]; if (d > 0) e += fall(d, 0.0035) * (0.35 + 0.65 * i / grains.length); } return high(random() * 2 - 1, 4300, 2.2) * e + Math.sin(TAU * 1650 * t) * e * 0.2; }), 0.8);
  },
  crack: () => { const random = rng(14), band = filter(1); return finish(make(0.3, (t) => band(random() * 2 - 1, 3800, 1.6) * (fall(t, 0.016) + 0.7 * fall(Math.abs(t - 0.028), 0.006) + 0.5 * fall(Math.abs(t - 0.055), 0.008)) + Math.sin(TAU * 1250 * t) * fall(t, 0.02) * 0.7), 0.85); },
  // The music.
  wood: () => finish(make(0.12, (t) => Math.sin(TAU * 980 * t) * fall(t, 0.012) + 0.5 * Math.sin(TAU * 2380 * t) * fall(t, 0.006)), 0.4),
  shaker: () => { const random = rng(15), high = filter(2); return finish(make(0.1, (t) => high(random() * 2 - 1, 5200) * Math.min(1, t / 0.012) * fall(t, 0.017)), 0.3, 0.004); },
  thump: drum({ from: 105, to: 52, bend: 0.025, half: 0.1, skin: 0.1, seconds: 0.5, loud: 0.6 }),
  pluck: string({ hertz: 220, bright: 0.42, seconds: 1.3, loud: 0.5 }),
  bass: string({ hertz: 73.42, bright: 0.5, seconds: 1.1, loud: 0.6, body: 0.5 }),
  // You.
  clang: metal([[2217, 1, 1], [3520, 0.8, 0.7], [5210, 0.55, 0.45], [6890, 0.4, 0.3], [1108, 0.5, 1.4], [8420, 0.25, 0.2]], 0.13, 1.4, 1.1, 0.8),
  block: metal([[640, 1, 0.6], [1490, 0.7, 0.4], [2300, 0.5, 0.3], [310, 0.8, 0.6]], 0.06, 0.9, 0.34, 0.65),
  swing: air(0.2, 900, 3600, 0.4), dodge: air(0.34, 380, 1500, 0.5, 0.25),
  hit: () => { const random = rng(16), low = filter(), tone = slide(320, 85, 0.02); return finish(make(0.3, (t) => Math.tanh((low(random() * 2 - 1, 2600 * fall(t, 0.03) + 300) * fall(t, 0.028) * 2.2 + tone(t) * fall(t, 0.05)) * 1.6)), 0.85); },
  // A blade on a turtle's shell: hard, hollow and dull.
  shell: () => { const random = rng(77), band = filter(1); return finish(make(0.4, (t) => Math.sin(TAU * 540 * t) * fall(t, 0.022) + 0.7 * Math.sin(TAU * 812 * t) * fall(t, 0.014) + 0.45 * Math.sin(TAU * 268 * t) * fall(t, 0.05) + 0.5 * band(random() * 2 - 1, 4200, 1.2) * fall(t, 0.006)), 0.4); },
  glance: metal([[1350, 1, 0.5], [2790, 0.6, 0.35], [760, 0.6, 0.5]], 0.03, 0.5, 0.16, 0.4),
  hurt: () => { const random = rng(17), low = filter(), tone = slide(190, 48, 0.035); return finish(make(0.5, (t) => Math.tanh((tone(t) * fall(t, 0.09) * 1.4 + low(random() * 2 - 1, 900) * fall(t, 0.05) * 2) * 1.4)), 0.95); },
  step: () => { const random = rng(18), band = filter(1); return finish(make(0.16, (t) => band(random() * 2 - 1, 1500 + 1300 * t / 0.16, 0.8) * (fall(Math.abs(t - 0.02), 0.012) + 0.6 * fall(Math.abs(t - 0.075), 0.016))), 0.3, 0.006); },
  // A foot goes into mud, and comes out again.
  suck: () => { const random = rng(191), low = filter(), band = filter(1), pop = slide(240, 520, 0.02); return finish(make(0.42, (t) => low(random() * 2 - 1, 700) * fall(t, 0.03) * 1.4 + band(random() * 2 - 1, 380 + 1500 * smoothly((t - 0.12) / 0.2), 3.5) * Math.min(1, Math.max(0, t - 0.1) / 0.05) * fall(Math.max(0, t - 0.24), 0.03) * 0.9 + (t > 0.27 ? pop(t - 0.27) * fall(t - 0.27, 0.016) * 0.5 : 0)), 0.34, 0.006); },
  splash: () => { const random = rng(19), band = filter(1); return finish(make(0.4, (t) => band(random() * 2 - 1, 700 + 900 * Math.sin(t * 60) ** 2, 1.4) * Math.min(1, t / 0.03) * fall(t, 0.08)), 0.35, 0.006); },
  fallen: () => finish(make(2.4, (t) => [146.8, 174.6, 220].reduce((x, hertz, i) => x + Math.sin(TAU * hertz * (1 - 0.03 * t) * t) * fall(Math.max(0, t - i * 0.18), 0.5) * Math.min(1, Math.max(0, t - i * 0.18) / 0.02), 0) / 3), 0.5, 0.01, 0.3),
  // Eating, drinking and what you hold. A move in data/foods.json is heard by its name.
  knock: () => { const random = rng(31), low = filter(), tone = slide(420, 235, 0.012), over = slide(980, 720, 0.01); return finish(make(0.2, (t) => tone(t) * fall(t, 0.022) + 0.4 * over(t) * fall(t, 0.009) + low(random() * 2 - 1, 1800) * fall(t, 0.006)), 0.6, 0.0008); },
  split: () => { const random = rng(32), band = filter(1), wet = filter(1), tone = slide(360, 150, 0.02); return finish(make(0.42, (t) => band(random() * 2 - 1, 2300, 1.3) * (fall(t, 0.012) + 0.8 * fall(Math.abs(t - 0.035), 0.007) + 0.5 * fall(Math.abs(t - 0.07), 0.006)) * 1.6 + tone(t) * fall(t, 0.03) * 0.8 + wet(random() * 2 - 1, 900 + 500 * Math.sin(t * 70), 2) * 0.5 * Math.min(1, t / 0.05) * fall(t, 0.09)), 0.7, 0.0008); },
  scoop: () => { const random = rng(33), band = filter(1); return finish(make(0.34, (t) => { const u = t / 0.34; return band(random() * 2 - 1, 1300 + 1700 * u, 1.8) * Math.sin(Math.PI * u) ** 1.5 * (0.6 + 0.4 * Math.sin(TAU * 34 * t)); }), 0.3, 0.004); },
  sip: () => { const random = rng(34), band = filter(1); return finish(make(0.55, (t) => { const u = t / 0.55; return band(random() * 2 - 1, 700 + 1500 * u + 350 * Math.sin(TAU * 19 * t), 3) * Math.sin(Math.PI * Math.min(1, u * 1.05)) ** 0.8 * (0.55 + 0.45 * Math.sin(TAU * 23 * t) ** 2); }), 0.4, 0.006); },
  gulp: () => { const one = slide(330, 130, 0.035), two = slide(250, 105, 0.04); return finish(make(0.34, (t) => one(t) * Math.min(1, t / 0.01) * fall(t, 0.035) + (t > 0.15 ? 0.8 * two(t - 0.15) * Math.min(1, (t - 0.15) / 0.012) * fall(t - 0.15, 0.04) : 0)), 0.5, 0.004); },
  chop: () => { const random = rng(35), band = filter(1), tone = slide(560, 330, 0.01); return finish(make(0.16, (t) => band(random() * 2 - 1, 3000, 1.1) * fall(t, 0.008) * 1.5 + tone(t) * fall(t, 0.014)), 0.45, 0.0008); },
  // Eating sea grapes: a bead bursts, then its juice. Star kelp: wet leather rolled up, and a crisp, salty bite.
  pop: () => { const random = rng(45), band = filter(1), tone = slide(420, 980, 0.018); return finish(make(0.3, (t) => tone(t) * fall(t, 0.016) + 0.9 * band(random() * 2 - 1, 2600 + 900 * Math.sin(t * 60), 1.6) * (fall(t, 0.008) + 0.5 * fall(Math.abs(t - 0.07), 0.02) + 0.35 * fall(Math.abs(t - 0.15), 0.025))), 0.42, 0.002); },
  // A fig pulled apart by hand: its skin gives way in small steps, and it is wet inside. A bite into soft fruit.
  tear: () => { const random = rng(48), band = filter(1), wet = filter(1), snaps = Array.from({ length: 11 }, (_, i) => 0.02 + i * 0.021 + 0.012 * random()); return finish(make(0.46, (t) => { let e = 0; for (const at of snaps) if (t > at) e += fall(t - at, 0.007); return band(random() * 2 - 1, 1500 + 2600 * t, 1.2) * e * 0.9 + wet(random() * 2 - 1, 760 + 420 * Math.sin(t * 58), 2.2) * 0.8 * (t < 0.2 ? 0 : fall(t - 0.2, 0.07) * Math.min(1, (t - 0.2) / 0.02)); }), 0.46, 0.004); },
  bite: () => { const random = rng(49), band = filter(1), low = filter(1); return finish(make(0.3, (t) => band(random() * 2 - 1, 1900 - 1500 * t, 1.4) * (fall(Math.abs(t - 0.03), 0.012) + 0.7 * fall(Math.abs(t - 0.13), 0.022)) + 0.7 * low(random() * 2 - 1, 640, 1.6) * fall(Math.abs(t - 0.06), 0.03)), 0.42, 0.003); },
  roll: () => { const random = rng(46), band = filter(1), low = filter(); return finish(make(0.6, (t) => { const u = t / 0.6, squeak = 0.5 + 0.5 * Math.sin(TAU * (9 + 5 * u) * t); return band(random() * 2 - 1, 620 + 900 * squeak, 2.4) * Math.sin(Math.PI * u) * squeak + 0.6 * low(random() * 2 - 1, 500) * Math.sin(Math.PI * u) ** 2; }), 0.4, 0.02, 0.08); },
  // The voice coil: a kind voice from a very small speaker says three words, twice, the second time more softly.
  murmur: () => {
    const random = rng(508), hollows = [filter(1), filter(1), filter(1)], hiss = filter(2), box = filter(2), top = filter();
    // When, how loud, three hollows of the mouth in hertz, and how much of it hisses.
    const words = [[0, 0, 600, 900, 2500, 0], [0.05, 1, 620, 920, 2500, 0], [0.2, 1, 560, 860, 2500, 0], [0.29, 0.7, 380, 1050, 2600, 0], [0.38, 0.8, 410, 1950, 2600, 0], [0.47, 0.7, 380, 1800, 2600, 0.1], [0.53, 0.35, 300, 1600, 2600, 1], [0.62, 0.3, 300, 1200, 2400, 0.6],
      [0.68, 0.6, 310, 680, 2300, 0], [0.78, 1, 540, 1650, 2500, 0], [0.92, 0.95, 580, 1700, 2500, 0], [1.05, 0.7, 440, 1050, 2600, 0], [1.25, 0.4, 390, 900, 2600, 0], [1.42, 0, 380, 880, 2600, 0]];
    let phase = 0;
    return finish(make(3, (t) => {
      const again = t > 1.5, u = again ? t - 1.5 : t, i = words.findIndex(([when]) => when > u), [a, b] = i < 1 ? [words.at(-1), words.at(-1)] : [words[i - 1], words[i]], k = b[0] > a[0] ? smoothly((u - a[0]) / (b[0] - a[0])) : 1, [, loud, one, two, three, soft] = a.map((x, n) => mix(x, b[n], k));
      phase += (205 - 22 * u + 14 * Math.sin(Math.PI * Math.min(1, u / 0.5)) + 16 * Math.exp(-(((u - 0.82) / 0.1) ** 2)) + 2.5 * Math.sin(TAU * 5.2 * t) - (again ? 9 : 0)) / RATE;
      const buzz = (1 - 2 * (phase % 1)) * (1 - 0.7 * soft) + (random() * 2 - 1) * 0.16, x = hollows[0](buzz, one, 5) + hollows[1](buzz, two, 7) * 0.7 + hollows[2](buzz, three, 7) * 0.25 + hiss(random() * 2 - 1, 4300) * soft * 0.3;
      return Math.tanh(top(box(x, 420, 0.8), 3300, 0.8) * 2.2) * loud * (again ? 0.6 : 1) + (random() * 2 - 1) * 0.008;
    }), 0.4, 0.01, 0.1);
  },
  // A tube of light that flickers.
  fizz: () => { const random = rng(509), band = filter(1); let phase = 0; return finish(make(0.3, (t) => { phase += 100 / RATE; const buzz = Math.sign(Math.sin(phase * TAU)) * (0.5 + 0.5 * random()); return band(buzz + (random() * 2 - 1) * 0.6, 3100, 1.4) * (fall(t, 0.03) + 0.7 * fall(Math.abs(t - 0.09), 0.012) + 0.4 * fall(Math.abs(t - 0.17), 0.02)) + 0.9 * (random() * 2 - 1) * fall(t, 0.0018); }), 0.25, 0.0008); },
  // The marsh: a root pulled out of the mud, spores blown off a cap, a bite of something soft and dense, a reed that snaps, its leaves
  // peeled down, and its crisp heart.
  pull: () => { const random = rng(501), low = filter(), band = filter(1), pop = slide(170, 560, 0.03); return finish(make(0.75, (t) => { const strain = Math.min(1, t / 0.3) * (t < 0.34 ? 1 : fall(t - 0.34, 0.03)); return band(random() * 2 - 1, 300 + 900 * t, 3) * strain * (0.6 + 0.4 * Math.sin(TAU * 21 * t)) + low(random() * 2 - 1, 500) * strain * 0.8 + (t > 0.34 ? pop(t - 0.34) * fall(t - 0.34, 0.03) * 0.9 + band(random() * 2 - 1, 1200, 2) * fall(t - 0.34, 0.07) * 0.6 : 0); }), 0.5, 0.01); },
  puff: () => { const random = rng(502), low = filter(), band = filter(1); return finish(make(0.7, (t) => (low(random() * 2 - 1, 1500 - 900 * t) + 0.5 * band(random() * 2 - 1, 900, 1.2)) * Math.min(1, t / 0.05) * fall(Math.max(0, t - 0.1), 0.13)), 0.32, 0.02); },
  nibble: () => { const random = rng(503), low = filter(1), high = filter(1); return finish(make(0.34, (t) => { let e = 0; for (const [at, much] of [[0.02, 1], [0.11, 0.6], [0.19, 0.4]]) if (t > at) e += much * fall(t - at, 0.02); return low(random() * 2 - 1, 700, 1.3) * e + 0.35 * high(random() * 2 - 1, 2200, 2.5) * e * (0.5 + 0.5 * Math.sin(TAU * 60 * t)); }), 0.42, 0.004); },
  snaps: () => { const random = rng(504), band = filter(1), tone = slide(1300, 700, 0.008); return finish(make(0.26, (t) => band(random() * 2 - 1, 2600, 1) * (fall(t, 0.006) + 0.6 * fall(Math.abs(t - 0.05), 0.005) + 0.35 * fall(Math.abs(t - 0.09), 0.01)) * 1.5 + tone(t) * fall(t, 0.012) * 0.7), 0.5, 0.0008); },
  peel: () => { const random = rng(505), band = filter(1), high = filter(1); return finish(make(0.5, (t) => { const u = t / 0.5; return band(random() * 2 - 1, 1200 + 2400 * u, 2) * Math.sin(Math.PI * u) * (0.55 + 0.45 * Math.sin(TAU * (30 + 30 * u) * t)) + 0.4 * high(random() * 2 - 1, 4600, 1.4) * fall(Math.abs(t - 0.36), 0.03); }), 0.4, 0.01); },
  crunch: () => { const random = rng(506), high = filter(1), low = filter(1), tone = slide(620, 300, 0.012); return finish(make(0.4, (t) => { let e = 0; for (const [at, much] of [[0.01, 1.2], [0.03, 0.8], [0.06, 0.9], [0.1, 0.5], [0.19, 0.7], [0.22, 0.6], [0.3, 0.35]]) if (t > at) e += much * fall(t - at, 0.006); return high(random() * 2 - 1, 3000, 0.9) * e + 0.5 * low(random() * 2 - 1, 1500, 1.4) * e + tone(t) * fall(t, 0.014) * 0.6; }), 0.44, 0.002); },
  // Tough: a blow lands on something like hard wood. Quenched: one clear drop. Drowsy: a yawn.
  sturdy: () => { const random = rng(507), low = filter(), tone = slide(150, 84, 0.03), over = slide(420, 300, 0.02); return finish(make(0.6, (t) => tone(t) * fall(t, 0.09) * 1.2 + over(t) * fall(t, 0.035) * 0.6 + low(random() * 2 - 1, 1500) * fall(t, 0.012)), 0.75, 0.001); },
  drip: () => { const tone = slide(900, 1750, 0.03); return finish(make(0.5, (t) => tone(t) * Math.min(1, t / 0.004) * fall(t, 0.045) + (t > 0.13 ? 0.35 * Math.sin(TAU * 1420 * (t - 0.13)) * fall(t - 0.13, 0.05) : 0)), 0.2, 0.002, 0.25); },
  yawn: voice({ seconds: 1.7, pitch: (u) => 150 + 70 * Math.sin(Math.PI * Math.min(1, u * 1.5)) - 60 * u, hollow: (u) => [420 + 420 * Math.sin(Math.PI * u), 1100], rough: 0.1, breath: 1.1, shape: swell(0.3, 0.6), loud: 0.32 }),
  chew: () => { const random = rng(47), high = filter(1), low = filter(1); return finish(make(0.42, (t) => { let e = 0; for (const [at, much] of [[0.02, 1], [0.055, 0.6], [0.1, 0.8], [0.2, 0.7], [0.235, 0.5], [0.3, 0.35]]) if (t > at) e += much * fall(t - at, 0.009); return high(random() * 2 - 1, 3400, 1.1) * e + 0.7 * low(random() * 2 - 1, 900, 1.2) * e; }), 0.42, 0.003); },
  // A food begins to work, and stops: two glassy notes up, and one soft one down.
  // An answer that only counted with the help of what you ate: a glass that is struck.
  sharp: () => finish(make(1.1, (t) => [[2637, 1, 0.24], [3951, 0.55, 0.16], [5274, 0.3, 0.1]].reduce((sum, [hertz, loud, long]) => sum + Math.sin(TAU * hertz * t) * loud * fall(t, long), 0)), 0.2, 0.002),
  effect: () => finish(make(1.5, (t) => [[587, 0], [880, 0.11], [1319, 0.22]].reduce((sum, [hertz, at]) => sum + (t > at ? Math.sin(TAU * hertz * t) * fall(t - at, 0.2) + 0.3 * Math.sin(TAU * hertz * 2.01 * t) * fall(t - at, 0.09) : 0), 0)), 0.3, 0.004, 0.2),
  faded: () => finish(make(1.1, (t) => Math.sin(TAU * (880 - 293 * Math.min(1, t / 0.5)) * t) * fall(t, 0.2) * Math.min(1, t / 0.03)), 0.18, 0.01, 0.2),
  munch: () => { const random = rng(36), band = filter(1); return finish(make(0.4, (t) => band(random() * 2 - 1, 1150 + 700 * random(), 1.2) * (fall(Math.abs(t - 0.04), 0.012) + 0.7 * fall(Math.abs(t - 0.11), 0.01) + 0.9 * fall(Math.abs(t - 0.21), 0.014) + 0.5 * fall(Math.abs(t - 0.29), 0.01))), 0.4, 0.004); },
  pick: () => { const random = rng(37), high = filter(1); return finish(make(0.3, (t) => high(random() * 2 - 1, 2600 + 900 * Math.sin(t * 40), 0.9) * (0.4 * Math.sin(Math.PI * Math.min(1, t / 0.13)) + 1.3 * fall(Math.abs(t - 0.14), 0.007) + 0.35 * (t > 0.14 ? fall(t - 0.14, 0.04) : 0))), 0.4, 0.006); },
  thud: () => { const random = rng(38), low = filter(), tone = slide(130, 66, 0.02); return finish(make(0.24, (t) => tone(t) * fall(t, 0.04) + low(random() * 2 - 1, 900) * fall(t, 0.02) * 1.3), 0.45); },
  // The knife against the trunk of a palm: a deep knock that runs up the hollow trunk, then its leaves.
  whack: () => { const random = rng(40), low = filter(), high = filter(1), tone = slide(240, 118, 0.016); return finish(make(1.1, (t) => tone(t) * fall(t, 0.05) * 1.1 + 0.5 * Math.sin(TAU * 176 * t) * fall(t, 0.09) + low(random() * 2 - 1, 2400) * fall(t, 0.007) * 1.5 + high(random() * 2 - 1, 3000 + 900 * Math.sin(t * 37), 0.8) * 0.34 * (t < 0.06 ? 0 : Math.min(1, (t - 0.06) / 0.09) * fall(t - 0.06, 0.2) * (0.6 + 0.4 * Math.sin(TAU * 7 * t) ** 2))), 0.75, 0.001, 0.2); },
  breath: () => { const random = rng(39), band = filter(1), low = filter(); return finish(make(1.1, (t) => { const u = t / 1.1; return low(band(random() * 2 - 1, 620 + 380 * Math.sin(Math.PI * u), 0.9), 2200) * Math.sin(Math.PI * Math.min(1, u * 1.4)) ** 1.6 * (u < 0.72 ? 1 : (1 - u) / 0.28); }), 0.35, 0.01, 0.08); },
  // The quest: the knife on leather, stone that moves, and light in a letter.
  scratch: () => { const random = rng(41), band = filter(1); return finish(make(0.42, (t) => { const u = t / 0.42; return band(random() * 2 - 1, 2100 + 1500 * Math.sin(Math.PI * u) + 500 * Math.sin(TAU * 27 * t), 1.5) * Math.sin(Math.PI * u) ** 0.8 * (0.7 + 0.3 * Math.sin(TAU * 41 * t)); }), 0.34, 0.01, 0.06); },
  rustle: () => { const random = rng(42), band = filter(1); return finish(make(0.4, (t) => band(random() * 2 - 1, 900 + 700 * Math.sin(t * 31), 0.8) * (fall(Math.abs(t - 0.07), 0.03) + 0.8 * fall(Math.abs(t - 0.22), 0.04))), 0.34, 0.01, 0.08); },
  wakes: () => { const random = rng(43), band = filter(1); return finish(make(2.2, (t) => { const u = t / 2.2; return (Math.sin(TAU * 146.8 * t) + 0.6 * Math.sin(TAU * 220.3 * t) + 0.35 * Math.sin(TAU * 293.9 * t) * u) * 0.5 * Math.min(1, t / 0.7) * (1 - u) ** 1.2 + band(random() * 2 - 1, 500 + 1800 * u, 2) * 0.35 * Math.sin(Math.PI * u) ** 2; }), 0.5, 0.05, 0.3); },
  letter: () => finish(make(2.6, (t) => [293.7, 440, 587.3, 880].reduce((x, hertz, i) => { const s = t - i * 0.11; return s < 0 ? x : x + (Math.sin(TAU * hertz * s) + 0.3 * Math.sin(TAU * hertz * 2.76 * s) * fall(s, 0.08)) * fall(s, 0.42) / (1 + i * 0.35) * Math.min(1, s / 0.004); }, 0) + Math.sin(TAU * 73.4 * t) * 0.8 * fall(t, 0.25)), 0.62, 0.002, 0.3),
  grind: () => { const random = rng(44), low = filter(), band = filter(1); let shake = 0; return finish(make(3.2, (t) => { const u = t / 3.2; shake = shake * 0.996 + (random() - 0.5) * 0.09; return (low(random() * 2 - 1, 170 + 120 * Math.abs(shake) * 4) * 2 + band(random() * 2 - 1, 640 + 400 * shake, 1.4) * 0.5 * (0.5 + 0.5 * Math.sin(TAU * 17 * t + shake * 9)) + 0.3 * Math.sin(TAU * 43 * t)) * Math.min(1, t / 0.25) * Math.min(1, (1 - u) / 0.12); }), 0.75, 0.02, 0.1); },
  settles: drum({ from: 82, to: 38, bend: 0.04, half: 0.2, skin: 0.8, seconds: 0.9, loud: 0.85 }),
  carves: () => { const random = rng(45), band = filter(1), taps = Array.from({ length: 13 }, (_, i) => 0.1 + i * 0.24 + 0.05 * random()); return finish(make(3.3, (t) => { let e = 0; for (const at of taps) { const s = t - at; if (s > 0 && s < 0.2) e += fall(s, 0.012); } return band(random() * 2 - 1, 2700, 2.4) * e + 0.12 * band(random() * 2 - 1, 1500, 0.7) * Math.sin(Math.PI * t / 3.3); }), 0.42, 0.01, 0.2); },
  gave: () => { const bowl = [392, 1043, 1790], random = rng(46), low = filter(); return finish(make(1.9, (t) => bowl.reduce((x, hertz, i) => x + Math.sin(TAU * hertz * t) * fall(t, 0.34 / (1 + i)) / (1 + i), 0) + low(random() * 2 - 1, 700) * fall(t, 0.02) * 1.6), 0.5, 0.002, 0.2); },
  clink: metal([[2637, 1, 1], [4186, 0.7, 0.7], [5588, 0.5, 0.5], [1318, 0.3, 1.2]], 0.09, 0.4, 0.7, 0.42),
  clunk: metal([[196, 1, 1], [311, 0.7, 0.7], [523, 0.4, 0.4]], 0.05, 0.6, 0.4, 0.6),
  locks: () => { const random = rng(47), high = filter(1), clicks = [0.32, 0.5, 0.68, 0.86]; return finish(make(1.6, (t) => { let e = 0; for (const at of clicks) { const s = t - at; if (s > 0) e += fall(s, 0.008); } const end = t - 1.02; return high(random() * 2 - 1, 3100, 2) * e * 0.8 + high(random() * 2 - 1, 1500, 1) * 0.22 * (t < 1 ? Math.sin(Math.PI * t) : 0) + (end > 0 ? (Math.sin(TAU * 98 * end) + 0.7 * Math.sin(TAU * 247 * end) + 0.4 * Math.sin(TAU * 466 * end)) * fall(end, 0.09) * 1.4 : 0); }), 0.7, 0.004, 0.1); },
  hums: () => { const random = rng(48), low = filter(); return finish(make(5.5, (t) => { const u = t / 5.5, up = Math.min(1, t / 3.4); return ([55, 110, 164.8, 220, 329.6].reduce((x, hertz, i) => x + Math.sin(TAU * hertz * (0.86 + 0.14 * Math.min(1, up * 1.15)) * t) * Math.min(1, Math.max(0, up * 5 - i * 0.8)) / (1 + i * 0.6), 0) + low(random() * 2 - 1, 300) * 0.5) * Math.min(1, t / 0.3) * Math.min(1, (1 - u) / 0.3); }), 0.6, 0.02, 0.4); },
  tap: () => { const random = rng(49), band = filter(1), tone = slide(190, 120, 0.01); return finish(make(0.32, (t) => tone(t) * fall(t, 0.018) + band(random() * 2 - 1, 1900, 1.2) * fall(t, 0.009) + 0.2 * band(random() * 2 - 1, 900, 1) * fall(Math.abs(t - 0.13), 0.035)), 0.3, 0.001); },
  // The toad: a throat that rolls, a tongue that whips out and smacks back, a mouth that shuts, and something heavy that dives.
  croak: () => { const random = rng(23), one = filter(1), two = filter(1); return finish(make(0.85, (t) => { const beat = 21 + 5 * t, u = (t * beat) % 1, open = Math.sin(Math.PI * Math.min(1, t / 0.85)) ** 0.6, puls = Math.exp(-u * 5) * Math.min(1, u / 0.05); return (one(random() * 2 - 1, 330 + 90 * t, 6) * 1.6 + two(random() * 2 - 1, 820, 5) * 0.7 + Math.sin(TAU * 96 * t) * 0.35) * puls * open; }), 0.6, 0.02, 0.05); },
  thwip: () => { const random = rng(24), band = filter(1), wet = filter(1), tone = slide(900, 240, 0.03); return finish(make(0.34, (t) => band(random() * 2 - 1, 5200 - 9000 * t, 1.8) * Math.min(1, t / 0.008) * fall(t, 0.03) * 1.2 + tone(t) * fall(t, 0.02) * 0.4 + (t > 0.05 ? wet(random() * 2 - 1, 1100, 2.6) * fall(t - 0.05, 0.02) * 1.6 : 0)), 0.7, 0.001); },
  snap: () => { const random = rng(25), low = filter(), tone = slide(210, 70, 0.02); return finish(make(0.3, (t) => tone(t) * fall(t, 0.05) * 1.2 + low(random() * 2 - 1, 1500) * fall(t, 0.012) * 1.8), 0.8, 0.001); },
  plunge: () => { const random = rng(26), band = filter(1), low = filter(), pop = slide(150, 420, 0.05); return finish(make(1.1, (t) => band(random() * 2 - 1, 500 + 1500 * fall(t, 0.09) + 200 * Math.sin(t * 47), 0.9) * Math.min(1, t / 0.012) * fall(t, 0.17) * 1.5 + low(random() * 2 - 1, 260) * fall(t, 0.09) * 2.2 + (t > 0.16 ? pop(t - 0.16) * fall(t - 0.16, 0.04) * 0.5 : 0)), 0.8, 0.003, 0.1); },
  bubble: () => { const pops = [[0, 420], [0.09, 560], [0.21, 480], [0.28, 690]]; return finish(make(0.44, (t) => pops.reduce((sum, [at, hertz]) => { const s = t - at; return s < 0 ? sum : sum + Math.sin(TAU * (hertz + 2600 * s) * s) * Math.min(1, s / 0.004) * fall(s, 0.022); }, 0)), 0.3, 0.003); },
  // The crane: a call like a cracked trumpet, a beak that claps shut, one that strikes, wings that beat, a gust of them, and a soft voice.
  trumpet: () => { const random = rng(27), one = filter(1), two = filter(1), three = filter(1); let phase = 0; return finish(make(1.05, (t) => {
    const u = t / 1.05, roll = 0.5 + 0.5 * Math.sin(TAU * 27 * t), hertz = 560 + 190 * smoothly(t / 0.09) - 90 * smoothly((t - 0.55) / 0.5) + 34 * roll; phase += hertz * (1 + (random() - 0.5) * 0.03) / RATE;
    const buzz = 1 - 2 * (phase % 1); return (one(buzz, 1250, 4) + two(buzz, 2450, 5) * 0.8 + three(random() * 2 - 1, 1900, 2) * 0.12) * (0.45 + 0.55 * roll) * Math.min(1, t / 0.02) * Math.min(1, (1 - u) / 0.35); }), 0.75, 0.004, 0.06); },
  squawk: voice({ seconds: 0.36, pitch: (u) => 520 + 260 * Math.sin(Math.PI * Math.min(1, u * 1.4)), hollow: (u) => [1350 - 300 * u, 2600], rough: 1, breath: 0.35, shape: swell(0.05, 0.5), loud: 0.6 }),
  coo: voice({ seconds: 0.8, pitch: (u) => 330 + 40 * Math.sin(u * 9) - 60 * u, hollow: () => [620, 1300], rough: 0.6, breath: 0.2, shape: swell(0.2, 0.6), loud: 0.4 }),
  clack: () => { const random = rng(28), band = filter(1), ring = filter(1); return finish(make(0.34, (t) => { let e = 0; for (const [at, much] of [[0, 1], [0.055, 0.8], [0.11, 0.9], [0.165, 0.6]]) { const s = t - at; if (s >= 0) e += much * fall(s, 0.006); } const x = random() * 2 - 1; return (band(x, 2300, 3) + ring(x, 1150, 5) * 0.7) * e; }), 0.55, 0.001); },
  peck: () => { const random = rng(29), band = filter(1), rush = filter(1), tone = slide(620, 230, 0.012); return finish(make(0.26, (t) => rush(random() * 2 - 1, 2600 + 9000 * t, 1.5) * Math.min(1, t / 0.03) * fall(Math.max(0, t - 0.03), 0.012) * 0.9 + (t > 0.045 ? tone(t - 0.045) * fall(t - 0.045, 0.018) * 1.2 + band(random() * 2 - 1, 2100, 2) * fall(t - 0.045, 0.01) : 0)), 0.75, 0.001); },
  flap: () => { const random = rng(30), low = filter(), band = filter(1); return finish(make(0.42, (t) => { const u = t / 0.42, x = random() * 2 - 1; return (low(x, 420) * 1.6 + band(x, 1300 - 900 * u, 0.9) * 0.5) * Math.sin(Math.PI * Math.min(1, u * 1.15)) ** 2 * (1 + 0.35 * Math.sin(TAU * 38 * t)); }), 0.45, 0.01, 0.06); },
  gust: () => { const random = rng(31), low = filter(), band = filter(1); return finish(make(0.8, (t) => { const u = t / 0.8, x = random() * 2 - 1, two = Math.sin(Math.PI * Math.min(1, t / 0.24)) + (t > 0.2 ? 0.8 * Math.max(0, Math.sin(Math.PI * Math.min(1, (t - 0.2) / 0.36))) : 0); return (low(x, 520) * 1.8 + band(x, 1700 - 1200 * u, 0.8) * 0.7) * two; }), 0.8, 0.006, 0.12); },
  // The boar.
  growl: voice({ seconds: 0.95, pitch: (u) => 74 + 16 * Math.sin(u * 3), hollow: (u) => [420 + 160 * u, 1150], rough: 0.8, breath: 0.35, shape: swell(0.16, 0.45), loud: 0.7 }),
  roar: voice({ seconds: 1.15, pitch: (u) => 118 + 90 * Math.sin(Math.PI * Math.min(1, u * 1.5)) ** 2, hollow: (u) => [520 + 420 * Math.sin(Math.PI * u), 1700], rough: 1, breath: 0.6, shape: swell(0.07, 0.5), loud: 0.9 }),
  snort: () => { const random = rng(22), band = filter(1); return finish(make(0.3, (t) => band(random() * 2 - 1, 620 + 500 * fall(t, 0.05), 1.8) * (Math.min(1, t / 0.02) * fall(t, 0.06)) * (1 + 0.5 * Math.sin(TAU * 46 * t))), 0.5, 0.004); },
  squeal: voice({ seconds: 0.5, pitch: (u) => 520 + 260 * Math.sin(Math.PI * Math.min(1, u * 1.7)) - 180 * u, hollow: (u) => [1100 + 500 * u, 2700], rough: 0.5, breath: 0.25, shape: swell(0.05, 0.6), loud: 0.55 }),
  sigh: voice({ seconds: 1.3, pitch: (u) => 168 - 74 * u, hollow: (u) => [520 - 180 * u, 1050], rough: 0.35, breath: 0.8, shape: swell(0.2, 0.7), loud: 0.4 }),
  // Around you: loops without a seam.
  sea: () => loop(9, 24, (random, low) => { const deep = filter(); return (t, u) => { const wave = 0.32 + 0.68 * (0.5 - 0.5 * Math.cos(TAU * u * 2)) ** 1.7; return low(random() * 2 - 1, 380 + 1500 * wave) * wave + deep(random() * 2 - 1, 160) * 0.8; }; }, 0.5),
  leaves: () => loop(7, 25, (random) => { const band = filter(1); return (t, u) => band(random() * 2 - 1, 1500 + 900 * Math.sin(TAU * u) + 400 * Math.sin(TAU * u * 3), 0.7) * (0.55 + 0.3 * Math.sin(TAU * u * 2 + 1) + 0.15 * Math.sin(TAU * u * 5)); }, 0.32),
  hollow: () => loop(7, 26, (random, low) => { const band = filter(1); return (t, u) => low(random() * 2 - 1, 190 + 90 * Math.sin(TAU * u)) + band(random() * 2 - 1, 420 + 160 * Math.sin(TAU * u * 2), 3) * 0.35 * (0.6 + 0.4 * Math.sin(TAU * u * 3)); }, 0.5),
  bird: () => { let phase = 0; return finish(make(0.62, (t) => { const k = Math.floor(t / 0.16), u = (t % 0.16) / 0.16; phase += (2500 + 420 * [0, 2, 1, 3][Math.min(3, k)] * 0.5 + 700 * Math.sin(Math.PI * u)) / RATE; return Math.sin(phase * TAU) * Math.sin(Math.PI * Math.min(1, u * 1.35)) ** 2 * clamp(1 - t / 0.7); }), 0.22, 0.01); },
};

// The end is blended into the beginning, so it can repeat forever.
function loop(seconds, seed, build, loud) {
  const random = rng(seed), at = build(random, filter()), n = seconds * RATE, over = Math.round(0.6 * RATE), long = new Float32Array(n + over), out = new Float32Array(n);
  for (let i = 0; i < long.length; i++) long[i] = at(i / RATE, (i / n) % 1);
  let top = 1e-6;
  for (let i = 0; i < n; i++) { const t = i / over; out[i] = i < over ? long[i] * Math.sin(t * Math.PI / 2) + long[n + i] * Math.cos(t * Math.PI / 2) : long[i]; top = Math.max(top, Math.abs(out[i])); }
  for (let i = 0; i < n; i++) out[i] *= loud / top;
  return out;
}
export const LOOPS = ['sea', 'leaves', 'hollow']; // hollow is the air inside the temple
