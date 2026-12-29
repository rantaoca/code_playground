/* What happens in each animation. A frame is a list of parts, from back to front: [part, pixels right, pixels down].
   They play at 6 frames a second. `start` plays once, then `loop` repeats. With `stay`, Momo holds it until the next
   message, and plays `start` backwards to get up. Otherwise he goes back to idling after `seconds`. */

// The size of a picture in pixels, and where Momo's own drawing starts in it. There's room around him to move.
export const WIDTH = 88, HEIGHT = 68, LEFT = 12, TOP = 13;

const EYES = { K: 'ink', W: 'white', B: 'blue', N: 'brown', C: 'copperLight', P: 'pink', L: 'light' };
const stamp = (left, top, ...rows) => ({ at: [left, top], rows, colors: EYES });
export const STAMPS = {
  brows: stamp(32, 12, 'CCCC..........CCCC', '.CC............CC.'),
  open: stamp(31, 16, '.KK...........KK.', 'KWKK.........KWKK', 'KKKK.........KKKK', 'KBBK.........KNNK', '.KK...........KK.'),
  closed: stamp(31, 17, '.LL...........LL.', 'LLLL.........LLLL', 'KLLK.........KLLK', '.KK...........KK.'),
  happy: stamp(31, 17, '.KK...........KK.', 'KLLK.........KLLK', '.LL...........LL.'),
  cheeks: stamp(30, 22, 'PP..............PP', 'PP..............PP'),
  nose: stamp(38, 20, 'KKKKK', 'KKKKK', '.KKK.', '..K..'),
  mouth: stamp(37, 24, 'K..K..K', 'KKKKKKK'),
  pant: stamp(37, 24, 'K..K..K', 'KKKKKKK', '.KPPPK.', '.KPPPK.', '..KKK..'),
  z1: stamp(56, -5, 'KKKK', '..K.', '.K..', 'KKKK'),
  z2: stamp(63, -12, 'KKKKK', '...K.', '..K..', '.K...', 'KKKKK'),
};

// `down` lowers his head and chest. `ears` and `eyes` pick a version of them.
function head(right, down, { eyes = 'open', mouth = 'mouth', left = 'leftEar', rightSide = 'rightEar' } = {}) {
  return ['face', 'brows', eyes, 'cheeks', 'nose', mouth, left, rightSide].map((part) => [part, right, down]);
}
const stand = ({ tail = 'tail0', body = 0, down = body, ...look } = {}) => [[tail, 0, body], ['farLegs'], ['nearLegs'], ['torso', 0, body], ['chest', 0, body], ['collar', 0, body], ...head(0, down, look)];
const sit = ({ tail = 'floorTail0', body = 0, down = body, ...look } = {}) => [[tail], ['sittingTorso'], ['haunch'], ['farFrontLeg'], ['nearFrontLeg'], ['chest', 0, body], ['collar', 0, body], ...head(0, down, look)];
const crouch = (look) => [['tiltedTail'], ['bentLegs'], ['farFrontLeg'], ['nearFrontLeg'], ['tiltedTorso'], ['chest', 0, 1], ['collar', 0, 1], ...head(-1, 1, look)];
const times = (count, frame) => Array.from({ length: count }, () => frame);

const GET_DOWN = [stand({ body: 1, down: 2 }), crouch({ eyes: 'closed' }), sit({ body: 1, down: 2, eyes: 'closed' })];
const happy = { eyes: 'happy', mouth: 'pant' };
export const ANIMATIONS = {
  idle: {
    loop: [
      ...times(4, stand()), ...times(4, stand({ body: 1 })), ...times(4, stand()), stand({ body: 1, eyes: 'closed' }), ...times(3, stand({ body: 1 })),
      ...times(4, stand({ tail: 'tail1' })), stand({ body: 1, left: 'leftEarFlick' }), stand({ body: 1 }), stand({ body: 1, left: 'leftEarFlick' }), stand({ body: 1 }),
      ...times(3, stand()), stand({ eyes: 'closed' }), ...times(4, stand({ body: 1 })),
    ],
  },
  // He's heard you, and Kev is thinking.
  listen: { loop: [...times(3, stand({ left: 'leftEarUp', rightSide: 'rightEarUp' })), ...times(3, stand({ body: 1, down: 0, left: 'leftEarUp', rightSide: 'rightEarUp' }))] },
  asleep: {
    start: GET_DOWN, stay: true,
    loop: [...times(6, sit({ eyes: 'closed' })), ...times(6, [...sit({ body: 1, eyes: 'closed' }), ['z1']]), ...times(6, [...sit({ eyes: 'closed' }), ['z1'], ['z2']])],
  },
  sit: {
    start: GET_DOWN, stay: true,
    loop: [
      ...times(4, sit({ mouth: 'pant' })), ...times(3, sit({ down: 1, mouth: 'pant' })), ...times(2, sit({ tail: 'floorTail1', mouth: 'pant' })), ...times(2, sit({ mouth: 'pant' })),
      ...times(2, sit({ tail: 'floorTail1', down: 1, mouth: 'pant' })), sit({ eyes: 'closed', mouth: 'pant' }), ...times(4, sit({ mouth: 'pant' })),
    ],
  },
  wag: {
    start: [stand({ body: 1, down: 2, eyes: 'closed' })],
    loop: [stand({ tail: 'tail1', ...happy }), stand({ tail: 'tail0', body: 1, down: 0, ...happy }), stand({ tail: 'tail3', body: 1, ...happy }), stand({ tail: 'tail0', down: 1, ...happy })],
    seconds: 5,
  },
};
