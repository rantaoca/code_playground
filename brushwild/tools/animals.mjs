// Pictures of the animals for `shots`: all of them side by side, every face, how they move, and whether their skin has holes.
// They come from ?test=zoo, which can hold animals still in any pose (pose() in src/ui/zoo.js).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { openGame, OUT, settle } from './game.mjs';

const WIDE = { viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 1 }, SIDE = Math.PI / 2;
// Rows of animals on a plain background, seen from one side. Each has { seed, yaw, ... }, see pose().
const rows = (list, { columns, gap = 2.05, tall = 1.65, zoom = 1, ...view }) => {
  const lines = Math.ceil(list.length / columns), lens = 0.35, far = Math.max((columns * gap + 0.6) / 1.73, (lines * tall + 0.5) / 1.15) * zoom / 0.33;
  return { list: list.map((one, i) => ({ right: ((columns - 1) / 2 - i % columns) * gap, up: (lines - 1 - Math.floor(i / columns)) * tall, ...one })), view: { far, lens, yaw: 0, pitch: 0.0001, aim: [-0.22, (lines - 1) * tall / 2 + 0.68, 0], ...view } };
};
const seeds = (n) => Array.from({ length: n }, (_, i) => i + 1);
const strip = (speed, stride, seed) => Array.from({ length: 12 }, (_, i) => ({ seed, size: 1, yaw: SIDE, speed, at: 1.5 + i * stride / 12 }));
const attack = { hit: 0.95, strike: 0.13, after: 0.75 };

