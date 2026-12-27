// What is carved in the door of the temple, from top to bottom: a line of writing, a slot for each totem's letter with its
// notches, the map of the island with an X for each totem, and a second line. Everything is in metres from the middle of the
// carving, x to the right and y up. No drawing in here: carvings.js draws it, and the knife follows the letters.
import { timed } from './chart.js';
import { GLYPHS } from './glyphs.js';

export const CARVED = { wide: 2.24, tall: 2.66 }, MAP = { y: -0.2, r: 0.5 };
const SLOT = { y: 0.7, wide: 0.38, tall: 0.42, gap: 0.48 };
// Where the lines of writing go: the middle of each, and how high its letters are at most.
export const WRITING = { wants: [[1.1, 0.2]], where: [[-0.92, 0.17], [-1.13, 0.17]] };

// chart: from chart.js. totems: those of the island, with their notch and letter.
export function doorPlan(chart, totems) {
  const count = totems.length, k = MAP.r / chart.land.r, across = (notch) => (notch - (count + 1) / 2) * SLOT.gap;
  const slots = Array.from({ length: count }, (_, i) => ({ notch: i + 1, x: across(i + 1), y: SLOT.y, wide: SLOT.wide, tall: SLOT.tall }));
  return {
    slots,
    // One to four notches under each slot, as on the totems.
    marks: slots.flatMap(({ notch, x, y, tall }) => Array.from({ length: notch }, (_, i) => { const at = x + (i - (notch - 1) / 2) * 0.05; return [[at, y - tall / 2 - 0.045], [at, y - tall / 2 - 0.115]]; })),
    map: chart.carving.map(({ what, points, wide }) => ({ what, wide: wide * k * 0.9, points: points.map(([x, y]) => [x * k, (y - chart.land.y) * k + MAP.y]) })),
    // The strokes of a letter in its slot, each with the times between which the knife cuts it (see chart.js).
    letter: (notch) => timed((GLYPHS[totems.find((one) => one.notch === notch)?.letter] ?? []).map((line) => line.map(([x, y]) => [across(notch) + (x - 0.5) * SLOT.wide * 0.68, SLOT.y + (y - 0.5) * SLOT.tall * 0.72])).map((points) => ({ points, share: 1 })), 6),
  };
}
