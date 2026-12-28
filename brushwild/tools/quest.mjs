// Pictures of the quest: the map, the totem, the temple from the door to the machine, and the ? at the top. Each moment is
// set up with ?test=quest and played with the real rules on a made-up clock. Only the last picture is drawn.
import { doorway } from './doorway.mjs';
import path from 'node:path';
import { openGame, OUT, settle } from './game.mjs';
import { still } from './survive.mjs';

export const QUEST = ['doorfar', 'door', 'doorlook', 'idea', 'scoring', 'map', 'mapwalk', 'totemfar', 'totem', 'engraving', 'lettered', 'etching', 'word', 'opening', 'entrance', 'look', 'step', 'hall', 'back', 'altar', 'laid', 'carving', 'meats', 'niches', 'stairs', 'upstairs', 'floor', 'floorback', 'wall', 'reading', 'carving2', 'floor2', 'floor2back', 'owl2', 'wall2', 'cables', 'cablesback', 'carving3', 'floor3', 'floor3back', 'owl3', 'wall3', 'screens', 'screensback', 'neonout', 'gaugeniche', 'gauge', 'gaugein', 'coilniche', 'coil', 'listen', 'machine', 'socket', 'running', 'ending', 'ask', 'asklong', 'doorway'];

const play = (page, scene) => page.evaluate(async (scene) => {
  const core = /** @type {any} */ (window).brushwild, { state, shared } = core, { inside, totems, island } = shared.scene, { spots } = inside, p = state.player, q = state.quest, input = core.get('input'), jump = core.get('jump'), dt = 1000 / 60;
  const wait = () => new Promise((r) => { setTimeout(r); }); let now = core.lastTime || 1000;
  core.drawing = false; core.halt(); core.now = () => core.lastTime;
  // After a jump the temple is built anew, by workers that don't follow the made-up clock.
  const built = async () => { while (!core.get('scenery').ready) { core.frame(now += 0.02); await wait(); } };
  const run = async (seconds) => { await built(); for (let i = 0; i < seconds * 60; i++) { core.frame(now += dt); if (i % 30 === 0) await wait(); } };
  const press = async (action, seconds) => { input.press(action, core.lastTime); await run(seconds); };
  // u, v: where you stand in the temple's own directions. to: what you look at, with its height above the floor.
  const stand = (room, u, v, to, high = 1.6) => { const at = inside.world(u, v), goal = inside.world(to[0], to[1]); Object.assign(p, { ...at, room, y: room ? inside.floorAt(room, at.x, at.z) : island.floor(at.x, at.z), vx: 0, vz: 0 }); p.yaw = Math.atan2(at.x - goal.x, at.z - goal.z); p.pitch = Math.atan2(high - 1.6, Math.hypot(at.x - goal.x, at.z - goal.z)); };
  state.settings.practised = true; Object.assign(/** @type {any} */ (window).brushwild.state.settings.taught, { walk: true, knife: true, hand: true, thirst: true, hurt: true }); for (const one of [...core.get('animals').list]) if (scene !== 'x') core.get('animals').remove(one);
  document.getElementById('ending').hidden = true; core.setMode('play'); input.hold('use', false);
  const floor = inside.byName.get('floor 1'), last = inside.byName.get(spots.machine.room), wall = spots.walls[0], from = (id) => jump.to(id), totem = totems[0], away = (d, side = 0) => { p.x = totem.x + totem.face.x * d + totem.across.x * side; p.z = totem.z + totem.face.z * d + totem.across.z * side; p.y = island.floor(p.x, p.z); p.yaw = Math.atan2(p.x - totem.x, p.z - totem.z); p.room = null; };
  if (scene === 'doorfar') { from('door'); const at = island.place(14, 0); Object.assign(p, { x: at.x, z: at.z, y: island.floor(at.x, at.z), yaw: Math.atan2(at.x, at.z), pitch: 0.12 }); await run(1); }
  else if (scene === 'door') { from('door'); stand(null, 0.8, 47, [0, 37], 2.4); await run(1); } else if (scene === 'doorlook' || scene === 'idea') { from('door'); stand(null, 0, 41.4, [0, 37], 1.6); await run(1); await press('touch', 0.5); if (scene === 'idea') { await press('touch', 0.8); for (let i = 0; i < 30 && !document.getElementById('say').classList.contains('on'); i++) await run(0.05); } }
  else if (scene === 'scoring') { from('copy'); await run(1); input.hold('touch', true); await press('touch', 2.3); }
  else if (scene === 'etching' || scene === 'word' || scene === 'opening') { from('carve'); await run(1); await press('touch', 0.6); while (shared.doing?.what === 'walk') await run(0.1); const until = { etching: 1.9, word: 3.05, opening: 4 }[scene]; await run(until); if (scene === 'opening') { stand(null, 0.7, 45.5, [0, 37], 2.6); await run(0.7); } }
  else if (scene === 'map' || scene === 'mapwalk') { from('totems'); const at = island.place(20, 3 * island.side); Object.assign(p, { x: at.x, z: at.z, y: island.floor(at.x, at.z), yaw: island.yaw, pitch: scene === 'map' ? -0.1 : -0.02 }); if (scene === 'mapwalk') q.letters = [1]; await run(1); await press('use', 1.5); }
  else if (scene === 'totemfar') { from('totems'); away(42, 9); p.pitch = 0.05; await run(1); } else if (scene === 'totem') { from('totems'); away(6.5, 1); p.pitch = 0.1; await run(1); }
  else if (scene === 'engraving' || scene === 'lettered') { from('totems'); away(1.9); p.pitch = 0.02; await run(1); await press('touch', scene === 'engraving' ? 1.7 : 3.1); }
  else if (scene === 'entrance') { from('altar'); stand(null, 1, 46, [0, 37], 3); await run(1); } else if (scene === 'look') { from('altar'); stand(null, 0.4, 41.5, [0, 30], 1.6); await run(1); }
  else if (scene === 'step') { from('altar'); stand('door', 0, 36, [0, 24], 1.5); await run(1); } else if (scene === 'hall') { from('altar'); stand('hall', 0.6, 31, [0, 18], 1.5); await run(1); }
  else if (scene === 'back') { from('altar'); stand('hall', -2.6, 19.2, [0.4, 36], 1.8); await run(1); } else if (scene === 'altar' || scene === 'laid') { from('altar'); await run(1); stand('hall', 0.3, 24.8, [0.2, 23.2], 0.6); await run(0.4); await press('touch', scene === 'laid' ? 2 : 0.9); }
  else if (scene === 'carving') { from('offer 1'); stand('hall', spots.baits[0].u, 25, [spots.baits[0].u, spots.baits[0].v], 1.1); await run(6); } else if (scene === 'meats') { from('offer 1'); q.given = [1]; await run(1); await press('touch', 1.6); }
  else if (scene === 'niches') { from('mend'); state.hands.left = null; q.niche = Object.keys(core.get('quest').book.parts); core.emit('changed'); stand('hall', -1.7, 20.4, [-3.4, 17], 1.4); await run(1); }
  else if (scene === 'stairs') { from('read 1'); await run(1); } else if (scene === 'upstairs') { from('read 1'); stand('stairs 1', 0, 8, [0, 17], 3.6); await run(1); }
  else if (scene === 'floor') { from('read 1'); stand('floor 1', 0.6, floor.v1 - 0.8, [0, floor.v0], 1.7); await run(1); } else if (scene === 'floorback') { from('read 1'); stand('floor 1', -3, floor.v0 + 2.4, [0.5, floor.v1], 1.6); await run(1); }
  else if (scene === 'wall') { from('read 1'); stand('floor 1', 0, wall.v + wall.face * 4.4, [0, wall.v], 2); await run(1); } else if (scene === 'reading') { from('read 1'); stand('floor 1', 0, wall.v + wall.face * 3.2, [0, wall.v], 2); await run(1); await press('touch', 0.5); }
  else if (scene === 'carving2') { from('offer 2'); const one = spots.baits[1]; stand(one.room, one.u - 0.4, one.v + one.face * 3, [one.u, one.v], 1.7); await run(6); }
  else if (scene === 'floor2' || scene === 'floor2back' || scene === 'owl2' || scene === 'wall2' || scene === 'cables' || scene === 'cablesback') {
    const room = inside.byName.get('floor 2'), { wall: _, ...one } = { wall: 0, ...spots.walls[1] }; from('read 2'); p.effect = null; if (scene === 'owl2') p.effect = { of: 'nightfig', word: 'Owl', sees: true, left: 80, lasts: 90 };
    if (scene === 'cables') stand('floor 2', 0.4, 22, [3.6, 32], 1.7); else if (scene === 'cablesback') stand('floor 2', 1.6, 26.5, [-7, 24.6], 1.4); else if (scene === 'wall2') stand('floor 2', 0, one.v + one.face * 4.4, [0, one.v], 2); else if (scene === 'floor2back') stand('floor 2', 2.6, one.v + one.face * 2.6, [-1.6, one.face > 0 ? room.v1 : room.v0], 1.6); else stand('floor 2', -1.2, one.face > 0 ? room.v1 - 0.9 : room.v0 + 0.9, [2, one.v], 1.6); await run(3);
  }
  else if (['floor3', 'floor3back', 'owl3', 'wall3', 'screens', 'screensback', 'neonout'].includes(scene)) {
    const { name, v0, v1 } = inside.byName.get('floor 3'); from('read 3'); p.effect = scene === 'owl3' ? { of: 'nightfig', word: 'Owl', sees: true, left: 80, lasts: 90 } : null;
    const [u, v, to, high] = /** @type {[number, number, number[], number]} */ (({ wall3: [0, v0 + 4.4, [0, v0], 2.1], screens: [3.4, v0 + 5.4, [-8, v0 + 5.6], 1.9], screensback: [-3.4, v0 + 3.4, [8, v0 + 7], 1.9], floor3back: [-2.4, v0 + 2.6, [2, v1], 1.8] })[scene] ?? [-5.4, v1 - 0.9, [0.4, v0], 1.9]); stand(name, u, v, to, high); await run(3);
    // The moment to look at: the tube burns, or it has just gone out.
    const tube = () => { const [one] = [...core.get('scenery').shells.get(name).children]; return one.material.uniforms.neon.value; }; for (let i = 0; i < 9000 && (scene === 'neonout' ? tube() > 0.05 : tube() < 1); i++) await run(1 / 30);
  }
  else if (scene === 'carving3') { from('offer 3'); const one = spots.baits[2]; stand(one.room, one.u - 0.4, one.v + one.face * 3, [one.u, one.v], 1.7); await run(6); }
  else if (scene === 'coilniche' || scene === 'coil' || scene === 'listen') { from('mend'); state.hands.left = null; q.niche = Object.keys(core.get('quest').book.parts); core.emit('changed'); const { u, v } = spots.niches[q.niche.indexOf('coil')]; stand('hall', u * 0.92, v + 1.6, [u, v], 1.3); await run(1); if (scene !== 'coilniche') await press('touch', 2.4); if (scene === 'listen') await press('use', 1.5); }
  else if (scene === 'gaugeniche' || scene === 'gauge') { from('mend'); state.hands.left = null; q.niche = Object.keys(core.get('quest').book.parts); core.emit('changed'); const { u, v } = spots.niches[q.niche.indexOf('gauge')]; stand('hall', u * 0.6, v + 2.4, [u, v], 1.3); await run(1); if (scene === 'gauge') await press('touch', 2.4); }
  else if (scene === 'gaugein') { from('mend'); q.sockets = Object.keys(core.get('quest').book.parts); q.niche = []; core.emit('changed'); stand(last.name, spots.sockets.u + 0.4, spots.sockets.v + spots.sockets.face * 1.9, [spots.sockets.u + 0.55, spots.sockets.v], 1.4); await run(1); }
  else if (scene === 'machine') { from('mend'); const side = spots.sockets.face; stand(last.name, 2.6, side > 0 ? last.v1 - 1.4 : last.v0 + 1.4, [-0.6, spots.machine.v], 1.3); await run(1); } else if (scene === 'socket') { from('mend'); await run(1); }
  else if (scene === 'running' || scene === 'ending') { from('mend'); q.sockets = Object.keys(core.get('quest').book.parts).slice(1); q.niche = []; await run(1); await press('touch', scene === 'running' ? 4 : 7); }
  else if (scene === 'ask') { from('totems'); await run(1); await press('ask', 0.4); } else if (scene === 'asklong') { from('offer 1'); q.seen = [1]; q.given = [1]; await run(1); await press('ask', 0.4); }
  await /** @type {any} */ (window).brushwildStill();
  if (shared.sheet && !shared.figures.children.some((one) => one.visible && !one.geometry.isInstancedBufferGeometry && one.geometry.index?.count > 1000)) throw new Error(`${scene}: the sheet in the hand isn't drawn`);
  return { holds: state.hands.left?.kind ?? 'nothing', does: shared.doing?.what ?? 'nothing', room: p.room ?? 'outside', says: core.get('quest').now.text, near: core.get('things').near?.label ?? '', splats: shared.spark.activeSplats };
}, scene);

