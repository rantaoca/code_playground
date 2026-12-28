// Runs straight across the whole island and back, past the temple, faster than you can, and looks whether the land keeps up:
// what is still missing near you, how much the picture changes once everything is there, the work and the worst picture on the
// main thread, and whether anything keeps growing.
import path from 'node:path';
import { PHONE } from './browser.mjs';
import { openGame, OUT, settle } from './game.mjs';
import { difference } from './pictures.mjs';

export async function across(browser, server, { row, few, seed = 'perf', stops = 4 }) {
  const { page, cdp, log, context } = await openGame(browser, server, `seed=${seed}&quality=3`, PHONE);
  await few(page); await page.evaluate(() => { const c = /** @type {any} */ (window).brushwild; c.shared.stillness = true; c.shared.figures.visible = false; c.state.awake = true; c.setMode('play'); });
  await page.addStyleTag({ content: 'body > :not(canvas) { visibility: hidden !important; } body > :not(canvas) * { visibility: hidden !important; }' });
  await settle(page);
  const memory = () => page.evaluate(() => { /** @type {any} */ (window).gc?.(); const c = /** @type {any} */ (window).brushwild, { painter, renderer, animalModels } = c.shared; return { ...c.shared.memory(), held: 1 - painter.freePages.length / painter.pages, copies: painter.maxCopies - painter.freeCopies.length, full: painter.full, textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries, models: animalModels.size }; });
  const all = [], changes = []; let missing = 0, held = 0;
  // From where you wake to the far coast, 60 m beside the middle, and back on the other side.
  const run = async (way, t0, t1, hurry) => {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const seen = await page.evaluate(async ({ way, t0, t1, hurry }) => {
      const c = /** @type {any} */ (window).brushwild, { island } = c.shared.scene, p = c.state.player, near = Math.hypot(island.start.x, island.start.z), end = island.coast(-island.out.x, -island.out.z) - 12, work = [];
      const at = (t) => { const ahead = -near + (near + end) * (way > 0 ? t : 1 - t), side = way * 60 * Math.sin(Math.min(1, Math.max(0, (ahead + near) / (near + 110))) * Math.PI) * island.side; return { x: -island.out.x * ahead + island.right.x * side, z: -island.out.z * ahead + island.right.z * side }; };
      let now = c.lastTime, missing = 0; const step = 5.2 / 60 / (near + end); c.drawing = false; let begun = performance.now(), frames = 0;
      for (let t = t0; t < t1; t += step) {
        const me = at(t), next = at(t + step * 40); Object.assign(p, { x: me.x, z: me.z, y: island.floor(me.x, me.z), yaw: Math.atan2(me.x - next.x, me.z - next.z), vx: 0, vz: 0, health: 100, water: 100, pitch: 0 });
        c.frame(now += 1000 / 60); work.push(c.work); frames++;
        const late = frames * 1000 / 60 / hurry - (performance.now() - begun); // so many times as fast as you run
        if (late > 2 || frames % 5 === 0) await new Promise((r) => { setTimeout(r, Math.max(0, late)); });
        if (frames % 30 === 0) missing = Math.max(missing, c.get('world').missing(p.x, p.z, 45));
      }
      return { work, missing, seconds: (performance.now() - begun) / 1000, frames };
    }, { way, t0, t1, hurry });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    return seen;
  };
  // Once there and back first: what is kept for a while, such as the plants of squares you have crossed, has filled up by then.
  for (const way of [1, -1]) await run(way, 0, 1, 4);
  await settle(page); const from = await memory();
  for (const [leg, way] of [1, -1].entries()) for (let stop = 1; stop <= stops; stop++) {
    const seen = await run(way, (stop - 1) / stops, stop / stops, 1.5);
    all.push(...seen.work.slice(3)); missing = Math.max(missing, seen.missing);
    // The picture as it is this moment, and once everything has arrived.
    const file = (name) => path.join(OUT, `across-${leg}${stop}-${name}.png`);
    await page.evaluate(() => /** @type {any} */ (window).brushwildPaint()); await page.screenshot({ path: file('now'), timeout: 90000 });
    held = Math.max(held, (await memory()).held);
    await settle(page); await page.screenshot({ path: file('later'), timeout: 90000 });
    changes.push(difference(file('now'), file('later'), { threshold: 0.2 }));
  }
  const to = await memory(), mean = all.reduce((a, b) => a + b, 0) / all.length, sorted = [...all].sort((a, b) => a - b), mb = (b) => (b / 1e6).toFixed(0);
  row('Across the island and back', mean, 8, `${mean.toFixed(1)} ms on average, 95% under ${sorted[Math.floor(sorted.length * 0.95)].toFixed(1)}, worst ${sorted.at(-1).toFixed(1)}, of ${all.length} pictures`);
  row('  land still missing near you', missing, 0, `at most ${missing} pieces within 45 m`);
  row('  what still changes in the picture', Math.max(...changes), 0.03, `at most ${(Math.max(...changes) * 100).toFixed(1)}% (${changes.map((x) => (x * 100).toFixed(1)).join(', ')})`);
  row('  memory at the start again', to.total / from.total, 1.05, `${mb(from.total)} MB before, ${mb(to.total)} MB after: pictures ${mb(from.parts.textures)} to ${mb(to.parts.textures)}, buffers ${mb(from.parts.buffers)} to ${mb(to.parts.buffers)}, scripts ${mb(from.parts.scripts)} to ${mb(to.parts.scripts)}; textures ${from.textures} to ${to.textures}, copies ${from.copies} to ${to.copies}, room for strokes at most ${Math.round(held * 100)}%${to.full ? `, ran out ${to.full} times` : ''}`);
  await context.close();
  return log.problems();
}
