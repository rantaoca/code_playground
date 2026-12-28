// Draws what lies in the world and what hangs on the plants, and the small stars of light that help you find it. What you
// hold is drawn by src/player/hands.js.
import * as THREE from 'three';
import { clamp, smooth, span, TAU } from '../lib/math.js';
import { hashText } from '../lib/random.js';
import { FigureShape } from '../look/figures.js';
import { about } from './rules.js';
import { addThing, Copies } from './shapes.js';

const VERT = 'src/look/shaders/figure.vert.glsl', FRAG = 'src/look/shaders/figure.frag.glsl', STAR = 'src/look/shaders/star.glsl';
const MOST = 9, STARS = 20, FAR = 55, SPARKLE = 24, BEACON = 160; // of one kind at once, stars at once, metres to see a thing, metres at which ripe food glints, metres at which you see the star of the map, which there is only one of
const CROWNS = 60, SKY = 80; // fruit high up in the crowns: simpler, more of them at once, and seen from further away

export default {
  name: 'show',
  order: 32, // after your hands, which say where a dropped thing falls from
  after: ['look', 'things'],
  start(core) {
    const { state, shared, files } = core, { camera, world, figures } = shared, live = core.get('things'), { island } = shared.scene, { sun } = island;
    const book = { foods: files['data/foods.json'], things: files['data/things.json'] }, shaders = { vertex: files[VERT], fragment: files[FRAG] };
    // A sheet of leather or a map lies flat, drawn by src/quest/map.js.
    const flat = (kind) => Boolean(book.things[kind]?.sheet), slope = new THREE.Vector3(), flesh = new THREE.Vector3(0, 0, 1), leans = new Map();
    // How the ground slopes where it lies.
    const slopeAt = ({ id, x, z, room, wet }) => { if (!leans.has(id)) { const h = 0.16, level = room || wet; leans.set(id, new THREE.Quaternion().setFromUnitVectors(flesh, slope.set(level ? 0 : (island.floor(x - h, z) - island.floor(x + h, z)) / (2 * h), 1, level ? 0 : (island.floor(x, z - h) - island.floor(x, z + h)) / (2 * h)).normalize())); } return leans.get(id); };
    const make = (thing) => {
      const { shape: parts, colours } = about(thing, book), figure = new Copies(addThing(new FigureShape(), 0, parts, colours, 0.55).repeat(MOST), MOST, shaders);
      figure.sun.set(sun.x, sun.y + 0.25, sun.z).normalize(); figures.add(figure.object);
      return figure;
    };
    // One figure for each kind of thing. Those of this island are made on the title screen, one per picture, so nothing stutters
    // later and nobody waits for them.
    const kinds = new Map(), figureOf = (thing) => { const key = about(thing, book) === book.things[thing.kind] ? thing.kind : `${thing.kind}/${thing.of}`; if (!kinds.has(key)) kinds.set(key, make(thing)); return kinds.get(key); };
    const soon = [...new Set(live.plants.map((plant) => plant.of))].flatMap((of) => ['food', 'bait'].map((kind) => ({ kind, of }))).concat(Object.keys(book.things).filter((kind) => kind !== 'bait' && !flat(kind)).map((kind) => ({ kind, of: '' })));
    // What looks different while it grows, such as a ribbon that floats.
    const growing = new Map();
    for (const of of new Set(live.plants.map((plant) => plant.of))) if (book.foods[of].grows.shape) { const figure = new Copies(addThing(new FigureShape(), 0, book.foods[of].grows.shape, book.foods[of].colours, 0.55).repeat(MOST), MOST, shaders); figure.sun.set(sun.x, sun.y + 0.25, sun.z).normalize(); figures.add(figure.object); figure.count = 0; growing.set(of, figure); }

    const high = new Map();
    for (const { of } of live.plants.filter((plant) => plant.high)) if (!high.has(of)) {
      const { colours, grows } = book.foods[of], figure = new Copies(addThing(new FigureShape(), 0, grows.high.shape, colours, 0.55).repeat(CROWNS), CROWNS, shaders);
      figure.sun.set(sun.x, sun.y + 0.25, sun.z).normalize(); figures.add(figure.object); figure.count = 0; high.set(of, figure);
    }
    const drawn = () => [...kinds.values(), ...high.values(), ...growing.values()];
    // A palm that is hit shakes for a while, and everything in its crown with it. The shader moves its strokes the same way.
    const shook = shared.painter.uniforms.shook.value, shaken = { t: 9, x: 0, z: 0, dx: 0, dz: 0, much: 0 };
    const shake = (dt) => {
      const { near } = live; if (shaken.t > 1.8 && near?.what === 'palm' && (near.x !== shaken.x || near.z !== shaken.z)) { Object.assign(shaken, near.plant && { x: near.plant.x, z: near.plant.z }); shook.set(shaken.x, shaken.z, 0, 0); }
      shaken.t += dt; const { t, x, z } = shaken, k = t > 1.8 ? 0 : shaken.much * Math.exp(-2.6 * t) * Math.sin(t * 21) * (1 - t / 1.8);
      if (k || shook.z || shook.w) shook.set(x, z, shaken.dx * k, shaken.dz * k);
    };

    // The stars.
    const data = new Float32Array(STARS * 6), buffer = new THREE.InstancedInterleavedBuffer(data, 6).setUsage(THREE.DynamicDrawUsage), geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.setAttribute('centre', new THREE.InterleavedBufferAttribute(buffer, 4, 0)); geometry.setAttribute('look', new THREE.InterleavedBufferAttribute(buffer, 2, 4));
    const [vertexShader, fragmentShader] = files[STAR].split('//--'), stars = new THREE.Mesh(geometry, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, transparent: true, depthWrite: false }));
    stars.frustumCulled = false; stars.renderOrder = 20; world.add(stars); shared.prepare(stars).catch(() => {});
    let lit = 0;
    // every says how many seconds pass between two flashes, soft how much light stays in between.
    const star = (x, y, z, much, every, seed, soft) => {
      if (lit >= STARS) return;
      const far = span(x - camera.position.x, y - camera.position.y, z - camera.position.z), beat = (state.clock / every + seed) % 1, still = shared.stillness;
      const flash = still ? 0.8 : Math.max(soft, Math.sin(Math.min(1, beat / Math.min(1, 1 / every)) * Math.PI)), size = Math.max(0.035, 0.026 * far / 3.2) * (0.5 + 0.75 * flash) * much, o = lit * 6;
      if (flash < 0.03) return;
      data[o] = x; data[o + 1] = y; data[o + 2] = z; data[o + 3] = size; data[o + 4] = still ? 0 : flash * 0.35 + seed; data[o + 5] = clamp(flash * 1.4); lit++;
    };

    const seeds = new Map(), seedOf = (id) => { if (!seeds.has(id)) seeds.set(id, (hashText(String(id)) % 1000) / 1000); return seeds.get(id); };
    const m = new THREE.Matrix4(), e = new THREE.Euler(0, 0, 0, 'YXZ'), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), at = new THREE.Vector3(), own = new THREE.Quaternion();
    const falls = new Map(); // id -> { t, from }
    const undo = [core.on('did', ({ what, thing }) => { if (what === 'dropped' && shared.leftHand) falls.set(thing.id, { t: 0, from: shared.leftHand.clone() }); }),
      core.on('did', ({ what, plant, n }) => { if (what === 'whack') { const { yaw } = state.player; Object.assign(shaken, { t: 0, x: plant.x, z: plant.z, dx: -Math.cos(yaw), dz: Math.sin(yaw), much: (shared.stillness ? 0.06 : 0.3) * (1 + 0.4 * n) }); } })];
    let shown = [], wait = 0;

    // What is near enough to draw, and in front of you.
    const choose = () => {
      const p = state.player, sin = Math.sin(p.yaw), cos = Math.cos(p.yaw), near = [];
      const see = (x, z, far, one) => {
        const dx = x - p.x, dz = z - p.z, d = span(dx, dz);
        if (d < far && (d < 3 || -dx * sin - dz * cos > d * 0.1)) near.push({ ...one, d });
      };
      const rooms = shared.painter?.view.rooms, seen = (room) => !room || !rooms || rooms.has(room);
      for (const one of state.things.lying) if (seen(one.room)) see(one.x, one.z, one.kind === 'map' ? BEACON : FAR, { thing: one, x: one.x, y: one.y, z: one.z });
      // What stands in its place, such as meat on the altar: src/quest/scenery.js says where.
      for (const one of shared.placed ?? []) if (seen(one.room)) see(one.x, one.z, FAR, one);
      for (const plant of live.plants) {
        const far = plant.high ? SKY : FAR;
        if (Math.abs(plant.x - p.x) > far || Math.abs(plant.z - p.z) > far) continue;
        plant.fruits.forEach((fruit, i) => { const id = `${plant.id}/${i}`; if (live.grown(id) > 0) see(fruit.x, fruit.z, far, { first: !i, thing: { kind: 'food', of: plant.of }, id, plant, x: fruit.x, y: fruit.y, z: fruit.z }); });
      }
      shown = near.sort((a, b) => a.d - b.d);
    };
    undo.push(core.on('changed', () => { wait = 0; }), core.on('did', () => { wait = 0; }));

    return {
      get discs() { let n = 0; for (const figure of drawn()) n += figure.discs; return n; },
      frame(dt) {
        if ((wait -= dt) <= 0) { wait = 0.2; choose(); }
        if (core.ready && soon.length) figureOf(soon.shift());
        lit = 0; shake(dt);
        for (const figure of drawn()) figure.next = 0;
        const sheets = core.get('map'); let laid = 0;
        const { clock } = state, still = shared.stillness;
        for (const one of shown) {
          const { thing, x, z, id, plant } = one, facts = about(thing, book);
          if (!facts) continue;
          const sheet = !plant && flat(thing.kind), figure = sheet ? null : plant?.high ? high.get(thing.of) : (plant && growing.get(thing.of)) || figureOf(thing);
          if (figure ? figure.next >= (plant?.high ? CROWNS : MOST) : laid >= MOST) continue; // the nearest come first
          const seed = seedOf(id ?? thing.id);
          let { y } = one, size;
          if (one.turn) { at.set(x, y, z); q.setFromEuler(e.set(one.turn[0], one.turn[1], one.turn[2])).multiply(own.setFromEuler(e.set(0, one.turn[3] ?? 0, 0))); ({ size } = one); } else if (plant?.high) {
            const { doing } = shared, ripe = live.grown(id), { size: big } = facts.grows.high, moves = plant.x === shaken.x && plant.z === shaken.z, swing = still ? 0 : 0.05 * Math.sin(clock * 1.3 + seed * TAU);
            size = big * (0.3 + 0.7 * ripe); q.setFromEuler(e.set(swing, seed * TAU, swing)); at.set(x + (moves ? shook.z : 0), y, z + (moves ? shook.w : 0));
            // The one that was knocked down falls into your hand.
            if (doing?.what === 'whack' && doing.id === id && shared.palm) {
              const { loose, caught } = core.tuning.survive.whack, t = clamp((doing.t - loose) / (caught - loose));
              if (t > 0) { at.set(x + (shared.palm.x - x) * smooth(0.1, 0.95, t), y + (shared.palm.y - y) * t * t, z + (shared.palm.z - z) * smooth(0.1, 0.95, t)); size += (1 - size) * t * t; q.setFromEuler(e.set(t * 5, seed * TAU, t * 2)); }
            } else if (one.first && ripe >= 1 && one.d < SPARKLE) star(at.x, at.y - 0.1, at.z, 1.6, 2.4, seed, 0);
          } else if (plant && facts.grows.flat) { // it floats, and rises and turns a little with the water
            const ripe = live.grown(id), rock = still ? 0 : Math.sin(clock * 1.1 + seed * TAU);
            size = facts.grows.size * plant.size * (0.25 + 0.75 * ripe); q.setFromEuler(e.set(0.03 * rock, seed * TAU + 0.08 * rock, 0.04 * rock)); at.set(x, y + 0.012 * rock, z);
            if (ripe >= 1 && one.d < SPARKLE) star(at.x, at.y + 0.1, at.z, 1.1, 2.4, seed, 0);
          } else if (plant) {
            // It hangs from its stalk and sways a little.
            const ripe = live.grown(id), swing = still ? 0 : (facts.grows.swing ?? 1) * (0.09 * Math.sin(clock * 1.5 + seed * TAU) + 0.03 * Math.sin(clock * 3.7 + seed * 40)), hangs = 0.1;
            size = facts.grows.size * (0.25 + 0.75 * ripe);
            e.set(swing, seed * TAU, swing * 0.7); q.setFromEuler(e);
            if (facts.grows.lean) { const dx = x - plant.x, dz = z - plant.z, l = span(dx, dz) || 1; q.premultiply(own.setFromAxisAngle(v.set(-dz / l, 0, dx / l), facts.grows.lean)); } // it lies on the side of a rock
            v.set(0, -hangs, 0).applyQuaternion(q);
            at.set(x + v.x, y + hangs + v.y, z + v.z);
            if (facts.grows.turn) q.multiply(own.setFromEuler(e.set(facts.grows.turn[0], facts.grows.turn[1], facts.grows.turn[2]))); // it lies in your hand, but hangs on its plant
            const { doing } = shared;
            if (doing?.what === 'whack' && doing.id === id && shared.palm) { // cut off, it drops into your hand
              const { loose, caught } = core.tuning.survive.whack, t = clamp((doing.t - loose) / (caught - loose));
              if (t > 0) { at.lerp(shared.palm, smooth(0.05, 0.95, t)); size += (1 - size) * t; }
            }
            if (ripe >= 1 && one.d < SPARKLE) star(at.x + 0.05 - 0.1 * seed, at.y + 0.07, at.z, 1.1, 2.4, seed, 0);
          } else {
            const { lie } = facts; size = lie.size * (0.4 + 0.6 * (thing.left ?? 1)); // bait shrinks while it is eaten
            if (sheet) q.copy(slopeAt(thing)).multiply(own.setFromAxisAngle(flesh, thing.yaw + seed * 0.6)); else q.setFromEuler(e.set(0, thing.yaw + seed * 0.6, 0)).multiply(own.setFromEuler(e.set(lie.turn[0], lie.turn[1], lie.turn[2])));
            y += lie.up * size - (thing.wet ? 0.02 - (still ? 0 : 0.008 * Math.sin(clock * 1.7 + seed * TAU)) : 0.004);
            at.set(x, y, z);
            const fall = falls.get(thing.id);
            if (fall) {
              fall.t += dt; const t = fall.t / core.tuning.survive.hand.falls;
              if (t >= 1) falls.delete(thing.id); else { at.lerpVectors(fall.from, at, t); at.y = fall.from.y + (y - fall.from.y) * t * t; size *= 0.75 + 0.25 * smooth(0, 1, t); }
            } else if (thing.kind === 'map') star(x, y + 0.13 + clamp(one.d * 0.03, 0, 1.6), z, 1.7, 2.1, seed, 0.4); else star(x, y + 0.13, z, 0.8, 2.9, seed, 0.12); // from afar the map's star stands above the grass
          }
          // A lying thing comes up to 1 m towards your eyes and shrinks to match. That looks the same, but the grass in front of
          // it no longer hides it.
          if (!plant && !one.turn && !thing.room) { const d = at.distanceTo(camera.position), k = 1 - Math.min(1, 0.45 * d) / Math.max(d, 0.01); at.lerp(camera.position, 1 - k); size *= k; }
          m.compose(at, q, s.setScalar(size));
          if (figure) figure.bones[figure.next++].copy(m); else sheets?.lay(laid++, thing.kind, m);
        }
        sheets?.lay(laid);
        for (const figure of drawn()) if (figure.count !== figure.next) figure.count = figure.next;
        const { knife } = state.things;
        if (knife && !knife.taken) star(knife.x, knife.y + 0.5, knife.z, 1, 1.82, 0, 0.35);
        geometry.instanceCount = lit; stars.visible = lit > 0;
        if (lit) { buffer.clearUpdateRanges(); buffer.addUpdateRange(0, lit * 6); buffer.needsUpdate = true; }
      },
      file(path) {
        if (path === VERT || path === FRAG) for (const figure of drawn()) figure.setShaders(files[VERT], files[FRAG]);
        if (path === STAR || path.startsWith('data/foods') || path.startsWith('data/things')) core.use(core.modules.get('show').module);
      },
      stop() { for (const run of undo) run(); for (const figure of drawn()) figure.dispose(); stars.removeFromParent(); geometry.dispose(); stars.material.dispose(); },
    };
  },
};
