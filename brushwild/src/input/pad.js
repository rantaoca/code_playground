// Xbox-style controller. Sticks are read once per frame. Buttons are read every few milliseconds, because a controller
// can't say when a button went down, and a frame is far too coarse to judge a parry by.
const BUTTONS = { 2: 'attack', 4: 'parry', 1: 'dodge', 0: 'touch', 12: 'use', 13: 'drop', 14: 'bait', 8: 'ask' }, START = 9, Y = 3;

export default function pad(core, input) {
  const source = { x: 0, z: 0, poll, stop() { clearInterval(often); } }, before = new Set();
  let often = 0, read = 0;
  const find = () => { for (const one of navigator.getGamepads?.() ?? []) if (one?.connected && one.axes.length >= 4) return one; return null; };
  // Sticks never rest exactly in the middle.
  const curve = (x, y, out) => {
    const { dead } = core.tuning.input.pad, l = Math.hypot(x, y), push = Math.min(1, Math.max(0, (l - dead) / (0.94 - dead)));
    out.x = l ? x / l * push : 0; out.y = l ? y / l * push : 0;
    return push;
  };
  const left = { x: 0, y: 0 }, right = { x: 0, y: 0 };
  function poll(dt) {
    const pad = find();
    if (!pad) { source.x = source.z = 0; clearInterval(often); often = 0; return; }
    often ||= Number(setInterval(buttons, 4));
    const moved = curve(pad.axes[0], pad.axes[1], left) + curve(pad.axes[2], pad.axes[3], right);
    if (moved > 0 && !input.touching) input.use('pad');
    source.x = left.x; source.z = -left.y;
    const { lookX, lookY } = core.tuning.input.pad, soft = Math.hypot(right.x, right.y);
    input.turn(right.x * soft * lookX * dt, right.y * soft * lookY * dt);
    buttons();
  }
  function buttons() {
    const pad = find(), now = performance.now(), time = pad?.timestamp > read && pad.timestamp <= now ? pad.timestamp : now;
    read = now;
    if (!pad || document.hidden) return;
    for (let i = 0; i < pad.buttons.length; i++) {
      if (!pad.buttons[i].pressed) { if (before.delete(i) && BUTTONS[i]) input.hold(BUTTONS[i], false); continue; }
      if (before.has(i)) continue;
      before.add(i);
      input.use('pad');
      if (core.state.mode !== 'play') { if (i === 0 || i === START) core.emit('confirm'); else if (i === Y) core.emit('mute'); } else if (i === START) core.setMode('pause'); else if (BUTTONS[i]) { input.hold(BUTTONS[i], true); input.press(BUTTONS[i], time); } else if (i === Y) core.emit('other');
    }
  }
  return source;
}
