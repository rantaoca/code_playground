// Touch: a floating thumbstick on the left, looking around on the right, and a quick flick on the left to dodge.
export default function touch(core, input) {
  const layer = document.querySelector('#touch'), ring = /** @type {HTMLElement} */ (document.querySelector('#stick')), knob = /** @type {HTMLElement} */ (ring.firstElementChild);
  const source = { x: 0, z: 0, stop };
  const RADIUS = 52;
  let walk = null, look = null;
  const flick = (dx, dy, time) => { const l = Math.hypot(dx, dy); input.press('dodge', time, { x: dx / l, z: -dy / l }); };

  function start(event) {
    event.preventDefault();
    input.use('touch');
    const { edge } = core.tuning.input.touch;
    for (const t of event.changedTouches) {
      // Phones use swipes from the side edges to go back.
      if (t.clientX < edge || t.clientX > innerWidth - edge) continue;
      const finger = { id: t.identifier, x: t.clientX, y: t.clientY, ax: t.clientX, ay: t.clientY, time: event.timeStamp, flicked: false };
      if (t.clientX < innerWidth / 2) {
        if (walk) continue;
        walk = finger;
        ring.style.transform = `translate(${t.clientX}px, ${t.clientY}px)`;
        knob.style.transform = '';
        ring.classList.add('on');
      } else if (!look) look = finger;
    }
  }

  function move(event) {
    event.preventDefault();
    const { flickFar, flickTime, look: speed } = core.tuning.input.touch;
    for (const t of event.changedTouches) {
      if (look?.id === t.identifier) {
        const turn = speed * 390 / Math.min(innerWidth, innerHeight);
        input.turn((t.clientX - look.x) * turn, (t.clientY - look.y) * turn);
        look.x = t.clientX; look.y = t.clientY;
      } else if (walk?.id === t.identifier) {
        let dx = t.clientX - walk.ax, dy = t.clientY - walk.ay;
        const far = Math.hypot(dx, dy);
        // Fast and far: a dodge, decided while the finger is still moving.
        if (!walk.flicked && far > flickFar && event.timeStamp - walk.time < flickTime) { walk.flicked = true; flick(dx, dy, event.timeStamp); }
        if (far > RADIUS) { // The stick follows a finger that goes too far.
          walk.ax += dx * (1 - RADIUS / far); walk.ay += dy * (1 - RADIUS / far);
          dx *= RADIUS / far; dy *= RADIUS / far;
          ring.style.transform = `translate(${walk.ax}px, ${walk.ay}px)`;
        }
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
        const push = Math.max(0, Math.min(1, (Math.hypot(dx, dy) - 6) / (RADIUS - 12))), l = Math.hypot(dx, dy) || 1;
        source.x = dx / l * push; source.z = -dy / l * push;
        walk.x = t.clientX; walk.y = t.clientY;
      }
    }
  }

  function end(event) {
    event.preventDefault();
    for (const t of event.changedTouches) {
      if (look?.id === t.identifier) look = null;
      if (walk?.id !== t.identifier) continue;
      const dx = t.clientX - walk.ax, dy = t.clientY - walk.ay, { liftFar, liftTime } = core.tuning.input.touch;
      if (!walk.flicked && event.type === 'touchend' && event.timeStamp - walk.time < liftTime && Math.hypot(dx, dy) > liftFar) flick(dx, dy, event.timeStamp);
      walk = null; source.x = source.z = 0;
      ring.classList.remove('on');
    }
  }

  // Nothing on the page may scroll, zoom or be selected while playing.
  const never = (event) => event.preventDefault();
  const list = /** @type {[EventTarget, string, any][]} */ ([[layer, 'touchstart', start], [layer, 'touchmove', move], [layer, 'touchend', end], [layer, 'touchcancel', end], [document, 'gesturestart', never], [document, 'dblclick', never], [layer, 'contextmenu', never]]);
  for (const [on, name, run] of list) on.addEventListener(name, run, { passive: false });
  const off = core.on('mode', () => { walk = look = null; source.x = source.z = 0; ring.classList.remove('on'); });
  function stop() { for (const [on, name, run] of list) on.removeEventListener(name, run); off(); }
  return source;
}
