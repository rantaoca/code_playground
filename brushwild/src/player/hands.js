// Your two hands and what they hold, drawn as solid figures. The knife in the sand uses the same shape as the one in your hand.
import * as THREE from 'three';
import { STEP } from '../core.js';
import { clamp, hex, mix, mixColour, smooth } from '../lib/math.js';
import { Figure, FigureShape } from '../look/figures.js';
import { cutAt, tipOf } from '../quest/chart.js';
import { about } from '../survive/rules.js';
import { addThing, placed } from '../survive/shapes.js';
import { asideOf, CUPPED, makeDoing, ONE_PALM, PINCH, sheetAt, vec } from './doing.js';
import { gait } from './walk.js';

const SKIN = hex('#dba884'), NAIL = mixColour(SKIN, [1, 0.93, 0.9], 0.6), LINEN = hex('#f1e7d3'), SEAM = hex('#c7b59c'), STEEL = hex('#e3ebee'), CORD = hex('#7d4450'), CORD_LIGHT = hex('#b98a86'), BRASS = hex('#cdb27a');
const VERT = 'src/look/shaders/figure.vert.glsl', FRAG = 'src/look/shaders/figure.frag.glsl';

// One hand: forearm, palm, then three bones for each finger, thumb first. In its own space the fingers point to -z,
// the back of the hand faces +y, and the thumb of the right hand is on the -x side. out spreads a finger sideways.
const PER_HAND = 17;
const FINGERS = [
  { at: [-0.034, -0.008, -0.022], long: [0.034, 0.0235, 0.0185], wide: 0.0115 },
  { at: [-0.0295, 0.003, -0.086], long: [0.041, 0.025, 0.021], wide: 0.0098, out: 0.07 },
  { at: [-0.01, 0.005, -0.091], long: [0.045, 0.029, 0.022], wide: 0.0102, out: 0.01 },
  { at: [0.0098, 0.004, -0.087], long: [0.041, 0.027, 0.021], wide: 0.0096, out: -0.05 },
  { at: [0.0285, 0.0, -0.078], long: [0.033, 0.02, 0.018], wide: 0.0086, out: -0.13 },
];
// How far each joint bends, in radians. The thumb has five numbers: its base goes down, out to the side and rolls, then
// its two joints bend. In a grip it wraps around the handle, below the guard, and rests on the first finger.
const POSES = {
  rest: { thumb: [0.16, 0.53, -1.1, 0.3, 0.25], fingers: [[0.35, 0.45, 0.3], [0.45, 0.55, 0.35], [0.52, 0.62, 0.4], [0.6, 0.66, 0.4]] },
  grip: { thumb: [1, -0.32, -2, 0.75, 0.9], fingers: [[1.15, 1.25, 0.7], [1.22, 1.35, 0.75], [1.28, 1.38, 0.75], [1.32, 1.35, 0.7]] },
  // A hand that scoops up water. The fourth number of a finger spreads it sideways instead of its usual `out`: here they lie
  // close together, and the outer side of the little finger is straight, so that it meets the other hand's (see CUPPED).
  scoop: { thumb: [0.62, 0.12, -0.7, 0.1, 0.15], fingers: [[0.206, 0.3475, 0.261, -0.049], [0.248, 0.334, 0.251, 0.016], [0.256, 0.249, 0.187, 0.074], [0.252, 0.079, 0.059, 0.154]] },
  // Holds a sheet at its edge, leather or map: four fingers lie behind it, and the thumb presses it from the front.
  pinch: { thumb: [0.688, 0.155, -2.688, 0.414, 0.724], fingers: [[0.161, 0.05, 0.05], [0.162, 0.049, 0.048], [0.156, 0.071, 0.05], [0.17, 0.05, 0.05]] },
  reach: { thumb: [0.05, 0.69, -1.1, 0.2, 0.1], fingers: [[0.15, 0.3, 0.2], [0.18, 0.32, 0.2], [0.22, 0.34, 0.2], [0.3, 0.36, 0.2]] },
};

