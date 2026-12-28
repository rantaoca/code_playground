// Plays the game with real touches, keys and a controller. In one page it picks up the knife, dodges, and walks from the
// beach to the temple. In another it learns to fight in the practice, wins, and then loses a fight by only attacking.
// Before both, a tester stays alive for 20 minutes of game time on four islands, see stay.mjs, and another plays the whole
// quest on five islands, see whole.mjs.
// It draws nothing, so it runs fast.
// Options: --only touch,keys,pad (devices) or stay,quest,sizes,walk,fight   --minutes 30 (game time to keep walking, watching memory)
import { COMPUTER, launch, PHONE } from './browser.mjs';
import { openGame, place, startServer } from './game.mjs';
import { sizes } from './sizes.mjs';
import { stay } from './stay.mjs';
import { wholeGame } from './whole.mjs';

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

// Each player knows how to do the same few things with its own device. turn is in radians, to the right.
const players = {
  async touch({ page, cdp }) {
    // Test touches can't lift one finger of several, so the thumbs take turns, except in a short check that both work at once.
    const send = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([id, x, y]) => ({ id, x, y })) });
    const { w, h, look } = await page.evaluate(() => ({ w: innerWidth, h: innerHeight, ...(/** @type {any} */ (window).brushwild.tuning.input.touch) }));
    const X = w * 0.25, Y = h * 0.75, V = w * 0.75, U = h * 0.5;
    let walking = false;
    // What the left hand can do: a double tap on it opens the menu, and then one tap chooses.
    const menu = async (button) => {
      await wait(350); // until the hand is back at rest
      const [x, y] = await page.evaluate(() => { const c = /** @type {any} */ (window).brushwild, at = c.shared.leftHand.clone().project(c.shared.camera); return [(at.x + 1) / 2 * innerWidth, (1 - at.y) / 2 * innerHeight]; });
      await Promise.all([send('touchStart', [8, x, y]), send('touchEnd'), send('touchStart', [8, x + 5, y - 4]), send('touchEnd')]); // in one go: waiting for each answer would make it slow
      await page.locator(button).tap({ timeout: 3000 });
    };
    const push = async () => { await send('touchStart', [1, X, Y]); await wait(125); await send('touchMove', [1, X, Y - 60]); };
    return {
      begin: () => page.locator('#start').tap(),
      async walk(on) { if (on === walking) return; walking = on; if (on) await push(); else { await wait(90); await send('touchEnd'); } },
      async turn(angle) {
        const far = Math.max(-150, Math.min(150, angle / look));
        if (walking) { await wait(80); await send('touchEnd'); }
        await send('touchStart', [2, V - far / 2, U]);
        for (const t of [0.33, 0.66, 1]) await send('touchMove', [2, V - far / 2 + far * t, U]);
        await send('touchEnd');
        if (walking) await push();
      },
      async both() {
        await send('touchStart', [1, X, Y]); await wait(125); await send('touchMove', [1, X, Y - 60]);
        await send('touchStart', [1, X, Y - 60], [2, V - 40, U]); await wait(40); await send('touchMove', [1, X, Y - 60], [2, V + 40, U]); await wait(300); await send('touchEnd');
      },
      // A quick flick to the left, down and up again. Sent in one go: waiting for each answer would make it slow.
      dodge: () => Promise.all([send('touchStart', [3, X, Y]), send('touchMove', [3, X - 30, Y]), send('touchMove', [3, X - 68, Y]), send('touchEnd')]),
      take: () => page.locator('#prompt').tap(),
      use: () => menu('#use'), bait: () => menu('#bait'), drop: () => menu('#drop'),
      async parry() { const { x, y, width, height } = await page.locator('#parry').boundingBox(); await send('touchStart', [4, x + width / 2, y + height / 2]); await wait(40); await send('touchEnd'); },
      // Taps on the right, some with a thumb that trembles.
      async attack(n) { await send('touchStart', [5, V, U]); if (n % 2) await send('touchMove', [5, V - 4, U + 3]); await send('touchEnd'); },
      skip: () => page.locator('#skip').tap(), mute: () => page.locator('#mute').tap(),
      pause: () => page.locator('#menu').tap(), resume: () => page.locator('#resume').tap(),
      // Looks around quickly, in the middle of a fight.
      async glance() { await send('touchStart', [6, V - 50, U]); for (const d of [25, 60, 95]) { await send('touchMove', [6, V - 50 + d, U]); await wait(16); } await send('touchEnd'); },
    };
  },
  async keys({ page }) {
    const look = await page.evaluate(() => /** @type {any} */ (window).brushwild.tuning.input.mouse.look);
    let x = 640;
    return {
      begin: () => page.locator('#start').click(),
      walk: (on) => (on ? page.keyboard.down('KeyW') : page.keyboard.up('KeyW')),
      async turn(angle) {
        const captured = await page.evaluate(() => Boolean(document.pointerLockElement));
        if (!captured) { x = 640; await page.mouse.move(x, 400); await page.mouse.down(); }
        const far = angle / look, steps = Math.max(3, Math.ceil(Math.abs(far) / 250)); // the game ignores jumps of more than 400 pixels
        for (let i = 0; i < steps; i++) await page.mouse.move(x += far / steps, 400);
        if (!captured) await page.mouse.up();
      },
      async dodge() { await page.keyboard.down('KeyA'); await page.keyboard.press('Space'); await wait(30); await page.keyboard.up('KeyA'); },
      take: () => page.keyboard.press('KeyE'), use: () => page.keyboard.press('KeyF'), bait: () => page.keyboard.press('KeyR'), drop: () => page.keyboard.press('KeyQ'),
      parry: () => page.mouse.click(x, 400, { button: 'right' }),
      attack: () => page.mouse.click(x, 400),
      skip: () => page.keyboard.press('Enter'), mute: () => page.keyboard.press('KeyM'),
      pause: () => page.keyboard.press('KeyP'), resume: () => page.locator('#resume').click(),
    };
  },
  async pad({ page }) {
    const set = (i, v) => page.evaluate(([i, v]) => { /** @type {any} */ (window).pad.axes[i] = v; }, [i, v]);
    const press = async (i) => { await page.evaluate((i) => /** @type {any} */ (window).pad.press(i), i); await wait(60); await page.evaluate((i) => /** @type {any} */ (window).pad.press(i, false), i); };
    const speed = await page.evaluate(() => /** @type {any} */ (window).brushwild.tuning.input.pad.lookX);
    return {
      begin: () => press(0),
      walk: (on) => set(1, on ? -1 : 0),
      async turn(angle) { const push = Math.sign(angle); await set(2, push); await wait(Math.min(400, Math.abs(angle) / speed * 1000 / (await page.evaluate(() => /** @type {any} */ (window).brushwild.speed)))); await set(2, 0); },
      async dodge() { await set(0, -1); await wait(40); await press(1); await set(0, 0); },
      take: () => press(0), use: () => press(12), bait: () => press(14), drop: () => press(13),
      parry: () => press(4), attack: () => press(2), skip: () => press(3),
      async mute() { await press(9); await wait(80); await press(3); await wait(80); await press(0); },
      pause: () => press(9), resume: () => press(0),
    };
  },
};

