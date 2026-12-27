// A tester that stays alive: for 20 minutes of game time on each of several islands it looks for coconuts, eats, drinks,
// lays bait or hunts without any, and the page is reloaded at random moments. It only uses the presses a player has, and finds its way
// around things by itself. The islands run at the same time, without drawing, as fast as the computer can.
import { launch, PHONE } from './browser.mjs';
import { openGame, startServer } from './game.mjs';

const SEEDS = ['stay 1', 'stay 2', 'stay 3', 'stay 4'], SLICE = 6; // seconds of game time between two looks at it

// Runs in the page. brushwildBot.run(seconds) plays that long and tells what happened.
export async function player([place, hunts]) {
  const w = /** @type {any} */ (window), c = w.brushwild, { state, shared } = c, p = state.player, { island } = shared.scene, { Way } = await import(`${place}src/animals/way.js`), things = c.get('things'), input = c.get('input'), animals = c.get('animals');
  const random = Math.random, far = (a) => Math.hypot(a.x - p.x, a.z - p.z), turned = (a) => { const d = Math.atan2(-(a.x - p.x), -(a.z - p.z)) - p.yaw; return Math.atan2(Math.sin(d), Math.cos(d)); };
  const count = { ate: 0, drank: 0, baits: 0, fled: 0, beaten: 0, fallen: 0, fights: 0, found: 0, lured: 0, picked: 0 };
  // Where a person can walk. Animals keep off the cliffs, so their own rule would leave the tester stranded up there.
  const { temple } = island, free = (x, z, room) => {
    if (island.inland(x, z) < 3 || island.pondEdge(x, z) < 1) return false;
    const { u, v } = temple.local(x, z);
    if (Math.max(Math.abs(u), Math.abs(v)) < temple.foot + 1) return false;
    let ok = true; shared.scene.solids(x, z, 3, (plant, wide) => { if (Math.hypot(plant.x - x, plant.z - z) < wide + Math.min(room, 0.45)) ok = false; });
    return ok;
  };
  let goal = null, way = null, at = 0, stuck = 0, best = 1e9, busy = 0, answered = 0, waits = 0, lowest = 100, walks = 0, lazy = {}, aside = 0;
  for (const [event, name] of [['fallen', 'fallen'], ['found', 'found']]) c.on(event, () => count[name]++);
  c.on('did', ({ what }) => { if (what === 'ate') count.ate++; if (what === 'gulp') count.drank++; if (what === 'made') count.baits++; if (what === 'picked') count.picked++; if (what === 'munch') lazy.munch = 1; });
  c.on('fight', ({ name, detail }) => { if (name === 'begin') count.fights++; if (name === 'end' && detail === 'fled') count.fled++; if (name === 'end' && detail === 'beaten') count.beaten++; });
  const press = (action, more) => { input.press(action, c.lastDrawn, more); busy = 0.35; };
  const set = (kind, spot, near, more) => { if (goal?.kind === kind) return; goal = { kind, x: spot.x, z: spot.z, near, ...more }; way = new Way(free, p, goal, { room: 0.42, most: 40000 }); at = 0; stuck = 0; best = 1e9; };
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
  const steer = { name: 'bot', order: 15, start: () => ({ step(dt) {
    busy -= dt; lowest = Math.min(lowest, p.health);
    input.x = input.z = 0;
    const f = c.get('fight').now;
    if (p.health <= 0) { goal = null; return; }
    if (f) { goal = null; fight(f, shared.foe); return; }
    if (shared.doing || shared.taking || busy > 0) return;
    if ((aside -= dt) > 0) { input.z = 1; return; }
    const { left } = state.hands, food = left?.kind === 'food';
    if (state.hands.right !== 'knife') { set('knife', island.knife, 1.2); if (walk(dt)) press('touch'); return; }
    if (left && left.kind !== 'food' && left.kind !== 'bait') { press('drop'); return; }
    if (food && (p.health < 84 || p.water < 25)) { press('use'); return; }
    if (p.water < 45) { // along the edge of the pond, wherever it can stand
      if (goal?.kind !== 'water') { const spots = []; for (let a = 0; a < 40; a++) for (let r = 3; r < 30; r += 0.5) { const x = island.pond.x + Math.cos(a / 40 * 6.283) * r, z = island.pond.z + Math.sin(a / 40 * 6.283) * r, e = island.pondEdge(x, z); if (e > 1.06 && e < 1.8 && free(x, z, 0.45) && !bad.has(`water ${a}`)) { spots.push({ x, z, id: `water ${a}` }); break; } } const spot = spots.sort((a, b) => far(a) - far(b))[0]; if (spot) set('water', spot, 0.8, { id: spot.id }); else bad.clear(); return; }
      if (!walk(dt)) return;
      if (things.near?.what === 'water') press('touch'); else { p.yaw = Math.atan2(-(island.pond.x - p.x), -(island.pond.z - p.z)); input.z = 0.4; if ((waits += dt) > 4) { waits = 0; bad.add(goal.id); goal = null; } }
      return;
    }
    if (goal?.kind === 'water') { if (p.water < 90 && things.near?.what === 'water') { press('touch'); return; } goal = null; }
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
    if (!left) {
      const palms = []; for (const plant of things.plants) if (!plant.high) plant.fruits.forEach((fruit, i) => { const id = `${plant.id}/${i}`; if (things.grown(id) >= 1 && !bad.has(id)) palms.push({ x: fruit.x, z: fruit.z, id }); });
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
  const facts = () => ({ clock: state.clock, x: p.x, z: p.z, health: p.health, water: p.water, hand: state.hands.left && `${state.hands.left.kind}/${state.hands.left.of}`, knife: state.hands.right, lying: state.things.lying.length, known: Object.keys(state.known).length, ran: animals.list.filter((me) => me.state.flee).length, flights: animals.list.filter((me) => me.state.fled).map((me) => `${me.state.flee?.stage ?? "-"} ${me.far.toFixed(0)} ${me.state.lies ?? ""}`).join(), lies: animals.list.filter((me) => me.state.lies !== undefined).length, woken: state.tally.woken, mode: state.mode });
  w.brushwildBot = {
    facts,
    async run(seconds) {
      if (state.mode !== 'play') c.setMode('play');
      lowest = p.health;
      const until = state.clock + seconds;
      for (let n = 0; state.clock < until && n < 4000; n++) { c.frame(now += 33.4); if (n % 12 === 0) await new Promise((r) => { setTimeout(r, 0); }); }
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
