// Xbox-style controller, read once per frame.
const BUTTONS = { 1: 'dodge', 0: 'touch' }, START = 9;

export default function pad(core, input) {
  const source = { x: 0, z: 0, poll, stop() {} }, before = new Set();
  // Sticks never rest exactly in the middle.
  const curve = (x, y, out) => {
    const { dead } = core.tuning.input.pad, l = Math.hypot(x, y), push = Math.min(1, Math.max(0, (l - dead) / (0.94 - dead)));
    out.x = l ? x / l * push : 0; out.y = l ? y / l * push : 0;
    return push;
  };
  const left = { x: 0, y: 0 }, right = { x: 0, y: 0 };
  function poll(dt) {
    let pad = null;
    for (const one of navigator.getGamepads?.() ?? []) if (one?.connected && one.axes.length >= 4) { pad = one; break; }
    if (!pad) { source.x = source.z = 0; return; }
    const moved = curve(pad.axes[0], pad.axes[1], left) + curve(pad.axes[2], pad.axes[3], right);
    if (moved > 0) input.use('pad');
    source.x = left.x; source.z = -left.y;
    const { lookX, lookY } = core.tuning.input.pad, soft = Math.hypot(right.x, right.y);
    input.turn(right.x * soft * lookX * dt, right.y * soft * lookY * dt);
    pad.buttons.forEach((button, i) => {
      if (!button.pressed) { before.delete(i); return; }
      if (before.has(i)) return;
      before.add(i);
      input.use('pad');
      if (core.state.mode !== 'play') { if (i === 0 || i === START) core.emit('confirm'); return; }
      if (i === START) core.setMode('pause');
      else if (BUTTONS[i]) input.press(BUTTONS[i], pad.timestamp || performance.now());
    });
  }
  return source;
}