// Where the player is, and how far to turn to face the goal.
const look = (page, goal) => page.evaluate((goal) => {
  const { state, shared } = /** @type {any} */ (window).brushwild, p = state.player;
  const angle = Math.atan2(-(goal.x - p.x), -(goal.z - p.z)) - p.yaw;
  return { x: p.x, z: p.z, far: Math.hypot(goal.x - p.x, goal.z - p.z), right: -Math.atan2(Math.sin(angle), Math.cos(angle)), knife: state.hands.right, near: Boolean(/** @type {any} */ (window).brushwild.get('things').near), memory: shared.memory().total };
}, goal);

async function play(browser, server, name, { minutes, seed }) {
  const game = await openGame(browser, server, `seed=${seed}`, name === 'touch' ? PHONE : COMPUTER, { pad: name === 'pad' });
  const { page, log } = game, act = await players[name](game), started = Date.now(), say = (text) => console.log(`${name.padEnd(5)} ${((Date.now() - started) / 1000).toFixed(0).padStart(3)} s  ${text}`);
  await act.begin();
  await page.waitForFunction(() => /** @type {any} */ (window).brushwild.state.mode === 'play', null, { timeout: 5000 });
  await page.evaluate(() => { const c = /** @type {any} */ (window).brushwild; c.shared.quality.held = true; c.speed = 2.5; });
  await wait(1200);
  const island = await page.evaluate(() => { const { island } = /** @type {any} */ (window).brushwild.shared.scene; return { knife: island.knife, path: island.path, temple: island.temple.front, foot: island.temple.foot }; });
  const go = async (goal, near, limit = 40000) => {
    const until = Date.now() + limit;
    await act.walk(true);
    for (;;) {
      const at = await look(page, goal);
      if (at.far < near) { await act.walk(false); return at; }
      if (Date.now() > until) { await act.walk(false); throw new Error(`${name}: stuck ${at.far.toFixed(1)} m from (${goal.x.toFixed(0)}, ${goal.z.toFixed(0)}), at (${at.x.toFixed(1)}, ${at.z.toFixed(1)})`); }
      if (Math.abs(at.right) > (at.far > 6 ? 0.1 : 0.2)) await act.turn(at.right);
      await wait(60);
    }
  };

  await go(island.knife, 1.9);
  await page.waitForFunction(() => /** @type {any} */ (window).brushwild.get('things').near, null, { timeout: 3000 });
  await act.take();
  await page.waitForFunction(() => /** @type {any} */ (window).brushwild.state.hands.right === 'knife', null, { timeout: 5000 });
  say('the knife is in the right hand');

  await wait(500);
  const before = await look(page, island.knife);
  await act.dodge();
  await wait(700);
  const after = await look(page, island.knife), jumped = Math.hypot(after.x - before.x, after.z - before.z);
  if (jumped < 1.5) throw new Error(`${name}: the dodge moved only ${jumped.toFixed(2)} m`);
  say(`dodged ${jumped.toFixed(1)} m`);

  if (act.both) {
    const a = await page.evaluate(() => ({ ...(/** @type {any} */ (window).brushwild.state.player) }));
    await act.both();
    const b = await page.evaluate(() => ({ ...(/** @type {any} */ (window).brushwild.state.player) }));
    if (Math.hypot(a.x - b.x, a.z - b.z) < 0.5 || Math.abs(a.yaw - b.yaw) < 0.2) throw new Error(`${name}: walking and looking at once does not work`);
    say('walks and looks at the same time');
  }

  // The left hand, with real presses: pick a coconut, drop it, pick it up, eat it, cut the next one into bait and lay it, and drink.
  const hand = () => page.evaluate(() => { const c = /** @type {any} */ (window).brushwild, { left } = c.state.hands; return { holds: left ? `${left.kind}/${left.of}` : null, near: c.get('things').near?.what ?? null, doing: c.shared.doing?.what ?? null, health: c.state.player.health, water: c.state.player.water, lying: c.state.things.lying.length }; });
  const becomes = async (what, yes, limit = 9000) => { const until = Date.now() + limit; for (;;) { const now = await hand(); if (yes(now)) return now; if (Date.now() > until) throw new Error(`${name}: ${what}: ${JSON.stringify({ ...now, ...(await page.evaluate(() => { const c = /** @type {any} */ (window).brushwild, p = c.state.player, near = c.get('things').near; return { you: [p.x, p.y, p.z, p.yaw, p.pitch].map((n) => n.toFixed(2)), offered: near && [near.x, near.y ?? 0, near.z].map((n) => n.toFixed(2)), lies: c.state.things.lying.map((one) => [one.x, one.y, one.z].map((n) => n.toFixed(2))) }; })) })}`); await wait(50); } };
  const toFruit = async () => {
    const fruit = await page.evaluate(() => { const c = /** @type {any} */ (window).brushwild, p = c.state.player, things = c.get('things'), all = []; for (const plant of things.plants) if (plant.of === 'coconut' && !plant.high) plant.fruits.forEach((one, i) => { if (things.grown(`${plant.id}/${i}`) >= 1) all.push({ x: one.x, z: one.z, far: Math.hypot(one.x - p.x, one.z - p.z) }); }); return all.sort((a, b) => a.far - b.far)[0]; });
    await go(fruit, 1.6); await becomes('no coconut in reach', (now) => now.near === 'fruit');
  };
  await page.evaluate(() => { const c = /** @type {any} */ (window).brushwild; c.speed = 1.5; c.state.player.health = 60; c.state.player.water = 50; });
  await toFruit(); await act.take(); await becomes('picking', (now) => now.holds === 'food/coconut' && !now.doing);
  // A few steps away from the palm, or its next coconut hangs between your eyes and what you dropped.
  await go(island.knife, Math.max(1.5, (await look(page, island.knife)).far - 4));
  await act.drop(); await becomes('dropping', (now) => !now.holds && now.lying === 1 && !now.doing);
  const spot = await page.evaluate(() => { const [{ x, z }] = /** @type {any} */ (window).brushwild.state.things.lying; return { x, z }; });
  for (let i = 0; i < 6; i++) { const { right } = await look(page, spot); if (Math.abs(right) < 0.15) break; await act.turn(right); await wait(80); }
  await page.evaluate(() => { const c = /** @type {any} */ (window).brushwild, p = c.state.player, [{ x, y, z }] = c.state.things.lying; p.pitch = Math.max(-1.3, Math.atan2(y - p.y - c.tuning.body.eyes, Math.hypot(x - p.x, z - p.z)) + 0.15); });
  await becomes('what was dropped is out of reach', (now) => now.near === 'lying'); await act.take(); await becomes('picking it up again', (now) => now.holds === 'food/coconut' && now.lying === 0 && !now.doing);
  await page.evaluate(() => { /** @type {any} */ (window).brushwild.state.player.pitch = 0; });
  const hungry = await hand(); await act.use(); const fed = await becomes('eating', (now) => !now.holds && !now.doing);
  if (fed.health < hungry.health + 14 || fed.water < hungry.water + 25) throw new Error(`${name}: a coconut gave too little: ${JSON.stringify([hungry, fed])}`);
  await toFruit(); await act.take(); await becomes('picking', (now) => now.holds === 'food/coconut' && !now.doing);
  await act.bait(); await becomes('making bait', (now) => now.holds === 'bait/coconut' && !now.doing);
  await act.drop(); await becomes('laying bait', (now) => !now.holds && !now.doing);
  await page.evaluate(() => { const c = /** @type {any} */ (window).brushwild, { island } = c.shared.scene, p = c.state.player; for (let a = 0; a < 40; a++) for (let r = 16; r > 6; r -= 0.2) { const x = island.pond.x + Math.cos(a / 40 * 6.283) * r, z = island.pond.z + Math.sin(a / 40 * 6.283) * r; if (island.pondEdge(x, z) < 0.3) { if (!c.get('animals').mover.free(x + Math.cos(a / 40 * 6.283) * 1.2, z + Math.sin(a / 40 * 6.283) * 1.2)) break; Object.assign(p, { x, z, y: island.floor(x, z), yaw: Math.atan2(x - island.pond.x, z - island.pond.z), water: 20 }); return; } } });
  await becomes('nothing to drink', (now) => now.near === 'water'); await act.take(); await becomes('drinking', (now) => now.water > 95 && !now.doing);
  await page.evaluate((path) => { const c = /** @type {any} */ (window).brushwild; c.speed = 2.5; Object.assign(c.state.player, { ...path, y: c.shared.scene.island.floor(path.x, path.z), health: 100 }); }, { x: island.path[0].x, z: island.path[0].z });
  say('picked, dropped, ate, laid bait and drank');

  const route = island.path.filter((_, i) => i % 4 === 3 || i === island.path.length - 1);
  // Join the path at the nearest point ahead.
  for (const point of route) await go(point, 2.5);
  const end = await look(page, island.path.at(-1));
  say(`walked from the beach to the temple, ${Math.hypot(end.x, end.z).toFixed(0)} m from its middle`);
  await page.waitForFunction(() => /** @type {any} */ (window).brushwild.shared.using, null);
  const using = await page.evaluate(() => /** @type {any} */ (window).brushwild.shared.using);
  if (using !== name) throw new Error(`${name}: the game thinks ${using} is used`);

  if (minutes) await roam(page, name, minutes, say);
  if (log.problems().length || log.outside.length) throw new Error(`${name}: ${[...log.problems(), ...log.outside].join('\n')}`);
  await game.context.close();
}

