// Pictures of staying alive: each thing in the hand, eating, drinking, cutting bait, a boar at the bait, the trail and the
// bars. Each moment is set up and played with the real rules, on a made-up clock, and only the last picture is drawn.
import path from 'node:path';
import { openGame, OUT, settle } from './game.mjs';

export const SCENES = ['coconuts', 'palm', 'holdcoconut', 'holdleather', 'holdmeat', 'holdbait', 'menu', 'mapmenu', 'picking', 'tall', 'crown', 'whack', 'falling', 'crack', 'open', 'scoop', 'sip', 'cutting', 'dropped', 'cup', 'drinking', 'drinkfull', 'thirsty', 'loot', 'coming', 'eating', 'trail', 'spent'];

const play = (page, scene) => page.evaluate(async (scene) => {
  const core = /** @type {any} */ (window).brushwild, { state } = core, { island } = core.shared.scene, p = state.player, things = core.get('things'), animals = core.get('animals'), input = core.get('input');
  const wait = () => new Promise((r) => { setTimeout(r); }), dt = 1000 / 60;
  let now = core.lastTime || 1000;
  core.drawing = false; core.halt(); core.now = () => core.lastTime;
  const run = async (seconds) => { for (let i = 0; i < seconds * 60; i++) { core.frame(now += dt); if (i % 30 === 0) await wait(); } };
  Object.assign(state.things, { lying: [], picked: {} }); state.hands.left = null; state.known = {}; core.shared.doing = null;
  state.awake = true; state.settings.practised = true; Object.assign(/** @type {any} */ (window).brushwild.state.settings.taught, { walk: true, knife: true, hand: true, thirst: true, hurt: true }); state.things.knife.taken = true; state.hands.right = 'knife';
  Object.assign(p, { health: 80, water: 70, vx: 0, vz: 0, dodge: null });
  const stand = (ahead, across, turn = 0, pitch = -0.1) => { const at = island.place(ahead, across * island.side); Object.assign(p, { x: at.x, z: at.z, y: island.floor(at.x, at.z), yaw: island.yaw - turn * island.side, pitch }); };
  // So far in front of the nearest palm with coconuts, looking at them.
  const palm = (far, pitch) => {
    const start = island.place(14, -3 * island.side), one = things.plants.filter((plant) => !plant.high).sort((a, b) => Math.hypot(a.x - start.x, a.z - start.z) - Math.hypot(b.x - start.x, b.z - start.z))[0], fruit = one.fruits[0], way = Math.atan2(island.start.x - one.x, island.start.z - one.z);
    p.x = one.x + Math.sin(way) * far; p.z = one.z + Math.cos(way) * far; p.y = island.floor(p.x, p.z); p.yaw = Math.atan2(p.x - fruit.x, p.z - fruit.z); p.pitch = pitch;
  };
  core.setMode('play'); core.emit('changed');
  stand(20, 3, 0.1);
  const hold = (kind, of) => { state.hands.left = { kind, of }; };
  const begin = async (action, seconds) => { input.press(action, core.lastTime); await run(seconds); };
  if (scene === 'coconuts') palm(15, 0.02);
  else if (scene === 'palm') palm(3.2, 0.02);
  else if (scene === 'menu' || scene === 'mapmenu') { stand(30, -9, 0.3); state.known.coconut = true; if (scene === 'menu') hold('food', 'coconut'); else hold('map', ''); await run(1); }
  else if (['tall', 'crown', 'whack', 'falling'].includes(scene)) {
    const start = island.place(14, 0), one = things.plants.filter((plant) => plant.high).sort((a, b) => Math.hypot(a.x - start.x, a.z - start.z) - Math.hypot(b.x - start.x, b.z - start.z))[0], way = Math.atan2(island.start.x - one.x, island.start.z - one.z), far = { tall: 26, crown: 6 }[scene] ?? 1.7;
    p.x = one.x + Math.sin(way) * far; p.z = one.z + Math.cos(way) * far; p.y = island.floor(p.x, p.z); p.yaw = way; p.pitch = { tall: 0.12, crown: 0.75 }[scene] ?? 0.02;
    if (far < 2) { await run(1); await begin('touch', scene === 'whack' ? 0.35 : 1.1); }
  } else if (scene === 'picking') { palm(1.5, -0.05); await run(0.3); await begin('touch', 0.29); }
  else if (scene === 'holdcoconut') { state.known.coconut = true; hold('food', 'coconut'); } else if (scene === 'holdleather') hold('leather', 'boar'); else if (scene === 'holdmeat') hold('meat', 'boar'); else if (scene === 'holdbait') hold('bait', 'coconut');
  else if (['crack', 'open', 'scoop', 'sip'].includes(scene)) { hold('food', 'coconut'); await run(1); await begin('use', { crack: 0.74, open: 0.98, scoop: 1.5, sip: 2.36 }[scene]); }
  else if (scene === 'cutting') { hold('food', 'coconut'); await run(1); await begin('bait', 0.84); }
  else if (scene === 'dropped') { stand(24, -6, 0.2, -0.62); for (const [kind, of] of [['food', 'coconut'], ['leather', 'boar'], ['meat', 'boar'], ['bait', 'coconut']]) { hold(kind, of); await begin('drop', 1); } p.x += Math.sin(p.yaw) * 0.9; p.z += Math.cos(p.yaw) * 0.9; }
  else if (['cup', 'drinking', 'drinkfull'].includes(scene)) {
    const { pond } = island; stand(20, 5); const way = Math.atan2(p.x - pond.x, p.z - pond.z);
    for (let far = pond.radius + 5; far > 4; far -= 0.1) { p.x = pond.x + Math.sin(way) * far; p.z = pond.z + Math.cos(way) * far; if (island.pondEdge(p.x, p.z) < 0.9) break; }
    p.y = island.floor(p.x, p.z); p.yaw = way; p.pitch = -0.35; p.water = 30; if (scene === 'drinkfull') hold('leather', 'boar');
    await run(0.3); await begin('touch', scene === 'cup' ? 1.06 : 1.5);
  } else if (scene === 'thirsty') { p.water = 4; p.health = 60; }
  else if (scene === 'loot') { stand(34, -13, 0.4); const me = { at: { x: p.x - Math.sin(p.yaw) * 2.6, z: p.z - Math.cos(p.yaw) * 2.6, yaw: 0 }, state: { kind: 'boar' } }; p.pitch = -0.4; core.emit('leaves', me); }
  else if (['coming', 'eating', 'trail', 'spent'].includes(scene)) {
    for (let i = 0; i < 400 && animals.list.some((me) => !me.rig); i++) { core.frame(now += 1); await wait(); }
    const me = animals.list[0], until = async (yes, most = 40) => { for (let t = 0; t < most && !yes(); t += 0.1) await run(0.1); };
    for (const one of animals.list) { delete one.state.lure; delete one.state.flee; delete one.state.trail; delete one.state.fled; }
    stand(27, -5, 0.15, -0.22);
    const ahead = (far) => ({ x: p.x - Math.sin(p.yaw) * far, z: p.z - Math.cos(p.yaw) * far }), put = (far) => { const at = animals.mover.spot(ahead(far).x, ahead(far).z); me.place(at.x, at.z, p.yaw + Math.PI); };
    if (scene === 'coming' || scene === 'eating') {
      const from = ahead(3.4); put(20);
      things.lay({ kind: 'bait', of: 'coconut' }, { ...from, y: island.floor(from.x, from.z) }, 0, { mine: true });
      await until(() => me.state.lure?.stage === (scene === 'coming' ? 'wary' : 'eat')); await run(scene === 'coming' ? 0.8 : 2.2);
    } else {
      put(3); me.state.health = 2.5; me.flee();
      await until(() => me.state.flee?.stage === 'spent', 30);
      if (scene === 'spent') { const { x, z } = me.at; p.x = x - Math.sin(me.state.flee.yaw) * 9; p.z = z - Math.cos(me.state.flee.yaw) * 9; p.y = island.floor(p.x, p.z); p.yaw = Math.atan2(p.x - x, p.z - z); p.pitch = -0.12; } else { p.yaw = Math.atan2(p.x - me.state.trail[12], p.z - me.state.trail[13]); p.pitch = -0.2; }
      await run(0.5);
    }
  }
  if (!core.shared.doing) await run(scene === 'coming' || scene.endsWith('menu') ? 0 : 1.4);
  await /** @type {any} */ (window).brushwildStill();
  return { held: state.hands.left?.kind ?? 'nothing', doing: core.shared.doing?.what, health: Math.round(p.health), water: Math.round(p.water), animals: animals.list.length };
}, scene);

