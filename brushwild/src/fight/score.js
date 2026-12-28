// Turns a pattern from an animal's file into moments on the game's clock, like a line of music. Everything in the file is
// counted in beats, so any pattern plays at any tempo:
//   pose    the move that opens it, and by which you can tell it from the others
//   from    only used by animals of its kind after you have won this many fights against them. Left out, from the first one on
//   beats   one entry for each thing asked of you:
//     at      when it lands. Any number: 2.5 is off the beat, and a long gap is a held beat
//     ask     parry, dodge, or still for a move that only pretends
//     move    the move from the animal's file, with how long its wind-up (wind), strike and recovery (after) take
//     run     how long before landing the body itself comes at you, if that is longer than the strike
//     warn    how long before landing the orange mark shows
//     harm    health it costs; stand  how far from you it winds up, in metres; commit  when it stops following you
//     reach   for a tongue: how far it strikes, in metres. The body stays where it is
//     out     with this one it leaps out of the water, if the pattern began in it
//     past    after a dodge it runs on past you for so many beats and turns around; sound  an instrument played as it lands
//   half    1 or 2: only used before or after the fight changes, see "half" in the animal's fight
//   dive    it dives first, and comes up in a pool near you. Where there is none, it does the same from land
//   soar    it flies up first, glides around you and lands near you, see "soar" in the animal's fight
//   open    from when, for how long and for how many hits it is open at the end
const COMMIT = 0.2, WARN = 0.9;

export function score(pattern, from, beat) {
  const when = (beats) => from + beats * beat;
  const notes = pattern.beats.map(({ at, wind = 1, strike = 0.16, run = strike, after = 0.6, warn = WARN, commit = COMMIT, ...note }, i) => ({
    ...note, i, beat: at, lands: when(at), winds: when(at - wind), runs: when(at - run), warns: when(at - warn), commits: when(at - commit), strike: strike * beat, after: after * beat, landed: false,
  }));
  const { at, for: long, hits } = pattern.open;
  return { from, beat, pose: pattern.pose, notes, opens: when(at), closes: when(at + long), hits, next: 0 };
}

// The beats of the grid that music and patterns share.
export const nextBeat = ({ from, beat }, clock) => from + Math.ceil((clock - from) / beat - 1e-6) * beat;