// Keeps walking at high speed while memory is watched: from where you wake through the jungle and back, three times, then once
// round the island, and so on. Land loads and unloads all the time. Back at the start, memory must be what it was there before.
async function roam(page, name, minutes, say) {
  await page.evaluate(() => {
    const c = /** @type {any} */ (window).brushwild, { island } = c.shared.scene, input = c.get('input'), p = c.state.player;
    let i = 0;
    c.speed = 8;
    // Every place of one round, as an angle around the temple and a share of the way to the coast.
    const angle = (at) => Math.atan2(at.z, at.x), { start } = island, jungle = island.zones.list.find(({ id }) => id === 'jungle'), from = angle(start), far = Math.atan2(Math.sin(angle(jungle.centre) - from), Math.cos(angle(jungle.centre) - from)), beyond = far + Math.sign(far) * 0.45, n = Math.ceil(Math.abs(beyond) / 0.2);
    const way = [], home = Math.hypot(start.x, start.z) / island.coast(Math.cos(from), Math.sin(from)) - 0.03;
    for (let times = 0; times < 3; times++) for (let k = 1; k <= 2 * n; k++) { const turn = (k <= n ? k : 2 * n - k) / n; way.push(turn ? [from + beyond * turn, 0.5 + 0.3 * ((k * 0.618) % 1)] : [from, home, true]); }
    for (let k = 1; k < 18; k++) way.push([from + k * 0.35, 0.55 + 0.4 * ((k * 0.618) % 1)]);
    way.push([from, home, true]);
    /** @type {any} */ (window).roamed = { home: 0, jungle: 0, was: '' };
    const steer = { name: 'steer', order: 15, start: () => ({ step(dt) {
      const [a, share, last] = way[i % way.length], r = island.coast(Math.cos(a), Math.sin(a)) * share, x = Math.cos(a) * r, z = Math.sin(a) * r, seen = /** @type {any} */ (window).roamed;
      const zone = island.zones.list[island.zones.at(p.x, p.z)].id; if (zone !== seen.was) { if (zone === 'jungle') seen.jungle++; seen.was = zone; }
      steer.t = (steer.t ?? 0) + dt;
      if (last && Math.hypot(x - p.x, z - p.z) < 6) { input.x = input.z = 0; seen.here = true; if (seen.go) { seen.home++; i++; steer.t = 0; seen.here = seen.go = false; } return; } // it waits here to be measured
      if (Math.hypot(x - p.x, z - p.z) < 6 || (steer.t > 25 && !last)) { i++; steer.t = 0; }
      const turn = Math.atan2(-(x - p.x), -(z - p.z)) - p.yaw;
      p.yaw += Math.max(-3 * dt, Math.min(3 * dt, Math.atan2(Math.sin(turn), Math.cos(turn)) * 5 * dt));
      input.x = 0; input.z = 1;
    },
    // It may walk into its first fight, and there time stands still until it does what the game asks for.
    frame(_, __, now) { const waits = c.get('fight').now?.waiting; if (waits) input.press(waits.ask, now ?? c.lastTime, waits.ask === 'dodge' ? { x: 1, z: 0 } : null); } }) };
    c.use(steer);
  });
  const clock = () => page.evaluate(() => /** @type {any} */ (window).brushwild.state.clock);
  const start = await clock(), marks = [], homes = [];
  let next = 0, last = -1, moved = Date.now();
  for (;;) {
    const passed = (await clock() - start) / 60;
    if (passed !== last) { last = passed; moved = Date.now(); } else if (Date.now() - moved > 30000) throw new Error(`${name}: the game has stood still for 30 s, at ${passed.toFixed(1)} min, in ${await page.evaluate(() => /** @type {any} */ (window).brushwild.state.mode)}`);
    if (passed >= next) {
      const { counted, parts } = await page.evaluate(() => { /** @type {any} */ (window).gc?.(); const m = /** @type {any} */ (window).brushwild.shared.memory(); return { counted: m.total, parts: m.parts }; });
      marks.push({ passed, counted });
      say(`${passed.toFixed(0)} min of game time: ${(counted / 1e6).toFixed(0)} MB (scripts ${(parts.scripts / 1e6).toFixed(0)}, pictures ${((parts.textures + parts.buffers + parts.targets) / 1e6).toFixed(0)})`);
      next += Math.max(1, minutes / 6);
    }
    if (await page.evaluate(() => /** @type {any} */ (window).roamed.here && !(/** @type {any} */ (window).brushwild.get('world').pending))) {
      const { counted, trips } = await page.evaluate(() => { const w = /** @type {any} */ (window); w.gc?.(); const { total } = w.brushwild.shared.memory(); w.roamed.go = true; return { counted: total, trips: w.roamed.jungle }; });
      homes.push(counted); say(`${passed.toFixed(1)} min: back where you wake for the ${homes.length}. time, ${trips} times in the jungle so far: ${(counted / 1e6).toFixed(0)} MB`);
      while (await page.evaluate(() => /** @type {any} */ (window).roamed.go)) await wait(50);
    }
    if (passed >= minutes) break;
    await wait(500);
  }
  const settled = marks.find((m) => m.passed >= minutes / 6) ?? marks[0], growth = marks.at(-1).counted / settled.counted - 1;
  say(`memory grew ${(growth * 100).toFixed(1)}% after the first ${settled.passed.toFixed(0)} min`);
  if (growth > 0.05) throw new Error(`${name}: memory keeps growing`);
  if (minutes >= 20) {
    if (homes.length < minutes / 10) throw new Error(`${name}: it came back to the start only ${homes.length} times`);
    const more = homes.at(-1) / homes[0] - 1; say(`at the same place, memory is ${(more * 100).toFixed(1)}% more than the first time back`);
    if (more > 0.05) throw new Error(`${name}: memory doesn't come back down`);
  }
}

