// Opens pages in the Chrome that is already installed. Never downloads a browser.
import { chromium } from 'playwright-core';

const CHROME = process.env.CHROME_PATH ?? '/usr/bin/google-chrome';

export const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };
export const PHONE_SIDE = { ...PHONE, viewport: { width: 844, height: 390 } };
export const COMPUTER = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };

export const launch = () => chromium.launch({
  executablePath: CHROME,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    '--enable-precise-memory-info', '--js-flags=--expose-gc'],
});

// How many pages may be open at once. The others wait. Too many drawing at the same time only slow each other down.
const turns = { most: Infinity, open: 0, waiting: /** @type {(() => void)[]} */ ([]) };
export const limitPages = (most) => { turns.most = most; };

// A page that also records its errors, its requests, and anything it asks for outside its own server.
export async function openPage(browser, url, options = COMPUTER, { pad = false, before } = {}) {
  if (turns.open >= turns.most) await new Promise((go) => { turns.waiting.push(() => go(null)); }); else turns.open++;
  const context = await browser.newContext(options), page = await context.newPage();
  context.on('close', () => { const next = turns.waiting.shift(); if (next) next(); else turns.open--; });
  const log = { errors: [], requests: [], outside: [], bytes: 0 };
  // What a page was still loading when it was left or reloaded isn't a mistake. Everything else that fails is.
  const own = new URL(url).origin, asked = new WeakMap(); let visit = 0, leaving = false;
  page.on('pageerror', (e) => log.errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); });
  page.on('request', (r) => {
    if (r.isNavigationRequest() && r.frame() === page.mainFrame()) { visit++; leaving = true; }
    asked.set(r, leaving ? -1 : visit); // while a page goes, its workers still ask for files
    log.requests.push(r.url());
    if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== own) log.outside.push(r.url());
  });
  page.on('framenavigated', (frame) => { if (frame === page.mainFrame()) leaving = false; });
  page.on('requestfailed', (r) => { if (r.failure()?.errorText !== 'net::ERR_ABORTED' || asked.get(r) === visit) log.errors.push(`failed: ${r.url()} ${r.failure()?.errorText}`); });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  cdp.on('Network.loadingFinished', (e) => { log.bytes += e.encodedDataLength; });
  if (pad) await page.addInitScript(fakePad);
  if (before) await before({ page, cdp, context });
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  return { page, cdp, context, log };
}

// Headless Chrome has no controller, so this stands in for one: window.pad.axes and window.pad.press(i, down).
function fakePad() {
  const pad = {
    id: 'Test pad (STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', timestamp: 0,
    axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
  };
  navigator.getGamepads = () => [pad, null, null, null];
  window.pad = {
    axes: pad.axes,
    press(i, down = true) { pad.buttons[i] = { pressed: down, touched: down, value: down ? 1 : 0 }; pad.timestamp = performance.now(); },
  };
}

// Real touch events: points is a list of [x, y] the finger passes through.
export async function swipe(cdp, points, stepMs = 12) {
  const at = ([x, y]) => [{ x, y, id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(points[0]) });
  for (const p of points.slice(1)) {
    await new Promise((r) => setTimeout(r, stepMs));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(p) });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
