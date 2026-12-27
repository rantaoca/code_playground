// ?test=perf: a speed test for a real phone. One tap walks through the island and ends with a pass or a fail.
// It sends nothing anywhere.
import { herd } from './herd.js';
import { judge } from './judge.js';

const section = /** @type {HTMLElement} */ (document.getElementById('perf'));
const AGAIN = '<button data-seconds="60">Run for 60 seconds</button><button data-seconds="1200">Run for 20 minutes</button>';

// Along the path to the temple's door, a little way back, and then along the trails into the meadow, from one pond to the next.
// The run turns round at the end. In 45 seconds you get about 235 m far.
export function routeOn(island) {
  const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), { path, trails } = island, door = path.at(-1), out = [];
  let at = door, left = trails.slice(1), long = 0;
  while (long < 500 && left.length) {
    const cost = (trail) => far(trail[0], at) + (island.zones.at(trail.at(-1).x, trail.at(-1).z) ? 0 : 100), [next] = left.sort((a, b) => cost(a) - cost(b)); // rather inland than along the shore
    if (out.length && far(next[0], at) > 30) break;
    // Along the path again to where the trail leaves it.
    if (!out.length) for (let i = path.length - 2; i > 0 && far(path[i], door) < far(next[0], door); i--) out.push(path[i]);
    out.push(...next); at = next.at(-1); left = left.filter((trail) => trail !== next);
    long += next.reduce((sum, p, i) => sum + (i ? far(p, next[i - 1]) : 0), 0);
  }
  return [...path, ...out, ...[...out].reverse(), ...[...path].reverse()];
}

export default {
  name: 'perf',
  order: 15, // after the input, before the player
  after: ['player', 'animals'],
  start(core) {
    const { shared, state } = core;
    let run = null;
    const menu = (html) => { section.hidden = false; section.innerHTML = `<div class="card">${html}</div>`; };

    const begin = (seconds) => {
      section.hidden = true;
      core.setMode('play');
      const { island } = shared.scene;
      run = { seconds, t: 0, route: routeOn(island), next: 0, times: [], freeze: 0, splats: 0, memoryStart: 0, warm: 0, clock: 0, there: false, grass: island.place(44, -island.side * 2), boars: null };
      // They wait where the run ends, so they are made by then.
      if (seconds < 100) run.boars = herd(core, run.grass);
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
      run.boars?.remove();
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
    menu(`<h2>Speed test</h2><p>Walks by itself from the beach to the temple and into the meadow, then looks at the heaviest view. Leave the phone alone while it runs. Nothing is sent anywhere.</p><div class="row">${AGAIN.replace('<button', '<button class="main"')}</div>`);

    return {
      get running() { return Boolean(run); },
      step(dt) {
        if (!run) return;
        run.t += dt / core.speed;
        if (!run.memoryStart && run.t > 5) run.memoryStart = shared.memory().total;
        const p = state.player, { island } = shared.scene, input = core.get('input');
        // The heaviest view for the last quarter: standing in the tall grass, turning slowly, with six boars
        // running around you.
        if (run.seconds < 100 && run.t > run.seconds * 0.75) {
          p.x = run.grass.x; p.z = run.grass.z;
          if (!run.there) { run.there = true; p.y = island.floor(p.x, p.z); }
          run.boars.step(dt);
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
      stop() { run?.boars?.remove(); section.removeEventListener('click', click); off(); section.hidden = true; },
    };
  },
};
