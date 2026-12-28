// Checks the prompt box and the replay in a running page, with a stand-in for the tool: the real one is never started.
// Everything happens in copies of the folder, so your files are never touched. tests/prompt.test.mjs checks the server half.
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { startDev } from '../dev.mjs';
import { COMPUTER, launch } from './browser.mjs';
import { stage } from './fight.mjs';
import { openGame, OUT, place, settle, startServer } from './game.mjs';
import { ROOT } from './server.mjs';

const STANDIN = path.join(ROOT, 'tests/made/standin.mjs'), copies = [];
const must = (yes, text) => { if (!yes) throw new Error(text); console.log('ok     ', text); };
const begin = async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'brushwild-')); copies.push(root);
  for (const name of ['src', 'data', 'vendor', 'index.html', 'tuning.json']) cpSync(path.join(ROOT, name), path.join(root, name), { recursive: true });
  return { root, server: await startDev({ root, tool: [process.execPath, STANDIN] }), read: (file) => readFileSync(path.join(root, file), 'utf8'), heard: () => JSON.parse(readFileSync(path.join(root, '.undo/heard.json'), 'utf8')) };
};
// Only one page can hold the mouse, and losing it pauses the game. These pages share a browser, so none of them asks for it.
const visit = async (browser, server, query) => { const game = await openGame(browser, server, query, COMPUTER); await game.page.evaluate(() => { delete Element.prototype.requestPointerLock; }); return game; };
const box = (page) => page.evaluate(() => { const $ = (what) => document.querySelector(`#dev ${what}`); return { open: !document.querySelector('#dev').hidden, at: $('.at').textContent, log: $('.log').textContent, end: $('.end').hidden ? '' : $('.end').textContent, broke: $('pre').hidden ? '' : $('pre').textContent, words: $('textarea').value, line: document.querySelector('#dev-line').hidden ? '' : document.querySelector('#dev-line').textContent, mode: window.brushwild.state.mode }; });
// Types into the open box, sends it and waits until the tool is done and the game has taken in what it changed.
const send = async (page, words, { swaps = true } = {}) => {
  const swapped = swaps ? page.evaluate(() => new Promise((done) => { document.addEventListener('brushwild-swapped', () => done(1), { once: true }); })) : null;
  await page.locator('#dev textarea').fill(words); await page.keyboard.press('Enter');
  await page.waitForFunction((words) => { const { status } = window.brushwildDev; return status.words === words && status.end; }, words);
  await swapped;
};

// Names pick some of the parts: prompt again,looks
export async function prompt({ options = {} } = {}) {
  if (!existsSync(STANDIN)) throw new Error('the stand-in is missing');
  process.env.PATH = path.join(tmpdir(), 'nothing-here'); // so that no program can be started by its name
  const parts = { again, world, running, broken, looks, hidden }, names = options._?.flatMap((one) => one.split(',')) ?? Object.keys(parts);
  const browser = await launch(), results = await Promise.allSettled(names.map((name) => parts[name](browser)));
  await browser.close();
  for (const root of copies) rmSync(root, { recursive: true, force: true });
  for (const r of results) if (r.status === 'rejected') console.error('FAILED ', r.reason?.stack ?? r.reason);
  return results.every((r) => r.status === 'fulfilled') ? 0 : 1;
}

