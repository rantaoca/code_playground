// Checks the phone budgets that a computer without a graphics card can check: work on the main thread with the processor
// slowed 4 times, splats, memory, download and load time. It says nothing about real frame rates.
// Options: --only load, walk, things, animals, fight, temple, across, memory or layers, or speed for the first seven. Each takes about a minute or less, across and layers three.
// --only walk --against <commit> measures that version and this one in turns, and says what was added since.
import { across } from './across.mjs';
import { against } from './against.mjs';
import { COMPUTER, launch, PHONE, PHONE_SIDE } from './browser.mjs';
import { stage } from './fight.mjs';
import { busiest, INDOORS, openGame, place, placeIn, settle, startServer } from './game.mjs';
import { mostLayers } from './layers.mjs';
import { VIEWS } from './shots.mjs';

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
// work is without drawing calls, drawn with them. layers: on a pixel at a zone's busiest places, and in the worst part of a
// picture. more: what one step may add to turning on the shore, see against.mjs. The user set drawn, layers and more.
export const LIMITS = { work: 8, drawn: 12, more: 1, layers: { mean: 92, worst: 495 }, things: 0.5, splats: 500000, memory: 400e6, download: 10e6, load: 10000 };

// The software renderer is slow per pixel. Our own work and the number of splats don't depend on the pixels.
const fewPixels = (page) => page.evaluate(() => { const { quality } = /** @type {any} */ (window).brushwild.shared; quality.levels = quality.levels.map((l) => ({ ...l, scale: 0.12 })); });

// The same sum every time, in milliseconds: the middle one of 25. The computer that runs this changes its speed from hour to
// hour, and then every row does. Compare this number before you compare rows of two runs. No limit depends on it.
function pace() {
  const times = [];
  for (let i = 0; i < 25; i++) {
    const begun = performance.now(), kept = new Map(); let sum = 0;
    for (let k = 1; k < 120000; k++) { sum += Math.sin(k) * Math.sqrt(k); if (k % 4 === 0) kept.set(k, { sum, k }); }
    for (const one of kept.values()) sum += one.k;
    times.push(performance.now() - begun);
  }
  return times.sort((a, b) => a - b)[12];
}