export const PLAIN = {
  // Every seed different, and clearly the same kind of animal, from every side.
  twenty: () => rows(seeds(20).map((seed) => ({ seed, yaw: 0.9 })), { columns: 5, gap: 2.2, tall: 2.05 }),
  twentyback: () => rows(seeds(20).map((seed) => ({ seed, yaw: 2.5 })), { columns: 5, gap: 2.2, tall: 2.05 }),
  around: () => rows([0, 0.8, SIDE, 2.4, Math.PI, -0.8].map((yaw) => ({ seed: 7, size: 1.1, yaw })), { columns: 3 }),
  moods: () => rows([0.55, 0.05].flatMap((yaw) => ['calm', 'alert', 'angry', 'stunned', 'friendly'].map((mood) => ({ seed: 11, size: 1, yaw, mood, play: mood === 'stunned' ? 'stunned' : undefined }))), { columns: 5, gap: 1.75, tall: 1.6, pitch: 0.3 }),
  walk: () => rows(strip(1.05, 0.95, 7), { columns: 4 }),
  run: () => rows(strip(6.4, 0.42, 7), { columns: 4 }),
  moves: () => rows([
    ...[0.4, 0.8, 0.9, 0.96, 1.3].map((played) => ({ play: 'swipe', how: attack, mood: 'angry', played })), ...[0.5, 1.2, 1.9, 2.2, 2.4].map((played) => ({ play: 'charge', how: { hit: 2.25, strike: 0.95, after: 0.7 }, mood: 'angry', played })),
    ...[['parried', 0.12], ['parried', 0.4], ['hurt', 0.12], ['stunned', 1], ['beaten', 2]].map(([play, played]) => ({ play, played, mood: 'angry' })),
  ].map((one) => ({ seed: 3, size: 1, yaw: 0.95, at: 3, ...one })), { columns: 5, gap: 2.15 }),
  // The boar's later attacks, and the pose that opens each pattern.
  tricks: () => rows([
    ...[0.4, 0.9, 0.96, 1.3].map((played) => ({ play: 'hook', how: attack, played })), ...[0.4, 0.9, 1.1, 1.3].map((played) => ({ play: 'stomp', how: { hit: 1.3, strike: 0.43, after: 0.8 }, played })),
    ...[['sway', 0.15], ['sway', 0.34], ['stamp', 0.14], ['stamp', 0.25], ['prance', 0.26], ['prance', 0.38], ['prance', 0.8], ['brace', 0.6]].map(([play, played]) => ({ play, played })),
  ].map((one) => ({ seed: 3, size: 1, yaw: 0.95, at: 3, mood: 'angry', ...one })), { columns: 4, gap: 2.15 }),
  // Deer: twelve different ones with their antlers, what they do all day and how they get away, and how they fight.
  deer: () => rows(seeds(12).map((seed) => ({ kind: 'deer', seed, yaw: seed % 2 ? 0.85 : 2.3 })), { columns: 4, gap: 2.5, tall: 2.45, zoom: 1.1, aim: [-0.2, 3.5, 0] }),
  deerways: () => rows([...strip(8.8, 0.62, 7).filter((_, i) => i % 3 === 0), ...[['notice', 0.6], ['notice', 1.2], ['eat', 1.4], ['drink', 1.2], ['sleep', 2]].map(([play, played]) => ({ play, played, mood: play === 'notice' ? 'alert' : 'calm', at: 3 })),
    ...[['sweep', 0.8], ['sweep', 0.93], ['hook', 0.8], ['kick', 0.85], ['kick', 0.95], ['leap', 1.05]].map(([play, played]) => ({ play, played, mood: 'angry', at: 3, how: play === 'leap' ? { hit: 1.4, strike: 0.67, after: 0.6 } : attack })), ...[['brace', 0.6], ['sway', 0.34], ['prance', 0.4], ['stamp', 0.25], ['yield', 1.2]].map(([play, played]) => ({ play, played, mood: 'angry', at: 3 })),
  ].map((one) => ({ kind: 'deer', seed: 7, size: 1, yaw: 0.95, ...one })), { columns: 5, gap: 2.5, tall: 2.3, zoom: 1.04, aim: [0, 4.4, 0] }),
  // Panthers: twelve different ones, what they do all day, and how they stalk and fight.
  panthers: () => rows(seeds(12).map((seed) => ({ kind: 'panther', seed, yaw: seed % 2 ? 0.85 : 2.4 })), { columns: 4, gap: 2.6, tall: 1.75, zoom: 1.05, aim: [-0.1, 2.5, 0] }),
  pantherways: () => rows([...strip(7.4, 0.62, 7).filter((_, i) => i % 3 === 0), { speed: 1.5, at: 2, play: 'stalk', played: 1.4 }, ...[['notice', 0.4], ['eat', 0.7], ['sleep', 3], ['stretch', 1.4], ['scent', 0.8]].map(([play, played]) => ({ play, played, mood: 'calm', at: 3 })),
    ...[['paw', 0.8], ['paw', 0.9], ['rake', 0.8], ['rake', 0.9], ['slam', 0.72], ['slam', 0.92], ['pounce', 1.3], ['pounce', 1.6], ['pounce', 2]].map(([play, played]) => ({ play, played, mood: 'angry', at: 3, how: play === 'pounce' ? { hit: 2, strike: 0.6, after: 0.6 } : attack })), ...[['brace', 0.6], ['sway', 0.3], ['crouch', 0.6], ['bristle', 0.4], ['yield', 1.2], ['beaten', 1.6]].map(([play, played]) => ({ play, played, mood: 'angry', at: 3 })),
  ].map((one) => ({ kind: 'panther', seed: 7, size: 1, yaw: 0.95, ...one })), { columns: 5, gap: 2.4, tall: 1.75, zoom: 1.02, aim: [0, 4.1, 0] }),
  // Giant toads: twelve different ones, what they do all day and how they get away, and how they fight.
  toads: () => rows(seeds(12).map((seed) => ({ kind: 'toad', seed, yaw: seed % 2 ? 0.85 : 2.4 })), { columns: 4, gap: 2.5, tall: 1.75, zoom: 1.05, pitch: 0.12, aim: [-0.1, 2.5, 0] }),
  toadways: () => rows([...[0.15, 0.4, 0.65, 0.9].map((at) => ({ speed: 4.4, at: 1 + at })), ...[['croak', 0.7], ['notice', 0.25], ['eat', 0.6], ['dive', 0.4], ['scent', 0.6], ['swell', 1.6]].map(([play, played]) => ({ play, played, mood: play === 'notice' ? 'alert' : play === 'swell' ? 'angry' : 'calm', at: 3 })),
    ...[['brace', 0.6], ['puffup', 0.7], ['bounce', 0.3], ['peep', 0.6], ['stare', 0.6]].map(([play, played]) => ({ play, played, mood: 'angry', at: 3 })), ...[['tongue', 0.9], ['tongue', 0.95], ['gulp', 0.8], ['slam', 0.6], ['slam', 0.97]].map(([play, played]) => ({ play, played, mood: 'angry', at: 3, how: attack })),
  ].map((one) => ({ kind: 'toad', seed: 7, size: 1, yaw: 0.95, ...one })), { columns: 5, gap: 2.5, tall: 1.85, zoom: 1.04, pitch: 0.1, aim: [0, 3.5, 0] }),
  // Cranes: twelve different ones, how they take off, fly and land, and what they do all day and in a fight.
  cranes: () => rows(seeds(12).map((seed) => ({ kind: 'crane', seed, yaw: seed % 2 ? 0.85 : 2.4 })), { columns: 4, gap: 2.2, tall: 2.35, zoom: 1.02, aim: [-0.1, 3.3, 0] }),
  craneflight: () => rows([...[0.24, 0.42, 0.6, 0.8].map((played) => ({ play: 'takeoff', played, air: Math.max(0, played - 0.35) * 0.9 })), ...[0.1, 0.25, 0.4, 0.55].map((more) => ({ play: 'fly', played: 1, at: 1 + more, air: 1.2 })), ...[[0.05, 0.8], [0.35, 0.35], [0.6, 0.12], [0.9, 0]].map(([played, air]) => ({ play: 'land', played, air }))].map((one) => ({ kind: 'crane', seed: 7, size: 1, yaw: 0.95, ...one })), { columns: 4, gap: 2.6, tall: 2.9, zoom: 1.02, aim: [0, 4.2, 0] }),
  craneways: () => rows([...[0.15, 0.55].map((at) => ({ speed: 1, at: 1 + at })), { speed: 5.6, at: 1.3 }, ...[['still', 1.2], ['preen', 1], ['sleep', 2], ['notice', 0.35], ['call', 0.5]].map(([play, played]) => ({ play, played, mood: play === 'sleep' ? 'asleep' : undefined, at: 3 })), ...['brace', 'poise', 'tall', 'spread', 'coil'].map((play) => ({ play, played: 0.7, mood: 'angry', at: 3 })),
    ...[['jab', 0.8], ['jab', 0.95], ['jab2', 0.8], ['jab2', 0.95], ['spear', 0.95], ['wingbeat', 0.8], ['wingbeat', 0.98], ['parried', 0.12], ['stunned', 1], ['beaten', 2]].map(([play, played]) => ({ play, played, mood: 'angry', at: 3, how: attack })),
  ].map((one) => ({ kind: 'crane', seed: 7, size: 1, yaw: 0.95, ...one })), { columns: 6, gap: 2.2, tall: 2.25, zoom: 1.02, aim: [0, 4.4, 0] }),
  // Sea turtles: twelve different ones, how they crawl and swim, and into the shell and out again.
  turtles: () => rows(seeds(12).map((seed) => ({ kind: 'turtle', seed, yaw: seed % 2 ? 0.85 : 2.4 })), { columns: 4, gap: 2.6, tall: 1.6, zoom: 1.1, pitch: 0.3, aim: [-0.15, 2, 0] }),
  turtleways: () => rows([...strip(0.33, 1.19, 7).slice(0, 8), ...strip(1.7, 1.33, 5).filter((_, i) => i % 3 === 0).map((one) => ({ ...one, play: 'swim', mood: 'calm' })),
    ...[['eat', 1.05], ['hide', 0.12], ['hide', 1], ['peek', 1.2]].map(([play, played]) => ({ play, played, seed: 13, size: 1, yaw: 0.6, at: 3 }))].map((one) => ({ kind: 'turtle', ...one })), { columns: 4, tall: 1.05, pitch: 0.14, aim: [-0.1, 1.9, 0] }),
};