// A fight on a made-up clock: the same attack again, judged by other numbers and by other code.
async function again(browser) {
  const { server, root, read, heard } = await begin(), { page, log } = await visit(browser, server, 'seed=5&test=fight'), was = read('tuning.json');
  await settle(page, { draw: false });
  await stage(page, {});
  const first = await page.evaluate(async () => {
    const core = window.brushwild, me = window.foe, fights = core.get('fight'), dt = 1000 / 60, wait = () => new Promise((r) => { setTimeout(r); });
    core.halt(); core.drawing = false; core.now = () => core.lastTime;
    window.heard = []; core.on('fight', ({ name, detail }) => { if (['begin', 'end', 'wait'].includes(name)) return; window.heard.push([name, core.state.clock, name === 'judged' ? `${detail.did} ${detail.how} ${detail.ms}` : detail?.lands ?? null, me.at.x, me.at.z]); });
    window.tick = (yes, seconds = 60) => { for (let i = 0; i < seconds * 60; i++) { if (yes()) return true; core.frame(core.lastTime + dt + (i % 3 - 1) * 1.37); } return false; }; // pictures never come quite evenly
    for (let i = 0; i < 400 && !me.ready; i++) { core.frame(core.lastTime + dt); await wait(); }
    fights.begin(me);
    core.setMode('pause'); core.setMode('play'); // the tape begins here, since no key began this fight
    const input = core.get('input'), note = () => fights.now.note;
    window.tick(() => note()?.ask === 'parry' && note().warned);
    const n = note(), at = core.until(n.lands) - 150;
    window.tick(() => core.lastTime >= at);
    input.press('parry', at);
    core.get('input').turn(0.02, 0.01);
    window.tick(() => window.heard.some(([name, , what]) => name === 'judged' && /^parry/.test(what)));
    window.tick(() => false, 0.7);
    return { heard: window.heard.splice(0), clock: core.state.clock, health: core.state.player.health, tape: window.brushwildDev.tape.t, shots: window.brushwildDev.tape.shots.map(({ shot }) => [shot.took, shot.known.size]) };
  });
  const judged = (list) => list.filter(([name]) => name === 'judged').map(([, , what]) => what).join(', ');
  console.log(`        judged ${judged(first.heard)}. A copy of the state: ${Math.max(...first.shots.map(([, n]) => n))} objects, at most ${Math.max(...first.shots.map(([ms]) => ms)).toFixed(1)} ms`);
  must(/^parry normal -1(49|5[01])$/.test(judged(first.heard)), 'a parry 150 ms early is only a normal one');

  const replay = async (press = () => page.locator('[data-do=back]').click()) => {
    const going = page.evaluate(async () => { const core = window.brushwild, end = performance.now() + 8000; while (!window.brushwildDev.playing) { if (performance.now() > end) throw new Error(`no replay: ${core.state.mode}, tape of ${window.brushwildDev.tape.t} s, ${document.querySelector('#dev-line').textContent}`); if (core.state.mode !== 'play') core.frame(core.lastTime + 16.7); await new Promise((r) => { setTimeout(r, 5); }); } });
    await page.evaluate(() => { window.heard.length = 0; }); await press(); await going;
    return page.evaluate(() => { const { brushwild: core, brushwildDev: dev } = window; core.frame(core.lastTime + 5); const from = core.state.clock; window.tick(() => !dev.playing); return { heard: window.heard.splice(0), clock: core.state.clock, from, health: core.state.player.health, mode: core.state.mode }; });
  };
  // The same things at the same moments and places. alike leaves out what may differ.
  const same = (got, alike = (one) => one) => {
    const old = first.heard.filter(([, clock]) => clock > got.from).map(alike), now = got.heard.map(alike), k = old.findIndex((one, i) => JSON.stringify(one) !== JSON.stringify(now[i]));
    if (k >= 0 || old.length !== now.length || got.clock !== first.clock) console.log(`        ${old.length} and ${now.length} things, until ${first.clock} and ${got.clock}; the first other one: ${JSON.stringify(old[k])} and ${JSON.stringify(now[k])}`);
    return k < 0 && old.length === now.length && old.length > 3 && got.clock === first.clock;
  };
  const moves = ([name, clock, what, x, z]) => [name === 'judged' ? '' : name, clock, name === 'judged' ? '' : what, x, z];
  // A perfect parry has consequences of its own, so there only what comes before it can be the same.
  const until = (list) => list.slice(0, list.findIndex(([name]) => name === 'judged') + 1).map(moves);

  await page.keyboard.press('b');
  const plain = await replay(async () => {});
  must(same(plain) && plain.health === first.health, `B plays ${(first.clock - plain.from).toFixed(1)} seconds again, to the last digit`);
  await page.keyboard.press('t');
  const shown = await box(page);
  must(shown.open && shown.mode === 'prompt' && shown.at.startsWith('Pointing at: boar') && shown.at.includes('data/animals/boar.json'), 'T opens the box, pauses, and knows what you point at');
  await send(page, 'wider than now');
  const one = heard(), numbers = await page.evaluate(() => ({ file: window.brushwild.tuning.timing.parry.perfect, window: window.brushwild.get('fight').timing().parry.perfect }));
  must(numbers.file === 290 && Math.abs(numbers.window[0] + 0.203) < 1e-9 && /at: boar/.test(one.letter) && /in a fight with a boar/.test(one.letter) && /parry normal/.test(one.letter), 'the tool hears what you point at and what is going on, and the perfect parry gets wider');
  const wide = await replay(), before = until(first.heard.filter(([, clock]) => clock > wide.from));
  must(/^parry perfect -1(49|5[01])/.test(judged(wide.heard)) && before.length > 1 && JSON.stringify(until(wide.heard)) === JSON.stringify(before), 'the same attack comes at the same time, and the same parry is now perfect');

  await page.keyboard.press('u');
  await page.waitForFunction(() => window.brushwild.tuning.timing.parry.perfect === 130);
  must(read('tuning.json') === was, 'U puts the file back to the letter');
  // Back to the first tape: what was played since then went another way.
  await page.evaluate(() => { window.brushwildDev.goBack(); });
  const back = await replay(async () => {});
  must(/^parry normal/.test(judged(back.heard)), 'after that the same parry is a normal one again');

  // New code for the fight, the bones and you: everything the rules had in memory moves over.
  await page.keyboard.press('t');
  await send(page, 'rules');
  must(heard().args.includes('--resume'), 'a second prompt goes on with the same conversation');
  const fresh = await replay();
  must(JSON.stringify(until(fresh.heard)) === JSON.stringify(until(back.heard.filter(([, clock]) => clock > fresh.from))) && /^parry normal/.test(judged(fresh.heard)), 'the same attack comes at the same time in new code too');
  await page.keyboard.press('t');
  await send(page, 'boar');
  const slow = await replay(), tempo = await page.evaluate(() => window.brushwild.get('fight').now?.kind.fight.bpm);
  must(tempo === 60 && JSON.stringify(until(slow.heard)) === JSON.stringify(until(fresh.heard.filter(([, clock]) => clock > slow.from))), 'and with an animal that was made anew');

  // You take over.
  await page.evaluate(() => { window.brushwildDev.goBack(); });
  const taken = await page.evaluate(async () => { const { brushwild: core, brushwildDev: dev } = window; while (!dev.playing) await new Promise((r) => { setTimeout(r, 5); }); window.tick(() => false, 1); const during = dev.playing; core.get('input').press('dodge', core.lastTime, { x: 1, z: 0 }); core.frame(core.lastTime + 17); core.frame(core.lastTime + 17); return { during, after: dev.playing, dodges: Boolean(core.state.player.dodge) }; });
  must(taken.during && !taken.after && taken.dodges, 'any press takes over from the replay');

  // A tool that hangs.
  await page.keyboard.press('t');
  await page.locator('#dev textarea').fill('hang'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => /Thinking/.test(document.querySelector('#dev .log').textContent), null, { timeout: 8000 }).catch(async () => { throw new Error(`the box: ${JSON.stringify(await box(page))}`); });
  await page.locator('[data-do=stop]').click();
  await page.waitForFunction(() => /^Stopped\./.test(window.brushwildDev.status.end?.text));
  must((await box(page)).words === 'hang', 'Stop ends it, and your words come back');
  await page.locator('#dev textarea').fill('later'); await page.keyboard.press('Enter'); await page.locator('[data-do=close]').click();
  await page.waitForFunction(() => /^No file was changed\. T opens the box\.$/.test(document.querySelector('#dev-line').textContent));
  must(log.problems().length === 0, `no errors${log.problems().join('; ')}`);
  await server.close();
  return root;
}

