// How a sea turtle spends its day: it eats at the rocky shelf where its food grows, crawls down to the water, swims along the
// coast for a while, comes ashore and crawls back to its food. On land it leaves a wide track, so whoever follows one finds
// something to eat. It never fights. Come close and it draws in its head and waits. Stand still and it looks out again.
// Everything it has to remember is plain data in me.state. A save leaves it out, so after a reload it is back at its food:
//   food, plate   where it eats, and what it looks at while it does
//   tracks        its track in pieces, the oldest first: x, z and yaw of each print. src/animals/trail.js paints them
import { clamp, ease, smooth, span } from '../../lib/math.js';
import { follow, forget, Way } from '../way.js';

const CLOSE = 2.6, SAFE = 4.6, PRINT = 0.62, PIECE = 26, PIECES = 6; // metres, and prints in a piece of its track
const SWIMS = 0.5; // it swims in water this deep, for one of normal size
const FOOD = ['seagrapes', 'starkelp'];

const round = (x, n) => Math.round(x * n) / n;
// The way inland: the direction in which the sea gets further away.
const inlandWay = (island, x, z) => { const e = 1.5, gx = island.inland(x + e, z) - island.inland(x - e, z), gz = island.inland(x, z + e) - island.inland(x, z - e), l = span(gx, gz) || 1; return { x: gx / l, z: gz / l }; };
// The next place along the coast, on one side (1 or -1), so many metres from the sea.
const along = (island, at, side, step, inland) => {
  const w = inlandWay(island, at.x, at.z), x = at.x - w.z * side * step, z = at.z + w.x * side * step, v = inlandWay(island, x, z), off = clamp(inland - island.inland(x, z), -step, step);
  return { x: x + v.x * off, z: z + v.z * off };
};

const mark = (state, x, z, yaw) => {
  const { tracks } = state;
  if (!tracks.length || tracks.at(-1).length >= PIECE * 3) { tracks.push(tracks.length ? tracks.at(-1).slice(-3) : []); if (tracks.length > PIECES) tracks.shift(); } // a new piece begins where the last one ended
  tracks.at(-1).push(round(x, 100), round(z, 100), round(yaw, 100));
};

