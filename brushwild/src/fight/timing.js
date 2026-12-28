// How early or late an answer may be. The numbers are in tuning.json, in milliseconds. Part of each window lies after
// the strike, because hands and screens are a little late. Times here are in seconds, and before the strike is negative.
// sharp: how much wider they are with the effect of some foods. plain is then what they would be without it.
export function windows(timing, { touch = false, relaxed = false, sharp = 1 } = {}) {
  const wide = (touch ? timing.touch : 1) * (relaxed ? timing.relaxed : 1) * sharp / 1000;
  const split = (ms, after) => [-ms * (1 - after) * wide, ms * after * wide];
  const make = ({ perfect, normal }) => ({ perfect: split(perfect, timing.perfectAfter), normal: split(normal, timing.normalAfter) });
  const parry = make(timing.parry), dodge = make(timing.dodge);
  return { parry, dodge, plain: sharp === 1 ? null : windows(timing, { touch, relaxed }), late: Math.max(parry.perfect[1], parry.normal[1], dodge.perfect[1], dodge.normal[1]) };
}

// What a press is worth that came `off` seconds after the strike.
export function judge({ perfect, normal }, off) {
  const inside = ([from, to]) => off >= from - 1e-6 && off <= to + 1e-6;
  return inside(perfect) ? 'perfect' : inside(normal) ? 'normal' : off < 0 ? 'early' : 'late';
}

// One answer in words, for the test pages.
export const describe = ({ ask, did, how, ms }) => (how === 'none' ? `${ask}: no answer` : `${did ?? ask}: ${how}${ms === null ? '' : `, ${Math.abs(ms)} ms ${ms < 0 ? 'early' : 'late'}`}`);