// The whole island with its animals: walking, turning, dodging, eating. Afterwards every fact and every animal is where it was.
async function world(browser) {
  const { server } = await begin(), { page } = await visit(browser, server, 'seed=8');
  await place(page, { mode: 'play', ahead: 26, knife: true }); await settle(page, { draw: false });
  const got = await page.evaluate(async () => {
    const core = window.brushwild, dev = window.brushwildDev, { state } = core, key = (type, code) => dispatchEvent(new KeyboardEvent(type, { code })), wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
    core.drawing = false; core.now = () => core.lastTime;
    // The bait calls one of them, so the way it smells and comes is part of it.
    const round = (_, x) => (typeof x === 'number' ? Math.round(x * 1e9) / 1e9 : x); // the last digits depend on how long the page has been open
    const facts = () => JSON.stringify([{ ...state, settings: 0 }, core.get('animals').list.map(({ at, rig, want, left }) => [at, want, left, rig && [rig.x, rig.z, rig.yaw, [...rig.pose], rig.mood]])], round);
    const things = core.get('things'), plant = things.plants.filter((one) => !one.high).sort((a, b) => Math.hypot(a.x - state.player.x, a.z - state.player.z) - Math.hypot(b.x - state.player.x, b.z - state.player.z))[0];
    Object.assign(state.player, { x: plant.x + 0.6, z: plant.z, yaw: Math.PI / 2, pitch: -0.4 });
    // Workers make the animals near you in real time. One that wakes up far away in the middle of the run does so in the same picture again.
    for (let i = 0; i < 40 || core.get('animals').pending; i++) { if (i > 3000) throw new Error('the animals never came'); core.frame(core.lastTime + 16); await wait(5); }
    const says = [];
    let n = 0;
    const seconds = (s, each) => { for (let i = 0; i < s * 60; i++) { each?.(i); core.frame(core.lastTime + 14 + (n++ * 7) % 6); } };
    seconds(1); key('keydown', 'KeyE'); seconds(0.5); key('keyup', 'KeyE'); seconds(1.5); key('keydown', 'KeyF'); seconds(1); key('keyup', 'KeyF');
    key('keydown', 'KeyW'); seconds(1.2, () => core.get('input').turn(0.013, 0.002)); key('keydown', 'KeyD'); seconds(0.4); key('keydown', 'Space'); seconds(0.8); key('keyup', 'KeyD'); seconds(0.6, () => core.get('input').turn(-0.02, 0)); key('keyup', 'KeyW');
    core.get('input').press('attack', core.lastTime - 4); seconds(0.7);
    says.push(facts()); const end = state.clock;
    dev.goBack(); await wait(20); core.frame(core.lastTime + 5);
    const from = state.clock; let i = 0; while (dev.playing && i++ < 2000) core.frame(core.lastTime + 16.7);
    says.push(facts());
    const differs = [], compare = (a, b, at) => { if (a && b && typeof a === 'object' && typeof b === 'object') { for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) compare(a[key], b[key], `${at} ${key}`); } else if (a !== b) differs.push(`${at}: ${a}, again ${b}`); };
    compare(JSON.parse(says[0]), JSON.parse(says[1]), '');
    return { same: says[0] === says[1], end, from, now: state.clock, differs: [`${differs.length} differences`, ...differs.slice(0, 12)], animals: core.get('animals').list.length, left: state.hands.left, lying: state.things.lying.length };
  });
  if (!got.same) console.log(`        ${got.differs.join('\n        ')}`);
  console.log(`        ${got.animals} animals, in the left hand: ${got.left?.kind ?? 'nothing'}`);
  must(got.same && got.end === got.now && got.end - got.from > 4.5 && got.animals > 0, 'on the whole island, 5 seconds of play end in the same place, with every animal in the same pose');
  // Pointing: an animal in tall grass counts, not the grass before it.
  const names = await page.evaluate(() => {
    const core = window.brushwild, p = core.state.player, { camera, scene } = core.shared, look = (yaw, pitch) => { Object.assign(p, { yaw, pitch }); core.setMode('pause'); core.setMode('play'); core.frame(core.lastTime + 1); core.frame(core.lastTime + 1); camera.updateMatrixWorld(); return window.brushwildDev.pointed(); };
    const [me] = core.get('animals').list, found = {};
    me.place(p.x + 4, p.z, 0); core.frame(core.lastTime + 1);
    found.animal = look(Math.atan2(-4, 0), Math.atan2(0.5 * me.size - 1.6, 4)); me.place(p.x + 40, p.z + 40, 0);
    const { island } = scene, { temple } = island, at = temple.world(0, 45), yaw = Math.atan2(temple.front.x, temple.front.z);
    const stand = ({ x, z }) => { Object.assign(p, { x, z, y: island.floor(x, z) }); for (let i = 0; i < 60; i++) core.frame(core.lastTime + 16); }; // your eyes follow a moment later
    stand(at); found.sky = look(yaw, 1.2); found.temple = look(yaw, 0.15);
    stand(island.start); found.ground = look(yaw, -1.2); // where the ground is the shore's alone: closer to the temple the jungle mixes in
    return found;
  });
  console.log(`        pointing at: ${Object.entries(names).map(([what, one]) => `${what}: ${one?.name} [${one?.files}]`).join('; ')}`);
  must(/^boar/.test(names.animal.name) && names.sky.name === 'the sky' && names.temple.name === 'the temple' && names.ground.files[0] === 'data/zones/shore.json' && Object.values(names).every(({ files }) => files.every((file) => existsSync(path.join(ROOT, file)))), 'it knows an animal, the ground, the temple and the sky, and names files that exist');
  await server.close();
}