export async function perf({ options }) {
  const SPEED = ['load', 'walk', 'things', 'animals', 'fight', 'temple', 'across'], only = (options.only ? String(options.only).split(',') : ['speed', 'memory', 'layers']).flatMap((name) => (name === 'speed' ? SPEED : [name]));
  for (const name of only) if (!['memory', 'layers'].includes(name) && !SPEED.includes(name)) throw new Error(`perf --only doesn't know ${name}. It takes speed, memory, layers, ${SPEED.join(', ')}.`);
  if (options.against) return against(String(options.against), only);
  const server = await startServer(), rows = [];
  let bad = 0;
  const row = (name, value, limit, text) => { const ok = limit === null || value <= limit; if (!ok) bad++; rows.push(`${ok ? 'ok  ' : 'OVER'}  ${name.padEnd(44)} ${text}`); console.log(rows.at(-1)); };

  const speed = () => console.log(`      This computer now: ${pace().toFixed(1)} ms for a fixed sum`);
  speed();
  // First, one after the other, so that nothing else takes processor time.
  if (only.some((name) => SPEED.includes(name))) {
    const browser = await launch();
    try {
      if (only.includes('load')) {
        // Loading on a slow connection (4G: 9 Mbit/s, 85 ms) with a slowed processor.
        const started = Date.now();
        const slow = async ({ page, cdp }) => {
          await page.addInitScript(() => { /** @type {any} */ (window).brushwildQuiet = true; });
          await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 85, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8 });
          await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        };
        const { page, log, context } = await openGame(browser, server, 'seed=perf', PHONE, { before: slow });
        await page.waitForFunction(() => !(/** @type {HTMLButtonElement} */ (document.querySelector('#start')).disabled));
        const ms = Date.now() - started;
        row('Ready to walk, 4G and processor slowed 4x', ms, LIMITS.load, `${(ms / 1000).toFixed(1)} s without drawing`);
        // The local server sends files as they are. GitHub Pages compresses text, so there the download is smaller.
        row('First download', log.bytes, LIMITS.download, `${(log.bytes / 1e6).toFixed(1)} MB before compression, ${log.requests.length} files`);
        if (log.problems().length) { bad++; console.error(log.problems()); }
        await context.close();
      }

      if (only.includes('walk')) {
        // Walk to the temple with the processor slowed 4 times.
        const { page, cdp, context } = await openGame(browser, server, 'seed=perf&quality=3', PHONE);
        await page.evaluate(() => { const c = /** @type {any} */ (window).brushwild; c.setMode('play'); });
        await wait(1500);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        const walk = await page.evaluate(async () => {
          const c = /** @type {any} */ (window).brushwild, { island } = c.shared.scene, p = c.state.player, input = c.get('input');
          const work = [], heap = [];
          let next = 1;
          const off = c.on('worked', (ms) => work.push(ms));
          // Uses the real loop, so land loads while walking, as in the game.
          c.use({ name: 'steer', order: 15, start: () => ({ step(dt) {
            const goal = island.path[Math.min(next, island.path.length - 1)], turn = Math.atan2(-(goal.x - p.x), -(goal.z - p.z)) - p.yaw;
            if (Math.hypot(goal.x - p.x, goal.z - p.z) < 2) next++;
            p.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * 4 * dt; input.x = 0; input.z = 1;
          } }) });
          c.speed = 2;
          const until = performance.now() + 10000;
          while (performance.now() < until && next < island.path.length) { await new Promise((r) => { setTimeout(r, 250); }); heap.push(/** @type {any} */ (performance).memory.usedJSHeapSize); }
          off();
          work.sort((a, b) => a - b);
          return { mean: work.reduce((a, b) => a + b, 0) / work.length, p95: work[Math.floor(work.length * 0.95)], worst: work.at(-1), frames: work.length, far: Math.hypot(p.x - island.start.x, p.z - island.start.z) };
        });
        row('Main thread per frame, processor slowed 4x', walk.mean, LIMITS.work, `${walk.mean.toFixed(1)} ms on average, 95% under ${walk.p95.toFixed(1)}, worst ${walk.worst.toFixed(1)} (${walk.frames} frames, ${walk.far.toFixed(0)} m walked)`);
        await context.close();
      }

      // The same with drawing calls included. The software renderer runs in another process, so this is still our own work.
      const meadow = async (view) => {
        const game = await openGame(browser, server, 'seed=perf&quality=3', PHONE);
        await fewPixels(game.page); await place(game.page, view); await settle(game.page);
        return game;
      };
      if (only.includes('walk')) {
        const draw = await meadow(VIEWS.inland);
        await draw.cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        const calls = await draw.page.evaluate(async () => {
          const c = /** @type {any} */ (window).brushwild, list = [];
          let now = c.lastTime;
          for (let i = 0; i < 40; i++) { c.state.player.yaw += 0.02; c.frame(now += 16.7); list.push(c.work); await new Promise((r) => { setTimeout(r, 30); }); }
          return list.reduce((a, b) => a + b, 0) / list.length;
        });
        row('  with drawing calls', calls, LIMITS.drawn, `${calls.toFixed(1)} ms on average, 40 frames while turning`);

        await draw.context.close();
      }

      // What step 4 added: forty things lying around you, one of them bait, a trail, one in your hand, and thirst. Measured with and without, in turns.
      if (only.includes('things')) {
        const draw = await meadow(VIEWS.inland);
        await draw.cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        const cost = await draw.page.evaluate(async () => {
          const c = /** @type {any} */ (window).brushwild, { state } = c, p = state.player, things = c.get('things'), animals = c.get('animals'), [me] = animals.list, mean = (l) => l.reduce((x, y) => x + y, 0) / l.length, { island } = c.shared.scene;
          let now = c.lastTime;
          c.setMode('play');
          const { trail, flee } = me.state, lying = state.things.lying.splice(0);
          const fill = (on) => {
            state.things.lying.length = 0; state.hands.left = on ? { kind: 'food', of: 'coconut' } : null; p.water = on ? 12 : 100;
            if (!on) { delete me.state.flee; delete me.state.trail; return; }
            for (let i = 0; i < 40; i++) { const a = i * 2.4, r = 2 + i * 0.35, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; things.lay({ kind: i ? ['food', 'leather', 'meat'][i % 3] : 'bait', of: i % 3 ? 'boar' : 'coconut' }, { x, z, y: island.floor(x, z) }, a, {}); }
            me.state.trail = []; for (let i = 0; i < 25; i++) me.state.trail.push(p.x + 2 + i * 0.9, p.z + i * 1.2, 0.6);
            me.state.flee = { stage: 'spent', t: 0, yaw: 0 };
          };
          const watch = async (pictures, drawing) => { const list = []; c.drawing = drawing; for (let i = 0; i < pictures; i++) { p.yaw += 0.02; c.frame(now += 16.7); list.push(c.work); await new Promise((r) => { setTimeout(r, drawing ? 25 : 2); }); } return mean(list); };
          const got = { plain: [], drawn: [] };
          for (let turn = 0; turn < 6; turn++) { const on = turn % 2; fill(Boolean(on)); await watch(60, false); await watch(4, true); (got.plain[on] ??= []).push(await watch(120, false)); (got.drawn[on] ??= []).push(await watch(16, true)); }
          fill(false); state.things.lying.push(...lying); if (trail) Object.assign(me.state, { trail, flee });
          return Object.fromEntries(Object.entries(got).map(([name, [without, withit]]) => [name, [mean(without), mean(withit)]]));
        });
        const { plain, drawn } = cost, text = ([without, withit]) => `${withit.toFixed(1)} ms with them, ${without.toFixed(1)} without`;
        row('Things, a trail and thirst add', plain[1] - plain[0], LIMITS.things, text(plain));
        row('  with drawing calls', drawn[1], LIMITS.drawn, text(drawn));
        await draw.context.close();
      }

      // Six fully animated boars around you in tall grass, on top of all that.
      if (only.includes('animals')) {
        const draw = await meadow({ ...VIEWS.inland, ahead: 44, across: -2, turn: 0 });
        const discs = await draw.page.evaluate(async () => {
          const c = /** @type {any} */ (window).brushwild, animals = c.get('animals'), { herd } = await import(`${location.origin}/src/ui/herd.js`);
          for (const me of [...animals.list]) animals.remove(me);
          const { x, z } = c.state.player, boars = herd(c, { x, z });
          c.use({ name: 'herd', order: 34, start: () => ({ step: (dt) => boars.step(dt) }) });
          c.setMode('play');
          for (let i = 0; i < 2000 && !boars.ready; i++) { c.frame(c.lastTime + 16.7); await new Promise((r) => { setTimeout(r, 5); }); }
          return animals.list.reduce((sum, me) => sum + me.figure.discs, 0);
        });
        await settle(draw.page);
        await draw.cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        const herd = await draw.page.evaluate(async () => {
          const c = /** @type {any} */ (window).brushwild, animals = c.get('animals'), mean = (l) => l.reduce((x, y) => x + y, 0) / l.length;
          let now = c.lastTime, spent = 0;
          for (const name of ['step', 'frame']) { const run = animals[name]; animals[name] = function timed(...args) { const t = performance.now(); run.apply(this, args); spent += performance.now() - t; }; }
          const watch = async (pictures, rest) => {
            const all = [], own = [];
            for (let i = 0; i < pictures; i++) { spent = 0; c.state.player.yaw += 0.02; c.frame(now += 16.7); all.push(c.work); own.push(spent); await new Promise((r) => { setTimeout(r, rest); }); }
            return { all: mean(all), own: mean(own) };
          };
          // Code gets faster once it has run for a while, so the first second is the slowest. Ten seconds later it has settled.
          const first = await watch(60, 30);
          c.drawing = false; await watch(600, 1); c.drawing = true;
          return { first, later: await watch(60, 30) };
        });
        const ms = ({ all, own }) => `${all.toFixed(1)} ms on average (${own.toFixed(1)} for the boars before drawing)`;
        row('  and six boars near you in tall grass', Math.max(herd.first.all, herd.later.all), LIMITS.drawn, `${ms(herd.first)} in their first second, ${ms(herd.later)} ten seconds later. ${(discs / 1000).toFixed(1)}k discs`);
        await draw.context.close();
      }

      if (only.includes('fight')) {
        // A fight in tall grass: two whole patterns, answered well, with the tune, the marks and the grass that lies down.
        const duel = await openGame(browser, server, 'seed=perf&quality=3&test=fight', PHONE);
        await fewPixels(duel.page);
        await duel.page.locator('#start').tap(); // the sound starts with the first touch
        await stage(duel.page, { size: 1.5 });
        await settle(duel.page);
        await duel.cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        const fight = await duel.page.evaluate(async () => {
          const c = /** @type {any} */ (window).brushwild, fights = c.get('fight'), input = c.get('input'), done = new Set(), plain = [], drawn = [];
          let now = c.lastTime, strikes = 0;
          c.now = () => c.lastTime; // the clock here is made up
          c.drawing = false;
          while (!(/** @type {any} */ (window).foe.ready)) { c.frame(now += 16.7); await new Promise((r) => { setTimeout(r, 5); }); }
          const off = c.on('fight', ({ name }) => { if (name === 'strike') strikes++; });
          fights.begin(/** @type {any} */ (window).foe, { gentle: true });
          for (let i = 0; strikes < 4 && i < 3000; i++) {
            const note = fights.now?.note;
            if (note && !done.has(note) && c.until(note.lands) - 30 <= now) { done.add(note); input.press(note.ask, now, { x: 1, z: 0 }); }
            if (fights.now?.phase === 'open' && i % 30 === 0) input.press('attack', now);
            c.drawing = i % 12 === 0;
            c.frame(now += 16.7);
            (c.drawing ? drawn : plain).push(c.work);
            await new Promise((r) => { setTimeout(r, c.drawing ? 20 : 1); });
          }
          off(); c.drawing = true;
          const mean = (l) => l.reduce((x, y) => x + y, 0) / l.length;
          return { plain: mean(plain), drawn: mean(drawn), worst: Math.max(...drawn), frames: plain.length + drawn.length, strikes, sound: c.get('sound').running, sounds: c.shared.memory().parts.sounds };
        });
        row('A fight in tall grass', fight.plain, LIMITS.work, `${fight.plain.toFixed(1)} ms on average (${fight.frames} frames, ${fight.strikes} strikes, sound ${fight.sound ? 'on' : 'off'})`);
        row('  with drawing calls', fight.drawn, LIMITS.drawn, `${fight.drawn.toFixed(1)} ms on average, worst ${fight.worst.toFixed(1)}`);
        if (fight.strikes < 4 || !fight.sound) { bad++; console.error('The fight did not run as it should.', fight); }
        if (duel.log.problems().length) { bad++; console.error(duel.log.problems()); }
        await duel.context.close();
      }

      // Inside the temple with the map in your hand, on foot in the hall and looking out of its door, where both the inside and the land are painted.
      if (only.includes('temple')) {
        const { page, cdp, log, context } = await openGame(browser, server, 'seed=perf&quality=3&test=quest', PHONE);
        await fewPixels(page);
        await page.evaluate(() => /** @type {any} */ (window).brushwild.get('jump').to('altar'));
        for (const [name, view, circles] of /** @type {[string, any, boolean][]} */ ([['Walking in the temple', INDOORS.hall, true], ['Looking out of its door', INDOORS['out of the door'], false], ['Looking in from outside', INDOORS['in from outside'], false]])) {
          await placeIn(page, view); await settle(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
          const cost = await page.evaluate(async (circles) => {
            const c = /** @type {any} */ (window).brushwild, p = c.state.player, input = c.get('input'), mean = (l) => l.reduce((x, y) => x + y, 0) / l.length, { yaw } = p, from = { x: p.x, z: p.z }; let now = c.lastTime, walked = 0;
            c.use({ name: 'steer', order: 15, start: () => ({ step() { input.x = 0; input.z = circles ? 1 : 0; } }) });
            const watch = async (pictures, drawing) => {
              const list = []; c.drawing = drawing;
              for (let i = 0; i < pictures; i++) { const was = { x: p.x, z: p.z }; if (circles) p.yaw += 0.03; else p.yaw = yaw + 0.25 * Math.sin(i * 0.05); c.frame(now += 16.7); walked += Math.hypot(p.x - was.x, p.z - was.z); list.push(c.work); await new Promise((r) => { setTimeout(r, drawing ? 30 : 2); }); }
              return mean(list);
            };
            await watch(120, false); const plain = await watch(300, false); await watch(4, true); const drawn = await watch(40, true); circles = false; c.drawing = true; Object.assign(p, from);
            return { plain, drawn, walked };
          }, circles);
          await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
          row(name, cost.plain, LIMITS.work, `${cost.plain.toFixed(1)} ms on average${circles ? `, ${cost.walked.toFixed(0)} m walked` : ''}`);
          row('  with drawing calls', cost.drawn, LIMITS.drawn, `${cost.drawn.toFixed(1)} ms on average, 40 frames`);
          if (circles && cost.walked < 10) { bad++; console.error('It should have walked.'); }
        }
        if (log.problems().length) { bad++; console.error(log.problems()); }
        await context.close();
      }

      if (only.includes('across')) { const wrong = await across(browser, server, { row, few: fewPixels }); if (wrong.length) { bad++; console.error(wrong); } }
    } finally { await browser.close(); }
  }

  if (only.includes('memory')) {
    const browser = await launch();
    try {
      await Promise.all([
        // Splats and memory at the heaviest places, on the best quality level a phone can reach.
        ...[['phone', PHONE, 1], ['phone on its side', PHONE_SIDE, 1], ['phone, starting level', PHONE_SIDE, 3], ['computer', COMPUTER, 1]].map(async ([name, device, level]) => {
          const { page, context } = await openGame(browser, server, `seed=perf&quality=${level}&test=quest`, device);
          await fewPixels(page);
          const counts = []; let most = 0, memory = null, held = 0;
          const zones = await page.evaluate(() => /** @type {any} */ (window).brushwild.files['data/zones.json'].slice(1));
          for (const view of ['start', 'grass', 'temple', 'tide', ...zones.map((zone) => `busiest ${zone}`), ...Object.keys(INDOORS)]) {
            if (INDOORS[view]) await placeIn(page, INDOORS[view]); else { await page.evaluate(() => { /** @type {any} */ (window).brushwild.state.player.room = null; }); await place(page, VIEWS[view] ?? await busiest(page, { zone: view.slice(8) })); }
            const { active } = await settle(page); // jumping somewhere is sudden, so let the strokes settle to the limit first
            counts.push(`${view} ${Math.round(active / 1000)}`); most = Math.max(most, active);
            held = await page.evaluate((held) => { const { painter } = /** @type {any} */ (window).brushwild.shared; return Math.max(held, 1 - painter.freePages.length / painter.pages, 1 - painter.freeCopies.length / painter.maxCopies, painter.full ? 2 : 0); }, held);
            const now = await page.evaluate(() => { /** @type {any} */ (window).gc?.(); return /** @type {any} */ (window).brushwild.shared.memory(); });
            if (!memory || now.total > memory.total) memory = now;
          }
          const limit = name === 'computer' ? 1500000 : level === 3 ? 300000 : LIMITS.splats, mb = (b) => Math.round(b / 1e6);
          row(`Most splats, ${name}`, most, limit, `${Math.round(most / 1000)}k of ${Math.round(limit / 1000)}k (${counts.join(', ')})`);
          row(`Room for strokes, ${name}`, held, 1, held > 1 ? 'ran out' : `${Math.round(held * 100)}% used`);
          row(`Memory, ${name}`, memory.total, name === 'computer' ? null : LIMITS.memory, `${mb(memory.total)} MB: pictures ${mb(memory.parts.textures)}, targets ${mb(memory.parts.targets)}, buffers ${mb(memory.parts.buffers)}, scripts ${mb(memory.parts.scripts)}, workers ${mb(memory.parts.workers)}`);
          await context.close();
        }),
      ]);
    } finally { await browser.close(); }
  }
  // Layers of paint: what the graphics chip has to work through, see layers.mjs. A real phone ran well with what the limits allow.
  if (only.includes('layers')) {
    const browser = await launch();
    try {
      const { page } = await openGame(browser, server, 'seed=perf&quality=3', PHONE), zones = await page.evaluate(() => /** @type {any} */ (window).brushwild.files['data/zones.json']);
      for (const zone of zones) {
        const most = await mostLayers(page, zone), { mean, worst } = LIMITS.layers;
        row(`Layers of paint, ${zone}`, Math.max(Math.round(most.mean) / mean, Math.round(most.worst) / worst), 1, `${most.mean.toFixed(0)} on a pixel at its busiest places, ${most.worst.toFixed(0)} in the worst part of a picture`);
      }
    } finally { await browser.close(); }
  }
  await server.close(); speed();
  console.log('Real speed on a phone is untested here: open ?test=perf on one.');
  return bad ? 1 : 0;
}
