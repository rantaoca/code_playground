// Draws what is carved in stone as pictures for the plates in src/look/shell.js: writing, slabs, and animals bending over
// their bait. An animal and a food are drawn from their own data files, so a new one needs no drawing.
// In the picture red says how light the stone is, green how deep a line is cut, and blue when it was cut, from 0 to 1.
import { growAntlers } from '../animals/antlers.js';
import { clamp, mix, TAU } from '../lib/math.js';
import { rng } from '../lib/random.js';
import { CARVED, WRITING } from './door.js';

const STONE = 145; // the red of plain stone

function stone(place, pixels, seed) {
  const canvas = document.createElement('canvas'), pen = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')), random = rng(seed);
  canvas.width = pixels; canvas.height = Math.max(16, Math.round(pixels * place.tall / place.wide));
  const W = canvas.width, H = canvas.height, unit = pixels / place.wide; // points for each metre
  pen.fillStyle = `rgb(${STONE} 0 0)`; pen.fillRect(0, 0, W, H);
  // Broad, soft brush strokes, like the painted stone around it.
  const many = Math.round(90 * place.wide * place.tall + 60);
  for (let i = 0; i < many; i++) {
    const k = clamp(Math.round(STONE + random.bell() * 46), 40, 230), long = (0.1 + 0.32 * random()) * unit, turn = (random() - 0.5) * 0.7 + (random() < 0.3 ? Math.PI / 2 : 0);
    pen.globalAlpha = 0.16 + 0.24 * random(); pen.fillStyle = `rgb(${k} 0 0)`; pen.beginPath(); pen.ellipse(random() * W, random() * H, long, long * (0.16 + 0.2 * random()), turn, 0, TAU); pen.fill();
  }
  // Worn edges.
  for (let i = 0; i < 60; i++) { const side = Math.floor(random() * 4), t = random(), x = side < 2 ? t * W : side === 2 ? 0 : W, y = side < 2 ? (side ? H : 0) : t * H, r = (0.015 + 0.05 * random()) * unit; pen.globalAlpha = 0.5; pen.fillStyle = `rgb(${random() < 0.5 ? 66 : 200} 0 0)`; pen.beginPath(); pen.ellipse(x, y, r * 2, r, side < 2 ? 0 : Math.PI / 2, 0, TAU); pen.fill(); }
  pen.globalAlpha = 1; pen.lineCap = pen.lineJoin = 'round';
  return { canvas, pen, W, H, unit };
}

const FONT = "600 {}px ui-serif, Georgia, 'Times New Roman', serif";

// Writing, as large as it fits. number: a small number carved at the top left.
export function drawText(words, place, { pixels = 1024, number = 0 } = {}) {
  const { canvas, pen, W, H, unit } = stone(place, pixels, words.length), margin = Math.min(0.24 * unit, W * 0.06, H * 0.14), parts = words.split('\n\n');
  const breakUp = (size) => {
    pen.font = FONT.replace('{}', String(size)); const lines = [];
    parts.forEach((part, i) => {
      if (i) lines.push(null); let line = '';
      for (const word of part.split(' ')) { const next = line ? `${line} ${word}` : word; if (line && pen.measureText(next).width > W - margin * 2) { lines.push(line); line = word; } else line = next; }
      lines.push(line);
    });
    return lines;
  };
  const tallOf = (lines, size) => lines.reduce((n, line) => n + size * (line === null ? 0.5 : 1.28), 0);
  let size = Math.round(H * 0.5), lines = breakUp(size);
  while (size > 6 && (tallOf(lines, size) > H - margin * 2 || lines.some((line) => line && pen.measureText(line).width > W - margin * 2))) { size = Math.floor(size * 0.95); lines = breakUp(size); }
  pen.globalCompositeOperation = 'lighter'; pen.fillStyle = 'rgb(0 255 0)'; pen.textAlign = 'center'; pen.textBaseline = 'middle';
  let y = (H - tallOf(lines, size)) / 2;
  for (const line of lines) { const high = size * (line === null ? 0.5 : 1.28); if (line) pen.fillText(line, W / 2, y + high / 2); y += high; }
  // A frame cut around it.
  pen.strokeStyle = 'rgb(0 150 0)'; pen.lineWidth = Math.max(1.5, 0.014 * unit); const f = margin * 0.42; pen.strokeRect(f, f, W - 2 * f, H - 2 * f);
  if (number) { pen.font = FONT.replace('{}', String(Math.round(H * 0.24))); pen.textAlign = 'left'; pen.fillText(String(number), margin * 0.9, H * 0.24); }
  pen.globalCompositeOperation = 'source-over';
  return canvas;
}

