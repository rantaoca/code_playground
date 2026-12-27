// Your two hands and what they hold, drawn as solid figures. The knife in the sand uses the same shape as the one in your hand.
import * as THREE from 'three';
import { STEP } from '../core.js';
import { clamp, hex, mix, mixColour, smooth, TAU } from '../lib/math.js';
import { Figure, FigureShape } from '../look/figures.js';
import { about } from '../survive/rules.js';
import { addThing, placed } from '../survive/shapes.js';
import { makeDoing, vec } from './doing.js';

const SKIN = hex('#dba884'), NAIL = mixColour(SKIN, [1, 0.93, 0.9], 0.6), LINEN = hex('#f1e7d3'), SEAM = hex('#c7b59c'), STEEL = hex('#e3ebee'), CORD = hex('#7d4450'), CORD_LIGHT = hex('#b98a86'), BRASS = hex('#cdb27a');
const VERT = 'src/look/shaders/figure.vert.glsl', FRAG = 'src/look/shaders/figure.frag.glsl';

// One hand: forearm, palm, then three bones for each finger, thumb first. In its own space the fingers point to -z,
// the back of the hand faces +y, and the thumb of the right hand is on the -x side. out spreads a finger sideways.
const PER_HAND = 17;
const FINGERS = [
  { at: [-0.034, -0.008, -0.022], long: [0.036, 0.03, 0.024], wide: 0.0118 },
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
  // A hand that scoops up water: close together, so nothing runs out.
  scoop: { thumb: [0.62, 0.12, -0.7, 0.1, 0.15], fingers: [[0.3, 0.42, 0.3], [0.32, 0.46, 0.32], [0.34, 0.46, 0.32], [0.4, 0.48, 0.34]] },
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
const PARTS = 9; // bones of a held thing. As many as src/survive/show.js has, so both share one shader.
const WATER = { bright: '#d9f0f4', deep: '#9cd0d8' };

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
      [facts.shape, facts.open, facts.lid, facts.bite].forEach((parts, bone) => { if (parts) addThing(shape, bone, parts, facts.colours); });
      const one = { figure: new Figure(shape, PARTS, shaders), held: placed(facts.hold), pose: facts.hold.thumb ? facts.hold : POSES.grip, way: facts.hold.way };
      one.figure.sun.copy(figure.sun); one.figure.object.visible = false; figures.add(one.figure.object); made.set(key, one);
      return one;
    };
    const drops = new FigureShape();
    addThing(drops, 0, [{ a: [-0.012, 0, 0.004], b: [0.012, 0, -0.004], r: [0.03, 0.028], paint: 'deep', flat: 0.3 }, { a: [-0.008, 0.0042, -0.004], b: [0.01, 0.0042, -0.008], r: [0.02, 0.019], paint: 'bright', flat: 0.3 }], WATER);
    const water = new Figure(drops, PARTS, shaders); water.sun.copy(figure.sun); water.object.visible = false; figures.add(water.object);
    // The things of this island are made now, so nothing stutters later.
    const plan = core.get('things');
    const soon = [...new Set(plan?.plants.map((plant) => plant.of))].flatMap((of) => [{ kind: 'food', of }, { kind: 'bait', of }]).concat(plan ? Object.keys(book().things).filter((kind) => kind !== 'bait').map((kind) => ({ kind, of: '' })) : []);
    for (const thing of soon) figureOf(thing, about(thing, book()));
    const doing = makeDoing(), middle = vec(), target = vec(), rest = { spread: 0, low: 0, back: 0 }, inverse = new THREE.Matrix4();
    let holding = null, heldFor = 0;

    const root = new THREE.Matrix4(), m = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    const make = (out, x, y, z, rx, ry, rz, order = 'YXZ', size = 1) => out.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, /** @type {any} */ (order))), one.setScalar(size));
    const bend = [0, 1].map(() => ({ thumb: [0.15, 0.5, -1.1, 0.3, 0.2], fingers: FINGERS.slice(1).map(() => [0.4, 0.5, 0.3]) }));
    const lag = { x: 0, y: 0 };
    // In a fight a hand moves freely: what it aims for, where it is shown, and how far the forearm bends away from the
    // hand (0 in line with it, 1 towards the elbow).
    const arms = [0, 1].map(() => ({ to: new THREE.Vector3(), turn: new THREE.Quaternion(), at: new THREE.Vector3(), now: new THREE.Quaternion(), free: 0, calm: 9 }));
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
    // Points the blade along (tx, ty, tz) with its edge along (ex, ey, ez), so that the spot this far up the blade is at a point.
    const reachWith = (arm, to) => {
      const [x, y, z] = to.tip, [a, b, c] = to.edge;
      aim(arm, x, y, z, a, b, c);
      T.set(x, y, z).normalize();
      arm.to.set(0, -0.0265, -0.083).applyQuaternion(arm.turn).negate().add(to.point).addScaledVector(T, -to.reach);
    };
    let kick = 0, ache = 0;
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
        N.set(0.27 * mirror, -0.44, 0.02).sub(arm.at).normalize();
        T.set(0, 1, 0).applyQuaternion(arm.now); T.addScaledVector(N, -T.dot(N)).normalize(); E.crossVectors(T, N);
        q2.setFromRotationMatrix(basis.makeBasis(E, T, N)); q.copy(arm.now).slerp(q2, arm.free * 0.92);
        T.set(0, 0, 0.02 * arm.free).applyQuaternion(arm.now).add(arm.at); // starts where the heel of the hand ends
        bones[first].multiplyMatrices(camera.matrixWorld, fore.compose(T, q, one.setScalar(1)));
      }
      FINGERS.forEach(({ at, long, out }, f) => {
        const from = f ? goal.fingers[f - 1] : goal.thumb, to = f ? now.fingers[f - 1] : now.thumb;
        for (let j = 0; j < to.length; j++) to[j] += (from[j] - to[j]) * k;
        for (let j = 0; j < 3; j++) {
          const bone = bones[first + 2 + f * 3 + j];
          if (j === 0) make(m, at[0] * mirror, at[1], at[2], -to[0], (f ? out : to[1]) * mirror, f ? 0 : to[2] * mirror);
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
        if (path === VERT || path === FRAG) for (const one of [figure, knife, water, ...[...made.values()].map((m) => m.figure)]) one.setShaders(files[VERT], files[FRAG]);
        if (path === 'data/foods.json' || path === 'data/things.json') core.use(core.modules.get('hands').module);
      },
      frame(dt, blend) {
        const p = state.player, { taking } = shared, holds = state.hands.right === 'knife', still = shared.stillness;
        shown += ((state.mode === 'title' ? 0 : 1) - shown) * (1 - Math.exp(-5 * dt));
        figure.object.visible = shown > 0.02;
        const turnX = clamp((p.yaw - lastYaw) / Math.max(dt, 1e-3) * 0.012, -0.05, 0.05), turnY = clamp((p.pitch - lastPitch) / Math.max(dt, 1e-3) * 0.012, -0.04, 0.04);
        lastYaw = p.yaw; lastPitch = p.pitch;
        const soft = 1 - Math.exp(-9 * dt);
        lag.x += ((still ? 0 : turnX) - lag.x) * soft; lag.y += ((still ? 0 : turnY) - lag.y) * soft;
        const swing = still || !state.settings.bob ? 0 : clamp(p.speed / 5), beat = p.stride * 2.05, breath = still ? 0 : Math.sin(state.clock * 1.4) * 0.003;
        // Hands sit near the lower corners on any screen shape.
        const wide = Math.tan(camera.fov * Math.PI / 360) * camera.aspect, spread = clamp(wide * 0.3, 0.118, 0.25), low = mix(-0.285, -0.178, smooth(0.45, 1.1, wide)), back = mix(-0.47, -0.41, smooth(0.45, 1.1, wide));
        const reach = taking ? Math.sin(clamp(taking.t / 0.95) * Math.PI) ** 1.2 : 0, hide = (1 - shown) * 0.32, dodge = p.dodge ? Math.sin(clamp(p.dodge.t / 0.4) * Math.PI) : 0;
        kick *= Math.exp(-8 * dt); ache *= Math.exp(-3.2 * dt);
        const swinging = p.attack && holds ? p.attack.t + (state.mode === 'play' ? blend * STEP : 0) : 9, bounced = p.attack?.length > core.tuning.moves.swing.length + 0.01, guarding = holds && p.guard;
        const busy = swinging < 0.27 || (bounced && swinging < 0.42);

        // What the left hand holds, and what both hands are doing with it.
        const now = shared.doing ?? null, thing = now?.thing && now.what !== 'drop' && now.what !== 'pick' ? (now.made ? state.hands.left : now.thing) : state.hands.left;
        const facts = thing ? about(thing, book()) : null, has = facts ? figureOf(thing, facts) : null;
        if (has !== holding) { if (holding) holding.figure.object.visible = false; holding = has; heldFor = 0; }
        heldFor += dt;
        rest.spread = spread; rest.low = low; rest.back = back;
        if (has) { m.compose(arms[1].at, arms[1].now, one.setScalar(1)).multiply(has.held); middle.setFromMatrixPosition(m); }
        if (now?.target) target.set(now.target.x, now.target.y ?? 0, now.target.z).applyMatrix4(inverse.copy(camera.matrixWorld).invert());
        const act = now ? doing({ ...now, t: now.t + (state.mode === 'play' ? blend * STEP : 0) }, { thing: middle, frame: rest, food: now.thing ? book().foods[now.thing.of] : null, tuning: core.tuning.survive, lefty: Boolean(state.hands.left), target }) : null;
        // The left hand moves first: the knife follows what it holds.
        for (let hand = 1; hand >= 0; hand--) {
          const mirror = hand ? -1 : 1, step = Math.sin(beat + (hand ? Math.PI : 0)) * swing, grips = hand === 0 && (holds || (taking?.t ?? 0) > 0.36), r = hand === 0 ? reach : 0;
          const x = spread * mirror + lag.x + step * 0.008 * mirror - r * spread * 0.7, y = low + breath + lag.y - Math.abs(step) * 0.012 - hide - r * 0.12 - dodge * 0.02, z = back - step * 0.035 - r * 0.2 + dodge * 0.04;
          if (hand === 0 && !holds && !taking) make(m, x, y, z, 0.42, 0.2, -0.95);
          else if (hand === 0) make(m, x, y, z, mix(0.42, -0.5, r) + step * 0.05, mix(0.42, 0.1, r), mix(-1.18, -0.9, r));
          else if (has?.way === 'cup') make(m, x + 0.012, y + 0.012, z, 0.36 - step * 0.05, -0.34, Math.PI - 0.3); // palm up
          else if (has) make(m, x + 0.004, y, z, (has.way === 'grip' ? 0 : 0.42) - step * 0.05, -0.42, 1.18);
          else make(m, x, y, z, 0.42 - step * 0.05, -0.2, 0.95);
          const arm = arms[hand], fights = (hand === 0 && busy) || guarding, works = !fights && act ? act[hand ? 'left' : 'right'] : null;
          arm.calm = fights || works ? 0 : arm.calm + dt;
          m.decompose(arm.to, arm.turn, one);
          if (hand === 0 && busy) {
            // The blade swings from behind the way of the swipe to beyond it, and points ahead when it arrives.
            const { x: dx, y: dy } = p.attack, { hit } = core.tuning.moves.swing, a = swinging < 0.03 ? -1.15 : bounced && swinging > hit ? mix(-0.05, -0.95, smooth(0, 0.2, swinging - hit)) : mix(-1.15, 1.35, smooth(0.03, hit * 2 - 0.02, swinging)), sin = Math.sin(a), cos = Math.cos(a), along = mix(-0.12, 0.15, (a + 1.15) / 2.5);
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
          const rate = fights ? (busy ? 70 : 48) : works ? 26 : arm.calm > 0.7 ? 1e3 : 10 + 30 * arm.calm, soon = 1 - Math.exp(-rate * dt);
          arm.at.lerp(arm.to, soon); arm.now.slerp(arm.turn, soon); arm.free += ((fights || works?.tip || works?.bent ? 1 : 0) - arm.free) * soon;
          root.multiplyMatrices(camera.matrixWorld, m.compose(arm.at, arm.now, one.setScalar(1)));
          const cups = act?.cups && works && !(hand && has);
          pose(hand, cups ? 'scoop' : hand === 1 && has && !act?.gone ? has.pose : grips ? 'grip' : r > 0.05 || (guarding && hand === 1) || (hand === 1 && now?.what === 'pick') ? 'reach' : 'rest', hand === 1 && heldFor < 0.3 ? 24 : 16, dt);
          if (hand === 0 && holds) knife.bones[0].multiplyMatrices(root, held);
          if (hand === 1 && has) {
            const { bones } = has.figure;
            for (let i = 0; i < 4; i++) bones[i].copy(none);
            m.multiplyMatrices(root, has.held);
            // A thing you pick comes to your hand, if your arm doesn't quite reach it.
            if (now?.what === 'pick' && heldFor < 0.14) { T.setFromMatrixPosition(m); E.set(now.target.x, now.target.y ?? T.y, now.target.z).lerp(T, smooth(0, 0.14, heldFor)); m.setPosition(E); }
            const open = act?.open && facts.open && !now.made;
            if (!act?.gone) bones[open ? 1 : 0].copy(m);
            if (open && act.lid < 1 && facts.lid) { // the lid flies off to the left
              const t = act.lid; make(bones[2], -0.36 * t ** 1.35, 0.012 + 0.33 * t - 0.64 * t * t, 0.03 * t * t, 0.4 * t * t, 0, Math.PI + 2.2 * t ** 2.5); bones[2].premultiply(m);
            }
            has.figure.object.visible = shown > 0.02;
            (shared.leftHand ??= vec()).setFromMatrixPosition(m);
          }
          if (hand === 0 && has && act?.bite) knife.bones[0].decompose(T, q, one), has.figure.bones[3].compose(T.add(E.set(0, 0.222, 0).applyQuaternion(q)), q, one.setScalar(1));
        }
        // The water between your hands.
        water.object.visible = Boolean(act?.water && act.cups);
        if (water.object.visible) {
          const { both } = act; target.copy(arms[0].at); if (both) target.lerp(arms[1].at, 0.5);
          make(m, target.x - (both ? 0 : 0.004), target.y + 0.012 * act.water, target.z - 0.085, 0.1, 0, 0, 'YXZ', 0.55 + 0.45 * act.water);
          water.bones[0].multiplyMatrices(camera.matrixWorld, m);
        }
        const { knife: lying } = state.things;
        if (!holds && lying) make(knife.bones[0], lying.x, lying.y + 0.34, lying.z, Math.PI - 0.42, spot.yaw, 0, 'YXZ', 1.5); // point down, its tip in the sand
        knife.object.visible = !holds || (shown > 0.02 && act?.knife !== false);
      },
      stop() { for (const run of undo) run(); figure.dispose(); knife.dispose(); water.dispose(); for (const { figure: one } of made.values()) one.dispose(); },
    };
  },
};
