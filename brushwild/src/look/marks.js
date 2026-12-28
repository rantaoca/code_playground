// The crisp marks over the painting: warnings, bars, the ink of a parry, the trail of your knife, splashes and stars.
// They are drawn at full sharpness after the paper, all in one call. Orange is only used for warnings.
// - Lasting marks (the warning, the bars) are worked out anew for each picture, from the fight itself.
// - Passing marks are thrown with add() and live for a moment.
import * as THREE from 'three';
import { clamp, ease, hex, mix, mixColour, smooth, TAU } from '../lib/math.js';
import { rng } from '../lib/random.js';
import { FULL } from '../player/moves.js';

const SHADER = 'src/look/shaders/marks.glsl', MOST = 96, FLOATS = 16;
const RING = 0, BURST = 1, INKRING = 2, SLASH = 3, DROP = 4, BAR = 5, STAR = 6, WEDGE = 7, PUFF = 8;
const ORANGE = hex('#ea580c'), INK = [0.11, 0.09, 0.14], WHITE = [1, 0.995, 0.97], MIST = [0.93, 0.95, 0.96], DUST = [0.9, 0.85, 0.76], BALANCE = hex('#5f74ad'), WATER = hex('#2f8fb8'), DRY = hex('#9a6b52'), QUENCHED = hex('#4fc3d9'), HUSK = ['#f3e6cb', '#8a6a5c'].map((one) => hex(one)), SEA = hex('#9cd0d8'), MUD = ['#4c465e', '#6f6679', '#8d8396'].map((one) => hex(one)), SHARP = hex('#bfe6ff'), GRASS = ['#8fbf4a', '#5d9440', '#c7cf6a'].map(hex), BARK = ['#dcc6a8', '#b59a84', '#7d6f7d'].map(hex);

