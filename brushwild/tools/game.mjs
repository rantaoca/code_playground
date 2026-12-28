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
  const spots = {
    'tide pool': () => [away(island.shelves[0], -12), island.shelves[0]],
    'foot of a cliff': () => {
      const shore = island.shoreline(3), cliff = near(shore.filter((one) => island.cliffAt(one.x, one.z) > 0.8), island.start), l = Math.hypot(cliff.x, cliff.z);
      const beach = near(shore.filter((one) => island.cliffAt(one.x, one.z) < 0.05 && Math.hypot(one.x - cliff.x, one.z - cliff.z) > 25), cliff), k = Math.hypot(beach.x, beach.z);
      return [island.ashore(beach.x / k, beach.z / k, 3), { x: cliff.x * (1 + 4 / l), z: cliff.z * (1 + 4 / l) }];
    },
    'meadow pond': () => { const ponds = island.pools.filter(meadow), pond = ponds[ponds.length >> 1]; return [{ x: pond.x + pond.radius + 5, z: pond.z + 3 }, pond]; },
    'meadow trail': () => { const trail = island.trails.filter((one) => one.length > 14 && meadow(one[one.length >> 1])).at(-1), k = trail.length >> 1; return [trail[k], trail[Math.min(trail.length - 1, k + 6)]]; },
  };
  const [stand, to] = v.spot ? (typeof v.spot === 'string' ? spots[v.spot]() : v.spot) : [];
  const at = stand ?? (v.temple ? temple.world(v.across ?? 0, v.temple) : island.place(v.ahead ?? 0, (v.across ?? 0) * island.side));
  const yaw = to ? Math.atan2(at.x - to.x, at.z - to.z) : (v.temple ? Math.atan2(temple.front.x, temple.front.z) : island.yaw) - (v.turn ?? 0) * island.side;
  Object.assign(p, { x: at.x, z: at.z, y: island.floor(at.x, at.z), yaw, pitch: v.pitch ?? 0, vx: 0, vz: 0, dodge: null });
  core.state.awake = true; // already standing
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
