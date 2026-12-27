// The quest as you play it: scoring the map, the totem, the altar, the walls, the niches and the machine. The rules are in
// rules.js. src/quest/scenery.js and map.js draw it, and src/ui/ask.js shows the ? and what you read.
//   core.get('quest').now     { id, text }: what to do now
//   shared.quest              what is moving: slabs (0 shut to 1 open, one for each stair), lights (for each totem), carved
//                             (for each floor's bait), hum (the machine, 0 to 1), score (how much of the map is cut)
//   shared.raised             whether you hold the map up
//   core.on('read', ({ text, room }))   you read something. core.on('objective') the sentence of the ? has changed
import { clamp, span } from '../lib/math.js';
import { about } from '../survive/rules.js';
import { cutAt } from './chart.js';
import * as rules from './rules.js';
import { whereIs } from './where.js';

export default {
  name: 'quest',
  order: 22,
  after: ['things'],
  start(core) {
    const { state, shared, files } = core, { scene } = shared, { inside, totems } = scene, { spots, gates } = inside, p = state.player, q = state.quest, live = core.get('things');
    const book = () => rules.questBook(files), tuning = () => core.tuning.quest, floors = book().floors.length, parts = Object.keys(book().parts);
    const say = (text) => core.emit('say', text), did = (what, more) => core.emit('did', { what, ...more }), changed = () => core.emit('changed');
    const nameOf = (kind) => about({ kind, of: '' }, { foods: {}, things: files['data/things.json'] })?.name ?? kind;
    // Slabs that should be open: the stair to each floor, and the last one once the last wall is read.
    const opens = (k) => (k < floors ? rules.isOpen(state, book(), k + 1) : rules.lastRead(state, book()));
    /** @type {{ slabs: number[], lights: number[], carved: number[], hum: number, score: number, share: number, lit: any }} */ const now = shared.quest = { slabs: gates.map((_, k) => (opens(k) ? 1 : 0)), lights: totems.map(() => 0), carved: Array.from({ length: floors }, (_, i) => (rules.isCarved(state, book(), i + 1) ? 1 : 0)), hum: q.ended ? 1 : 0, score: 0, share: 0, lit: null };
    gates.forEach((gate, k) => { gate.open = now.slabs[k] > 0; });
    shared.raised = false;

    // A save can be damaged, and a slab can be shut again in a later version. Nothing may be behind it, neither you nor a thing.
    const reached = inside.reached(), hall = inside.byName.get('hall'), front = inside.world(1.7, 28.6);
    if (p.room) { const { u, v } = inside.local(p.x, p.z); if (!reached.has(p.room) || !inside.stand(u, v, inside.floorAt(p.room, p.x, p.z))) Object.assign(p, front, { room: 'hall', y: hall.y0 }); }
    for (const one of state.things.lying) if (one.room && (!reached.has(one.room) || inside.find(inside.local(one.x, one.z).u, inside.local(one.x, one.z).v, one.y)?.name !== one.room)) Object.assign(one, front, { room: 'hall', y: hall.y0 });

    let objective = rules.objective(state, book()), wait = 0;
    const place = (u, v) => inside.world(u, v), text = (words, room = p.room) => core.emit('read', { text: words, room, x: p.x, z: p.z });
    // The point of something long that is nearest to you.
    const along = (at, half, v) => place(clamp(inside.local(p.x, p.z).u, at.u - half, at.u + half), v);
    const give = (what, target, go) => live.begin(what, tuning().give.long, { target, slow: 0.4, go(one) { if (one.step || one.t < tuning().give.gives) return; one.step = 1; go(); changed(); } });

    // There is only one map. Whoever tries to make another hears where it is.
    const already = () => { const one = state.things.lying.find(({ kind }) => kind === 'map'); say(`You already have a map. ${q.laid ? 'It lies on the altar.' : one ? whereIs(scene, one) : ''}`.trim()); };
    const score = () => {
      if (rules.mapExists(state)) { already(); return; }
      if (!live.armed()) return;
      if (shared.foe) { say('Not now.'); return; }
      const { long, cuts, done } = tuning().score, input = core.get('input'), from = now.score;
      live.begin('score', long, {
        busy: true, slow: 0.25, t: from, step: cuts.filter((t) => t < from).length, thing: { ...state.hands.left },
        go(one) {
          one.share = now.share = cutAt(one.t, tuning().score);
          if (!one.made && !input.holding('use')) { now.score = one.t; live.quit(); return; }
          while (one.step < cuts.length && one.t >= cuts[one.step]) { did('scratch', { n: one.step }); one.step++; }
          if (one.made || one.t < done) return;
          one.made = true; now.score = 0;
          if (rules.makeMap(state)) { shared.raised = true; did('made', { thing: state.hands.left }); changed(); }
        },
      });
    };
    const engrave = (totem) => {
      if (state.hands.left?.kind !== 'map') { say('Nothing to write on.'); did('bare'); return; }
      if (!live.armed()) return;
      const { long, cuts, done } = tuning().engrave;
      shared.raised = true; now.lit = totem.i;
      live.begin('engrave', long, {
        busy: true, slow: 0, again: 'touch', totem, notch: totem.notch,
        go(one) {
          one.share = cutAt(one.t, tuning().engrave);
          if (one.step === 0) { one.step = 1; did('wakes', { totem }); }
          while (one.step - 1 < cuts.length && one.t >= cuts[one.step - 1]) { did('scratch', { n: one.step }); one.step++; }
          if (one.made || one.t < done) return;
          one.made = true;
          if (rules.engrave(state, totem.notch) === 'cut') { did('letter', { totem }); changed(); }
        },
      });
    };
    const altar = () => {
      const takes = rules.altarTakes(state, book());
      if (takes === 'unfinished') { say('The map isn’t finished.'); return; }
      const at = along(spots.altar, 0.8, spots.altar.v);
      give('give', { ...at, y: spots.altar.y + spots.altar.tall }, () => { const gave = rules.offer(state, book()); if (gave) { shared.raised = false; did('gave', gave); } });
    };

    const forget = live.add({
      useless: (kind) => kind === 'leather' && rules.mapExists(state),
      uses: {
        leather: score,
        map() { if (shared.foe) { say('Not now.'); return; } shared.raised = !shared.raised; did(shared.raised ? 'raise' : 'lower'); },
      },
      targets(offer) {
        if (!p.room) {
          for (const totem of totems) {
            const far = span(p.x - totem.x, p.z - totem.z); if (far > 4 || q.letters.includes(totem.notch)) continue;
            offer('totem', totem.x + totem.face.x * 0.4, totem.z + totem.face.z * 0.4, 2.1, { y: totem.y + 1.6, label: state.hands.left?.kind === 'map' ? 'Cut the letter into the map' : 'Touch the stone', act: () => engrave(totem) });
          }
          const { u, v } = inside.local(p.x, p.z), { entrance } = spots;
          if (Math.abs(u) < 4 && v > entrance.v && v < entrance.v + 7) { const at = place(entrance.u, entrance.v); offer('stone', at.x, at.z, 7.2, { y: entrance.y, label: 'Read the stone', act: () => text(book().entrance) }); }
          return;
        }
        const { left } = state.hands, held = rules.heldPart(state, book()), takes = p.room === 'hall' ? rules.altarTakes(state, book()) : null;
        if (takes) { const at = along(spots.altar, 0.9, spots.altar.v), high = spots.altar.y + spots.altar.tall; offer('altar', at.x, at.z, 2.3, { y: high, label: `Lay the ${nameOf(left.kind)} on the altar`, act: altar }); }
        for (const wall of spots.walls) if (wall.room === p.room) { const at = along(wall, 2.6, wall.v + wall.face * 0.2); offer('wall', at.x, at.z, 4.2, { y: wall.y, label: 'Read the wall', act: () => { text(book().floors[wall.floor - 1].wall); if (rules.readWall(state, book(), wall.floor)) { did('readwall', { floor: wall.floor }); changed(); } } }); }
        for (const bait of spots.baits) if (bait.room === p.room && now.carved[bait.floor - 1] >= 1 && !q.seen.includes(bait.floor)) { const at = place(bait.u, bait.v + bait.face * 0.2); offer('bait', at.x, at.z, 2.6, { y: bait.y, label: 'Look at the carving', act: () => { if (rules.lookAtBait(state, book(), bait.floor)) { did('seen', { floor: bait.floor }); changed(); } } }); }
        parts.forEach((part, i) => {
          const name = nameOf(part), waits = q.niche.includes(part), take = (target) => () => give('take', target, () => { if (rules.takeFromNiche(state, part)) did('picked', { thing: state.hands.left, from: 'niche' }); });
          const niche = spots.niches[i], { bench, sockets } = spots;
          if (niche && p.room === niche.room) {
            const at = { ...place(niche.u, niche.v + 0.15), y: niche.y };
            if (held === part) offer('niche', at.x, at.z, 1.8, { y: at.y, label: `Put the ${name} in its niche`, act: () => give('give', at, () => { if (rules.putInNiche(state, book())) did('nested', { part }); }) });
            else if (waits) offer('niche', at.x, at.z, 1.8, { y: at.y, takes: true, label: `Take the ${name}`, thing: { kind: part, of: '' }, act: take(at) });
          }
          if (p.room === bench.room && waits) { const at = { ...place(bench.u, bench.v + (i - (parts.length - 1) / 2) * 0.6), y: bench.y + bench.tall }; offer('bench', at.x, at.z, 1.9, { y: at.y, takes: true, label: `Take the ${name}`, thing: { kind: part, of: '' }, act: take(at) }); }
          if (p.room === sockets.room && !q.sockets.includes(part) && !rules.isCovered(state, book(), part)) {
            const at = { ...place(sockets.u + (i - (parts.length - 1) / 2) * sockets.gap, sockets.v + sockets.face * 0.24), y: sockets.y + 0.95 }, line = book().parts[part].socket;
            if (held) offer('socket', at.x, at.z, 2.2, { y: at.y, label: `Push in the ${nameOf(held)}`, more: line, act: () => give('give', at, () => { const how = rules.pushIn(state, book(), part); if (how) did(how === 'fits' ? 'locks' : 'clunk', { part }); }) });
            else offer('socket', at.x, at.z, 2.2, { y: at.y, label: 'Read the line', act: () => text(line) });
          }
        });
      },
    });
    const undo = [forget,
      core.on('hand', () => { if (state.hands.left?.kind === 'leather' && rules.mapExists(state)) already(); }), // its menu has nothing but Drop
      // What an animal had in its stomach lies among the leather and the meat.
      core.on('leaves', (me) => {
        const first = !q.left.length, part = rules.leavePart(state, book(), me.state.kind);
        if (part) { live.lay({ kind: part, of: '' }, { x: me.at.x, y: scene.island.floor(me.at.x, me.at.z), z: me.at.z }, me.at.yaw + Math.PI, { mine: true }); did('clink', { part }); if (first) say(book().metal); }
        changed();
      }),
      core.on('did', ({ what }) => { if (what === 'stopped' || what === 'done') now.lit = null; }),
      core.on('fallen', () => { shared.raised = false; })];

    return {
      get now() { return objective; }, get book() { return book(); },
      step(dt) {
        const { left } = state.hands;
        if (left?.kind !== 'leather') now.score = now.share = 0;
        if (left?.kind !== 'map' || shared.foe) shared.raised = false;
        gates.forEach((gate, k) => {
          if (!opens(k) || now.slabs[k] >= 1) return;
          if (now.slabs[k] === 0) did('grind', { gate });
          now.slabs[k] = Math.min(1, now.slabs[k] + dt / tuning().slab); gate.open = now.slabs[k] > 0.7;
          if (now.slabs[k] >= 1) did('settles', { gate });
        });
        now.carved.forEach((share, i) => {
          if (share >= 1 || !rules.isCarved(state, book(), i + 1)) return;
          if (share === 0) did('carves', { floor: i + 1 });
          now.carved[i] = Math.min(1, share + dt / tuning().carve);
        });
        totems.forEach((totem, i) => { const goal = q.letters.includes(totem.notch) ? 0.35 : now.lit === i ? 1 : 0; now.lights[i] += clamp((now.lit === i ? 1 : goal) - now.lights[i], -dt / 2.5, dt / 1.6); });
        // The machine runs once everything is in place.
        if (rules.mended(state, book()) && now.hum < 1) {
          if (now.hum === 0) did('hums');
          now.hum = Math.min(1, now.hum + dt / tuning().hum);
          if (now.hum >= 1 && !q.ended) { q.ended = true; core.emit('ending'); changed(); }
        }
        if ((wait -= dt) > 0) return;
        wait = 0.1;
        const next = rules.objective(state, book());
        if (next.text !== objective.text) { objective = next; core.emit('objective', next); }
      },
      stop() { for (const run of undo) run(); shared.quest = null; },
    };
  },
};
