// A tester that stays alive: for 20 minutes of game time on each of several islands it looks for coconuts, eats, drinks,
// lays bait or hunts without any, and the page is reloaded at random moments. It only uses the presses a player has, and finds its way
// around things by itself. The islands run at the same time, without drawing, as fast as the computer can.
import { launch, PHONE } from './browser.mjs';
import { openGame, startServer } from './game.mjs';

const SEEDS = ['stay 1', 'stay 2', 'stay 3', 'stay 4'], SLICE = 6; // seconds of game time between two looks at it

// Runs in the page. brushwildBot.run(seconds) plays that long and tells what happened.
// With quest it plays the whole game instead (tools/whole.mjs), and only eats and drinks when it has to.
export async function player([place, hunts, quest = false]) {
  const w = /** @type {any} */ (window), c = w.brushwild, { state, shared } = c, p = state.player, { island } = shared.scene, { Way } = await import(`${place}src/animals/way.js`), things = c.get('things'), input = c.get('input'), animals = c.get('animals');
  const random = Math.random, far = (a) => Math.hypot(a.x - p.x, a.z - p.z), turned = (a) => { const d = Math.atan2(-(a.x - p.x), -(a.z - p.z)) - p.yaw; return Math.atan2(Math.sin(d), Math.cos(d)); };
  const count = { ate: 0, drank: 0, baits: 0, fled: 0, beaten: 0, fallen: 0, fights: 0, found: 0, lured: 0, picked: 0 };
  // Where a person can walk. Animals keep off the cliffs, so their own rule would leave the tester stranded up there.
  // It keeps its feet dry, except to fetch something that floats.
  const { temple } = island, free = (x, z, room, wet = false) => {
    if (!wet && (island.inland(x, z) < 3 || island.pondEdge(x, z) < 1 || island.zones.water(x, z) - island.height(x, z) > 0.45)) return false;
    const { u, v } = temple.local(x, z);
    if (Math.max(Math.abs(u), Math.abs(v)) < temple.foot + 1) return false;
    let ok = true; shared.scene.solids(x, z, 3, (plant, wide) => { if (Math.hypot(plant.x - x, plant.z - z) < wide + Math.min(room, 0.45)) ok = false; });
    return ok;
  };
  const wade = (x, z, room) => free(x, z, room, true);
  let goal = null, way = null, at = 0, stuck = 0, best = 1e9, busy = 0, answered = 0, waits = 0, lowest = 100, walks = 0, lazy = {}, aside = 0;
  for (const [event, name] of [['fallen', 'fallen'], ['found', 'found']]) c.on(event, () => count[name]++);
  c.on('did', ({ what }) => { if (what === 'ate') count.ate++; if (what === 'gulp') count.drank++; if (what === 'made') count.baits++; if (what === 'picked') count.picked++; if (what === 'munch') lazy.munch = 1; });
  c.on('fight', ({ name, detail }) => { if (name === 'begin') count.fights++; if (name === 'end' && detail === 'fled') count.fled++; if (name === 'end' && detail === 'beaten') count.beaten++; });
  const press = (action, more) => { input.press(action, c.lastDrawn, more); busy = 0.35; };
  const set = (kind, spot, near, more) => { if (goal?.kind === kind) return; goal = { kind, x: spot.x, z: spot.z, near, ...more }; way = new Way(more?.free ?? free, p, goal, { room: 0.42, most: 40000 }); at = 0; stuck = 0; best = 1e9; };
  const bad = new Set();

  // Walks towards the goal. True once it is there.
  const walk = (dt) => {
    if (far(goal) < goal.near) { input.x = input.z = 0; p.yaw += turned(goal) * Math.min(1, dt * 8); return true; }
    let to = goal;
    if (way && !way.done) { way.work(400); input.x = input.z = 0; if (!way.done) return false; if (!way.points) { bad.add(goal.id); goal = null; aside = 0.8; p.yaw = island.inland(p.x, p.z) < 5 ? p.yaw + turned({ x: 0, z: 0 }) : p.yaw + (random() - 0.5) * 5; return false; } } // in a tight spot: a few steps any way
    if (way?.points) { while (at < way.points.length && far(way.points[at]) < 0.9) at++; to = way.points[at] ?? goal; }
    const left = far(to) + (way?.points ? (way.points.length - at) * 1.5 : 0);
    if (left < best - 0.2) { best = left; stuck = 0; } else if ((stuck += dt) > 5) { walks++; bad.add(goal.id); goal = null; return false; }
    const turn = turned(to); p.yaw += Math.max(-5 * dt, Math.min(5 * dt, turn * 9 * dt)); input.x = 0; input.z = Math.abs(turn) < 0.9 ? 1 : 0.1;
    return false;
  };
  const fight = (f, foe) => {
    const me = foe, note = f.note; input.x = input.z = 0; p.yaw += turned(me.at) * 0.2;
    if (f.phase === 'pattern' && note && note.ask !== 'still' && note.lands !== answered && note.lands - state.clock < 0.06) { answered = note.lands; if (random() < 0.82) press(note.ask, note.ask === 'dodge' ? { x: Math.cos(p.yaw), z: -Math.sin(p.yaw) } : null); return; }
    // Weak: it backs off between the strikes, until the animal gives up, and goes to eat.
    if (p.health < 50 && f.phase !== 'pattern') { p.yaw = Math.atan2(me.at.x - p.x, me.at.z - p.z); input.z = 1; return; }
    if (!['open', 'stun', 'yield'].includes(f.phase) || busy > 0) return;
    if (far(me.at) > c.tuning.fight.knife.reach + c.tuning.fight.knife.body * me.size - 0.2) input.z = 1; else press('attack', { x: 1, y: 0 });
  };

  // --- The quest: what to do next follows from what the ? says, as it does for a player who reads it. ---
  const Q = quest ? c.get('quest') : null, rules = await import(`${place}src/quest/rules.js`), { inside, totems } = shared.scene, chain = ['out', 'door', ...inside.names.flatMap((name, i) => (i ? [`stairs ${i}`, name] : [name]))], heard = [];
  let needy = false, tries = 0, { pond } = island; // the one it drinks from
  const straight = (x, z) => { const turn = turned({ x, z }); p.yaw += Math.max(-6 * steer.dt, Math.min(6 * steer.dt, turn * 9 * steer.dt)); input.x = 0; input.z = Math.abs(turn) < 0.7 ? 1 : 0; if ((stuck += steer.dt) > 9) { stuck = 0; walks++; aside = 0.6; p.yaw += (random() - 0.5) * 4; } };
  const freeIn = (name) => { const { y0 } = inside.byName.get(name); return (x, z, room) => { const { u, v } = inside.local(x, z); return inside.stand(u, v, y0, Math.min(room, 0.37))?.name === name; }; };
  // Goes to a place in any room, or outside. True once it is there and looks at it.
  const travel = (room, x, z, near, id, wet = false) => {
    const here = p.room ?? 'out', from = chain.indexOf(here), to = chain.indexOf(room ?? 'out');
    if (from === to) { set(`go ${id}`, { x, z }, near, { id, free: p.room ? freeIn(here) : wet ? wade : free }); return walk(steer.dt); }
    const next = chain[from + Math.sign(to - from)], porch = temple.porch.out, { u, v } = inside.local(p.x, p.z), at = (a, b) => inside.world(a, b);
    if (here === 'out') { // up to the door, then straight in
      const front = Math.max(temple.foot + 1.6, porch + 1.6);
      if (Math.abs(u) < 0.6 && v < front + 1.5 && v > 0) { goal = null; const q = at(0, porch - 1.2); straight(q.x, q.z); return false; }
      const q = at(0, front); set('door', q, 0.5, { id: 'door' }); walk(steer.dt); return false;
    }
    const [space, other] = [inside.byName.get(here), inside.byName.get(next)];
    if (here === 'door') { const q = next === 'out' ? at(0, porch + 2) : at(0, space.v0 - 0.9); straight(q.x, q.z); return false; }
    if (space.kind === 'stairs') { const q = at(space.lane, other.v0 > space.v0 ? other.v0 + 1 : other.v1 - 1); straight(q.x, q.z); return false; }
    const lane = other.lane ?? 0, up = other.v0 > space.v0 && other.v1 > space.v1, edge = up ? space.v1 : space.v0, way0 = up ? 1 : -1; // the opening
    if (Math.abs(u - lane) < 0.45 && Math.abs(v - edge) < 1.6) { goal = null; const q = at(lane, edge + way0 * 1.4); straight(q.x, q.z); return false; }
    const q = at(lane, edge - way0 * 1); set(`way ${here} ${next}`, q, 0.4, { id: `way ${next}`, free: freeIn(here) }); walk(steer.dt); return false;
  };
  const look = (y) => { p.pitch += (Math.max(-1.3, Math.min(1, Math.atan2(y - p.y - c.tuning.body.eyes, Math.max(0.4, goal ? far(goal) : 1)))) - p.pitch) * Math.min(1, steer.dt * 8); };
  // Uses what the touch button offers, if it is what we came for.
  const touch = (what, y) => { if (y !== undefined) look(y); if (things.near?.what === what) { press('touch'); tries = 0; return true; } if ((tries += steer.dt) > 4) { tries = 0; bad.add(goal?.id); goal = null; aside = 0.5; p.yaw += (random() - 0.5) * 4; } return false; };
  // Brings a thing into the left hand. 'have', 'busy' while it is on its way, or null if there is none to be had.
  const fetch = (kind, of) => {
    const { left } = state.hands, fits = (one) => one.kind === kind && (!of || one.of === of);
    if (left && fits(left)) return 'have';
    const [one] = state.things.lying.filter(fits).sort((a, b) => far(a) - far(b));
    if (!one) return null;
    if (left) { press('drop'); return 'busy'; }
    if (travel(one.room, one.x, one.z, 1.15, `thing ${one.id}`, one.wet)) { look(one.y); if (things.near?.thing?.id === one.id) { press('touch'); tries = 0; } else if ((tries += steer.dt) > 4) { tries = 0; goal = null; aside = 0.5; p.yaw += (random() - 0.5) * 4; } }
    return 'busy';
  };
  const outdoors = () => { if (!p.room) return true; const q = inside.world(0, temple.porch.out + 6); travel(null, q.x, q.z, 1, 'outside'); return false; };
  // A shy one gets away from everybody, so the carving of its bait says what to do: it picks that food, cuts it, lays it down some
  // way off and stands still until the animal eats.
  const lure = (kind, of) => {
    const { left } = state.hands, mine = (one) => one.state.kind === kind && one.state.lies === undefined, [prey] = animals.list.filter((one) => mine(one) && !one.state.flee).sort((a, b) => far(a.at) - far(b.at));
    lazy.lures = of; const [guest] = animals.list.filter((one) => mine(one) && ['eat', 'full'].includes(one.state.lure?.stage)).sort((a, b) => far(a.at) - far(b.at)); // it lets you near while it eats, and for a while after
    if (guest && far(guest.at) < 30) { if (!lazy.greeted) { lazy.greeted = true; count.lured++; } if (goal?.kind === 'go guest' && Math.hypot(goal.x - guest.at.x, goal.z - guest.at.z) > 0.6) goal = null; if (travel(null, guest.at.x, guest.at.z, 1.7, 'guest')) press('attack'); return; }
    if (lazy.laid > state.clock) { goal = null; return; }
    if (left?.kind === 'bait' && left.of === of) {
      if (!prey) return;
      // Near enough, and where it can be laid down: one that lives in a pool gets it on firm ground close by.
      if (lazy.spot && (bad.has(lazy.spot.id) || Math.hypot(lazy.spot.of.x - prey.at.x, lazy.spot.of.z - prey.at.z) > 8)) lazy.spot = goal = null;
      if (!lazy.spot) { const { x, z } = prey.at, dry = []; for (let r = 11; r < 24; r += 1.5) for (let k = 0; k < 24; k++) { const a = { x: x + Math.cos(k / 24 * 6.283) * r, z: z + Math.sin(k / 24 * 6.283) * r }; if (free(a.x, a.z, 0.45) && island.zones.mud(a.x, a.z) < 0.3 && !bad.has(`near prey ${a.x.toFixed()} ${a.z.toFixed()}`)) dry.push({ ...a, id: `near prey ${a.x.toFixed()} ${a.z.toFixed()}`, of: { x, z } }); } [lazy.spot] = dry.sort((a, b) => far(a) - far(b)); if (!lazy.spot) { bad.clear(); return; } }
      if (travel(null, lazy.spot.x, lazy.spot.z, 1.2, lazy.spot.id)) { press('drop'); lazy.spot = null; lazy.laid = state.clock + 60; lazy.greeted = false; goal = null; }
      return;
    }
    if (left?.kind === 'food' && left.of === of) { press('bait'); return; }
    const got = fetch('food', of); if (got) return;
    if (left) { press('drop'); return; }
    const ripe = []; for (const plant of things.plants) if (plant.of === of && !plant.high) plant.fruits.forEach((fruit, i) => { const id = `${plant.id}/${i}`; if (things.grown(id) >= 1 && !bad.has(id)) ripe.push({ x: fruit.x, y: fruit.y, z: fruit.z, id }); });
    const [fruit] = ripe.sort((a, b) => far(a) - far(b)); if (!fruit) { bad.clear(); return; }
    if (goal?.id && ripe.some((one) => `go ${one.id}` === goal.kind) === false && String(goal.kind).includes('/')) goal = null;
    const aim = ripe.find((one) => `go ${one.id}` === goal?.kind) ?? fruit;
    if (travel(null, aim.x, aim.z, 1.5, aim.id)) touch('fruit', aim.y);
  };
  const hunt = (kind) => {
    if (!outdoors()) return;
    const file = kind && c.files[`data/animals/${kind}.json`]; if (file?.fight.shy) { lure(kind, file.bait); return; }
    const [prey] = animals.list.filter((me) => me.rig && me.state.lies === undefined && (!kind || me.state.kind === kind) && (!me.state.flee || me.state.flee.stage === 'spent')).sort((a, b) => a.far - b.far);
    if (!prey) { const q = island.place(26, 6 * island.side); travel(null, q.x, q.z, 3, 'waiting'); return; }
    if (goal?.kind === 'go prey' && Math.hypot(goal.x - prey.at.x, goal.z - prey.at.z) > (far(goal) < 7 ? 0.6 : 6)) goal = null;
    if (travel(null, prey.at.x, prey.at.z, 1.7, 'prey')) press('attack');
  };
  const errand = () => {
    const { now: { id }, book } = Q, { left } = state.hands, [what, n] = id.split(' '), { spots } = inside;
    if (heard.at(-1) !== id) { heard.push(id); goal = null; }
    if (left && random() < steer.dt * 0.006) { press('drop'); return; } // clumsy
    if (what === 'leather') { if (left?.kind === 'meat' && book.animals[left.of]) { press('drop'); return; } if (!fetch('leather')) hunt(book.floors[0].animal); return; } // the ? names it, and others can't be caught or leave none
    // In front of the door: it looks, copies the map for as long as that takes, and later cuts the letters into it.
    const toDoor = (far) => { const { door } = spots, q = inside.world(door.u, door.v + far); if (!travel(null, q.x, q.z, 0.7, 'before the door')) return false; p.yaw += turned(inside.world(door.u, door.v)) * Math.min(1, steer.dt * 8); return touch('door', door.y); };
    if (what === 'door') { toDoor(2.8); return; }
    if (what === 'copy') { if (toDoor(3)) input.hold('touch', true); return; }
    if (what === 'carve') { const got = fetch('map'); if (got === 'have') toDoor(2.6); return; }
    if (what === 'totems') {
      const got = fetch('map'); if (got !== 'have') { if (!got) hunt(book.floors[0].animal); return; }
      const totem = totems.find((one) => !state.quest.letters.includes(one.notch));
      if (travel(null, totem.x + totem.face.x * 2, totem.z + totem.face.z * 2, 0.9, 'totem')) { p.yaw += turned(totem) * Math.min(1, steer.dt * 8); touch('totem', totem.y + 1.6); }
      return;
    }
    const toAltar = () => { const q = inside.world(spots.altar.u, spots.altar.v1 + 0.9); if (travel('hall', q.x, q.z, 0.5, 'altar')) { p.yaw += turned(inside.world(spots.altar.u, spots.altar.v)) * Math.min(1, steer.dt * 8); touch('altar', spots.altar.y + spots.altar.tall); } };
    if (what === 'altar') { const got = fetch('map'); if (got === 'have') toAltar(); return; }
    if (what === 'offer') {
      const floor = Number(n), carving = spots.baits.find((one) => one.floor === floor);
      if (p.room === carving.room && things.near?.what === 'bait') { press('touch'); return; }
      const got = fetch('meat', book.floors[floor - 1].animal); if (got === 'have') toAltar(); else if (!got) hunt(book.floors[floor - 1].animal);
      return;
    }
    if (what === 'read') {
      const wall = spots.walls[Number(n) - 1], q = inside.world(wall.u, wall.v + wall.face * 2.6);
      if (travel(wall.room, q.x, q.z, 0.6, 'wall')) { p.yaw += turned(inside.world(wall.u, wall.v)) * Math.min(1, steer.dt * 8); touch('wall', wall.y); }
      return;
    }
    if (what === 'mend') {
      const parts = Object.keys(book.parts), i = parts.findIndex((name) => !state.quest.sockets.includes(name)), part = parts[i];
      if (!part) { input.x = input.z = 0; return; }
      const { sockets, bench } = spots, held = left?.kind === part;
      if (!held && state.quest.niche.includes(part)) {
        if (left) { press('drop'); return; }
        const q = inside.world(bench.u + 1.1, bench.v + (i - (parts.length - 1) / 2) * 0.6); if (travel(bench.room, q.x, q.z, 0.4, 'bench')) { p.yaw += turned(inside.world(bench.u, bench.v + (i - (parts.length - 1) / 2) * 0.6)) * Math.min(1, steer.dt * 8); touch('bench', bench.y + bench.tall); }
        return;
      }
      if (!held) { if (!fetch(part)) hunt(book.parts[part].from); return; }
      const niche = spots.niches[i]; // sometimes it puts the part in its niche on the way
      if (p.room === 'hall' && (lazy.nested ??= random() < 0.5 ? 1 : 2) === 1) { const q = inside.world(niche.u, niche.v + 1.1); if (travel('hall', q.x, q.z, 0.4, 'niche')) { p.yaw += turned(inside.world(niche.u, niche.v)) * Math.min(1, steer.dt * 8); if (touch('niche', niche.y)) lazy.nested = 2; } return; }
      const socket = inside.world(sockets.u + (i - (parts.length - 1) / 2) * sockets.gap, sockets.v), q = inside.world(sockets.u + (i - (parts.length - 1) / 2) * sockets.gap, sockets.v + sockets.face * 1.3);
      if (travel(sockets.room, q.x, q.z, 0.4, 'socket')) { p.yaw += turned(socket) * Math.min(1, steer.dt * 8); touch('socket', sockets.y + 0.95); }
      return;
    }
    // The end: it walks back out into the light.
    if (outdoors()) { const q = island.place(20, 0); travel(null, q.x, q.z, 2, 'beach'); }
  };

  const steer = { name: 'bot', order: 15, dt: 0, start: () => ({ step(dt) {
    steer.dt = dt; busy -= dt; lowest = Math.min(lowest, p.health);
    input.x = input.z = 0;
    const f = c.get('fight').now;
    if (p.health <= 0) { goal = null; return; }
    if (f) { goal = null; fight(f, shared.foe); return; }
    if (quest && shared.doing?.what !== 'score') input.hold('touch', false);
    if (shared.doing || shared.taking || busy > 0) return;
    if ((aside -= dt) > 0) { input.z = 1; return; }
    const { left } = state.hands, food = left?.kind === 'food';
    if (state.hands.right !== 'knife') { set('knife', island.knife, 1.2); if (walk(dt)) press('touch'); return; }
    if (quest) {
      needy = p.health < 58 || (needy && p.health < 84);
      const dry = p.water < 45 || goal?.kind === 'water';
      if (!needy && !dry) { if ((food || left?.kind === 'bait') && left.of !== lazy.lures) { press('drop'); return; } errand(); return; }
      if (!outdoors()) return;
      if (needy && !dry && left && !food) { press('drop'); return; }
    } else if (left && left.kind !== 'food' && left.kind !== 'bait') { press('drop'); return; }
    if (food && (p.health < 84 || p.water < 25)) { press('use'); return; }
    if (p.water < 45) { // along the edge of the pond, wherever it can stand
      if (shared.raised) { press('use'); return; } // with the map up there is no hand for the water
      if (goal?.kind !== 'water') { const pools = [...island.pools, ...island.zones.list.flatMap(({ ground }) => ground?.poolsNear?.(p.x, p.z, 60) ?? [])]; [pond] = pools.filter((one) => !bad.has(one)).sort((a, b) => far(a) - far(b)); pond ??= island.pond; const spots = []; for (let a = 0; a < 40; a++) for (let r = 3; r < 30; r += 0.5) { const x = pond.x + Math.cos(a / 40 * 6.283) * r, z = pond.z + Math.sin(a / 40 * 6.283) * r, e = island.fresh(x, z); if (e > 1.06 && e < 1.8 && free(x, z, 0.45) && !bad.has(`water ${a} ${pond.x}`)) { spots.push({ x, z, id: `water ${a} ${pond.x}` }); break; } } const spot = spots.sort((a, b) => far(a) - far(b))[0]; if (spot) set('water', spot, 0.8, { id: spot.id }); else if (pools.every((one) => bad.has(one))) bad.clear(); else bad.add(pond); return; }
      if (!walk(dt)) return;
      if (things.near?.what === 'water') press('touch'); else { p.yaw = Math.atan2(-(pond.x - p.x), -(pond.z - p.z)); input.z = 0.4; if ((waits += dt) > 4) { waits = 0; bad.add(goal.id); goal = null; } }
      return;
    }
    if (goal?.kind === 'water') { if (p.water < 90 && things.near?.what === 'water') { press('touch'); return; } goal = null; }
    if (!quest) {
    if (left?.kind === 'bait') { // a few steps away from everything, then wait next to it
      if (random() < dt * 0.6) { press('drop'); lazy = { until: state.clock + 60 }; }
      input.z = 0.5; return;
    }
    const guest = animals.list.find((me) => me.state.lure?.stage === 'eat');
    if (guest && !lazy.greeted) { lazy.greeted = true; count.lured++; }
    if (lazy.until > state.clock && p.health > 60) { if (guest && guest.far < 25) { lazy.goal = 1; if (goal?.kind !== 'prey') goal = null; set('prey', guest.at, 1.7, { id: 'prey' }); if (walk(dt)) { press('attack', { x: 1, y: 0 }); lazy = {}; } } return; }
    if (goal?.kind === 'prey') goal = null;
    // One that ran away: follow its prints to it, when well enough.
    const ran = p.health > 65 && animals.list.find((me) => me.state.flee?.stage === 'spent' && !bad.has(me.state.seed));
    if (ran) { set('trail', ran.at, 6, { id: ran.state.seed }); walk(dt); return; }
    if (goal?.kind === 'trail') goal = null;
    if (food && hunts) { lazy.keep ??= state.clock + 15; if (state.clock > lazy.keep) { lazy = { hunt: 0 }; press('drop'); } input.z = 0.6; return; }
    if (food) { if (random() < 0.4) { press('bait'); return; } lazy.keep ??= state.clock + 20; if (state.clock > lazy.keep) { delete lazy.keep; press('bait'); return; } }
    // Now and then it goes for an animal without bait, which breaks off and has to be followed.
    if (lazy.hunt === undefined || lazy.hunt < state.clock) { lazy.prey = hunts && p.health > 70 ? animals.list.filter((me) => me.rig && me.state.lies === undefined && !me.state.flee).sort((a, b) => a.far - b.far)[0] : null; lazy.hunt = state.clock + 45; if (goal?.kind === 'hunt') goal = null; }
    if (lazy.prey && lazy.prey.state.lies === undefined && p.health > 60) { if (goal?.kind === 'hunt' && far(goal) < 6) { goal.x = lazy.prey.at.x; goal.z = lazy.prey.at.z; way = null; } set('hunt', lazy.prey.at, 1.7, { id: 'hunt' }); if (walk(dt)) press('attack', { x: 1, y: 0 }); return; }
    if (goal?.kind === 'hunt') goal = null;
    }
    if (!left) {
      const palms = []; for (const plant of things.plants) if (['coconut', 'cacao', 'nightfig', 'lotusroot', 'mooncap'].includes(plant.of) && !plant.high) plant.fruits.forEach((fruit, i) => { const id = `${plant.id}/${i}`; if (things.grown(id) >= 1 && !bad.has(id)) palms.push({ x: fruit.x, z: fruit.z, id }); });
      const lying = state.things.lying.filter((one) => one.kind === 'food' && !bad.has(one.id)), [spot] = [...palms, ...lying].sort((a, b) => far(a) - far(b));
      if (goal?.kind === 'food' && !palms.some((one) => one.id === goal.id) && !lying.some((one) => one.id === goal.id)) goal = null;
      if (!spot) { bad.clear(); return; }
      set('food', spot, 1.5, { id: spot.id }); if (!walk(dt)) return;
      if (things.near?.what === 'fruit' || things.near?.what === 'lying') press('touch'); else if ((waits += dt) > 3) { waits = 0; bad.add(goal.id); goal = null; }
      if (things.near?.what === 'lying' && things.near.thing.kind !== 'food') { bad.add(goal.id); }
      goal = null;
    }
  } }) };
  c.use(steer);
  c.halt(); c.drawing = false; c.shared.quality.held = true; c.speed = 4;
  let now = Math.max(c.lastTime, performance.now()); c.now = () => now;
  // What to do now is worked out afresh: the quest itself only looks ten times a second.
  const facts = () => ({ clock: state.clock, x: p.x, z: p.z, health: p.health, water: p.water, hand: state.hands.left && `${state.hands.left.kind}/${state.hands.left.of}`, knife: state.hands.right, quest: Q && { ...rules.objective(state, Q.book), heard: [...heard], state: JSON.stringify(state.quest) }, room: p.room, lying: state.things.lying.length, known: Object.keys(state.known).length, ran: animals.list.filter((me) => me.state.flee).length, flights: animals.list.filter((me) => me.state.fled).map((me) => `${me.state.flee?.stage ?? "-"} ${me.far.toFixed(0)} ${me.state.lies ?? ""}`).join(), lies: animals.list.filter((me) => me.state.lies !== undefined).length, woken: state.tally.woken, mode: state.mode });
  // Bodies are built in real time, and minutes of the game would pass before an animal that is called has one.
  const bodies = async () => { for (const from = performance.now(); animals.pending && performance.now() - from < 1500;) { await new Promise((r) => { setTimeout(r, 4); }); c.frame(now); } };
  w.brushwildBot = {
    facts,
    async run(seconds) {
      if (state.mode !== 'play') c.setMode('play');
      lowest = p.health;
      const until = state.clock + seconds;
      for (let n = 0; state.clock < until && n < 4000; n++) {
        const waits = c.get('fight').now?.waiting; if (waits) input.press(waits.ask, now, waits.ask === 'dodge' ? { x: 1, z: 0 } : null); // the practice stands still until then
        c.frame(now = Math.max(now, c.lastTime) + 33.4); if (n % 12 === 0) { await new Promise((r) => { setTimeout(r, 0); }); await bodies(); }
      }
      const told = { ...facts(), lowest, stuck: walks, doing: shared.doing?.what ?? null, goal: goal && { ...goal, steps: way?.points?.length ?? null, at }, near: things.near?.what ?? null, fighting: Boolean(c.get('fight').now), count: { ...count } };
      for (const name in count) count[name] = 0;
      return told;
    },
  };
}

