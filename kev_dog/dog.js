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

export const question = (prompt) => ({ type: 'choice', instructions: prompt, options: Object.keys(REACTIONS), descriptions: REACTIONS });

export const describe = (message) => `Owner: ${message}`;

// Kev has favorites that it gives to almost anything, so its answers to messages that say nothing are used to
// tone them down. 0 leaves its chances alone, and 1 removes the favorites completely.
export const NOTHING = ['Something happens.', 'Hello.', 'I look at the dog.'];
const CORRECTION = 0.5;

// Every reaction with its corrected chance, likeliest first. `favorites` has Kev's chances for each of NOTHING.
export function rank(chances, favorites) {
  const scores = Object.entries(chances).map(([reaction, chance]) => {
    const usual = Math.exp(favorites.reduce((sum, f) => sum + Math.log(f[reaction] + 1e-9), 0) / favorites.length);
    return { reaction, chance: chance / usual ** CORRECTION };
  });
  const total = scores.reduce((sum, s) => sum + s.chance, 0);
  return scores.map((s) => ({ ...s, chance: s.chance / total })).sort((a, b) => b.chance - a.chance);
}

const CLOSE = 0.4;

// The best reaction, or by chance another that's nearly as likely, so Jeff isn't the same every time.
export function pick(ranked) {
  const close = ranked.filter((r) => r.chance >= CLOSE * ranked[0].chance);
  let left = Math.random() * close.reduce((sum, r) => sum + r.chance, 0);
  return close.find((r) => (left -= r.chance) < 0) ?? close[0];
}