// The carving in the door of the temple. plan: from door.js. says: its two lines. draw(word, fresh) puts in the letters with
// these notches, and the one with the notch `fresh` so that the knife can cut it.
export function drawDoor(plan, says, { pixels = 1024 } = {}) {
  const { canvas: base, pen, W, H, unit } = stone(CARVED, pixels, 71), canvas = document.createElement('canvas'), X = (x) => W / 2 + x * unit, Y = (y) => H / 2 - y * unit;
  const line = (pen, points, wide, colour) => { pen.strokeStyle = colour; pen.lineWidth = wide * unit; pen.beginPath(); points.forEach(([x, y], i) => (i ? pen.lineTo(X(x), Y(y)) : pen.moveTo(X(x), Y(y)))); pen.stroke(); };
  pen.globalCompositeOperation = 'lighter'; pen.fillStyle = 'rgb(0 255 0)'; pen.textAlign = 'center'; pen.textBaseline = 'middle';
  const write = (words, places) => {
    // Broken into as many lines as there are places, as evenly as it goes.
    const list = words.split(' '), lines = places.map((_, i) => list.slice(Math.round(i * list.length / places.length), Math.round((i + 1) * list.length / places.length)).join(' '));
    let size = Math.floor(places[0][1] * unit); do { pen.font = FONT.replace('{}', String(size)); size--; } while (lines.some((one) => pen.measureText(one).width > W * 0.92));
    lines.forEach((one, i) => pen.fillText(one, W / 2, Y(places[i][0])));
  };
  write(says.wants, WRITING.wants); write(says.where, WRITING.where);
  for (const { x, y, wide, tall } of plan.slots) { // a sunk square, waiting for its letter
    pen.globalCompositeOperation = 'multiply'; pen.fillStyle = 'rgb(150 255 255)'; pen.fillRect(X(x - wide / 2), Y(y + tall / 2), wide * unit, tall * unit); pen.globalCompositeOperation = 'lighter';
    line(pen, [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => [x + a * wide / 2, y + b * tall / 2]), 0.02, 'rgb(0 200 0)');
  }
  for (const points of plan.marks) line(pen, points, 0.022, 'rgb(0 255 0)');
  for (const { points, wide, what } of plan.map) line(pen, points, wide, what === 'wave' ? 'rgb(0 150 0)' : 'rgb(0 255 0)');
  canvas.width = W; canvas.height = H;
  const top = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')), LETTER = 0.046; top.lineCap = top.lineJoin = 'round';
  const draw = (word, fresh) => {
    top.globalCompositeOperation = 'source-over'; top.drawImage(base, 0, 0);
    const cut = (notch) => { top.globalCompositeOperation = 'lighten'; for (const { points } of plan.letter(notch)) line(top, points, LETTER, 'rgb(0 255 0)'); };
    word.forEach(cut);
    if (fresh === null) return;
    // As on the map, blue says when a point is cut: first never, then the times, a little wider than the letter so that its
    // soft edges have the right one. Where two strokes cross, the earlier one counts.
    const { x, y, wide, tall } = plan.slots.find((one) => one.notch === fresh);
    top.globalCompositeOperation = 'lighten'; top.fillStyle = 'rgb(0 0 255)'; top.fillRect(X(x - wide * 0.45), Y(y + tall * 0.45), wide * 0.9 * unit, tall * 0.9 * unit);
    top.globalCompositeOperation = 'darken';
    for (const { points, from, to } of plan.letter(fresh)) for (let i = 0; i < points.length - 1; i++) line(top, points.slice(i, i + 2), LETTER + 0.012, `rgb(255 255 ${Math.round((from + (to - from) * (i + 0.5) / (points.length - 1)) * 250)})`);
    cut(fresh);
  };
  draw([], null);
  return { canvas, draw };
}

