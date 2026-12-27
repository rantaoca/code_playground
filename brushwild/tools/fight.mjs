// Pictures of a fight in tall grass, at the moments that must be readable: the wind-up, the warning, the strike, the
// perfect parry, the burst, the charge, the perfect dodge, the opening, a hit, the stun and giving up. With the smallest and largest boar.
import path from 'node:path';
import { openGame, OUT, settle } from './game.mjs';

export const MOMENTS = ['windup', 'warning', 'unseen', 'strike', 'parried', 'burst', 'charge', 'dodged', 'missed', 'opening', 'swing', 'hit', 'stun', 'yield', 'beaten', 'learnparry', 'learndodge', 'learnattack'];

// Finds the tallest grass near the start and stands you and one animal in it.
export const stage = (page, { size = 1, seed = 5, far = 3.4, knife = true }) => page.evaluate(async ({ size, seed, far, knife }) => {
  const core = /** @type {any} */ (window).brushwild, { island } = core.shared.scene, animals = core.get('animals'), p = core.state.player;
  for (const one of [...animals.list]) animals.remove(one);
  const at = island.place(46, -9 * island.side), yaw = island.yaw - 0.4 * island.side;
  Object.assign(p, { x: at.x, z: at.z, y: island.floor(at.x, at.z), yaw, pitch: -0.12, vx: 0, vz: 0, dodge: null });
  core.state.awake = true; core.state.settings.practised = true; Object.assign(/** @type {any} */ (window).brushwild.state.settings.taught, { walk: true, knife: true, hand: true, thirst: true, hurt: true }); core.setMode('play');
  core.state.things.knife.taken = knife; core.state.hands.right = knife ? 'knife' : null;
  const x = at.x - Math.sin(yaw) * far, z = at.z - Math.cos(yaw) * far;
  const me = animals.add({ id: 'foe', kind: 'boar', seed, size, x, z, yaw: yaw + Math.PI, home: { x, z }, roam: 5, doing: 'stand', left: 9, behave: false });
  /** @type {any} */ (window).foe = me;
}, { size, seed, far, knife });

