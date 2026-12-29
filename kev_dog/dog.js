/* What Kev is told, and everything Momo can do. No page elements in here. */

// Each reaction finishes a sentence that starts with "Momo". Next to it is the short version Kev sees, often with when a
// dog would do it. Shorter is faster, and helped Kev choose.
export const REACTIONS = {
  // Happy
  'wags his tail': 'wag tail: something nice',
  'wiggles his whole body with joy': 'wiggle: owner is home',
  'licks your face': 'lick face: love',
  'licks your hand': 'lick hand: petted',
  'rolls over for a belly rub': 'roll over: belly rub',
  'jumps up on you': 'jump up: excited',
  'runs around in happy circles': 'run in circles: thrilled',
  'leans against you': 'lean: petted',
  'rests his head against your leg': 'head on lap: owner sits',
  // Playful
  'bows down, ready to play': 'play bow: let’s play',
  'chases after it': 'chase: something thrown',
  'brings it back and drops it at your feet': 'bring back: fetch',
  'runs off with it and won’t give it back': 'steal toy: cheeky',
  'brings you his favorite toy': 'bring toy: wants to play',
  'chases his own tail': 'chase own tail: bored',
  'digs a hole': 'dig: dirt',
  // Hungry
  'gobbles up the food': 'eat: given food',
  'laps up some water': 'drink: given water',
  'begs with big puppy eyes': 'beg: owner eats',
  'drools': 'drool: smells food',
  // Obedient
  'sits down': 'sit',
  'lies down': 'lie down',
  'comes running to you': 'come: called',
  'stays very still': 'stay',
  'gives you his paw': 'give paw: shake hands',
  'spins around': 'spin',
  'lets go of it': 'drop it',
  'walks along beside you': 'walk along',
  // Curious
  'tilts his head, confused': 'tilt head: confused',
  'perks up his ears': 'perk ears: a sound',
  'sniffs it carefully': 'sniff: something new',
  'stares at you, waiting': 'stare: waiting',
  'follows you': 'follow: owner leaves',
  // On guard
  'barks loudly': 'bark: stranger, or told to speak',
  'growls': 'growl: threat',
  'howls': 'howl: siren',
  'runs to the door, barking': 'run to door: visitor',
  // Sad or scared
  'whimpers': 'whimper: hurt or alone',
  'hides under the table': 'hide: loud noise',
  'backs away with his tail between his legs': 'back away: angry person',
  'hangs his head, looking guilty': 'look guilty: scolded',
  'trembles': 'tremble: terrified',
  // Calm
  'yawns and stretches': 'yawn: sleepy',
  'curls up and falls asleep': 'sleep: bedtime',
  'lies down next to you': 'cuddle: resting together',
  'ignores you': 'ignore: not interested',
  'lets out a big sigh': 'sigh: disappointed',
  'scratches behind his ear': 'scratch: itch',
  'shakes the water off his fur': 'shake off: wet',
};

export const PROMPT = 'Which reaction by the dog fits best with what the owner just said or did?';

export const names = Object.keys(REACTIONS);
export const question = (prompt) => ({ type: 'choice', instructions: prompt, options: Object.values(REACTIONS) });

export const describe = (message) => `Owner: ${message}`;

// Kev has favorites that he gives to almost anything. This is how likely each one is when the message says nothing
// ("Something happens.", "Hello." and "I look at the dog."), measured once. Measure it again after changing the
// reactions or the prompt.
export const USUAL = {
  'wags his tail': 0.101,
  'wiggles his whole body with joy': 0.0467,
  'licks your face': 0.0204,
  'licks your hand': 0.0349,
  'rolls over for a belly rub': 0.0032,
  'jumps up on you': 0.0417,
  'runs around in happy circles': 0.00842,
  'leans against you': 0.0129,
  'rests his head against your leg': 0.00666,
  'bows down, ready to play': 0.00515,
  'chases after it': 0.00747,
  'brings it back and drops it at your feet': 0.0112,
  'runs off with it and won’t give it back': 0.00318,
  'brings you his favorite toy': 0.0166,
  'chases his own tail': 0.00644,
  'digs a hole': 0.000411,
  'gobbles up the food': 0.000602,
  'laps up some water': 0.000452,
  'begs with big puppy eyes': 0.00172,
  'drools': 0.00202,
  'sits down': 0.00131,
  'lies down': 0.00125,
  'comes running to you': 0.0209,
  'stays very still': 0.00419,
  'gives you his paw': 0.011,
  'spins around': 0.000932,
  'lets go of it': 0.0017,
  'walks along beside you': 0.00294,
  'tilts his head, confused': 0.00495,
  'perks up his ears': 0.0161,
  'sniffs it carefully': 0.0202,
  'stares at you, waiting': 0.0175,
  'follows you': 0.0119,
  'barks loudly': 0.152,
  'growls': 0.00278,
  'howls': 0.00256,
  'runs to the door, barking': 0.00482,
  'whimpers': 0.0114,
  'hides under the table': 0.00188,
  'backs away with his tail between his legs': 0.0031,
  'hangs his head, looking guilty': 0.0023,
  'trembles': 0.00267,
  'yawns and stretches': 0.00051,
  'curls up and falls asleep': 0.000771,
  'lies down next to you': 0.00297,
  'ignores you': 0.0176,
  'lets out a big sigh': 0.00395,
  'scratches behind his ear': 0.0004,
  'shakes the water off his fur': 0.000304,
};
const TONE_DOWN = 0.75;

// Turns Kev's chances for the short versions into a chance for every reaction, likeliest first.
export function rank(probabilities) {
  const scores = names.map((reaction) => ({ reaction, chance: probabilities[REACTIONS[reaction]] / USUAL[reaction] ** TONE_DOWN }));
  const total = scores.reduce((sum, { chance }) => sum + chance, 0);
  return scores.map(({ reaction, chance }) => ({ reaction, chance: chance / total })).sort((a, b) => b.chance - a.chance);
}

const CLOSE = 0.4;

// The best reaction, or by chance another that's nearly as likely, so Momo isn't the same every time.
export function pick(ranked) {
  const close = ranked.filter((r) => r.chance >= CLOSE * ranked[0].chance);
  let left = Math.random() * close.reduce((sum, r) => sum + r.chance, 0);
  return close.find((r) => (left -= r.chance) < 0) ?? close[0];
}
