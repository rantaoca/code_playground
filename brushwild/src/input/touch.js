// Touch. Left side: a floating thumbstick, and a quick flick to dodge. Right side: drag to look, always, also in a fight.
// A short tap attacks: anywhere on the right, or on an animal wherever it is. A double tap on your left hand opens its menu.
// Whether a finger taps or drags is decided when it lifts, by time and distance.
import { animalAt, handArea, within } from './aim.js';

export default function touch(core, input) {
  const layer = document.querySelector('#touch'), ring = /** @type {HTMLElement} */ (document.querySelector('#stick')), knob = /** @type {HTMLElement} */ (ring.firstElementChild), button = document.querySelector('#parry');
  const source = { x: 0, z: 0, stop };
  const RADIUS = 52;
  let walk = null, lastTap = -1e9;
  const looks = []; // the fingers that look around, at most two
  const flick = (dx, dy, time) => { const l = Math.hypot(dx, dy); input.press('dodge', time, { x: dx / l, z: -dy / l }); };

  function start(event) {
    event.preventDefault();
    input.use('touch');
    const { edge } = core.tuning.input.touch, area = handArea(core);
    const about = { used: false };
    core.emit('finger', about); // it may only have closed something
    for (const t of event.changedTouches) {
      // Phones use swipes from the side edges to go back.
      if (t.clientX < edge || t.clientX > innerWidth - edge) continue;
      const finger = { id: t.identifier, x: t.clientX, y: t.clientY, ax: t.clientX, ay: t.clientY, dx: 0, dy: 0, time: event.timeStamp, far: 0, flicked: false, trail: [], hand: within(area, t.clientX, t.clientY), used: about.used };
      if (t.clientX < innerWidth / 2) {
        if (walk) continue;
        walk = finger;
        ring.style.transform = `translate(${t.clientX}px, ${t.clientY}px)`;
        knob.style.transform = '';
        if (!finger.hand) ring.classList.add('on');
      } else if (looks.length < 2) looks.push(finger);
    }
  }

  function move(event) {
    event.preventDefault();
    const { flickFar, flickTime, heldFar, tapFar, tapTime, look: speed } = core.tuning.input.touch, turn = speed * 390 / Math.min(innerWidth, innerHeight);
    for (const t of event.changedTouches) {
      const one = looks.find((l) => l.id === t.identifier) ?? (walk?.id === t.identifier ? walk : null);
      if (!one) continue;
      one.dx += t.clientX - one.x; one.dy += t.clientY - one.y; one.x = t.clientX; one.y = t.clientY;
      one.far = Math.max(one.far, Math.hypot(one.x - one.ax, one.y - one.ay));
      if (one !== walk) {
        // A tap that trembles doesn't turn the view. Once it is a drag, nothing of its way is lost.
        if (one.far < 6 && event.timeStamp - one.time < tapTime) continue;
        input.turn(one.dx * turn / looks.length, one.dy * turn / looks.length); one.dx = one.dy = 0;
        continue;
      }
      let dx = walk.x - walk.ax, dy = walk.y - walk.ay;
      const far = Math.hypot(dx, dy);
      // On your hand it may still become a double tap, so walking starts a little later there.
      if (walk.hand && walk.far < tapFar) continue;
      ring.classList.add('on');
      // Fast and far: a dodge, decided while the finger is still moving. It counts from when the finger touched, or
      // for a thumb that was already walking, from when the jerk began.
      if (!walk.flicked && far > flickFar && event.timeStamp - walk.time < flickTime) { walk.flicked = true; flick(dx, dy, walk.time); }
      const { trail } = walk;
      while (trail.length && event.timeStamp - trail[0].t > flickTime) trail.shift();
      if (event.timeStamp - walk.time > flickTime && trail.length) {
        const jx = walk.x - trail[0].x, jy = walk.y - trail[0].y;
        if (Math.hypot(jx, jy) > heldFar) { flick(jx, jy, trail[0].t); trail.length = 0; }
      }
      trail.push({ x: walk.x, y: walk.y, t: event.timeStamp });
      if (far > RADIUS) { // The stick follows a finger that goes too far.
        walk.ax += dx * (1 - RADIUS / far); walk.ay += dy * (1 - RADIUS / far);
        dx *= RADIUS / far; dy *= RADIUS / far;
        ring.style.transform = `translate(${walk.ax}px, ${walk.ay}px)`;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const push = Math.max(0, Math.min(1, (Math.hypot(dx, dy) - 6) / (RADIUS - 12))), l = Math.hypot(dx, dy) || 1;
      source.x = dx / l * push; source.z = -dy / l * push;
    }
  }

  // Twice on your hand opens its menu, and never does anything else there. Anywhere else, one tap attacks.
  function tapped(one, time) {
    const { twice } = core.tuning.input.touch;
    if (one.used) return;
    if (one.hand) { if (time - lastTap < twice) { lastTap = -1e9; core.emit('hand'); } else lastTap = time; return; }
    if (core.state.hands.right === 'knife' && (one !== walk || animalAt(core, one.x, one.y))) input.press('attack', time);
  }

  function end(event) {
    event.preventDefault();
    const { liftFar, liftTime, tapFar, tapTime } = core.tuning.input.touch;
    for (const t of event.changedTouches) {
      const i = looks.findIndex((l) => l.id === t.identifier), one = i >= 0 ? looks.splice(i, 1)[0] : walk?.id === t.identifier ? walk : null;
      if (!one) continue;
      const lifted = event.type === 'touchend', long = event.timeStamp - one.time;
      if (lifted && long < tapTime && one.far < tapFar) tapped(one, event.timeStamp);
      if (one !== walk) continue;
      const dx = walk.x - walk.ax, dy = walk.y - walk.ay;
      if (lifted && !walk.flicked && long < liftTime && Math.hypot(dx, dy) > liftFar) flick(dx, dy, walk.time);
      walk = null; source.x = source.z = 0;
      ring.classList.remove('on');
    }
  }

  const parry = (event) => { event.preventDefault(); input.use('touch'); if (event.type === 'touchstart') input.press('parry', event.timeStamp); button.classList.toggle('down', event.type === 'touchstart'); };
  // Nothing on the page may scroll, zoom or be selected while playing.
  const never = (event) => event.preventDefault();
  const list = /** @type {[EventTarget, string, any][]} */ ([[layer, 'touchstart', start], [layer, 'touchmove', move], [layer, 'touchend', end], [layer, 'touchcancel', end], [button, 'touchstart', parry], [button, 'touchend', parry], [button, 'touchcancel', parry], [button, 'touchmove', never], [document, 'gesturestart', never], [document, 'dblclick', never], [layer, 'contextmenu', never]]);
  for (const [on, name, run] of list) on.addEventListener(name, run, { passive: false });
  const off = core.on('mode', () => { walk = null; looks.length = 0; source.x = source.z = 0; ring.classList.remove('on'); button.classList.remove('down'); });
  function stop() { for (const [on, name, run] of list) on.removeEventListener(name, run); off(); }
  return source;
}