// Poses animals and takes the picture.
const take = async (page, name, { list, view }) => {
  await page.evaluate(([list, view]) => /** @type {any} */ (window).brushwild.get('zoo').pose(list, view), [list, view]);
  // Without the island there is nothing to load or sort.
  if (view.plain === false) await settle(page); else await page.evaluate(() => { const core = /** @type {any} */ (window).brushwild; core.halt(); core.drawing = true; core.frame(core.lastTime + 16.7); core.frame(core.lastTime + 16.7); });
  const file = path.join(OUT, `${name}.png`);
  await page.screenshot({ path: file, timeout: 90000 });
  return file;
};

const open = (browser, server, query, device) => openGame(browser, server, `${query}&test=zoo`, device);

// Paints the inside of the skin magenta wherever no outside covers it, and counts how much of that shows.
async function holes(page, say) {
  await page.evaluate(() => {
    const core = /** @type {any} */ (window).brushwild, path = 'src/look/shaders/skin.frag.glsl', swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`the skin shader has changed: ${a}`); return s.replace(a, b); };
    let s = core.files[path];
    s = swap(s, 'if (D < 0.0 || B >= 0.0) discard;', 'if (D < 0.0) discard; inside = B >= 0.0;');
    s = swap(s, 't = -2.0 * C / (B - sqrt(D));', 't = -2.0 * C / (inside ? B + sqrt(D) : B - sqrt(D));');
    s = swap(s, 'float t, off = 0.0;', 'float t, off = 0.0; bool inside = false;');
    s = swap(s, '  // The rim of a disc lies', '  if (inside) result = vec4(1.0, 0.0, 1.0, 1.0);\n  // The rim of a disc lies');
    core.files[path] = s.replace(/gl_FragDepth = (.*);/, 'gl_FragDepth = inside ? 0.99999 : $1;');
  });
  let most = 0;
  for (const [how, pose] of [['standing', {}], ['running', { speed: 6, at: 1.33 }]]) for (const yaw of [0, 1, 2.6, -0.7]) {
    const { data } = PNG.sync.read(readFileSync(await take(page, `holes-${how}-${yaw}`, rows(seeds(12).map((seed) => ({ seed, size: 1.2, yaw, ...pose })), { columns: 4, gap: 2.2, tall: 1.7 }))));
    let count = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] > 170 && data[i + 1] < 110 && data[i + 2] > 170) count++;
    most = Math.max(most, count);
  }
  say(`holes in the skin of 12 boars: ${most} of 1,500,000 pixels at most`);
  return most > 60;
}

