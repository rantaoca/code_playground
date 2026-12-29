/* What happens in each animation. A frame is a list of parts, from back to front: [part, pixels right, pixels down].
   They play at 6 frames a second. `start` plays once, then `loop` repeats for `seconds`, or until the next message if
   that's left out. Then he goes back to idling. With `back`, he plays `start` backwards on the way, to get up again. */

import { VIEWS, spot } from './shapes.mjs';

// The size of a picture in pixels, and where Momo's own drawing starts in it. There's room around him to move.
export const WIDTH = 88, HEIGHT = 68, LEFT = 12, TOP = 13;

/* ---------- Small things, pixel by pixel ---------- */

const LETTERS = { K: 'ink', W: 'white', B: 'blue', N: 'brown', C: 'copperLight', P: 'pink', L: 'light', O: 'orange', D: 'copperDark', G: 'gray', E: 'cream' };
const stamp = (left, top, ...rows) => ({ at: [left, top], rows, colors: LETTERS });
const mirror = (rows) => rows.map((row) => [...row].reverse().join(''));

// His eyes, brows and cheeks, left and right. An I is the color of the eye: one is blue and one is brown.
const EYES = {
  open: ['.KK.', 'KWKK', 'KKKK', 'KIIK', '.KK.'],
  closed: ['....', '.LL.', 'LLLL', 'KLLK', '.KK.'],
  happy: ['....', '.KK.', 'KLLK', '.LL.', '....'],
  big: ['.KKK.', 'KWWKK', 'KWKKK', 'KKKWK', 'KIIIK', '.KKK.'],
  scared: ['.KK.', 'KWWK', 'KWKK', 'KWWK', '.KK.'],
  aside: ['.KK.', 'KKWW', 'KKWW', 'KKWW', '.KK.'],
  angry: ['K...', 'KKK.', 'KWKK', 'KIIK', '.KK.'],
};
const color = (rows, letter) => rows.map((row) => row.replaceAll('I', letter));
export const STAMPS = {
  browsLeft: stamp(32, 12, 'CCCC', '.CC.'), browsRight: stamp(46, 12, 'CCCC', '.CC.'),
  sadBrowsLeft: stamp(31, 12, '..CC', 'CCC.'), sadBrowsRight: stamp(45, 12, 'CC..', '.CCC'),
  angryBrowsLeft: stamp(31, 13, 'CC..', '.CCC'), angryBrowsRight: stamp(45, 13, '..CC', 'CCC.'),
  cheeksLeft: stamp(30, 22, 'PP', 'PP'), cheeksRight: stamp(46, 22, 'PP', 'PP'),
  nose: stamp(38, 20, 'KKKKK', 'KKKKK', '.KKK.', '..K..'),
  mouth: stamp(37, 24, 'K..K..K', 'KKKKKKK'),
  tiltedNose: stamp(38, 19, 'KK...', 'KKKKK', 'KKKKK', '.KKKK', '..KK.', '..K..'), tiltedMouth: stamp(36, 24, 'K......', 'K..K...', 'KKKK..K', '...KKKK'),
  pant: stamp(37, 24, 'K..K..K', 'KKKKKKK', '.KPPPK.', '.KPPPK.', '..KKK..'),
  wide: stamp(37, 24, '.KKKKK.', 'KPPPPPK', 'KPPPPPK', 'KPPPPPK', '.KKKKK.'),
  teeth: stamp(36, 24, '.KKKKKKK.', 'KWKWKWKWK', 'KKWKWKWKK', '.KKKKKKK.'),
  frown: stamp(37, 24, '.KKKKK.', 'K.....K'),
  lick: stamp(37, 19, '...PPP.', '..PPPP.', '..PPPP.', '..PPP..', 'K.PPP.K', 'KKKKKKK'),
  drool1: stamp(43, 26, 'B', 'B'), drool2: stamp(43, 26, 'B', 'B', 'B', 'B', 'B'), drool3: stamp(43, 26, 'B', 'B', 'B', 'B', 'B', 'B', 'BB', 'BB'), puddle: stamp(41, 49, '.BBBB.', 'BBBBBB'),
  z1: stamp(56, -5, 'KKKK', '..K.', '.K..', 'KKKK'), z2: stamp(63, -12, 'KKKKK', '...K.', '..K..', '.K...', 'KKKKK'),
  heart: stamp(0, 0, '.K.K.', 'KPKPK', 'KPPPK', '.KPK.', '..K..'),
  note: stamp(0, 0, '..KK', '..K.K', '..K..', 'KKK..', 'KKK..'),
  exclaim: stamp(0, 0, 'OO', 'OO', 'OO', 'OO', '..', 'OO'),
  question: stamp(0, 0, '.OOO.', 'O...O', '...O.', '..O..', '.....', '..O..'),
  dots: stamp(0, 0, 'KK.KK.KK', 'KK.KK.KK'),
  noise: stamp(0, 0, '...K', '.KK.', '....', 'KKKK', '....', '.KK.', '...K'),
  drop: stamp(0, 0, '.B', 'BB', 'BB'),
  puff: stamp(0, 0, '..KKK..', '.KWWWK.', 'KWWWWWK', 'KWWWEEK', '.KKKKK.'), smallPuff: stamp(0, 0, '.KK.', 'KWWK', 'KWEK', '.KK.'),
  dirt: stamp(0, 0, 'DD..D', 'DD...', '...DD', 'D..DD'), crumbs: stamp(0, 0, 'D...D', '..D..'),
  lines: stamp(0, 0, 'KKKKKK..', '........', '..KKKKKK', '........', 'KKKKK...'),
  ball: stamp(0, 0, '..KKK..', '.KOOOK.', 'KOWOOOK', 'KOOOOOK', 'KOOOOOK', '.KOOOK.', '..KKK..'),
  bone: stamp(0, 0, '.KK.......KK.', 'KOOK.....KOOK', 'KOOOKKKKKOOOK', '.KOOOOOOOOOK.', 'KOOOKKKKKOOOK', 'KOOK.....KOOK', '.KK.......KK.'),
  flower: stamp(0, 0, '..OO..', '.OCCO.', '.OCCO.', '..OO..', '..KK..', 'K.KK..', '.KKK.K', '..KKK.', '..KK..'),
  tongue: stamp(0, 0, 'PPP', 'PPP', '.PP'), longTongue: stamp(0, 0, 'PP..', 'PPPP', '.PPP', '..PP'), lappingTongue: stamp(0, 0, 'PPP', 'PPP', 'PPP', 'PPP', 'PPP'),
};
for (const [name, rows] of Object.entries(EYES)) {
  const [left, right, top] = name === 'big' ? [30, 44, 15] : [31, 44, 16];
  STAMPS[`${name}Left`] = stamp(left, top, ...color(rows, 'B'));
  STAMPS[`${name}Right`] = stamp(right, top, ...color(name === 'angry' ? mirror(rows) : rows, 'N'));
  // Seen from the side, there's one eye, wherever his head is.
  for (const view of VIEWS) {
    const [x, y] = spot(view, 16, -4);
    STAMPS[`${view}.${name}`] = stamp(Math.round(x - 2), Math.round(y - 2.5), ...color(rows, 'B'));
  }
}
const inMouth = (view) => { // Where something in his mouth goes.
  const [x, y] = spot(view, 58, 24);
  return [Math.round(x), Math.round(y)];
};