export async function questShots(browser, server, { wanted, sizes, devices, query, say }) {
  // Many small pictures, so in a page of its own with few pixels.
  const walkThrough = async (size) => {
    const { page, log, context } = await openGame(browser, server, `${query}&test=quest`, { ...devices[size], deviceScaleFactor: 0.5 });
    await page.evaluate(() => /** @type {any} */ (window).brushwild.get('input').use('touch')); await settle(page, { draw: false });
    const leaps = await doorway(page, size, say); await context.close();
    return [...log.problems(), ...leaps];
  };
  const jobs = [], scenes = wanted.filter((name) => name !== 'doorway');
  if (scenes.length) jobs.push(...sizes.map(async (size) => {
    const { page, log, context } = await openGame(browser, server, `${query}&test=quest`, devices[size]);
    await page.evaluate((using) => /** @type {any} */ (window).brushwild.get('input').use(using), size === 'computer' ? 'keys' : 'touch');
    await page.addStyleTag({ content: '#jump { display: none !important; }' });
    await settle(page, { draw: false }); await still(page);
    for (const scene of scenes) {
      const what = await play(page, scene), file = path.join(OUT, `quest-${size}-${scene}.png`);
      await page.screenshot({ path: file, timeout: 90000 });
      say(`${path.basename(file)}  ${Math.round(what.splats / 1000)}k splats, ${what.room}, holds ${what.holds}, does ${what.does}, "${what.near}", "${what.says}"`);
    }
    const wrong = log.problems();
    if (wrong.length) console.error(size, wrong);
    await context.close();
    return wrong.length > 0;
  }));
  if (wanted.includes('doorway')) jobs.push(...sizes.map(async (size) => { const wrong = await walkThrough(size); if (wrong.length) console.error(size, wrong); return wrong.length > 0; }));
  return Promise.all(jobs);
}