// The game goes on in its own loop while the tool works, and the replay keeps up with the real clock.
async function running(browser) {
  const { server, read } = await begin(), { page } = await visit(browser, server, 'seed=6&test=fight'), was = read('tuning.json');
  await settle(page, { draw: false }); await stage(page, {});
  await page.evaluate(async () => {
    const core = window.brushwild, me = window.foe; core.drawing = false;
    window.heard = []; core.on('fight', ({ name, detail }) => { if (['warn', 'land', 'judged'].includes(name)) window.heard.push(`${name} ${core.state.clock} ${detail.how ?? ''}`); });
    for (let i = 0; i < 400 && !me.ready; i++) { core.frame(core.lastTime + 16); await new Promise((r) => { setTimeout(r); }); }
    core.lastTime = core.lastDrawn = 0; core.run(); core.get('fight').begin(me, { gentle: true });
  });
  // It watches from before the words are sent: on a busy computer the change can be there before the next line of this check runs.
  await page.evaluate(() => { const core = window.brushwild, widths = window.widths = []; setInterval(() => { const [from] = core.get('fight').timing().parry.perfect; if (widths.at(-1) !== from) widths.push(from); }, 10); });
  await page.waitForFunction(() => window.widths.length === 1);
  await page.keyboard.press('t'); await page.locator('#dev textarea').fill('wider'); await page.keyboard.press('Enter'); await page.locator('[data-do=close]').click();
  const first = await page.evaluate(() => window.brushwild.state.clock); await page.waitForFunction((first) => window.widths.length > 1 && window.brushwild.state.clock > first, first);
  const seen = await page.evaluate((first) => ({ widths: window.widths, mode: window.brushwild.state.mode, went: window.brushwild.state.clock - first }), first);
  must(seen.mode === 'play' && seen.went > 0 && Math.abs(seen.widths[1] + 0.203) < 1e-9, 'the window changes while the game runs');
  must(/Changed tuning\.json/.test((await box(page)).line) || await page.waitForFunction(() => /Changed tuning/.test(document.querySelector('#dev-line').textContent)), 'and one line says so');
  await page.waitForFunction(() => window.heard.filter((one) => one.startsWith('judged')).length > 1 && window.brushwildDev.tape.t > 7, null, { timeout: 40000 });
  const { from, took, now, old } = await page.evaluate(async () => {
    const { brushwild: core, brushwildDev: dev } = window, old = window.heard.splice(0), wait = (ms) => new Promise((r) => { setTimeout(r, ms); }), end = core.state.clock;
    dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyB' })); // in here, so that not a picture lies between the two
    while (!dev.playing || core.state.clock >= end) await wait(1);
    const from = core.state.clock, began = performance.now(); while (dev.playing) await wait(5);
    return { from, took: (performance.now() - began) / 1000, now: window.heard.splice(0), old };
  });
  const clockOf = (one) => Number(one.split(' ')[1]), last = clockOf(now.at(-1)), expected = old.filter((one) => clockOf(one) > from && clockOf(one) <= last);
  console.log(`        ${took.toFixed(1)} s, ${now.length} things`);
  must(took > 4 && took < 7.5 && expected.length > 0 && JSON.stringify(now.slice(0, expected.length)) === JSON.stringify(expected), 'on the real clock, 5 seconds take 5 seconds and are the same');
  await page.keyboard.press('u'); await page.waitForFunction(() => window.brushwild.tuning.timing.parry.perfect === 130);
  must(read('tuning.json') === was, 'U works while you play');
  await server.close();
}