// A whole fight with real presses, in real time. The bot sees what a player sees: the ring, the burst, the opening.
async function fight(browser, server, name, { seed }) {
  const game = await openGame(browser, server, `seed=${seed}`, name === 'touch' ? PHONE : COMPUTER, { pad: name === 'pad' });
  const { page, log } = game, act = await players[name](game), started = Date.now(), say = (text) => console.log(`${name.padEnd(5)} ${((Date.now() - started) / 1000).toFixed(0).padStart(3)} s  ${text}`);
  await place(page, { ahead: 26, across: 0, knife: true });
  await act.begin();
  await page.waitForFunction(() => /** @type {any} */ (window).brushwild.state.mode === 'play', null, { timeout: 5000 });
  await page.evaluate(() => {
    const c = /** @type {any} */ (window).brushwild, w = /** @type {any} */ (window), p = c.state.player;
    c.shared.quality.held = true;
    w.heard = []; w.slow = 0;
    c.on('fight', ({ name, detail }) => w.heard.push({ name, how: detail?.how ?? detail, ask: detail?.ask, ms: detail?.ms }));
    for (const name of ['fallen', 'wake']) c.on(name, () => w.heard.push({ name }));
    // From the finger to the hand: the time until the game answers a press.
    const input = c.get('input'), { press } = input, at = {};
    input.press = (action, time, more) => { at[action] ??= time; press(action, time, more); };
    for (const [event, action] of [['swing', 'attack'], ['guard', 'parry'], ['dodge', 'dodge']]) c.on(event, () => { if (at[action] && !p.stagger) w.slow = Math.max(w.slow, performance.now() - at[action]); at[action] = 0; });
    // Without bait it breaks off once, below half its health. With bait it stays until the end.
    w.bring = async (baited = true) => {
      const animals = c.get('animals');
      for (const one of [...animals.list]) animals.remove(one);
      const me = w.foe = animals.add({ kind: 'boar', seed: 6, size: 1, x: p.x - Math.sin(p.yaw) * 6, z: p.z - Math.cos(p.yaw) * 6, yaw: p.yaw, behave: false, ...(baited ? { baited: 1e9 } : {}) });
      while (!me.ready) await new Promise((r) => { setTimeout(r, 20); });
    };
    w.see = () => {
      const f = c.get('fight').now, { foe } = w, dx = foe.at.x - p.x, dz = foe.at.z - p.z, angle = Math.atan2(-dx, -dz) - p.yaw, note = f?.note, { knife } = c.tuning.fight;
      return { phase: f?.phase ?? null, waits: f?.waiting?.ask ?? null, practice: Boolean(f?.practice), ask: note?.ask, id: note ? note.lands : 0, inMs: note ? c.until(note.lands) - performance.now() : 0,
        right: -Math.atan2(Math.sin(angle), Math.cos(angle)), far: Math.hypot(dx, dz) - knife.reach - knife.body * foe.size, health: p.health, its: foe.state.health, heard: w.heard.splice(0) };
    };
  });
  const see = () => page.evaluate(() => /** @type {any} */ (window).see()), told = [], answers = [];
  // Goes on until `done` says so. Good answers come from a player who knows the rules; the other one only attacks.
  const play = async (good, done, limit = 90000) => {
    const until = Date.now() + limit, answered = new Set();
    let walks = false, n = 0;
    const walk = async (on) => { if (walks !== on) { walks = on; await act.walk(on); } };
    for (;;) {
      const now = await see();
      for (const one of now.heard) { told.push(one.name); if (one.name === 'judged') answers.push(one); }
      if (done(now)) { await walk(false); return now; }
      if (Date.now() > until) throw new Error(`${name}: the fight never ended: ${JSON.stringify(now)} ${told.slice(-20)}`);
      const comes = now.phase === 'pattern', open = ['open', 'stun', 'yield', 'rise', null].includes(now.phase);
      if (good && now.waits) { await walk(false); await act[now.waits](); await wait(120); continue; }
      if (good && comes && !now.practice && !answered.has(now.id) && now.inMs < 500) { // 25 ms before the strike, as well as it can
        await walk(false); await wait(Math.max(0, now.inMs - 45)); answered.add(now.id); await act[now.ask](); continue;
      }
      if (good && (!open || now.practice && !['open', null].includes(now.phase))) { await walk(false); await wait(25); continue; }
      if (Math.abs(now.right) > 0.25 && !now.phase) { await walk(false); await act.turn(now.right); await wait(40); continue; }
      if (now.far > -0.15) { await walk(true); await wait(30); continue; }
      await walk(false); await act.attack(n++); await wait(good ? 430 : 200);
    }
  };
  const count = (what) => told.filter((one) => one === what).length;

  await page.evaluate(() => /** @type {any} */ (window).bring());
  await play(true, () => told.includes('practised'));
  if (count('wait') < 2) throw new Error(`${name}: the practice did not stop at both warnings`);
  say(`learned to parry, dodge and strike in the practice (stopped ${count('wait')} times)`);
  told.length = answers.length = 0;
  await page.evaluate(() => /** @type {any} */ (window).bring(false)); // a fresh one, without bait
  await wait(100); await see();
  const ran = await play(true, () => told.includes('end')), full = await page.evaluate(() => { const c = /** @type {any} */ (window).brushwild, { foe } = /** @type {any} */ (window); return { health: foe.health, fled: c.state.tally.fled, how: foe.state.flee?.stage ?? null }; });
  if (told.includes('beaten') || !told.includes('flee') || full.how !== 'run' || full.fled !== 1 || full.health >= 0.5) throw new Error(`${name}: a boar without bait should break off below half its health: ${told} ${JSON.stringify(full)}`);
  say(`without bait it broke off with ${Math.round(full.health * 100)}% of its health left, and I had ${Math.round(ran.health)}`);
  told.length = answers.length = 0;
  await page.evaluate(() => { /** @type {any} */ (window).brushwild.state.player.health = 100; return /** @type {any} */ (window).bring(); }); // one that came to bait
  await wait(100); await see();
  const won = await play(true, () => told.includes('end'));
  if (!told.includes('beaten') || won.health <= 0) throw new Error(`${name}: did not win: ${told}`);
  const share = answers.filter((a) => a.how === 'perfect').length;
  say(`won with ${Math.round(won.health)} health left. ${answers.length} answers, ${share} perfect: ${answers.map((a) => `${a.ask} ${a.how} ${a.ms ?? '-'} ms`).join(', ')}`);
  if (!share) throw new Error(`${name}: no perfect answer in a whole fight`);

  told.length = answers.length = 0;
  await page.evaluate(() => { const c = /** @type {any} */ (window).brushwild; c.state.player.health = 100; c.speed = 2; return /** @type {any} */ (window).bring(); });
  const lost = await play(false, () => told.includes('wake') || told.includes('beaten') || told.includes('yield'));
  if (!told.includes('fallen') || !told.includes('wake')) throw new Error(`${name}: only attacking should lose, but: ${told}`);
  if (Math.abs(lost.health - 50) > 1) throw new Error(`${name}: woke up with ${lost.health} health`);
  say(`lost by only attacking, with ${lost.its?.toFixed(1)} of the boar's health left, and woke up on the beach with ${Math.round(lost.health)} health`);

  // Whoever doesn't want the practice skips it, and the fight goes on. Pausing in the middle of a strike loses nothing.
  await page.evaluate(() => { const c = /** @type {any} */ (window).brushwild; c.speed = 1; c.state.settings.practised = false; return /** @type {any} */ (window).bring(); });
  await see();
  await play(true, (now) => now.waits);
  const state = () => page.evaluate(() => { const c = /** @type {any} */ (window).brushwild, f = c.get('fight').now; return { mode: c.state.mode, clock: c.state.clock, still: c.frozen > 0, lesson: !document.getElementById('lesson').hidden, practice: Boolean(f?.practice), phase: f?.phase ?? null, sound: c.state.settings.sound, saved: JSON.parse(localStorage.getItem('brushwild:settings') ?? '{}') }; });
  const must = (yes, what, facts) => { if (!yes) throw new Error(`${name}: ${what}: ${JSON.stringify(facts)}`); };
  let now = await state();
  must(now.still && now.lesson && now.practice, 'time should stand still in the practice', now);
  await act.pause(); await wait(150); now = await state();
  must(now.mode === 'pause' && !now.lesson, 'pausing in the practice', now);
  await act.resume(); await wait(150); now = await state();
  must(now.mode === 'play' && now.lesson && now.still, 'the lesson should be back after a pause', now);
  await act.skip(); await wait(250); now = await state();
  must(!now.practice && !now.lesson && !now.still && now.phase && now.saved.practised, 'the practice should be over', now);
  const before = now.sound;
  await act.mute(); await wait(150); now = await state();
  must(now.sound !== before && now.saved.sound === now.sound && now.mode === 'play', 'mute', now);
  if (act.glance) {
    const view = () => page.evaluate(() => { const c = /** @type {any} */ (window).brushwild; return { yaw: c.state.player.yaw, swings: c.state.player.swings }; });
    const a = await view(); await act.glance(); const b = await view();
    must(b.swings === a.swings, 'a quick drag should look, not attack', b);
    must(Math.abs(b.yaw - a.yaw) > 0.1, 'a drag should turn the view in a fight', { a, b });
  }
  say(`paused, skipped the practice${act.glance ? ', looked around' : ''} and muted in the middle of a fight`);
  const slow = await page.evaluate(() => /** @type {any} */ (window).slow);
  say(`every press was answered within ${slow.toFixed(0)} ms`);
  if (slow > 100) throw new Error(`${name}: a press took ${slow.toFixed(0)} ms`);
  if (log.problems().length || log.outside.length) throw new Error(`${name}: ${[...log.problems(), ...log.outside].join('\n')}`);
  await game.context.close();
}