/* ---------- Poses ---------- */

// His head from the front. `tilt` turns it, and `eyes`, `brows` and `mouth` make his expression.
function head(right, down, { eyes = 'open', brows = 'brows', mouth = 'mouth', ears = '', left = `leftEar${ears}`, rightSide = `rightEar${ears}`, tilt = false } = {}) {
  const [l, r] = tilt ? [[right + 1, down - 1], [right + 1, down + 2]] : [[right, down], [right, down]];
  return [
    [tilt ? 'tiltedFace' : 'face', right, down],
    [`${brows}Left`, ...l], [`${brows}Right`, ...r], [`${eyes}Left`, ...l], [`${eyes}Right`, ...r], ['cheeksLeft', ...l], ['cheeksRight', ...r],
    [tilt ? 'tiltedNose' : 'nose', right, down], [tilt ? 'tiltedMouth' : mouth, right, down], ...(tilt ? [] : [[left, right, down], [rightSide, right, down]]),
  ];
}
const fromSide = (right, down, { view, eyes = 'open' }) => [[view, right, down], [`${view}.${eyes}`, right, down]];
const anyHead = (right, down, look) => (look.view === 'back' ? [['back', right, down], ['leftEar', right, down], ['rightEar', right, down]] : look.view ? fromSide(right, down, look) : head(right, down, look));

