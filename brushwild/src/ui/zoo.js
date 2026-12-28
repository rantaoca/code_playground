// ?test=zoo: animals up close. Three sizes play every animation in a loop, or twenty stand side by side, or one shows its
// faces. Drag to look around, pinch or scroll to come closer. The checks use pose() to take their pictures.
import { takeOff } from '../animals/flight.js';
import { STEP } from '../core.js';
import { clamp, ease, mix, TAU } from '../lib/math.js';

const section = /** @type {HTMLElement} */ (document.getElementById('zoo'));
const SIZES = [0.7, 1, 1.5], LANES = [-1.75, -0.2, 1.75], PLAIN = 0xe9efe4;
const MOODS = ['calm', 'alert', 'angry', 'stunned', 'friendly'];

// The loop. go is a pace, play a move from the animal's file. Each kind shows those that it has.
const ALL = [
  { name: 'Idle', time: 3.2 }, { name: 'Look around', play: 'look', time: 3.8 }, { name: 'Sniff', play: 'sniff', time: 3.2 }, { name: 'Eat', play: 'eat', time: 4 }, { name: 'Drink', play: 'drink', time: 3 }, { name: 'Sleep', play: 'sleep', time: 4 }, { name: 'Shake', play: 'shake', time: 1.3 },
  { name: 'Walk', go: 'walk', time: 4 }, { name: 'Turn', turn: true, time: 2.6 }, { name: 'Trot', go: 'trot', time: 3 }, { name: 'Turn', turn: true, time: 2.6 },
  { name: 'Run', go: 'run', time: 2.4 }, { name: 'Turn', turn: true, time: 2.6 }, { name: 'Notice', play: 'notice', time: 2 }, { name: 'Greet', play: 'greet', time: 1.9 },
  { name: 'Tusk swipe', play: 'swipe', how: { hit: 0.95, strike: 0.13, after: 0.75 }, mood: 'angry', time: 1.9 }, { name: 'Swipe, parried', play: 'swipe', how: { hit: 0.95, strike: 0.13, after: 0.75 }, mood: 'angry', parried: 0.95, time: 2.4 },
  { name: 'Hook from the other side', play: 'hook', how: { hit: 0.95, strike: 0.13, after: 0.75 }, mood: 'angry', time: 1.9 }, { name: 'Stomp', play: 'stomp', how: { hit: 1.3, strike: 0.43, after: 0.8 }, mood: 'angry', time: 2.4 },
  { name: 'Charge', play: 'charge', how: { hit: 2.25, strike: 0.95, after: 0.7 }, mood: 'angry', dash: 1.3, time: 3.6 }, { name: 'Turn', turn: true, time: 2.6 },
  { name: 'Antlers', play: 'sweep', how: { hit: 0.95, strike: 0.17, after: 0.75 }, mood: 'angry', time: 1.9 }, { name: 'Kick', play: 'kick', how: { hit: 1.1, strike: 0.21, after: 0.7 }, mood: 'angry', time: 2.1 }, { name: 'Leap', play: 'leap', how: { hit: 1.4, strike: 0.67, after: 0.6 }, mood: 'angry', dash: 0.75, time: 2.8 },
  { name: 'Croak', play: 'croak', time: 2.1 }, { name: 'Lies in the water', play: 'lurk', time: 3.4 }, { name: 'Tongue', play: 'tongue', how: { hit: 1.1, strike: 0.2, after: 0.8 }, mood: 'angry', time: 2.2 }, { name: 'Body slam', play: 'slam', how: { hit: 1.6, strike: 0.65, after: 0.9 }, mood: 'angry', time: 2.8 },
  { name: 'Swells, waits, gulps', play: 'gulp', how: { hit: 2.4, strike: 0.22, after: 0.8 }, mood: 'angry', time: 3.5 }, { name: 'Changes its tempo', play: 'swell', mood: 'angry', time: 2.6 },
  { name: 'Preens', play: 'preen', time: 4 }, { name: 'Waits for a fish', play: 'still', time: 3 }, { name: 'Spears it', play: 'spear', how: { hit: 0.9, strike: 0.24, after: 0.7 }, time: 1.8 }, { name: 'Swallows it', play: 'gulpdown', time: 2.4 }, { name: 'Calls', play: 'call', mood: 'angry', time: 2 },
  { name: 'Beak', play: 'jab', how: { hit: 0.9, strike: 0.2, after: 0.5 }, mood: 'angry', time: 1.5 }, { name: 'Beak from the other side', play: 'jab2', how: { hit: 0.7, strike: 0.2, after: 0.6 }, mood: 'angry', time: 1.4 }, { name: 'A storm of wings', play: 'wingbeat', how: { hit: 1.4, strike: 0.4, after: 0.9 }, mood: 'angry', time: 2.4 },
  { name: 'Flies', flies: 1, time: 6.5 }, { name: 'Flies back', flies: -1, time: 7 },
  { name: 'Roar', play: 'roar', mood: 'angry', time: 1.7 }, { name: 'Ready to strike', play: 'brace', mood: 'angry', time: 1.6 }, { name: 'Ready for two tusks', play: 'sway', mood: 'angry', time: 1.6 }, { name: 'Ready to stomp', play: 'stamp', mood: 'angry', time: 1.6 }, { name: 'Ready to run there and back', play: 'prance', mood: 'angry', time: 1.7 }, { name: 'Out of breath', play: 'pant', mood: 'tired', time: 2.4 },
  { name: 'Hurt', play: 'hurt', mood: 'angry', time: 1.1 }, { name: 'Stunned', play: 'stunned', time: 3 }, { name: 'Gives up', play: 'yield', time: 2.8 }, { name: 'Beaten', play: 'beaten', time: 3.2 },
];

