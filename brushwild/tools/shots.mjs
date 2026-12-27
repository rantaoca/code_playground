// Pictures of the places that matter, at three sizes, plus a check that nothing shimmers.
// --only card retakes screenshot.png, the picture on the home page.
// Options: --only island (everything without animals), --only animals, --only fight (or one of its moments, see
// fight.mjs), --only survive (or one of its scenes, see survive.mjs), --only quest (or one of its scenes, see quest.mjs), or names: start,pond,steady,zoo,hidden,holes,twenty,
// twentyback,around,moods,walk,run,moves   --size phone,side,computer   --seed 7   --quality 3
import path from 'node:path';
import { animalJobs, PLAIN } from './animals.mjs';
import { fightShots, MOMENTS } from './fight.mjs';
import { COMPUTER, launch, PHONE, PHONE_SIDE } from './browser.mjs';
import { openGame, OUT, place, settle, startServer } from './game.mjs';
import { ROOT } from './server.mjs';
import { difference } from './pictures.mjs';
import { QUEST, questShots } from './quest.mjs';
import { SCENES, surviveShots } from './survive.mjs';

const SIZES = { phone: PHONE, side: PHONE_SIDE, computer: COMPUTER };
// ahead and across are metres from where you wake, across towards the pond. temple is metres in front of the temple.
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
};

// Every view on an upright phone, and the ones that differ most at the other sizes.
const USUAL = { phone: Object.keys(VIEWS), side: ['title', 'start', 'pond'], computer: ['title', 'start', 'sea', 'inland'] };

export async function shots({ options }) {
  const only = options.only ? String(options.only).split(',') : null, sizes = options.size ? String(options.size).split(',') : Object.keys(SIZES);
  const query = `seed=${options.seed ?? 'shots'}&quality=${options.quality ?? 3}`;
  const server = await startServer(), browser = await launch(), started = Date.now();
  let bad = 0;
  if (only?.[0] === 'card') {
    try {
      const { page } = await openGame(browser, server, `seed=${options.seed ?? 'shots'}&quality=1`, { viewport: { width: 800, height: 500 }, deviceScaleFactor: 2, colorScheme: 'dark' });
      await place(page, VIEWS.title);
      await settle(page);
      await page.screenshot({ path: path.join(ROOT, 'screenshot.png'), timeout: 90000 });
    } finally { await browser.close(); await server.close(); }
    return 0;
  }
  const say = (text) => console.log(`${text}  ${((Date.now() - started) / 1000).toFixed(0)} s`), animals = [...Object.keys(PLAIN), 'zoo', 'hidden', 'holes'];
  if (only?.includes('animals')) only.push(...animals);
  if (only?.includes('island')) only.push('steady');
  const views = only?.includes('island') ? null : only?.filter((name) => VIEWS[name]);
  const fights = !only || only.some((name) => name === 'fight' || MOMENTS.includes(name));
  for (const name of only ?? []) if (!VIEWS[name] && name !== 'fight' && !MOMENTS.includes(name) && name !== 'survive' && !SCENES.includes(name) && name !== 'quest' && !QUEST.includes(name) && !animals.includes(name) && !['steady', 'island', 'animals'].includes(name)) throw new Error(`There is no picture called ${name}.`);
  try {
    const beasts = !only || only.some((name) => animals.includes(name)) ? animalJobs(browser, server, { only, sizes, devices: SIZES, query, say }) : [];
    if (fights) beasts.push(fightShots(browser, server, { only, sizes, devices: SIZES, query, say }).then((wrong) => wrong.some(Boolean)));
    if (!only || only.some((name) => name === 'survive' || SCENES.includes(name))) beasts.push(surviveShots(browser, server, { only, sizes, devices: SIZES, query, say }).then((wrong) => wrong.some(Boolean)));
    if (!only || only.some((name) => name === 'quest' || QUEST.includes(name))) beasts.push(questShots(browser, server, { only, sizes, devices: SIZES, query, say }).then((wrong) => wrong.some(Boolean)));
    await Promise.all((views && !views.length ? [] : sizes).map(async (size) => {
      const { page, log } = await openGame(browser, server, query, SIZES[size]);
      for (const name of views ?? USUAL[size]) {
        await place(page, VIEWS[name]);
        const { active } = await settle(page);
        await page.screenshot({ path: path.join(OUT, `${size}-${name}.png`), timeout: 90000 });
        say(`${size}-${name}.png  ${Math.round(active / 1000)}k splats`);
      }
      if (log.problems().length) { bad++; console.error(size, log.problems()); }
    }).concat(only && !only.includes('steady') ? [] : openGame(browser, server, query, PHONE).then(({ page }) => steady(page)), beasts.map((job) => job.then((wrong) => { if (wrong) bad++; }))));
  } finally { await browser.close(); await server.close(); }
  return bad ? 1 : 0;

  // The same view must give the same picture, and one small step may only change it a little.
  async function steady(page) {
    const take = async (name) => { await settle(page, { draw: 2 }); const file = path.join(OUT, `steady-${name}.png`); await page.screenshot({ path: file, timeout: 90000 }); return file; };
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
    if (same > 0.001 || step > 0.02) bad++;
  }
}
