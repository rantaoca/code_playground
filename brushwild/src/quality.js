// Decides how much to draw from how long frames take. No drawing and no browser in here, so tests can run it.
//
// It walks up and down a ladder of levels. Going down gives things up in this order: resolution, number of splats,
// then far grass and mist. If the lowest level still can't hold 60 fps, it settles for an even 30 and climbs back.
//
// A power saving mode shows 30 pictures a second, however little there is to draw. A slow game on a normal screen looks just the
// same from here. So before it gives anything up, it asks: it leaves a few turns undrawn. If the screen then turns faster, it was
// the game. If it doesn't, 33 ms is all the time there is, and the quality stays.

const SLOW = 28; // ms: no screen with 60 pictures a second takes this long for one that isn't drawn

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
    this.may = true; // false in a fight, where a picture that stands still would hurt
    this.asking = 0; // turns that are still left undrawn
    this.heard = 0; // how long the last one took
    this.askIn = 0; this.asked = 0; // seconds until it may ask again, and how often the answer was no
    this.start = this.level;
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
    this.askIn -= ms / 1000;
    if (this.asking) return this.may ? this.listen(ms) : this.hush();
    this.turns[this.turn++ % 60] = ms;
    if (this.turn % 60 === 0) this.measureScreen();
    if (this.held) return false;
    if (this.turn % 60 === 0 && (this.period > 30 || this.locked) && this.even()) return this.ask(this.period > 30 ? 2 : 6);
    this.frames++; this.total += ms; this.sinceUp += ms / 1000;
    if (ms > this.period * 1.45) this.late++;
    // Very slow: act at once.
    if (this.frames >= 8 && this.total / this.frames > this.period * 2.2) return this.lower(2);
    if (this.total < 700) return false;
    const share = this.late / this.frames;
    this.frames = this.late = 0;
    this.smooth = share < 0.04 ? this.smooth + this.total / 1000 : 0;
    this.total = 0;
    if (share > 0.14) return this.lower(1);
    if (this.smooth >= this.wait) return this.up();
    return false;
  }

  // Whether the last turns took what they take on a screen with 30 pictures a second, and it's time to find out.
  even() {
    if (!this.may || this.askIn > 0 || this.turn < 8) return false;
    let sum = 0; for (let i = 1; i <= 8; i++) sum += this.turns[(this.turn - i) % 60];
    return sum / 8 > 30 && sum / 8 < 38;
  }

  ask(turns) { this.asking = turns; this.heard = 0; this.reset(); this.setRest(); return true; }

  // Stops asking, because every picture counts now.
  hush() { if (!this.asking) return false; this.asking = 0; this.setRest(); return true; }

  // Two turns in a row that are quicker are enough to know that the screen can do more. One alone can follow a late one.
  listen(ms) {
    const slow = !this.heard || this.heard + ms > SLOW * 1.8, news = slow !== this.period > 30;
    this.heard = ms;
    if (slow && --this.asking) return false;
    this.asking = 0;
    this.asked = slow ? 0 : this.asked + 1;
    this.askIn = slow ? 120 : Math.min(600, 30 * 2 ** this.asked);
    this.period = slow ? 33.3 : 16.7;
    if (slow && news) { this.locked = false; this.level = Math.min(this.level, this.start); this.wait = this.patience; }
    this.reset(); this.setRest();
    return true;
  }

  lower(steps) { return this.period < 30 && this.even() ? this.ask(6) : this.down(steps); }

  // 120 Hz screens turn twice as often. The game still aims for 60 pictures a second.
  measureScreen() {
    const sorted = [...this.turns].sort((a, b) => a - b), usual = sorted[9];
    this.period = usual < 10 ? 8.33 : usual < 13 ? 11.1 : this.period > 30 && sorted[30] > SLOW ? 33.3 : 16.7;
    this.setRest();
  }

  setRest() { this.rest = this.asking ? Infinity : Math.max(1, Math.round(16.7 / this.period)) * (this.locked ? 2 : 1); }

  down(steps) {
    // A step up that failed quickly: wait longer before the next try.
    if (this.sinceUp < 6) this.wait = Math.min(this.wait * 2, this.patience * 16);
    this.reset();
    if (this.level < this.levels.length - 1) { this.level = Math.min(this.levels.length - 1, this.level + steps); return true; }
    if (this.locked || this.period > 30) return false; // no less than 30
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