export async function bot({ options }) {
  const only = options.only ? String(options.only).split(',') : [], some = Object.keys(players).filter((name) => only.includes(name)), names = some.length ? some : Object.keys(players);
  const parts = ['stay', 'quest', 'sizes', 'walk', 'fight'], asked = parts.filter((part) => only.includes(part)), [stays, quests, measures, walks, fights] = parts.map((part) => (asked.length ? asked.includes(part) : !['stay', 'quest', 'sizes'].includes(part) || !some.length));
  const alive = stays ? await stay({ minutes: Number(options.minutes ?? 20) }) : true, played = quests ? await wholeGame(options.seed ? { seeds: String(options.seed).split(','), drawn: false } : {}) : true, fits = measures ? await sizes(options) : true;
  const seed = options.seed ?? 'bot', server = await startServer(), browser = await launch();
  // Walking is quick. The fights come after it, with the processor to themselves, because they are about timing.
  const results = walks ? await Promise.allSettled(names.map((name) => play(browser, server, name, { minutes: Number(options.minutes ?? 0), seed }))) : [];
  if (fights) results.push(...await Promise.allSettled(names.map((name) => fight(browser, server, name, { seed }))));
  await browser.close(); await server.close();
  for (const r of results) if (r.status === 'rejected') console.error(r.reason?.message ?? r.reason);
  return alive && played && fits && results.every((r) => r.status === 'fulfilled') ? 0 : 1;
}
