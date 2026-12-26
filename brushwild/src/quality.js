// Decides how much to draw from how long frames take. No drawing and no browser in here, so tests can run it.
//
// It walks up and down a ladder of levels. Going down gives things up in this order: resolution, number of splats,
// then far grass and mist. If the lowest level still can't hold 60 fps, it settles for an even 30 and climbs back.
export class Quality {
  constructor({ levels, start, patience }) {
    this.levels = levels; // best first: { scale, splats, far }
    this.level = Math.min(levels.length - 1, Math.max(0, start));
    this.patience = patience; // seconds of smooth frames before trying a better level
    this.wait = patience;
    this.rest = 1; // draw every n-th turn of the screen
    this.locked = false; // true at 30 fps
    this.period = 16.7; // how often the screen turns, in ms
    this.detail = 1;
    this.held = false; // tests and screenshots can hold the level
    this.reset();
    this.sinceUp = 1e9;
    this.turns = new Float32Array(60);
    this.turn = 0;
  }

  get now() { return this.levels[this.level]; }
  get target() { return this.period * this.rest; }

  reset() { this.frames = 0; this.late = 0; this.total = 0; this.smooth = 0; }

  // Call on every turn of the screen with the time since the last one, in ms. Returns true if something changed.
  beat(ms) {
    if (ms > 400) { this.reset(); return false; } // The page was asleep, or something loaded once.
    this.turns[this.turn++ % 60] = ms;
    if (this.turn % 60 === 0) this.measureScreen();
    if (this.held) return false;
    this.frames++; this.total += ms; this.sinceUp += ms / 1000;
    if (ms > this.period * 1.45) this.late++;
    // Very slow: act at once.
    if (this.frames >= 8 && this.total / this.frames > this.period * 2.2) return this.down(2);
    if (this.total < 700) return false;
    const share = this.late / this.frames;
    this.frames = this.late = 0;
    this.smooth = share < 0.04 ? this.smooth + this.total / 1000 : 0;
    this.total = 0;
    if (share > 0.14) return this.down(1);
    if (this.smooth >= this.wait) return this.up();
    return false;
  }

  // 120 Hz screens turn twice as often. The game still aims for 60 pictures a second.
  measureScreen() {
    const sorted = [...this.turns].sort((a, b) => a - b), usual = sorted[9];
    this.period = usual < 10 ? 8.33 : usual < 13 ? 11.1 : 16.7;
    this.setRest();
  }

  setRest() { this.rest = Math.max(1, Math.round(16.7 / this.period)) * (this.locked ? 2 : 1); }

  down(steps) {
    // A step up that failed quickly: wait longer before the next try.
    if (this.sinceUp < 6) this.wait = Math.min(this.wait * 2, this.patience * 16);
    this.reset();
    if (this.level < this.levels.length - 1) { this.level = Math.min(this.levels.length - 1, this.level + steps); return true; }
    if (this.locked) return false;
    this.locked = true;
    this.setRest();
    return true;
  }

  up() {
    this.reset();
    this.sinceUp = 0;
    if (this.level > 0) { this.level--; return true; }
    if (!this.locked) return false;
    // Everything fits at 30 fps: try 60 again, from the middle of the ladder.
    this.locked = false;
    this.level = Math.floor(this.levels.length / 2);
    this.setRest();
    return true;
  }

  // Turns the splats really drawn into how far strokes reach. It moves slowly, so strokes fade and never pop.
  // It aims well under the limit, because walking into dense plants adds splats faster than it reacts.
  fit(drawn, dt, drawnWith = this.detail, mayGrow = true) {
    const { splats } = this.now, goal = Math.min(1.35, Math.sqrt(splats / 300000));
    let want = goal;
    if (drawn > splats * 0.88) want = Math.min(goal, drawnWith * Math.sqrt((splats * 0.83) / drawn));
    else if (this.detail < goal && drawn > splats * 0.77) want = Math.min(goal, drawnWith);
    // Looking at the sky or your feet says little about what comes next.
    if (!mayGrow) want = Math.min(want, this.detail);
    const step = want < this.detail ? 0.5 * dt : 0.12 * dt;
    this.detail += Math.max(-step, Math.min(step, want - this.detail));
    return this.detail;
  }
}
