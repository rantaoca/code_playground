// Walks through the temple's door in small steps, in and out again, and turns around on the threshold. Neighbouring
// pictures have to be nearly the same: a floor that flickers, a wall that pops up or a jump of the eyes shows as a leap.
// Writes all pictures side by side to .out/quest-<size>-doorway.png.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { OUT } from './game.mjs';

const LEAP = 2.6, LEAST = 0.02; // how much more than its neighbours a step may change the picture, and what is too little to see

export async function doorway(page, size, say) {
  const { steps, sheet } = await page.evaluate(async () => {
    const core = /** @type {any} */ (window).brushwild, { state, shared } = core, { inside, island } = shared.scene, p = state.player, input = core.get('input'), dt = 1000 / 60, wait = () => new Promise((r) => { setTimeout(r, 2); });
    const main = /** @type {HTMLCanvasElement} */ (shared.renderer.domElement), wide = 150, high = Math.round(wide * main.height / main.width), W = 54, H = Math.round(W * main.height / main.width), many = 18;
    const make = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }, small = make(W, H), draw = small.getContext('2d', { willReadFrequently: true }), all = make(wide * many, high * 8), page = all.getContext('2d');
    core.get('jump').to('temple'); state.hands.left = null; core.setMode('play'); core.halt(); core.drawing = false;
    for (const one of [...core.get('animals').list]) core.get('animals').remove(one);
    let now = core.lastTime, last = null, n = 0, ahead = 0; const steps = [];
    core.use({ name: 'steer', order: 15, start: () => ({ step() { input.x = 0; input.z = ahead; } }) });
    // Draws the moment until everything has loaded and the order of the splats is final.
    const still = async () => {
      core.frozen = Infinity;
      for (let i = 0; i < 3000 && (i < 4 || core.get('world').pending || !core.get('scenery').ready); i++) { core.frame(now += 0.1); if (i % 4 === 3) await wait(); }
      core.drawing = true;
      for (let i = 0; i < 2; i++) { core.frame(now += 0.1); while (shared.sorting()) await wait(); }
      core.frame(now += 0.1); core.frozen = 0;
    };
    const run = (count) => { core.drawing = false; for (let i = 0; i < count; i++) core.frame(now = Math.max(now, core.lastTime) + dt); };
    const take = async (what, fresh = false) => {
      await still(); draw.drawImage(main, 0, 0, W, H); page.drawImage(main, (n % many) * wide, Math.floor(n / many) * high, wide, high); n++;
      const { data } = draw.getImageData(0, 0, W, H); let d = 0;
      if (last && !fresh) { for (let i = 0; i < data.length; i += 4) d += Math.abs(data[i] - last[i]) + Math.abs(data[i + 1] - last[i + 1]) + Math.abs(data[i + 2] - last[i + 2]); d /= W * H * 3 * 255; steps.push({ what, d, n, v: inside.local(p.x, p.z).v, room: p.room }); }
      last = data;
    };
    const stand = (u, v, yaw) => { const at = inside.world(u, v), room = v < island.temple.porch.out + 0.4 ? 'door' : null; Object.assign(p, { ...at, room, y: room ? inside.floorAt(room, at.x, at.z) : island.floor(at.x, at.z), vx: 0, vz: 0, yaw, pitch: 0 }); };
    const walk = async (what, count) => { ahead = 1; for (let i = 0; i < count; i++) { const from = { x: p.x, z: p.z }; for (let k = 0; k < 30 && Math.hypot(p.x - from.x, p.z - from.z) < 0.25; k++) run(1); await take(what, !i); } ahead = 0; };
    const front = island.temple.front, yawIn = Math.atan2(front.x, front.z);
    stand(0.15, 42.4, yawIn); run(30); await walk('in', 36);
    stand(0.15, 34.4, yawIn + Math.PI); run(30); await walk('out', 34);
    for (const v of [38, 38.6]) { stand(-0.3, v, yawIn); run(20); await take('turn', true); for (let i = 1; i <= 20; i++) { p.yaw = yawIn + i / 20 * Math.PI * 2; run(2); await take(`turn at ${v}`); } }
    return { steps, sheet: all.toDataURL('image/png').split(',')[1] };
  });
  const file = path.join(OUT, `quest-${size}-doorway.png`); writeFileSync(file, Buffer.from(sheet, 'base64'));
  const leaps = steps.map((one, i) => { const near = steps.slice(Math.max(0, i - 4), i + 5).filter((other) => other !== one && other.what === one.what).map((other) => other.d).sort((a, b) => a - b); return { ...one, more: one.d / Math.max(near[near.length >> 1], 0.004) }; });
  const worst = leaps.reduce((a, b) => (b.d > LEAST && b.more > a.more ? b : a), { more: 0, d: 0 }), wrong = leaps.filter((one) => one.d > LEAST && one.more > LEAP);
  say(`quest-${size}-doorway.png  ${steps.length} steps through the door and around on the threshold. The largest leap is ${worst.more.toFixed(1)} times its neighbours`);
  return wrong.map((one) => `picture ${one.n} (${one.what}, ${one.v.toFixed(2)} m out, ${one.room ?? 'outside'}) changes ${one.more.toFixed(1)} times as much as its neighbours`);
}
