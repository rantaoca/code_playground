/* Shows Momo and plays his animations. The pictures and their order in momo/ are drawn by art/draw.mjs. */

const FRAMES_A_SECOND = 6;

// The animation for each reaction.
export const ANIMATION = {
  // Happy
  'wags his tail': 'wag',
  'wiggles his whole body with joy': 'wiggle',
  'licks your face': 'lickFace',
  'licks your hand': 'lickHand',
  'rolls over for a belly rub': 'rollOver',
  'jumps up on you': 'jumpUp',
  'runs around in happy circles': 'circles',
  'leans against you': 'lean',
  'rests his head on your lap': 'lap',
  // Playful
  'bows down, ready to play': 'playBow',
  'chases after it': 'chase',
  'brings it back and drops it at your feet': 'bringBack',
  'runs off with it and won’t give it back': 'stealToy',
  'brings you his favorite toy': 'bringToy',
  'chases his own tail': 'chaseTail',
  'digs a hole': 'dig',
  // Hungry
  'gobbles up the food': 'eat',
  'laps up some water': 'drink',
  'begs with big puppy eyes': 'beg',
  'drools': 'drool',
  // Obedient
  'sits down': 'sit',
  'lies down': 'lie',
  'comes running to you': 'come',
  'stays very still': 'stay',
  'gives you his paw': 'paw',
  'spins around': 'spin',
  'lets go of it': 'letGo',
  'walks along beside you': 'walkAlong',
  // Curious
  'tilts his head, confused': 'tiltHead',
  'perks up his ears': 'perkEars',
  'sniffs it carefully': 'sniff',
  'stares at you, waiting': 'stare',
  'follows you': 'follow',
  // On guard
  'barks loudly': 'bark',
  'growls': 'growl',
  'howls': 'howl',
  'runs to the door, barking': 'door',
  // Sad or scared
  'whimpers': 'whimper',
  'hides under the table': 'hide',
  'backs away with his tail between his legs': 'backAway',
  'hangs his head, looking guilty': 'guilty',
  'trembles': 'tremble',
  // Calm
  'yawns and stretches': 'yawn',
  'curls up and falls asleep': 'sleep',
  'lies down next to you': 'cuddle',
  'ignores you': 'ignore',
  'lets out a big sigh': 'sigh',
  'scratches behind his ear': 'scratch',
  'shakes the water off his fur': 'shakeOff',
};

// Decides which picture comes next. `still` is for people who asked their device for less motion.
export function makeActor(animations, first, { still = false } = {}) {
  let name = first, at = 0, left = Infinity;
  let queue = []; // Pictures to show once before the loop.
  function change(next) {
    // To get up, he does what he did to get down, backwards. What both animations start with is skipped, so he can go
    // from sitting to lying without standing up.
    const down = animations[name].back ? animations[name].start : [], { start, seconds = Infinity } = animations[next];
    let same = 0;
    while (same < down.length && down[same] === start[same]) same++;
    queue = still ? [] : [...down.slice(same).reverse(), ...start.slice(same)];
    name = next;
    at = 0;
    left = seconds * FRAMES_A_SECOND;
  }
  return {
    play(next) {
      const { back, seconds } = animations[name];
      if (back && (next === 'listen' || (next === name && !seconds))) return; // He can listen like that, or already does it.
      change(next);
    },
    // The number of the next picture.
    next() {
      if (!queue.length && left-- <= 0) change('idle');
      if (queue.length) return queue.shift();
      const { loop } = animations[name];
      return loop[still ? 0 : at++ % loop.length];
    },
  };
}

export async function showMomo(canvas, first) {
  const file = (name) => new URL(`momo/${name}`, import.meta.url);
  const { width, height, columns, animations } = await (await fetch(file('animations.json'))).json();
  const pictures = new Image();
  pictures.src = file('momo.png');
  await pictures.decode();
  const actor = makeActor(animations, first, { still: matchMedia('(prefers-reduced-motion: reduce)').matches });
  const context = canvas.getContext('2d');
  Object.assign(canvas, { width, height });
  const draw = () => {
    const picture = actor.next();
    context.clearRect(0, 0, width, height);
    context.drawImage(pictures, (picture % columns) * width, Math.floor(picture / columns) * height, width, height, 0, 0, width, height);
  };
  draw();
  setInterval(draw, 1000 / FRAMES_A_SECOND);
  return actor;
}