// Changes that break the code: the last working version stays, the box shows what went wrong, and Undo mends it.
async function broken(browser) {
  const { server, read } = await begin(), { page } = await visit(browser, server, 'seed=7&test=fight'), was = read('src/player/walk.js');
  await settle(page, { draw: false }); await place(page, { mode: 'play', ahead: 20 });
  for (const [word, error] of [['fails', /test failure/], ['broken', /Unexpected token|SyntaxError|walk\.js/]]) {
    await page.keyboard.press('t'); await send(page, word, { swaps: word === 'fails' });
    await page.waitForFunction(() => !document.querySelector('#dev pre').hidden);
    const now = await box(page), runs = await page.evaluate(() => { const c = window.brushwild; c.drawing = false; c.setMode('play'); const { clock } = c.state; for (let i = 0; i < 20; i++) c.frame(c.lastTime + 16.7); c.setMode('prompt'); return c.state.clock > clock && Boolean(c.get('player').step); });
    must(error.test(now.broke) && runs, `${word}: the box shows the error, and the game goes on with the last working version`);
    await page.locator('[data-do=undo]').click();
    await page.waitForFunction(() => document.querySelector('#oops').hidden && document.querySelector('#dev pre').hidden);
    must(read('src/player/walk.js') === was, `${word}: Undo mends it`);
    await page.keyboard.press('Escape');
    must((await box(page)).mode === 'pause', 'Escape leads to the pause menu');
    await page.locator('#resume').click();
  }
  // So broken that the page can't even start: undo still works, and brings you back to where you were.
  const at = await page.evaluate(() => window.brushwild.state.player.x);
  await page.keyboard.press('t'); await page.locator('#dev textarea').fill('starts'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => /didn’t start/.test(document.querySelector('#oops')?.textContent) && window.brushwildDev?.status, null, { timeout: 20000 });
  must(await page.evaluate(() => !window.brushwild), 'starts: the page says that the game didn’t start');
  await page.keyboard.press('t'); await page.keyboard.press('Escape'); await page.keyboard.press('u');
  await page.waitForFunction(() => window.brushwild?.ready, null, { timeout: 60000 });
  must(Math.abs(await page.evaluate(() => window.brushwild.state.player.x) - at) < 0.1, 'starts: U mends it, and you are where you were');
  await server.close();
}

