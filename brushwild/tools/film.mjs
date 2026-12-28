// Films: small pictures one after another on a sheet, to see how things move and what a whole game looks like.
//   film drink,eat --every 0.15   moments of the game, played with the real rules on a made-up clock. See SCENES.
//   film play --minutes 8 --every 6   the tester plays from the first screen on, with all hints. --text leaves out the pictures.
// Options: --size phone,side,computer --seed 7 --from 1 --long 3 --crop 0.5 (only the lower half) --wide 240 (each picture)
import { readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { COMPUTER, launch, limitPages, PHONE, PHONE_SIDE } from './browser.mjs';
import { openGame, OUT, settle, startServer } from './game.mjs';
import { player } from './stay.mjs';
import { still } from './survive.mjs';

const SIZES = { phone: PHONE, side: PHONE_SIDE, computer: COMPUTER };
// How long each moment lasts, in seconds.
const SCENES = { drink: 3.6, drinkfull: 3.6, eat: 3.4, cut: 1.6, whack: 2.4, pick: 0.9, drop: 0.8, map: 1.6, walk: 4, mapwalk: 3, climb: 6, down: 4, up: 4, leave: 4, copy: 5, carve: 6, engrave: 4, altar: 2.4, meats: 2, flee: 8, bait: 14, die: 7, fight: 16, lost: 9, tusks: 7.4, stomp: 7.4, back: 11.4, deer: 12, deerbait: 18, deerfight: 14, toad: 9, toadday: 16, toadbait: 24, toadfight: 26, toadpool: 14, crane: 12, craneday: 16, cranefly: 9, cranefight: 24, theft: 14, pounce: 9, grapes: 3, kelp: 3.2, wade: 3, cutgrapes: 1.7, cutkelp: 1.7, pickgrapes: 1, pickkelp: 1 };

// Runs in the page: sets the moment up and returns. window.film(seconds) then lets time pass and draws.
async function stage(scene) {
  const w = /** @type {any} */ (window), core = w.brushwild, { state, shared } = core, { island, inside, totems } = shared.scene, { spots } = inside, p = state.player, things = core.get('things'), animals = core.get('animals'), input = core.get('input'), jump = core.get('jump');
  const wait = () => new Promise((r) => { setTimeout(r); }), dt = 1000 / 60;
  let now = core.lastTime || 1000, each = null;
  core.halt(); core.now = () => core.lastTime;
  const run = async (seconds) => { core.drawing = false; while (!core.get('scenery').ready) { core.frame(now += 0.02); await wait(); } for (let i = 0; i < Math.round(seconds * 60); i++) { core.frame(now += dt); if (i % 30 === 0) await wait(); } };
  w.film = async (seconds) => { await run(seconds); await w.brushwildStill(); now = core.lastTime; };
  if (!scene) return;
  core.use({ name: 'lead', order: 11, start: () => ({ step() { each?.(); } }) }); // right after the input, which forgets it every time
  Object.assign(state.settings, { practised: true }); for (const key of Object.keys(state.settings.taught)) state.settings.taught[key] = true;
  Object.assign(state.settings.taught, { walk: true, knife: true, hand: true, thirst: true, hurt: true });
  state.awake = true; state.things.knife.taken = true; state.hands.right = 'knife';
  Object.assign(p, { health: 70, water: 60, vx: 0, vz: 0, dodge: null });
  const stand = (x, z, yaw, pitch = -0.1) => Object.assign(p, { x, z, y: island.floor(x, z), yaw, pitch, room: null }), at = (ahead, across, turn = 0, pitch) => { const q = island.place(ahead, across * island.side); stand(q.x, q.z, island.yaw - turn * island.side, pitch); };
  const hold = (kind, of) => { state.hands.left = { kind, of }; }, press = (action) => input.press(action, core.lastTime), fled = ['flee', 'fight', 'lost', 'bait', 'tusks', 'stomp', 'back', 'deer', 'deerbait', 'deerfight', 'toad', 'toadday', 'toadbait', 'toadfight', 'toadpool', 'crane', 'craneday', 'cranefly', 'cranefight', 'theft', 'pounce'].includes(scene);
  const goal = { copy: 'copy', carve: 'carve', engrave: 'totems', altar: 'altar', meats: 'offer 1', down: 'read 1', up: 'read 1', leave: 'altar' }[scene];
  if (goal) jump.to(goal); else at(20, 3, 0.1);
  if (!fled) for (const one of [...animals.list]) animals.remove(one);
  core.setMode('play'); core.emit('changed');
  const walk = (z = 1, x = 0) => { each = () => { input.z = z; input.x = x; }; };
  const palm = (high, far) => { const from = island.place(14, -3 * island.side), one = things.plants.filter((plant) => plant.of === 'coconut' && Boolean(plant.high) === high).sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z))[0], to = high ? one : one.fruits[0], way = Math.atan2(island.start.x - one.x, island.start.z - one.z); stand(one.x + Math.sin(way) * far, one.z + Math.cos(way) * far, 0, -0.03); p.yaw = Math.atan2(p.x - to.x, p.z - to.z); };
  const indoors = (room, u, v, to) => { const a = inside.world(u, v), b = inside.world(...to); Object.assign(p, { ...a, room, y: inside.floorAt(room, a.x, a.z), yaw: Math.atan2(a.x - b.x, a.z - b.z), pitch: -0.05 }); };
  if (scene.startsWith('drink')) {
    const { pond } = island, way = Math.atan2(p.x - pond.x, p.z - pond.z); let far = pond.radius + 5;
    for (; far > 4; far -= 0.1) if (island.pondEdge(pond.x + Math.sin(way) * far, pond.z + Math.cos(way) * far) < 1.6) break;
    stand(pond.x + Math.sin(way) * far, pond.z + Math.cos(way) * far, way, -0.12); p.water = 30; if (scene === 'drinkfull') hold('leather', 'boar'); await run(0.5); press('touch');
  } else if (['pickgrapes', 'pickkelp', 'wade'].includes(scene)) { // on the nearest tidal shelf
    const [shelf] = island.shelves, of = scene === 'pickgrapes' ? 'seagrapes' : 'starkelp', from = (one) => Math.hypot(one.x - shelf.x, one.z - shelf.z);
    const [one] = things.plants.filter((plant) => plant.of === of).sort((a, b) => from(a) - from(b)), [f] = one.fruits, way = of === 'seagrapes' ? Math.atan2(f.x - one.x, f.z - one.z) : island.yaw;
    stand(f.x + Math.sin(way) * 1.6, f.z + Math.cos(way) * 1.6, way, -0.5); if (scene === 'wade') { p.effect = { of: 'seagrapes', word: 'Wader', wades: true, lasts: 90, left: 60 }; stand(shelf.x, shelf.z, way + Math.PI, -0.1); while (island.inland(p.x, p.z) > -4) { p.x -= Math.sin(p.yaw) * 0.2; p.z -= Math.cos(p.yaw) * 0.2; } p.yaw += 1.35; }
    await run(0.8); if (scene === 'wade') walk(); else press('touch');
  } else if (scene.endsWith('grapes') || scene.endsWith('kelp')) { hold('food', scene.endsWith('kelp') ? 'starkelp' : 'seagrapes'); await run(1); press(scene.startsWith('cut') ? 'bait' : 'use'); }
  else if (scene === 'eat' || scene === 'cut') { hold('food', 'coconut'); await run(1); press(scene === 'eat' ? 'use' : 'bait'); }
  else if (scene === 'whack') { palm(true, 1.7); await run(1); press('touch'); } else if (scene === 'pick') { palm(false, 1.5); await run(0.5); press('touch'); } else if (scene === 'drop') { hold('food', 'coconut'); p.pitch = -0.6; await run(1); press('drop'); }
  else if (scene === 'map' || scene === 'mapwalk') { hold('map', ''); await run(1); press('use'); if (scene === 'mapwalk') { await run(1); walk(); } }
  else if (scene === 'walk') { await run(0.5); walk(); } else if (scene === 'climb') { // the steepest free way uphill, 14 m long
    const { solids } = shared.scene, best = { rise: 0, x: 0, z: 0, way: 0 };
    for (let i = 0; i < 3000; i++) {
      const way = i * 2.4, r = Math.sqrt(i / 3000) * 110, x = Math.sin(i * 1.7) * r, z = Math.cos(i * 1.7) * r, dx = -Math.sin(way), dz = -Math.cos(way); let free = true, last = island.floor(x, z), rise = 0;
      for (let d = 0; free && d <= 14; d += 1) { const a = x + dx * d, b = z + dz * d, y = island.floor(a, b); solids(a, b, 2, () => { free = false; }); if (island.inland(a, b) < 8 || island.pondEdge(a, b) < 2 || Math.abs(y - last) > 0.7) free = false; rise += y - last; last = y; }
      if (free && rise > best.rise) Object.assign(best, { rise, x, z, way });
    }
    stand(best.x, best.z, best.way, 0); await run(0.5); walk();
  }
  else if (scene === 'down') { await run(0.5); walk(); } else if (scene === 'up') { const { lane, v0, v1 } = inside.byName.get('stairs 1'); indoors('stairs 1', lane, v0 + 0.6, [lane, v1]); await run(0.5); walk(); } else if (scene === 'leave') { indoors('hall', 0, 32, [0, 40]); await run(0.5); walk(); }
  else if (scene === 'altar') { indoors('hall', 0.3, 24.8, [0.2, 23.2]); p.pitch = -0.4; await run(1); press('touch'); }
  else if (scene === 'copy' || scene === 'carve' || scene === 'meats') { if (scene === 'copy') input.hold('touch', true); await run(1); press('touch'); }
  else if (scene === 'engrave') { const [t] = totems; stand(t.x + t.face.x * 1.9, t.z + t.face.z * 1.9, Math.atan2(t.face.x, t.face.z), 0.02); await run(1); press('touch'); }
  else if (scene.startsWith('toad') || ['deer', 'deerbait', 'deerfight', 'pounce'].includes(scene)) { // on open ground in the jungle or the marsh
    const kind = scene === 'pounce' ? 'panther' : scene.startsWith('toad') ? 'toad' : 'deer', me = animals.list.find((one) => one.state.kind === kind), far = { deer: 19, deerbait: 24, deerfight: 3, pounce: 16, toad: 14, toadday: 17, toadbait: 22, toadfight: 3, toadpool: 3 }[scene], { zones } = island;
    for (let i = 0; i < 900; i++) { const w = i * 2.4, r = far + (i % 90) * 0.05, x = me.at.x + Math.cos(w) * r, z = me.at.z + Math.sin(w) * r; if (me.mover.free(x, z, 0.6) && island.waterAt(x, z) < island.floor(x, z) && zones.hidden(x, z) < (i > 500 ? 0.8 : 0.25) && (kind !== 'toad' || i > 800 || [0.1, 0.25, 0.4, 0.55, 0.7, 0.85].every((s) => zones.hidden(x + (me.at.x - x) * s, z + (me.at.z - z) * s) < 0.1))) { stand(x, z, Math.atan2(x - me.at.x, z - me.at.z)); break; } }
    for (let i = 0; i < 400 && !(me.rig && me.dressed === 'done'); i++) { core.frame(now += 1); await wait(); }
    const turn = (by = 0.1) => { const d = Math.atan2(p.x - me.at.x, p.z - me.at.z) - p.yaw; p.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * by; };
    if (scene === 'deer') { Object.assign(me.state, { doing: 'graze', left: 30 }); me.play('eat'); each = () => { turn(); input.z = 0.7; }; }
    else if (scene === 'toad') each = () => { turn(0.04); input.z = 0.6; }; else if (scene === 'toadday') { me.state.left = 1; each = () => turn(0.03); }
    else if (scene === 'deerbait' || scene === 'toadbait') { const b = { x: p.x - Math.sin(p.yaw) * 4, z: p.z - Math.cos(p.yaw) * 4 }; things.lay({ kind: 'bait', of: me.entry.kind.bait }, { ...b, y: island.floor(b.x, b.z) }, 0, { mine: true }); each = () => turn(0.03); }
    else if (scene === 'deerfight' || scene === 'toadfight' || scene === 'toadpool') {
      const f = core.get('fight'), done = new Set(); me.state.baited = state.clock + 60; if (kind === 'toad') { const d = Math.atan2(p.x - me.at.x, p.z - me.at.z); me.place(p.x - Math.sin(d) * 3, p.z - Math.cos(d) * 3, d + Math.PI); } f.begin(me, scene === 'toadpool' ? { only: 'out of another pool', gentle: true } : {});
      each = () => {
        const n = f.now, note = n?.note; if (!n) return; input.z = input.x = 0; turn(0.12);
        if (note && note.ask !== 'still' && !done.has(note) && note.lands - state.clock < 0.03) { done.add(note); press(note.ask); }
        if (['open', 'stun', 'yield'].includes(n.phase)) { if (n.far > 2.2) input.z = 1; else if (!p.attack) press('attack'); }
      };
    } else { // it creeps up from behind. You turn to it at the growl, and step aside.
      let heard = 0, dodged = false; core.on('hunt', ({ what }) => { if (what === 'growl') heard = state.clock; }); p.yaw += Math.PI; me.state.hunger = 1;
      const f = core.get('fight'); each = () => { me.state.hunger = 1; if (heard) turn(0.14); const note = f.now?.note; if (note && !dodged && note.lands - state.clock < 0.05) { dodged = true; press(note.ask); } };
      for (let i = 0; i < 90 && !heard; i++) await run(0.5);
    }
  }
  else if (scene === 'theft' || scene.startsWith('crane')) { // the crane, from a dry place with a clear view of it, or of the toad it steals from
    const me = animals.list.find((one) => one.state.kind === 'crane'), toads = animals.list.filter((one) => one.state.kind === 'toad'), { zones } = island, far = { crane: 15, craneday: 15, cranefly: 15, cranefight: 3.2, theft: 14.5 }[scene];
    const view = (to) => { for (let i = 0; i < 1200; i++) { const w = i * 2.4, r = far + (i % 90) * 0.05, x = to.at.x + Math.cos(w) * r, z = to.at.z + Math.sin(w) * r; if (me.mover.free(x, z, 0.6) && island.waterAt(x, z) < island.floor(x, z) && [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95].every((s) => zones.hidden(x + (to.at.x - x) * s, z + (to.at.z - z) * s) < (i > 900 ? 0.5 : 0.1))) { stand(x, z, Math.atan2(x - to.at.x, z - to.at.z), -0.06); return; } } };
    const look = (to, by = 0.05) => { const d = Math.atan2(p.x - to.at.x, p.z - to.at.z) - p.yaw; p.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * by; p.pitch += (Math.min(0.6, Math.atan2(to.at.up ?? 0, Math.hypot(p.x - to.at.x, p.z - to.at.z))) - 0.06 - p.pitch) * by; };
    const ready = async (...those) => { for (let i = 0; i < 400 && !those.every((one) => one.rig && one.dressed === 'done'); i++) { core.frame(now += 1); await wait(); } };
    if (scene === 'theft') {
      const near = toads.sort((a, b) => Math.hypot(a.at.x - me.at.x, a.at.z - me.at.z) - Math.hypot(b.at.x - me.at.x, b.at.z - me.at.z)); let toad = null;
      for (const one of near) for (let i = 0; i < 12 && !toad; i++) { // on its bank, with a clear view, and the crane on its way
        const at = one.mover.spot(one.state.home.x, one.state.home.z, 0.8); if (!at || island.waterAt(at.x, at.z) - island.floor(at.x, at.z) > 0.05) continue;
        one.place(at.x, at.z, i); view(one); await ready(one, me); Object.assign(one.state, { doing: 'sit', left: 9, heed: 0 }); one.state.flee = undefined;
        for (let k = 0; k < 6 && !me.prey; k++) { Object.assign(me.state, { stays: -1, doing: 'stand', left: 0 }); await run(0.05); if (me.prey && me.prey.toad !== one) { me.prey = null; me.place(me.state.home.x, me.state.home.z, 0); } }
        if (me.prey) toad = one;
      }
      each = () => { look(me.at.up > 0.5 || !toad ? me : toad, 0.04); };
    } else {
      view(me); await ready(me);
      if (scene === 'cranefight') {
        const f = core.get('fight'), done = new Set(), spot = me.mover.spot(p.x - Math.sin(p.yaw) * 3.4, p.z - Math.cos(p.yaw) * 3.4); me.place(spot.x, spot.z, p.yaw + Math.PI); f.begin(me);
        each = () => { const n = f.now, note = n?.note; if (!n) return; input.z = input.x = 0; look(me, 0.12); if (note && note.ask !== 'still' && !done.has(note) && note.lands - state.clock < 0.03) { done.add(note); press(note.ask); } if (['open', 'stun', 'yield'].includes(n.phase)) { if (n.far > 2.2) input.z = 1; else if (!p.attack) press('attack'); } };
      } else if (scene === 'cranefly') { for (const one of toads) animals.remove(one); me.state.stays = -1; me.state.doing = 'stand'; me.state.left = 1; each = () => look(me, 0.08); }
      else if (scene === 'craneday') each = () => look(me, 0.03); else each = () => { look(me); input.z = Math.hypot(p.x - me.at.x, p.z - me.at.z) > 6 ? 0.6 : 0; };
    }
  }
  else if (scene === 'die') { await run(0.5); core.get('player').hurt?.(200); p.health = 0; }
  else {
    for (let i = 0; i < 400 && animals.list.some((me) => !me.rig); i++) { core.frame(now += 1); await wait(); }
    const [me] = animals.list, far = scene === 'bait' ? 16 : 3; at(27, -5, 0.15, -0.16);
    const q = animals.mover.spot(p.x - Math.sin(p.yaw) * far, p.z - Math.cos(p.yaw) * far); me.place(q.x, q.z, p.yaw + Math.PI);
    if (scene === 'bait') { const b = { x: p.x - Math.sin(p.yaw) * 3.4, z: p.z - Math.cos(p.yaw) * 3.4 }; things.lay({ kind: 'bait', of: 'coconut' }, { ...b, y: island.floor(b.x, b.z) }, 0, { mine: true }); }
    else if (scene === 'flee') { me.state.health = 2.5; me.flee(); await run(0.1); each = () => { const d = Math.atan2(p.x - me.at.x, p.z - me.at.z) - p.yaw; p.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * 0.1; if (Math.hypot(p.x - me.at.x, p.z - me.at.z) > 5) input.z = 1; }; }
    else { // a whole fight, answered well, or not at all
      const f = core.get('fight'), done = new Set(), only = { tusks: 'two tusks', stomp: 'stamp and tusk', back: 'there and back' }[scene]; f.begin(me, only ? { only, gentle: true } : {});
      each = () => {
        const n = f.now, note = n?.note; if (!n) return; input.z = input.x = 0;
        const d = Math.atan2(p.x - me.at.x, p.z - me.at.z) - p.yaw; p.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * 0.12;
        if (scene === 'lost') return;
        if (note && note.ask !== 'still' && !done.has(note) && note.lands - state.clock < 0.03) { done.add(note); press(note.ask); }
        if (['open', 'stun', 'yield'].includes(n.phase)) { if (n.far > 2.2) input.z = 1; else if (!p.attack) press('attack'); }
      };
    }
  }
}

