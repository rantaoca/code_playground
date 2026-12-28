// What you see of the quest: the door of the temple, its rooms and what can be seen of them from where you stand, writing and
// carvings, the slabs, what lies on the altar, in the niches and on the workbench, the machine's sockets, and the light in a totem.
import * as THREE from 'three';
import { clamp, hex, mix, mixColour, smooth } from '../lib/math.js';
import { FigureShape } from '../look/figures.js';
import { haloOf, marksOf, pictureOf, plateOf, stoneOf, within } from '../look/shell.js';
import { addThing, Copies } from '../survive/shapes.js';
import { burning } from '../world/fittings.js';
import { LINEN, WOOD, lightIn, tubesOf } from '../world/surfaces.js';
import { frontAt, letterLines, notchLines } from '../world/totem.js';
import { drawBait, drawDoor, drawNiche, drawSlab, drawText } from './carvings.js';
import { givenFor, hintAt, isCovered, nextFloor } from './rules.js';

const SHADER = 'src/look/shaders/carved.glsl', GLOW = 'src/look/shaders/glow.glsl', CUT = 'src/look/shaders/cut.glsl', TUBE = 'src/look/shaders/tube.glsl', VERT = 'src/look/shaders/figure.vert.glsl', FRAG = 'src/look/shaders/figure.frag.glsl';
const NICHE = 2.1; // how much larger than in your hand a part lies in its niche
const NEAR = 46; // metres from the door at which the inside is made ready

