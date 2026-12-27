// Presses every button on a phone with real taps. A browser sends an imitation of a mouse after each tap, and that must never
// bring up the buttons of a keyboard, or leave buttons beside an empty hand.
import { PHONE } from './browser.mjs';
import { openGame } from './game.mjs';

export async function taps(browser, server) {
  const { page, log, context } = await openGame(browser, server, 'seed=7&test=quest', PHONE), started = Date.now(), wait = (ms) => page.waitForTimeout(ms), wrong = [], seen = new Set(); let slow = 0;
  const facts = () => page.evaluate(() => {
    const c = /** @type {any} */ (window).brushwild, shown = (id) => { const e = document.getElementById(id); return !e.hidden && e.offsetParent !== null; };
    return { using: c.shared.using, shows: document.body.dataset.using, mode: c.state.mode, left: c.state.hands.left?.kind ?? null, raised: Boolean(c.shared.raised), menu: shown('held'), keys: [...document.querySelectorAll('#held kbd, #prompt kbd, #stay kbd')].filter((e) => /** @type {HTMLElement} */ (e).offsetParent !== null && e.textContent).map((e) => e.textContent) };
  });
  const check = async (what, want = {}) => {
    await wait(120); const now = await facts(); seen.add(what);
    if (now.using !== 'touch' || now.shows !== 'touch' || now.keys.length) wrong.push(`${what}: the game takes you for someone with ${now.using}, and shows the keys ${now.keys.join(' ') || 'none'}`);
    if (now.menu && !now.left) wrong.push(`${what}: buttons beside an empty hand`);
    for (const [name, value] of Object.entries(want)) if (now[name] !== value) wrong.push(`${what}: ${name} is ${now[name]} instead of ${value}`);
    if (wrong.length > 4) throw new Error(`taps on a phone:\n${[...new Set(wrong)].join('\n')}`);
  };
  // Safari sends the imitation to whatever is at that place by then: often the layer behind a button that just went away.
  const echo = (x, y) => page.evaluate(([x, y]) => { for (const type of ['mousemove', 'mousedown', 'mouseup']) document.elementFromPoint(x, y)?.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 })); }, [x, y]);
  const tap = async (id, want) => {
    const box = await page.locator(id).boundingBox();
    await page.locator(id).tap({ timeout: 5000 }).catch((e) => wrong.push(`${id} can't be tapped: ${String(e.message).split('\n')[0]}`)); await wait(60);
    if (box) await echo(box.x + box.width / 2, box.y + box.height / 2);
    await check(`tap on ${id}`, want);
  };
  const hand = async () => { // twice on what the left hand holds
    const at = await page.evaluate(() => { const c = /** @type {any} */ (window).brushwild, v = c.shared.leftHand.clone().project(c.shared.camera); return { x: (v.x + 1) / 2 * innerWidth, y: Math.min(innerHeight - 30, (1 - v.y) / 2 * innerHeight) }; });
    // Two taps too far apart are no double tap. On a busy computer that is the tester's fault, so then it taps again. The taps that count are measured in the page.
    await page.evaluate(() => { const w = /** @type {any} */ (window); if (!w.lifted) { w.lifted = []; addEventListener('touchend', (e) => w.lifted.push(e.timeStamp), true); } });
    for (let i = 0; ; i++) {
      await page.evaluate(() => { /** @type {any} */ (window).lifted.length = 0; });
      await page.touchscreen.tap(at.x, at.y); await wait(90); await page.touchscreen.tap(at.x, at.y);
      const [gap, twice] = await page.evaluate(() => { const w = /** @type {any} */ (window), [one, two] = w.lifted; return [Math.round(two - one), w.brushwild.tuning.input.touch.twice]; });
      if (gap >= twice && i < 5) { slow++; await wait(twice); continue; }
      await check(`double tap on the hand, ${gap < twice ? 'fast enough' : `${gap} ms apart`}`, { menu: true }); return;
    }
  };
  await page.evaluate(() => { const c = /** @type {any} */ (window).brushwild; c.state.settings.practised = true; const { quality } = c.shared; quality.levels = quality.levels.map((l) => ({ ...l, scale: 0.12 })); });
  await page.waitForFunction(() => !(/** @type {HTMLButtonElement} */ (document.querySelector('#start')).disabled));
  await tap('#start', { mode: 'play' }); await wait(2500);
  await tap('#ask'); await tap('#ask'); await tap('#mute'); await tap('#mute');
  await tap('#menu', { mode: 'pause' }); await tap('#relaxed'); await tap('#relaxed'); await tap('#bob'); await tap('#bob'); await tap('#resume', { mode: 'play' });
  const to = async (id, left) => { await page.evaluate(([id, left]) => { const c = /** @type {any} */ (window).brushwild; c.get('jump').to(id); for (const me of [...c.get('animals').list]) c.get('animals').remove(me); if (left) c.state.hands.left = left; }, [id, left]); await wait(900); };
  await to('totems'); await hand(); await tap('#use', { raised: true, menu: false }); await wait(700); await hand(); await tap('#use', { raised: false, menu: false }); await wait(700); await hand(); await tap('#drop', { menu: false }); await wait(1200); await check('a while after dropping the map', { left: null, menu: false });
  await tap('#prompt'); await wait(1300); await check('picked it up again', { left: 'map', menu: false });
  await to('totems', { kind: 'food', of: 'coconut' }); await hand(); await tap('#drop', { menu: false }); await wait(1200); await check('a while after dropping a coconut', { left: null, menu: false });
  await to('totems', { kind: 'food', of: 'coconut' }); await hand(); await tap('#bait'); await wait(3000); await check('made bait', { left: 'bait' }); await to('totems', { kind: 'food', of: 'coconut' }); await hand(); await tap('#use'); await wait(4000); await check('ate it', { menu: false });
  // At the door: leather can only be dropped from its menu, a finger held on the button copies the map, a short tap only starts it, and one tap cuts the letter.
  await to('copy'); await hand(); if (await page.locator('#use').isVisible()) wrong.push('leather offers more than to be dropped'); await tap('#drop', { menu: false }); await wait(1200); await to('copy');
  await tap('#prompt', { left: 'leather' }); await wait(400); await check('a short tap on the door', { left: 'leather' });
  { const box = await page.locator('#prompt').boundingBox(), finger = await context.newCDPSession(page), touchPoints = [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }]; await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints });
    for (let i = 0; i < 90 && (await facts()).left !== 'map'; i++) await wait(100); await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await check('a finger held on the button at the door', { left: 'map', raised: true, menu: false }); }
  await to('carve'); await tap('#prompt'); for (let i = 0; i < 120 && !await page.evaluate(() => /** @type {any} */ (window).brushwild.state.quest.open); i++) await wait(100);
  if (!await page.evaluate(() => /** @type {any} */ (window).brushwild.state.quest.open)) wrong.push('a tap at the door doesn’t cut the letter'); await check('the letter in the door', { left: 'map' }); await to('totems');
  await page.touchscreen.tap(300, 400); await check('an attack');
  // A real mouse or key still changes it, and a touch changes it back.
  await wait(1100); await page.keyboard.press('KeyW'); if ((await facts()).using !== 'keys') wrong.push('a real key changes nothing'); await tap('#ask'); await tap('#ask');
  await wait(1100); await page.mouse.click(300, 400); if ((await facts()).using !== 'keys') wrong.push('a real mouse changes nothing'); await page.touchscreen.tap(300, 400); await check('a touch after the mouse');
  // Each hint comes once and goes when you have done it, also on another island and after a reload.
  const hint = () => page.evaluate(() => { const say = document.getElementById('say'), arrow = document.getElementById('point'), at = arrow.getBoundingClientRect(); return { text: say.classList.contains('on') ? say.textContent : '', points: arrow.hidden ? null : { x: at.x, y: at.y }, told: Object.keys(/** @type {any} */ (window).brushwild.state.settings.taught).sort().join(' ') }; });
  const becomes = async (text, what) => { for (let i = 0; i < 60; i++) { if ((await hint()).text === text) return true; await wait(100); } wrong.push(`${what}: "${text}" never came, but "${(await hint()).text}"`); return false; };
  await page.evaluate(() => { const c = /** @type {any} */ (window).brushwild; c.get('jump').to('leather'); for (const me of [...c.get('animals').list]) c.get('animals').remove(me); Object.assign(c.state.player, { water: 44, health: 44 }); });
  await becomes('You’re getting thirsty. Drink at the pond.', 'thirst'); const { points: one } = await hint(); await page.evaluate(() => { /** @type {any} */ (window).brushwild.emit('did', { what: 'drink starts' }); });
  await becomes('You’re hurt. Only food heals you. Coconuts grow on palms.', 'wounds'); const { points: two } = await hint(); await page.evaluate(() => { /** @type {any} */ (window).brushwild.emit('did', { what: 'ate' }); });
  if (!one || !two || one.y <= two.y || one.x > 190 || two.x > 190) wrong.push(`the arrow points at ${JSON.stringify([one, two])}`);
  await becomes('', 'after eating'); const { told } = await hint(); if (told !== 'hand hurt knife thirst walk' && told !== 'hand hurt thirst walk') wrong.push(`told: ${told}`);
  await page.goto(page.url().replace('seed=7', 'seed=8')); await page.waitForFunction(() => /** @type {any} */ (window).brushwild?.ready && !(/** @type {HTMLButtonElement} */ (document.querySelector('#start')).disabled), null, { timeout: 60000 });
  await page.locator('#start').tap(); await page.evaluate(() => Object.assign(/** @type {any} */ (window).brushwild.state.player, { water: 40, health: 40 }));
  for (let i = 0; i < 30; i++) { const { text } = await hint(); if (text) { wrong.push(`on the next island it says again: ${text}`); break; } await wait(150); }
  await context.close();
  if (log.problems().length) wrong.push(...log.problems());
  if (wrong.length) throw new Error(`taps on a phone:\n${[...new Set(wrong)].join('\n')}`);
  console.log(`taps     ${((Date.now() - started) / 1000).toFixed(0).padStart(3)} s  ${seen.size} kinds of taps on a phone, each stays on touch, and no button is left beside an empty hand${slow ? `. ${slow} double taps came too slowly from this busy computer and were repeated` : ''}`);
}