// Draws the moment as it is. The land arrives without time moving on, then everything is drawn until the order of the
// splats is final.
export const still = (page) => page.evaluate(() => {
  /** @type {any} */ (window).brushwildStill = async () => {
    const core = /** @type {any} */ (window).brushwild, wait = (ms) => new Promise((r) => { setTimeout(r, ms); }), { frozen } = core; let now = core.lastTime;
    core.frozen = Infinity;
    for (let i = 0; i < 4000 && (i < 40 || core.get('world').pending || !core.get('scenery').ready && i < 120); i++) { core.frame(now += 1); if (i % 4 === 0) await wait(0); }
    core.drawing = true;
    for (let i = 0; i < 3; i++) { core.frame(now += 1); while (core.shared.sorting()) await wait(2); }
    core.frame(now += 1); core.frozen = frozen;
  };
});

export async function surviveShots(browser, server, { only, sizes, devices, query, say }) {
  const wanted = SCENES.filter((name) => !only || only.includes('survive') || only.includes(name));
  return Promise.all(sizes.map(async (size) => {
    const { page, log, context } = await openGame(browser, server, query, devices[size]);
    await page.evaluate((using) => /** @type {any} */ (window).brushwild.get('input').use(using), size === 'computer' ? 'keys' : 'touch');
    await settle(page, { draw: 0 }); await still(page);
    for (const scene of wanted) {
      const what = await play(page, scene), file = path.join(OUT, `survive-${size}-${scene}.png`);
      // The menu closes after 4 s, and the picture takes longer, so it opens at the very end.
      if (scene.endsWith('menu')) await page.evaluate(() => { const core = /** @type {any} */ (window).brushwild; core.drawing = false; core.frame(core.lastTime + 1); core.emit('hand'); core.frame(core.lastTime + 1); core.drawing = true; });
      await page.screenshot({ path: file, timeout: 90000, animations: 'disabled' });
      say(`${path.basename(file)}  holds ${what.held}, ${what.doing ?? 'does nothing'}, health ${what.health}, water ${what.water}`);
    }
    const wrong = log.problems();
    if (wrong.length) console.error(size, wrong);
    await context.close();
    return wrong.length > 0;
  }));
}