export default function turtle(me, { you, mover, random, dt }) {
  const { state, at, size } = me, { island } = mover, far = you ? span(you.x - at.x, you.z - at.z) : 1e9, deep = island.waterAt(at.x, at.z) - island.floor(at.x, at.z), swims = deep > SWIMS * size;
  const start = (doing, seconds) => { state.doing = doing; state.left = seconds; state.told = false; forget(me); };
  state.left -= dt; state.tracks ??= [];
  // In the water its flippers are wings.
  if (swims && me.rig.act?.name !== 'swim') me.play('swim'); else if (!swims && me.rig.act?.name === 'swim') me.rig.rest(0.5);
  // Half of its shell shows above the water, and now and then it dives a little.
  me.wet = (me.wet ?? 0) + dt; at.up = ease(at.up, swims ? -0.46 * size - Math.min(0.45, Math.max(0, deep - 1.1)) * smooth(0.3, 0.9, Math.sin(me.wet * 0.5)) : 0, swims ? 1.6 : 4, dt);
  const last = state.tracks.at(-1);
  if (deep < 0.03 && (!last || span(at.x - last.at(-3), at.z - last.at(-2)) > PRINT * size)) mark(state, at.x, at.z, at.yaw);

  // --- You ---
  const moving = (you?.speed ?? 0) > 0.7, scares = far < CLOSE * size + 0.6 && moving && !(state.trust > 0 && far > 1.2 * size + 0.3);
  state.trust = Math.max(0, (state.trust ?? 0) - dt);
  if (state.hit) { state.hit = false; state.trust = 0; if (!swims) { me.stop(); me.face(null); me.play('hide', { seconds: 0.16 }); start('hide', 6); state.calm = -5; } } // see fights.js
  if (state.doing === 'hide') {
    me.stop(); me.watch(null);
    // It counts how long all has been quiet.
    state.calm = moving && far < SAFE ? Math.min(state.calm, 0) : state.calm + dt;
    if (me.rig.act?.name !== 'hide') me.play('hide');
    if (state.calm > (far > SAFE ? 1.2 : 3.2)) { me.play('peek'); start('peek', 3.6); }
    return;
  }
  if (!swims && scares) { me.stop(); me.face(null); me.play('hide'); state.calm = 0; start('hide', 6); return; }
  if (state.doing === 'peek' || state.doing === 'meet') {
    me.stop(); me.watch(far < 9 && you ? { x: you.x, y: you.y + 1.4, z: you.z } : null);
    if (state.left > 0) return;
    if (state.doing === 'peek' && far < SAFE) { me.play(random() < 0.5 ? 'greet' : 'lookup'); state.trust = 25; start('meet', 3); return; } // it has got used to you
    me.watch(null); start(state.then ?? 'crawl', state.then === 'eat' ? 14 : 200);
    return;
  }

  // --- Its day ---
  const go = (to, pace, speed = 0) => { const left = follow(me, mover, to, { pace, speed, room: 0.35 * size }, dt); return left === null ? false : left === 'none' ? 'none' : left < 0.8 * size; };
  state.then = state.doing;
  if (state.doing === 'swim') {
    // From place to place along the coast, faster if you come near.
    const flees = you && far < 6;
    if (!state.to) {
      let to = null; for (const inland of [-14, -11.5, -16]) { const spot = along(island, at, state.way, 9, inland); if (mover.free(spot.x, spot.z, 0.4 * size)) { to = spot; break; } }
      if (!to) { state.way = -state.way; state.laps = (state.laps ?? 0) + 1; if (state.laps > 3) { state.laps = 0; start('crawl', 200); } return; }
      state.to = to;
    }
    const there = go(state.to, 'swim', flees ? 2.7 : 0);
    if (!there) return;
    state.to = null; if (there === 'none') state.way = -state.way;
    if (state.left < 0 && !flees) start('crawl', 240);
    return;
  }
  if (state.doing === 'crawl') { // back to its food
    const there = go(state.food, swims ? 'swim' : 'walk');
    if (!there && state.left > 0) return;
    if (there === 'none') { state.food = { x: round(at.x, 100), z: round(at.z, 100) }; state.plate = null; }
    me.stop(); start('eat', 25 + random() * 30);
    return;
  }
  if (state.doing === 'sea') {
    state.to ??= sea(island, mover, at, size);
    const there = state.to ? go(state.to, swims ? 'swim' : 'walk') : 'none';
    if (!there && state.left > 0) return;
    state.to = null; state.way = random() < 0.5 ? -1 : 1; start(there === 'none' ? 'eat' : 'swim', there === 'none' ? 30 : 14 + random() * 14);
    return;
  }
  // Eating, with pauses.
  if (state.doing !== 'eat') start('eat', 20);
  me.stop(); me.face(state.plate ? Math.atan2(at.x - state.plate.x, at.z - state.plate.z) : null);
  if (state.left < 0) { me.rig.rest(0.4); me.face(null); state.to = null; start('sea', 240); return; }
  if (!me.rig.act) { const pick = random(); me.play(pick < 0.6 ? 'eat' : pick < 0.74 ? 'look' : pick < 0.86 ? 'stretch' : 'sniff', pick < 0.6 ? { seconds: 4 } : {}); state.pause = pick < 0.6 ? 7 + random() * 6 : 0; }
  if (me.rig.act?.name === 'eat' && (state.pause -= dt) < 0) me.rig.rest(0.5);
}