export default {
  name: 'scenery',
  order: 31.5, // after your hands, before what lies around
  after: ['quest', 'look', 'world'],
  start(core) {
    const { state, shared, files } = core, { scene, world, painter, camera } = shared, { inside, totems, island } = scene, { spots, gates, way } = inside, quest = files['data/quest.json'], live = core.get('quest'), moving = shared.quest, p = state.player, q = state.quest;
    const { porch, base } = island.temple, door = inside.world(0, porch.out), parts = Object.keys(quest.parts), shader = files[SHADER], keep = [];
    const add = (mesh) => { world.add(mesh); keep.push(mesh); shared.prepare(mesh).catch(() => {}); return mesh; };

    // --- Walls, writing and slabs: made one after the other when you come near, so nothing stutters ---
    const shells = new Map(), plates = [], lights = new Map(), lightOf = (room) => { if (!lights.has(room)) lights.set(room, lightIn(inside, quest, room)); return lights.get(room); };
    const inRoom = (room, more = 1) => (at, n) => { const { bright, colour } = lightOf(room); return colour(Math.max(0.16, bright(...at, ...n) * more)); };
    const plate = (room, place, canvas, how) => { const mesh = add(plateOf(inside, place, pictureOf(canvas), shader, how)), one = { room, mesh, at: place, ...how }; if (room) clipped(mesh.material); plates.push(one); return one; };
    // Seen from outside, the rooms show only through the doorway, just like the splats in them.
    const clipped = (material) => Object.assign(material.uniforms, within(painter, camera));
    const socketAt = (i) => spots.sockets.u + (i - (parts.length - 1) / 2) * spots.sockets.gap;
    const day = (at, n) => { const { temple, sun } = island, l = Math.max(0, (temple.along.x * n[0] + temple.front.x * n[1]) * sun.x + n[2] * sun.y + (temple.along.z * n[0] + temple.front.z * n[1]) * sun.z), a = hex('#77748c'), b = hex('#f0e4cf'); return a.map((x, i) => mix(x, b[i], 0.35 + 0.62 * l)); };
    // The solid, painted stone. The workers make the shapes, so this says false while they are busy.
    const { palette: c } = scene, { mistColour, mistReach, painted: grown } = painter.uniforms, stone = { stone: files['src/look/shaders/stone.glsl'], line: files['src/look/shaders/line.glsl'] }, common = { wood: WOOD, linen: LINEN, green: ['#2f5148', '#a9b863'].map(hex), ink: [0.13, 0.11, 0.17], pixel: shared.dot, mistColour };
    let marks = null, asked = 0, stopped = false;
    // The tube that still burns: its light flickers in the stone around it, in the writing and on your hands.
    const lampRoom = inside.rooms.find((room) => room.floor && tubesOf(lightOf(room.name).look, room).some(({ on }) => on)), tube = lampRoom && tubesOf(lightOf(lampRoom.name).look, lampRoom).find(({ on }) => on);
    const neon = { neon: { value: 1 }, lamp: { value: (tube?.ends ?? []).map(([u, v, y]) => { const at = inside.world(u, v); return new THREE.Vector3(at.x, y, at.z); }) }, lampColour: { value: new THREE.Vector3(...hex(lampRoom ? lightOf(lampRoom.name).look.lamp : '#ffffff')) } };
    const shareOf = (u, v, y, n = [0, 0, 1]) => { const much = lightOf(lampRoom.name).lamp(u, v, y, ...n); return much / (much + 0.24); }; // how much of the light at a place is the tube's
    const halo = lampRoom && add(haloOf(files[TUBE], { ...neon, eye: { value: camera.position } }));
    const solid = (name) => Boolean(marks) && core.get('world').ask({ type: 'stones', name }, (shapes) => {
      asked--;
      if (stopped) return;
      const outside = name === 'porch' || name === 'leaf', { frame, through, owl, eye: from } = within(painter, camera);
      const group = stoneOf(shapes, marks, stone, outside ? { ...common, ramp: [mixColour(c.rockShade, c.shadow, 0.45), c.rockShade, c.rock, mixColour(c.rock, c.rockSun, 0.55), c.rockSun], moss: name === 'leaf' ? 0.1 : 0.3, mistReach, painted: grown, eye: from, ...(name === 'leaf' ? { ramp: slate } : {}) }
        : { ...common, ...lightOf(name).ramps, mistReach: { value: 1e9 }, painted: { value: 1 }, frame, through, owl, eye: from, ...(name === lampRoom?.name ? neon : {}) });
      group.visible = outside; shells.set(name, add(group));
    }) && Boolean(++asked);
    // The door is of darker stone, so you see from the beach that it is closed.
    const slate = [mixColour(c.shadow, [0.1, 0.09, 0.16], 0.4), mixColour(c.rockShade, c.shadow, 0.75), mixColour(c.rockShade, c.shadow, 0.4), mixColour(c.rock, c.rockShade, 0.6), c.rock];
    /** @type {any} */ const named = {};
    const todo = [
      () => { named.entrance = plate(null, spots.entrance, drawText(quest.entrance, spots.entrance, { pixels: 1024 }), { light: day, thick: 0.1 }); },
      ...inside.spaces.map((space) => () => solid(space.name)),
      ...spots.walls.map((wall) => () => plate(wall.room, wall, drawText(quest.floors[wall.floor - 1].wall, wall, { pixels: 1024 }), { light: inRoom(wall.room, 1.25), thick: 0.09 })),
      ...spots.baits.map((bait, i) => () => { const { animal } = quest.floors[i], kind = files[`data/animals/${animal}.json`]; (named.baits ??= [])[i] = plate(bait.room, bait, drawBait(kind, files['data/foods.json'][kind.bait], bait), { light: inRoom(bait.room, 1.15), thick: 0.05, glow: [1.35, 1.05, 0.5] }); }),
      ...gates.map((gate, k) => () => { (named.slabs ??= [])[k] = plate(gate.space, { u: (gate.u0 + gate.u1) / 2, v: gate.v, y: gate.y + gate.tall / 2, wide: gate.u1 - gate.u0, tall: gate.tall, face: gate.face }, drawSlab(k + 1), { light: inRoom(gate.room, 1.1), thick: 0.16 }); }),
      ...parts.map((part, i) => () => { const at = { u: socketAt(i), v: spots.sockets.v + spots.sockets.face * 0.2, y: spots.sockets.y + 0.48, wide: 1.06, tall: 0.36, face: spots.sockets.face }; (named.lines ??= [])[i] = Object.assign(plate(spots.sockets.room, at, drawText(quest.parts[part].socket, at, { pixels: 512 }), { light: inRoom(spots.sockets.room, 1.3), thick: 0.05 }), { hint: 0, at, part }); }),
      ...parts.map((part, i) => () => { const niche = spots.niches[i], at = { ...niche, wide: 0.86, tall: 0.86, face: 1 }; if (niche) plate(niche.room, at, drawNiche(files['data/things.json'][part], NICHE, at), { light: inRoom(niche.room, 0.9), thick: 0.02 }); }),
    ];

    // The porch and its door belong to the land, so they are there from the start.
    const shade = (at, n) => day(at, n).map((x, i) => x * [0.8, 0.79, 0.84][i]), early = [() => core.get('world').ask({ type: 'strokes' }, (picture) => { marks = marksOf(picture); }), () => solid('porch'), () => solid('leaf'),
      () => { const art = drawDoor(moving.plan, quest.door); named.door = Object.assign(plate(null, spots.door, art.canvas, { light: shade, thick: 0.05, glow: [1.35, 1.05, 0.5] }), { art, drawn: '' }); }];

    // --- What stands there, as solid figures ---
    const shaders = { vertex: files[VERT], fragment: files[FRAG] }, figure = (name, most) => { const { shape, colours } = quest.scenery[name], one = new Copies(addThing(new FigureShape(), 0, shape, colours).repeat(most), most, shaders); one.sun.set(island.temple.front.x * 0.4 + 0.2, 0.85, island.temple.front.z * 0.4); one.count = 0; shared.figures.add(one.object); return one; };
    const bowls = figure('bowl', quest.floors.length ? files['tuning.json'].quest.offering : 1), stands = figure('stand', Math.max(1, parts.length)), yaw = Math.atan2(island.temple.front.x, island.temple.front.z), m = new THREE.Matrix4(), e = new THREE.Euler(0, 0, 0, 'YXZ'), turn = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
    /** @type {number[]} */ const locks = parts.map((part) => (q.sockets.includes(part) ? 1 : 0)); // how far each part has turned in its socket
    const bowlAt = (i, n) => ({ ...inside.world(spots.altar.u + (i - (n - 1) / 2) * 0.43, spots.altar.v - 0.3), y: spots.altar.y + spots.altar.tall + 0.012 });
    // Where the parts, the map and the meat lie. The map lies in front, as you put it down: drawn side up, its letters away from you. src/survive/show.js draws them.
    const place = () => {
      const list = [], book = live.book, floor = nextFloor(state, book) || book.floors.length, high = spots.altar.y + spots.altar.tall;
      if (q.laid) list.push({ thing: { kind: 'map', of: '', id: 'altar' }, room: 'hall', ...inside.world(spots.altar.u, spots.altar.v + 0.26), y: high + 0.014, turn: [-Math.PI / 2, yaw + 0.05, 0], size: 1.6 });
      // The bowls belong to the floor that waits. Right after the last gift they stay full for a while.
      const full = shown.floor !== floor && shown.until > state.clock ? shown.floor : floor, many = givenFor(state, full);
      for (let i = 0; i < Math.min(many, book.need); i++) { // the meat in the middle of its bowl, the bone over the rim, towards you
        const at = bowlAt(i, book.need), way = yaw + Math.PI + 0.55 - i * 0.5, tilt = 1.68, off = 0.15; list.push({ thing: { kind: 'meat', of: book.floors[full - 1].animal, id: `gift ${i}` }, room: 'hall', x: at.x - Math.sin(way) * off, z: at.z - Math.cos(way) * off, y: at.y + 0.056 - Math.cos(tilt) * off, turn: [tilt, way, 0], size: 1.3 }); }
      parts.forEach((part, i) => {
        const thing = { kind: part, of: '', id: part }, { out = 0 } = files['data/things.json'][part]; // a flat part would lie inside the wall otherwise
        if (q.niche.includes(part)) {
          const niche = spots.niches[i], { bench } = spots;
          if (niche) list.push({ thing, room: niche.room, ...inside.world(niche.u, niche.v - 0.06 + out * NICHE), y: niche.y, turn: [Math.PI / 2, yaw, 0], size: NICHE });
          list.push({ thing, room: bench.room, ...inside.world(bench.u, bench.v + (i - (parts.length - 1) / 2) * 0.6), y: bench.y + bench.tall + 0.02, turn: [1.45, yaw + 1.1, 0], size: 1.5 });
        } else if (q.sockets.includes(part)) { const { sockets } = spots; list.push({ thing, room: sockets.room, ...inside.world(socketAt(i), sockets.v + sockets.face * (mix(0.3, 0.13, smooth(0, 0.35, locks[i])) + out)), y: sockets.y + 0.95, turn: [Math.PI / 2, yaw + (sockets.face > 0 ? 0 : Math.PI), 0, Math.PI * 1.5 * (1 - smooth(0.3, 1, locks[i]))], size: 1.9 }); }
      });
      shared.placed = list; core.emit('placed');
    };
    const shown = { floor: 0, until: 0 };

    // --- Light: in the letters of a totem, and around the machine once it runs ---
    const [glowVertex, glowFragment] = files[GLOW].split('//--');
    const glow = (points) => { // points: [x, y, z, along (0 to 1), across (-1 to 1)], in fours
      const g = new THREE.BufferGeometry(), at = [], way = [], index = [];
      points.forEach(([x, y, z, a, b], i) => { at.push(x, y, z); way.push(a, b); if (i % 4 === 0) index.push(i, i + 1, i + 2, i, i + 2, i + 3); });
      g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('way', new THREE.Float32BufferAttribute(way, 2)); g.setIndex(index);
      const mesh = new THREE.Mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: glowVertex, fragmentShader: glowFragment, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { done: { value: 0 }, shine: { value: 0 }, wide: { value: 0.3 } } }));
      mesh.frustumCulled = false; mesh.renderOrder = 19; mesh.visible = false; return add(mesh);
    };
    const [cutVertex, cutFragment] = files[CUT].split('//--'), rock = island.sun;
    totems.forEach((totem) => { // the cuts themselves
      const at = [], way = [], index = [], put = (half, low, out, dark) => { for (const line of [...letterLines(totem.letter), ...notchLines(totem.notch)]) for (let i = 1; i < line.length; i++) {
        const [a0, y0] = line[i - 1], [a1, y1] = line[i], l = Math.hypot(a1 - a0, y1 - y0), dx = (a1 - a0) / l * half, dy = (y1 - y0) / l * half, n = at.length / 3;
        for (const [a, y] of [[a0 - dx + dy, y0 - dy - dx], [a1 + dx + dy, y1 + dy - dx], [a1 + dx - dy, y1 + dy + dx], [a0 - dx - dy, y0 - dy + dx]]) { const o = frontAt(y) + out; at.push(totem.x + totem.across.x * a + totem.face.x * o, totem.y + y - low, totem.z + totem.across.z * a + totem.face.z * o); way.push(dark, clamp((2.6 - y) / 1.1)); }
        index.push(n, n + 1, n + 2, n, n + 2, n + 3);
      } };
      put(0.068, 0.02, 0.03, 0); put(0.06, 0, 0.034, 1);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('way', new THREE.Float32BufferAttribute(way, 2)); g.setIndex(index); g.computeBoundingSphere();
      const lit = clamp(0.62 + 0.5 * (totem.face.x * rock.x + totem.face.z * rock.z)), mesh = new THREE.Mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: cutVertex, fragmentShader: cutFragment, side: THREE.DoubleSide, uniforms: { dark: { value: new THREE.Vector3(...hex('#3b3450')) }, edge: { value: new THREE.Vector3(...hex('#f4ead6')).multiplyScalar(lit) } } }));
      mesh.renderOrder = -3; add(mesh);
    });
    const letters = totems.map((totem) => {
      const lines = [...letterLines(totem.letter), ...notchLines(totem.notch)], long = lines.map((line) => line.slice(1).reduce((n, [x, y], i) => n + Math.hypot(x - line[i][0], y - line[i][1]), 0)), all = long.reduce((a, b) => a + b, 0), points = [], half = 0.17; let gone = 0;
      const at = (a, y, t, k) => [totem.x + totem.across.x * a + totem.face.x * (frontAt(y) + 0.05), totem.y + y, totem.z + totem.across.z * a + totem.face.z * (frontAt(y) + 0.05), t, k];
      lines.forEach((line) => { for (let i = 1; i < line.length; i++) { const [a0, y0] = line[i - 1], [a1, y1] = line[i], l = Math.hypot(a1 - a0, y1 - y0), dx = (a1 - a0) / l, dy = (y1 - y0) / l, nx = -dy * half, ny = dx * half, t0 = gone / all; gone += l; const t1 = gone / all; points.push(at(a0 - nx, y0 - ny, t0, -1), at(a1 - nx, y1 - ny, t1, -1), at(a1 + nx, y1 + ny, t1, 1), at(a0 + nx, y0 + ny, t0, 1)); } });
      return glow(points);
    });
    // The same light in the letters that you cut into the door.
    const { door: stone1 } = spots, etched = moving.plan.slots.map(({ notch }) => {
      const points = [], half = 0.085, at = (x, y, t, k) => { const { x: a, z } = inside.world(stone1.u - x * stone1.face, stone1.v + stone1.face * 0.075); return [a, stone1.y + y, z, t, k]; };
      for (const { points: line, from, to } of moving.plan.letter(notch)) for (let i = 1; i < line.length; i++) {
        const [a0, y0] = line[i - 1], [a1, y1] = line[i], l = Math.hypot(a1 - a0, y1 - y0), dx = (a1 - a0) / l, dy = (y1 - y0) / l, nx = -dy * half, ny = dx * half, t0 = mix(from, to, (i - 1) / (line.length - 1)), t1 = mix(from, to, i / (line.length - 1));
        points.push(at(a0 - nx, y0 - ny, t0, -1), at(a1 - nx, y1 - ny, t1, -1), at(a1 + nx, y1 + ny, t1, 1), at(a0 + nx, y0 + ny, t0, 1));
      }
      const mesh = glow(points); mesh.material.uniforms.wide.value = 0.4; return { notch, mesh, shine: 0 };
    });
    const around = (u0, u1, v0, v1, y, high) => { // a skirt of light around a box
      const corners = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], points = [];
      corners.forEach(([a, b], i) => { const [c, d] = corners[(i + 1) % 4], from = inside.world(a, b), to = inside.world(c, d); points.push([from.x, y - high, from.z, 0, -1], [to.x, y - high, to.z, 0, -1], [to.x, y + high, to.z, 0, 1], [from.x, y + high, from.z, 0, 1]); });
      return glow(points);
    };
    const { machine } = spots, hum = around(machine.u0 - 0.05, machine.u1 + 0.05, machine.v0 - 0.05, machine.v1 + 0.05, machine.y + 0.16, 0.42); hum.material.uniforms.wide.value = 0.42;
    const rings = parts.map((_, i) => { const points = [], { sockets } = spots, n = 28; for (let k = 0; k < n; k++) { const at = (w, r, b) => { const { x, z } = inside.world(socketAt(i) + Math.cos(w) * r, sockets.v + sockets.face * 0.17); return [x, sockets.y + 0.95 + Math.sin(w) * r, z, 0, b]; }, a = k / n * Math.PI * 2, b = (k + 1) / n * Math.PI * 2; points.push(at(a, 0.08, -1), at(b, 0.08, -1), at(b, 0.32, 1), at(a, 0.32, 1)); } const mesh = glow(points); mesh.material.uniforms.wide.value = 0.34; return mesh; });

    // --- What can be seen from here ---
    const eye = new THREE.Vector3(), planes = new Float32Array(12), corner = [0, 1, 2, 3].map(() => new THREE.Vector3()), n = new THREE.Vector3(), dim = new THREE.Vector3(1, 1, 1), lamped = new THREE.Vector3(), goal = new THREE.Vector3(), white = [1, 1, 1];
    // Four planes through your eyes and the edges of the doorway, facing in.
    const frameOf = () => {
      const { along, front } = island.temple, y0 = base - 0.4, y1 = base + porch.doorTall - 0.04, w = porch.doorHalf - 0.04, top = w * 0.78; // it leans in towards the top
      [[-w, y0], [w, y0], [top, y1], [-top, y1]].forEach(([u, y], i) => corner[i].set(along.x * u + front.x * porch.out, y, along.z * u + front.z * porch.out).sub(eye));
      for (let i = 0; i < 4; i++) { n.crossVectors(corner[i], corner[(i + 1) % 4]).normalize(); if (n.dot(corner[(i + 2) % 4]) < 0) n.negate(); n.toArray(planes, i * 3); }
      return planes;
    };
    painter.uniforms.hollow.value.set(island.temple.front.x, island.temple.front.z, porch.out, 0);
    let painted = false, count = 0; // has the hall arrived? Until then the doorway stays dark
    const see = () => {
      if (count++ % 20 === 0) painted = !todo.length && !asked && [...painter.groups].some((group) => group.room === 'hall');
      eye.copy(camera.position); camera.getWorldDirection(v);
      const { u, v: out } = inside.local(eye.x, eye.z), ahead = out - porch.out, facing = v.x * island.temple.front.x + v.z * island.temple.front.z, near = Math.abs(ahead) < 0.55 && Math.abs(u) < 3;
      if (p.room) {
        const rooms = inside.sees(p.room);
        // The land shows through the doorway only, and only if you look its way.
        const land = rooms.has('door') && (near || facing > -0.25) && (p.room !== 'stairs 1' || eye.y > inside.ground - 0.6);
        painter.look(true, rooms, land, near ? null : frameOf(), near);
      } else {
        const close = painted && moving.door > 0 && ahead > 0 && ahead < 34 && Math.abs(u) < ahead * 1.9 + 2 && facing < 0.35, rooms = close ? inside.sees(ahead < 9 ? 'door' : 'hall') : [];
        painter.look(false, rooms, true, close && !near ? frameOf() : null, close && near);
      }
      painter.uniforms.hollow.value.w = painter.view.rooms.size ? base + porch.doorTall : 0;
    };

    const undo = [core.on('changed', place), core.on('did', ({ what, floor }) => { if (what === 'gave') { shown.floor = floor; shown.until = state.clock + 6; place(); } })];
    place();
    let empty = false;
    return {
      get ready() { return !early.length && !asked && (!todo.length || !way.wakes || (!p.room && Math.hypot(p.x - door.x, p.z - door.z) > NEAR)); }, plates, shells,
      file(path) { if ([SHADER, GLOW, CUT, TUBE, 'src/look/shaders/stone.glsl', 'src/look/shaders/line.glsl', 'data/quest.json'].includes(path)) core.use(core.modules.get('scenery').module); },
      frame(dt) {
        see();
        const { view } = painter, far = Math.hypot(p.x - door.x, p.z - door.z);
        if (early.length ? early[0]() !== false : todo.length && way.wakes && (far < NEAR || p.room) && todo[0]() !== false) (early.length ? early : todo).shift();
        for (const [name, group] of shells) group.visible = name === 'porch' ? !p.room || view.open : name === 'leaf' ? moving.door < 1 : view.rooms.has(name);
        for (const one of plates) one.mesh.visible = one === named.door ? moving.door < 1 && grown.value > 0.9 && far < 150 : one.room ? view.rooms.has(one.room) || (named.slabs?.includes(one) && view.rooms.has(gates[named.slabs.indexOf(one)].room)) : !p.room && far < 60;
        // The door: it trembles, then sinks. The knife's letter grows in it, and light runs through all of it once the word is there.
        if (named.door) {
          const { door } = moving, { uniforms } = named.door.mesh.material, { doing } = shared, cuts = doing?.what === 'etch' && !doing.made ? doing.notch : null, key = `${q.word}/${cuts}`;
          if (key !== named.door.drawn && door < 1) { named.door.drawn = key; named.door.art.draw(q.word, cuts); uniforms.picture.value.needsUpdate = true; }
          uniforms.done.value = cuts === null ? 1 : doing.share ?? 0; uniforms.shine.value = q.open ? 0.75 * smooth(0, 0.14, door) * (1 - smooth(0.6, 0.95, door)) : 0;
          const sunk = smooth(0.18, 1, door) ** 1.25 * (way.tall + 0.3), shakes = door > 0.12 && door < 1 && !shared.stillness ? Math.sin(state.clock * 64) * 0.007 : 0;
          for (const mesh of [named.door.mesh, shells.get('leaf')]) if (mesh) mesh.position.set(island.temple.along.x * shakes, -sunk, island.temple.along.z * shakes);
          for (const one of etched) {
            const mine = cuts === one.notch, goal = mine ? 1 : q.word.includes(one.notch) ? (q.open ? 1 : 0.4) : 0; one.shine += clamp(goal - one.shine, -dt / 2.5, dt / 0.7);
            one.mesh.visible = one.shine > 0.01 && door < 1 && !p.room && far < 40; one.mesh.position.y = -sunk; one.mesh.material.uniforms.shine.value = one.shine * 0.8 * (1 - smooth(0.25, 0.45, door)); one.mesh.material.uniforms.done.value = mine ? doing.share ?? 0 : 1;
          }
        }
        named.slabs?.forEach((one, k) => { const t = moving.slabs[k]; one.mesh.position.y = -smooth(0, 1, t) * (gates[k].tall + 0.25); if (t >= 1) one.mesh.visible = false; if (t > 0 && t < 1 && !shared.stillness) one.mesh.position.x = Math.sin(state.clock * 70) * 0.006; });
        named.baits?.forEach((one, i) => { const { uniforms } = one.mesh.material, t = moving.carved[i]; uniforms.done.value = t; uniforms.shine.value = q.seen.includes(i + 1) || t < 1 ? 0 : 0.35 + 0.3 * Math.sin(state.clock * 2.2); });
        named.lines?.forEach((one) => { const hint = hintAt(state, live.book, one.part); if (hint !== one.hint) { one.hint = hint; one.mesh.material.uniforms.picture.value.dispose(); one.mesh.material.uniforms.picture.value = pictureOf(drawText(quest.parts[one.part].socket, one.at, { pixels: 512, number: hint })); } if (isCovered(state, live.book, one.part)) one.mesh.visible = false; });

        // Bowls and sockets.
        const hall = view.rooms.has('hall'), last = view.rooms.has(spots.sockets.room), put = (figure, at, y, spin) => { figure.bones[figure.next++].copy(m.compose(v.set(at.x, y, at.z), turn.setFromEuler(e.set(0, spin, 0)), one)); };
        bowls.next = stands.next = 0;
        if (hall) for (let i = 0; i < live.book.need && i < bowls.bones.length; i++) { const at = bowlAt(i, live.book.need); put(bowls, at, at.y, yaw); }
        if (last) parts.forEach((part, i) => { if (!isCovered(state, live.book, part)) put(stands, inside.world(socketAt(i), spots.sockets.v), spots.sockets.y, yaw + (spots.sockets.face > 0 ? 0 : Math.PI)); });
        bowls.count = bowls.next; stands.count = stands.next;
        // A part turns until it locks.
        let turned = false;
        parts.forEach((part, i) => { const to = q.sockets.includes(part) ? 1 : 0; if (locks[i] === to) return; locks[i] = to ? Math.min(1, locks[i] + dt / 1.1) : 0; turned = true; });
        if (turned || empty !== shown.until > state.clock) { empty = shown.until > state.clock; place(); }

        // The tube flickers, and everything in its light with it.
        if (lampRoom) {
          const burns = shared.stillness ? 1 : burning(state.clock), was = neon.neon.value; neon.neon.value = burns; halo.visible = view.rooms.has(lampRoom.name);
          if (p.room === lampRoom.name && was >= 0.7 && burns < 0.7) core.emit('flicker', { x: neon.lamp.value[0].x, z: neon.lamp.value[0].z });
          for (const one of plates) if (one.room === lampRoom.name) { one.share ??= shareOf(one.at.u, one.at.v, one.at.y, [0, one.at.face, 0]); one.mesh.material.uniforms.dim.value = 1 - one.share * (1 - burns); }
        }

        // Light.
        totems.forEach((totem, i) => { const shine = moving.lights[i], { uniforms } = letters[i].material, cutting = moving.lit === i && shared.doing?.what === 'engrave' && !shared.doing.made; letters[i].visible = shine > 0.01 && Math.hypot(totem.x - p.x, totem.z - p.z) < 70 && !p.room; uniforms.shine.value = shine * (shared.stillness ? 1 : 0.93 + 0.07 * Math.sin(state.clock * 5)); uniforms.done.value = cutting ? shared.doing.share ?? 0 : 1; });
        hum.visible = last && moving.hum > 0.01; hum.material.uniforms.shine.value = moving.hum * (0.75 + 0.15 * Math.sin(state.clock * 3)); hum.material.uniforms.done.value = 1;
        rings.forEach((mesh, i) => { const t = smooth(0.8, 1, locks[i]); mesh.visible = last && t > 0; mesh.material.uniforms.shine.value = t * 0.9; mesh.material.uniforms.done.value = 1; });

        // Your hands and what lies here take on the light of the room.
        if (p.room) { const { bright, colour } = lightOf(p.room), at = inside.local(p.x, p.z), dark = clamp(bright(at.u, at.v, p.y + 1.1, 0, 0, 1) * 0.8 + 0.42), k = mix(dark, Math.sqrt(dark), painter.uniforms.owl.value), c = colour(k * 1.2), top = Math.max(...c); goal.fromArray(c).multiplyScalar((0.62 + 0.38 * k) / top); } else goal.fromArray(shared.air?.light ?? white);
        dim.lerp(goal, 1 - Math.exp(-3 * dt)); shared.dim = dim;
        if (p.room && p.room === lampRoom?.name) { const at = inside.local(p.x, p.z); shared.dim = lamped.copy(dim).multiplyScalar(1 - shareOf(at.u, at.v, p.y + 1.1) * (1 - neon.neon.value)); }
      },
      stop() { stopped = true; for (const run of undo) run(); for (const one of keep) { one.removeFromParent(); one.traverse((mesh) => { mesh.geometry?.dispose(); mesh.material?.uniforms.picture?.value.dispose(); mesh.material?.dispose(); }); } marks?.dispose(); bowls.dispose(); stands.dispose(); shared.placed = shared.dim = null; painter.look(false, [], true, null); painter.uniforms.hollow.value.w = 0; },
    };
  },
};