// A slab with n notches, one for each floor further down. 0 is plain.
export function drawSlab(n) {
  const { canvas, pen, W, H } = stone({ wide: 1.6, tall: 1.7 }, 420, 40 + n);
  pen.globalCompositeOperation = 'lighter'; pen.strokeStyle = 'rgb(0 190 0)'; pen.lineWidth = 7;
  if (n) { pen.strokeRect(W * 0.09, H * 0.07, W * 0.82, H * 0.86); pen.strokeStyle = 'rgb(0 255 0)'; pen.lineWidth = 15; for (let i = 0; i < n; i++) { const y = H * 0.36 + (i - (n - 1) / 2) * 34; pen.beginPath(); pen.moveTo(W * 0.38, y); pen.lineTo(W * 0.62, y); pen.stroke(); } }
  pen.globalCompositeOperation = 'source-over';
  return canvas;
}

// The back of a niche: the outline of the part that belongs there, a little larger than the part itself.
export function drawNiche({ shape }, size, place) {
  const { canvas, pen, W, H, unit } = stone(place, 420, 60), art = document.createElement('canvas'); art.width = W; art.height = H;
  const ink = /** @type {CanvasRenderingContext2D} */ (art.getContext('2d')); ink.lineCap = 'round';
  const X = (x) => W / 2 + x * size * unit, Y = (z) => H / 2 + z * size * unit, all = (more) => {
    for (const one of shape) {
      if (one.ring) { ink.lineWidth = Math.max(1, (one.thick * 2 * size + more) * unit); ink.beginPath(); ink.arc(X(one.ring[0]), Y(one.ring[2]), one.r * size * unit, 0, TAU); ink.stroke(); }
      if (one.a) { ink.lineWidth = Math.max(1, ((one.r[0] + one.r[1]) * size + more) * unit); ink.beginPath(); ink.moveTo(X(one.a[0]), Y(one.a[2])); ink.lineTo(X(one.b[0]) + 0.01, Y(one.b[2])); ink.stroke(); }
    }
  };
  ink.strokeStyle = 'rgb(0 255 0)'; all(0.075); ink.globalCompositeOperation = 'destination-out'; all(0.04);
  pen.globalCompositeOperation = 'lighter'; pen.drawImage(art, 0, 0); pen.strokeStyle = 'rgb(0 220 0)'; pen.lineWidth = 12; pen.strokeRect(6, 6, W - 12, H - 12); pen.globalCompositeOperation = 'source-over';
  return canvas;
}

// --- An animal bending over its bait, from the side ---