// Each job is a page of its own, so they all run at the same time. Returns for each whether something is wrong.
export const animalShots = (browser, server, { wanted: list, whole, sizes, devices, query, say }) => {
  const wanted = (name) => list.includes(name), jobs = [], names = Object.keys(PLAIN).filter(wanted);
  const run = (job, device, work) => jobs.push(open(browser, server, query, device).then(async ({ page, log, context }) => { const bad = await work(page); await context.close(); if (log.problems().length) { console.error(job, log.problems()); return true; } return Boolean(bad); }));
  if (sizes.includes('computer')) for (let i = 0; i < names.length; i += 4) run('animals', WIDE, async (page) => { for (const name of names.slice(i, i + 4)) { await take(page, name, PLAIN[name]()); say(`${name}.png`); } });
  if (wanted('holes')) run('holes', WIDE, (page) => holes(page, say));
  if (wanted('zoo') || wanted('hidden')) for (const size of sizes) run(size, devices[size], async (page) => {
    if (wanted('zoo')) { await settle(page); await page.screenshot({ path: path.join(OUT, `${size}-zoo.png`), timeout: 90000 }); say(`${size}-zoo.png`); }
    if (!wanted('hidden') || (size === 'side' && whole)) return;
    // In tall grass, some of it in front of the boar and some behind.
    await page.evaluate(() => /** @type {any} */ (window).brushwild.get('zoo').move(46, -9));
    await take(page, `${size}-hidden`, { list: [{ seed: 7, size: 1.2, yaw: 0.6 }, { seed: 6, size: 0.9, yaw: -0.7, ahead: -3, right: -1.3 }], view: { plain: false, yaw: 0.3, far: 4.6, pitch: 0.2 } });
    say(`${size}-hidden.png`);
  });
  return Promise.all(jobs);
};
