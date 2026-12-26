// Turns touch, mouse and keyboard, and controller into the same actions. The rest of the game only sees this:
//   input.x, input.z   where to walk, -1 to 1: right and ahead
//   input.turnX, turnY how far the view should turn since last asked, in radians. Read with takeTurn().
//   input.take(action) the newest press of an action that nobody used yet, pressed at most `memory` ms ago
import desk from './desk.js';
import pad from './pad.js';
import touch from './touch.js';

export default {
  name: 'input',
  order: 10,
  start(core) {
    const presses = [], sources = [];
    let turnX = 0, turnY = 0;
    const input = {
      x: 0, z: 0,
      get using() { return core.shared.using; },
      // The device that was used last decides which controls the game shows.
      use(name) { if (core.shared.using !== name) { core.shared.using = name; core.emit('using', name); } },
      turn(x, y) { if (core.state.mode === 'play') { turnX += x; turnY += y; } },
      takeTurn(out) { out.x = turnX; out.y = turnY; turnX = turnY = 0; return out; },
      // time is when the finger or key went down, on the clock of performance.now().
      press(action, time = performance.now(), more = null) {
        if (core.state.mode === 'play') presses.push({ action, time, ...more });
        core.emit('press', action);
      },
      take(action, memory = core.tuning.input.memory) {
        for (let i = presses.length - 1; i >= 0; i--) {
          if (presses[i].action !== action) continue;
          const [press] = presses.splice(i, 1);
          return performance.now() - press.time <= memory + 100 ? press : null;
        }
        return null;
      },
      step() {
        // The source with the longest push wins, so a resting thumbstick never fights the keyboard.
        input.x = input.z = 0;
        for (const source of sources) if (Math.hypot(source.x, source.z) > Math.hypot(input.x, input.z)) { input.x = source.x; input.z = source.z; }
      },
      frame(dt) { for (const source of sources) source.poll?.(dt); },
      stop() { for (const source of sources) source.stop(); },
    };
    core.shared.using ??= core.shared.device.phone ? 'touch' : 'keys';
    for (const make of [touch, desk, pad]) sources.push(make(core, input));
    return input;
  },
};
