// Starts and ends fights, and what follows from them: the knife that hits, the animal that lies down or walks away, and
// waking up on the beach again. The rules of a fight are in fight.js.
// Everyone else hears what happens as core.on('fight', ({ name, detail, foe }) => ...), and shared.foe is the animal you
// are fighting right now.
import { ease, span, turnTo } from '../lib/math.js';
import { rng } from '../lib/random.js';
import { newPlayer } from '../player/walk.js';
import { Fight } from './fight.js';
import { windows } from './timing.js';

export default {
  name: 'fight',
  order: 36, // after you and the animals have moved
  after: ['animals', 'player'],
  start(core) {
    const { state, shared } = core, animals = core.get('animals'), { mover, list } = animals, p = state.player, random = rng(Math.floor(state.clock * 1000) + 5);
    let fight = null, foe = null, widths = null, known = '', from = null, fallen = null;

    // The windows for the device in your hands. from is the numbers they were made of, which may change while you play.
    const timing = () => {
      const touch = shared.using === 'touch', { relaxed } = state.settings, sharp = p.effect?.sharp ?? 1, key = `${touch}${relaxed}${sharp}`, { timing: numbers } = core.tuning;
      if (key !== known || from !== numbers) { known = key; from = numbers; widths = windows(numbers, { touch, relaxed, sharp }); }
      return widths;
    };
    const lane = shared.painter.uniforms.lane.value;
    let clear = 0;
    const tell = (name, detail) => core.emit('fight', { name, detail, foe });

    const running = (me) => me.state.flee?.stage === 'run'; // it has broken off, and nothing holds it until it stops

    // more: only (one pattern), gentle (nothing costs health), practice, ambush (it begins with a strike)
    const begin = (me, more = {}) => {
      if (!me.entry?.kind.fight || fight || fallen || p.room || !me.rig || me.state.lies !== undefined || running(me)) return null;
      if (me.flight) me.place(me.at.x, me.at.z, me.at.yaw); // it was about to take off
      foe = shared.foe = me; me.fighting = true; me.stand();
      const kind = me.entry.kind, others = list;
      fight = new Fight({
        foe: me, you: p, kind, tuning: core.tuning, windows: timing, random, time: core, tell,
        free: me.mover.free, dives: kind.dives ? me.mover.dives : undefined, push: (at) => mover.push(at, me.size, others), practice: !state.settings.practised && !shared.test && !more.brief,
        flees: Boolean(kind.fight.flees) && (kind.fight.shy || !me.state.fled) && !me.baited && !shared.test, won: state.won[me.state.kind] ?? 0, ...more,
      });
      tell('begin', fight);
      return fight;
    };

    const finish = (how) => {
      const me = foe, { won } = state, { kind } = me.state;
      if (how === 'beaten' ? !me.state.spared : how === 'spared' && !me.state.spared) won[kind] = (won[kind] ?? 0) + 1; // each animal counts once
      tell('end', how);
      me.fighting = me.led = false; me.bold = 0; me.watch(null); me.done();
      fight = foe = shared.foe = null;
      Object.assign(me.state, { doing: 'stand', left: 3, bored: 12, chased: 0 });
      if (how === 'beaten') { state.tally.beaten++; me.state.lies = 0; core.emit('changed'); return; }
      me.rig.rest();
      if (how === 'fled') { state.tally.fled++; me.flee(); core.emit('changed'); return; }
      me.mood('calm');
      if (how === 'spared' && !me.state.spared) { state.tally.spared++; me.state.spared = true; }
      if (how !== 'spared' && how !== 'lost') return;
      me.go(me.state.home?.x ?? me.at.x, me.state.home?.z ?? me.at.z, 'trot'); me.state.doing = 'away'; me.state.left = 14;
    };

    // The blade arrives: whose hide is in the way?
    const strike = (attack) => {
      if (fight) { if (!fight.strike(attack)) core.emit('swish'); return; }
      const { knife } = core.tuning.fight;
      let best = null, near = 1e9;
      for (const me of list) {
        const dx = me.at.x - p.x, dz = me.at.z - p.z, far = span(dx, dz);
        if (me.rig && me.state.lies === undefined && !running(me) && !(me.flight && me.at.up > 0) && far < knife.reach + knife.body * me.size && far < near && Math.abs(turnTo(p.yaw, Math.atan2(-dx, -dz))) < knife.arc) { best = me; near = far; }
      }
      if (best && !best.entry.kind.fight) { // a shell: the knife glances off, and it only waits until you have gone
        best.state.hit = true; attack.bounced = true; core.emit('did', { what: 'shell', at: best.at });
        if (!state.known.shell) { state.known.shell = true; core.emit('say', 'Your knife glances off its shell.'); }
        return;
      }
      if (best && begin(best)) fight.strike(attack); else core.emit('swish');
    };
    const undo = [core.on('strike', strike),
      core.on('provoke', (me) => { if (state.hands.right === 'knife') begin(me); }), // nobody attacks you before you can defend yourself
      core.on('pounce', (me) => { if (state.hands.right === 'knife') begin(me, { ambush: true }); }), // out of the leaves
      core.on('cornered', (me) => { if (state.hands.right !== 'knife' || fight || fallen || p.room) return; me.stand(); if (!begin(me, { brief: true })) me.flee(); }), // one kick, and it is off again
      core.on('press', (action) => fight?.pressed(action)),
      core.on('skip', () => { fight?.endPractice(); state.settings.practised = true; core.emit('settings'); }),
      core.on('fight', ({ name }) => { if (name === 'practised') { state.settings.practised = true; core.emit('settings'); } })];

    return {
      begin, timing,
      get now() { return fight; }, get fallen() { return Boolean(fallen); },
      step(dt) {
        if (fight) { if (!list.includes(foe)) fight.end('gone'); else if (p.room && !fight.over) fight.end('lost'); else if (!fight.over) fight.step(dt, state.clock); if (fight.over) finish(fight.over); }
        if (p.health <= 0 && !fallen) { fallen = { t: 0 }; core.emit('fallen'); }
        if (!fallen) return;
        // You wake on the beach, weak and a little less thirsty. The island stays as it was.
        fallen.t += dt;
        p.veil = Math.max(p.veil, Math.min(1, fallen.t / 1.5));
        if (fallen.t < 1.9) return;
        const { wake } = core.tuning.survive;
        fallen = null; state.tally.woken++;
        Object.assign(p, newPlayer(shared.scene.island), { health: wake.health, water: Math.max(p.water ?? 0, wake.water), veil: 1, turned: (p.turned ?? 0) + 1 });
        core.emit('wake'); core.emit('changed');
      },
      // New numbers count at once, also in a fight that has begun.
      file(path) {
        if (!fight) return;
        fight.tuning = core.tuning;
        if (path === `data/animals/${foe.state.kind}.json`) fight.kind = core.files[path];
      },
      // The grass between you and the animal lies down, and gets up again afterwards.
      frame(dt) {
        clear = ease(clear, fight ? 1 : 0, fight ? 6 : 1.6, dt);
        if (foe?.rig) { lane.x = foe.rig.x; lane.y = foe.rig.z; lane.z = 0.75 + 0.75 * foe.size; }
        lane.w = clear < 0.004 ? 0 : clear;
      },
      stop() { lane.w = 0; for (const run of undo) run(); core.thaw(); core.setPace(1); if (foe) { foe.fighting = foe.led = false; shared.foe = null; } },
    };
  },
};