// What an animal looks like from the side: lists of circles along lines, in metres, x to the front and y up. The neck bends
// until the mouth is just over the food. Pure, so a test can look at it.
function sideOf(kind, food, { wide = 1.36 } = {}) {
  const parent = new Map(kind.bones.map((bone) => [bone.name, bone])), under = (name, top) => { for (let bone = parent.get(name); bone; bone = parent.get(bone.in)) if (bone.name === top) return true; return false; };
  const neck = parent.get('neck') ?? parent.get('head'), head = parent.get('head'), root = [neck.at[2], neck.at[1]], nod = [head.at[2], head.at[1]];
  const snout = kind.flesh.filter((one) => one.bone === 'head').reduce((best, one) => (one.to[2] > best.to[2] ? one : best)), tip = [snout.to[2] + snout.r[1] * 0.7, snout.to[1]];
  const turn = (/** @type {number[]} */ [x, y], /** @type {number[]} */ [cx, cy], w) => { const c = Math.cos(w), s = Math.sin(w); return [cx + (x - cx) * c + (y - cy) * s, cy - (x - cx) * s + (y - cy) * c]; };
  // First the neck goes down as far as it needs to, up to about 50 degrees, then the head tips.
  const r = 0.118 * (nod[1] / 0.75), goal = r * 2.1, bend = (p, a, b) => turn(turn(p, nod, b), root, a);
  const licks = kind.tubes?.some(({ name }) => name === 'tongue'), eyes = kind.eyes?.at; // one with a long tongue sits as it is and reaches for its food with that
  let a = 0, b = 0; if (!licks) while (a < 0.95 && bend(tip, a, b)[1] > goal) { a += 0.02; b += 0.006; } if (!licks) while (b < 0.7 && bend(tip, a, b)[1] > goal) b += 0.02;
  const put = (bone, [, y, z]) => (under(bone, 'head') ? bend([z, y], a, b) : under(bone, 'neck') ? turn([z, y], root, a) : [z, y]);
  const shapes = /** @type {any[]} */ ([]), limb = (bone, points, radii, layer, line = 1) => shapes.push({ layer, line, points: points.map((p) => put(bone, p)), radii });
  for (const one of kind.flesh) { const leg = /^(front|back)/.test(one.bone), high = one.squash?.[1] ?? 1; if (leg) limb(one.bone, [one.from, one.to], one.r.map((x) => x * high), 'far'); limb(one.bone, [one.from, one.to], one.r.map((x) => x * high), leg ? 'near' : 'body'); }
  for (const one of kind.jaw ?? []) limb(one.bone, [one.from, one.to], one.r.map((x) => x * (one.squash?.[1] ?? 1)), 'body');
  for (const [leg, { joints }] of Object.entries(kind.legs ?? {})) { const foot = joints.at(-1), hoof = kind.hooves?.r?.[0] ?? 0.04; for (const layer of ['far', 'near']) { limb(`${leg}Cannon`, [[foot[0], foot[1], foot[2]], [foot[0], 0.03, foot[2] + 0.02]], [hoof * 0.9, hoof], layer);
    const { long = 0, r = 0 } = kind.toes?.[leg] ?? {}; if (long) limb(`${leg}Cannon`, [[foot[0], 0.03, foot[2]], [foot[0], r, foot[2] + long * 0.8]], [r * 1.5, r], layer); } }
  const antlers = kind.antlers ? growAntlers(kind.antlers, { parts: { [kind.antlers.part]: { thick: 1.5 } } }, Object.assign(() => 0.5, { bell: () => 0 })).filter(({ points }) => points[0][0] > 0) : []; // of one side, or the lines would cross
  for (const one of [...kind.tubes ?? [], ...antlers]) { const [name, side] = [one.bone ?? one.bones?.[0], `${one.bone}R`], bone = parent.has(side) ? side : name; if (one.name !== 'ruff' && one.name !== 'tongue') limb(bone, one.points, one.points.map((_, i) => one.r[i] ?? one.r.at(-1)), 'over', 0.8); }
  if (kind.mane) { // tufts along the back
    const { path, tall, wide: w } = kind.mane, n = path.length;
    for (let i = 0; i < (n - 1) * 2; i++) { const k = Math.floor(i / 2), t = (i % 2) / 2, at = path[k].map((x, j) => mix(x, path[k + 1][j], t)), high = mix(tall[k], tall[k + 1], t), bone = at[2] > nod[0] ? 'head' : at[2] > root[0] ? 'neck' : 'chest'; limb(bone, [at, [at[0], at[1] + high * 0.75, at[2] - high * 0.75]], [mix(w[k], w[k + 1], t) * 0.7, 0.004], 'body'); }
  }
  // The far legs stand a little further along, so that you see all four.
  for (const one of shapes) if (one.layer === 'far') one.points = one.points.map(([x, y]) => [x + 0.13 * nod[1], y + 0.02]);
  if (licks && eyes) limb('head', [[0, eyes[1] - 0.05, eyes[2] - 0.05], eyes], [kind.eyes.r * 1.35, kind.eyes.r * 1.3], 'body'); // eyes that stand out
  // A wide mouth is a line of its own, from the tip of the snout back.
  const smile = kind.gapes ? [[tip[0] - r * 0.12, tip[1] - r * 0.75], [mix(tip[0], nod[0], 0.5), tip[1] - r * 0.95], [nod[0] + r * 0.4, tip[1] - r * 0.55]].map((p) => bend(p, a, b)) : null;
  const mouth = bend(tip, a, b), eye = eyes ? put('head', eyes) : null, bait = [mouth[0] + r * (licks ? 2.6 : 0.55), r];
  if (licks) { const from = [tip[0] - r * 0.5, tip[1] - r * 0.7], to = [bait[0] + r * 0.2, r * 1.75]; shapes.push({ layer: 'tongue', line: 0.8, points: [0, 0.3, 0.6, 0.85, 1].map((t) => [mix(from[0], to[0], t), mix(from[1], to[1], t) + r * 1.1 * Math.sin(Math.PI * t) * (1 - t * 0.5)]), radii: [0.034, 0.03, 0.03, 0.04, 0.062] }); }
  // The food, as large as it needs to be to be recognised, next to its other half.
  const all = shapes.flatMap((one) => one.points.map((p, i) => [p, one.radii[i]])), left = Math.min(...all.map(([p, x]) => p[0] - x)), right = Math.max(...all.map(([p, x]) => p[0] + x), bait[0] + r * 3.4), top = Math.max(...all.map(([p, x]) => p[1] + x));
  return { shapes, eye, smile, mouth, bait, r, box: [left, 0, right, top], wide };
}

