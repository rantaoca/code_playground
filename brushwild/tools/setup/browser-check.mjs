// The browser part of the setup check. Real checks for the game replace these as it grows.
import path from 'node:path';
import { spawn } from 'node:child_process';
import { startServer } from '../server.mjs';
import { launch, openPage, swipe, PHONE, COMPUTER } from '../browser.mjs';

const PAGE = '/tools/setup/page.html';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ready = (page) => page.waitForFunction(() => window.ready && window.seen.frames > 5, null, { timeout: 90000 });

// Starts a server and a browser, runs the check, and always closes both.
async function using(work, routes) {
  const server = await startServer({ routes });
  const browser = await launch();
  try { return await work(browser, server.url + PAGE, server.url); } finally { await browser.close(); await server.close(); }
}

function report(results) {
  for (const [name, ok, note] of results) console.log(`${ok ? 'works' : 'FAILED'}  ${name}${note === undefined ? '' : `: ${note}`}`);
  return results.every((r) => r[1]) ? 0 : 1;
}

export const shots = ({ OUT }) => using(async (browser, url) => {
  const results = [];
  for (const [name, size] of [['phone', PHONE], ['computer', COMPUTER]]) {
    const { page, log, context } = await openPage(browser, url, size);
    await ready(page);
    await sleep(1500);
    const file = path.join(OUT, `setup-${name}.png`);
    await page.screenshot({ path: file, timeout: 60000 });
    results.push([`screenshot ${name}`, log.errors.length === 0, `${file} ${log.errors.join(' ')}`]);
    await context.close();
  }
  return report(results);
});

export const bot = () => using(async (browser, url, base) => {
  const results = [];
  const { page, cdp, log } = await openPage(browser, url, PHONE, { pad: true });
  await ready(page);
  await swipe(cdp, [[200, 500], [230, 470], [260, 440], [290, 410]]);
  await page.keyboard.press('w');
  await page.evaluate(() => window.pad.press(0));
  await sleep(500);
  const sound = await page.evaluate(() => window.playSound());
  const child = await (await fetch(`${base}/program`)).text();
  const phone = await page.evaluate(() => window.seen);
  const desk = await openPage(browser, url, COMPUTER);
  await ready(desk.page);
  await desk.page.mouse.move(400, 400);
  await desk.page.mouse.click(420, 420);
  const mouse = await desk.page.evaluate(() => window.seen.mouse);
  results.push(['Spark splats', phone.splats > 0, phone.splats], ['WebAssembly', phone.wasm === 42], ['web worker', phone.worker === 42],
    ['browser storage', phone.storage === 'saved'], ['sound', sound.peak > 0.1, JSON.stringify(sound)], ['touch', phone.touch > 0, phone.touch],
    ['key', phone.key > 0], ['stand-in controller', phone.pad > 0], ['mouse', mouse > 0],
    ['program started by the server', child.trim() === 'child ok', child.trim()],
    ['no page errors', log.errors.length + desk.log.errors.length === 0, [...log.errors, ...desk.log.errors].join(' ')],
    ['nothing from outside', log.outside.length === 0, `${log.requests.length} requests`]);
  return report(results);
}, {
  '/program': (req, res) => {
    let out = '';
    const child = spawn(process.execPath, ['-e', 'console.log("child ok")']);
    child.stdout.on('data', (d) => { out += d; });
    child.on('exit', () => res.end(out));
  },
});

export const perf = () => using(async (browser, url) => {
  const start = Date.now();
  const { page, cdp, log } = await openPage(browser, url, PHONE, {
    before: async ({ cdp }) => {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: 4e6, uploadThroughput: 1e6 });
    },
  });
  await ready(page);
  const loadMs = Date.now() - start;
  await cdp.send('Performance.enable');
  const heap = await page.evaluate(() => { window.gc?.(); return performance.memory.usedJSHeapSize; });
  const { metrics } = await cdp.send('Performance.getMetrics');
  const script = metrics.find((m) => m.name === 'ScriptDuration')?.value;
  return report([
    ['processor slowed 4 times, network slowed to 4 MB/s', loadMs > 0, `ready after ${loadMs} ms`],
    ['memory', heap > 0, `${(heap / 1e6).toFixed(1)} MB of script heap`],
    ['main-thread time', script > 0, `${script?.toFixed(2)} s of script so far`],
    ['download size', log.bytes > 0, `${(log.bytes / 1e6).toFixed(2)} MB before compression`],
  ]);
});