// `body` lowers his body and `down` his head. `sway` moves his body sideways, and `turn` his head.
const stand = ({ tail = 'tail0', legs = '', body = 0, down = body, sway = 0, turn = 0, ...look } = {}) => [
  [tail, sway, body], [legs ? `${legs}Far` : 'farLegs'], [legs ? `${legs}Near` : 'nearLegs'], ['torso', sway, body], ['chest', turn, body], ...(look.view?.startsWith('low') ? [] : [['collar', turn, body]]), ...anyHead(turn, down, look),
];
const sit = ({ tail = 'floorTail0', body = 0, down = body, turn = 0, paw, ...look } = {}) => [
  [tail], ['sittingTorso'], ['haunch'], ...(paw === 'beggingPaws' ? [] : [['farFrontLeg']]), ...(paw ? [] : [['nearFrontLeg']]), ['chest', 0, body], ['collar', 0, body], ...(paw ? [[paw]] : []), ...anyHead(turn, down, look),
];
const crouch = (look) => [['tiltedTail'], ['bentLegs'], ['farFrontLeg'], ['nearFrontLeg'], ['tiltedTorso'], ['chest', 0, 1], ['collar', 0, 1], ...head(-1, 1, look)];
const lie = ({ tail = 'floorTail0', down = 11, turn = 4, ...look } = {}) => [[tail], ['lyingTorso'], ['haunch'], ['chest', 2, Math.min(down, 6)], ['frontPaws', 2], ['collar', turn, down], ...anyHead(turn, down, look)];
const curl = ({ body = 0, ...look } = {}) => [['curled', 0, body], ['wrappedTail'], ...head(7, 20, look)];
const bow = ({ tail = 'highTail', down = 10, ...look } = {}) => [[tail, 0, -1], ['hindLegs'], ['bowedTorso'], ['chest', 2, 6], ['frontPaws', 1], ['collar', 3, down], ...anyHead(3, down, look)];
const jumpUp = ({ tail = 'tiltedTail', body = 0, view = 'side', ...look } = {}) => [[tail, 2, -6], ['hindLegs'], ['upright', 0, body], ['reachingLegs', 0, body], ...fromSide(-9, -13 + body, { view, ...look })];
// Low and frightened, with his tail between his legs.
const cower = ({ body = 3, ...look } = {}) => stand({ tail: 'tuckedTail', body, down: body + 3, ears: 'Back', eyes: 'scared', brows: 'sadBrows', mouth: 'frown', ...look });
const run = (step, { body = 0, view = 'sideRun', low = 'sideRunLow', ...look } = {}) => shift(stand({ legs: ['runOut', 'runIn'][step % 2], tail: ['tail3', 'tail0'][step % 2], view: step % 2 ? low : view, body, ...look }), 0, step % 2 ? 0 : -3);
const walk = (step, look = {}) => stand({ legs: ['walk1', '', 'walk2', ''][step % 4], body: step % 2, tail: ['tail1', 'tail0', 'tail3', 'tail0'][step % 4], view: 'side', ...look });

/* ---------- Putting frames together ---------- */

