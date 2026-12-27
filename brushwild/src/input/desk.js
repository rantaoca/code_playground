// Mouse and keyboard. The mouse is captured while playing. Where that isn't possible, drag to look.
// Left button attacks, along the way the mouse was moving. Right button parries.
const KEYS = { KeyW: [0, 1], KeyS: [0, -1], KeyA: [-1, 0], KeyD: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
const ACTIONS = { Space: 'dodge', KeyE: 'touch', KeyF: 'use', KeyQ: 'drop', KeyR: 'bait', KeyH: 'ask' };

export default function desk(core, input) {
  const layer = /** @type {HTMLElement} */ (document.querySelector('#touch')), held = new Set(), source = { x: 0, z: 0, stop };
  let dragging = false, captured = false, swayX = 0, swayY = 0, swayed = 0;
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
    if (KEYS[event.code]) { held.add(event.code); walk(); } else if (!event.repeat) { input.hold(ACTIONS[event.code], true); input.press(ACTIONS[event.code], event.timeStamp); }
  };
  const up = (event) => { if (held.delete(event.code)) walk(); if (ACTIONS[event.code]) input.hold(ACTIONS[event.code], false); };
  const letGo = () => { held.clear(); for (const code in ACTIONS) input.hold(ACTIONS[code], false); walk(); dragging = false; };
  const capture = () => {
    if (input.using === 'touch' || document.pointerLockElement === layer) return;
    try { /** @type {any} */ (layer.requestPointerLock())?.catch?.(() => {}); } catch { /* Not possible here: dragging still works. */ }
  };
  const press = (event) => {
    if (core.state.mode !== 'play') return;
    input.use('keys'); dragging = true; capture();
    if (event.button === 2) input.press('parry', event.timeStamp);
    if (event.button !== 0 || core.state.hands.right !== 'knife') return;
    const l = event.timeStamp - swayed < 120 ? Math.hypot(swayX, swayY) : 0;
    input.press('attack', event.timeStamp, l > 6 ? { x: swayX / l, y: -swayY / l } : null);
  };
  const release = () => { dragging = false; };
  const move = (event) => {
    if (event.pointerType !== 'mouse' || !(captured || dragging)) return;
    const keep = Math.exp((swayed - event.timeStamp) / 60);
    swayX = swayX * keep + event.movementX; swayY = swayY * keep + event.movementY; swayed = event.timeStamp;
    const { look } = core.tuning.input.mouse;
    // Some browsers report one huge jump right after the mouse is captured.
    if (Math.abs(event.movementX) < 400 && Math.abs(event.movementY) < 400) input.turn(event.movementX * look, event.movementY * look);
  };
  const lock = () => {
    const now = document.pointerLockElement === layer;
    if (captured && !now && core.state.mode === 'play') core.setMode('pause'); // Escape frees the mouse and pauses.
    captured = now;
    // Browsers take a moment to capture the mouse. If you paused in the meantime, the menu needs it back.
    if (now && core.state.mode !== 'play') document.exitPointerLock();
  };
  const list = /** @type {[EventTarget, string, any][]} */ ([[window, 'keydown', down], [window, 'keyup', up], [window, 'blur', letGo], [layer, 'mousedown', press], [window, 'mouseup', release], [layer, 'contextmenu', (event) => event.preventDefault()], [window, 'pointermove', move], [document, 'pointerlockchange', lock]]);
  for (const [on, name, run] of list) on.addEventListener(name, run);
  const off = core.on('mode', (mode) => {
    letGo();
    if (mode === 'play') { if (input.using === 'keys') capture(); } else if (captured) document.exitPointerLock();
  });
  function stop() { for (const [on, name, run] of list) on.removeEventListener(name, run); off(); }
  return source;
}
