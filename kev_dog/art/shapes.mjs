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

export const PARTS = {
  tail0: tail(0), tail1: tail(24), tail3: tail(-46),
  farLegs: leg(82, 140, true) + leg(148, 140, true), nearLegs: leg(60, 146) + leg(126, 146),
  farFrontLeg: leg(148, 140, true), nearFrontLeg: leg(126, 146),
  bentLegs: leg(94, 158, true) + leg(74, 160),
  torso: torso(), tiltedTorso: move(0, 0, torso(), 'rotate(-15 146 122)'), sittingTorso: sittingTorso(), haunch: haunch(),
  tiltedTail: move(-2, 24, tail(-10)), floorTail0: restingTail(-22), floorTail1: restingTail(-2),
  chest: chest(), collar: collar(), face: face(),
  leftEar: leftEar(), rightEar: rightEar(), leftEarUp: leftEar(20), rightEarUp: rightEar(20), leftEarFlick: leftEar(11),
};