const times = (count, frame) => Array.from({ length: count }, () => frame);
const shift = (layers, right, down = 0) => layers.map(([part, x = 0, y = 0, flip]) => [part, flip === 'x' ? x - right : x + right, flip === 'y' ? y - down : y + down, flip]);
// The page moves the whole picture, so he can come in from the edge of the screen.
const from = (right, layers) => Object.assign(layers, { right });
const flip = (layers) => layers.map(([part, x = 0, y = 0]) => [part, x, y, 'x']); // Facing left.
const onBack = (layers) => layers.map(([part, x = 0, y = 0]) => [part, x, y, 'y']);
// Drawn upside down, so up is down here. His back and the top of his head are both on the floor, and he paddles his paws.
const lieOnBack = (step) => onBack([
  [step % 2 ? 'tail3' : 'tail0', -4, step % 2 ? -21 : -14], ['farFrontLeg', -1, step % 2 ? -15 : -17], ['hindLegs', -4, step % 2 ? -21 : -22], ['torso', -4, -22], ['nearFrontLeg', -2, step % 2 ? -18 : -16],
  ...head([4, 5, 4, 3][step], -2, { eyes: 'happy', mouth: 'pant' }),
]);
const wag = (step) => ['tail1', 'tail0', 'tail3', 'tail0'][step % 4];
const steps = (count, frame) => Array.from({ length: count }, (_, i) => frame(i));
const holding = (thing, view, right = 0, down = 0) => { // Something in his mouth, seen from the side.
  const [x, y] = inMouth(view), [width, height] = thing === 'bone' ? [13, 7] : [7, 7];
  return [thing, Math.round(x - width / 2) + 2 + right, Math.round(y - height / 2) + 2 + down];
};
const BONE = ['bone', 34, 23], BONE_DOWN = ['bone', 34, 45], BALL_DOWN = ['ball', 60, 45];