export default {
  name: 'zoo',
  order: 32, // after your eyes, which it replaces, and before the animals
  after: ['animals'],
  start(core) {
    const { shared, state } = core, { camera, scene } = shared, { island } = scene, animals = core.get('animals'), { mover, ground } = animals;
    const from = { yaw: 0.8, pitch: 0.16, far: 6, zoom: 1 }, focus = { x: 0, y: 0.6, z: 0 }, touches = new Map(), undo = [];
    let view = '', part = 0, t = 0, lag = 0, held = false, ready = false, wide = 2.4, tall = 1.2, way = 1;
    const mine = [];

    // Somewhere flat and open, long enough to run.
    const field = (() => {
      let best = null;
      for (let ahead = 8; ahead < 100; ahead += 5) for (let across = -45; across <= 45; across += 6) {
        const at = island.place(ahead, across), y = ground(at.x, at.z);
        if (island.inland(at.x, at.z) < 10 || !mover.free(at.x, at.z, 1.5)) continue;
        for (let i = 0; i < 8; i++) {
          const yaw = i / 8 * TAU, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
          let bad = 0;
          for (let a = -5; a <= 20 && bad < 9; a += 2.5) for (let b = -3; b <= 3; b += 3) { const x = at.x + fx * a - fz * b, z = at.z + fz * a + fx * b; bad += (mover.free(x, z, 0.8) ? 0 : 1.2) + Math.abs(ground(x, z) - y) * 0.35; }
          if (!best || bad < best.bad) best = { ...at, yaw, bad };
        }
        if (best?.bad < 1.5) return best;
      }
      return best;
    })();
    // A spot on the field: metres ahead and to the right.
    const spot = (ahead, right) => ({ x: field.x - Math.sin(field.yaw) * ahead + Math.cos(field.yaw) * right, z: field.z - Math.cos(field.yaw) * ahead - Math.sin(field.yaw) * right });
    // You stand here too, so that the land around it loads.
    Object.assign(state.player, spot(0, 6), { yaw: field.yaw });
    state.player.y = ground(state.player.x, state.player.z);
    state.things.knife.taken = true; state.hands.right = 'knife'; // out of sight, like the hands

    const clear = () => { for (const me of mine.splice(0)) animals.remove(me); };
    const asked = new URLSearchParams(location.search).get('kind'), kinds = Object.keys(core.files).map((name) => /^data\/animals\/(.+)\.json$/.exec(name)?.[1]).filter(Boolean);
    let kind = asked && kinds.includes(asked) ? asked : 'boar', shown = ALL;
    const bring = (seed, ahead, right, yaw, size, one = kind) => { const me = animals.add({ kind: one, seed, ...spot(ahead, right), yaw: field.yaw + yaw, size }); mine.push(me); return me; };

    const label = () => (view === 'three' ? shown[part].name : view === 'twenty' ? 'Twenty of them' : MOODS[part % MOODS.length][0].toUpperCase() + MOODS[part % MOODS.length].slice(1));
    const begin = () => {
      const now = shown[part];
      t = 0;
      section.querySelector('strong').textContent = label();
      if (view === 'faces') { mine[0]?.rig?.rest(); mine[0]?.mood(MOODS[part % MOODS.length]); if (MOODS[part % MOODS.length] === 'stunned') mine[0]?.play('stunned'); return; }
      if (view !== 'three') return;
      if (!part) { way = 1; mine.forEach((me, i) => { me.place(...Object.values(spot(0, LANES[i])), field.yaw); me.rig?.rest(0.01); }); }
      if (now.turn) way = -way;
      mine.forEach((me) => {
        me.stop(); me.face(null);
        if (!['beaten'].includes(now.play)) me.rig.rest();
        me.mood(now.mood ?? 'calm');
        const { x, z, yaw } = me.at;
        if (now.play) me.play(now.play, now.how);
        if (now.flies) takeOff(me, { x: x - Math.sin(yaw) * 14 * now.flies, z: z - Math.cos(yaw) * 14 * now.flies }, { high: 3.6, speed: me.paces.fly.speed, bow: 0.5 });
        if (now.turn) me.face(field.yaw + (way > 0 ? 0 : Math.PI));
        if (now.go) me.go(x - Math.sin(yaw) * 60, z - Math.cos(yaw) * 60, now.go, { blind: true, speed: me.paces[now.go].speed });
      });
    };
    const tick = (dt) => {
      const now = shown[part], before = t;
      t += dt;
      if (view === 'faces' && t > 2.6) { part = (part + 1) % MOODS.length; begin(); }
      if (view !== 'three') return;
      const past = (at) => at !== undefined && before < at && t >= at;
      for (const me of mine) {
        if (past(now.parried)) me.play('parried');
        if (past(now.dash)) { const { x, z, yaw } = me.at; me.go(x - Math.sin(yaw) * 60, z - Math.cos(yaw) * 60, 'run', { blind: true, speed: 7.5 }); }
        if (now.dash && past(now.how.hit + 0.05)) { me.stop(); me.play('brake'); }
      }
      if (t >= now.time) { part = (part + 1) % shown.length; begin(); }
    };

    const show = (name) => {
      const file = core.files[`data/animals/${kind}.json`];
      shown = ALL.filter(({ play, go, flies }) => (!play || file.moves[play]) && (!go || file.paces[go]) && (!flies || file.paces.fly));
      view = name; part = 0; ready = false; held = false; animals.hold = false;
      clear();
      const upright = innerWidth < innerHeight;
      if (name === 'three') { SIZES.forEach((size, i) => bring(3 + i * 4, 0, LANES[i], 0, size)); wide = 2.7; tall = 1.5; from.yaw = 0.95; from.pitch = 0.16; }
      if (name === 'twenty') { const cols = upright ? 4 : 7; for (let i = 0; i < 20; i++) bring(i + 1, -Math.floor(i / cols) * 2.6 + 3, (i % cols - (cols - 1) / 2) * 1.9, 0.75, undefined); wide = cols * 0.95; tall = upright ? 5 : 3; from.yaw = 0; from.pitch = 0.42; }
      if (name === 'faces') { bring(6, 0, 0, 0, 1); wide = 0.62; tall = 0.62; from.yaw = 0.5; from.pitch = 0.08; }
      from.zoom = 1;
      for (const button of section.querySelectorAll('button[data-view]')) button.classList.toggle('on', /** @type {HTMLElement} */ (button).dataset.view === name);
      section.querySelector('strong').textContent = ''; section.querySelector('[data-kind]').textContent = file.name;
    };

    // The camera circles a point in the middle of them.
    const look = (dt) => {
      if (mine.length) {
        const n = mine.length, aim = { x: 0, y: 0, z: 0 };
        for (const me of mine) { aim.x += me.at.x / n; aim.z += me.at.z / n; }
        if (view === 'faces') { aim.x -= Math.sin(field.yaw) * 0.62; aim.z -= Math.cos(field.yaw) * 0.62; }
        aim.y = ground(aim.x, aim.z) + (view === 'faces' ? 0.78 : 0.62);
        for (const k of ['x', 'y', 'z']) focus[k] = ready && dt ? ease(focus[k], aim[k], 9, dt) : aim[k];
      }
      const bar = /** @type {HTMLElement} */ (section.querySelector('.bar')).offsetHeight / innerHeight; // keep them clear of the buttons
      const high = Math.tan(camera.fov * Math.PI / 360), far = from.zoom * Math.max(wide / (high * camera.aspect), tall / high / (1 - bar)) * 1.12 + (view === 'twenty' ? 2 : 0.5), yaw = field.yaw + Math.PI + from.yaw;
      from.far = far;
      camera.position.set(focus.x + Math.sin(yaw) * Math.cos(from.pitch) * far, focus.y + Math.sin(from.pitch) * far, focus.z + Math.cos(yaw) * Math.cos(from.pitch) * far);
      camera.position.y = Math.max(camera.position.y, ground(camera.position.x, camera.position.z) + 0.25);
      camera.lookAt(focus.x, focus.y - far * high * bar, focus.z);
    };

    const listen = (on, name, run) => { on.addEventListener(name, run); undo.push(() => on.removeEventListener(name, run)); };
    const pad = document.getElementById('touch');
    listen(pad, 'pointerdown', (e) => touches.set(e.pointerId, { x: e.clientX, y: e.clientY }));
    listen(window, 'pointermove', (e) => {
      const p = touches.get(e.pointerId);
      if (!p) return;
      if (touches.size === 2) {
        const [a, b] = touches.values(), before = Math.hypot(a.x - b.x, a.y - b.y);
        p.x = e.clientX; p.y = e.clientY;
        from.zoom = clamp(from.zoom * before / Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), 0.25, 2);
        return;
      }
      from.yaw -= (e.clientX - p.x) * 0.008; from.pitch = clamp(from.pitch + (e.clientY - p.y) * 0.006, -0.1, 1.3);
      p.x = e.clientX; p.y = e.clientY;
    });
    for (const name of ['pointerup', 'pointercancel']) listen(window, name, (e) => touches.delete(e.pointerId));
    listen(pad, 'wheel', (e) => { from.zoom = clamp(from.zoom * Math.exp(e.deltaY * 0.001), 0.25, 2); });
    const move = (by) => { const n = view === 'three' ? shown.length : MOODS.length; part = (part + by + n) % n; if (view === 'three') { part = clamp(part, 0, n - 1); mine.forEach((me, i) => { me.place(...Object.values(spot(0, LANES[i])), field.yaw); }); way = 1; } begin(); };
    listen(section, 'click', (e) => {
      const button = /** @type {HTMLElement} */ (e.target).closest('button');
      if (!button) return;
      if (button.dataset.view) show(button.dataset.view);
      if (button.dataset.kind) { kind = kinds[(kinds.indexOf(kind) + 1) % kinds.length]; show(view); }
      if (button.dataset.by && ready) move(Number(button.dataset.by));
      if (button.dataset.plain) { shared.plain = shared.plain ? null : PLAIN; button.textContent = shared.plain ? 'On the island' : 'Plain background'; }
    });

    document.getElementById('title').hidden = true;
    section.hidden = false;
    section.innerHTML = `<a class="home" href="./">← Brushwild</a><div class="bar"><div class="step"><button data-by="-1" aria-label="Previous">◀</button><strong role="status"></strong><button data-by="1" aria-label="Next">▶</button></div>
      <div class="row"><button data-view="three">Three sizes</button><button data-view="twenty">Twenty</button><button data-view="faces">Faces</button><button data-plain="1">Plain background</button><button data-kind="1" aria-label="Next animal"></button></div></div>`;
    show('three');

    return {
      get ready() { return mine.length > 0 && mine.every((me) => me.ready); },
      field, spot, from, focus, show,
      // Takes the field somewhere else, given in metres from where you wake.
      move(ahead, across) { Object.assign(field, island.place(ahead, across * island.side)); Object.assign(state.player, { ...spot(0, 6), y: ground(field.x, field.z) }); },
      // For pictures. Puts these animals on the field and holds them still: { kind, seed, ahead, right, yaw, size, mood, play, how,
      // speed, at, up, air }, after `at` seconds of what they do. up lifts one off the ground, for rows in a picture without
      // the island, and air is how high one flies. Then points the camera.
      async pose(list, { yaw = 0.9, pitch = 0.12, far = 6, aim = [0, 0.62, 0], plain = true, lens = 1 } = {}) {
        view = 'pose'; clear(); held = false; state.settings.view = lens;
        shared.plain = plain ? PLAIN : null;
        for (const c of list) bring(c.seed ?? 1, c.ahead ?? 0, c.right ?? 0, c.yaw ?? 0, c.size, c.kind);
        while (!mine.every((me) => me.ready)) { core.frame((core.lastTime || 0) + 16.7); await new Promise((r) => { setTimeout(r, 4); }); }
        list.forEach((c, i) => {
          const me = mine[i], { rig, at } = me, dt = 1 / 60, start = { ...at }, seconds = c.at ?? 1.5, speed = c.speed ?? 0;
          if (c.up !== undefined) { const level = ground(field.x, field.z) + c.up; me.ground = () => level; }
          me.place(at.x, at.z, at.yaw);
          rig.mood = c.mood ?? 'calm'; rig.blink.next = 1e9;
          rig.watch = { x: start.x - Math.sin(at.yaw) * 9, y: rig.y + 0.75 * rig.size, z: start.z - Math.cos(at.yaw) * 9 }; // straight ahead
          // Animals that move run up to their spot, so they are where they were asked to be.
          const back = speed * seconds;
          at.x = start.x + Math.sin(at.yaw) * back; at.z = start.z + Math.cos(at.yaw) * back;
          rig.place(at.x, at.z, at.yaw, me.ground);
          const played = Math.max(0, seconds - (c.played ?? seconds));
          for (let s = 0; s < seconds - 1e-6; s += dt) {
            if (c.play && s <= played && s + dt > played) rig.play(c.play, c.how);
            at.x -= Math.sin(at.yaw) * speed * dt; at.z -= Math.cos(at.yaw) * speed * dt;
            rig.step(dt / 2); rig.step(dt / 2);
            rig.update(dt, { x: at.x, z: at.z, yaw: at.yaw, speed, turn: 0, up: c.air ?? 0 }, me.ground);
          }
          Object.assign(me.old, { x: at.x, z: at.z, yaw: at.yaw }); at.speed = 0; me.still = true;
        });
        const a = spot(aim[2], aim[0]);
        Object.assign(focus, { x: a.x, y: ground(field.x, field.z) + aim[1], z: a.z });
        Object.assign(from, { yaw, pitch }); from.fixed = far; held = true; animals.hold = true; ready = true;
        section.hidden = true;
      },
      frame(dt) {
        if (!core.ready) return;
        if (held) {
          const yaw = field.yaw + Math.PI + from.yaw, far = from.fixed;
          camera.position.set(focus.x + Math.sin(yaw) * Math.cos(from.pitch) * far, focus.y + Math.sin(from.pitch) * far, focus.z + Math.cos(yaw) * Math.cos(from.pitch) * far);
          camera.lookAt(focus.x, focus.y, focus.z);
          return;
        }
        if (view !== 'pose') {
          if (!ready && mine.every((me) => me.ready)) { ready = true; lag = 0; begin(); }
          if (ready) { lag = Math.min(0.1, lag + dt); while (lag >= STEP) { lag -= STEP; tick(STEP); animals.step(STEP); } animals.blend = lag / STEP; }
        }
        look(dt);
        if (view === 'twenty') for (const me of mine) if (me.rig && !me.rig.watch) me.watch({ x: mix(me.at.x, camera.position.x, 0.6), y: camera.position.y * 0.6 + me.rig.y * 0.4, z: mix(me.at.z, camera.position.z, 0.6) });
      },
      stop() { for (const run of undo) run(); clear(); section.hidden = true; shared.plain = null; animals.hold = false; animals.blend = null; },
    };
  },
};
