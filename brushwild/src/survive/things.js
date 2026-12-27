// What you do with your left hand, and what lies in the world: picking up, dropping, eating, cutting bait and drinking.
// Here is only what happens. src/survive/show.js draws what lies and grows, and src/player/hands.js your hands.
//   shared.doing   what your hands are busy with: { what, t, long, ... }, or null. what is pick, drop, eat, cut or drink
//   core.on('did', ({ what, ... }) => ...)   each small moment of it, for sounds and splashes
//   core.on('changed')                       something lasting changed: a good moment to save
// Other modules add more to do with add({ targets(offer), uses: { kind() {} } }): a target has a label and act(), and may
// start something with begin(what, seconds, { go(now), busy, slow, again }).
import { span, turnTo } from '../lib/math.js';
import { lieAt, lieIn, restingPlace } from './ground.js';
import { about, cut, eat, hold, letGo, ripe, thirst, WATER } from './rules.js';

const BUSY = new Set(['eat', 'cut', 'drink']); // both hands are needed, so your guard is down

export default {
  name: 'things',
  order: 21,
  after: ['player'],
  start(core) {
    const { state, shared, files } = core, { scene } = shared, { island, inside } = scene, p = state.player, { things, hands } = state;
    const book = () => ({ foods: files['data/foods.json'], things: files['data/things.json'] }), rules = () => core.tuning.survive;
    p.water ??= WATER;
    things.lying ??= []; things.picked ??= {}; things.next ??= 1; state.known ??= {};
    // After a reload: the land may have changed a little since, so everything lies on it again. Old picks are forgotten.
    for (const one of things.lying) if (one.y === undefined) {
      if (one.room && !inside.has(one.room)) delete one.room;
      Object.assign(one, one.room ? lieIn(inside, one.room, one.x, one.z) : lieAt(island, one.x, one.z));
    }
    for (const id in things.picked) if (state.clock - things.picked[id] > rules().grows.after) delete things.picked[id];
    const plants = scene.foodPlants(book().foods), learned = new Set();
    let near = null, look = 0;
    shared.doing = null;

    const say = (text) => core.emit('say', text), did = (what, more) => core.emit('did', { what, ...more });
    const nameOf = (thing) => about(thing, book())?.name ?? 'thing';
    const grown = (id) => ripe(things.picked[id], state.clock, rules().grows);

    // Puts something on the ground and leaves it there.
    const lay = (thing, from, yaw, more = {}) => {
      const one = { id: things.next++, kind: thing.kind, of: thing.of, yaw: Math.round(yaw * 100) / 100, ...restingPlace(scene, from, yaw, things.lying), ...more };
      things.lying.push(one);
      // What animals leave behind can pile up. What you put down yourself always stays.
      if (things.lying.length > rules().most) {
        const spare = things.lying.filter((o) => !o.mine).sort((a, b) => span(b.x - p.x, b.z - p.z) - span(a.x - p.x, a.z - p.z))[0];
        if (spare) things.lying.splice(things.lying.indexOf(spare), 1);
      }
      core.emit('changed');
      return one;
    };

    // What you could touch from where you stand. Things you look at come first.
    const reachable = () => {
      const { hand, drink } = rules(), sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
      let best = null, least = 1e9;
      const offer = (what, x, z, far, more) => {
        const dx = x - p.x, dz = z - p.z, d = span(dx, dz);
        if (d > far) return;
        // Up and down count too: next to a palm, look down for what you dropped and up for the fruit.
        const tilt = Math.atan2((more.y ?? p.y) - p.y - core.tuning.body.eyes, Math.max(d, 0.3));
        const score = d + (d > 0.4 ? Math.abs(turnTo(p.yaw, Math.atan2(-dx, -dz))) * 1.1 : 0) + Math.abs(tilt - p.pitch) * 1.3;
        if (score < least) { least = score; best = { what, x, z, ...more }; }
      };
      const { knife } = things;
      if (!knife.taken) offer('knife', knife.x, knife.z, core.tuning.touch.far, { thing: knife });
      for (const one of things.lying) if (!(one.by && one.left < 1) && Math.abs(one.y - p.y) < 2.4) offer('lying', one.x, one.z, hand.reach, { thing: one, y: one.y }); // not out of an animal's mouth
      for (const plant of plants) {
        if (Math.abs(plant.x - p.x) > 4 || Math.abs(plant.z - p.z) > 4) continue;
        plant.fruits.forEach((fruit, i) => { const id = `${plant.id}/${i}`; if (grown(id) >= 1) offer('fruit', fruit.x, fruit.z, hand.reach, { thing: { kind: 'food', of: plant.of }, id, y: fruit.y }); });
      }
      for (const { targets } of learned) targets?.(offer);
      if (!best && p.water < drink.enough && !p.room && island.inland(p.x, p.z) > 6 && (island.pondEdge(p.x - sin * 1.1, p.z - cos * 1.1) < 0.7 || island.pondEdge(p.x, p.z) < 0.4)) best = { what: 'water', x: p.x - sin, z: p.z - cos };
      return best;
    };

    const begin = (what, long, more = {}) => { shared.doing = { what, t: 0, long, step: 0, ...more }; did(`${what} starts`); };
    // Breaks off what you were doing. Whatever you held is still in your hand.
    const stop = () => { if (shared.doing) { const { what } = shared.doing; shared.doing = null; did('stopped', { was: what }); } };
    const busy = () => Boolean(shared.doing) && (BUSY.has(shared.doing.what) || shared.doing.busy === true);
    const armed = () => { if (hands.right === 'knife') return true; say('You need the knife for that.'); return false; };

    const press = {
      touch() {
        const target = near = reachable();
        if (!target || shared.taking) return;
        if (target.what === 'knife') { shared.taking = { t: 0, thing: 'knife' }; core.emit('take', 'knife'); return; }
        if (target.what === 'water') { begin('drink', rules().drink.long); return; }
        if (target.act && !(target.takes && hands.left)) { target.act(); return; }
        if (hands.left) { say(`Hand full. Drop the ${nameOf(hands.left)} first.`); did('full'); return; }
        begin('pick', rules().hand.pick, { target });
      },
      use() {
        if (!hands.left) return;
        for (const { uses } of learned) if (uses?.[hands.left.kind]) { uses[hands.left.kind](); return; }
        if (hands.left.kind !== 'food') { say(about(hands.left, book())?.use ?? 'Nothing happens.'); return; }
        if (armed()) begin('eat', book().foods[hands.left.of].eat.long, { thing: { ...hands.left } });
      },
      drop() { if (hands.left) begin('drop', rules().hand.drop, { thing: { ...hands.left } }); },
      bait() {
        if (!hands.left || hands.left.kind === 'bait') return;
        if (hands.left.kind !== 'food') { say('Only food can be cut into bait.'); return; }
        if (armed()) begin('cut', rules().cut.long, { thing: { ...hands.left } });
      },
    };

    // What happens at each moment of what you are doing.
    const go = {
      pick(now) {
        if (now.step || now.t < rules().hand.picked) return;
        now.step = 1;
        const { target } = now, i = things.lying.indexOf(target.thing);
        if (target.what === 'lying' ? i < 0 : grown(target.id) < 1) return; // someone else had it first
        if (!hold(state, target.thing)) return;
        if (target.what === 'lying') things.lying.splice(i, 1); else things.picked[target.id] = Math.round(state.clock);
        now.thing = { ...hands.left };
        did('picked', { thing: hands.left, from: target.what }); core.emit('changed');
      },
      drop(now) {
        if (now.step || now.t < rules().hand.dropped) return;
        now.step = 1;
        const one = lay(letGo(state), p, p.yaw, { mine: true });
        state.tally.dropped++;
        did('dropped', { thing: one });
      },
      eat(now) {
        const food = book().foods[now.thing.of], { moves } = food.eat;
        while (now.step < moves.length && now.t >= moves[now.step][1]) { did(moves[now.step][0], { thing: now.thing }); now.step++; }
        if (now.eaten || now.step < moves.length || now.t < moves.at(-1)[1] + 0.25) return;
        now.eaten = true;
        if (!eat(state, book().foods)) return;
        did('ate', { food });
        if (!state.known[now.thing.of]) { state.known[now.thing.of] = true; say(food.says); }
        core.emit('changed');
      },
      cut(now) {
        const { chops, done } = rules().cut;
        while (now.step < chops.length && now.t >= chops[now.step]) { did('chop', { thing: now.thing, n: now.step }); now.step++; }
        if (now.made || now.t < done) return;
        now.made = true;
        if (cut(state)) { did('made', { thing: hands.left }); core.emit('changed'); }
      },
      drink(now) {
        const { cups, sips, water } = rules().drink;
        const n = now.step, next = n % 2 ? sips[n >> 1] : cups[n >> 1];
        if (next === undefined || now.t < next) return;
        now.step++;
        if (n % 2) { if (n === 1) state.tally.drunk++; p.water = Math.min(WATER, p.water + water); did('gulp'); core.emit('changed'); } else did('cup');
      },
    };

    const undo = [
      core.on('press', (action) => {
        if (state.mode !== 'play' || !press[action] || p.health <= 0) return;
        if (action === 'touch' && !shared.doing) { press.touch(); return; }
        // The same button again breaks it off.
        if (shared.doing) { const { what, t, again } = shared.doing; if (busy() && t > 0.35 && action === (again ?? { eat: 'use', cut: 'bait', drink: 'touch' }[what])) stop(); return; }
        if (action !== 'touch') press[action]();
      }),
      core.on('dodge', stop),
      core.on('fight', ({ name }) => { if (name === 'wound' && busy()) stop(); }),
      // What you held lies where you fell.
      core.on('fallen', () => { stop(); if (hands.left) lay(letGo(state), p, p.yaw, { mine: true }); core.emit('changed'); }),
      // A beaten animal leaves its leather and meat.
      core.on('leaves', (me) => {
        const from = { x: me.at.x, y: island.floor(me.at.x, me.at.z), z: me.at.z };
        for (const [kind, way] of /** @type {[string, number][]} */ ([['leather', 0.9], ['meat', -0.9]])) lay({ kind, of: me.state.kind }, from, me.at.yaw + way);
        did('left');
      }),
    ];

    return {
      plants, lay, grown, nameOf, begin, quit: stop, armed,
      add(more) { learned.add(more); return () => { learned.delete(more); }; },
      get near() { return near; },
      get about() { return about(hands.left, book()); },
      get guardDown() { return busy(); },
      // How fast you can walk right now, as a share.
      get slow() { return shared.doing ? shared.doing.slow ?? rules().slow[shared.doing.what] : 1; },
      step(dt) {
        if (p.health > 0) thirst(p, dt, Boolean(shared.foe), rules().thirst);
        const now = shared.doing;
        if (now) {
          now.t += dt;
          (now.go ?? go[now.what])(now);
          if (shared.doing === now && now.t >= now.long) { shared.doing = null; did('done', { was: now.what }); }
        }
        if ((look -= dt) < 0) { look = 0.05; near = shared.doing || p.health <= 0 ? null : reachable(); }
        if (shared.taking) {
          shared.taking.t += dt;
          if (shared.taking.t >= 0.42 && !things.knife.taken) { things.knife.taken = true; hands.right = 'knife'; core.emit('taken', 'knife'); core.emit('changed'); }
          if (shared.taking.t > 1.1) shared.taking = null;
        }
      },
      stop() { for (const run of undo) run(); shared.doing = null; },
    };
  },
};
