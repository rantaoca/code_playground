// Pictures of the places and moments that matter, at three sizes, plus checks that nothing shimmers, flickers or has holes.
// They go to .out/. Options:
//   --only   parts (island, animals, fight, survive, quest) or pictures by name, such as twenty,eating. See PARTS.
//            card alone retakes screenshot.png, the picture on the home page.
//   --size phone,side,computer   --seed 7   --quality 3
import path from 'node:path';
import { animalShots, PLAIN } from './animals.mjs';
import { fightShots, MOMENTS } from './fight.mjs';
import { COMPUTER, launch, limitPages, PHONE, PHONE_SIDE } from './browser.mjs';
import { openGame, OUT, place, settle, startServer } from './game.mjs';
import { ROOT } from './server.mjs';
import { difference } from './pictures.mjs';
import { QUEST, questShots } from './quest.mjs';
import { SCENES, surviveShots } from './survive.mjs';

const SIZES = { phone: PHONE, side: PHONE_SIDE, computer: COMPUTER };
// ahead and across are metres from where you wake, across towards the pond. temple is metres in front of the temple.
// spot names a place that lies somewhere else on every island: see place() in game.mjs.
export const VIEWS = {
  title: { mode: 'title' },
  start: { mode: 'play', knife: false },
  sea: { mode: 'play', turn: 2.6, pitch: -0.05, knife: true },
  along: { mode: 'play', turn: -1.35, knife: true },
  pond: { mode: 'play', ahead: 14, across: 6, turn: 0.1, pitch: -0.08, knife: true },
  inland: { mode: 'play', ahead: 22, across: -4, turn: 0.05, knife: true },
  grass: { mode: 'play', ahead: 46, across: -9, turn: 0.4, pitch: -0.1, knife: true },
  temple: { mode: 'play', temple: 66, across: 6, pitch: 0.16, knife: true },
  door: { mode: 'play', temple: 47, pitch: 0.05, knife: true },
  tide: { mode: 'play', spot: 'tide pool', pitch: -0.28, knife: true },
  cliff: { mode: 'play', spot: 'foot of a cliff', pitch: 0.08, knife: true },
  meadowpond: { mode: 'play', spot: 'meadow pond', pitch: -0.05, knife: true },
  trail: { mode: 'play', spot: 'meadow trail', pitch: -0.05, knife: true },
  jungle: { mode: 'play', spot: 'jungle path', knife: true },
  jungleedge: { mode: 'play', spot: 'edge of the jungle', knife: true },
  clearing: { mode: 'play', spot: 'jungle clearing', pitch: 0.06, knife: true },
  stream: { mode: 'play', spot: 'jungle stream', pitch: -0.1, knife: true },
  falls: { mode: 'play', spot: 'falls', pitch: 0.05, knife: true },
  owl: { mode: 'play', spot: 'gloom', knife: true, owl: true },
  gloom: { mode: 'play', spot: 'gloom', knife: true, owl: false },
  ...(process.env.ALSO === 'marsh' ? {
    marshedge: { mode: 'play', spot: 'edge of the marsh', knife: true },
    marshtree: { mode: 'play', spot: 'marsh tree', pitch: 0.06, knife: true },
    marshbank: { mode: 'play', spot: 'marsh bank', pitch: -0.06, knife: true },
    marshpool: { mode: 'play', spot: 'marsh pool', pitch: -0.08, knife: true },
    marshmud: { mode: 'play', spot: 'marsh mud', pitch: -0.1, knife: true },
    marshreeds: { mode: 'play', spot: 'marsh reeds', knife: true },
    marshbeds: { mode: 'play', spot: 'marsh beds', knife: true },
    marshtotem: { mode: 'play', spot: 'marsh totem', pitch: 0.12, knife: true },
    marshisland: { mode: 'play', spot: 'marsh island', pitch: 0.1, knife: true },
    marshhome: { mode: 'play', spot: 'marsh home', pitch: 0.04, knife: true },
  } : {}),
};

// Every view on an upright phone, and the ones that differ most at the other sizes.
const USUAL = { phone: Object.keys(VIEWS), side: ['title', 'start', 'pond'], computer: ['title', 'start', 'sea', 'inland', 'tide'] };