function handShape(shape, first, mirror) {
  const m = ([x, y, z]) => [x * mirror, y, z];
  // Strips of linen around the forearm and wrist, each a little over the next.
  const strips = 13;
  for (let i = 0; i < strips; i++) {
    const a = i / strips, b = (i + 1) / strips, z = (t) => mix(0.3, 0.012, t), y = (t) => mix(-0.012, 0, t), r = (t) => mix(0.047, 0.0305, t);
    shape.limb(first, m([0, y(a), z(a)]), m([0, y(b), z(b)]), r(a) + 0.0008, r(b) + 0.0002, mixColour(LINEN, SEAM, i % 3 === 1 ? 0.35 : i % 3 * 0.08), { detail: 2.4, flat: 0.86, caps: false });
    shape.limb(first, m([0, y(b), z(b) + 0.0024]), m([0, y(b), z(b)]), r(b) + 0.0018, r(b) + 0.0018, SEAM, { detail: 3.4, flat: 0.86, caps: false });
  }
  shape.limb(first + 1, m([0.004, 0, -0.012]), m([-0.001, 0.001, -0.07]), 0.0335, 0.0415, SKIN, { detail: 1.8, flat: 0.42 });
  shape.limb(first + 1, m([0, -0.002, 0.03]), m([0.002, 0, -0.01]), 0.0265, 0.03, SKIN, { detail: 1.5, flat: 0.74 });
  shape.limb(first + 1, m([-0.018, -0.008, -0.004]), m([-0.03, -0.009, -0.03]), 0.017, 0.0145, SKIN, { detail: 1.2 }); // the ball of the thumb
  FINGERS.forEach(({ long, wide }, f) => long.forEach((l, k) => {
    const bone = first + 2 + f * 3 + k, end = wide * (0.95 - k * 0.12);
    shape.limb(bone, [0, 0, 0], [0, 0, -l], wide * (1 - k * 0.09), end, SKIN, { detail: 1.3 });
    // The nail is a flat shell lying on the fingertip.
    if (k === 2) shape.limb(bone, [0, end * 0.62, -l * 0.62], [0, end * 0.5, -l - end * 0.42], end * 0.6, end * 0.56, NAIL, { detail: 1.2, flat: 0.62 });
  }));
}

// The knife lies along y: blade up, handle down, its edge towards -z.
function knifeShape(shape, bone) {
  // The handle, wound with cord.
  const turns = 11;
  for (let i = 0; i < turns; i++) {
    const y = (t) => -0.062 + 0.114 * t, a = i / turns, b = (i + 1) / turns;
    shape.limb(bone, [0, y(a), 0], [0, y(b), 0], 0.0122, 0.0122, i % 2 ? CORD_LIGHT : CORD, { detail: 1.3, flat: 0.78, up: [1, 0, 0], caps: false });
  }
  shape.limb(bone, [0, -0.07, 0], [0, -0.064, 0], 0.0145, 0.0145, BRASS, { detail: 1.4, flat: 0.8, up: [1, 0, 0] });
  shape.limb(bone, [0, 0.056, 0.02], [0, 0.056, -0.022], 0.0065, 0.0065, BRASS, { detail: 1.1 });
  // A leaf-shaped blade: straight pieces that widen, then narrow to a point.
  const leaf = [[0.06, 0.0112], [0.1, 0.013], [0.15, 0.0142], [0.185, 0.0122], [0.21, 0.0082], [0.228, 0.0036], [0.236, 0]];
  for (let i = 1; i < leaf.length; i++) {
    const [y0, r0] = leaf[i - 1], [y1, r1] = leaf[i];
    shape.limb(bone, [0, y0, 0], [0, y1, 0], r0, r1, STEEL, { detail: 1.2 * Math.max(r0, r1) / 0.0142 + 0.3, flat: 0.17, up: [1, 0, 0], caps: false, bevel: 1 });
  }
}

// Everything a hand can hold has the same four parts: whole, cut open, its lid, and a piece on the tip of the knife.
// Where the right elbow is, seen from your eyes. The left one mirrors it. When the knife works on what you hold, the elbow is
// tucked in and low, so that your sleeve leaves the picture by the shortest way.
const ELBOW = new THREE.Vector3(0.27, -0.44, 0.02), TUCKED = new THREE.Vector3(0.28, -0.54, -0.12), AHEAD = new THREE.Vector3(0.33, -0.6, -0.38); // ahead: when it cuts into a wall
const mirrored = ({ at = [0, 0, 0], turn = [0, 0, 0] }) => ({ at: [-at[0], at[1], at[2]], turn: [turn[0], -turn[1], -turn[2]] });
const PARTS = 9; // bones of a held thing. As many as src/survive/show.js has, so both share one shader.
const WATER = { skin: mixColour(SKIN, hex('#6fa9b0'), 0.42), pale: mixColour(SKIN, hex('#8ecdd6'), 0.74), deep: hex('#86c3cc'), sheen: hex('#d9f0f1'), light: hex('#ffffff') };