// The nearest place in the sea from here where it can swim.
function sea(island, mover, at, size) {
  let best = null, least = 1e9;
  for (let i = 0; i < 48; i++) {
    const w = i / 16 * Math.PI * 2, r = 11 + 6 * Math.floor(i / 16), x = at.x + Math.cos(w) * r, z = at.z + Math.sin(w) * r, d = island.inland(x, z);
    if (d < -9 && d > -17 && r + Math.abs(d + 12) < least && mover.free(x, z, 0.4 * size)) { best = { x, z }; least = r + Math.abs(d + 12); }
  }
  return best;
}

// Where one that lives here for the first time starts: at its food, with a track behind it that leads there from the sea. The one
// nearest to where you wake came ashore close to that place.
turtle.settle = (state, { scene, mover, shelf }) => {
  const { island } = scene, size = 1;
  let plant = null, near = 1e9;
  scene.near(shelf.x, shelf.z, 14, (one) => { const d = span(one.x - shelf.x, one.z - shelf.z); if (FOOD.includes(one.rule.food) && d < near && island.inland(one.x, one.z) > -1) { plant = one; near = d; } });
  const at = plant ?? shelf, way = inlandWay(island, at.x, at.z);
  // On dry, even ground beside it, from where there is a way down to the sea: rocks stand close together there.
  const places = [];
  for (let i = 0; i < 90; i++) {
    const w = i * 2.4, r = 1.1 + i * 0.08, x = at.x + Math.cos(w) * r, z = at.z + Math.sin(w) * r, rough = 1 - island.normal(x, z, 0.5).y;
    if (mover.free(x, z, 0.5)) places.push({ x, z, score: rough * 40 + r + (island.tideEdge(x, z) < 0.9 || island.inland(x, z) < 1.5 ? 100 : 0) + (mover.free(x, z, 1.2) ? 0 : 4) });
  }
  const leads = (from) => { const to = sea(island, mover, from, size), way = to && new Way(mover.free, from, to, { room: 0.35 * size, most: 900 }); return Boolean(way?.work(1200) && way.points); };
  const food = places.sort((a, b) => a.score - b.score).slice(0, 12).find(leads) ?? places[0] ?? mover.spot(at.x + way.x * 1.2, at.z + way.z * 1.2, 0.5);
  Object.assign(state, { x: food.x, z: food.z, food: { x: round(food.x, 100), z: round(food.z, 100) }, home: { x: food.x, z: food.z }, plate: { x: round(at.x, 10), z: round(at.z, 10) }, doing: 'eat', left: 40, tracks: [] });
  // Backwards from the food along the beach, towards where you wake.
  const { start } = island, towards = (one) => span(one.x - start.x, one.z - start.z), a = along(island, food, 1, 6, 6), b = along(island, food, -1, 6, 6), side = towards(a) < towards(b) ? 1 : -1, points = [];
  let one = { x: food.x, z: food.z }, long = 0;
  const most = Math.min(PIECE * PIECES * PRINT * 0.95, Math.max(34, towards(food) < 170 ? towards(food) - 16 : 0));
  while (long < most) {
    const next = along(island, one, side, PRINT * size, clamp(4.5 + 1.8 * Math.sin(long * 0.11) + 1.2 * Math.sin(long * 0.29 + 1), 2, long * 0.5 + island.inland(food.x, food.z)));
    points.push({ x: next.x, z: next.z, yaw: Math.atan2(next.x - one.x, next.z - one.z) }); long += span(next.x - one.x, next.z - one.z) || 1; one = next;
  }
  // The last metres are the way out of the water.
  for (let i = 0; i < 9; i++) { const w = inlandWay(island, one.x, one.z), next = { x: one.x - w.x * PRINT, z: one.z - w.z * PRINT }; points.push({ ...next, yaw: Math.atan2(next.x - one.x, next.z - one.z) }); one = next; }
  for (const point of points.reverse()) if (island.waterAt(point.x, point.z) < island.floor(point.x, point.z) - 0.02) mark(state, point.x, point.z, point.yaw);
  state.yaw = Math.atan2(food.x - at.x, food.z - at.z);
};