const ANIMALS = [...Object.keys(PLAIN), 'zoo', 'hidden', 'holes'];
// Each part and the pictures in it. A part can be asked for as a whole, and all of them together run one after the other.
const PARTS = {
  island: { names: [...Object.keys(VIEWS), 'steady'], run: islandShots },
  animals: { names: ANIMALS, run: animalShots },
  fight: { names: MOMENTS, run: fightShots },
  survive: { names: SCENES, run: surviveShots },
  quest: { names: QUEST, run: questShots },
};

export async function shots({ options }) {
  const asked = options.only ? String(options.only).split(',') : Object.keys(PARTS), sizes = options.size ? String(options.size).split(',') : Object.keys(SIZES);
  const query = `seed=${options.seed ?? 'shots'}&quality=${options.quality ?? 3}`, known = Object.values(PARTS).flatMap(({ names }) => names);
  for (const name of asked) if (!PARTS[name] && !known.includes(name) && name !== 'card') throw new Error(`There is no picture called ${name}.`);
  const server = await startServer(), browser = await launch(), started = Date.now();
  const say = (text) => console.log(`${text}  ${((Date.now() - started) / 1000).toFixed(0)} s`);
  let good = true;
  limitPages(4); // as many as this computer has processors
  try {
    if (asked.includes('card')) await card(browser, server, options);
    for (const [part, { names, run }] of Object.entries(PARTS)) {
      const whole = asked.includes(part), wanted = names.filter((name) => whole || asked.includes(name));
      if (!wanted.length) continue;
      const wrong = await run(browser, server, { wanted, whole, sizes, devices: SIZES, query, say });
      if (wrong.some(Boolean)) { good = false; console.error(`Something is wrong in ${part}.`); }
    }
  } finally { await browser.close(); await server.close(); }
  return good ? 0 : 1;
}

async function card(browser, server, { seed = 'shots' }) {
  const { page, context } = await openGame(browser, server, `seed=${seed}&quality=1`, { viewport: { width: 800, height: 500 }, deviceScaleFactor: 2, colorScheme: 'dark' });
  await place(page, VIEWS.title); await settle(page);
  await page.screenshot({ path: path.join(ROOT, 'screenshot.png'), timeout: 90000 });
  await context.close();
}

function islandShots(browser, server, { wanted, whole, sizes, query, say }) {
  const jobs = sizes.map(async (size) => {
    const names = whole ? USUAL[size] : wanted.filter((name) => VIEWS[name]);
    if (!names.length) return false;
    const { page, log, context } = await openGame(browser, server, query, SIZES[size]);
    for (const name of names) {
      await place(page, VIEWS[name]);
      const { active } = await settle(page);
      await page.screenshot({ path: path.join(OUT, `${size}-${name}.png`), timeout: 90000 });
      say(`${size}-${name}.png  ${Math.round(active / 1000)}k splats`);
    }
    await context.close();
    if (log.problems().length) console.error(size, log.problems());
    return log.problems().length > 0;
  });
  if (wanted.includes('steady')) jobs.push(steady(browser, server, query));
  return Promise.all(jobs);
}

// The same view must give the same picture, and one small step may only change it a little.
async function steady(browser, server, query) {
  const { page, context } = await openGame(browser, server, query, PHONE), take = async (name) => { await settle(page); const file = path.join(OUT, `steady-${name}.png`); await page.screenshot({ path: file, timeout: 90000 }); return file; };
  const view = { ...VIEWS.inland };
  await page.evaluate(() => { const core = /** @type {any} */ (window).brushwild, animals = core.get('animals'); core.shared.stillness = true; for (const one of [...animals.list]) animals.remove(one); }); // no wind and no animals, so only the camera moves
  // Only the painting. Hints and buttons come and go by the clock, not by the game's own time.
  await page.addStyleTag({ content: 'body > :not(canvas) { visibility: hidden !important; } body > :not(canvas) * { visibility: hidden !important; }' });
  await place(page, view);
  const a = await take('a'), b = await take('b');
  await place(page, { ...view, ahead: view.ahead + 0.02 });
  const c = await take('c');
  const same = difference(a, b), step = difference(a, c, { threshold: 0.1, diffFile: path.join(OUT, 'steady-diff.png') });
  console.log(`standing still changes ${(same * 100).toFixed(2)}% of the picture, a step of 2 cm ${(step * 100).toFixed(2)}%`);
  await context.close();
  return same > 0.001 || step > 0.02;
}
