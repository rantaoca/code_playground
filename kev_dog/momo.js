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
  'rests his head against your leg': 'lap',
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
  const { width, height, columns, reach, moved, animations } = await (await fetch(file('animations.json'))).json();
  const pictures = new Image();
  pictures.src = file('momo.png');
  await pictures.decode();
  const actor = makeActor(animations, first, { still: matchMedia('(prefers-reduced-motion: reduce)').matches });
  const context = canvas.getContext('2d');
  let picture = actor.next(), side = 0, above = 0; // How many pixels there are around the picture.
  function paint() {
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(pictures, (picture % columns) * width, Math.floor(picture / columns) * height, width, height, side + (moved[picture] ?? 0), above, width, height);
    // Your legs and the door go on to the edge of the screen.
    const edges = reach[picture] ?? '';
    const stretch = (...numbers) => context.drawImage(canvas, ...numbers);
    if (edges.includes('top') && above) stretch(side, above, width, 1, side, 0, width, above);
    if (edges.includes('right') && side) stretch(side + width - 1, 0, 1, canvas.height, side + width, 0, side, canvas.height);
    if (edges.includes('left') && side) stretch(side, 0, 1, canvas.height, 0, 0, side, canvas.height);
  }
  // Laid on top of the stage, so it can't make the stage bigger. Otherwise each would keep making the other grow.
  // Set here and not in style.css, because just after an update a browser may still use the old one.
  canvas.parentElement.style.position = 'relative';
  Object.assign(canvas.style, { position: 'absolute', bottom: 0, left: '50%', translate: '-50%' });
  // Fills the stage, at a whole number of times his size, so every pixel is a clean square.
  new ResizeObserver(([{ contentRect: stage }]) => {
    const scale = Math.max(1, Math.floor(Math.min(stage.width / width, stage.height / height)));
    side = Math.max(0, Math.ceil((stage.width / scale - width) / 2));
    above = Math.max(0, Math.ceil(stage.height / scale - height));
    Object.assign(canvas, { width: width + 2 * side, height: height + above });
    canvas.style.width = `${canvas.width * scale}px`;
    context.imageSmoothingEnabled = false;
    paint();
  }).observe(canvas.parentElement);
  const draw = () => {
    picture = actor.next();
    paint();
  };
  setInterval(draw, 1000 / FRAMES_A_SECOND);
  return actor;
}