export default {
  name: 'marks',
  order: 89, // right before the picture is drawn. They lie on top of the paper, see look.js
  after: ['look', 'fight'],
  start(core) {
    const { files, shared, state } = core, { camera } = shared, random = rng(77);
    const data = new Float32Array(MOST * FLOATS), buffer = new THREE.InstancedInterleavedBuffer(data, FLOATS).setUsage(THREE.DynamicDrawUsage), geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('corner', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2));
    ['place', 'shape', 'more', 'tint'].forEach((name, i) => geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4)));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const parts = files[SHADER].split('//--');
    const material = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: parts[0], fragmentShader: parts[1], transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, uniforms: { size: { value: new THREE.Vector2(1, 1) }, ratio: { value: 1 } } });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 1; shared.page.add(mesh);

    // Passing marks. The list is as long as it gets and never grows.
    const passing = Array.from({ length: 56 }, () => ({ kind: 0, t: 1, life: 0, x: 0, y: 0, vx: 0, vy: 0, fall: 0, w: 0, h: 0, turn: 0, a: 0, b: 0, c: 0, d: 0, seed: 0, alpha: 1, colour: INK }));
    let quench = 0, next = 0, n = 0, width = 1, height = 1, safe = { top: 0, right: 0, bottom: 0, left: 0 };
    const add = (kind, x, y, w, h, life, more) => { const one = passing[next = (next + 1) % passing.length]; Object.assign(one, { kind, x, y, w, h, life, t: 0, vx: 0, vy: 0, fall: 0, turn: 0, a: 0, b: 0, c: 0, d: 0, seed: random(), alpha: 1, colour: INK }, more); return one; };
    const put = (kind, x, y, w, h, progress, alpha, turn, a, b, c, d, colour, seed) => {
      if (n >= MOST || alpha <= 0.004) return;
      const o = n++ * FLOATS;
      data[o] = x; data[o + 1] = y; data[o + 2] = w; data[o + 3] = h; data[o + 4] = kind; data[o + 5] = progress; data[o + 6] = alpha; data[o + 7] = turn;
      data[o + 8] = a; data[o + 9] = b; data[o + 10] = c; data[o + 11] = d; data[o + 12] = colour[0]; data[o + 13] = colour[1]; data[o + 14] = colour[2]; data[o + 15] = seed;
    };

    // Where a point of the world is on the screen, in CSS pixels. ahead is how many metres in front of you.
    const v = new THREE.Vector3(), spot = { x: 0, y: 0, ahead: 0, wide: 0, inside: false };
    const project = (x, y, z) => {
      const e = camera.projectionMatrix.elements;
      v.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
      spot.ahead = -v.z; spot.wide = v.x;
      const w = Math.max(0.05, Math.abs(v.z));
      spot.x = (0.5 + v.x * e[0] / w * 0.5) * width; spot.y = (0.5 - v.y * e[5] / w * 0.5) * height;
      spot.inside = v.z < -0.05 && spot.x > 26 && spot.x < width - 26 && spot.y > 20 && spot.y < height - 20;
      return spot;
    };
    const scale = (far) => camera.projectionMatrix.elements[5] * height / 2 / Math.max(0.6, far); // CSS pixels per metre there

    const resize = () => {
      width = innerWidth; height = innerHeight;
      const style = getComputedStyle(document.documentElement), read = (name) => { const probe = document.createElement('i'); probe.style.cssText = `position:absolute;visibility:hidden;width:${style.getPropertyValue(name) || '0px'}`; document.body.append(probe); const w = probe.offsetWidth; probe.remove(); return w; };
      safe = { top: read('--top'), right: read('--right'), bottom: read('--bottom'), left: read('--left') };
    };
    resize();

    // What the bars show follows the real numbers: the lost part stays for a moment, then runs off.
    const mine = { left: 1, lost: 1, wait: 0, shown: 0 }, drink = { left: 1, lost: 1, wait: 0 }, its = { left: 1, lost: 1, wait: 0, shown: 0, balance: 0, me: null, bright: 0 };
    const follow = (bar, share, dt) => {
      if (share < bar.left - 0.001) bar.wait = 0.55;
      bar.left = share > bar.left ? ease(bar.left, share, 5, dt) : share;
      if ((bar.wait -= dt) < 0) bar.lost = Math.max(bar.left, bar.lost - dt * 0.9);
      bar.lost = Math.max(bar.lost, bar.left);
    };

    // --- What happens in a fight, as marks ---
    const boost = () => clamp(Math.min(width, height) / 390, 0.9, 1.5);
    const splash = (x, y, many, colours, force, way = null, big = 1) => {
      const k = boost();
      for (let i = 0; i < many; i++) {
        const w = way ? Math.atan2(way.y, way.x) + (random() - 0.5) * 1.7 : random() * TAU, go = force * (0.35 + 0.9 * random()) * k, r = (5 + 13 * random() * random()) * big * k;
        add(DROP, x + Math.cos(w) * (r * 1.8 + 12 * k), y + Math.sin(w) * (r * 1.8 + 12 * k), r * (1.7 + 1.5 * random()), r * 0.62, 0.32 + 0.3 * random(), { vx: Math.cos(w) * go, vy: Math.sin(w) * go, fall: 520 * k, turn: w, a: 1.4, colour: colours[i % colours.length] });
      }
    };
    const paints = (me) => { const { colours } = me.entry.animal.traits.coat; return [colours[0], colours[3], colours[1], INK]; };
    const snout = (me) => { const { rig } = me, [x, y, z] = rig.point(rig.index.head, rig.skull); return project(x, y, z); };
    let hurt = 0, flash = null, puffs = 0, puffSide = 1, lastSwing = null, dusty = 0, dustWait = 0;
    const seen = {
      hit({ how }, me) {
        const at = snout(me), way = lastSwing ? { x: lastSwing.x, y: -lastSwing.y } : null;
        const x = clamp(at.x, 40, width - 40), y = clamp(at.y, 60, height - 60) + 10;
        if (how === 'glance') { for (let i = 0; i < 4; i++) { const w = random() * TAU; add(STAR, x + Math.cos(w) * 14, y + Math.sin(w) * 14, 9, 9, 0.18, { vx: Math.cos(w) * 240, vy: Math.sin(w) * 240, turn: random(), colour: MIST }); } return; }
        splash(x, y, how === 'stun' ? 22 : 15, paints(me), how === 'stun' ? 620 : 480, way, how === 'stun' ? 1.35 : 1);
        if (how === 'stun') add(INKRING, x, y, 170, 170, 0.3, { a: 20, b: 120, c: 16 });
      },
      judged(entry, me) {
        const { how, did } = entry;
        if (entry.sharp) { // it only counted because of what you ate: a thin ring with a glint on it
          const k = boost(), x = width / 2, y = height * 0.5, r = Math.min(width, height) * 0.36;
          add(INKRING, x, y, r * 2.4, r * 2.4, 0.55, { a: r * 0.82, b: r, c: 5 * k, colour: SHARP });
          for (let i = 0; i < 3; i++) { const w = -0.9 + i * 2.1; add(STAR, x + Math.cos(w) * r * 0.9, y + Math.sin(w) * r * 0.9, (i ? 15 : 26) * k, (i ? 15 : 26) * k, 0.42 + 0.06 * i, { turn: 0.3 * i, colour: WHITE }); }
        }
        if (did === 'dodge' && how === 'perfect') { // the wind of what just missed you
          const { yaw, dodge } = state.player, side = dodge && dodge.x * Math.cos(yaw) - dodge.z * Math.sin(yaw) > 0 ? -1 : 1, k = boost();
          for (let i = 0; i < 12; i++) { const long = (46 + 90 * random()) * k; add(DROP, (0.5 - side * (0.1 + 0.5 * random())) * width, height * (0.16 + 0.62 * (i + random()) / 12), long, (1.6 + 3 * random()) * k, 0.2 + 0.16 * random(), { vx: side * (900 + 900 * random()) * k, turn: side > 0 ? 0 : Math.PI, a: 0.9, colour: i % 4 ? WHITE : INK }); }
        }
        if (did === 'parry' && (how === 'perfect' || how === 'normal')) {
          const at = snout(me), x = mix(clamp(at.x, 60, width - 60), width / 2, 0.35), y = mix(clamp(at.y, 80, height - 80), height * 0.56, 0.4), k = boost();
          if (how === 'perfect') {
            add(INKRING, x, y, 290 * k, 290 * k, 0.46, { a: 46 * k, b: 250 * k, c: 34 * k });
            add(INKRING, x, y, 180 * k, 180 * k, 0.34, { a: 26 * k, b: 150 * k, c: 12 * k, colour: WHITE });
            add(STAR, x, y, 62 * k, 62 * k, 0.16, { turn: random() * 0.6, colour: WHITE });
            for (let i = 0; i < 9; i++) { const w = random() * TAU; add(DROP, x + Math.cos(w) * 40, y + Math.sin(w) * 40, 13 * k, 3 * k, 0.26 + random() * 0.14, { vx: Math.cos(w) * 640, vy: Math.sin(w) * 640, turn: w, colour: INK }); }
          } else for (let i = 0; i < 6; i++) { const w = random() * TAU; add(DROP, x + Math.cos(w) * 20, y + Math.sin(w) * 20, 9 * k, 3 * k, 0.2, { vx: Math.cos(w) * 330, vy: Math.sin(w) * 330, turn: w, a: 1, colour: WHITE }); }
        }
      },
      // Halfway it changes: its colours burst out around it, twice.
      turn(_, me) {
        const at = project(me.rig.x, me.rig.y + 0.5 * me.size, me.rig.z), k = boost(), [light, dark] = paints(me); if (!at.inside || shared.stillness) return;
        add(INKRING, at.x, at.y, 420 * k, 420 * k, 0.9, { a: 30 * k, b: 380 * k, c: 26 * k, colour: dark }); add(INKRING, at.x, at.y, 560 * k, 560 * k, 1.5, { t: -0.55, a: 30 * k, b: 520 * k, c: 44 * k, colour: light });
        splash(at.x, at.y, 18, [light, dark], 420, null, 1.2);
      },
      wound({ share, spared }) {
        hurt = Math.max(hurt, (share === 1 ? 1.15 : 0.4) * (spared ? 0.6 : 1));
        if (!spared || shared.stillness) return;
        // Tough: the blow breaks on you. A pale ring as wide as you are, and splinters that fly off it.
        const k = boost(), x = width / 2, y = height * 0.62;
        add(INKRING, x, y, 330 * k, 330 * k, 0.55, { a: 120 * k, b: 300 * k, c: 30 * k, colour: HUSK[0] }); add(INKRING, x, y, 250 * k, 250 * k, 0.4, { a: 90 * k, b: 230 * k, c: 9 * k, colour: HUSK[1] });
        for (let i = 0; i < 12; i++) { const w = -Math.PI * (i + 0.5) / 12; add(DROP, x + Math.cos(w) * 150 * k, y + Math.sin(w) * 150 * k, (15 + 9 * random()) * k, 5 * k, 0.45, { vx: Math.cos(w) * 420, vy: Math.sin(w) * 420, fall: 700, turn: w, colour: HUSK[i % 2] }); }
      },
    };
    // Chips, juice and water from what your hands do. The colours are those of the food.
    const did = {
      knock: (c) => chips(4, [c.husk, c.fibre], 190), split: (c) => { chips(8, [c.husk, c.fibre, c.dark], 300); chips(9, [c.milk, c.flesh], 260); }, scoop: (c) => chips(3, [c.flesh], 130), tear: (c) => { chips(9, [c.flesh, c.glow, c.milk], 260); chips(4, [c.husk, c.fibre], 200); }, bite: (c) => chips(3, [c.flesh], 120), puff: (c) => { chips(13, [c.spore, c.dot, c.glow], 150, 0.12); chips(8, [c.spore], 60, 0.2); }, nibble: (c) => chips(4, [c.flesh, c.cap], 130), peel: (c) => chips(5, [c.husk, c.pale], 200), crunch: (c) => chips(6, [c.flesh, c.glow, c.milk], 230), pop: (c) => chips(8, [c.glow, c.glass, c.shine], 230, 0.13), chew: (c) => chips(5, [c.ribbon, c.edge, c.gloss], 180), effect: () => { wades = 0; spray(1.4, 14); }, chop: (c) => chips(6, c.flesh ? [c.flesh, c.flesh, c.husk] : Object.values(c).slice(0, 3), 240),
      whack: (_, { at }) => { const { x, y, inside } = project(at.x, at.y, at.z); if (inside) splash(x, y, 13, BARK, 330, { x: 0.4, y: -0.8 }, 0.75); },
      // Dust along the foot of a heavy door that sinks into the ground.
      grind: (_, { gate }) => { if (gate.name === 'way') dusty = core.tuning.quest.door * 0.85; }, scrape: () => { const tip = shared.knifeTip; if (tip) { const at = project(tip.x, tip.y, tip.z); if (at.inside) splash(at.x, at.y, 4, [MIST, WHITE], 90, { x: 0, y: 1 }, 0.4); } },
      cup: () => drops(7, 1), gulp: () => drops(3, 0.45),
      dropped: (_, { thing }) => { if (!thing.wet) return; const at = project(thing.x, thing.y, thing.z); if (at.inside) splash(at.x, at.y, 8, [WHITE, SEA], 170, { x: 0, y: -1 }, 0.8); },
    };
    // Drops that your steps throw up, at the lower edge of the picture.
    const kick = ({ side, speed, depth, mud }) => { if (state.player.room || (mud < 0.4 && depth < 0.12) || shared.stillness) return; const wet = depth > 0.12, x = width * (0.5 + side * 0.17); splash(x, height + 6, wet ? 5 : 4, wet ? [WHITE, SEA] : MUD, (wet ? 210 : 150) * Math.min(1.3, 0.4 + speed / 4), { x: side * 0.35, y: -1 }, wet ? 0.7 : 0.62); };
    // Clouds of dust that roll out along the foot of the door, and trickle from the stone above it.
    const dust = () => {
      dustWait = 0.03;
      const { inside, island } = shared.scene, { porch } = island.temple, high = random() < 0.25, side = random() * 2 - 1, spot = inside.world(side * porch.doorHalf * (high ? 0.7 : 1), porch.out + (high ? 0 : 0.1 + 0.5 * random()));
      const at = project(spot.x, island.temple.base + (high ? porch.doorTall : 0.1), spot.z), big = clamp((0.2 + 0.25 * random()) * scale(at.ahead), 10, 90);
      if (!at.inside) return;
      if (high) add(DROP, at.x, at.y, big * 0.16, big * 0.05, 0.7, { vy: 40, fall: 900, turn: 1.57, colour: DUST }); else add(PUFF, at.x, at.y, big * 1.4, big, 0.9 + 0.5 * random(), { vx: side * big * 0.9, vy: -big * (0.3 + 0.7 * random()), turn: random() * TAU, alpha: 0.8, colour: DUST });
    };
    const chips = (many, colours, force, below = 0) => { const { leftHand: at } = shared; if (!at) return; const { x, y } = project(at.x, at.y - below, at.z); splash(x, y - 14, many, colours.filter(Boolean).map(hex), force, { x: 0.15, y: -1 }, 0.5); };
    // A few small round drops that jump off the rim of the water in your hands and fall back, to both sides in turn.
    const drops = (many, force) => {
      const { cupped: at } = shared; if (!at) return;
      const { x, y, ahead } = project(at.x, at.y, at.z), k = boost(), wide = (state.hands.left ? 0.03 : 0.05) * scale(ahead);
      for (let i = 0; i < many; i++) {
        const side = i % 2 ? 1 : -1, r = (2.1 + 2.6 * random()) * k;
        add(DROP, x + side * wide * (0.35 + 0.6 * random()), y - r, r * 1.35, r, 0.38 + 0.2 * random(), { vx: side * (20 + 85 * random()) * force * k, vy: -(90 + 130 * random()) * force * k, fall: 640 * k, a: 1.1, b: 1, colour: i % 3 ? WHITE : SEA });
      }
    };
    // Water that flies up on both sides of you as you run through it. Only with the effect that makes you that fast.
    let wades = 0;
    const spray = (force, many) => {
      const k = boost();
      for (let i = 0; i < many; i++) {
        const side = i % 2 ? 1 : -1, r = (4 + 7 * random()) * k;
        add(DROP, width / 2 + side * width * (0.16 + 0.3 * random()), height - 4, r * 1.7, r * 0.8, 0.45 + 0.25 * random(), { vx: side * (60 + 190 * random()) * force * k, vy: -(260 + 330 * random()) * force * k, fall: 1250 * k, turn: -side * 1.1, a: 1.1, b: 1, colour: i % 3 ? WHITE : SEA });
      }
    };
    // The wind at the edges of the picture while you run faster than you can without help.
    let gust = 0;
    const wind = () => {
      const side = random() < 0.5 ? -1 : 1, k = boost(), across = 0.3 + 0.2 * random(), down = random() - 0.42, l = Math.hypot(across * width, down * height), x = side * across * width / l, y = down * height / l, long = (44 + 80 * random()) * k;
      add(DROP, width / 2 + side * across * width, height * (0.46 + down * 0.8), long, (1.3 + 1.6 * random()) * k, 0.26 + 0.12 * random(), { vx: x * 1500 * k, vy: y * 1500 * k, turn: Math.atan2(y, x), a: 0.9, alpha: 0.62, colour: random() < 0.7 ? WHITE : MIST });
    };
    // Something creeps through the leaves: they fly up where it is. If you aren't looking there, some drift in from that side, so you
    // notice it without any sound too.
    const leaves = ({ at }, force = 1) => {
      const { x, y, ahead, wide, inside } = project(at.x, (shared.scene?.island.floor(at.x, at.z) ?? 0) + 0.75, at.z), k = boost(), still = shared.stillness, near = clamp(1.25 - Math.hypot(ahead, wide) / 34, 0.35, 1) * force;
      const leaf = (px, py, big, more) => add(DROP, px, py, big, big * (0.42 + 0.2 * random()), 0.9 + 0.5 * random(), { turn: random() * TAU, a: 0.8, b: 1, alpha: 0.95, colour: GRASS[Math.floor(random() * GRASS.length)], ...more, ...(still && { vx: 0, vy: 0, fall: 0 }) });
      if (inside) { const big = clamp(0.1 * scale(ahead), 4, 15) * k; for (let i = 0; i < 8; i++) leaf(x + random.bell() * big * 4, y + random.bell() * big * 3, big * (0.7 + 0.6 * random()), { vx: random.bell() * 90 * k, vy: -(60 + 90 * random()) * k, fall: 190 * k }); return; }
      const side = wide > 0 ? 1 : -1, from = side > 0 ? width - safe.right : safe.left;
      for (let i = 0; i < 6; i++) leaf(from - side * (6 + 26 * random()) * k, height * (0.4 + 0.16 * random()), (7 + 6 * random()) * near * k, { vx: -side * (50 + 90 * random()) * k, vy: (random() - 0.75) * 70 * k, fall: 60 * k });
    };
    const undo = [
      // Something heavy goes into the water or comes out of it.
      core.on('drip', ({ x, z, size }) => { const { island } = shared.scene, at = project(x, island.waterAt(x, z), z); if (at.inside && at.ahead < 40) splash(at.x, at.y, 6, [WHITE, SEA, WHITE], 260 * size, { x: 0, y: -1 }, clamp(0.5 * size * scale(at.ahead) / 80, 0.2, 1)); }),
      core.on('splash', ({ x, z, size, out }) => {
        const at = project(x, shared.scene.island.waterAt(x, z), z); if (!at.inside || at.ahead > 40 || shared.stillness) return;
        const big = clamp(0.5 * size * scale(at.ahead) / 80, 0.25, 1.5); for (const side of [-0.55, 0, 0.55]) splash(at.x, at.y, out ? 4 : 8, [WHITE, SEA, WHITE, MUD[1]], (out ? 260 : 460) * Math.sqrt(big), { x: side, y: -1 }, big);
      }),
      core.on('hunt', ({ what, me }) => { if (what === 'rustle') leaves(me); else if (what === 'growl') leaves(me, 1.5); }),
      core.on('footfall', kick),
      core.on('did', (one) => { if (!shared.stillness) did[one.what]?.(one.thing ? files['data/foods.json'][one.thing.of]?.colours ?? {} : {}, one); }),
      core.on('fight', ({ name, detail, foe }) => { if (name === 'begin') { its.me = foe; its.left = its.lost = foe.state.health / core.get('fight').now.full; its.balance = 0; } if (foe?.rig) seen[name]?.(detail, foe); }),
      core.on('swing', (attack) => { lastSwing = attack; }),
      core.on('strike', (attack) => {
        // The trail follows the swipe. It bows away from you.
        const k = boost(), long = Math.min(width * 0.46, 230 * k), up = attack.x >= 0 ? 1 : -1, foe = shared.foe?.rig ? snout(shared.foe) : null;
        const turn = Math.atan2(-attack.y, attack.x), y = foe?.inside ? clamp(foe.y, height * 0.4, height * 0.62) : height * 0.52;
        add(SLASH, foe?.inside ? mix(width / 2, foe.x, 0.4) : width / 2, y + 20 * k, long, 58 * k * up, 0.26, { t: 0.17, turn, a: 17 * k, colour: WHITE });
      }),
      core.on('wake', () => { hurt = 0; mine.left = mine.lost = state.player.health / FULL; drink.left = drink.lost = state.player.water / 100; }),
    ];

    // The warning: a ring that closes can be parried, a burst that breaks out can't. Both meet the strike.
    const warn = (now) => {
      const fight = core.get('fight')?.now, note = fight?.note, me = shared.foe;
      flash = null;
      if (!note?.warned && !(note && now >= note.warns && note.ask !== 'still')) return;
      if (now < note.warns || now > note.lands + 0.1 || !me?.rig) return;
      const t = (now - note.warns) / (note.lands - note.warns), shown = smooth(0, 0.12, t) * (t > 1 ? 1 - smooth(1, 1 + 0.1 / (note.lands - note.warns), t) : 1), at = snout(me), k = boost();
      const kind = note.ask === 'parry' ? RING : BURST, own = 0.36 * me.size * scale(at.ahead), most = 78 * k, size = clamp(own, 40 * k, most);
      flash = { note, t };
      if (at.inside) {
        const x = clamp(at.x, size + 8, width - size - 8), y = clamp(at.y, size + 72 + safe.top, height * 0.66); // below the ?
        if (kind === RING) put(RING, x, y, size * 2.9, size * 2.9, t, shown, 0, size * 2.7, size, 0, 0, ORANGE, 0.37);
        // It goes around the eyes. When the head fills the screen, it moves up to the brow, so that they stay in sight.
        else put(BURST, x, Math.max(y - clamp((own - most) * 2.5, 0, size * 1.9), size * 1.6 + 60 + safe.top), size * 2.1, size * 2.1, t, shown, 0.2, 0, size * 1.7, 0, 0, ORANGE, note.i * 0.13 + 0.21);
        return;
      }
      // Out of sight: the same mark at the edge of the screen, with a stroke that points to it.
      const right = at.wide >= 0, small = 30 * k, x = right ? width - 64 * k - safe.right : 64 * k + safe.left, y = height * 0.42;
      put(WEDGE, x + (right ? 1 : -1) * small * 1.55, y, 12 * k, 24 * k, 0, shown, right ? 0 : Math.PI, 0, 0, 0, 0, ORANGE, 0.5);
      if (kind === RING) put(RING, x, y, small * 1.4, small * 1.4, t, shown, 0, small * 1.15, small * 0.62, 0, 0, ORANGE, 0.37);
      else put(BURST, x, y, small * 1.3, small * 1.3, t, shown, 0.2, 0, small * 0.95, 0, 0, ORANGE, 0.21);
    };

    const bars = (dt) => {
      const p = state.player, playing = state.mode === 'play', k = clamp(Math.min(width, height) / 390, 1, 1.35);
      follow(mine, p.health / FULL, dt);
      mine.shown = ease(mine.shown, playing ? 1 : 0, 9, dt);
      const long = Math.min(78 * k, (width / 2 - 64 - safe.left) / 2), points = shared.points && !shared.stillness ? 0.5 + 0.5 * Math.sin(state.clock * 6) : 0, low = p.health < 30 && playing && !shared.stillness ? 0.5 + 0.5 * Math.sin(state.clock * 7) : shared.points === 'health' ? points * 1.6 : 0;
      put(BAR, 22 + safe.left + long, 34 + safe.top, long, 14 * k, 0, mine.shown, 0, mine.left, mine.lost, (15 + low * 2.5) * k, 0, INK, 0.13);
      // Water, right below it: thinner, blue, and brown when you are drying out.
      const { dry } = core.tuning.survive.thirst, water = p.water ?? 100, parched = clamp(1 - water / dry), beat = parched && playing && !shared.stillness ? 0.5 + 0.5 * Math.sin(state.clock * 5) : shared.points === 'water' ? points * 1.6 : 0, ends = shared.bars ??= { health: { x: 0, y: 0 }, water: { x: 0, y: 0 } };
      Object.assign(ends.health, { x: 22 + safe.left + long * 2, y: 34 + safe.top }); Object.assign(ends.water, { x: 22 + safe.left + long * 1.6, y: 34 + safe.top + 21 * k }); // where the hint of src/ui/teach.js points
      follow(drink, water / 100, dt);
      put(BAR, 22 + safe.left + long * 0.8, 34 + safe.top + 21 * k, long * 0.8, 11 * k, 0, mine.shown, 0, drink.left, drink.lost, (9.5 + beat * 2) * k, 0, parched > 0.45 ? DRY : quench > 0.02 ? mixColour(WATER, QUENCHED, quench * (0.75 + 0.25 * Math.sin(state.clock * 1.6))) : WATER, 0.47);
      // Quenched: it is fuller in colour, and a drop hangs at its end.
      quench = ease(quench, p.effect?.quenched ? 1 : 0, 3, dt);
      if (quench > 0.02) put(DROP, 22 + safe.left + long * 1.6 + 10 * k, 34 + safe.top + (21 + (shared.stillness ? 0 : Math.sin(state.clock * 1.6))) * k, 9 * k, 5.6 * k, 0, mine.shown * quench, -Math.PI / 2, 1, 1, 0, 0, QUENCHED, 0.3);
      // The animal's: over its head, until a moment after the fight.
      const fight = core.get('fight')?.now, { me } = its;
      if (!me) return;
      const on = fight && playing && !['yield', 'beaten', 'flee'].includes(fight.phase);
      its.shown = ease(its.shown, on ? 1 : 0, on ? 9 : fight ? 5 : 2.5, dt);
      if (!fight && its.shown < 0.01) { its.me = null; return; }
      if (!me.rig) return;
      follow(its, clamp((me.state.health ?? 1) / (fight?.full ?? its.full ?? 6)), dt);
      if (fight) its.full = fight.full;
      its.balance = ease(its.balance, clamp((me.state.balance ?? 0) / 100), 12, dt);
      its.bright = ease(its.bright, fight?.phase === 'stun' ? 1 : 0, 8, dt);
      const at = project(me.rig.x, me.rig.y + Math.max(0, me.at.up) + Math.max(1.32, me.entry.animal.tall + 0.2) * me.size, me.rig.z);
      if (at.ahead < 0.2 || at.x < -40 || at.x > width + 40) return;
      const wide = 62 * k, x = clamp(at.x, wide + 14, width - wide - 14), y = clamp(at.y - 20 * k, 74 + safe.top + 14 * k, height * 0.6);
      put(BAR, x, y, wide, 11 * k, 0, its.shown, 0, its.left, its.lost, 10 * k, 0, INK, 0.71);
      put(BAR, x, y + 12.5 * k, wide * 0.86, 8 * k, 0, its.shown, 0, its.balance, 0, 5.5 * k, 1, BALANCE.map((c) => mix(c, 1, its.bright * 0.6)), 0.29);
    };

    // Stars around a stunned head, breath from a tired one, dust behind a charge.
    const extras = (dt, now) => {
      const fight = core.get('fight')?.now, me = shared.foe;
      if (!fight || !me?.rig) return;
      const { phase } = fight;
      if (phase === 'stun') {
        const [x, y, z] = me.rig.point(me.rig.index.head, me.rig.skull), r = 0.36 * me.size, turn = shared.stillness ? 0.6 : now * 3.4;
        for (let i = 0; i < 4; i++) {
          const w = turn + i * TAU / 4, at = project(x + Math.cos(w) * r, y + 0.36 * me.size + Math.sin(w * 2) * 0.03, z + Math.sin(w) * r), big = clamp(0.085 * me.size * scale(at.ahead), 7, 20);
          if (at.ahead > 0.2) put(STAR, at.x, at.y, big, big, 0, 1, w * 0.5, 0, 0, 0, 0, WHITE, i * 0.2);
        }
      }
      if ((puffs -= dt) > 0) return;
      if (phase === 'open' || phase === 'yield') {
        puffs = phase === 'open' ? 0.42 : 0.7;
        const { rig } = me, at = snout(me), side = (puffSide = -puffSide), big = clamp(0.085 * me.size * scale(at.ahead), 8, 24), down = 0.35 + 0.5 * random();
        if (at.inside && rig) add(PUFF, at.x + side * big * 2.4, at.y + big * 2.2, big * 1.5, big * 0.95, 0.6, { vx: side * big * 8, vy: big * 8 * down, turn: Math.atan2(down, side), colour: WHITE });
      } else if (Math.abs(me.at.speed) > 4.5 && phase === 'pattern') { // torn grass flies up on both sides of it
        puffs = 0.02;
        const side = (puffSide = -puffSide) * 0.42 * me.size, middle = project(me.rig.x, me.rig.y, me.rig.z).x, at = project(me.rig.x + Math.cos(me.rig.yaw) * side, me.rig.y + 0.08, me.rig.z - Math.sin(me.rig.yaw) * side), out = at.x >= middle ? 1 : -1, big = clamp(0.05 * me.size * scale(at.ahead), 5, 16);
        if (at.inside) add(DROP, at.x + out * big, at.y, big * (0.8 + 0.8 * random()), big * 0.26, 0.45 + 0.25 * random(), { vx: out * big * (4 + 14 * random()), vy: -big * (12 + 16 * random()), fall: big * 60, colour: GRASS[Math.floor(random() * 3)] });
      } else puffs = 0;
    };

    return {
      resize, add,
      get safe() { return safe; },
      get warning() { return flash; },
      frame(dt, blend) {
        camera.updateMatrixWorld();
        const now = state.clock + (state.mode === 'play' ? blend / 120 : 0), playing = state.mode === 'play', still = shared.stillness;
        n = 0;
        const flow = playing ? core.frozen > 1 ? 0 : (core.frozen > 0 ? 0.35 : core.pace) * dt : 0;
        // Torn paper at the edges tells you that you were hit, and stays while you have little health left.
        hurt = Math.max(0, hurt - dt * 1.9);
        const { health, water = 100 } = state.player, { dry } = core.tuning.survive.thirst;
        shared.torn = playing ? Math.max(hurt, health < 35 ? 0.55 * (1 - health / 35) + 0.12 : 0) : 0;
        shared.dry = playing ? clamp(1 - water / dry) : 0;
        if (playing && (dusty -= flow) > 0 && (dustWait -= flow) < 0) dust();
        if (playing) {
          extras(flow, now);
          warn(now);
        }
        for (const one of passing) {
          if (one.t >= 1) continue;
          one.t += flow / one.life; if (one.t < 0 && playing) continue; // it comes a moment later
          if (one.t >= 1 || !playing) { one.t = 1; continue; }
          one.vy += one.fall * flow; const slow = Math.exp(-(one.fall ? 1.5 : 7) * flow); one.vx *= slow; one.vy *= slow;
          one.x += one.vx * flow; one.y += one.vy * flow;
          const { t, kind } = one, k = kind === DROP ? 1 - t * t * 0.75 : kind === STAR ? Math.sin(Math.PI * Math.min(1, t * 0.8 + 0.2)) : kind === PUFF ? 0.6 + 0.7 * Math.sqrt(t) : 1;
          const turn = one.fall ? Math.atan2(one.vy, one.vx) : one.turn;
          put(kind, one.x, one.y, one.w * k, one.h * k, t, one.alpha * (kind === SLASH ? 1 : kind === INKRING ? 1 - smooth(0.7, 1, t) : 1 - smooth(0.6, 1, t)), turn, one.a, one.b, one.c, one.d, one.colour, one.seed);
        }
        bars(dt);
        const p = state.player;
        if (playing && shared.rush > 0.3 && (gust -= flow) < 0) { gust = 0.032 / shared.rush; wind(); }
        if (!still && state.mode === 'play' && p.effect?.wades && p.depth > 0.25 && p.pace > 2.6 && Math.floor(p.stride * 0.9) !== wades) { wades = Math.floor(p.stride * 0.9); spray(0.6 + 0.4 * Math.min(1, p.depth), 9); }
        if (still && hurt > 0.8) hurt = 0.8;
        mesh.visible = core.drawing && n > 0 && (shared.plain !== undefined || core.ready);
        if (!mesh.visible) return;
        geometry.instanceCount = n;
        buffer.clearUpdateRanges(); buffer.addUpdateRange(0, n * FLOATS); buffer.needsUpdate = true;
        material.uniforms.size.value.set(shared.pixels.width, shared.pixels.height); material.uniforms.ratio.value = shared.pixels.ratio;
      },
      file(path) { if (path === SHADER) { const [a, b] = files[SHADER].split('//--'); material.vertexShader = a; material.fragmentShader = b; material.needsUpdate = true; } },
      stop() { for (const run of undo) run(); shared.torn = shared.dry = 0; mesh.removeFromParent(); geometry.dispose(); material.dispose(); },
    };
  },
};