async function live(browser, server, seed, minutes, hunts) {
  const game = await openGame(browser, server, `seed=${encodeURIComponent(seed)}`, PHONE), { page, log } = game, started = Date.now(), all = { reloads: 0, fallen: 0 }, busy = { fight: 0, doing: 0 };
  const start = async () => { await page.waitForFunction(() => /** @type {any} */ (window).brushwild?.ready, null, { timeout: 60000 }); await page.evaluate(() => { /** @type {any} */ (window).brushwild.state.settings.practised = true; }); await page.evaluate(player, [`${server.url}/`, hunts]); };
  const fail = (text) => { throw new Error(`${seed}: ${text}`); };
  await start();
  let last = { clock: 0, woken: 0, health: 100 }, driest = 100, weakest = 100, trace = [], next = 60 + Math.random() * 120, stuck = 0;
  while (last.clock < minutes * 60) {
    const was = last;
    last = await page.evaluate((s) => /** @type {any} */ (window).brushwildBot.run(s), SLICE + Math.random());
    if (last.clock <= was.clock) fail('time stands still');
    trace.push(JSON.stringify(last)); if (trace.length > 6) trace.shift();
    if (last.count.fallen) console.log(`${seed} fell. The last moments:\n${trace.join('\n')}`);
    for (const [name, n] of Object.entries(last.count)) all[name] = (all[name] ?? 0) + n;
    driest = Math.min(driest, last.water); weakest = Math.min(weakest, last.lowest); stuck = last.stuck;
    if (last.health > was.health + 0.01 && !last.count.ate && last.woken === was.woken) fail(`health rose from ${was.health} to ${last.health} without food`);
    if (last.clock > next || last.fighting && Math.random() < 0.15 || last.doing && Math.random() < 0.1) {
      next = last.clock + 60 + Math.random() * 150; all.reloads++; stuck = 0;
      if (last.fighting) busy.fight++; if (last.doing) busy.doing++;
      const before = await page.evaluate(() => /** @type {any} */ (window).brushwildBot.facts());
      await page.reload(); await page.waitForFunction(() => /** @type {any} */ (window).brushwild?.ready, null, { timeout: 60000 });
      const mode = await page.evaluate(() => /** @type {any} */ (window).brushwild.state.mode), button = await page.locator('#start').textContent();
      if (mode !== 'title' || !/Keep going/.test(button)) fail(`after a reload the game shows ${mode}, "${button}"`);
      await start();
      if (before.health <= 0) all.fallen++; // saved in the moment it fell: it wakes on the beach
      const after = await page.evaluate(() => /** @type {any} */ (window).brushwildBot.facts());
      if (before.health > 0) for (const [name, slack] of Object.entries({ x: 0.1, z: 0.1, health: 0.1, water: 0.1, lying: 0, known: 0, ran: 0, lies: 0, woken: 0 })) if (Math.abs(before[name] - after[name]) > slack) fail(`${name} was ${before[name]} before a reload and ${after[name]} after it`);
      last.health = after.health; last.woken = after.woken;
      if (before.health > 0 && before.hand !== after.hand || before.knife !== after.knife) fail(`the hands held ${before.hand} and ${before.knife}, after a reload ${after.hand} and ${after.knife}`);
    }
  }
  if (log.problems().length || log.outside.length) fail([...log.problems(), ...log.outside].join('\n'));
  console.log(`${seed} (${hunts ? 'hunts' : 'baits'})  ${((Date.now() - started) / 1000).toFixed(0).padStart(3)} s  ${(last.clock / 60).toFixed(0)} min alive, ${all.fallen} deaths, least health ${weakest.toFixed(0)}, driest ${driest.toFixed(0)}. Ate ${all.ate}, drank ${all.drank}, ${all.reloads} reloads (${busy.fight} in a fight, ${busy.doing} with busy hands). ${all.baits} baits, ${all.lured} came to it. ${all.fights} fights, ${all.beaten} won, ${all.fled} ran, ${all.found} found`);
  await game.context.close();
  return { ...all, stuck };
}

export async function stay({ minutes = 20, seeds = SEEDS } = {}) {
  const server = await startServer(), browser = await launch(), results = await Promise.allSettled(seeds.map((seed, i) => live(browser, server, seed, minutes, i % 2 === 1)));
  await browser.close(); await server.close();
  let sum = 0, died = 0;
  for (const r of results) if (r.status === 'rejected') console.error('FAILED ', r.reason?.message ?? r.reason); else { sum += r.value.ate; died += r.value.fallen; }
  if (results.some((r) => r.status === 'rejected')) return false;
  if (died || !sum) { console.error(`FAILED  the tester died ${died} times and ate ${sum} coconuts`); return false; }
  return true;
}
