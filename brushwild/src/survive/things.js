// What you do with your left hand, and what lies in the world: picking up, dropping, eating, cutting bait and drinking.
// Here is only what happens. src/survive/show.js draws what lies and grows, and src/player/hands.js your hands.
//   shared.doing   what your hands are busy with: { what, t, long, ... }, or null. what is pick, drop, eat, cut, walk (to the water), drink or whack
//   core.on('did', ({ what, ... }) => ...)   each small moment of it, for sounds and splashes
//   core.on('changed')                       something lasting changed: a good moment to save
// Other modules add more to do with add({ targets(offer), uses: { kind() {} } }): a target has a label and act(), and may
// start something with begin(what, seconds, { go(now), busy, slow, again }).
import { clamp, span, turnTo } from '../lib/math.js';
import { lieAt, lieIn, restingPlace } from './ground.js';
import { about, cut, eat, hold, letGo, ripe, thirst, WATER, wear } from './rules.js';
import { shoreFrom } from './shore.js';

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
    // Those of them you could come close to soon. Looked up again when you have walked a few steps.
    let close = { x: 1e9, z: 1e9, list: [] };
    const around = () => { if (span(p.x - close.x, p.z - close.z) > 8) close = { x: p.x, z: p.z, list: plants.filter((one) => Math.abs(one.x - p.x) < 14 && Math.abs(one.z - p.z) < 14) }; return close.list; };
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

    // What grows at your feet, such as a root at the water's edge, only has to be ahead of an empty hand.
    const looksAt = ({ what, x, y, z }) => {
      const d = span(x - p.x, z - p.z), tilt = Math.atan2((y ?? p.y) - p.y - core.tuning.body.eyes, Math.max(d, 0.3));
      return (d < 0.4 || Math.abs(turnTo(p.yaw, Math.atan2(p.x - x, p.z - z))) < 0.6) && (Math.abs(tilt - p.pitch) < 1.1 || (what === 'fruit' && y - p.y < 0.5 && !hands.left));
    };
    // Turns you to a place, and walks you closer until you are this far away. Your own steps don't count meanwhile.
    const approach = (x, z, near, dt, fast = 4.2) => {
      const off = turnTo(p.yaw, Math.atan2(p.x - x, p.z - z)), far = span(x - p.x, z - p.z), gap = far - near;
      if (Math.abs(off) > 0.12) p.yaw += clamp(off * 9, -4, 4) * dt;
      if (gap > 0.02) { const v = Math.min(fast, gap * 9); p.vx = (x - p.x) / far * v; p.vz = (z - p.z) / far * v; }
    };

    // Whether a fruit on its plant is roughly in the picture: up to 20 degrees past its edge, so you never have to aim. An upright
    // phone sees 23 degrees to each side, a wide screen 45. What grows at your feet only has to be ahead of you.
    const inPicture = ({ x, y, z }) => {
      const d = span(x - p.x, z - p.z); if (d < 0.3) return true;
      const high = (shared.camera?.fov ?? 70) * Math.PI / 360, wide = Math.atan(Math.tan(high) * (shared.camera?.aspect ?? 0.58)), tilt = Math.atan2(y - p.y - core.tuning.body.eyes, d);
      return Math.abs(turnTo(p.yaw, Math.atan2(p.x - x, p.z - z))) < wide + 0.35 && (y - p.y < 0.5 || Math.abs(tilt - p.pitch) < high + 0.35);
    };

    // What you could touch from where you stand. Things you look at come first.
    const reachable = () => {
      const { hand, drink, whack } = rules();
      let best = null, least = 1e9;
      const offer = (what, x, z, far, more) => {
        const dx = x - p.x, dz = z - p.z, d = span(dx, dz);
        if (d > far) return;
        // Up and down count too: next to a palm, look down for what you dropped and up for the fruit.
        const tilt = Math.atan2((more.y ?? p.y) - p.y - core.tuning.body.eyes, Math.max(d, 0.3));
        // gain: for something large that you came to with something in your hand, so what lies at your feet isn't in its way.
        const score = d - (more.gain ?? 0) + (d > 0.4 ? Math.abs(turnTo(p.yaw, Math.atan2(-dx, -dz))) * 1.1 : 0) + Math.abs(tilt - p.pitch) * 1.3;
        if (score < least) { least = score; best = { what, x, z, ...more }; }
      };
      const { knife } = things;
      if (!knife.taken) offer('knife', knife.x, knife.z, core.tuning.touch.far, { thing: knife });
      for (const one of things.lying) if (!(one.by && one.left < 1) && Math.abs(one.y - p.y) < 2.4) offer('lying', one.x, one.z, hand.reach, { thing: one, y: one.y }); // not out of an animal's mouth
      for (const plant of around()) {
        if (Math.abs(plant.x - p.x) > 4 || Math.abs(plant.z - p.z) > 4) continue;
        if (plant.high) { // out of reach: the knife can knock one down, if you stand in front of the trunk
          const i = plant.fruits.findIndex((_, k) => grown(`${plant.id}/${k}`) >= 1);
          if (i >= 0 && Math.abs(turnTo(p.yaw, Math.atan2(p.x - plant.x, p.z - plant.z))) < whack.turn) offer('palm', plant.stem.x, plant.stem.z, whack.reach, { thing: { kind: 'food', of: plant.of }, id: `${plant.id}/${i}`, plant, y: p.y + core.tuning.body.eyes });
          continue;
        }
        plant.fruits.forEach((fruit, i) => { const id = `${plant.id}/${i}`; if (grown(id) >= 1 && inPicture(fruit)) offer('fruit', fruit.x, fruit.z, hand.reach, { thing: { kind: 'food', of: plant.of }, id, y: fruit.y, plant, cut: book().foods[plant.of].grows.cut }); });
      }
      for (const { targets } of learned) targets?.(offer);
      // In ponds and streams and around them you can always drink, unless you look at something else you could touch, or at the open map, or fight.
      if (!p.room && !shared.raised && !shared.foe && !(best && looksAt(best)) && island.fresh(p.x, p.z) < drink.near) best = { what: 'water', ...island.freshAt(p.x, p.z) };
      return best;
    };

    const begin = (what, long, more = {}) => { shared.doing = { what, t: 0, long, step: 0, ...more }; did(`${what} starts`); };
    // Breaks off what you were doing. Whatever you held is still in your hand.
    const stop = () => { if (shared.doing) { const { what } = shared.doing; shared.doing = null; did('stopped', { was: what }); } };
    const busy = () => Boolean(shared.doing) && (BUSY.has(shared.doing.what) || shared.doing.busy === true);
    const armed = () => { if (hands.right === 'knife') return true; say('You need the knife for that.'); return false; };

    // From further away you first walk to the water's edge. In the water you drink where you stand.
    const toWater = () => {
      const { long, edge } = rules().drink, spot = island.fresh(p.x, p.z) > edge + 0.12 ? shoreFrom(scene, core.tuning.body, p, edge) : null;
      if (spot) begin('walk', 6, { slow: 0, spot }); else begin('drink', long);
    };

    const press = {
      touch() {
        const target = near = reachable();
        if (!target || shared.taking) return;
        if (target.what === 'knife') { shared.taking = { t: 0, thing: 'knife' }; core.emit('take', 'knife'); return; }
        if (target.what === 'water') { toWater(); return; }
        if (target.act && !(target.takes && hands.left)) { target.act(); return; }
        if (hands.left) { say(`Hand full. Drop the ${nameOf(hands.left)} first.`); did('full'); return; }
        if (target.cut) { if (armed()) begin('whack', rules().whack.long, { busy: true, slow: 0, id: target.id, plant: target.plant, fruit: { x: target.x, y: target.y, z: target.z }, target: { x: target.x, y: target.y, z: target.z } }); return; }
        if (target.what === 'palm') { if (armed()) begin('whack', rules().whack.long, { busy: true, slow: 0, id: target.id, plant: target.plant, target: { x: target.x, y: p.y + 1.36, z: target.z } }); return; }
        begin('pick', rules().hand.pick, { target });
      },
      use() {
        if (!hands.left) return;
        for (const { uses } of learned) if (uses?.[hands.left.kind]) { uses[hands.left.kind](); return; }
        const { listen, use } = about(hands.left, book()) ?? {};
        if (listen) { begin('listen', listen.long, { slow: 0.6, go(one) { if (one.t < listen.at || one.heard) return; one.heard = true; did(listen.says); say(use); } }); return; } // you hold it close
        if (hands.left.kind !== 'food') { say(about(hands.left, book())?.use ?? 'Nothing happens.'); return; }
        const { eat: how } = book().foods[hands.left.of];
        if (how.bare || armed()) begin('eat', how.long, { thing: { ...hands.left } });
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
        if (!eat(state, book().foods, rules().effect)) return;
        did('ate', { food });
        if (food.effect) did('effect', { effect: p.effect });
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
      // Two blows against the trunk, and a coconut falls into your hand. Until then it still hangs there. Fruit that grows on its
      // trunk ("cut" in its file) is cut off at its stalk instead.
      whack(now, dt) {
        const { hits, caught } = rules().whack, { plant, id, fruit } = now, stem = fruit ?? plant.stem, wide = 0.24 * plant.size, far = Math.max(0.01, span(p.x - stem.x, p.z - stem.z));
        approach(stem.x, stem.z, wide + 0.78, dt);
        const front = 0.8 * wide / far, side = 0.6 * wide / far, dx = p.x - stem.x, dz = p.z - stem.z;
        if (fruit) Object.assign(now.target, { x: fruit.x, y: fruit.y + 0.16, z: fruit.z }); else Object.assign(now.target, { x: stem.x + dx * front + dz * side, y: p.y + 1.42, z: stem.z + dz * front - dx * side });
        while (now.step < hits.length && now.t >= hits[now.step]) { did('whack', { at: { ...now.target }, plant, n: now.step }); now.step++; }
        if (now.caught || now.t < caught) return;
        now.caught = true;
        if (grown(id) < 1 || !hold(state, { kind: 'food', of: plant.of })) return;
        things.picked[id] = Math.round(state.clock);
        did('picked', { thing: hands.left, from: fruit ? 'fruit' : 'palm' }); core.emit('changed');
      },
      drink(now, dt) {
        const { cups, sips, water, edge } = rules().drink, pond = island.freshAt(p.x, p.z);
        if (now.t < 0.95 && island.fresh(p.x, p.z) > edge - 0.5) approach(pond.x, pond.z, 99, dt); // looks at the water
        const n = now.step, next = n % 2 ? sips[n >> 1] : cups[n >> 1];
        if (next === undefined || now.t < next) return;
        now.step++;
        if (n % 2) { if (n === 1) state.tally.drunk++; p.water = Math.min(WATER, p.water + water); did('gulp'); core.emit('changed'); } else did('cup');
      },
    };

    // Whether a kind of thing has no use any more, such as leather once there is a map.
    const useless = (kind) => [...learned].some((one) => one.useless?.(kind));
    // Walks, then drinks, or does what comes then. If something is in the way after all, you do it from where you got to.
    go.walk = (now, dt) => {
      const { spot } = now, far = span(spot.x - p.x, spot.z - p.z);
      if (far < 0.08 || now.t > 2.6) { if (now.then) now.then(); else begin('drink', rules().drink.long); return; }
      approach(spot.x, spot.z, 0, dt, rules().drink.speed);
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
      core.on('fight', ({ name }) => { if ((name === 'wound' && busy()) || (name === 'begin' && shared.doing?.what === 'walk')) stop(); }),
      // What you held lies where you fell.
      core.on('fallen', () => { stop(); p.effect = null; if (hands.left) lay(letGo(state), p, p.yaw, { mine: true }); core.emit('changed'); }),
      // A beaten animal leaves its leather and meat, or what its file says. Nobody eats a panther.
      core.on('leaves', (me) => {
        const from = { x: me.at.x, y: island.floor(me.at.x, me.at.z), z: me.at.z }, { leaves = ['leather', 'meat'] } = files[`data/animals/${me.state.kind}.json`] ?? {};
        for (const [kind, way] of /** @type {[string, number][]} */ ([['leather', 0.9], ['meat', -0.9]])) if (leaves.includes(kind) && !useless(kind)) lay({ kind, of: me.state.kind }, from, me.at.yaw + way);
        did('left');
      }),
    ];

    return {
      plants, lay, grown, nameOf, begin, quit: stop, armed,
      add(more) { learned.add(more); return () => { learned.delete(more); }; },
      get near() { return near; },
      get about() { return about(hands.left, book()); },
      // What the use button does with what you hold, or null.
      get does() { const facts = about(hands.left, book()); return !facts || useless(hands.left.kind) ? null : hands.left.kind === 'food' ? 'Eat' : (shared.raised && facts.closes) || facts.button || null; },
      get guardDown() { return busy(); },
      // How fast you can walk right now, as a share.
      get slow() { return shared.doing ? shared.doing.slow ?? rules().slow[shared.doing.what] : 1; },
      step(dt) {
        if (wear(p, dt)) did('faded');
        if (p.health > 0) thirst(p, dt * (p.room ? 1 : island.zones.thirst(p.x, p.z)), Boolean(shared.foe), rules().thirst);
        const now = shared.doing;
        if (now) {
          now.t += dt;
          // Moving breaks off the way to the water, and drinking. A thumb that was still walking when you pressed gets a moment to lift.
          if (now.what === 'walk' || now.what === 'drink') { const { x, z } = core.get('input') ?? now, push = Math.hypot(x || 0, z || 0); now.rested ||= push < 0.25; if (push > 0.5 && (now.rested || now.t > 0.7)) { stop(); return; } }
          (now.go ?? go[now.what])(now, dt);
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