// The box in light and dark, and what it takes from the keyboard.
async function looks(browser) {
  const { server, heard } = await begin(), { page } = await visit(browser, server, 'seed=5');
  await page.keyboard.press('t'); const title = await box(page); await page.locator('[data-do=close]').click();
  must(title.open && (await box(page)).mode === 'title', 'it opens on the first screen too, and leads back there');
  await place(page, { mode: 'play', ahead: 20, turn: 0.4 }); await settle(page);
  await page.keyboard.press('t');
  await page.locator('#dev textarea').pressSequentially('the wind BUT bigger, please');
  const typed = await box(page);
  must(typed.words === 'the wind BUT bigger, please' && typed.mode === 'prompt', 'letters that are keys of the game can be typed');
  await send(page, 'nothing. Make the parry a little easier to hit', { swaps: false });
  must(heard().picture && /\.undo\/screen\.jpg/.test(heard().letter) && readFileSync(path.join(heard().cwd, '.undo/screen.jpg')).length > 20000, 'a picture goes along');
  for (const scheme of /** @type {const} */ (['light', 'dark'])) {
    await page.emulateMedia({ colorScheme: scheme }); await page.screenshot({ path: path.join(OUT, `prompt-${scheme}.png`) });
    const small = await page.evaluate(() => [...document.querySelectorAll('#dev .card *, #dev-line')].filter((one) => one.textContent && parseFloat(getComputedStyle(one).fontSize) < 14).length);
    must(small === 0, `${scheme}: no text under 14 px`);
  }
  await page.locator('[data-do=close]').click();
  await page.keyboard.press('Control+b'); await page.keyboard.press('Shift+U');
  must((await box(page)).line === '' && !(await box(page)).open, 'keys with Ctrl or Shift are left alone');
  await page.keyboard.press('b'); await page.waitForFunction(() => window.brushwildDev.playing); await page.screenshot({ path: path.join(OUT, 'prompt-line.png') });
  must(/^Playing the last \d seconds again/.test((await box(page)).line), 'a line says that a replay runs');
  await server.close();
}

// The page as GitHub Pages serves it.
async function hidden(browser) {
  const server = await startServer(), { page, log } = await visit(browser, server, 'seed=5');
  await settle(page, { draw: false }); await place(page, { mode: 'play', ahead: 20 });
  for (const key of ['t', 'u', 'b']) await page.keyboard.press(key);
  const found = await page.evaluate(() => ({ box: Boolean(document.querySelector('#dev, #dev-line, [data-key]')), names: Object.keys(window).filter((name) => /brushwild(Dev|Inside)/.test(name)), mode: window.brushwild.state.mode, keep: 'keep' in window.brushwild.get('animals').list.concat({}).at(-1), html: document.documentElement.outerHTML }));
  must(!found.box && !found.names.length && found.mode === 'play' && !/dev-(page|client|prompt|events)/.test(found.html), 'the public page has no prompt box and no token');
  must(log.requests.length > 20 && !log.requests.some((url) => /\/dev/.test(new URL(url).pathname)), `none of its ${log.requests.length} requests goes to a prompt address`);
  const answers = await Promise.all(['/dev-prompt/send', '/dev-events', '/dev-page.js'].map(async (what) => (await fetch(server.url + what)).status));
  must(answers.every((code) => code === 404), 'and there is nothing at those addresses');
  await server.close();
}
