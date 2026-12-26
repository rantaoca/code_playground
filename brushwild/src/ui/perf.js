// ?test=perf: a speed test for a real phone. One tap walks through the island and ends with a pass or a fail.
// It sends nothing anywhere.
import { judge } from './judge.js';

const section = /** @type {HTMLElement} */ (document.getElementById('perf'));
const AGAIN = '<button data-seconds="60">Run for 60 seconds</button><button data-seconds="1200">Run for 20 minutes</button>';

export default {
  name: 'perf',
  order: 15, // after the input, before the player
  after: ['player'],
  start(core) {
    const { shared, state } = core;
    let run = null;
    const menu = (html) => { section.hidden = false; section.innerHTML = `<div class="card">${html}</div>`; };

    const begin = (seconds) => {
      section.hidden = true;
      core.setMode('play');
      const { island } = shared.scene, { temple } = island, laps = [];
      // Along the path, once around the temple, and back.
      for (let a = 0; a <= 8; a++) laps.push(temple.world(Math.sin(a / 8 * Math.PI * 2) * 60, Math.cos(a / 8 * Math.PI * 2) * 60));
      run = { seconds, t: 0, route: [...island.path, ...laps, ...[...island.path].reverse()], next: 0, times: [], freeze: 0, splats: 0, memoryStart: 0, warm: 0, clock: 0 };
    };

    const finish = () => {
      const { quality } = shared, result = judge({ ...run, memory: shared.memory().total, scale: quality.now.scale, level: quality.level + 1, locked: quality.locked });
      const text = [`Brushwild speed test: ${result.pass ? 'PASS' : `FAIL (${result.failed.join(', ')})`}`, ...result.rows.map(([k, v]) => `${k}: ${v}`),
        `Screen: ${innerWidth}x${innerHeight} at ${devicePixelRatio}x`, `Seed: ${state.seed}`, navigator.userAgent].join('\n');
      core.setMode('title');
      document.getElementById('title').hidden = true;
      menu(`<h2>Speed test</h2><strong>${result.pass ? 'Pass' : 'Fail'}</strong><p>${result.pass ? 'Inside every budget.' : `Over budget: ${result.failed.join(', ')}.`}</p>
        <dl>${result.rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl><div class="row"><button class="main" id="copy">Copy the result</button>${AGAIN}</div>`);
      document.getElementById('copy').onclick = async (event) => {
        const button = /** @type {HTMLButtonElement} */ (event.target);
        try { await navigator.clipboard.writeText(text); } catch {
          const area = document.createElement('textarea'); // For browsers without clipboard access.
          area.value = text; section.append(area); area.select(); document.execCommand('copy'); area.remove();
        }
        button.textContent = 'Copied';
      };
      shared.perfResult = { ...result, text };
      run = null;
    };

    const click = (event) => { const seconds = Number(/** @type {HTMLElement} */ (event.target).dataset?.seconds); if (seconds && core.ready) begin(seconds); };
    section.addEventListener('click', click);
    const off = core.on('beat', (ms) => {
      if (!run || (run.warm += ms) < 2500) return; // Skip the start, while things settle.
      run.clock += ms;
      if (run.clock < shared.quality.target * 0.8) return;
      if (run.times.length < 80000) run.times.push(run.clock); // 20 minutes at 60 fps
      run.freeze = Math.max(run.freeze, run.clock);
      run.clock = 0;
      run.splats = Math.max(run.splats, shared.spark.activeSplats);
    });
    document.getElementById('title').hidden = true;
    menu(`<h2>Speed test</h2><p>Walks by itself from the beach to the temple, then looks at the heaviest view. Leave the phone alone while it runs. Nothing is sent anywhere.</p><div class="row">${AGAIN.replace('<button', '<button class="main"')}</div>`);

    return {
      get running() { return Boolean(run); },
      step(dt) {
        if (!run) return;
        run.t += dt / core.speed;
        if (!run.memoryStart && run.t > 5) run.memoryStart = shared.memory().total;
        const p = state.player, { island } = shared.scene, input = core.get('input');
        // The heaviest view for the last quarter: standing in the tall grass, turning slowly.
        if (run.seconds < 100 && run.t > run.seconds * 0.75) {
          if (!run.grass) { run.grass = true; const at = island.place(44, -island.side * 2); p.x = at.x; p.z = at.z; p.y = island.floor(at.x, at.z); }
          p.yaw += dt * 0.42; input.x = input.z = 0;
          return;
        }
        const goal = run.route[run.next % run.route.length], dx = goal.x - p.x, dz = goal.z - p.z;
        if (Math.hypot(dx, dz) < 2.5) run.next++;
        let turn = (Math.atan2(-dx, -dz) - p.yaw) % (Math.PI * 2);
        if (turn > Math.PI) turn -= Math.PI * 2; else if (turn < -Math.PI) turn += Math.PI * 2;
        p.yaw += Math.max(-1.6 * dt, Math.min(1.6 * dt, turn * 4 * dt));
        input.x = 0; input.z = Math.max(0.2, Math.cos(turn));
      },
      frame() { if (run && run.t >= run.seconds) finish(); },
      stop() { section.removeEventListener('click', click); off(); section.hidden = true; },
    };
  },
};