const halved = (from, wide, crop) => { // smaller, each point the middle of those it stands for
  const k = from.width / wide, top = Math.round(from.height * (1 - crop)), tall = Math.round((from.height - top) / k), out = new PNG({ width: wide, height: tall });
  for (let y = 0; y < tall; y++) for (let x = 0; x < wide; x++) { const sum = [0, 0, 0]; let n = 0; for (let b = Math.floor(y * k); b < (y + 1) * k - 1e-6; b++) for (let a = Math.floor(x * k); a < (x + 1) * k - 1e-6; a++) { const o = (Math.min(from.height - 1, top + b) * from.width + Math.min(from.width - 1, a)) * 4; for (let i = 0; i < 3; i++) sum[i] += from.data[o + i]; n++; } const o = (y * wide + x) * 4; for (let i = 0; i < 3; i++) out.data[o + i] = sum[i] / n; out.data[o + 3] = 255; }
  return out;
};
const sheet = (pictures, row, file) => {
  const { width: w, height: h } = pictures[0], rows = Math.ceil(pictures.length / row), out = new PNG({ width: Math.min(row, pictures.length) * (w + 4), height: rows * (h + 4) }); out.data.fill(255);
  pictures.forEach((one, i) => PNG.bitblt(one, out, 0, 0, w, h, (i % row) * (w + 4), Math.floor(i / row) * (h + 4)));
  writeFileSync(file, PNG.sync.write(out)); console.log(path.basename(file));
};

