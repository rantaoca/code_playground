// Measures everything on the page while the tester plays the whole game: on an upright phone with a notch, on its side, and on a
// computer. No text under 14 px, no button under 44 px to press, nothing cut off, under the notch or in the corners where the
// phone's own bars are, and nothing you can press or read lying over anything else.
import { launch, COMPUTER, PHONE, PHONE_SIDE } from './browser.mjs';
import { openGame, startServer } from './game.mjs';
import { player } from './stay.mjs';

const SCREENS = { phone: [PHONE, { top: 47, bottom: 34, left: 0, right: 0 }], side: [PHONE_SIDE, { top: 0, bottom: 21, left: 47, right: 47 }], computer: [COMPUTER, { top: 0, bottom: 0, left: 0, right: 0 }] };
// Each of the three plays with another comfort setting on, so the whole game is known to work with all of them.
const EASE = { phone: 'sound off', side: 'relaxed timing', computer: 'reduced motion' };
const LONGEST = 45; // minutes of game time

// Runs in the page. Returns what is wrong, and everything it has measured.
const look = ([safe, touch]) => {
  const wrong = [], seen = [], W = innerWidth, H = innerHeight, small = { text: 1e9, button: 1e9 }, name = (one) => (one.id ? `#${one.id}` : `${one.parentElement?.id ? `#${one.parentElement.id} ` : ''}${one.tagName.toLowerCase()}`);
  const shown = (one) => one.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && getComputedStyle(one).opacity > 0.3;
  // The word after an answer goes by the real clock, and the tester plays minutes in a second.
  if (!/** @type {any} */ (window).brushwild.shared.foe) document.getElementById('word').classList.remove('on');
  // Measured where it will rest, not while it slides in.
  for (const motion of document.getAnimations()) if (motion.effect?.getTiming().iterations !== Infinity) try { motion.finish(); } catch { /* it has no end */ }
  for (const one of document.querySelectorAll('body *')) {
    if (one.closest('svg, #debug, #oops, #perf, #zoo, #jump, canvas') || !shown(one)) continue;
    const text = [...one.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()), press = one.matches('button, a, input, select'), box = one.getBoundingClientRect(); if (!box.width || !box.height || (!text && !press)) continue;
    const after = getComputedStyle(one, '::after'), wider = after.content !== 'none' && after.position === 'absolute' ? -parseFloat(after.left) || 0 : 0; // some buttons can be pressed a little beside what you see
    const words = text ? one.textContent.trim().slice(0, 40) : '';
    if (text) { const size = parseFloat(getComputedStyle(one).fontSize); small.text = Math.min(small.text, size); if (size < 14) wrong.push(`${name(one)} "${words}" is ${size} px`); if (!wider && one.scrollWidth > one.clientWidth + 1 && getComputedStyle(one).display !== 'inline') wrong.push(`${name(one)} "${words}" is cut off`); }
    const target = press && one.matches('input') ? one.closest('label')?.getBoundingClientRect() ?? box : box;
    if (press && touch) { const least = Math.min(target.width, target.height) + 2 * wider; small.button = Math.min(small.button, least); if (least < 43.5) wrong.push(`${name(one)} "${words}" is ${target.width.toFixed(0)} × ${target.height.toFixed(0)} px to press`); }
    const scrolls = one.closest('#pause, #title, #ending, #read'); // these can be moved
    if (!scrolls && (box.left < safe.left - 0.5 || box.top < safe.top - 0.5 || box.right > W - safe.right + 0.5 || box.bottom > H - safe.bottom + 0.5)) wrong.push(`${name(one)} "${words}" lies at ${box.left.toFixed(0)} to ${box.right.toFixed(0)}, ${box.top.toFixed(0)} to ${box.bottom.toFixed(0)}, outside the safe part of ${W} × ${H}`);
    if (!scrolls || one.closest('#read')) seen.push([one, box, words]);
  }
  for (let i = 0; i < seen.length; i++) for (let j = 0; j < i; j++) {
    const [a, p, s] = seen[i], [b, q, t] = seen[j]; if (a.contains(b) || b.contains(a) || a.closest('button') && a.closest('button') === b.closest('button')) continue;
    const wide = Math.min(p.right, q.right) - Math.max(p.left, q.left), high = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
    if (wide > 2 && high > 2) wrong.push(`${name(a)} "${s}" and ${name(b)} "${t}" lie over each other by ${wide.toFixed(0)} × ${high.toFixed(0)} px`);
  }
  return { wrong, small, shows: seen.map(([one, , words]) => `${name(one)} ${words}`) };
};

async function screen(browser, server, kind, options) {
  const [device, safe] = SCREENS[kind], { page, context, log } = await openGame(browser, server, 'seed=whole%201', { ...device, reducedMotion: EASE[kind] === 'reduced motion' ? 'reduce' : 'no-preference' }), started = Date.now(), wrong = new Map(), shown = new Set(), least = { text: 1e9, button: 1e9 };
  const touch = kind !== 'computer', session = await context.newCDPSession(page); if (touch) await session.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: safe.top, topMax: safe.top, bottom: safe.bottom, bottomMax: safe.bottom, left: safe.left, leftMax: safe.left, right: safe.right, rightMax: safe.right } });
  let step = 'title';
  const check = async () => { const now = await page.evaluate(look, [safe, touch]); for (const one of now.wrong) if (!wrong.has(one)) wrong.set(one, step); for (const one of now.shows) shown.add(one); least.text = Math.min(least.text, now.small.text); least.button = Math.min(least.button, now.small.button); };
  await page.waitForFunction(() => /** @type {any} */ (window).brushwild?.ready, null, { timeout: 60000 }); await check();
  await page.evaluate((ease) => { const c = /** @type {any} */ (window).brushwild; if (ease === 'sound off') c.state.settings.sound = false; if (ease === 'relaxed timing') c.state.settings.relaxed = true; c.emit('settings'); }, EASE[kind]);
  await page.evaluate((mode) => { const c = /** @type {any} */ (window).brushwild; c.get('input').use(mode); }, touch ? 'touch' : 'keys');
  await page.evaluate(player, [`${server.url}/`, true, true]); step = 'pause';
  await page.evaluate(() => /** @type {any} */ (window).brushwild.setMode('pause')); await check(); await page.evaluate(() => /** @type {any} */ (window).brushwild.setMode('play'));
  for (let clock = 0; clock < LONGEST * 60 && step !== 'end';) { const now = await page.evaluate(() => /** @type {any} */ (window).brushwildBot.run(1.3)); clock = now.clock; const fresh = step !== now.quest.id; step = now.quest.id; await check();
    // The two things that open: the ? at every new step of the quest, and the menu of the left hand.
    if (fresh) { await page.evaluate(() => { document.getElementById('ask').click(); /** @type {any} */ (window).brushwildBot.run(0.05); }); await check(); await page.evaluate(() => document.getElementById('ask').click()); }
    if (touch && await page.evaluate(() => { const c = /** @type {any} */ (window).brushwild; if (!c.state.hands.left || c.shared.foe || c.shared.doing) return false; c.emit('hand'); /** @type {any} */ (window).brushwildBot.run(0.05); return true; })) await check();
  }
  if (step !== 'end') throw new Error(`${kind}: the game didn't end within ${LONGEST} minutes`);
  if (log.problems().length || log.outside.length) throw new Error([...log.problems(), ...log.outside].join('\n'));
  console.log(`${`${kind}, ${EASE[kind]}`.padEnd(26)}${((Date.now() - started) / 1000).toFixed(0).padStart(4)} s  ${shown.size} texts and buttons, the smallest text ${least.text} px${touch ? `, the smallest button ${least.button.toFixed(0)} px` : ''}, ${wrong.size} problems`);
  if (options.list) console.log([...shown].join('\n'));
  for (const [text, at] of wrong) console.log(`  at "${at}": ${text}`);
  await context.close(); return wrong.size;
}

export async function sizes(options = {}) {
  const server = await startServer(), browser = await launch();
  try { const counts = await Promise.all(Object.keys(SCREENS).map((kind) => screen(browser, server, kind, options))); return !counts.some(Boolean); } catch (error) { console.error(error.message); return false; } finally { await browser.close(); await server.close(); }
}
