// Opens the game in the test browser and drives it by hand, so checks give the same result on a slow computer.
// The page's own loop is stopped: settle() loads and sorts everything first, and only then draws.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { openPage } from './browser.mjs';
import { ROOT, startServer } from './server.mjs';

export const OUT = path.join(ROOT, '.out');
mkdirSync(OUT, { recursive: true });
export const NOISE = /favicon|GPU stall|GL Driver|Automatic fallback to software/i;

export async function openGame(browser, server, query = '', device, options) {
  const quiet = ({ page }) => page.addInitScript(pageTools);
  const game = await openPage(browser, `${server.url}/?${query}${process.env.ALSO ? `&also=${process.env.ALSO}` : ''}`, device, { before: quiet, ...options });
  await game.page.waitForFunction(() => /** @type {any} */ (window).brushwild?.ready, null, { timeout: 60000 });
  game.log.problems = () => game.log.errors.filter((e) => !NOISE.test(e));
  return game;
}

// Runs in the page before the game. brushwildPaint() draws the moment as it is. The order of the splats is worked out while
// a picture is drawn and is right in the next one, so first come tiny pictures without splats, until nothing changes any more.
function pageTools() {
  const w = /** @type {any} */ (window), wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
  w.brushwildQuiet = true;
  w.brushwildPaint = async (step = 16.7) => {
    const core = w.brushwild, { shared } = core, { quality, spark, painter } = shared, { levels } = quality, { onBeforeRender } = spark;
    let now = core.lastTime, was = '';
    core.drawing = true;
    quality.levels = levels.map((level) => ({ ...level, scale: 0.06 }));
    spark.onBeforeRender = function none(...all) { onBeforeRender.apply(this, all); this.geometry.instanceCount = 0; };
    for (let i = 0; i < 9; i++) {
      core.frame(now += step);
      while (shared.sorting()) await wait(2);
      const is = `${spark.activeSplats} ${painter.blockCount} ${shared.detail}`;
      if (i > 1 && is === was) break;
      was = is;
    }
    quality.levels = levels; spark.onBeforeRender = onBeforeRender;
    core.frame(now += step);
    return { active: spark.activeSplats, asked: painter.object.numSplats, held: painter.splatsHeld };
  };
}

// Stops the loop, loads all the land around the player without drawing, then draws, unless draw is false.
export const settle = (page, { draw = true } = {}) => page.evaluate(async (draw) => {
  const core = /** @type {any} */ (window).brushwild, wait = (ms = 0) => new Promise((r) => { setTimeout(r, ms); });
  core.halt();
  let now = core.lastTime || performance.now();
  const world = () => core.get('world'), painter = () => core.shared.painter;
  core.drawing = false;
  const until = performance.now() + 60000;
  let quiet = 0;
  // At least two seconds of game time, so that hands, borders and the paint-in have come to rest.
  do { core.frame(now += 16.7); quiet++; if (quiet % 4 === 0) await wait(); } while ((quiet < 130 || world().pending || painter().uniforms.painted.value < 1) && performance.now() < until);
  return draw ? /** @type {any} */ (window).brushwildPaint() : null;
}, draw);

