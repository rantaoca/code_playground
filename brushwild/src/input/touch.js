// Touch. Left side: a floating thumbstick, and a quick flick to dodge. Right side: drag to look, tap or swipe to attack.
// In a fight the view follows the animal, so there one finger only attacks and two fingers look.
export default function touch(core, input) {
  const layer = document.querySelector('#touch'), ring = /** @type {HTMLElement} */ (document.querySelector('#stick')), knob = /** @type {HTMLElement} */ (ring.firstElementChild), button = document.querySelector('#parry');
  const source = { x: 0, z: 0, stop, poll };
  const RADIUS = 52;
  let walk = null;
  const looks = []; // the fingers on the right, at most two
  const flick = (dx, dy, time) => { const l = Math.hypot(dx, dy); input.press('dodge', time, { x: dx / l, z: -dy / l }); };
  const armed = () => core.state.hands.right === 'knife', fighting = () => Boolean(core.shared.foe);
  const attack = (finger, dx, dy, time) => {
    const l = Math.hypot(dx, dy);
    finger.done = true; finger.dx = finger.dy = 0;
    input.press('attack', time, l > 8 ? { x: dx / l, y: -dy / l } : null);
  };

  function start(event) {
    event.preventDefault();
    input.use('touch');
    const { edge } = core.tuning.input.touch;
    for (const t of event.changedTouches) {
      // Phones use swipes from the side edges to go back.
      if (t.clientX < edge || t.clientX > innerWidth - edge) continue;
      const finger = { id: t.identifier, x: t.clientX, y: t.clientY, ax: t.clientX, ay: t.clientY, time: event.timeStamp, flicked: false, trail: [] };
      if (t.clientX < innerWidth / 2) {
        if (walk) continue;
        walk = finger;
        ring.style.transform = `translate(${t.clientX}px, ${t.clientY}px)`;
        knob.style.transform = '';
        ring.classList.add('on');
      } else if (looks.length < 2) {
        // Not known yet whether it will look or attack: what it moves until then is kept in dx and dy.
        looks.push({ ...finger, looking: !armed(), done: false, dx: 0, dy: 0 });
        if (looks.length === 2) for (const one of looks) one.looking = !one.done;
      }
    }
  }

  // Decides whether a finger on the right looks or attacks: by its speed, as soon as its way is clear.
  function decide(one, time) {
    if (one.looking || one.done) return;
    const { swipeFar, swipeSpeed, lookAfter } = core.tuning.input.touch, dx = one.x - one.ax, dy = one.y - one.ay, far = Math.hypot(dx, dy), long = Math.max(1, time - one.time);
    if (far > swipeFar && (fighting() || far / long > swipeSpeed)) attack(one, dx, dy, time);
    else if (long > lookAfter) { if (fighting()) { if (far < 8) attack(one, 0, 0, time); } else one.looking = true; }
  }

  function move(event) {
    event.preventDefault();
    const { flickFar, flickTime, heldFar, look: speed } = core.tuning.input.touch, turn = speed * 390 / Math.min(innerWidth, innerHeight);
    for (const t of event.changedTouches) {
      const one = looks.find((l) => l.id === t.identifier);
      if (one) {
        one.dx += t.clientX - one.x; one.dy += t.clientY - one.y; one.x = t.clientX; one.y = t.clientY;
        decide(one, event.timeStamp);
        if (one.looking) { input.turn(one.dx * turn / looks.length, one.dy * turn / looks.length); one.dx = one.dy = 0; }
      } else if (walk?.id === t.identifier) {
        let dx = t.clientX - walk.ax, dy = t.clientY - walk.ay;
        const far = Math.hypot(dx, dy);
        // Fast and far: a dodge, decided while the finger is still moving. It counts from when the finger touched, or
        // for a thumb that was already walking, from when the jerk began.
        if (!walk.flicked && far > flickFar && event.timeStamp - walk.time < flickTime) { walk.flicked = true; flick(dx, dy, walk.time); }
        const { trail } = walk;
        while (trail.length && event.timeStamp - trail[0].t > flickTime) trail.shift();
        if (event.timeStamp - walk.time > flickTime && trail.length) {
          const jx = t.clientX - trail[0].x, jy = t.clientY - trail[0].y;
          if (Math.hypot(jx, jy) > heldFar) { flick(jx, jy, trail[0].t); trail.length = 0; }
        }
        trail.push({ x: t.clientX, y: t.clientY, t: event.timeStamp });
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
      const i = looks.findIndex((l) => l.id === t.identifier);
      if (i >= 0) {
        const [one] = looks.splice(i, 1), { tapTime } = core.tuning.input.touch;
        // A tap attacks straight ahead.
        if (!one.done && event.type === 'touchend' && armed() && event.timeStamp - one.time < tapTime && Math.hypot(one.x - one.ax, one.y - one.ay) < 14) attack(one, 0, 0, event.timeStamp);
      }
      if (walk?.id !== t.identifier) continue;
      const dx = t.clientX - walk.ax, dy = t.clientY - walk.ay, { liftFar, liftTime } = core.tuning.input.touch;
      if (!walk.flicked && event.type === 'touchend' && event.timeStamp - walk.time < liftTime && Math.hypot(dx, dy) > liftFar) flick(dx, dy, walk.time);
      walk = null; source.x = source.z = 0;
      ring.classList.remove('on');
    }
  }

  // A finger that rests in a fight is a tap: don't wait until it lifts. Elsewhere it is about to look.
  function poll() { if (looks.length === 1) decide(looks[0], performance.now()); }

  const parry = (event) => { event.preventDefault(); input.use('touch'); if (event.type === 'touchstart') input.press('parry', event.timeStamp); button.classList.toggle('down', event.type === 'touchstart'); };
  // Nothing on the page may scroll, zoom or be selected while playing.
  const never = (event) => event.preventDefault();
  const list = /** @type {[EventTarget, string, any][]} */ ([[layer, 'touchstart', start], [layer, 'touchmove', move], [layer, 'touchend', end], [layer, 'touchcancel', end], [button, 'touchstart', parry], [button, 'touchend', parry], [button, 'touchcancel', parry], [button, 'touchmove', never], [document, 'gesturestart', never], [document, 'dblclick', never], [layer, 'contextmenu', never]]);
  for (const [on, name, run] of list) on.addEventListener(name, run, { passive: false });
  const off = core.on('mode', () => { walk = null; looks.length = 0; source.x = source.z = 0; ring.classList.remove('on'); button.classList.remove('down'); });
  function stop() { for (const [on, name, run] of list) on.removeEventListener(name, run); off(); }
  return source;
}
