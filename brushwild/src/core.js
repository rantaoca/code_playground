// Owns all game state and the main loop. Everything else is a module that plugs in here and can be
// replaced while the game runs.
//
// A module is an object: { name, order, after, start(core) }. Lower orders run first in every step and frame.
// after names the modules it builds on: when one of those is replaced, this one starts again too.
// start returns any of these:
//   step(dt)          game rules, always run in equal steps of 1/120 s, only while playing
//   frame(dt, blend)  once per picture. blend says how far we are between the last two steps
//   file(path, value) a data file or shader it may care about has changed
//   resize(w, h)      the window changed size
//   stop()            clean up: the module is being replaced
// Anything else it returns is its public side, reached with core.get(name).
// Lasting facts belong in core.state, so a replaced module carries on where the old one was.

import { newQuest } from './quest/rules.js';

export const STEP = 1 / 120;
const PAST = 128;

export function newState(seed) {
  return {
    seed,
    mode: 'title', // title, play, pause, or hidden while nobody can see the page
    clock: 0, // seconds of game time
    player: null, // where you are and how you move. Set by the player module.
    hands: { right: null, left: null },
    things: {}, // things lying in the world, by name
    settings: { view: 1, bob: true, relaxed: false, sound: true, practised: false, taught: {} },
    quest: newQuest(), // letters, offerings, walls and parts: see src/quest/rules.js
    won: {}, // fights won against each kind, let go or beaten. They get harder with it
    tally: { beaten: 0, spared: 0, fled: 0, woken: 0, drunk: 0, dropped: 0 }, // kept quietly
  };
}

export class Core {
  constructor({ files, state, onError = console.error }) {
    this.files = files; // every data file and shader, by path
    this.state = state;
    this.onError = onError;
    this.modules = new Map(); // name -> { module, live, last, strikes }, in the order they run
    this.listeners = new Map();
    this.speed = 1; // tests can speed up game time
    this.drawing = true; // tests can leave out the drawing
    this.shared = {}; // services that are not saved: the scene, the renderer
    this.work = 0; // milliseconds of our own work in the last frame
    this.lag = 0;
    this.lastTime = 0;
    this.lastDrawn = 0;
    this.rest = 1; // draw every frame (1) or every second one (2)
    this.beat = 0;
    this.ready = false; // true once the land around you has loaded
    this.next = 0;
    this.slow = 0; // tests can add this many milliseconds to every frame
    this.pace = 1; // how fast game time runs. A perfect dodge slows it down.
    this.frozen = 0; // real seconds for which game time still stands still
    this.past = { real: new Float64Array(PAST), game: new Float64Array(PAST), cost: new Float64Array(PAST), n: 0 }; // when the last steps were
  }

  get tuning() { return this.files['tuning.json']; }
  get(name) { return this.modules.get(name)?.live; }

