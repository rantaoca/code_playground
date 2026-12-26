// Presses that nobody has used yet, each with the moment it was made. Rules ask in fixed steps and get the game time of
// that moment, so a press counts from when the finger touched, not from when the next picture was drawn.
// No browser in here, so the tests can press buttons.
export class Presses {
  constructor(core) { this.core = core; this.list = []; }

  // time is on the clock of performance.now(). Some browsers count event times from somewhere else: then now is the best
  // guess.
  add(action, time, more = null, now = this.core.now()) {
    const real = time <= now + 1 && time > now - 1000 ? time : now, press = { action, time: real, ...more };
    this.list.push(press);
    if (this.list.length > 12) this.list.shift();
    return press;
  }

  // The oldest press of an action that is due and at most `memory` seconds of game time old. Its `at` is the game time
  // it was made. With keep, it stays in the list.
  take(action, memory, keep = false) {
    const { core, list } = this;
    if (!list.length) return null;
    const { clock } = core.state;
    for (let i = 0; i < list.length; i++) {
      const press = list[i];
      if (press.action !== action) continue;
      const at = core.when(press.time);
      if (at > clock + 1e-9) continue; // made later than this step
      if (clock - at > memory) { list.splice(i--, 1); continue; }
      if (!keep) list.splice(i, 1);
      press.at = at;
      return press;
    }
    return null;
  }

  clear() { this.list.length = 0; }
}
