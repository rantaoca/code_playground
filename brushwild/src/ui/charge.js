// ?test=charge: a boar runs straight at you through tall grass, again and again, to find the slowest moment on a real
// phone. It is the real game: you can look around and walk while it comes. The numbers show the slowest picture.
import { clamp, TAU } from '../lib/math.js';

const section = /** @type {HTMLElement} */ (document.getElementById('zoo'));
const FAR = 17, WIND = 1.3, SPEED = 7.6;

export default {
  name: 'charge',
  order: 34, // before the animals move
  after: ['animals', 'ui'],
  start(core) {
    const { shared, state } = core, { scene } = shared, { island } = scene, animals = core.get('animals'), { mover } = animals, p = state.player;

    // Where the tall grass is thickest, with a clear run of 17 m through it.
    const place = (() => {
      let best = null;
      for (let ahead = 38; ahead < 90; ahead += 4) for (let across = -40; across <= 40; across += 5) {
        const at = island.place(ahead, across);
        if (!mover.free(at.x, at.z, 1)) continue;
        for (let i = 0; i < 12; i++) {
          const yaw = i / 12 * TAU;
          let good = 0;
          for (let f = 1; f <= FAR + 2; f += 1.5) { const x = at.x - Math.sin(yaw) * f, z = at.z - Math.cos(yaw) * f; if (!mover.free(x, z, 0.7)) { good = -99; break; } good -= Math.abs(island.floor(x, z) - island.floor(at.x, at.z)) * 0.4; }
          if (good < -20) continue;
          for (const f of [2, 6, 10, 14]) scene.near(at.x - Math.sin(yaw) * f, at.z - Math.cos(yaw) * f, 2.5, (plant) => { if (plant.kind === 'tallgrass' && Math.hypot(plant.x - at.x + Math.sin(yaw) * f, plant.z - at.z + Math.cos(yaw) * f) < 2.5) good++; });
          if (!best || good > best.good) best = { ...at, yaw, good };
        }
      }
      return best ?? { ...island.place(46, -9), yaw: island.yaw };
    })();
    Object.assign(p, { x: place.x, z: place.z, y: island.floor(place.x, place.z), yaw: place.yaw, pitch: -0.06, vx: 0, vz: 0 });
    state.things.knife.taken = true; state.hands.right = 'knife'; state.awake = true;

    const far = (d) => ({ x: p.x - Math.sin(place.yaw) * d, z: p.z - Math.cos(place.yaw) * d });
    const me = animals.add({ seed: 6, ...far(FAR), yaw: place.yaw + Math.PI, size: 1.15 });
    let phase = 'wait', t = 0, run = 0, slowest = 0, worst = 0, sum = 0, pictures = 0;
    const back = () => { const at = far(FAR); me.place(at.x, at.z, place.yaw + Math.PI); me.rig?.rest(0.01); me.mood('alert'); phase = 'wait'; t = 0; slowest = 0; sum = pictures = 0; };
    const text = (now) => `<b>${worst ? `Slowest picture so far: ${worst.toFixed(0)} ms` : 'A boar runs at you, again and again.'}</b><span>${now}</span>`;
    section.hidden = false; section.className = 'charge';
    section.innerHTML = `<a class="home" href="./">← Brushwild</a><p role="status">${text('Every run shows its slowest picture here.')}</p>`;
    const line = section.querySelector('p');

    // Counts the pictures the phone really shows while the boar runs.
    let clock = 0;
    const off = core.on('beat', (ms) => {
      if (state.mode !== 'play' || phase !== 'run') { clock = 0; return; }
      clock += ms;
      if (clock < shared.quality.target * 0.8) return;
      slowest = Math.max(slowest, clock); sum += clock; pictures++; clock = 0;
    });
    const go = () => { if (core.ready && state.mode === 'title') core.setMode('play'); };
    document.getElementById('title').hidden = true;

    return {
      boar: me, place, go,
      frame() { go(); },
      get phase() { return phase; }, get runs() { return run; }, get worst() { return worst; },
      step(dt) {
        if (!me.rig || !me.ready) return;
        t += dt;
        const dx = p.x - me.at.x, dz = p.z - me.at.z, left = Math.hypot(dx, dz);
        if (phase === 'wait') {
          me.watch({ x: p.x, y: p.y + 1.5, z: p.z }); me.face(Math.atan2(-dx, -dz));
          if (t > 1.2) { phase = 'wind'; t = 0; const time = (left - 1.7) / SPEED + 0.25; me.play('charge', { hit: WIND + time, strike: time, after: 0.8 }); }
        } else if (phase === 'wind' && t > WIND) { phase = 'run'; t = 0; me.watch(null); me.go(p.x, p.z, 'run', { blind: true, speed: SPEED }); } else if (phase === 'run') {
          if (left < 1.75 || t > 5) {
            me.stop(); me.at.speed *= 0.25; phase = 'end'; t = 0; run++;
            if (pictures) { worst = Math.max(worst, slowest); line.innerHTML = text(`Run ${run}: slowest ${slowest.toFixed(0)} ms, ${(1000 / (sum / pictures)).toFixed(0)} pictures a second.`); }
          } else if (left > 3) me.go(p.x, p.z, 'run', { blind: true, speed: SPEED * clamp(t * 5 + 0.3) });
        } else if (phase === 'end' && t > 2) back();
      },
      stop() { off(); animals.remove(me); section.hidden = true; section.className = ''; },
    };
  },
};