// Runs the fight without drawing until something is true, then stops. The answers are pressed at their exact moments.
export const playTo = (page, moment) => page.evaluate(async (moment) => {
  const core = /** @type {any} */ (window).brushwild, fights = core.get('fight'), me = /** @type {any} */ (window).foe, p = core.state.player, input = core.get('input'), dt = 1000 / 60;
  let now = core.lastTime;
  const wait = () => new Promise((r) => { setTimeout(r); });
  core.drawing = false; core.halt();
  core.now = () => core.lastTime; // the clock here is made up
  for (let i = 0; i < 400 && !me.ready; i++) { core.frame(now += dt); await wait(); }
  const heard = [], off = core.on('fight', ({ name, detail }) => heard.push({ name, detail, clock: core.state.clock }));
  fights.begin(me, { practice: moment.startsWith('learn') });
  let last = null;
  const run = (yes, each) => { for (let i = 0; i < 60 * 90; i++) { if (yes()) return; each?.(); core.frame(now += dt); } throw new Error(`never got to ${moment}, phase ${fights.now?.phase}: ${heard.map((h) => `${h.clock.toFixed(2)} ${h.name} ${h.detail?.how ?? ''} ${h.detail?.ms ?? ''}`).join(', ').slice(0, 900)}`); };
  const f = () => fights.now, note = () => f()?.note, clock = () => core.state.clock, done = new Set();
  // Answers what comes, off by this many milliseconds.
  const answer = (asks, off) => { const n = note(); if (n && n.ask === asks && !done.has(n) && core.until(n.lands) + off <= now) { done.add(n); input.press(asks, core.until(n.lands) + off, asks === 'dodge' ? { x: 1, z: 0 } : null); } };
  const good = () => { answer('parry', -20); answer('dodge', -30); };
  const heardOf = (name, yes = (_) => true) => () => heard.some((h) => h.name === name && yes(h.detail) && clock() - h.clock > last);
  last = 0;
  if (moment === 'windup') run(() => note()?.ask === 'parry' && clock() > note().winds + 0.42 * (note().lands - note().winds));
  else if (moment === 'warning') run(() => note()?.ask === 'parry' && clock() > note().warns + 0.55 * (note().lands - note().warns));
  else if (moment === 'unseen') { // the same, but you look the other way
    run(() => note()?.ask === 'parry' && clock() > note().warns + 0.55 * (note().lands - note().warns));
    p.yaw += 1.9; core.frame(now += dt);
  } else if (moment === 'strike') run(() => note()?.ask === 'parry' && clock() > note().lands - 0.03);
  else if (moment === 'parried') { last = -1; run(heardOf('judged', (d) => d.how === 'perfect' && d.did === 'parry'), good); for (let i = 0; i < 9; i++) core.frame(now += dt); }
  else if (moment.startsWith('learn')) {
    // The practice stands still until the right thing is pressed.
    const press = () => { const { waiting } = f(); if (waiting) input.press(waiting.ask, now, waiting.ask === 'dodge' ? { x: 1, z: 0 } : null); };
    if (moment === 'learnattack') { last = 0.75; run(heardOf('open'), press); } else run(() => f().waiting?.ask === moment.slice(5), () => { if (f().waiting?.ask !== moment.slice(5)) press(); });
    for (let i = 0; i < 20; i++) core.frame(now += dt);
  } else if (moment === 'burst') run(() => note()?.ask === 'dodge' && clock() > note().warns + 0.5 * (note().lands - note().warns), good);
  else if (moment === 'charge') run(() => note()?.ask === 'dodge' && clock() > note().lands - 0.16, good);
  else if (moment === 'dodged') { last = 0.13; run(heardOf('judged', (d) => d.how === 'perfect' && d.did === 'dodge'), good); }
  else if (moment === 'missed') { last = 0.06; run(heardOf('wound')); }
  else if (moment === 'opening') { last = 0.75; run(heardOf('open'), good); }
  else if (moment === 'swing' || moment === 'hit') {
    last = 0.5; run(heardOf('open'), good);
    run(() => f().far < 2.2 + 0.4 * me.size, () => { input.z = 1; p.vz += 0; const k = 0.05, d = f().far; p.x += (me.at.x - p.x) / d * k; p.z += (me.at.z - p.z) / d * k; });
    input.press('attack', now);
    if (moment === 'swing') { run(() => p.attack && p.attack.t > 0.1); } else { last = 0.05; run(heardOf('hit')); }
  } else if (moment === 'stun') { last = 0.7; run(heardOf('stun'), good); }
  else if (moment === 'yield' || moment === 'beaten') {
    last = 0.5; run(heardOf('open'), good);
    me.state.health = 1.5;
    run(() => f().far < 2.2 + 0.4 * me.size, () => { const k = 0.05, d = f().far; p.x += (me.at.x - p.x) / d * k; p.z += (me.at.z - p.z) / d * k; });
    input.press('attack', now);
    last = 1.1; run(heardOf('yield'));
    if (moment === 'beaten') { me.state.health = 0; f().foe.play('beaten'); f().enter('beaten'); run(() => me.state.lies > 0.4); }
  }
  off();
  // Some frames without moving on, so that land and grass arrive, then draw until the order of the splats is final.
  const { spark } = core.shared, soft = core.state.mode;
  core.drawing = true;
  const frozen = core.frozen; core.frozen = Infinity; core.past.n ||= 1;
  for (let i = 0; i < 3; i++) { core.frame(now += 1); while (core.shared.sorting()) await new Promise((r) => { setTimeout(r, 2); }); }
  core.frame(now += 1);
  core.frozen = frozen;
  return { mode: soft, phase: f()?.phase, far: f()?.far?.toFixed(2), health: p.health, foe: me.state.health, balance: me.state.balance, splats: spark.activeSplats };
}, moment);

export async function fightShots(browser, server, { only, sizes, devices, query, say }) {
  const wanted = MOMENTS.filter((m) => !only || only.includes('fight') || only.includes(m));
  const jobs = [];
  for (const size of sizes.filter((s) => s !== 'computer' || only)) for (const boar of [0.7, 1.5]) jobs.push((async () => {
    let bad = 0;
    const { page, log, context } = await openGame(browser, server, `${query}&test=fight`, devices[size]);
    await page.evaluate((using) => /** @type {any} */ (window).brushwild.get('input').use(using), size === 'computer' ? 'keys' : 'touch');
    for (const moment of wanted) {
      await stage(page, { size: boar });
      await settle(page, { draw: 0 });
      const what = await playTo(page, moment), file = path.join(OUT, `fight-${size}-${boar < 1 ? 'small' : 'large'}-${moment}.png`);
      await page.screenshot({ path: file, timeout: 90000 });
      say(`${path.basename(file)}  ${what.phase ?? 'over'}, ${what.far ?? '-'} m, you ${Math.round(what.health)}, it ${what.foe?.toFixed(1)}`);
      await page.evaluate(() => { const core = /** @type {any} */ (window).brushwild, f = core.get('fight').now; if (f) { f.end('stopped'); core.setMode('play'); core.frame(core.lastTime + 17); } Object.assign(core.state.player, { health: 100, attack: null, guard: null, stagger: 0 }); });
    }
    if (log.problems().length) { bad++; console.error(size, log.problems()); }
    await context.close();
    return bad;
  })());
  return Promise.all(jobs);
}
