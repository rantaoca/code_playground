// Turns touch, mouse and keyboard, and controller into the same actions. The rest of the game only sees this:
//   input.x, input.z   where to walk, -1 to 1: right and ahead
//   input.turnX, turnY how far the view should turn since last asked, in radians. Read with takeTurn().
//   input.take(action) a press that nobody used yet, made at most `memory` ms ago. Its `at` is the game time of the press.
//   input.holding(action) whether the button for it is still down
// The actions: attack (with x and y, the way of the swipe), parry, dodge (with x and z, the way to go), touch, and for what
// the left hand holds use, drop and bait. ask is the ? button.
import desk from './desk.js';
import pad from './pad.js';
import { Presses } from './presses.js';
import touch from './touch.js';

export default {
  name: 'input',
  order: 10,
  start(core) {
    const presses = new Presses(core), sources = [], down = new Set();
    let turnX = 0, turnY = 0;
    const input = {
      x: 0, z: 0,
      get using() { return core.shared.using; },
      // The device that was used last decides which controls the game shows.
      use(name) { if (core.shared.using !== name) { core.shared.using = name; core.emit('using', name); } },
      turn(x, y) { if (core.state.mode === 'play') { turnX += x; turnY += y; } },
      takeTurn(out) { out.x = turnX; out.y = turnY; turnX = turnY = 0; return out; },
      // time is when the finger or key went down, on the clock of performance.now().
      press(action, time = core.now(), more = null) {
        if (core.state.mode === 'play') presses.add(action, time, more);
        core.emit('press', action);
      },
      hold(action, yes) { if (yes) down.add(action); else down.delete(action); },
      holding: (action) => down.has(action),
      // With keep, the press stays where it is: whoever is busy can see that it waits.
      take: (action, keep = false) => presses.take(action, core.tuning.input.memory / 1000, keep),
      step() {
        // The source with the longest push wins, so a resting thumbstick never fights the keyboard.
        input.x = input.z = 0;
        for (const source of sources) if (Math.hypot(source.x, source.z) > Math.hypot(input.x, input.z)) { input.x = source.x; input.z = source.z; }
      },
      frame(dt) { for (const source of sources) source.poll?.(dt); },
      stop() { off(); for (const source of sources) source.stop(); },
    };
    const off = core.on('mode', () => { presses.clear(); down.clear(); });
    core.shared.using ??= core.shared.device.phone ? 'touch' : 'keys';
    for (const make of [touch, desk, pad]) sources.push(make(core, input));
    return input;
  },
};