// Puts the player somewhere. Places are given from where you wake: metres ahead and across (towards the pond),
// or as metres in front of the temple. turn is in radians, positive towards the pond.
export const place = (page, view) => page.evaluate((v) => {
  const core = /** @type {any} */ (window).brushwild, { island } = core.shared.scene, { temple } = island, p = core.state.player;
  // Places that lie somewhere else on every island: where you stand, and what you look at.
  const away = (a, m) => { const l = Math.hypot(a.x, a.z); return { x: a.x * (1 + m / l), z: a.z * (1 + m / l) }; }, near = (list, a) => [...list].sort((q, r) => Math.hypot(q.x - a.x, q.z - a.z) - Math.hypot(r.x - a.x, r.z - a.z))[0];
  const meadow = (one) => island.zones.at(one.x, one.z) === 1;
  const jungle = island.zones.list.find(({ id }) => id === 'jungle'), g = jungle?.ground, marsh = island.zones.list.find(({ id }) => id === 'marsh'), m = marsh?.ground;
  // Whether no trunk stands in the first 18 m towards the temple.
  const open = (x, z) => { const l = Math.hypot(x, z); for (let r = 1; r < 18; r++) { const a = x * (1 - r / l), b = z * (1 - r / l); let hit = false; core.shared.scene.solids(a, b, 3, (one, wide) => { if (Math.hypot(one.x - a, one.z - b) < wide + 0.6) hit = true; }); if (hit) return false; } return true; };
  // The first place in a zone where something is so, and the way from there along which it stays so.
  const find = (is, zone = jungle) => { for (let i = 0; i < 60000; i++) { const w = i * 2.39996, r = 0.8 * Math.sqrt(i), x = zone.centre.x + Math.cos(w) * r, z = zone.centre.z + Math.sin(w) * r; if (zone.share(x, z) > 0.98 && is(x, z)) return { x, z }; } throw new Error('no such place there'); };
  const along = (p, much) => { let best = 0, most = -1e9; for (let i = 0; i < 24; i++) { const w = i / 24 * 6.283; let sum = 0; for (let r = 2; r < 14; r += 2) sum += much(p.x + Math.sin(w) * r, p.z + Math.cos(w) * r); if (sum > most) { most = sum; best = w; } } return { x: p.x + Math.sin(best) * 9, z: p.z + Math.cos(best) * 9 }; };
  const spots = {
    'tide pool': () => [away(island.shelves[0], -12), island.shelves[0]],
    'foot of a cliff': () => {
      const shore = island.shoreline(3), cliff = near(shore.filter((one) => island.cliffAt(one.x, one.z) > 0.8), island.start), l = Math.hypot(cliff.x, cliff.z);
      const beach = near(shore.filter((one) => island.cliffAt(one.x, one.z) < 0.05 && Math.hypot(one.x - cliff.x, one.z - cliff.z) > 25), cliff), k = Math.hypot(beach.x, beach.z);
      return [island.ashore(beach.x / k, beach.z / k, 3), { x: cliff.x * (1 + 4 / l), z: cliff.z * (1 + 4 / l) }];
    },
    'meadow pond': () => { const ponds = island.pools.filter(meadow), pond = ponds[ponds.length >> 1]; return [{ x: pond.x + pond.radius + 5, z: pond.z + 3 }, pond]; },
    'meadow trail': () => { const trail = island.trails.filter((one) => one.length > 14 && meadow(one[one.length >> 1])).at(-1), k = trail.length >> 1; return [trail[k], trail[Math.min(trail.length - 1, k + 6)]]; },
    ...(jungle ? {
      'jungle path': () => { const p = find((x, z) => g.trackGap(x, z) < 0.4 && g.openGap(x, z) > 6 && island.pathGap(x, z) > 9); return [p, along(p, (x, z) => -g.trackGap(x, z))]; },
      'jungle clearing': () => [find((x, z) => g.openGap(x, z) < -2 && island.pondEdge(x, z) > 9 && g.poolEdge(x, z) > 30 && open(x, z)), { x: 0, z: 0 }], // towards the temple
      'jungle stream': () => { const p = find((x, z) => { const { gap, half } = g.toStream(x, z); return gap - half > 0.3 && gap - half < 0.9 && g.trackGap(x, z) > 2; }); return [p, along(p, (x, z) => -island.zones.wet(x, z))]; },
      'gloom': () => { const p = find((x, z) => g.gloom(x, z, 0) > 0.98 && g.trackGap(x, z) < 0.5); return [p, along(p, (x, z) => -g.trackGap(x, z))]; },
      'falls': () => [g.spot(16, 3), g.spot(-4, 1)],
      'edge of the jungle': () => { const c = jungle.centre, l = Math.hypot(c.x, c.z); let r = l; while (r < 420 && jungle.share(c.x / l * r, c.z / l * r) > 0.02) r += 3; return [{ x: c.x / l * r, z: c.z / l * r }, c]; },
    } : {}),
    ...(marsh ? {
      'marsh tree': () => { const one = m.stilts().list.find((one) => island.pathGap(one.x, one.z) < 1) ?? m.stilts().list[0], c = Math.cos(one.yaw), s = Math.sin(one.yaw); return [{ x: one.x - c * 13, z: one.z - s * 13 }, one]; },
      'marsh bank': () => { const p = find((x, z) => m.spot(x, z).edge < -1 && island.pathGap(x, z) < 0.9, marsh); return [p, along(p, (x, z) => -island.pathGap(x, z))]; },
      'marsh pool': () => { const p = find((x, z) => m.spot(x, z).edge > 1 && m.spot(x, z).edge < 1.6 && m.spot(x, z).pool?.radius > 9 && m.bed(x, z) < 0.05, marsh); return [p, m.spot(p.x, p.z).pool]; },
      'marsh mud': () => { const p = find((x, z) => m.muddy(x, z) > 0.9 && m.spot(x, z).edge > 4 && m.bed(x, z) < 0.1, marsh); return [p, along(p, (x, z) => m.muddy(x, z) - m.bed(x, z))]; },
      'marsh reeds': () => { const p = find((x, z) => m.hidden(x, z) > 0.98 && m.hidden(x + 4, z) > 0.9 && m.hidden(x, z + 4) > 0.9, marsh); return [p, along(p, m.hidden)]; },
      'marsh beds': () => { const p = find((x, z) => m.bed(x, z) < 0.03 && m.bed(x + 11, z) > 0.8 && m.spot(x, z).edge > 1, marsh); return [p, { x: p.x + 9, z: p.z }]; },
      'marsh totem': () => { const d = m.door(), c = Math.cos(d), s = Math.sin(d); return [{ x: m.totem.x + c * 27, z: m.totem.z + s * 27 }, m.totem]; },
      'marsh island': () => { const d = m.door(), c = Math.cos(d), s = Math.sin(d); return [{ x: m.totem.x + c * 9, z: m.totem.z + s * 9 }, m.totem]; },
      'edge of the marsh': () => { const c = marsh.centre, l = Math.hypot(c.x, c.z); let r = l; while (r > 60 && marsh.share(c.x / l * r, c.z / l * r) > 0.02) r -= 3; return [{ x: c.x / l * r, z: c.z / l * r }, c]; },
      'marsh home': () => { const p = find((x, z) => island.pathGap(x, z) < 1.2 && m.bed(x, z) < 0.05 && open(x, z), marsh); return [p, { x: 0, z: 0 }]; }, // towards the temple
    } : {}),
  };
  const [stand, to] = v.spot ? (typeof v.spot === 'string' ? spots[v.spot]() : v.spot) : [];
  const at = stand ?? (v.temple ? temple.world(v.across ?? 0, v.temple) : island.place(v.ahead ?? 0, (v.across ?? 0) * island.side));
  const yaw = to ? Math.atan2(at.x - to.x, at.z - to.z) : (v.temple ? Math.atan2(temple.front.x, temple.front.z) : island.yaw) - (v.turn ?? 0) * island.side;
  Object.assign(p, { x: at.x, z: at.z, y: island.floor(at.x, at.z), yaw, pitch: v.pitch ?? 0, vx: 0, vz: 0, dodge: null });
  core.state.awake = true; // already standing
  if (v.owl !== undefined) p.effect = v.owl ? { of: 'nightfig', word: 'Owl', sees: true, left: 90, lasts: 90 } : null;
  if (v.mode) core.setMode(v.mode);
  if (v.knife !== undefined) { core.state.things.knife.taken = v.knife; core.state.hands.right = v.knife ? 'knife' : null; }
}, view);

