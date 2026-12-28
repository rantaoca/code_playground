// Tells you each thing once: how to walk, to use the knife and what your hand holds, and later what thirst and wounds mean.
// A hint goes as soon as you have done what it says. What you were told is kept in the settings, so it never comes again,
// on no island. After that the pause menu lists the controls.
const HOW = {
  touch: 'Left thumb walks, right thumb looks. Flick the left one to dodge.',
  keys: 'WASD to walk, mouse to look, Space to dodge.',
  pad: 'Left stick walks, right stick looks, B to dodge.',
};
const ARMED = { touch: 'Tap to use the knife.', keys: 'Click to use the knife.', pad: 'X to use the knife.' };
const HAND = 'Double tap your left hand to use what it holds.';
const THIRST = 'You’re getting thirsty. Drink at the pond.', HURT = 'You’re hurt. Only food heals you. Coconuts grow on palms.', SHY = 'It noticed you, and it’s faster than you. Follow its trail.';
const POUNCED = 'The panther crept up on you. Rustling leaves give it away.', SPOTTED = 'You saw the panther in time, so it backed off.';
const HALF = 50, CALM = 2; // of 100, and how many seconds after a fight

export default {
  name: 'teach',
  order: 95.5, // after the menus, which show what it says
  after: ['ui'],
  start(core) {
    const { state, shared } = core, arrow = /** @type {HTMLElement} */ (document.getElementById('point')), ui = core.get('ui'), p = state.player, told = state.settings.taught ??= {}, waits = [];
    let now = null, until = 0, rest = 0, calm = 0, from = null, had = state.hands.left?.kind;
    const teach = (key, text, seconds, bar = null) => { if (!told[key] && now?.key !== key && !waits.some((one) => one.key === key)) waits.push({ key, text, seconds, bar }); };
    const learned = (key) => {
      const i = waits.findIndex((one) => one.key === key); if (i >= 0) waits.splice(i, 1);
      if (now?.key === key) { ui.hush(now.text); until = 0; }
    };
    const know = (key) => { if (!told[key]) { told[key] = true; core.emit('settings'); } };
    const undo = [
      core.on('mode', (mode) => { if (mode === 'play') { from ??= { x: p.x, z: p.z, yaw: p.yaw }; teach('walk', HOW[shared.using], 9); } else if (now) { now = null; arrow.hidden = true; shared.points = null; } }),
      core.on('taken', () => teach('knife', ARMED[shared.using], 6)), core.on('swing', () => learned('knife')),
      core.on('hand', () => { if (state.hands.left) { know('hand'); learned('hand'); } }),
      core.on('did', ({ what }) => { if (what === 'drink starts' || what === 'walk starts') learned('thirst'); if (what === 'ate') learned('hurt'); }),
      core.on('fight', ({ name }) => { if (name === 'begin' && now?.bar) until = 0; }),
      core.on('fled', (me) => { if (!me.state.flee?.by && Math.hypot(me.at.x - p.x, me.at.z - p.z) < 25) teach('shy', SHY, 7); }),
      core.on('hunt', ({ what }) => { if (what === 'spotted') teach('panther', SPOTTED, 6); }), core.on('fight', ({ name }) => { if (name === 'ambush') teach('panther', POUNCED, 7); }),
    ];
    return {
      get says() { return now?.key ?? null; },
      frame(dt) {
        const time = performance.now() / 1000;
        if (now && time > until) { now = null; rest = 0.7; arrow.hidden = true; shared.points = null; }
        if (state.mode !== 'play') return;
        if (now?.key === 'walk' && from && Math.hypot(p.x - from.x, p.z - from.z) > 1.5 && Math.abs(p.yaw - from.yaw) > 0.3) learned('walk');
        if (state.hands.left?.kind !== had) { had = state.hands.left?.kind; if (had && shared.using === 'touch' && core.get('things')?.does) teach('hand', HAND, 7); }
        calm = shared.foe || p.health <= 0 || p.veil > 0.2 ? 0 : calm + dt;
        if (calm > CALM) { if (p.water < HALF) teach('thirst', THIRST, 8, 'water'); if (p.health < HALF) teach('hurt', HURT, 9, 'health'); }
        const ask = core.get('ask');
        if (now || (rest -= dt) > 0 || !waits.length || shared.foe || shared.taking || shared.doing || ask?.open || ask?.page) return;
        now = waits.shift(); until = time + now.seconds; know(now.key); ui.tell(now.text, now.seconds);
        const at = now.bar && shared.bars?.[now.bar];
        if (at) { shared.points = now.bar; arrow.hidden = false; arrow.style.transform = `translate(${at.x}px, ${at.y}px)`; }
      },
      stop() { for (const run of undo) run(); arrow.hidden = true; shared.points = null; },
    };
  },
};
