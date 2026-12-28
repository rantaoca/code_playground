// Skin that only toads and their like have: warts, and feet with a web between the toes. build.js calls both.
import { mix } from '../lib/math.js';
import { KIND } from './skin.js';

// Lumps along the back, in pairs that are never quite alike. They are part of the flesh, so they show in the outline too.
// spots: { side, ahead: [from, to] of where they may sit, count: [fewest, most] on each side, r: [smallest, largest] }
export function growWarts({ side, ahead, count, r }, flesh, shape, index, random) {
  const list = [], n = Math.round(mix(...count, random())), far = 0.105;
  for (let tries = 0; tries < 400 && list.length < n * 2; tries++) {
    const t = random(), x = mix(...side, random()), p = shape.at('torso', [x, 1.2, mix(...ahead, t)]);
    // Fall onto the back from above.
    for (let i = 0; i < 40; i++) p[1] -= flesh.distance(p[0], p[1], p[2]) * 0.8;
    if (!(p[1] > 0.42) || list.some(({ a }) => Math.hypot(a[0] - p[0], a[1] - p[1], a[2] - p[2]) < far)) continue;
    const size = mix(...r, random() ** 1.5), trunk = [['chest', p[2] < -0.02], ['body', p[2] < 0.24], ['hips', true]].find(([, here]) => here)[0];
    for (const way of [1, -1]) {
      const c = [p[0] * way, p[1] - size * (way > 0 ? 0.25 : 0.35), p[2] + (way > 0 ? 0 : (random() - 0.5) * 0.05)];
      list.push({ a: c, b: [c[0], c[1] + 0.004, c[2]], ra: size, rb: size * 0.98, soft: 0.022, detail: 1, limb: false, bone: index.get(trunk) });
    }
  }
  return list;
}

// One foot: toes that spread from the heel with round tips, and a web between them.
// spec: { toes, long, turn: which way the foot points, outwards above 0, spread, r }
export function webbedFoot(tube, at, { toes, long, turn, spread, r, web }, { side, bone, k, level }) {
  const spot = (angle, far, y) => [at[0] + side * Math.sin(angle) * far * k, y, at[2] - Math.cos(angle) * far * k], up = [0, 1, 0], y = 0.03;
  tube([{ p: spot(turn, -0.05, y + 0.012), r: r * 1.1 * k, bone }, { p: spot(turn, long * 0.4, y - 0.006), r: long * 0.42 * Math.sin(spread) * k, bone }, { p: spot(turn, long * 0.74, 0.018), r: long * 0.72 * Math.sin(spread) * k, bone }], { up, flat: 0.12, colour: web, end: true });
  const n = level === 2 ? 3 : toes;
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1) * 2 - 1, angle = turn + f * spread, far = long * (1 - 0.22 * f * f);
    tube([{ p: spot(angle * 0.6 + turn * 0.4, -0.02, y + 0.02), r: r * k, bone }, { p: spot(angle, far * 0.55, y + 0.004), r: r * 0.72 * k, bone }, { p: spot(angle, far * 0.94, 0.03), r: r * 0.86 * k, bone }, { p: spot(angle, far * 1.06, 0.022), r: 0, bone }], { up, flat: 0.9, kind: KIND.tuft });
  }
}