export function drawBait(kind, food, place) {
  const PIXELS = 900, { canvas, pen, W, H, unit } = stone(place, PIXELS, 77), side = sideOf(kind, food, place), [x0, , x1, y1] = side.box, room = 0.115 * unit;
  const scale = Math.min((W - room * 2) / (x1 - x0), (H - room * 2.6) / y1), ox = (W - (x1 - x0) * scale) / 2 - x0 * scale, oy = H / 2 + y1 * scale / 2 + room * 0.1, X = (x) => ox + x * scale, Y = (y) => oy - y * scale, line = 0.021 * unit;
  const art = document.createElement('canvas'); art.width = W; art.height = H; const main = /** @type {CanvasRenderingContext2D} */ (art.getContext('2d')), rim = document.createElement('canvas'); rim.width = W; rim.height = H; const edge = /** @type {CanvasRenderingContext2D} */ (rim.getContext('2d'));
  // A limb is many circles. more makes it larger all around.
  const fill = (to, { points, radii, flat = 1 }, more) => {
    to.beginPath();
    for (let i = 1; i < points.length; i++) { const [[ax, ay], [bx, by]] = [points[i - 1], points[i]], n = 24; for (let k = 0; k <= n; k++) { const t = k / n, r = Math.max(0.5, mix(radii[i - 1], radii[i], t) * scale + more), x = X(mix(ax, bx, t)), y = Y(mix(ay, by, t)); to.moveTo(x + r, y); to.ellipse(x, y, r, flat < 1 ? Math.max(0.5, r * flat + more * (1 - flat)) : r, 0, 0, TAU); } }
    to.fill();
  };
  // Everything in a layer melts together, with one line around it. It hides the layers behind it.
  const layer = (list) => {
    if (!list.length) return;
    edge.globalCompositeOperation = 'source-over'; edge.clearRect(0, 0, W, H); edge.fillStyle = '#fff'; for (const one of list) fill(edge, one, line * 0.5 * one.line);
    edge.globalCompositeOperation = 'destination-out'; for (const one of list) fill(edge, one, -line * 0.5 * one.line);
    main.globalCompositeOperation = 'destination-out'; main.fillStyle = '#fff'; for (const one of list) fill(main, one, 0);
    main.globalCompositeOperation = 'source-over'; main.drawImage(rim, 0, 0);
  };
  const of = (name) => side.shapes.filter((one) => one.layer === name);
  layer(of('far')); if (kind.plan === 'squat') { layer(of('body')); layer(of('near')); } else layer([...of('body'), ...of('near')]); for (const one of of('over')) layer([one]); layer(of('tongue')); // the squat one's folded legs lie on its side
  main.strokeStyle = main.fillStyle = '#fff'; main.lineCap = main.lineJoin = 'round'; main.lineWidth = line;
  if (side.eye) { main.beginPath(); main.arc(X(side.eye[0]), Y(side.eye[1]), line * 0.95, 0, TAU); main.fill(); }
  if (side.smile) { const [p, q, s] = side.smile; main.beginPath(); main.moveTo(X(p[0]), Y(p[1])); main.quadraticCurveTo(X(q[0]), Y(q[1]), X(s[0]), Y(s[1])); main.stroke(); }
  // The ground, and the food on it: whole and cut open, drawn from its own shape.
  main.beginPath(); main.moveTo(X(x0) - room * 0.3, Y(0) + line * 0.5); main.lineTo(X(x1) + room * 0.3, Y(0) + line * 0.5); main.stroke();
  const { bait, r } = side, pieces = food.shape.filter((one) => one.a && one.r && one.paint !== 'eye'), caps = pieces.filter((one) => one.r[0] > 0.024 && one.flat);
  const into = () => { // Into the stone, from the tail to the food.
    main.globalCompositeOperation = 'source-in'; const sweep = main.createLinearGradient(X(x0), 0, X(x1), 0); sweep.addColorStop(0, 'rgb(0 255 3)'); sweep.addColorStop(1, 'rgb(0 255 245)'); main.fillStyle = sweep; main.fillRect(0, 0, W, H);
    pen.globalCompositeOperation = 'lighter'; pen.drawImage(art, 0, 0); pen.strokeStyle = 'rgb(0 150 0)'; pen.lineWidth = 0.012 * unit; pen.strokeRect(room * 0.4, room * 0.4, W - room * 0.8, H - room * 0.8); pen.globalCompositeOperation = 'source-over';
    return canvas;
  };
  if (food.torn && caps.length) { // a mushroom: a large one and a small one, stem and cap
    const low = Math.min(...pieces.map((one) => Math.min(one.a[1], one.b[1]) - one.r[1]));
    for (const [at, size] of [[1.9, 17], [0.35, 11.5]]) { const k = r * size, put = (one) => ({ points: [one.a, one.b].map(([x, y]) => [bait[0] + r * at + x * k, (y - low) * k]), radii: one.r.map((x) => x * k), flat: one.flat, line: 1 }); layer(pieces.filter((one) => !caps.includes(one)).map(put)); layer(caps.map(put)); }
    return into();
  }
  const body = food.shape.find((one) => one.r && one.b) ?? { r: [1, 1], a: [0, 0, 0], b: [0, 0, 0] }, big = Math.max(...body.r, 0.001), k = r / (big + Math.hypot(...body.a.map((x, i) => x - body.b[i])) / 2);
  const whole = { points: [body.a, body.b].map(([x, y]) => [bait[0] + r * 1.9 + x * k, r + y * k]), radii: body.r.map((x) => x * k), line: 1 };
  layer([whole]);
  for (const one of food.shape) if (one.a && one !== body && one.paint === 'eye') { main.beginPath(); main.arc(X(bait[0] + r * 1.9 + one.a[0] * k), Y(r + one.a[1] * k), line * 0.62, 0, TAU); main.fill(); }
  const cx = X(bait[0]), cy = Y(r * 0.86), R = r * scale; // cut open: you look into the bowl of it
  main.globalCompositeOperation = 'destination-out'; main.beginPath(); main.ellipse(cx, cy, R, R * 0.4, 0, 0, TAU); main.arc(cx, cy, R, 0, Math.PI); main.fill(); main.globalCompositeOperation = 'source-over';
  main.beginPath(); main.arc(cx, cy, R, 0, Math.PI); main.stroke(); main.beginPath(); main.ellipse(cx, cy, R, R * 0.4, 0, 0, TAU); main.stroke(); main.lineWidth = line * 0.6; main.beginPath(); main.ellipse(cx, cy, R * 0.66, R * 0.24, 0, 0, TAU); main.stroke();
  return into();
}