// The busiest look at a zone: of the places with the most plants around them, the one and the way with the most to draw.
// Returns a view for place().
export async function busiest(page, { places = 6, zone = 'meadow' } = {}) {
  const list = await page.evaluate(({ places, zone }) => {
    const { scene } = /** @type {any} */ (window).brushwild.shared, { island } = scene, list = [], k = island.zones.list.findIndex(({ id }) => id === zone);
    for (let x = -360; x <= 360; x += 45) for (let z = -360; z <= 360; z += 45) if (island.zones.at(x, z) === k && island.inland(x, z) > 40 && island.pondEdge(x, z) > 4 && !island.cliffAt(x, z)) { let plants = 0; scene.near(x, z, 60, () => plants++); list.push({ x, z, plants }); }
    return list.sort((a, b) => b.plants - a.plants).slice(0, places);
  }, { places, zone });
  let best = null;
  for (const at of list) {
    await place(page, { mode: 'play', knife: true, spot: [at, { x: 0, z: 0 }] }); await settle(page, { draw: false });
    const { most, way } = await page.evaluate(() => { const ways = [.../** @type {any} */ (window).brushwild.shared.painter.around.ways], most = Math.max(...ways); return { most, way: ways.indexOf(most) / ways.length * Math.PI * 2 }; });
    if (!best || most > best.most) best = { most, mode: 'play', knife: true, spot: [at, { x: at.x + Math.sin(way) * 50, z: at.z + Math.cos(way) * 50 }] };
  }
  return best;
}

// Puts the player into the temple, or before its door: { room, u, v } in the temple's own directions, looking at to.
export const placeIn = (page, view) => page.evaluate((view) => {
  const core = /** @type {any} */ (window).brushwild, { island, inside } = core.shared.scene, p = core.state.player, at = inside.world(view.u, view.v), to = inside.world(...view.to), room = view.room ?? null;
  Object.assign(p, { ...at, room, y: room ? inside.floorAt(room, at.x, at.z) : island.floor(at.x, at.z), yaw: Math.atan2(at.x - to.x, at.z - to.z), pitch: view.pitch ?? 0, vx: 0, vz: 0, dodge: null });
  Object.assign(core.state, { awake: true }); core.setMode('play');
}, view);
// The heaviest looks: through the hall, out of the door, in from outside, down the stairs and across the floor below.
export const INDOORS = {
  hall: { room: 'hall', u: 0.6, v: 31, to: [0, 18] },
  'out of the door': { room: 'hall', u: 0.2, v: 26, to: [0, 60] },
  'in from outside': { u: 0.4, v: 42, to: [0, 20] },
  'floor 1': { room: 'floor 1', u: 0.6, v: 4.2, to: [0, -13] },
};

export { startServer };
