// The music of a fight, as rules: what to play on each half beat. It has no tempo of its own. The fight's beat sets it,
// so the same tune gets faster with a faster animal, and every strike lands on it.
// Steps are half beats since the fight's grid began. Pitches are in half tones above the plucked string's own.
const SCALE = [0, 3, 5, 7, 10, 12, 15, 17];
const RIFF = [0, null, 3, null, 4, 3, null, 1, 0, null, 2, null, 3, null, 1, null], HIGH = [5, null, 4, 5, null, 6, null, 4, 5, null, 7, null, 6, null, 4, null], BASS = [0, null, null, 0, null, null, 3, null, 0, null, null, 0, null, 4, null, null];

export function tune(step, phase) {
  const i = ((step % 16) + 16) % 16, on = i % 2 === 0, notes = [];
  const add = (sound, loud, pitch = 0) => notes.push({ sound, loud, pitch });
  if (phase === 'yield' || phase === 'beaten' || phase === 'turn') return notes; // it holds its breath, and so does the music
  if (phase === 'dive') { if (i % 4 === 0) add('thump', 0.6); if (i % 8 === 4) add('bass', 0.6, 1); if (i % 4 === 2) add('wood', 0.18, -7); return notes; } // only a pulse while you watch the water
  if (phase === 'soar') { if (i % 4 === 0) add('thump', 0.6); if (!on) add('shaker', 0.35); if (HIGH[i] !== null && i % 8 < 4) add('pluck', 0.4, SCALE[HIGH[i]]); return notes; } // light, while it is in the air
  if (on) add('wood', i % 8 === 0 ? 0.5 : 0.3); else add('shaker', 0.5);
  if (i % 4 === 0) add('thump', phase === 'pattern' ? 0.55 : 0.75);
  if (BASS[i] !== null) add('bass', 0.7, [0, 0, 0, 3, 5][BASS[i]]);
  // While it attacks, the tune makes room for the drum and the rattle. While it is open, it lifts.
  const line = phase === 'open' || phase === 'stun' ? HIGH : phase === 'pattern' ? null : RIFF;
  if (line && line[i] !== null) add('pluck', line === HIGH ? 0.75 : 0.6, SCALE[line[i]]);
  return notes;
}