const GET_DOWN = [stand({ body: 1, down: 2 }), crouch({ eyes: 'closed' }), sit({ body: 1, down: 2, eyes: 'closed' })];
const LIE_DOWN = [...GET_DOWN, sit({ down: 4 }), lie({ down: 9, eyes: 'closed' })];
const CURL_UP = [...LIE_DOWN, lie({ down: 14, eyes: 'closed' })];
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
  listen: { loop: [...times(3, stand({ ears: 'Up' })), ...times(3, stand({ body: 1, down: 0, ears: 'Up' }))] },
  // Before Kev has loaded.
  asleep: {
    start: GET_DOWN, back: true,
    loop: [...times(6, sit({ eyes: 'closed' })), ...times(6, [...sit({ body: 1, eyes: 'closed' }), ['z1']]), ...times(6, [...sit({ eyes: 'closed' }), ['z1'], ['z2']])],
  },

  /* Happy */
  wag: { start: [stand({ body: 1, down: 2, eyes: 'closed' })], loop: steps(4, (i) => stand({ tail: wag(i), body: +(i === 1 || i === 2), down: [0, 0, 1, 1][i], ...happy })), seconds: 5 },
  wiggle: { loop: steps(8, (i) => [...stand({ tail: ['tail1', 'tail3'][i % 2], sway: [2, -2][i % 2], turn: [-1, 1][i % 2], body: i % 2, ...happy }), ['heart', 2 + (i % 4), 6 - 2 * (i % 4)], ['heart', 65 - (i % 4), 8 - 2 * ((i + 2) % 4)]]), seconds: 5 },
  lickFace: { loop: steps(8, (i) => [...stand({ tail: wag(i), down: i % 2 ? -1 : 1, eyes: 'happy', mouth: i % 2 ? 'lick' : 'pant' }), ...(i > 3 ? [['heart', 63, 4 - (i - 4)]] : [])]), seconds: 5 },
  lickHand: { loop: steps(6, (i) => [...shift(stand({ tail: wag(i), view: 'side', eyes: i % 2 ? 'closed' : 'open', body: i % 2 }), -5), ['yourHand', -4, -2], [i % 2 ? 'longTongue' : 'tongue', 52, 22 + (i % 2)]]), seconds: 5 },
  rollOver: {
    start: [...GET_DOWN, lie({ down: 9, eyes: 'closed' })], back: true, seconds: 5,
    loop: steps(4, (i) => lieOnBack(i)),
  },
  jumpUp: { start: [crouch({}), stand({ body: 2 })].map((frame) => [['yourShortLeg', -5], ...shift(frame, -4)]), loop: steps(4, (i) => [['yourShortLeg', -5], ...shift(jumpUp({ body: [0, -1, 0, 1][i], eyes: i > 1 ? 'happy' : 'open', view: 'sideOpen' }), 12)]), seconds: 5 },
  circles: {
    loop: [...steps(4, (i) => shift(run(i), -9 + i * 6)), shift(stand(happy), 10), ...steps(4, (i) => shift(flip(run(i)), 9 - i * 6)), shift(stand(happy), -10)], seconds: 6,
  },
  lean: { start: [[['yourShortLeg'], ...stand()], [['yourShortLeg'], ...shift(stand(), 2)]], loop: steps(12, (i) => [['yourShortLeg'], ...shift(stand({ tail: i % 6 > 3 ? 'tail1' : 'tail0', body: +(i > 5), turn: 3, tilt: true, eyes: 'happy' }), 3), ...(i > 6 ? [['heart', 2, 8 - (i - 6)]] : [])]), seconds: 6 },
  lap: { start: [[['yourLap'], ...stand()], [['yourLap'], ...shift(stand(), 2)]], loop: steps(12, (i) => [['yourLap'], ...shift(stand({ tail: i % 6 > 3 ? 'tail1' : 'tail0', body: +(i > 5), turn: 4, tilt: true, eyes: 'closed' }), 3)]), seconds: 6 },

  /* Playful */
  playBow: { start: [stand({ body: 1, down: 3 })], loop: steps(8, (i) => bow({ tail: ['highTail', 'tail0'][i % 2], down: 10 + (i > 3), ...(i > 3 ? happy : { mouth: 'pant' }) })), back: true, seconds: 5 },
  chase: { loop: steps(8, (i) => [['lines', -12 + ((i * 5) % 12), 20], ['lines', -5 - ((i * 3) % 8), 38], ...shift(run(i, { eyes: 'open' }), -8), ['ball', 65, [42, 34, 28, 26, 28, 34, 42, 45][i]]]), seconds: 5 },
  bringBack: {
    start: [...steps(6, (i) => from(-70 + i * 12, run(i, { view: 'sideRunBall', low: 'sideRunLowBall' }))), ...times(2, stand({ view: 'sideBall' })), stand({ view: 'lowBall' }), [...stand({ view: 'low', down: -3 }), BALL_DOWN]],
    loop: steps(4, (i) => [...stand({ tail: wag(i), body: +(i > 1), ...happy }), BALL_DOWN]), seconds: 5,
  },
  stealToy: {
    loop: [
      ...steps(4, (i) => { const right = 6 - i * 5; return shift(flip([...run(i), holding('bone', i % 2 ? 'sideRunLow' : 'sideRun', 0, i % 2 ? 0 : -3)]), right); }), ...steps(3, (i) => [...shift(stand({ tail: wag(i), eyes: 'aside' }), -8), shift([BONE], -8)[0]]),
      ...steps(4, (i) => { const right = -8 + i * 5; return shift([...run(i), holding('bone', i % 2 ? 'sideRunLow' : 'sideRun', 0, i % 2 ? 0 : -3)], right); }), ...steps(3, (i) => [...shift(stand({ tail: wag(i), eyes: 'aside' }), 7), shift([BONE], 7)[0]]),
    ], seconds: 7,
  },
  bringToy: { start: steps(8, (i) => from(-72 + i * 9, [...walk(i), holding('bone', 'side', 0, i % 2)])), loop: steps(8, (i) => [...stand({ tail: wag(i), body: +(i % 4 > 1), eyes: i > 5 ? 'happy' : 'big' }), shift([BONE], 0, +(i % 4 > 1))[0]]), seconds: 5 },
  chaseTail: { loop: [stand({ view: 'side', legs: 'walk1', tail: 'highTail' }), stand({ legs: 'walk2', tail: 'highTail' }), flip(stand({ view: 'side', legs: 'walk1', tail: 'highTail' })), flip(stand({ view: 'back', legs: 'walk2', tail: 'highTail' }))].flatMap((frame, i) => [shift(frame, [0, 2, 0, -2][i], -(i % 2))]), seconds: 5 },
  dig: { loop: steps(4, (i) => [['hole', 1], ...stand({ view: ['low', 'lower'][i % 2], legs: ['walk1', 'walk2'][i % 2], tail: wag(i), body: 1 }), ['dirt', -4 - 2 * i, 34 - [0, 8, 12, 10][i]], ['dirt', -8 + 2 * i, 24 + 4 * i], ['dirt', 66, 40 - 3 * i]]), seconds: 5 },

  /* Hungry */
  eat: { loop: steps(8, (i) => [...stand({ view: ['low', 'lower'][i % 2], turn: -1, eyes: i > 5 ? 'happy' : 'open', tail: wag(i) }), ['food', -9], ...(i % 2 ? [['crumbs', 64, 37]] : [['crumbs', 65, 42]])]), seconds: 6 },
  // His tongue reaches down to the water, then he takes it back in.
  drink: { loop: steps(8, (i) => { const down = [-4, -2, 0, -2][i % 4]; return [...stand({ view: 'low', turn: -1, down, tail: i > 3 ? 'tail1' : 'tail0' }), ...(i % 4 ? [['lappingTongue', 54, 43 + down]] : []), ['water', -9], ...(i % 4 === 2 ? [['drop', 63, 40], ['drop', 66, 38]] : i % 4 === 3 ? [['drop', 65, 36], ['drop', 69, 38]] : [])]; }), seconds: 6 },
  beg: { start: GET_DOWN, back: true, loop: steps(12, (i) => sit({ paw: 'beggingPaws', tail: i % 4 > 1 ? 'floorTail1' : 'floorTail0', eyes: i === 9 ? 'closed' : 'big', brows: 'sadBrows', down: +(i % 6 > 2) })), seconds: 6 },
  drool: { loop: [1, 1, 2, 2, 3, 3, 3, 4, 4].map((i) => [...stand({ eyes: 'big', mouth: 'pant', tail: i % 2 ? 'tail0' : 'tail1' }), ...(i < 4 ? [[`drool${i}`]] : [['drop', 43, 40]]), ...(i !== 1 ? [['puddle', 2]] : [])]), seconds: 5 },

  /* Obedient */
  sit: {
    start: GET_DOWN, back: true,
    loop: [
      ...times(4, sit({ mouth: 'pant' })), ...times(3, sit({ down: 1, mouth: 'pant' })), ...times(2, sit({ tail: 'floorTail1', mouth: 'pant' })), ...times(2, sit({ mouth: 'pant' })),
      ...times(2, sit({ tail: 'floorTail1', down: 1, mouth: 'pant' })), sit({ eyes: 'closed', mouth: 'pant' }), ...times(4, sit({ mouth: 'pant' })),
    ],
  },
  lie: { start: LIE_DOWN, back: true, loop: [...times(5, lie()), ...times(5, lie({ down: 12 })), ...times(3, lie({ tail: 'floorTail1' })), lie({ eyes: 'closed' }), ...times(5, lie({ down: 12 }))] },
  come: { start: steps(6, (i) => from(-70 + i * 12, run(i))), loop: steps(4, (i) => stand({ tail: wag(i), body: +(i > 1), mouth: 'pant', eyes: 'happy' })), seconds: 5 },
  stay: { loop: [...times(17, stand({ ears: 'Up' })), stand({ ears: 'Up', eyes: 'closed' })] },
  paw: { start: GET_DOWN, back: true, loop: steps(8, (i) => [...sit({ paw: i % 4 > 1 ? 'raisedPaw1' : 'raisedPaw0', mouth: 'pant', eyes: i > 5 ? 'happy' : 'open', tail: i % 4 > 1 ? 'floorTail1' : 'floorTail0' }), ['yourHand', -10, i % 4 > 1 ? 11 : 13]]), seconds: 5 },
  spin: { loop: [stand({ view: 'side' }), stand(), flip(stand({ view: 'side' })), flip(stand({ view: 'back' })), stand({ view: 'side' }), stand(), flip(stand({ view: 'side' })), flip(stand({ view: 'back' })), ...steps(4, (i) => stand({ tail: wag(i), ...happy }))], seconds: 6 },
  letGo: { start: [[...stand(), BONE], [...stand({ down: 2 }), shift([BONE], 0, 2)[0]], [...stand({ down: 1, mouth: 'pant' }), shift([BONE], 0, 12)[0]]], loop: steps(8, (i) => [...stand({ tail: wag(i), body: +(i % 4 > 1), mouth: 'pant', eyes: i === 5 ? 'closed' : 'open' }), BONE_DOWN]), seconds: 5 },
  walkAlong: { loop: steps(4, (i) => [[`yourStep${i}`], ...shift(walk(i), -9)]), seconds: 6 },

  /* Curious */
  tiltHead: { start: [stand({ ears: 'Up' })], loop: steps(12, (i) => [...stand({ tilt: i < 9, eyes: i === 4 ? 'closed' : 'open', body: +(i % 6 > 2) }), ...(i < 9 ? [['question', 63, 0 - (i % 4 > 1 ? 1 : 0)]] : [])]), seconds: 5 },
  perkEars: { start: [stand({ down: 1 })], loop: steps(8, (i) => [...stand({ down: i % 4 ? -1 : 0, ears: i === 6 ? 'Flick' : 'Up', left: i === 6 ? 'leftEarFlick' : 'leftEarUp', rightSide: 'rightEarUp', eyes: 'open' }), ['exclaim', 40, -8 - (i % 4 ? 1 : 0)]]), seconds: 5 },
  sniff: { loop: steps(8, (i) => [['flower', 66, 42], ...stand({ view: 'low', turn: i % 2 - (i > 3 ? 1 : 0), eyes: i > 5 ? 'closed' : 'open', tail: i > 3 ? 'tail1' : 'tail0' }), ...(i % 2 ? [['smallPuff', 60, 35]] : [])]), seconds: 5 },
  stare: { start: GET_DOWN, back: true, loop: steps(18, (i) => [...sit({ eyes: i === 13 ? 'closed' : 'open', tail: i % 9 > 6 ? 'floorTail1' : 'floorTail0' }), ...(i > 5 ? [['dots', 61, -3]] : [])]), seconds: 8 },
  follow: { loop: steps(4, (i) => [[`yourStep${i}`, 1], ...shift(walk(i + 1, { view: 'side' }), -10)]), seconds: 6 },

  /* On guard */
  bark: { loop: steps(6, (i) => [...stand({ mouth: i % 3 === 1 ? 'wide' : 'mouth', brows: 'angryBrows', body: +(i % 3 !== 1), down: i % 3 === 1 ? -1 : 1, tail: 'tail1' }), ...(i % 3 === 1 ? [['noise', 63, 18], ['noise', 63, 18, 'x']] : [])]), seconds: 5 },
  growl: { loop: steps(4, (i) => stand({ body: 2, down: 4, turn: i % 2, sway: i % 2, ears: 'Back', brows: 'angryBrows', eyes: 'angry', mouth: 'teeth', tail: 'tail3' })), seconds: 5 },
  howl: { start: [stand({ view: 'side' })], loop: steps(12, (i) => [...stand({ view: 'up', eyes: 'closed', body: +(i % 6 > 2) }), ['note', 62 - (i % 3), 6 - i], ...(i > 3 ? [['note', 68, 14 - i]] : [])]), seconds: 6 },
  door: { start: steps(4, (i) => [['door'], ...shift(run(i), -7)]), loop: steps(6, (i) => [['door'], ...shift(stand({ view: i % 3 === 1 ? 'sideOpen' : 'side', body: +(i % 3 !== 1), tail: wag(i) }), -6), ...(i % 3 === 1 ? [['noise', 57, 5]] : [])]), seconds: 6 },

  /* Sad or scared */
  whimper: { start: GET_DOWN, back: true, loop: steps(12, (i) => [...sit({ ears: 'Back', eyes: i > 8 ? 'closed' : 'big', brows: 'sadBrows', mouth: 'frown', down: 2 + +(i % 6 > 3) }), ...(i > 2 && i < 9 ? [['drop', 29, 22 + 2 * (i - 3)]] : [])]), seconds: 6 },
  hide: { start: [stand({ ears: 'Back', eyes: 'scared' }), cower()], back: true, loop: steps(12, (i) => [...shift(lie({ down: 13, turn: 0, ears: 'Back', eyes: i > 9 ? 'closed' : i > 5 ? 'aside' : 'scared', brows: 'sadBrows', mouth: 'frown' }), i % 2), ['table']]), seconds: 8 },
  backAway: { start: steps(4, (i) => shift(cower({ legs: ['walk2', 'walk1'][i % 2] }), 6 - i * 4)), loop: steps(6, (i) => shift(cower({ body: 3 + (i > 2), eyes: i === 4 ? 'closed' : 'scared' }), -8)), seconds: 4 },
  guilty: { start: GET_DOWN, back: true, loop: steps(14, (i) => sit({ down: 5 + (i > 6), ears: 'Back', eyes: i < 5 ? 'closed' : 'aside', brows: 'sadBrows', mouth: 'frown' })), seconds: 7 },
  tremble: { loop: steps(4, (i) => [...shift(cower(), i % 2), ['drop', 22, 8 + 2 * i], ['drop', 61, 12 + 2 * ((i + 2) % 4)]]), seconds: 5 },

  /* Calm */
  yawn: { start: [stand({ eyes: 'closed' })], loop: [...times(3, stand({ eyes: 'closed', mouth: 'wide', down: -1 })), ...times(2, stand({ eyes: 'closed' })), ...times(6, bow({ eyes: 'closed', mouth: 'wide', tail: 'tail0' })), ...times(3, bow({ eyes: 'closed', tail: 'tail0' })), ...times(3, stand())], seconds: 17 / 6 },
  sleep: { start: CURL_UP, back: true, loop: steps(18, (i) => [...curl({ eyes: 'closed', body: -(i % 18 > 8) }), ...(i > 5 ? [['z1', 8, 18]] : []), ...(i > 11 ? [['z2', 6, 18]] : [])]) },
  cuddle: { start: LIE_DOWN, back: true, loop: steps(16, (i) => [['yourLegsOnFloor', 0, -4], ...lie({ down: 12 + (i > 7), eyes: 'closed', tail: i % 8 > 5 ? 'floorTail1' : 'floorTail0' }), ...(i > 8 ? [['heart', 62, 16 - (i - 8)]] : [])]) },
  ignore: { loop: steps(14, (i) => [...stand({ view: 'back' }).slice(0, -3), ...flip(fromSide(-22, 0, { view: 'side', eyes: i > 8 ? 'open' : 'closed' })).map(([part, , y, side]) => [part, -21, y - (i > 4 && i < 9 ? 1 : 0), side])]), seconds: 6 },
  sigh: { start: LIE_DOWN, back: true, loop: steps(14, (i) => [...lie({ down: i < 4 ? 10 : 15, eyes: i < 3 ? 'open' : 'closed', brows: 'sadBrows' }), ...(i > 3 && i < 10 ? [[i < 6 ? 'smallPuff' : 'puff', 50 + 2 * (i - 4), 40 - (i - 4)]] : [])]), seconds: 14 / 6 * 2 },
  scratch: { start: GET_DOWN, back: true, loop: steps(12, (i) => [...sit({ turn: 1, down: 2 + (i % 2), eyes: 'closed', mouth: 'pant' }), [i < 9 ? `scratch${i % 2}` : 'scratch0']]), seconds: 5 },
  shakeOff: { loop: steps(4, (i) => [...stand({ sway: [2, 0, -2, 0][i], turn: [-1, 0, 1, 0][i], eyes: 'closed', left: i < 2 ? 'leftEarFlap' : 'leftEar', rightSide: i < 2 ? 'rightEar' : 'rightEarFlap', tail: wag(i) }), ...[[-4, 12], [-8, 28], [8, 2], [30, -6], [52, -4], [68, 6], [70, 24], [64, 36]].map(([x, y], n) => ['drop', x + (x < 30 ? -1 : 1) * ((i + n) % 4), y + 2 * ((i + n) % 4) - 3])]), seconds: 4 },
};
