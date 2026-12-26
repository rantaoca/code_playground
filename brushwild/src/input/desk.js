// Mouse and keyboard. The mouse is captured while playing. Where that isn't possible, drag to look.
const KEYS = { KeyW: [0, 1], KeyS: [0, -1], KeyA: [-1, 0], KeyD: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
const ACTIONS = { Space: 'dodge', KeyE: 'touch' };

export default function desk(core, input) {
  const layer = /** @type {HTMLElement} */ (document.querySelector('#touch')), held = new Set(), source = { x: 0, z: 0, stop };
  let dragging = false, captured = false;
  const walk = () => {
    let x = 0, z = 0;
    for (const key of held) { x += KEYS[key][0]; z += KEYS[key][1]; }
    const l = Math.max(1, Math.hypot(x, z));
    source.x = x / l; source.z = z / l;
  };
  const down = (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === 'Escape' || event.code === 'KeyP') { if (!event.repeat && core.state.mode === 'play') core.setMode('pause'); return; }
    if (core.state.mode !== 'play') return;
    if (!KEYS[event.code] && !ACTIONS[event.code]) return;
    event.preventDefault();
    input.use('keys');
    if (KEYS[event.code]) { held.add(event.code); walk(); } else if (!event.repeat) input.press(ACTIONS[event.code], event.timeStamp);
  };
  const up = (event) => { if (held.delete(event.code)) walk(); };
  const letGo = () => { held.clear(); walk(); dragging = false; };
  const capture = () => {
    if (input.using === 'touch' || document.pointerLockElement === layer) return;
    try { /** @type {any} */ (layer.requestPointerLock())?.catch?.(() => {}); } catch { /* Not possible here: dragging still works. */ }
  };
  const press = (event) => { if (event.pointerType !== 'mouse' || core.state.mode !== 'play') return; input.use('keys'); dragging = true; capture(); };
  const release = () => { dragging = false; };
  const move = (event) => {
    if (event.pointerType !== 'mouse' || !(captured || dragging)) return;
    const { look } = core.tuning.input.mouse;
    // Some browsers report one huge jump right after the mouse is captured.
    if (Math.abs(event.movementX) < 400 && Math.abs(event.movementY) < 400) input.turn(event.movementX * look, event.movementY * look);
  };
  const lock = () => {
    const now = document.pointerLockElement === layer;
    if (captured && !now && core.state.mode === 'play') core.setMode('pause'); // Escape frees the mouse and pauses.
    captured = now;
  };
  const list = /** @type {[EventTarget, string, any][]} */ ([[window, 'keydown', down], [window, 'keyup', up], [window, 'blur', letGo], [layer, 'pointerdown', press], [window, 'pointerup', release], [window, 'pointermove', move], [document, 'pointerlockchange', lock]]);
  for (const [on, name, run] of list) on.addEventListener(name, run);
  const off = core.on('mode', (mode) => {
    letGo();
    if (mode === 'play') { if (input.using === 'keys') capture(); } else if (captured) document.exitPointerLock();
  });
  function stop() { for (const [on, name, run] of list) on.removeEventListener(name, run); off(); }
  return source;
}