export default {
  name: 'hands',
  order: 30,
  after: ['look', 'player', 'things'],
  start(core) {
    const { state, shared, files } = core, { camera, figures } = shared;
    const shaders = { vertex: files[VERT], fragment: files[FRAG] };
    const hands = new FigureShape(), blade = new FigureShape();
    handShape(hands, 0, 1); handShape(hands, PER_HAND, -1); knifeShape(blade, 0);
    const figure = new Figure(hands, PER_HAND * 2, shaders), knife = new Figure(blade, 1, shaders);
    const { sun, knife: spot } = shared.scene.island;
    // Things in your hands are lit a little from the front too, so they never turn into dark shapes.
    figure.sun.set(sun.x, sun.y + 0.25, sun.z).normalize(); knife.sun.copy(figure.sun);
    figures.add(figure.object, knife.object);

    // What the left hand holds. Each kind is made once, when it is needed first.
    const book = () => ({ foods: files['data/foods.json'], things: files['data/things.json'] }), made = new Map(), none = new THREE.Matrix4().makeScale(0, 0, 0);
    const figureOf = (thing, facts) => {
      const key = facts === book().things[thing.kind] ? thing.kind : `${thing.kind}/${thing.of}`; // leather is leather, whoever left it
      if (made.has(key)) return made.get(key);
      const shape = new FigureShape();
      if (facts.sheet) { made.set(key, { sheet: true, way: 'sheet' }); return made.get(key); } // drawn by src/quest/map.js
      // What goes with a bite has a bone of its own, from the fifth on.
      const bites = Math.max(0, ...(facts.shape ?? []).map((part) => part.bite ?? 0));
      [bites ? facts.shape.filter((part) => !part.bite) : facts.shape, facts.open, facts.lid, facts.bite, ...Array.from({ length: bites }, (_, i) => facts.shape.filter((part) => part.bite === i + 1))].forEach((parts, bone) => { if (parts) addThing(shape, bone, parts, facts.colours); });
      const one = { figure: new Figure(shape, PARTS, shaders), held: placed(facts.hold), other: placed(mirrored(facts.hold)), pose: facts.hold.thumb ? facts.hold : POSES.grip, way: facts.hold.way, bites, open: facts.hold.open ? { held: placed(facts.hold.open), other: placed(mirrored(facts.hold.open)), pose: facts.hold.open } : null }; // some things are held in another way once they are open
      one.figure.sun.copy(figure.sun); one.figure.object.visible = false; figures.add(one.figure.object); made.set(key, one);
      return one;
    };
    // Water in your hands (bone 0). The palms rise through its edge, so they give it its outline: wet skin, then shallow,
    // then deep. Glints lie across it, and a ripple runs over it: a pale ring (1) with water in it (2).
    const glints = /** @type {[number, number, number, number, number, number[]][]} */ ([[-0.017, 0.019, 0.013, 0.0022, 1.15, WATER.light], [-0.02, 0.009, 0.006, 0.0014, 0.9, WATER.light], [0.018, -0.024, 0.009, 0.0016, 1.25, WATER.sheen], [0.006, 0.03, 0.007, 0.0013, 1.5, WATER.sheen]]);
    const drops = new FigureShape(), lay = (bone, high, long, wide, colour, x = 0, z = 0, way = [0, 0, 1]) => drops.disc(bone, x, high, z, 0, 1, 0, long, colour, { across: wide, along: way });
    lay(0, 0, 0.05, 0.06, WATER.skin); lay(0, 0.0003, 0.046, 0.05, WATER.pale); lay(0, 0.0006, 0.038, 0.036, WATER.deep, 0, 0.001);
    lay(1, 0.0009, 0.036, 0.031, WATER.sheen); lay(2, 0.0012, 0.036, 0.031, WATER.deep);
    for (const [x, z, long, wide, turn, colour] of glints) lay(0, 0.0016, long, wide, colour, x, z, [Math.sin(turn), 0, Math.cos(turn)]);
    const water = new Figure(drops, PARTS, shaders); water.object.visible = false; figures.add(water.object);
    // The things of this island are made on the title screen, one per picture, so nothing stutters later and nobody waits for them.
    const plan = core.get('things');
    const soon = [...new Set(plan?.plants.map((plant) => plant.of))].flatMap((of) => [{ kind: 'food', of }, { kind: 'bait', of }]).concat(plan ? Object.keys(book().things).filter((kind) => kind !== 'bait').map((kind) => ({ kind, of: '' })) : []);
    const doing = makeDoing(), middle = vec(), target = vec(), rest = { spread: 0, low: 0, back: 0 }, inverse = new THREE.Matrix4();
    const sheet = new THREE.Matrix4(), fit = new THREE.Matrix4(), unpinch = PINCH.clone().invert(), tip = { x: 0, y: 0, up: 1 };
    let holding = null, heldFor = 0, open = 0;

    const root = new THREE.Matrix4(), m = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    const make = (out, x, y, z, rx, ry, rz, order = 'YXZ', size = 1) => out.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, /** @type {any} */ (order))), one.setScalar(size));
    const bend = [0, 1].map(() => ({ thumb: [0.15, 0.5, -1.1, 0.3, 0.2], fingers: FINGERS.slice(1).map(({ out }) => [0.4, 0.5, 0.3, out]) }));
    const lag = { x: 0, y: 0 }, push = { x: 0, y: 0 };
    // In a fight a hand moves freely: what it aims for, where it is shown, and how far the forearm bends away from the
    // hand (0 in line with it, 1 towards the elbow).
    const arms = [0, 1].map(() => ({ to: new THREE.Vector3(), turn: new THREE.Quaternion(), at: new THREE.Vector3(), now: new THREE.Quaternion(), free: 0, calm: 9, elbow: ELBOW.clone() }));
    const T = new THREE.Vector3(), E = new THREE.Vector3(), N = new THREE.Vector3(), basis = new THREE.Matrix4(), fore = new THREE.Matrix4(), q2 = new THREE.Quaternion();
    // How the knife lies in the hand: across the palm, under the bent fingers and the thumb, its tip leaning away from you.
    const held = make(new THREE.Matrix4(), 0, -0.0265, -0.083, 0.175, 0, Math.PI / 2 + 0.06, 'ZXY');
    // The other way round: turns a hand so that the blade points along T and its edge along E.
    held.extractBasis(N, T, E); E.negate();
    const HELD = new THREE.Matrix4().makeBasis(T, E, N.crossVectors(T, E)).transpose();
    const aim = (arm, tx, ty, tz, ex, ey, ez) => {
      T.set(tx, ty, tz).normalize(); E.set(ex, ey, ez).addScaledVector(T, -T.dot(E.set(ex, ey, ez))).normalize(); N.crossVectors(T, E);
      arm.turn.setFromRotationMatrix(basis.makeBasis(T, E, N).multiply(HELD));
    };
    // Points the blade along `tip`, so that the spot this far up the blade is at a point. The hand turns around the blade until
    // it goes on straight from the forearm, so the wrist is as natural as the blade allows, on any shape of screen.
    const reachWith = (arm, { tip: [x, y, z], point, reach, ahead }) => {
      const elbow = ahead ? AHEAD : TUCKED;
      arm.to.copy(point);
      for (let i = 0; i < 4; i++) {
        aim(arm, x, y, z, arm.to.x - elbow.x, arm.to.y - elbow.y, arm.to.z - elbow.z);
        arm.to.set(0, -0.0265, -0.083).applyQuaternion(arm.turn).negate().add(point).addScaledVector(T, -reach);
      }
    };
    // The point between the tips of the left thumb and first finger.
    const pads = (out) => { const tip = (f) => v.set(0, -0.743 * FINGERS[f].wide, -FINGERS[f].long[2] * 0.7).applyMatrix4(figure.bones[PER_HAND + 4 + f * 3]); out.copy(tip(0)).add(tip(1)).multiplyScalar(0.5); };
    let kick = 0, ache = 0, aside = 0;
    const undo = [core.on('fight', ({ name, detail }) => {
      if (name === 'judged' && detail.did === 'parry' && (detail.how === 'perfect' || detail.how === 'normal')) kick = detail.how === 'perfect' ? 1 : 0.55;
      if (name === 'wound' && detail.share === 1) ache = 1;
    })];
    let shown = state.mode === 'play' ? 1 : 0, lastYaw = 0, lastPitch = 0;

    // Moves the joints of one hand towards a pose, and places all of its bones.
    const pose = (hand, name, speed, dt) => {
      const goal = typeof name === 'string' ? POSES[name] : name, now = bend[hand], k = 1 - Math.exp(-speed * dt), first = hand * PER_HAND, mirror = hand ? -1 : 1, { bones } = figure;
      bones[first].copy(root); bones[first + 1].copy(root);
      const arm = arms[hand];
      if (arm.free > 0.01) { // the forearm reaches from the wrist to the elbow, out of sight below
        N.copy(arm.elbow).setX(arm.elbow.x * mirror).sub(arm.at).normalize();
        T.set(0, 1, 0).applyQuaternion(arm.now); T.addScaledVector(N, -T.dot(N)).normalize(); E.crossVectors(T, N);
        q2.setFromRotationMatrix(basis.makeBasis(E, T, N)); q.copy(arm.now).slerp(q2, arm.free * 0.92);
        T.set(0, 0, 0.02 * arm.free).applyQuaternion(arm.now).add(arm.at); // starts where the heel of the hand ends
        bones[first].multiplyMatrices(camera.matrixWorld, fore.compose(T, q, one.setScalar(1)));
      }
      FINGERS.forEach(({ at, long, out }, f) => {
        const from = f ? goal.fingers[f - 1] : goal.thumb, to = f ? now.fingers[f - 1] : now.thumb;
        for (let j = 0; j < to.length; j++) to[j] += ((from[j] ?? out) - to[j]) * k;
        for (let j = 0; j < 3; j++) {
          const bone = bones[first + 2 + f * 3 + j];
          if (j === 0) make(m, at[0] * mirror, at[1], at[2], -to[0], to[f ? 3 : 1] * mirror, f ? 0 : to[2] * mirror);
          else make(m, 0, 0, -long[j - 1], -to[f ? j : j + 2], 0, 0);
          bone.multiplyMatrices(j === 0 ? root : bones[first + 1 + f * 3 + j], m);
        }
      });
    };

    return {
      discs: figure.discs + knife.discs,
      // What each hand is made of, for the tests.
      parts: { figure, knife, made, water },
      file(path) {
        if (path === VERT || path === FRAG) for (const one of [figure, knife, water, ...[...made.values()].flatMap((m) => m.figure ?? [])]) one.setShaders(files[VERT], files[FRAG]);
        if (path === 'data/foods.json' || path === 'data/things.json') core.use(core.modules.get('hands').module);
      },
      frame(dt, blend) {
        if (core.ready && soon.length) { const thing = soon.shift(); figureOf(thing, about(thing, book())); }
        const p = state.player, { taking } = shared, holds = state.hands.right === 'knife', still = shared.stillness;
        shown += ((state.mode === 'title' ? 0 : 1) - shown) * (1 - Math.exp(-5 * dt));
        figure.object.visible = shown > 0.02;
        const turnX = clamp((p.yaw - lastYaw) / Math.max(dt, 1e-3) * 0.012, -0.05, 0.05), turnY = clamp((p.pitch - lastPitch) / Math.max(dt, 1e-3) * 0.012, -0.04, 0.04);
        lastYaw = p.yaw; lastPitch = p.pitch;
        const soft = 1 - Math.exp(-16 * dt);
        push.x += ((still ? 0 : turnX) - push.x) * soft; push.y += ((still ? 0 : turnY) - push.y) * soft; lag.x += (push.x - lag.x) * soft; lag.y += (push.y - lag.y) * soft; // twice, so it neither starts nor ends at once
        const { much, phase } = gait(p, blend), swing = still || !state.settings.bob ? 0 : much, dips = Math.sin(phase) ** 2 * swing, breath = still ? 0 : Math.sin((state.clock - (1 - blend) * STEP) * 1.4) * 0.003;
        // Hands sit near the lower corners on any screen shape.
        const wide = Math.tan(camera.fov * Math.PI / 360) * camera.aspect, spread = clamp(wide * 0.3, 0.118, 0.25), low = mix(-0.285, -0.178, smooth(0.45, 1.1, wide)), back = mix(-0.47, -0.41, smooth(0.45, 1.1, wide));
        const reach = taking ? Math.sin(clamp(taking.t / 0.95) * Math.PI) ** 1.2 : 0, hide = (1 - shown) * 0.32 + aside * 0.1, dodge = p.dodge ? Math.sin(clamp(p.dodge.t / 0.4) * Math.PI) : 0;
        aside += ((shared.reads && !shared.raised && !shared.doing ? 1 : 0) - aside) * (1 - Math.exp(-5 * dt)); // lower, while you stand before something written
        kick *= Math.exp(-8 * dt); ache *= Math.exp(-3.2 * dt);
        const swinging = p.attack && holds ? p.attack.t + (state.mode === 'play' ? blend * STEP : 0) : 9, { hit, length } = core.tuning.moves.swing, through = length * 0.68, busy = swinging < through, guarding = holds && p.guard;

        // What the left hand holds, and what both hands are doing with it.
        const now = shared.doing ?? null; let thing = now?.thing && now.what !== 'drop' && now.what !== 'pick' ? (now.made ? state.hands.left : now.thing) : state.hands.left;
        // What needs no opening is torn into your palm first, and chopped there.
        if (thing?.kind === 'food' && now?.what === 'cut' && book().foods[thing.of].torn) thing = { kind: 'bait', of: thing.of };
        const facts = thing ? about(thing, book()) : null, has = facts ? figureOf(thing, facts) : null;
        if (has !== holding) { if (holding?.figure) { holding.figure.object.visible = false; for (const bone of holding.figure.bones) bone.copy(none); } if (!(has?.sheet && holding?.sheet)) heldFor = 0; holding = has; }
        heldFor += dt;
        rest.spread = spread; rest.low = low; rest.back = back;
        if (has?.figure) { m.compose(arms[1].at, arms[1].now, one.setScalar(1)).multiply(has.held); middle.setFromMatrixPosition(m); }
        if (now?.target) target.set(now.target.x, now.target.y ?? 0, now.target.z).applyMatrix4(inverse.copy(camera.matrixWorld).invert());
        // Leather and maps are a sheet between thumb and fingers. It hangs low until you raise it to cut it or to read it.
        const flat = Boolean(has?.sheet), reads = flat && (Boolean(shared.raised) || now?.what === 'score' || now?.what === 'engrave');
        open = flat ? clamp(open + (reads ? dt : -dt) / 0.42) : 0;
        const up = smooth(0, 1, open); shared.sheetLow = 1 - up;
        if (flat) { sheetAt(rest, sheet, up); fit.multiplyMatrices(sheet, PINCH); }
        if (shared.chart && (now?.what === 'score' || now?.what === 'engrave')) shared.chart.tip(shared.chartLines ?? [], cutAt(now.t + 0.028, core.tuning.quest[now.what]), tip); // a little ahead, since the hand follows it
        // Something in the world to cut into, such as the door: the point of the knife, seen from your eyes.
        const wall = now?.surface ? tipOf(now.lines, cutAt(now.t + 0.028, core.tuning.quest[now.what]), tip) && target.copy((shared.knifeTip ??= vec()).set(tip.x, tip.y, 0.004 + 0.05 * tip.up).applyMatrix4(now.surface)).applyMatrix4(inverse.copy(camera.matrixWorld).invert()) : null;
        const act = now ? doing({ ...now, t: now.t + (state.mode === 'play' ? blend * STEP : 0) }, { thing: middle, frame: rest, food: now.thing ? book().foods[now.thing.of] : null, tuning: core.tuning.survive, lefty: Boolean(state.hands.left), target, sheet: open > 0.6 ? sheet : null, tip, wall }) : null;
        // The left hand moves first: the knife follows what it holds.
        for (let hand = 1; hand >= 0; hand--) {
          const mirror = hand ? -1 : 1, step = Math.sin(phase + (hand ? Math.PI : 0)) * swing, grips = hand === 0 && (holds || (taking?.t ?? 0) > 0.36), r = hand === 0 ? reach : 0;
          const x = spread * mirror + lag.x + step * 0.008 * mirror - r * spread * 0.7, y = low + breath + lag.y - dips * 0.012 - hide - r * 0.12 - dodge * 0.02, z = back - step * 0.035 - r * 0.2 + dodge * 0.04;
          if (hand === 0 && !holds && !taking) make(m, x, y, z, 0.42, 0.2, -0.95);
          else if (hand === 0) make(m, x, y, z, mix(0.42, -0.5, r) + step * 0.05, mix(0.42, 0.1, r), mix(-1.18, -0.9, r));
          else if (has?.way === 'cup') make(m, x + 0.012, y + 0.012, z, 0.36 - step * 0.05, -0.34, Math.PI - 0.3); // palm up
          else if (has?.way === 'hang') make(m, x + 0.02, y + 0.125, z, 0.74 - step * 0.05, -0.55, 1.14); // high enough to see what hangs from it
          else if (has?.figure) make(m, x + 0.004, y, z, (has.way === 'grip' ? 0 : 0.42) - step * 0.05, -0.42, 1.18);
          else make(m, x, y, z, 0.42 - step * 0.05, -0.2, 0.95);
          const arm = arms[hand], fights = (hand === 0 && busy) || guarding, works = !fights && act ? act[hand ? 'left' : 'right'] : null;
          arm.calm = fights || works ? 0 : arm.calm + dt;
          m.decompose(arm.to, arm.turn, one);
          if (hand === 1 && flat && !fights) { fit.decompose(arm.to, arm.turn, one); const calm = mix(0.6, 0.2, up); arm.to.x += lag.x * calm + step * 0.006 * calm; arm.to.y += (breath + lag.y - dips * 0.013) * calm - hide; } // almost still while you read it
          if (hand === 0 && !works && up) { asideOf(rest, E); arm.to.lerp(E, up); } // the knife leaves the map in view
          if (hand === 0 && busy) {
            // The blade is drawn back, swings past you, and points ahead when it arrives. A hit at the wrong time throws it back.
            const { x: dx, y: dy, bounced } = p.attack, a = bounced && swinging > hit ? mix(-0.05, -0.95, smooth(0, 0.2, swinging - hit)) : mix(-1.2, 1.35, smooth(hit - 0.09, hit + 0.1, swinging)) + 0.2 * smooth(hit + 0.1, through, swinging), sin = Math.sin(a), cos = Math.cos(a), along = mix(-0.12, 0.15, (a + 1.15) / 2.5);
            arm.to.set(spread * 0.4 + dx * along * 1.25 + lag.x, low * 0.62 + dy * along, -0.5 - 0.1 * cos);
            aim(arm, dx * sin, dy * sin + 0.85 * cos, -0.62 * cos, dx * cos, dy * cos - 0.5 * sin, -0.55);
          } else if (guarding && hand === 0) {
            arm.to.set(spread * 0.62 + kick * 0.03, low * 0.4 + kick * 0.03, -0.37 + kick * 0.09);
            aim(arm, -0.94, 0.34 - kick * 0.2, -0.1 + kick * 0.3, 0.1, 0.5, -0.86);
          } else if (guarding) { if (has) arm.to.y += 0.03 + kick * 0.02; else make(m, -spread * 0.8, low * 0.62, -0.36 + kick * 0.07, 0.95, -0.3, 0.7).decompose(arm.to, arm.turn, one); } else if (works) {
            if (works.tip) reachWith(arm, works);
            else if (works.turn) make(m, works.at.x, works.at.y, works.at.z, ...works.turn).decompose(arm.to, arm.turn, one);
            else arm.to.copy(works.at);
          }
          else if (kick > 0.02 || ache > 0.02) { arm.to.y += kick * 0.05 - ache * 0.09; arm.to.z += kick * 0.1 + ache * 0.05; arm.to.x += mirror * ache * 0.05; }
          const rate = hand === 1 && open > 0 && open < 1 && !fights ? 60 : fights ? (busy ? (swinging < hit - 0.09 ? 34 : 70) : 48) : works ? works.rate ?? 26 : arm.calm > 0.7 ? 1e3 : 6 + 36 * arm.calm, soon = 1 - Math.exp(-rate * dt);
          arm.at.lerp(arm.to, soon); arm.elbow.lerp(works?.tip ? (works.ahead ? AHEAD : TUCKED) : ELBOW, soon); arm.now.slerp(arm.turn, soon); arm.free += ((fights || works?.tip || works?.bent || (hand === 1 && flat) ? 1 : 0) - arm.free) * soon;
          root.multiplyMatrices(camera.matrixWorld, m.compose(arm.at, arm.now, one.setScalar(1)));
          const opened = Boolean(hand === 1 && has?.open && act?.opens && !now.made), cups = act?.cups && works && !(hand && has);
          pose(hand, cups ? 'scoop' : hand === 0 && act?.halves ? (act.open && has.open ? has.open : has).pose : hand === 1 && flat ? 'pinch' : hand === 1 && has && !act?.gone ? (opened ? has.open.pose : has.pose) : grips ? 'grip' : r > 0.05 || (guarding && hand === 1) || (hand === 1 && (now?.what === 'pick' || act?.catches)) ? 'reach' : 'rest', hand === 1 && heldFor < 0.3 ? 24 : 16, dt);
          if (hand === 0 && holds) knife.bones[0].multiplyMatrices(root, held);
          if (hand === 1) shared.palm = act?.catches ? (shared.palm ?? vec()).set(0, -0.06, -0.065).applyMatrix4(root) : null; // where something falls into it
          if (hand === 1 && has?.figure) {
            const { bones } = has.figure;
            for (let i = 0; i < 4 + has.bites; i++) bones[i].copy(none);
            m.multiplyMatrices(root, opened ? has.open.held : has.held);
            if (has.way === 'hang') { // it hangs down from between thumb and first finger, and swings as you move
              const swings = still ? 0 : clamp(-lag.x * 7, -0.5, 0.5) + 0.05 * Math.sin(state.clock * 1.6) + step * 0.12;
              pads(T); m.compose(T, q.setFromEuler(e.set(still ? 0 : clamp(lag.y * 4, -0.3, 0.3) + dips * 0.08, p.yaw + 0.5, swings, 'YXZ')), one.setScalar(1));
            }
            // A thing you pick comes to your hand, if your arm doesn't quite reach it.
            if (now?.what === 'pick' && heldFor < 0.14) { T.setFromMatrixPosition(m); E.set(now.target.x, now.target.y ?? T.y, now.target.z).lerp(T, smooth(0, 0.14, heldFor)); m.setPosition(E); }
            const cutOpen = act?.open && facts.open && !now.made;
            if (act?.winds && !cutOpen) m.scale(one.setScalar(1 - 0.5 * act.winds)); // what is wound up gets shorter
            if (!act?.gone) { bones[cutOpen ? 1 : 0].copy(m); for (let i = 0; i < has.bites; i++) if (!cutOpen && !(now?.what === 'eat' && now.step > i)) bones[4 + i].copy(m); }
            if (cutOpen && act.lid < 1 && facts.lid && !act.halves) { // the lid flies off to the left
              const t = act.lid; make(bones[2], -0.36 * t ** 1.35, 0.012 + 0.33 * t - 0.64 * t * t, 0.03 * t * t, 0.4 * t * t, 0, Math.PI + 2.2 * t ** 2.5); bones[2].premultiply(m);
            }
            has.figure.object.visible = shown > 0.02;
            (shared.leftHand ??= vec()).setFromMatrixPosition(m);
          }
          if (hand === 0 && has?.figure && act?.halves) { const { bones } = has.figure; if (act.open) bones[2].multiplyMatrices(root, (has.open ?? has).other); else bones[2].copy(none); } // the other half of what you tore open
          if (hand === 0 && has && act?.bite) knife.bones[0].decompose(T, q, one), has.figure.bones[3].compose(T.add(E.set(0, 0.222, 0).applyQuaternion(q)), q, one.setScalar(1));
        }
        // The sheet stays in your fingers, wherever the hand is on its way.
        if (flat && shown > 0.02) {
          (shared.sheet ??= new THREE.Matrix4()).multiplyMatrices(camera.matrixWorld, m.compose(arms[1].at, arms[1].now, one.setScalar(1))).multiply(unpinch);
          T.setFromMatrixPosition(shared.sheet);
          if (now?.what === 'pick' && heldFor < 0.14 && now.target) shared.sheet.setPosition(E.set(now.target.x, now.target.y ?? T.y, now.target.z).lerp(T, smooth(0, 0.14, heldFor)));
          (shared.leftHand ??= vec()).copy(T);
        } else shared.sheet = null;
        // The water lies in the hollow of your hands and tilts with them. It sinks as you drink.
        water.object.visible = Boolean(act?.water && act.cups);
        if (act?.cups) {
          const { both } = act; target.copy(arms[0].at); if (both) target.lerp(arms[1].at, 0.5);
          const { turn, roll } = both ? CUPPED : ONE_PALM, { water: full, ripple } = act, size = both ? 1 : 0.62, [surface, ring, inner] = water.bones;
          q2.copy(arms[0].now).multiply(q.setFromEuler(e.set(0, turn, roll - Math.PI, 'XYZ')).invert()); // how the bowl as a whole is tilted
          v.set(0, mix(both ? 0.004 : 0.013, both ? 0.0135 : 0.0165, full), -0.088).applyQuaternion(q2).add(target);
          surface.multiplyMatrices(camera.matrixWorld, m.compose(v, q2, one.set(size, 1, size)));
          water.sun.set(0.4, 0.9, 0.2).applyQuaternion(q2).transformDirection(camera.matrixWorld); // always lit the same, or its colour would jump as it tilts
          (shared.cupped ??= vec()).setFromMatrixPosition(surface);
          if (ripple > 0 && ripple < 1) { const wide = mix(0.2, 1, ripple), thin = wide * mix(0.6, 0.985, ripple); ring.copy(surface).scale(v.set(wide, 1, wide)); inner.copy(surface).scale(v.set(thin, 1, thin)); } else { ring.copy(none); inner.copy(none); }
        }
        const { knife: lying } = state.things;
        if (!holds && lying) make(knife.bones[0], lying.x, lying.y + 0.34, lying.z, Math.PI - 0.42, spot.yaw, 0, 'YXZ', 1.5); // point down, its tip in the sand
        knife.object.visible = !holds || (shown > 0.02 && act?.knife !== false);
      },
      stop() { for (const run of undo) run(); figure.dispose(); knife.dispose(); water.dispose(); for (const { figure: one } of made.values()) one?.dispose(); },
    };
  },
};
