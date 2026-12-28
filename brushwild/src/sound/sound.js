// Plays the sounds. It starts only after the first touch or key, as browsers demand, and the game never waits for it.
// What must land on a beat is planned a little ahead on the clock of the sound card, which never stutters. That clock is
// tied to the game's: a freeze or slow motion drops what was planned and plans it again.
import { clamp, mix, turnTo } from '../lib/math.js';
import { INSTRUMENTS, LOOPS, RATE } from './instruments.js';
import { tune } from './tune.js';

const AHEAD = 0.16; // seconds

export default {
  name: 'sound',
  order: 94,
  after: ['world', 'fight'],
  start(core) {
    const { state, shared } = core, kept = shared.sound ??= { ctx: null, buffers: new Map(), asked: new Set(), out: null, loud: null }, { buffers, asked } = kept;
    let planned = [], stepAt = -1, grid = null, offset = null, loops = [], wet = false, birds = 6, quiet = 0, stopped = false;

    // --- Making them, a handful at a time, in a worker that has nothing else to do ---
    const ALL = Object.keys(INSTRUMENTS), AT_ONCE = 8; // each order costs the main thread something, however small it is
    asked.clear(); // whoever was asked before a swap won't answer any more
    const fetchNext = () => {
      if (asked.size) return;
      const names = ALL.filter((name) => !buffers.has(name)).slice(0, AT_ONCE);
      if (names.length && core.get('world')?.ask({ type: 'sound', names }, (list) => names.forEach((name, i) => { asked.delete(name); buffers.set(name, list[i]); }))) for (const name of names) asked.add(name);
    };
    // Samples become a buffer when there is something to play them.
    const buffer = (name) => {
      const samples = buffers.get(name);
      if (!samples || !kept.ctx) return null;
      if (samples instanceof AudioBuffer) return samples;
      const made = kept.ctx.createBuffer(1, samples.length, RATE);
      made.copyToChannel(samples, 0);
      buffers.set(name, made);
      return made;
    };

    // --- Starting ---
    const wake = () => {
      const Context = window.AudioContext ?? /** @type {any} */ (window).webkitAudioContext;
      if (!Context) return;
      if (!kept.ctx) {
        const ctx = kept.ctx = /** @type {AudioContext} */ (new Context({ latencyHint: 'interactive' }));
        kept.loud = ctx.createGain(); kept.loud.gain.value = 0;
        const press = ctx.createDynamicsCompressor(); // so that many at once never crackle
        press.threshold.value = -14; press.ratio.value = 5; press.attack.value = 0.002; press.release.value = 0.16;
        kept.loud.connect(press).connect(ctx.destination);
      }
      if (kept.ctx.state !== 'running' && !document.hidden && state.settings.sound) kept.ctx.resume?.().catch?.(() => {});
    };
    const touch = () => { if (kept.ctx?.state !== 'running') wake(); };
    const wakers = ['pointerdown', 'touchend', 'click', 'keydown'];
    for (const name of wakers) addEventListener(name, touch, { capture: true, passive: true });
    const rest = () => { if (document.hidden) kept.ctx?.suspend?.().catch?.(() => {}); else touch(); };
    document.addEventListener('visibilitychange', rest);

    // --- Playing ---
    // when is on the sound card's clock. side is -1 left to 1 right. pitch is in half tones.
    const play = (name, { loud = 1, pitch = 0, side = 0, when = 0, wobble = 0 } = {}) => {
      const { ctx } = kept, sound = ctx?.state === 'running' && state.settings.sound ? buffer(name) : null;
      if (!sound) return null;
      const source = ctx.createBufferSource(), gain = ctx.createGain();
      source.buffer = sound; gain.gain.value = loud;
      source.playbackRate.value = 2 ** ((pitch + (Math.random() - 0.5) * wobble) / 12);
      source.connect(gain);
      if (side && ctx.createStereoPanner) { const pan = ctx.createStereoPanner(); pan.pan.value = clamp(side, -1, 1) * 0.85; gain.connect(pan).connect(kept.loud); } else gain.connect(kept.loud);
      source.start(Math.max(when, ctx.currentTime));
      return { source, gain };
    };

    // The sound card's time for a moment of the page's clock, so that it is heard then. Browsers report it in rough
    // steps, so it is smoothed.
    const cardTime = (real) => {
      const { ctx } = kept, stamp = ctx.getOutputTimestamp?.(), now = performance.now();
      const guess = stamp?.performanceTime > 0 && stamp.contextTime > 0 && now - stamp.performanceTime < 1000 ? stamp.contextTime - stamp.performanceTime / 1000 : ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0) - now / 1000;
      offset = offset === null || Math.abs(guess - offset) > 0.06 ? guess : mix(offset, guess, 0.06);
      return offset + real / 1000;
    };
    const drop = () => {
      const now = (kept.ctx?.currentTime ?? 0) + 0.012;
      planned = planned.filter((one) => { if (one.when <= now) return true; try { one.source.stop(); } catch { /* it had already ended */ } one.gain.disconnect(); return false; }); // what already sounds goes on
      stepAt = -1;
    };

    // Plans everything of a fight that falls into the next moment: the tune, and the drum or rattle of each strike.
    const plan = (fight) => {
      const now = state.clock, end = core.when(core.now()) + AHEAD * core.pace, at = (game) => cardTime(core.until(game) - core.now() + performance.now()), side = where(shared.foe);
      planned = planned.filter((one) => one.when > kept.ctx.currentTime - 1);
      const add = (key, game, name, how) => { if (planned.some((one) => one.key === key)) return; const when = at(game); if (when < kept.ctx.currentTime - 0.05) return; const one = play(name, { ...how, when }); if (one) planned.push({ ...one, key, when, game, name }); };
      if (grid !== fight.grid) { grid = fight.grid; stepAt = -1; }
      const half = grid.beat / 2, first = Math.max(stepAt + 1, Math.ceil((now - grid.from) / half - 0.05));
      for (let k = first; grid.from + k * half < end; k++) { stepAt = k; for (const [i, note] of tune(k, fight.phase).entries()) add(`${k}/${i}`, grid.from + k * half, note.sound, { loud: note.loud * 0.5, pitch: note.pitch }); }
      if (fight.phase !== 'pattern') return;
      for (const note of fight.score.notes) {
        if (note.ask === 'still') continue;
        const parry = note.ask === 'parry', call = note.lands - fight.beat;
        if (call > now - 0.02 && call < end) add(`call ${note.lands}`, call, parry ? 'call' : 'rattle', { loud: parry ? 0.9 : 0.6, side });
        if (note.lands > now - 0.02 && note.lands < end) add(`land ${note.lands}`, note.lands, parry ? 'drum' : 'crack', { loud: 1, side: side * 0.5 });
      }
    };

    // Where an animal is: -1 left to 1 right.
    const where = (me) => (me ? -Math.sin(turnTo(state.player.yaw, Math.atan2(-(me.at.x - state.player.x), -(me.at.z - state.player.z)))) : 0);
    const said = {
      ambush: (_, me) => play('roar', { side: where(me), pitch: voiceOf(me) + 3, loud: 0.8 }),
      rise: (_, me) => play(saysOf(me, 'rise', 'roar'), { side: where(me), pitch: voiceOf(me), loud: 0.9 }),
      turn: (_, me) => { drop(); play('croak', { side: where(me), pitch: voiceOf(me) - 5, loud: 1 }); play('roar', { side: where(me), pitch: voiceOf(me) - 7, loud: 0.9, when: (kept.ctx?.currentTime ?? 0) + 1.45 }); },
      up: (_, me) => play('bubble', { side: where(me), loud: 1 }),
      wind: (note, me) => play(saysOf(me, 'wind', 'growl'), { side: where(me), pitch: voiceOf(me) + (note.ask === 'dodge' ? 3 : 0), loud: 0.7, wobble: 1 }),
      strike: ({ sound }, me) => { if (sound) play(sound, { side: where(me), pitch: voiceOf(me) - 5, loud: 1 }); },
      open: (_, me) => play(saysOf(me, 'open', 'snort'), { side: where(me), pitch: voiceOf(me), loud: 0.9 }),
      stun: (_, me) => play(saysOf(me, 'stun', 'squeal'), { side: where(me), pitch: voiceOf(me), loud: 0.9 }),
      flee: (_, me) => { drop(); play(saysOf(me, 'flee', 'squeal'), { side: where(me), pitch: voiceOf(me) + 2, loud: 1 }); },
      yield: (_, me) => { drop(); play(saysOf(me, 'yield', 'sigh'), { side: where(me), pitch: voiceOf(me) }); },
      beaten: (_, me) => play(saysOf(me, 'beaten', 'sigh'), { side: where(me), pitch: voiceOf(me) - 3, loud: 0.8 }),
      judged: ({ did, how, sharp }) => { if (sharp) play('sharp', { loud: 0.9 }); if (did === 'parry' && how === 'perfect') play('clang', { wobble: 1 }); else if (did === 'parry' && how === 'normal') play('block', { wobble: 1 }); else if (did === 'dodge' && how === 'perfect') play('dodge', { loud: 1, pitch: 7 }); },
      wound: ({ share, spared }) => { if (share === 1) play('hurt', { loud: spared ? 0.6 : 1 }); if (spared) play('sturdy', { wobble: 1 }); },
      hit: ({ how }, me) => { if (how === 'glance') play('glance', { wobble: 3 }); else { play('hit', { wobble: 2, pitch: how === 'stun' ? -3 : 0 }); if (how !== 'mercy' && how !== 'beaten') play(saysOf(me, 'hit', 'snort'), { side: where(me), pitch: voiceOf(me) + 5, loud: 0.7 }); } },
      end: (how) => { if (how !== 'fallen') drop(); },
    };
    // How loud something at a place is from where you stand.
    const near = (at, reach) => clamp(1 - Math.hypot(at.x - state.player.x, at.z - state.player.z) / reach) ** 1.5;
    // What your hands do. Anything else that has an instrument of its own name is heard too, such as the moves of a new food.
    const handled = {
      picked: ({ from, thing }) => {
        const own = from === 'fruit' ? core.files['data/foods.json'][thing.of]?.grows.sound : null;
        play(own ?? (from === 'fruit' ? 'pick' : 'thud'), { loud: from === 'fruit' ? 1 : 0.6, pitch: from === 'fruit' ? 0 : 7, side: -0.2, wobble: 2 });
      },
      dropped: ({ thing }) => play(thing.wet ? 'splash' : 'thud', { loud: 0.9, side: -0.2, wobble: 2 }),
      ate: () => play('gulp', { loud: 0.9, wobble: 2 }), made: ({ thing }) => (thing?.kind === 'map' ? play('letter', { loud: 0.7, pitch: -5 }) : play('thud', { loud: 0.5, pitch: 9 })),
      cup: () => play('splash', { loud: 0.9, pitch: 4, wobble: 2 }), full: () => play('thud', { loud: 0.5, pitch: 4 }), left: () => play('thud', { loud: 0.7 }),
      raise: () => play('rustle', { loud: 0.9, side: -0.2, wobble: 2 }), lower: () => play('rustle', { loud: 0.7, pitch: -3, side: -0.2, wobble: 2 }),
      bare: () => play('thud', { loud: 0.6, pitch: 5 }), nested: () => play('clunk', { loud: 0.7, pitch: 5 }), seen: () => play('letter', { loud: 0.4, pitch: 7 }),
      grind: ({ gate }) => play('grind', { loud: state.player.room === gate.room ? 1 : 0.5 }), settles: ({ gate }) => play('settles', { loud: state.player.room === gate.room ? 1 : 0.4 }),
      looked: () => {}, scrape: () => play('scratch', { loud: 1, pitch: -6, wobble: 2 }), word: () => play('wakes', { loud: 1, pitch: -5 }),
      munch: ({ at }) => play('munch', { loud: near(at, 26), side: where({ at }), wobble: 3 }),
    };
    let sighs = 1, pants = 1, drips = 1, yawns = 0.6;

    // Small animals squeak, big ones rumble.
    const voiceOf = (me) => (me?.entry?.kind.voice ?? 0) - 10 * Math.log2(me?.size ?? 1); // "voice" in its file: how many semitones higher than a boar

    // What it says when: "says" in its file, by the name of the moment or the move.
    const saysOf = (me, when, otherwise) => me?.entry?.kind.says?.[when] ?? otherwise;

    const mute = () => { state.settings.sound = !state.settings.sound; core.emit('settings'); if (state.settings.sound) { wake(); } };
    const undo = [
      core.on('fight', ({ name, detail, foe }) => said[name]?.(detail, foe)), core.on('pace', () => { drop(); offset = null; }),
      // Steps splash in water, and mud sucks at your feet.
      core.on('footfall', ({ side, speed, depth, mud }) => { const wet = depth > 0.1, deep = !wet && mud > 0.4; const heavy = Boolean(state.player.effect?.drowsy); play(state.player.room ? 'tap' : wet ? 'splash' : deep ? 'suck' : 'step', { loud: clamp(speed / (deep ? 2.6 : 5)) * (deep ? 1 : 0.8), wobble: 4, side: side * 0.15, pitch: heavy ? -5 : 0 }); if (heavy) play('thud', { loud: 0.32 * clamp(speed / 3), pitch: -2, side: side * 0.15, wobble: 2 }); }),
      core.on('swing', () => play('swing', { wobble: 3 })), core.on('did', (one) => { if (handled[one.what]) handled[one.what](one); else if (INSTRUMENTS[one.what]) play(one.what, { loud: 0.9, wobble: 2 }); }), core.on('dodge', () => play('dodge', { loud: 0.7, wobble: 2 })), core.on('fallen', () => { drop(); play('fallen'); }),
      core.on('splash', ({ x, z, size, me, out }) => play(out ? 'splash' : 'plunge', { loud: near({ x, z }, 40) * (out ? 0.8 : 1), side: where({ at: { x, z } }), pitch: -5 * Math.log2(size), wobble: 1 })),
      // One that notices you snorts, and then you hear it run.
      core.on('notice', (me) => play(saysOf(me, 'notice', 'snort'), { loud: near(me.at, 32), side: where(me), pitch: voiceOf(me) + 3, wobble: 1 })), core.on('fled', (me) => { play('rustle', { loud: near(me.at, 30), side: where(me), pitch: -2 }); play('thud', { loud: 0.6 * near(me.at, 26), side: where(me), pitch: voiceOf(me) - 4 }); }),
      // Something creeps closer: leaves rustle on its side, then it growls. Even far off you hear it.
      core.on('hunt', ({ what, me }) => {
        const side = where(me), loud = 0.35 + 0.65 * near(me.at, 26);
        if (what === 'rustle') play('rustle', { loud, side, pitch: -1, wobble: 4 }); else if (what === 'growl') play('growl', { loud: 1, side, pitch: voiceOf(me) - 7 }); else if (what === 'spotted') play('growl', { loud: 0.7, side, pitch: voiceOf(me) + 1 });
      }),
      // Its voice, by the name of the move it makes: "says" in its file.
      core.on('voice', ({ me, voice }) => { const loud = near(me.at, 55); if (loud > 0.02) play(voice, { loud: 0.8 * loud, side: where(me), pitch: voiceOf(me), wobble: 2 }); }),
      // Wings beat, feet land, and a fish drops back into the water.
      core.on('air', ({ what, me }) => play(what === 'flap' ? 'flap' : 'rustle', { loud: near(me.at, what === 'flap' ? 42 : 24), side: where(me), pitch: -5 * Math.log2(me.size), wobble: 2 })),
      core.on('drip', ({ x, z, size }) => play('splash', { loud: 1.2 * size * near({ x, z }, 34), side: where({ at: { x, z } }), pitch: 6, wobble: 2 })),
      core.on('flicker', ({ x, z }) => play('fizz', { loud: near({ x, z }, 24), side: where({ at: { x, z } }), wobble: 2 })),
      core.on('mute', mute), core.on('mode', (mode) => { if (mode === 'play' && kept.ctx) wake(); }),
    ];

    return {
      play, mute,
      get running() { return kept.ctx?.state === 'running'; },
      get planned() { return planned; },
      get bytes() { let sum = 0; for (const one of buffers.values()) sum += one.length * 4; return sum; },
      cardTime,
      frame(dt) {
        if (stopped) return;
        if (core.ready && buffers.size < ALL.length && !core.get('world')?.pending) fetchNext();
        const { ctx } = kept, playing = state.mode === 'play', on = playing && state.settings.sound;
        if (!ctx || ctx.state !== 'running') return;
        kept.loud.gain.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, on ? 0.12 : 0.05);
        // Sleeps in the menus, once the fade is over.
        quiet = on ? 0 : quiet + dt;
        if (quiet > 0.5) { drop(); ctx.suspend?.().catch?.(() => {}); return; }
        if (!playing) return;

        const { island } = shared.scene, p = state.player, fight = core.get('fight')?.now;
        if (!loops.length && LOOPS.every((name) => buffers.has(name))) loops = LOOPS.map((name) => { const one = play(name, { loud: 0 }); if (one) one.source.loop = true; return one; }).filter(Boolean);
        if (loops.length) {
          const inland = island.inland(p.x, p.z), hunted = core.get('animals')?.hunted, hush = (fight ? 0.35 : hunted ? 0.4 : 1) * (p.room ? (p.room === 'door' ? 0.5 : 0.12) : 1);
          loops[0].gain.gain.setTargetAtTime(hush * (0.05 + 0.5 * Math.exp(-Math.max(0, inland) / 32)), ctx.currentTime, 0.5);
          loops[1].gain.gain.setTargetAtTime(hush * (hunted ? 0.3 : 1) * 0.34 * clamp((inland - 8) / 40), ctx.currentTime, 0.5);
          loops[2].gain.gain.setTargetAtTime(p.room ? 0.4 : 0, ctx.currentTime, 0.6);
        }
        if ((p.depth > 0.4) !== wet) { wet = p.depth > 0.4; if (wet) play('splash', { loud: 1 }); }
        // The drier you get, the heavier you breathe. An animal that ran from you is out of breath too, so you can hear it.
        const parched = clamp(1 - (p.water ?? 100) / core.tuning.survive.thirst.dry);
        if (parched > 0.05 && (sighs -= dt * (0.45 + 0.55 * parched)) < 0) { sighs = 1.7; play('breath', { loud: (0.4 + 0.6 * parched) * (p.effect?.quenched ? 0.5 : 1), wobble: 2 }); }
        // Quenched: now and then a drop falls. Drowsy: you breathe slowly, and yawn.
        if (p.effect?.quenched && (drips -= dt) < 0) { drips = 5 + 4 * Math.random(); play('drip', { loud: 0.7, wobble: 4, side: Math.random() - 0.5 }); }
        if (p.effect?.drowsy) { if ((yawns -= dt) < 0) { yawns = 9; play('yawn', { loud: 0.8, wobble: 1 }); } } else yawns = 0.6;
        if ((pants -= dt) < 0) {
          pants = 1.5;
          const tired = core.get('animals')?.list.filter((me) => me.state.flee?.stage === 'spent' && me.far < 30).sort((a, b) => a.far - b.far)[0];
          if (tired) play('breath', { loud: 0.9 * near(tired.at, 30), side: where(tired), pitch: voiceOf(tired) - 5, wobble: 1 });
        }
        if ((birds -= dt) < 0) { birds = 7 + Math.random() * 14; if (!fight && !p.room && !core.get('animals')?.hunted && island.inland(p.x, p.z) > 14) play('bird', { loud: 0.5 + 0.5 * Math.random(), side: Math.random() * 2 - 1, wobble: 6 }); }

        if (fight?.grid && !fight.over && Number.isFinite(core.frozen) && !['yield', 'beaten', 'flee'].includes(fight.phase)) plan(fight);
      },
      stop() {
        stopped = true; drop();
        for (const one of loops) { try { one.source.stop(); } catch { /* never started */ } one.gain.disconnect(); }
        for (const run of undo) run();
        for (const name of wakers) removeEventListener(name, touch, { capture: true });
        document.removeEventListener('visibilitychange', rest);
      },
    };
  },
};
