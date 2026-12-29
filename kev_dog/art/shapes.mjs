/* Momo's parts, as SVG shapes. draw.mjs turns each into pixels. One pixel is 3.625 units, and the ground is at 184. */

export const UNIT = 3.625;
const LINE = 5.2;

export const COLORS = {
  ink: '#221f2d', coat: '#8794ab', light: '#b1bdcf', shadow: '#626e87', dark: '#414860', darker: '#2e3144',
  white: '#fffaf1', cream: '#dfd6d0', gray: '#b8adb0', copper: '#cf7c3c', copperLight: '#eba262', copperDark: '#964f25',
  blue: '#7dcdf8', brown: '#8a4b25', pink: '#f295a0', orange: '#ea580c',
};
const c = COLORS;

/* ---------- Drawing ---------- */

const oval = (x, y, rx, ry, fill) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}"/>`;
const box = (x, y, width, height, fill) => `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}"/>`;
const line = (path, color = c.ink, width = LINE) => `<path d="${path}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const move = (x, y, shapes, turn = '') => `<g transform="translate(${x} ${y}) ${turn}">${shapes}</g>`;

// A closed outline through points. Each point can bend the line that leads to it, which makes tufts of fur.
function outline(points) {
  let path = `M${points[0][0]} ${points[0][1]}`;
  for (let i = 1; i <= points.length; i++) {
    const [x, y, bendX = 0, bendY = 0] = points[i % points.length], [fromX, fromY] = points[i - 1];
    path += ` Q${(fromX + x) / 2 + bendX} ${(fromY + y) / 2 + bendY} ${x} ${y}`;
  }
  return `${path}Z`;
}
// A ragged patch, as in a merle coat. The numbers come from a fixed list, so every drawing is the same.
let seed = 1;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function patch(x, y, rx, ry, fill) {
  const points = Array.from({ length: 9 }, (_, i) => {
    const angle = (i / 9) * 6.283 + random() * 0.5, size = 0.6 + random() * 0.65;
    return `${(x + Math.cos(angle) * rx * size).toFixed(1)} ${(y + Math.sin(angle) * ry * size).toFixed(1)}`;
  });
  return `<path d="M${points.join('L')}Z" fill="${fill}"/>`;
}
// A shape with an outline, and things painted inside it.
let clips = 0;
function shape(path, fill, inside = '') {
  const clip = `clip${clips++}`;
  return `${line(path)}<clipPath id="${clip}"><path d="${path}"/></clipPath><path d="${path}" fill="${fill}"/><g clip-path="url(#${clip})">${inside}</g>${line(path)}`;
}

/* ---------- Body ---------- */

function leg(x, top, far) {
  const path = `M${x - 10} ${top} L${x - 10} 172 C${x - 10} 180 ${x - 8} 184 ${x - 5} 184 L${x + 11} 184 C${x + 15} 183 ${x + 14} 174 ${x + 10} 172 L${x + 10} ${top} Z`;
  if (far) return shape(path, c.copperDark, box(x - 12, 164, 30, 24, c.gray));
  return shape(path, c.copper, box(x - 10, top, 7, 60, c.copperDark) + box(x + 3, top, 10, 60, c.copperLight) + box(x - 12, 164, 30, 24, c.white) + box(x - 12, 164, 8, 24, c.cream));
}
const TORSO = outline([[42, 104], [58, 92, -2, -6], [100, 94, 0, 2], [150, 92], [164, 120, 8, 0], [156, 154, 6, 4], [142, 150], [132, 162, 0, 4], [120, 151], [106, 163, 0, 4], [94, 152], [82, 162, 0, 4], [72, 152], [56, 158, 0, 4], [48, 146], [38, 142, 0, 2], [42, 126, -4, 0]]);
function torso() {
  seed = 5;
  return shape(TORSO, c.coat, oval(100, 94, 62, 7, c.light) + oval(104, 160, 80, 14, c.shadow) + patch(74, 108, 20, 13, c.dark) + patch(108, 124, 17, 14, c.darker) + patch(58, 134, 11, 9, c.dark) + patch(86, 138, 9, 7, c.light) + patch(122, 104, 9, 7, c.shadow) + oval(44, 130, 7, 22, c.shadow));
}
function sittingTorso() {
  seed = 5;
  const path = outline([[118, 92], [92, 104, -4, -6], [66, 130, -6, -6], [50, 158, -8, -4], [44, 166, 0, 2], [52, 168], [52, 184, -4, 2], [150, 184], [160, 150, 4, 0], [164, 118, 6, 0], [150, 92]]);
  return shape(path, c.coat, oval(84, 108, 34, 9, c.light) + patch(82, 128, 17, 13, c.dark) + patch(112, 126, 15, 14, c.darker) + patch(122, 158, 12, 14, c.shadow) + oval(50, 164, 12, 20, c.shadow));
}
function haunch() {
  seed = 9;
  const thigh = outline([[60, 182], [54, 160, -4, -2], [76, 140, -6, -8], [102, 150, 6, -6], [106, 172, 4, 0], [100, 184], [70, 184]]);
  return shape(thigh, c.coat, patch(78, 156, 14, 9, c.dark) + patch(94, 164, 8, 7, c.light) + oval(58, 172, 8, 20, c.shadow))
    + shape('M66 184 C62 176 68 172 76 172 L108 172 C118 172 120 182 112 184 Z', c.white, box(60, 180, 60, 6, c.cream));
}
const TAIL = outline([[46, 116], [26, 116, 0, 6], [10, 96, -4, 4], [12, 68, -6, 0], [20, 78], [26, 62, 0, -4], [32, 78, 2, 0], [40, 74, 0, -4], [44, 92, 2, 0], [54, 100, 2, 2]]);
const tail = (turn) => move(0, 0, shape(TAIL, c.dark, oval(20, 72, 18, 15, c.white) + oval(14, 84, 7, 8, c.cream) + oval(40, 118, 24, 9, c.darker)), `rotate(${turn} 50 110)`);
// Behind him on the floor. It goes from low to raised.
const restingTail = (turn) => move(4, 62, shape(TAIL, c.dark, oval(20, 72, 18, 15, c.white) + oval(14, 84, 7, 8, c.cream) + oval(40, 118, 24, 9, c.darker)), `rotate(${turn} 50 110)`);
const chest = () => shape(outline([[114, 96], [108, 116, -6, 0], [118, 116, 0, 2], [114, 136, -4, 0], [127, 134, 0, 4], [130, 152, -2, 2], [142, 142, 0, 2], [150, 156, 0, 4], [158, 142, 2, 2], [170, 146, 0, 4], [170, 128, 2, 0], [178, 122, 0, 4], [174, 96, 4, 0]]), c.white, oval(116, 128, 14, 30, c.cream) + oval(144, 98, 40, 12, c.gray));
const collar = () => line('M118 112 C132 122 158 122 172 112', c.ink, 10 + LINE) + line('M119 112 C132 122 158 122 171 112', c.orange, 9);

/* ---------- Head ---------- */

function face() {
  seed = 23;
  return move(146, 66, shape('M-34 -42 C-14 -48 14 -48 34 -42 C50 -32 54 0 52 14 C48 38 24 44 0 44 C-24 44 -48 38 -52 14 C-54 0 -50 -32 -34 -42 Z', c.coat,
    oval(-36, -16, 34, 36, c.dark) + patch(34, -30, 15, 10, c.light) + patch(44, -8, 10, 13, c.shadow) + oval(-46, 24, 24, 19, c.copper) + oval(46, 24, 24, 19, c.copper) + oval(-44, 38, 26, 9, c.copperDark) + oval(44, 38, 26, 9, c.copperDark)
    + `<path d="M-8 -52 C-7 -26 -10 -18 -18 -6 C-32 12 -28 46 0 46 C28 46 32 12 18 -6 C10 -18 7 -26 8 -52 Z" fill="${c.white}"/>` + oval(0, 45, 26, 7, c.cream)));
}
const EAR = outline([[-32, -44], [-46, -56, 0, -6], [-64, -46, -4, -6], [-72, -20, -5, 0], [-72, 6, -2, 2], [-62, 0, 0, 4], [-56, 10, 0, 4], [-48, -4, 3, 2], [-36, -20, 3, 2]]);
const leftEar = (turn = 0) => move(146, 66, shape(EAR, c.darker, oval(-62, -24, 7, 15, c.dark) + oval(-62, -36, 4, 6, c.shadow)), `rotate(${turn} -34 -38)`);
function rightEar(turn = 0) {
  seed = 31;
  return move(146, 66, shape(EAR, c.dark, patch(-58, -36, 10, 8, c.darker) + patch(-62, -10, 7, 8, c.coat)), `scale(-1 1) rotate(${turn} -34 -38)`);
}

/* ---------- Legs and other poses ---------- */

const swing = (x, top, far, turn) => move(0, 0, leg(x, top, far), `rotate(${turn} ${x} ${top - 8})`);
// Hind and front legs, each far and near. A positive turn swings the paw back.
const legs = (farHind, farFront, nearHind, nearFront) => ({ far: swing(82, 140, true, farHind) + swing(148, 140, true, farFront), near: swing(60, 146, false, nearHind) + swing(126, 146, false, nearFront) });
const walk1 = legs(-15, 15, 15, -15), walk2 = legs(15, -15, -15, 15), runOut = legs(48, -42, 40, -50), runIn = legs(-34, 30, -26, 38);

function lyingTorso() {
  seed = 5;
  const path = outline([[60, 138], [96, 126, 0, -4], [150, 124, 0, -2], [172, 146, 6, -4], [168, 184, 4, 0], [44, 184], [46, 156, -6, 0]]);
  return shape(path, c.coat, oval(104, 128, 60, 6, c.light) + patch(90, 142, 16, 10, c.dark) + patch(122, 146, 16, 12, c.darker) + oval(110, 184, 70, 7, c.shadow));
}
// His front paws when he's down, pointing at you.
const paw = (x, far) => shape(`M${x - 13} 184 C${x - 17} 162 ${x + 17} 162 ${x + 13} 184 Z`, far ? c.gray : c.white, far ? '' : box(x - 16, 180, 34, 6, c.cream)) + line(`M${x - 4} 178 V183 M${x + 5} 178 V183`, c.ink, 2.6);
function curled() {
  seed = 12;
  const path = outline([[34, 160], [52, 124, -8, -6], [104, 108, -4, -6], [158, 124, 6, -6], [176, 160, 4, -4], [168, 184, 2, 4], [44, 184]]);
  return shape(path, c.coat, oval(100, 114, 46, 7, c.light) + patch(74, 134, 17, 12, c.dark) + patch(112, 132, 17, 12, c.darker) + patch(54, 156, 9, 9, c.dark) + oval(100, 184, 80, 8, c.shadow));
}
const wrappedTail = () => shape(outline([[42, 150], [26, 164, -4, 0], [32, 184, -2, 4], [96, 184], [118, 174, 4, 4], [104, 172], [112, 162, 4, -2], [92, 164], [66, 166, 0, 4]]), c.dark, oval(108, 174, 18, 14, c.white) + oval(60, 184, 30, 6, c.darker));
const scratchingLeg = (turn) => move(0, 0, shape('M62 160 C52 140 54 124 64 110 L64 92 C62 80 82 78 82 90 L82 112 C78 126 82 140 92 152 Z', c.coat, patch(68, 134, 8, 9, c.dark) + box(50, 70, 50, 32, c.white) + box(50, 102, 50, 11, c.copper)), `rotate(${turn} 84 160)`);
const beggingPaws = () => [122, 160].map((x) => shape(`M${x - 9} 122 L${x - 10} 144 C${x - 10} 154 ${x + 10} 154 ${x + 10} 144 L${x + 9} 122 Z`, c.copper, box(x - 14, 138, 30, 20, c.white))).join('');
const upright = () => move(0, 0, torso() + chest() + collar(), 'rotate(-45 62 130)');

/* ---------- Other views of his head ---------- */

function back() {
  seed = 23;
  return move(146, 66, shape('M-34 -42 C-14 -48 14 -48 34 -42 C50 -32 54 0 52 14 C48 38 24 44 0 44 C-24 44 -48 38 -52 14 C-54 0 -50 -32 -34 -42 Z', c.coat, oval(-30, -10, 34, 40, c.dark) + patch(30, -20, 15, 14, c.light) + patch(24, 18, 16, 12, c.dark) + oval(0, 44, 50, 9, c.shadow)));
}
// From the side. `turn` points his nose up or down, and right and down move his head.
const SIDE = {
  side: {}, sideOpen: { open: true }, sideRun: { ear: 38 }, sideRunLow: { ear: 14, down: 4 },
  low: { turn: 40, right: 28, down: 40 }, lower: { turn: 46, right: 30, down: 48 }, up: { turn: -42, right: -8, down: -2, open: true, ear: -30 },
  sideBall: { ball: true }, sideRunBall: { ear: 38, ball: true }, sideRunLowBall: { ear: 14, down: 4, ball: true }, lowBall: { turn: 40, right: 28, down: 40, ball: true },
};
function side({ turn = 0, right = 0, down = 0, open = false, ball = false, ear = 0 }) {
  seed = 41;
  const farEar = shape(outline([[18, -42], [22, -56, 0, -4], [36, -52, 2, -6], [44, -34, 4, 0], [40, -20, 2, 2], [28, -26]]), c.darker);
  const nearEar = shape(outline([[-4, -42], [-18, -56, 0, -6], [-38, -46, -4, -6], [-48, -20, -5, 0], [-50, 10, -2, 3], [-40, 4, 0, 4], [-34, 16, 0, 4], [-24, 0, 3, 2], [-8, -20, 3, 2]]), c.darker, oval(-36, -22, 7, 15, c.dark) + oval(-36, -34, 4, 6, c.shadow));
  const head = shape('M-46 0 C-48 -34 -18 -48 8 -44 C30 -40 40 -26 44 -8 C54 -4 70 -4 74 4 C78 16 70 28 56 30 C44 40 14 44 -8 42 C-34 40 -46 24 -46 0 Z', c.coat, oval(-24, -8, 32, 36, c.dark) + patch(4, -40, 14, 7, c.light) + oval(-6, 30, 36, 17, c.copper) + oval(-12, 42, 32, 8, c.copperDark) + oval(4, 20, 14, 6, c.copperLight)
    + `<path d="M20 -50 C26 -30 34 -18 30 -4 C20 8 20 30 32 46 L84 46 L84 -10 L46 -10 C44 -30 36 -44 26 -50 Z" fill="${c.white}"/>` + oval(52, 34, 34, 8, c.cream));
  const nose = `<path d="M56 0 C62 -6 80 -5 80 6 C79 15 64 16 58 10 Z" fill="${c.ink}"/>` + oval(67, 1.5, 3.4, 1.8, c.light);
  // The ball goes behind both lips, so it sits inside his mouth.
  const upperLip = `<path d="M30 -6 L46 -8 C56 -4 70 -4 74 4 C77 11 74 17 66 18 L36 19 Z" fill="${c.white}"/>` + line('M46 -9 C56 -5 70 -5 74 4 C77 11 74 17 66 18 L38 20');
  const lowerJaw = shape('M30 26 C38 34 46 37 60 38 C68 39 72 44 64 47 C48 51 28 48 16 40 Z', c.white, box(10, 43, 70, 8, c.cream));
  // Covers the outlines where the jaw meets his cheek, so they're one piece.
  const hinge = `<path d="M22 12 L43 14 L45 38 L42 45 L24 44 L20 38 L28 30 Z" fill="${c.white}"/><path d="M22 39 L46 41 L46 46 L26 45 Z" fill="${c.cream}"/>`;
  const holding = `<path d="M34 16 L70 14 L68 42 L30 32 Z" fill="${c.ink}"/>` + shape('M47 28 A12.5 12.5 0 1 1 72 28 A12.5 12.5 0 1 1 47 28 Z', c.orange, oval(56, 24, 3.4, 3, c.copperLight)) + lowerJaw + upperLip + hinge;
  const mouth = ball ? holding : open ? shape('M70 14 L36 16 C40 32 52 40 62 36 Z', c.pink) : line('M64 14 C62 24 46 26 36 20', c.ink, 3.6);
  return move(146 + right, 66 + down, farEar + head + (ball ? mouth + nose : nose + mouth) + oval(12, -25, 7, 3.6, c.copperLight) + oval(6, 14, 6, 3.6, c.pink) + move(0, 0, nearEar, `rotate(${ear} -8 -40)`), `rotate(${turn})`);
}
// Where a point on his head ends up in pixels, for the eyes, and for things in his mouth.
export function spot(view, x, y) {
  const { turn = 0, right = 0, down = 0 } = SIDE[view], angle = (turn * Math.PI) / 180;
  return [(146 + right + x * Math.cos(angle) - y * Math.sin(angle)) / UNIT, (66 + down + x * Math.sin(angle) + y * Math.cos(angle)) / UNIT];
}
export const VIEWS = Object.keys(SIDE);

/* ---------- You, and things ---------- */

const shoe = (x) => shape(`M${x} 170 L${x + 30} 170 L${x + 30} 184 L${x - 12} 184 C${x - 14} 176 ${x - 6} 172 ${x} 170 Z`, c.ink, box(x - 14, 180, 50, 5, c.orange));
// Cropped at the height of his forehead when he jumps up.
const yourShortLeg = () => shape('M228 -18 L265 -18 L262 172 L230 172 Z', c.cream, box(252, -20, 20, 200, c.gray)) + shoe(230);
// Your legs walking to the right, next to him. Each foot is so far ahead of you, and so high.
function yourStep([farAhead, farUp], [nearAhead, nearUp]) {
  const one = (ahead, up, far) => {
    const x = 218 + ahead, y = 172 - up;
    return shape(`M204 -18 L232 -18 L${x + 13} ${y} L${x - 13} ${y} Z`, far ? c.gray : c.cream, far ? '' : line(`M206 -14 L${x - 11} ${y}`, c.gray, 8))
      + shape(`M${x - 14} ${y - 2} L${x + 12} ${y - 2} C${x + 20} ${y} ${x + 25} ${y + 4} ${x + 24} ${y + 12} L${x - 14} ${y + 12} Z`, c.ink, box(x - 16, y + 8, 44, 5, c.orange));
  };
  return one(farAhead, farUp, true) + one(nearAhead, nearUp, false);
}
const yourLap = () => shape('M232 12 L360 8 L360 52 L262 54 L262 172 L230 172 L226 26 C226 16 228 12 232 12 Z', c.cream, box(262, 42, 110, 14, c.gray) + box(252, 50, 12, 130, c.gray)) + shoe(230);
const yourLegsOnFloor = () => shape('M-130 150 L236 154 L236 182 L-130 184 Z', c.cream, box(-130, 174, 380, 12, c.gray)) + shape('M234 184 L234 138 C240 128 254 132 254 142 L256 184 Z', c.ink, box(250, 130, 8, 60, c.orange));
const yourHand = () => shape('M360 84 L250 88 C236 86 222 92 212 98 C204 104 208 110 216 108 L230 106 C222 112 226 120 236 118 L256 116 L360 118 Z', c.copperLight, box(262, 70, 100, 60, c.white) + box(200, 112, 60, 10, c.copper));
const table = () => shape('M-22 40 L-6 40 L-8 184 L-20 184 Z', c.copperDark) + shape('M242 40 L258 40 L256 184 L244 184 Z', c.copperDark) + shape('M-36 24 L270 24 L270 42 L-36 42 Z', c.copper, box(-36, 34, 310, 10, c.copperDark));
const door = () => shape('M232 -130 L360 -130 L360 184 L232 184 Z', c.copper, box(232, -130, 7, 320, c.copperDark) + box(250, -130, 120, 190, c.copperDark) + box(250, 92, 120, 74, c.copperDark)) + oval(244, 78, 6, 6, c.orange);
const bowl = (inside) => shape('M206 162 L268 162 L260 184 L214 184 Z', c.orange, box(200, 158, 80, 8, inside));
const hole = () => shape('M176 184 C180 172 262 172 266 184 Z', c.copperDark, oval(222, 184, 28, 6, c.ink));

export const PARTS = {
  tail0: tail(0), tail1: tail(24), tail3: tail(-46), tuckedTail: tail(-112), highTail: tail(38),
  farLegs: leg(82, 140, true) + leg(148, 140, true), nearLegs: leg(60, 146) + leg(126, 146),
  farFrontLeg: leg(148, 140, true), nearFrontLeg: leg(126, 146), hindLegs: leg(82, 140, true) + leg(60, 146),
  walk1Far: walk1.far, walk1Near: walk1.near, walk2Far: walk2.far, walk2Near: walk2.near, runOutFar: runOut.far, runOutNear: runOut.near, runInFar: runIn.far, runInNear: runIn.near,
  bentLegs: leg(94, 158, true) + leg(74, 160),
  torso: torso(), tiltedTorso: move(0, 0, torso(), 'rotate(-15 146 122)'), bowedTorso: move(0, 0, torso(), 'rotate(15 58 118)'), sittingTorso: sittingTorso(), haunch: haunch(),
  tiltedTail: move(-2, 24, tail(-10)), floorTail0: restingTail(-22), floorTail1: restingTail(-2),
  lyingTorso: lyingTorso(), frontPaws: paw(130) + paw(164), curled: curled(), wrappedTail: wrappedTail(),
  scratch0: scratchingLeg(0), scratch1: scratchingLeg(9), beggingPaws: beggingPaws(), raisedPaw0: swing(128, 146, false, -74), raisedPaw1: swing(128, 146, false, -92),
  upright: upright(), reachingLegs: move(-2, -44, swing(116, 146, true, -84)) + move(-14, -40, swing(122, 146, false, -78)),
  chest: chest(), collar: collar(), face: face(), back: back(),
  leftEar: leftEar(), rightEar: rightEar(), leftEarUp: leftEar(20), rightEarUp: rightEar(20), leftEarFlick: leftEar(11), leftEarFlap: leftEar(52), rightEarFlap: rightEar(52), leftEarBack: leftEar(-13), rightEarBack: rightEar(-13),
  tiltedFace: move(0, 0, face() + leftEar(-8) + rightEar(14), 'rotate(13 146 90)'),
  ...Object.fromEntries(Object.entries(SIDE).map(([name, view]) => [name, side(view)])),
  yourStep0: yourStep([-26, 0], [26, 0]), yourStep1: yourStep([2, 7], [-2, 0]), yourStep2: yourStep([26, 0], [-26, 0]), yourStep3: yourStep([-2, 0], [2, 7]),
  yourShortLeg: yourShortLeg(), yourLap: yourLap(), yourLegsOnFloor: yourLegsOnFloor(), yourHand: yourHand(), table: table(), door: door(), food: bowl(c.copperDark), water: bowl(c.blue), hole: hole(),
};
