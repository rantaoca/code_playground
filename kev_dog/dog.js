/* What Kev is told, and everything Jeff can do. No page elements in here. */

// Each reaction finishes a sentence that starts with "Jeff". Next to it is when a dog would do it, which helps Kev choose.
export const REACTIONS = {
  // Happy
  'wags his tail': 'happy about something nice',
  'wiggles his whole body with joy': 'thrilled, his owner is home',
  'licks your face': 'full of love',
  'licks your hand': 'thankful, being petted',
  'rolls over for a belly rub': 'told to roll over, or his belly is touched',
  'jumps up on you': 'overexcited to see his owner',
  'runs around in happy circles': 'very excited',
  'leans against you': 'enjoys being petted',
  'rests his head on your lap': 'his owner is sitting down',
  // Playful
  'bows down, ready to play': 'invited to play',
  'chases after it': 'something was thrown or runs away',
  'brings it back and drops it at your feet': 'told to fetch',
  'runs off with it and won’t give it back': 'being cheeky with a toy',
  'brings you his favorite toy': 'wants to play',
  'chases his own tail': 'bored',
  'digs a hole': 'outside in the dirt',
  // Hungry
  'gobbles up the food': 'was given food or a treat',
  'laps up some water': 'was given water',
  'begs with big puppy eyes': 'his owner is eating',
  'drools': 'smells food',
  // Obedient
  'sits down': 'told to sit',
  'lies down': 'told to lie down',
  'comes running to you': 'called by his owner',
  'stays very still': 'told to stay',
  'gives you his paw': 'told to shake hands or give a paw',
  'spins around': 'told to spin',
  'lets go of it': 'told to drop it',
  'walks along beside you': 'going for a walk',
  // Curious
  'tilts his head, confused': 'does not understand',
  'perks up his ears': 'hears a sound',
  'sniffs it carefully': 'finds something new',
  'stares at you, waiting': 'waits for something',
  'follows you': 'his owner is leaving the room',
  // On guard
  'barks loudly': 'sees a stranger, or told to speak',
  'growls': 'feels threatened',
  'howls': 'hears a siren',
  'runs to the door, barking': 'someone is at the door',
  // Sad or scared
  'whimpers': 'hurt or left alone',
  'hides under the table': 'scared by a loud noise',
  'backs away with his tail between his legs': 'afraid of an angry person',
  'hangs his head, looking guilty': 'scolded for being bad',
  'trembles': 'very frightened',
  // Calm
  'yawns and stretches': 'sleepy',
  'curls up and falls asleep': 'bedtime',
  'lies down next to you': 'resting with his owner',
  'ignores you': 'not interested',
  'lets out a big sigh': 'disappointed',
  'scratches behind his ear': 'has an itch',
  'shakes the water off his fur': 'got wet',
};

export const PROMPT = 'Which reaction by the dog fits best with what the owner just said or did?';

export const question = (prompt, options) => ({
  type: 'choice',
  instructions: prompt,
  options,
  descriptions: Object.fromEntries(options.map((o) => [o, REACTIONS[o]])),
});

export const describe = (message) => `Owner: ${message}`;

// Kev is asked in rounds, because one question with every reaction is too much for a phone's graphics chip.
// The best of each group go to a final. Groups are mixed, so similar reactions meet in the final.
export const names = Object.keys(REACTIONS);
export const makeGroups = (count) => Array.from({ length: count }, (_, g) => names.filter((_, i) => i % count === g));

// Kev has favorites that it gives to almost anything. This is how likely each one is in its group when the message
// says nothing ("Something happens.", "Hello." and "I look at the dog."), measured once with 5 groups. Measure it
// again after changing the reactions, the prompt or the groups.
export const USUAL = {
  'wags his tail': 0.218,
  'wiggles his whole body with joy': 0.151,
  'licks your face': 0.0619,
  'licks your hand': 0.0896,
  'rolls over for a belly rub': 0.128,
  'jumps up on you': 0.236,
  'runs around in happy circles': 0.181,
  'leans against you': 0.0501,
  'rests his head on your lap': 0.143,
  'bows down, ready to play': 0.0582,
  'chases after it': 0.0371,
  'brings it back and drops it at your feet': 0.0362,
  'runs off with it and won’t give it back': 0.0124,
  'brings you his favorite toy': 0.0861,
  'chases his own tail': 0.0253,
  'digs a hole': 0.00469,
  'gobbles up the food': 0.00612,
  'laps up some water': 0.00111,
  'begs with big puppy eyes': 0.0288,
  'drools': 0.00794,
  'sits down': 0.0169,
  'lies down': 0.00439,
  'comes running to you': 0.636,
  'stays very still': 0.0867,
  'gives you his paw': 0.0817,
  'spins around': 0.00587,
  'lets go of it': 0.0224,
  'walks along beside you': 0.0125,
  'tilts his head, confused': 0.153,
  'perks up his ears': 0.156,
  'sniffs it carefully': 0.2,
  'stares at you, waiting': 0.33,
  'follows you': 0.0654,
  'barks loudly': 0.129,
  'growls': 0.0337,
  'howls': 0.0108,
  'runs to the door, barking': 0.0438,
  'whimpers': 0.0444,
  'hides under the table': 0.0812,
  'backs away with his tail between his legs': 0.0338,
  'hangs his head, looking guilty': 0.0256,
  'trembles': 0.00571,
  'yawns and stretches': 0.00393,
  'curls up and falls asleep': 0.0139,
  'lies down next to you': 0.136,
  'ignores you': 0.0687,
  'lets out a big sigh': 0.00467,
  'scratches behind his ear': 0.00839,
  'shakes the water off his fur': 0.0251,
};

const best = (scores) => Object.keys(scores).sort((a, b) => scores[b] - scores[a]);

// Asks Kev, and gives every finalist's chance, likeliest first. `ask(message, options)` gives a chance for each option.
export async function react(ask, message, { groups, finalists }) {
  const first = {};
  const final = [];
  for (const group of makeGroups(groups)) {
    const chances = await ask(message, group);
    const fair = Object.fromEntries(group.map((r) => [r, chances[r] / USUAL[r] ** 0.5]));
    Object.assign(first, chances);
    final.push(...best(fair).slice(0, finalists));
  }
  const last = await ask(message, final);
  const scores = Object.fromEntries(final.map((r) => [r, (last[r] * first[r] ** 0.25) / USUAL[r] ** 0.75]));
  const total = final.reduce((sum, r) => sum + scores[r], 0);
  return best(scores).map((reaction) => ({ reaction, chance: scores[reaction] / total }));
}

const CLOSE = 0.4;

// The best reaction, or by chance another that's nearly as likely, so Jeff isn't the same every time.
export function pick(ranked) {
  const close = ranked.filter((r) => r.chance >= CLOSE * ranked[0].chance);
  let left = Math.random() * close.reduce((sum, r) => sum + r.chance, 0);
  return close.find((r) => (left -= r.chance) < 0) ?? close[0];
}
