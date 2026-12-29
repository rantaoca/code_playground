/* Shows Momo and plays his animations. The pictures and their order in momo/ are drawn by art/draw.mjs. */

const FRAMES_A_SECOND = 6;

// The animation for each reaction. The rest aren't drawn yet, so for those Momo just stands there.
export const ANIMATION = {
  'sits down': 'sit',
  'wags his tail': 'wag',
};

// Decides which picture comes next. `still` is for people who asked their device for less motion.
export function makeActor(animations, first, { still = false } = {}) {
  let name = first, at = 0, left = Infinity;
  let queue = []; // Pictures to show once before the loop.
  return {
    play(next) {
      const { stay, start } = animations[name];
      if (stay && (next === name || next === 'listen')) return; // He's already sitting, and can listen like that.
      const tag = (animation) => (frame) => [animation, frame];
      queue = still ? [] : [...(stay ? start.toReversed().map(tag(name)) : []), ...animations[next].start.map(tag(next))];
      name = next;
      at = 0;
      left = (animations[next].seconds ?? Infinity) * FRAMES_A_SECOND;
    },
    // Returns the animation and the number of the picture in it.
    next() {
      if (queue.length) return queue.shift();
      if (left-- <= 0) {
        name = 'idle';
        at = 0;
        left = Infinity;
      }
      const { loop } = animations[name];
      return [name, loop[still ? 0 : at++ % loop.length]];
    },
  };
}

export async function showMomo(canvas, first) {
  const file = (name) => new URL(`momo/${name}`, import.meta.url);
  const { width, height, animations } = await (await fetch(file('animations.json'))).json();
  const strips = Object.fromEntries(await Promise.all(Object.keys(animations).map(async (name) => {
    const image = new Image();
    image.src = file(`${name}.png`);
    await image.decode();
    return [name, image];
  })));
  const actor = makeActor(animations, first, { still: matchMedia('(prefers-reduced-motion: reduce)').matches });
  const context = canvas.getContext('2d');
  Object.assign(canvas, { width, height });
  const draw = () => {
    const [name, frame] = actor.next();
    context.clearRect(0, 0, width, height);
    context.drawImage(strips[name], frame * width, 0, width, height, 0, 0, width, height);
  };
  draw();
  setInterval(draw, 1000 / FRAMES_A_SECOND);
  return actor;
}
