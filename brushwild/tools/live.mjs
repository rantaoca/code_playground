// Checks what only shows in a running page: live edits, automatic quality, a lost graphics card, the speed test page, and
// the menus with a saved game.
// Edits are made in a copy of the folder, so your files are never touched.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { startDev } from '../dev.mjs';
import { COMPUTER, launch, PHONE } from './browser.mjs';
import { openGame, OUT, place, settle, startServer } from './game.mjs';
import { ROOT } from './server.mjs';

export async function live() {
  const copy = mkdtempSync(path.join(tmpdir(), 'brushwild-')), browser = await launch();
  for (const name of ['src', 'data', 'vendor', 'index.html', 'tuning.json']) cpSync(path.join(ROOT, name), path.join(copy, name), { recursive: true });
  const results = await Promise.allSettled([edits(browser, copy), quality(browser), lost(browser), speedTest(browser), menus(browser)]);
  await browser.close();
  rmSync(copy, { recursive: true });
  for (const r of results) if (r.status === 'rejected') console.error('FAILED ', r.reason?.message ?? r.reason);
  return results.every((r) => r.status === 'fulfilled') ? 0 : 1;
}

const must = (yes, text) => { if (!yes) throw new Error(text); console.log('ok     ', text); };

async function edits(browser, root) {
  const server = await startDev({ root }), { page } = await openGame(browser, server, 'seed=live&quality=9', COMPUTER);
  const edit = async (file, change, { swapped = true } = {}) => {
    const full = path.join(root, file), text = readFileSync(full, 'utf8'), next = change(text);
    if (next === text) throw new Error(`the test edit of ${file} changed nothing`);
    const done = swapped ? page.evaluate(() => new Promise((r) => { document.addEventListener('brushwild-swapped', () => r(1), { once: true }); })) : null;
    writeFileSync(full, next);
    await (swapped ? done : page.waitForFunction(() => !document.getElementById('oops').hidden, null, { timeout: 8000 }));
    return () => writeFileSync(full, text);
  };
  const state = () => page.evaluate(() => { const c = /** @type {any} */ (window).brushwild; return { ...c.state.player, mode: c.state.mode, mark: /** @type {any} */ (window).mark, run: c.tuning.walk.run, oops: document.getElementById('oops').hidden ? '' : document.getElementById('oops').textContent }; });
  await page.evaluate(() => { /** @type {any} */ (window).mark = 'same page'; });
  await place(page, { mode: 'play', ahead: 20, turn: 0.4 });
  await settle(page);
  const middle = async () => { await settle(page, { draw: 1 }); await page.screenshot({ path: path.join(OUT, 'live.png') }); const { PNG } = await import('pngjs'); const png = PNG.sync.read(readFileSync(path.join(OUT, 'live.png'))), at = (png.width * 420 + 640) * 4; return [...png.data.subarray(at, at + 3)]; };
  const before = await state(), was = await middle();

  await edit('src/look/shaders/paper.glsl', (s) => s.replace('  colour = vec4(c, 1.0);', '  colour = vec4(c.g * 0.2, c.g * 0.3, 1.0, 1.0);'));
  const blue = await middle();
  must(blue[2] > 230 && blue[0] < 90 && was[0] > 90, 'a shader edit shows without a reload');
  const fix = await edit('src/look/shaders/paper.glsl', (s) => s.replace('colour = vec4(', 'colour = vec5('));
  const kept = await middle();
  must(kept[2] > 230 && /vec5/.test((await state()).oops), 'a broken shader shows its error and the last working one stays');
  fix();
  await edit('tuning.json', (s) => s.replace('"run": 5.2', '"run": 7.7'));
  must((await state()).run === 7.7, 'a tuning edit arrives without a reload');
  await edit('src/player/player.js', (s) => s.replace("name: 'player',", "name: 'player', edited: 1,"));
  must(await page.evaluate(() => /** @type {any} */ (window).brushwild.modules.get('player').module.edited === 1), 'a behaviour module is swapped');
  const undo = await edit('src/player/walk.js', (s) => s.replace('  return {\n    // wish', '  throw new Error("test failure");\n  return {\n    // wish'));
  const broke = (await state()).oops, stands = await page.evaluate(() => Boolean(/** @type {any} */ (window).brushwild.get('player').step));
  if (!/test failure/.test(broke) || !stands) console.log(`        the page says "${broke}", the player module ${stands ? 'runs' : 'is gone'}`);
  must(/test failure/.test(broke) && stands, 'a module that fails to start is put back, and the error shows');
  undo();
  await edit('src/ui/ui.js', (s) => `${s}\n}`, { swapped: false });
  must((await state()).oops.length > 0, 'a script with a syntax error leaves the old one running');
  await edit('data/zones/shore.json', (s) => s.replace('"sand": "#f3e3c6"', '"sand": "#c08080"'));
  await settle(page, { draw: 1 });
  const after = await state();
  must(after.mark === 'same page' && after.mode === 'play' && Math.hypot(after.x - before.x, after.z - before.z) < 0.01, 'data edits rebuild the land, and you stay in the same place on the same page');
  await server.close();
}