export async function film({ options }) {
  const wanted = String(options._?.[0] ?? 'play').split(','), sizes = String(options.size ?? 'phone').split(','), server = await startServer(), browser = await launch(), seed = encodeURIComponent(options.seed ?? 'shots');
  for (const scene of wanted) if (scene !== 'play' && !SCENES[scene]) throw new Error(`There is no film called ${scene}: ${Object.keys(SCENES).join(', ')}`);
  limitPages(4);
  const one = async (scene, size) => {
    const quest = ['copy', 'carve', 'engrave', 'altar', 'meats', 'down', 'up', 'leave'].includes(scene), { page, log, context } = await openGame(browser, server, `seed=${seed}&quality=${options.quality ?? 3}${quest ? '&test=quest' : ''}`, { ...SIZES[size], deviceScaleFactor: 1, ...(options.light ? { colorScheme: 'light' } : {}) }), pictures = [];
    const wide = Number(options.wide ?? (size === 'phone' ? 195 : 420)), crop = Number(options.crop ?? 1), row = Number(options.row ?? (size === 'phone' ? 8 : 4)), most = row * (size === 'phone' ? 3 : 4);
    let part = 0; const flush = () => { if (pictures.length) sheet(pictures.splice(0), row, path.join(OUT, `film-${scene}-${size}${part++ || scene === 'play' ? `-${part}` : ''}.png`)); };
    const take = async () => { const file = path.join(OUT, `film-${scene}-${size}.tmp.png`); await page.screenshot({ path: file, timeout: 90000 }); pictures.push(halved(PNG.sync.read(readFileSync(file)), wide, crop)); unlinkSync(file); if (pictures.length === most) flush(); };
    await page.evaluate((using) => /** @type {any} */ (window).brushwild.get('input').use(using), size === 'computer' ? 'keys' : 'touch');
    if (quest) await page.addStyleTag({ content: '#jump { display: none !important; }' });
    await settle(page, { draw: false }); await still(page);
    if (scene === 'play') {
      await page.evaluate(stage, null); if (!options.text) { await page.evaluate(() => /** @type {any} */ (window).film(0)); await take(); }
      await page.evaluate(player, [`${server.url}/`, true, true]);
      const every = Number(options.every ?? 6), from = Number(options.from ?? 0); let was = '';
      for (let t = 0; t < Number(options.minutes ?? 8) * 60;) {
        const last = await page.evaluate((s) => /** @type {any} */ (window).brushwildBot.run(s), t < from ? 5 : every); t = last.clock;
        const says = await page.evaluate(() => document.getElementById('say')?.classList.contains('on') ? document.getElementById('say').textContent : ''), line = `${last.quest.text}${says ? `  says: ${says}` : ''}`;
        if (line !== was) console.log(`${t.toFixed(0).padStart(5)} s  ${line}`); was = line;
        if (t < from || options.text) continue;
        if (last.quest.id === 'end') break;
        await page.evaluate(async () => { const core = /** @type {any} */ (window).brushwild; await /** @type {any} */ (window).brushwildStill(); core.drawing = false; }); await take();
      }
    } else {
      const every = Number(options.every ?? 0.2), long = Number(options.long ?? SCENES[scene]);
      await page.evaluate(stage, scene); await page.evaluate((s) => /** @type {any} */ (window).film(s), Number(options.from ?? 0));
      for (let t = 0; t <= long + 1e-6; t += every) { if (t) await page.evaluate((s) => /** @type {any} */ (window).film(s), every); await take(); }
    }
    flush();
    if (log.problems().length) console.error(scene, size, log.problems());
    await context.close();
    return log.problems().length;
  };
  const wrong = await Promise.all(wanted.flatMap((scene) => sizes.map((size) => one(scene, size)))).finally(async () => { await browser.close(); await server.close(); });
  return wrong.some(Boolean) ? 1 : 0;
}