  on(event, listener) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(listener);
    return () => this.listeners.get(event).delete(listener);
  }

  emit(event, detail) { this.listeners.get(event)?.forEach((listener) => listener(detail)); }

  // Plugs a module in, or swaps it for a new version. If the new one fails to start, the old one comes back.
  use(module) {
    const { name } = module, old = this.modules.get(name);
    const built = this.builtOn(name);
    for (const entry of [...built].reverse().concat(old ?? [])) try { entry?.live.stop?.(); } catch (error) { this.onError(error, name); }
    let worked = true;
    try {
      this.modules.set(name, { module, live: module.start(this) ?? {}, last: old?.module ?? null, strikes: 0 });
    } catch (error) {
      this.onError(error, name);
      worked = false;
      if (old) this.modules.set(name, { ...old, live: old.module.start(this) ?? {} });
    }
    for (const entry of built) try { entry.live = entry.module.start(this) ?? {}; } catch (error) { this.onError(error, entry.module.name); }
    this.modules = new Map([...this.modules].sort((a, b) => (a[1].module.order ?? 50) - (b[1].module.order ?? 50)));
    return worked;
  }

  // Every module that builds on this one, directly or through another, each after the ones it needs itself.
  builtOn(name) {
    const entries = [...this.modules.values()], needs = new Set([name]), found = [];
    for (let grew = true; grew;) {
      grew = false;
      for (const { module } of entries) if (!needs.has(module.name) && module.after?.some((n) => needs.has(n))) { needs.add(module.name); grew = true; }
    }
    needs.delete(name);
    while (needs.size) for (const entry of entries) {
      if (!needs.has(entry.module.name) || entry.module.after.some((n) => needs.has(n))) continue;
      needs.delete(entry.module.name); found.push(entry);
    }
    return found;
  }

  // Calls one function of every module. A module that breaks while running is swapped back to its last good version.
  each(method, a, b) {
    for (const [name, entry] of this.modules) {
      const run = entry.live[method];
      if (!run) continue;
      try { run.call(entry.live, a, b); } catch (error) {
        if (entry.strikes++ === 0) this.onError(error, name);
        if (entry.last) { const back = entry.last; entry.last = null; this.use(back); }
      }
    }
  }

  // A file changed on disk (only happens with the local dev server).
  setFile(path, value) {
    this.files[path] = value;
    this.each('file', path, value);
  }

  setMode(mode) {
    if (this.state.mode === mode) return;
    this.state.mode = mode;
    this.emit('mode', mode);
  }

  now() { return performance.now(); } // checks that run the game on a made-up clock replace this

  // Stops game time for this many real seconds, or until thaw().
  freeze(seconds) { this.frozen = Math.max(this.frozen, seconds); this.emit('pace'); }
  thaw() { if (this.frozen) { this.frozen = 0; this.emit('pace'); } }
  setPace(pace) { if (pace !== this.pace) { this.pace = pace; this.emit('pace'); } }

  // The game time of a real moment, such as the one a finger touched, on the clock of performance.now().
  when(real) {
    const { past } = this, first = Math.max(0, past.n - PAST);
    let k = past.n - 1;
    if (k < 0) return this.state.clock;
    const last = k % PAST;
    if (real >= past.real[last]) return past.game[last] + (this.frozen > 0 ? 0 : (real - past.real[last]) / past.cost[last] * STEP);
    while (k > first && past.real[(k - 1) % PAST] >= real) k--;
    const i = k % PAST;
    return past.game[i] - Math.min(1, (past.real[i] - real) / past.cost[i]) * STEP;
  }

  // The real moment at which a game time comes, if nothing slows down or freezes until then.
  until(game) {
    const { past } = this, last = (past.n - 1) % PAST;
    return past.n ? past.real[last] + this.frozen * 1000 / this.speed + (game - past.game[last]) / this.pace * 1000 / this.speed : 0;
  }

  frame(now) {
    const since = this.lastTime ? now - this.lastTime : 16;
    this.lastTime = now;
    this.emit('beat', since);
    if (this.state.mode === 'hidden') return;
    // At 30 fps, skip every second turn of the screen.
    if (++this.beat % this.rest) return;
    const started = performance.now();
    if (this.slow) while (performance.now() - started < this.slow);
    const real = this.lastDrawn ? Math.min(0.1, Math.max(0, now - this.lastDrawn) / 1000) : 1 / 60, dt = real * this.speed;
    this.lastDrawn = now;
    if (this.state.mode === 'play') {
      // Freezes and slow motion are taken off the time that has passed, not off the picture. So every step falls on the
      // same moment, whatever the frame rate.
      this.lag += dt;
      for (;;) {
        if (this.frozen > 0) { const still = Math.min(this.frozen, this.lag); this.frozen -= still; this.lag -= still; if (this.frozen > 0) break; }
        const cost = STEP / this.pace;
        if (this.lag < cost - 1e-9) break;
        this.lag = Math.max(0, this.lag - cost); this.state.clock += STEP;
        const { past } = this, i = past.n++ % PAST;
        past.real[i] = now - this.lag * 1000 / this.speed; past.game[i] = this.state.clock; past.cost[i] = cost * 1000 / this.speed;
        this.each('step', STEP);
      }
    } else if (this.state.mode === 'title') this.state.clock += dt;
    this.each('frame', dt, Math.min(1, this.lag * this.pace / STEP));
    this.work = performance.now() - started;
    this.emit('worked', this.work);
  }

  run() {
    const turn = (now) => { this.next = requestAnimationFrame(turn); this.frame(now); };
    this.next = requestAnimationFrame(turn);
  }

  halt() { cancelAnimationFrame(this.next); }
}