// Feeds the running game slow frames on a made-up clock, then fast ones again.
async function quality(browser) {
  const server = await startServer(), { page } = await openGame(browser, server, 'seed=live', PHONE);
  const run = (ms, seconds) => page.evaluate(([ms, seconds]) => {
    const c = /** @type {any} */ (window).brushwild, q = c.shared.quality;
    c.halt(); c.setMode('play');
    let now = c.lastTime;
    for (let t = 0; t < seconds * 1000; t += ms) c.frame(now += ms);
    return { level: q.level, scale: q.now.scale, splats: q.now.splats, rest: q.rest };
  }, [ms, seconds]);
  const start = await run(16.7, 1), slow = await run(42, 12), better = await run(16.7, 90);
  console.log(`        level ${start.level + 1} (${start.scale}x, ${start.splats / 1000}k), slow: ${slow.level + 1} (${slow.scale}x, ${slow.splats / 1000}k, every ${slow.rest}. turn), after: ${better.level + 1} (${better.scale}x, ${better.splats / 1000}k)`);
  must(slow.level > start.level + 2 && slow.scale < start.scale, 'quality drops by itself when frames get slow');
  must(better.level <= start.level && better.rest === 1, 'quality recovers by itself when frames are fast again');
  await server.close();
}

async function lost(browser) {
  const server = await startServer(), { page } = await openGame(browser, server, 'seed=live&quality=9', PHONE);
  await place(page, { mode: 'play', ahead: 20 });
  await settle(page, { draw: 1 });
  const state = await page.evaluate(async () => {
    const c = /** @type {any} */ (window).brushwild, lose = c.shared.renderer.getContext().getExtension('WEBGL_lose_context'), wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
    const old = c.shared.painter;
    lose.loseContext(); await wait(300); const paused = c.state.mode;
    lose.restoreContext(); await wait(700);
    return { paused, rebuilt: c.shared.painter !== old, x: c.state.player.x };
  });
  const { active } = await settle(page, { draw: 2 });
  must(state.paused === 'pause' && state.rebuilt && active > 50000, `after losing the graphics card the island is painted again (${Math.round(active / 1000)}k splats)`);
  await server.close();
}

async function speedTest(browser) {
  const server = await startServer(), { page, log } = await openGame(browser, server, 'seed=live&test=perf&quality=9', PHONE);
  await page.screenshot({ path: path.join(OUT, 'speed-test.png') });
  await page.evaluate(() => { document.querySelector('[data-seconds]').setAttribute('data-seconds', '14'); });
  await page.locator('[data-seconds]').first().tap();
  await page.waitForFunction(() => /** @type {any} */ (window).brushwild.shared.perfResult, null, { timeout: 40000 });
  await page.screenshot({ path: path.join(OUT, 'speed-test-result.png') });
  const { text } = await page.evaluate(() => /** @type {any} */ (window).brushwild.shared.perfResult);
  must(/fps/.test(text) && /Memory/.test(text) && /Resolution/.test(text) && !log.outside.length, 'the speed test runs, shows its result as text and sends nothing');
  await page.locator('#copy').tap();
  await server.close();
}

// Pausing in the instant after starting must give the mouse back. Then a reload, and leaving the island.
async function menus(browser) {
  const server = await startServer(), { page } = await openGame(browser, server, 'seed=live', COMPUTER);
  await page.locator('#start').click();
  const trapped = await page.evaluate(async () => {
    const c = /** @type {any} */ (window).brushwild; let n = 0, times = 0;
    document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) times++; });
    for (let i = 0; i < 12; i++) { c.setMode('play'); if (i % 2) await new Promise((r) => { setTimeout(r, i * 4); }); c.setMode('pause'); await new Promise((r) => { setTimeout(r, 200); }); if (document.pointerLockElement) { n++; document.exitPointerLock(); await new Promise((r) => { setTimeout(r, 100); }); } }
    return { n, times };
  });
  must(!trapped.n && trapped.times > 0, `the pause menu always gets the mouse back (captured ${trapped.times} times)`);
  await page.locator('#another').click();
  must(/seed=live/.test(page.url()) && /behind/.test(await page.locator('#another').textContent()), 'leaving an island you have begun asks once more');
  await page.reload();
  await page.waitForFunction(() => /** @type {any} */ (window).brushwild?.ready, null, { timeout: 60000 });
  await page.waitForFunction(() => !(/** @type {HTMLButtonElement} */ (document.querySelector('#start')).disabled));
  must(await page.locator('#start').textContent() === 'Keep going' && await page.locator('#elsewhere').isVisible(), 'after a reload the first screen offers to keep going');
  await page.locator('#elsewhere').click(); await page.locator('#elsewhere').click();
  await page.waitForFunction(() => !location.search.includes('seed=live') && /** @type {any} */ (window).brushwild?.ready, null, { timeout: 60000 });
  must(await page.evaluate(() => /** @type {any} */ (window).brushwild.state.awake !== true), 'a second tap leads to a new island');
  await server.close();
}
