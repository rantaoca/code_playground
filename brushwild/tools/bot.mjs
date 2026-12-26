// Plays the game with real touches, keys and a controller: picks up the knife, dodges, and walks from the beach to the temple.
// It draws nothing, so it runs fast. Options: --only touch,keys,pad   --minutes 30 (game time to keep walking, watching memory)
import { COMPUTER, launch, PHONE } from './browser.mjs';
import { openGame, startServer } from './game.mjs';

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

// Each player knows how to do the same few things with its own device. turn is in radians, to the right.
const players = {
  async touch({ page, cdp }) {
    // Test touches can't lift one finger of several, so the thumbs take turns, except in a short check that both work at once.
    const send = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([id, x, y]) => ({ id, x, y })) });
    const { w, h, look } = await page.evaluate(() => ({ w: innerWidth, h: innerHeight, look: /** @type {any} */ (window).brushwild.tuning.input.touch.look }));
    const X = w * 0.25, Y = h * 0.75, V = w * 0.75, U = h * 0.5;
    let walking = false;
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
        await send('touchStart', [1, X, Y - 60], [2, V - 40, U]); await send('touchMove', [1, X, Y - 60], [2, V + 40, U]); await wait(300); await send('touchEnd');
      },
      // A quick flick to the left, down and up again.
      async dodge() { await send('touchStart', [3, X, Y]); await send('touchMove', [3, X - 30, Y]); await send('touchMove', [3, X - 68, Y]); await send('touchEnd'); },
      take: () => page.locator('#prompt').tap(),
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
        for (let i = 0; i < 3; i++) await page.mouse.move(x += angle / look / 3, 400);
        if (!captured) await page.mouse.up();
      },
      async dodge() { await page.keyboard.down('KeyA'); await page.keyboard.press('Space'); await wait(30); await page.keyboard.up('KeyA'); },
      take: () => page.keyboard.press('KeyE'),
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
      take: () => press(0),
    };
  },
};

// Where the player is, and how far to turn to face the goal.
const look = (page, goal) => page.evaluate((goal) => {
  const { state, shared } = /** @type {any} */ (window).brushwild, p = state.player;
  const angle = Math.atan2(-(goal.x - p.x), -(goal.z - p.z)) - p.yaw;
  return { x: p.x, z: p.z, far: Math.hypot(goal.x - p.x, goal.z - p.z), right: -Math.atan2(Math.sin(angle), Math.cos(angle)), knife: state.hands.right, near: Boolean(/** @type {any} */ (window).brushwild.get('player').near), memory: shared.memory().total };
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
  await page.waitForFunction(() => /** @type {any} */ (window).brushwild.get('player').near, null, { timeout: 3000 });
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

// Keeps walking round the island at high speed while memory is watched. Land loads and unloads all the time.
async function roam(page, name, minutes, say) {
  await page.evaluate(() => {
    const c = /** @type {any} */ (window).brushwild, { island } = c.shared.scene, input = c.get('input'), p = c.state.player;
    let i = 0;
    c.speed = 8;
    const steer = { name: 'steer', order: 15, start: () => ({ step(dt) {
      const a = i * 0.35, r = island.coast(Math.cos(a), Math.sin(a)) * (0.55 + 0.4 * ((i * 0.618) % 1)), x = Math.cos(a) * r, z = Math.sin(a) * r;
      steer.t = (steer.t ?? 0) + dt;
      if (Math.hypot(x - p.x, z - p.z) < 6 || steer.t > 25) { i++; steer.t = 0; }
      const turn = Math.atan2(-(x - p.x), -(z - p.z)) - p.yaw;
      p.yaw += Math.max(-3 * dt, Math.min(3 * dt, Math.atan2(Math.sin(turn), Math.cos(turn)) * 5 * dt));
      input.x = 0; input.z = 1;
    } }) };
    c.use(steer);
  });
  const clock = () => page.evaluate(() => /** @type {any} */ (window).brushwild.state.clock);
  const start = await clock(), marks = [];
  let next = 0;
  for (;;) {
    const passed = (await clock() - start) / 60;
    if (passed >= next) {
      const { counted, parts } = await page.evaluate(() => { /** @type {any} */ (window).gc?.(); const m = /** @type {any} */ (window).brushwild.shared.memory(); return { counted: m.total, parts: m.parts }; });
      marks.push({ passed, counted });
      say(`${passed.toFixed(0)} min of game time: ${(counted / 1e6).toFixed(0)} MB (scripts ${(parts.scripts / 1e6).toFixed(0)}, pictures ${((parts.textures + parts.buffers + parts.targets) / 1e6).toFixed(0)})`);
      next += Math.max(1, minutes / 6);
    }
    if (passed >= minutes) break;
    await wait(500);
  }
  const settled = marks.find((m) => m.passed >= minutes / 6) ?? marks[0], growth = marks.at(-1).counted / settled.counted - 1;
  say(`memory grew ${(growth * 100).toFixed(1)}% after the first ${settled.passed.toFixed(0)} min`);
  if (growth > 0.05) throw new Error(`${name}: memory keeps growing`);
}

export async function bot({ options }) {
  const names = options.only ? String(options.only).split(',') : Object.keys(players), server = await startServer(), browser = await launch();
  const results = await Promise.allSettled(names.map((name) => play(browser, server, name, { minutes: Number(options.minutes ?? 0), seed: options.seed ?? 'bot' })));
  await browser.close(); await server.close();
  for (const r of results) if (r.status === 'rejected') console.error(r.reason?.message ?? r.reason);
  return results.every((r) => r.status === 'fulfilled') ? 0 : 1;
}
