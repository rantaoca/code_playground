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
  const quiet = ({ page }) => page.addInitScript(() => { /** @type {any} */ (window).brushwildQuiet = true; });
  const game = await openPage(browser, `${server.url}/?${query}`, device, { before: quiet, ...options });
  await game.page.waitForFunction(() => /** @type {any} */ (window).brushwild?.ready, null, { timeout: 60000 });
  game.log.problems = () => game.log.errors.filter((e) => !NOISE.test(e));
  return game;
}

// Stops the loop, loads all the land around the player without drawing, then draws until the order of the splats is final.
export const settle = (page, { draw = 3 } = {}) => page.evaluate(async (draw) => {
  const core = /** @type {any} */ (window).brushwild, wait = (ms = 0) => new Promise((r) => { setTimeout(r, ms); });
  core.halt();
  let now = core.lastTime || performance.now();
  const world = () => core.get('world'), painter = () => core.shared.painter;
  core.drawing = false;
  const until = performance.now() + 60000;
  let quiet = 0;
  // At least two seconds of game time, so that hands, borders and the paint-in have come to rest.
  do { core.frame(now += 16.7); quiet++; if (quiet % 4 === 0) await wait(); } while ((quiet < 130 || world().pending || painter().uniforms.painted.value < 1) && performance.now() < until);
  core.drawing = true;
  const { spark } = core.shared;
  for (let i = 0; i < draw; i++) {
    core.frame(now += 16.7);
    while (core.shared.sorting()) await wait(2);
  }
  core.frame(now += 16.7);
  return { active: spark.activeSplats, asked: painter().object.numSplats, held: painter().splatsHeld };
}, draw);

// Puts the player somewhere. Places are given from where you wake: metres ahead and across (towards the pond),
// or as metres in front of the temple. turn is in radians, positive towards the pond.
export const place = (page, view) => page.evaluate((v) => {
  const core = /** @type {any} */ (window).brushwild, { island } = core.shared.scene, { temple } = island, p = core.state.player;
  const at = v.temple ? temple.world(v.across ?? 0, v.temple) : island.place(v.ahead ?? 0, (v.across ?? 0) * island.side);
  const yaw = (v.temple ? Math.atan2(temple.front.x, temple.front.z) : island.yaw) - (v.turn ?? 0) * island.side;
  Object.assign(p, { x: at.x, z: at.z, y: island.floor(at.x, at.z), yaw, pitch: v.pitch ?? 0, vx: 0, vz: 0, dodge: null });
  core.state.awake = true; // already standing
  if (v.mode) core.setMode(v.mode);
  if (v.knife !== undefined) { core.state.things.knife.taken = v.knife; core.state.hands.right = v.knife ? 'knife' : null; }
}, view);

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
