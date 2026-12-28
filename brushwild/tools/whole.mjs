// A tester that plays the whole game, from waking up on the beach to the end: on five islands at the same time, without
// drawing and as fast as the computer can. It does what the ? says, with the presses a player has (tools/stay.mjs), is clumsy
// now and then, and the page is reloaded at random moments. Nothing of the quest may be lost by that.
// One more run stays in a real, drawn page and uses ?test=quest to go from one objective to the next, and another presses
// every button with real taps (tools/taps.mjs).
import { launch, PHONE } from './browser.mjs';
import { openGame, startServer } from './game.mjs';
import { player } from './stay.mjs';
import { taps } from './taps.mjs';

const SEEDS = ['whole 1', 'whole 2', 'whole 3', 'whole 4', 'whole 5'], SLICE = 6, LONGEST = 90; // minutes of game time

async function whole(browser, server, seed) {
  const game = await openGame(browser, server, `seed=${encodeURIComponent(seed)}`, PHONE), { page, log } = game, started = Date.now(), all = { reloads: 0, fallen: 0 }, times = [], trace = [];
  const fail = (text) => { throw new Error(`${seed}: ${text}\nThe last moments:\n${trace.join('\n')}`); };
  const ready = () => page.waitForFunction(() => /** @type {any} */ (window).brushwild?.ready, null, { timeout: 60000 });
  const start = async () => { await ready(); await page.evaluate(() => { /** @type {any} */ (window).brushwild.state.settings.practised = true; }); await page.evaluate(player, [`${server.url}/`, true, true]); };
  const facts = () => page.evaluate(() => /** @type {any} */ (window).brushwildBot.facts());
  await start();
  let last = await facts(), next = 40 + Math.random() * 100, since = 0;
  while (last.quest.id !== 'end') {
    const was = last;
    last = await page.evaluate((s) => /** @type {any} */ (window).brushwildBot.run(s), SLICE + Math.random());
    for (const [name, n] of Object.entries(last.count)) all[name] = (all[name] ?? 0) + n;
    trace.push(JSON.stringify({ ...last, count: undefined, quest: { ...last.quest, heard: undefined } }).slice(0, 700)); if (trace.length > 5) trace.shift();
    if (last.quest.id !== was.quest.id) { times.push(`${last.quest.id} ${(last.clock / 60).toFixed(0)}`); }
    if (last.quest.text !== was.quest.text) since = last.clock; // one more piece of meat, or one more part
    if (last.clock > LONGEST * 60) fail(`still at "${last.quest.text}" after ${LONGEST} minutes`);
    if (last.clock - since > 30 * 60) fail(`30 minutes at "${last.quest.text}"`);
    if (last.quest.id === 'end') break; // the card shows once, so not after a reload
    if (last.clock > next || last.fighting && Math.random() < 0.05 || last.room && Math.random() < 0.12 || last.doing && Math.random() < 0.15) {
      next = last.clock + 60 + Math.random() * 150; all.reloads++;
      const before = await facts();
      await page.reload(); await start();
      const after = await facts();
      if (before.health <= 0) continue; // it wakes on the beach
      for (const name of ['room', 'hand', 'knife', 'lying']) if (before[name] !== after[name]) fail(`${name} was ${before[name]} before a reload and ${after[name]} after it`);
      for (const name of ['id', 'text', 'state']) if (before.quest[name] !== after.quest[name]) fail(`the quest's ${name} was ${before.quest[name]} before a reload and ${after.quest[name]} after it`);
      if (Math.hypot(before.x - after.x, before.z - after.z) > 0.1) fail(`it stood at ${before.x}, ${before.z}, and after a reload at ${after.x}, ${after.z}`);
      last = { ...last, ...after };
    }
  }
  // The card, and the game goes on behind it.
  const card = page.locator('#ending'); if (!await card.isVisible()) fail('no card at the end');
  await page.locator('#stay').click(); if (await card.isVisible()) fail('the card stays');
  const { clock } = last; for (let i = 0; i < 6; i++) last = await page.evaluate(() => /** @type {any} */ (window).brushwildBot.run(8));
  if (last.clock < clock + 40 || last.quest.id !== 'end' || last.room) fail('it can’t go on playing after the end');
  if (log.problems().length || log.outside.length) fail([...log.problems(), ...log.outside].join('\n'));
  console.log(`${seed}  ${((Date.now() - started) / 1000).toFixed(0).padStart(3)} s  the whole game in ${(clock / 60).toFixed(0)} min: ${times.join(', ')}. ${all.fights} fights, ${all.beaten} won, ${all.fallen} deaths, ${all.reloads} reloads`);
  await game.context.close();
}

// From one objective to the next in a page that is really drawn.
async function jumps(browser, server) {
  const game = await openGame(browser, server, 'seed=7&test=quest', PHONE), { page, log } = game, started = Date.now(), seen = [];
  await page.waitForFunction(() => /** @type {any} */ (window).brushwild?.ready, null, { timeout: 60000 });
  await page.evaluate(() => { const c = /** @type {any} */ (window).brushwild; c.state.settings.practised = true; c.get('input').use('touch'); c.setMode('play'); });
  const ids = await page.evaluate(() => /** @type {any} */ (window).brushwild.get('jump').ids);
  for (const id of ids) {
    await page.locator('#jump select').selectOption(id);
    await page.waitForFunction((id) => { const c = /** @type {any} */ (window).brushwild; return c.get('quest').now.id === id; }, id, { timeout: 60000 }).catch(() => { throw new Error(`the jump to "${id}" doesn't lead there`); });
    if (id === 'end') { await page.locator('#ending').waitFor({ timeout: 90000 }); await page.locator('#stay').tap(); if (await page.locator('#ending').isVisible()) throw new Error('the card at the end stays'); }
    await page.locator('#ask').tap();
    const [shown, right] = await page.evaluate(() => { const goal = document.getElementById('goal'); return [goal.hidden ? null : goal.textContent, /** @type {any} */ (window).brushwild.get('quest').now.text]; });
    if (shown !== right) throw new Error(`at "${id}" the ? says "${shown}" instead of "${right}"`);
    await page.locator('#ask').tap(); seen.push(shown);
    const bare = await page.evaluate(() => { let n = 0; /** @type {any} */ (window).brushwild.shared.figures.traverse((one) => { if (one.visible && one.geometry && one.geometry.instanceCount === 0) n++; }); return n; });
    if (bare) throw new Error(`at "${id}" ${bare} things should be seen, but nothing of them is drawn`);
  }
  if (log.problems().length || log.outside.length) throw new Error([...log.problems(), ...log.outside].join('\n'));
  console.log(`drawn    ${((Date.now() - started) / 1000).toFixed(0).padStart(3)} s  went to all ${ids.length} objectives with ?test=quest, and the ? was right at each: ${seen.join(' | ')}`);
  await game.context.close();
}

export async function wholeGame({ seeds = SEEDS, drawn = true } = {}) {
  const server = await startServer(), browser = await launch(), results = await Promise.allSettled([...seeds.map((seed) => whole(browser, server, seed)), ...(drawn ? [jumps(browser, server), taps(browser, server)] : [])]);
  await browser.close(); await server.close();
  for (const r of results) if (r.status === 'rejected') console.error('FAILED ', r.reason?.message ?? r.reason);
  return results.every((r) => r.status === 'fulfilled');
}
