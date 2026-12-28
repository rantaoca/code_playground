// What bait does to animals, for every kind. A kind's file names the food its bait is made from ("bait"), and all
// distances and times are in tuning.json under "bait".
//   The right bait: one animal of that kind smells it, comes, stops for a moment, eats, and lets you near for a while.
//   The wrong bait: an animal that finds it lifts its head, turns away and leaves.
//   No animal of that kind around: one wanders in from out of your sight.
// Bait is a thing that lies there, { kind: 'bait', of, id }. by says which animal has it, and left how much there still is.
// me.state.lure is what the animal is up to, and me.state.baited until when it won't run from a fight.
import { clamp, span, turnTo } from '../lib/math.js';
import { calmDown } from './flee.js';
import { follow, forget } from './way.js';

// The nearest place from where an animal can eat what lies at (x, z), or null: bait far out on the water reaches nobody.
export function eatingSpot(mover, { x, z }, reach) {
  if (mover.free(x, z, 0.3)) return { x, z };
  for (let far = 0.4; far <= reach; far += 0.4) for (let i = 0; i < 12; i++) {
    const w = i / 12 * Math.PI * 2, px = x + Math.cos(w) * far, pz = z + Math.sin(w) * far;
    if (mover.free(px, pz, 0.3)) return { x: px, z: pz };
  }
  return null;
}

export function makeLure({ core, list, mover, random, renew }) {
  const { state } = core, { things } = state, rules = () => core.tuning.bait, idle = (me) => me.rig && me.state.lies === undefined && !me.fighting && !me.flight && !me.state.lure && me.state.flee?.stage !== 'run';
  const lying = () => things.lying ?? [], kindOf = (me) => core.files[`data/animals/${me.state.kind}.json`], find = (id) => lying().find((one) => one.id === id);

  // It lets go of the bait, and the next animal may have it.
  const release = (me) => {
    const { lure } = me.state, bait = lure && find(lure.id);
    if (bait?.by === me.state.id) delete bait.by;
    delete me.state.lure; forget(me);
  };
  const call = (me, bait, stage = 'smell') => {
    if (me.state.flee) calmDown(me); // it had run away and waited there
    bait.by = me.state.id; me.state.lure = { id: bait.id, stage, t: 0 };
    forget(me); me.stop(); me.face(null); me.watch(null); me.low = null; // it no longer hides under water
  };
  // The places are chosen so that nobody sees the animal appear.
  const wanderIn = (bait) => {
    const { from, unseen } = rules(), p = state.player, faded = core.tuning.animals;
    const score = (me) => (me.state.lies !== undefined ? (me.state.lies > faded.lies + faded.fades ? 0 : 1e9) : !(idle(me) || me.asleep) ? 1e9 : span(me.at.x - p.x, me.at.z - p.z) < unseen + 10 ? 1e6 : me.state.trail || me.state.spared ? 1e4 : 1e3) - span(me.at.x - p.x, me.at.z - p.z);
    const me = list.filter((one) => kindOf(one)?.bait === bait.of && one.state.home).sort((a, b) => score(a) - score(b))[0];
    if (!me || score(me) > 1e8) return;
    let best = null, least = 1e9;
    for (let i = 0; i < 40; i++) {
      const w = random() * Math.PI * 2, r = from[0] + (from[1] - from[0]) * random(), x = bait.x + Math.cos(w) * r, z = bait.z + Math.sin(w) * r;
      if (!me.mover.free(x, z, 0.8)) continue;
      const dx = x - p.x, dz = z - p.z, far = span(dx, dz), ahead = Math.cos(turnTo(p.yaw, Math.atan2(-dx, -dz)));
      const seen = Math.max(0, unseen - far) * 4 + Math.max(0, ahead) * 20 - far * 0.2;
      if (seen < least) { least = seen; best = { x, z }; }
    }
    if (!best) return;
    if (me.state.lies !== undefined) renew(me, best); else { calmDown(me); me.place(best.x, best.z, Math.atan2(best.x - bait.x, best.z - bait.z)); }
    Object.assign(me.state, { x: best.x, z: best.z, home: { ...best } });
    call(me, bait, 'come');
  };

  const STAGES = {
    smell(me, lure, bait) { if (!lure.told) { lure.told = true; me.play('scent'); } if (lure.t > 1.5) next(me, 'come', bait); },
    come(me, lure, bait, dt) {
      const { arrives, wary } = rules(), slow = Math.sqrt(me.size), { trot, run } = me.paces;
      lure.to ??= eatingSpot(me.mover, bait, rules().reach);
      const left = follow(me, me.mover, lure.to ?? bait, { pace: lure.pace ?? 'trot', speed: lure.speed ?? 0 }, dt);
      if (left === 'none') { bait.lost = [...(bait.lost ?? []), me.state.id]; release(me); return; } // it can't get there: another one may
      if (left === null) return;
      if (lure.speed === undefined) { // as fast as it must to be there in time
        const need = (left - wary) / Math.max(4, arrives - lure.t);
        lure.pace = need > trot.speed * slow * 1.05 ? 'run' : 'trot'; lure.speed = clamp(need, trot.speed * slow * 0.8, run.speed * slow);
      }
      if (left < wary * Math.max(0.8, slow)) next(me, 'wary', bait);
    },
    // It stops short and looks around, or at you.
    wary(me, lure, bait) {
      const p = state.player;
      if (!lure.told) { lure.told = true; me.stop(); me.play('scent', { seconds: 1.5 }); }
      const near = span(p.x - me.at.x, p.z - me.at.z) < 14;
      me.watch(near ? { x: p.x, y: p.y + 1.5, z: p.z } : { x: bait.x, y: bait.y + 0.1, z: bait.z });
      if (lure.t > 1.5) { me.watch(null); next(me, 'creep', bait); }
    },
    creep(me, lure, bait, dt) {
      const far = span(bait.x - me.at.x, bait.z - me.at.z), snout = 0.9 * me.size, speed = me.paces.walk.speed < rules().creeps ? rules().creeps * Math.sqrt(me.size) : 0; // nobody waits for a slow walker
      const left = far < snout + 0.05 ? 0 : follow(me, me.mover, lure.to ?? bait, { pace: 'walk', speed }, dt);
      if (left === 'none' || lure.t > 14) { release(me); return; }
      if (left !== null && (left < 0.35 || far < snout + 0.05)) next(me, 'eat', bait);
    },
    eat(me, lure, bait, dt) {
      me.stop(); me.face(Math.atan2(me.at.x - bait.x, me.at.z - bait.z));
      if (!lure.told) { lure.told = true; me.play('eat'); }
      const { eats } = rules(), left = clamp(1 - (lure.t - 0.6) / eats), bites = Math.floor(lure.t / 0.95);
      bait.left = Math.round(left * 100) / 100;
      if (bites !== lure.bites) { lure.bites = bites; if (bites) core.emit('did', { what: 'munch', at: me.at }); }
      if (left > 0) return;
      lying().splice(lying().indexOf(bait), 1);
      me.rig.rest(0.5); me.face(null); me.mood('calm'); core.emit('changed');
      next(me, 'full', bait);
    },
    // Content: it stays around, and doesn't mind you.
    full(me, lure, _, dt) {
      const { stays } = rules();
      me.watch(null);
      if ((lure.wait = (lure.wait ?? 2.5) - dt) < 0) {
        lure.wait = 5 + random() * 4;
        const w = random() * Math.PI * 2, x = me.at.x + Math.cos(w) * 3, z = me.at.z + Math.sin(w) * 3, pick = random();
        me.mood('calm');
        if (pick < 0.35 && me.mover.free(x, z, 0.7)) me.go(x, z, 'walk'); else { me.stop(); me.play(pick < 0.6 ? 'sniff' : pick < 0.8 ? 'look' : 'greet'); }
      }
      if (lure.t > stays) { me.state.baited = 0; next(me, 'leave'); }
    },
    // Wanders off, shy again.
    leave(me, lure, _, dt) {
      if (!lure.to) {
        const p = state.player, { home } = me.state;
        lure.to = home;
        for (let i = 0, best = -1e9; i < 24; i++) { const w = random() * Math.PI * 2, r = 14 + random() * 10, x = me.at.x + Math.cos(w) * r, z = me.at.z + Math.sin(w) * r, far = span(x - p.x, z - p.z) - span(x - home.x, z - home.z) * 0.3; if (far > best && me.mover.free(x, z, 0.8)) { best = far; lure.to = { x, z }; } }
      }
      const left = follow(me, me.mover, lure.to, { pace: 'trot' }, dt);
      if (left === null || (left !== 'none' && left > 1 && lure.t < 20)) return;
      me.stop(); me.state.home = { x: me.at.x, z: me.at.z }; release(me); Object.assign(me.state, { doing: 'stand', left: 2 });
    },
    // The wrong bait.
    scorn(me, lure, bait, dt) {
      if (!lure.told) { lure.told = true; me.stop(); me.play('scent'); }
      if (lure.t < 1.7) return;
      if (!lure.shook) { lure.shook = true; me.play('shake'); }
      if (!lure.to) for (let i = 0, best = 0; i < 30; i++) { const w = random() * Math.PI * 2, x = me.at.x + Math.cos(w) * 18, z = me.at.z + Math.sin(w) * 18, far = span(x - bait.x, z - bait.z); if (far > best && me.mover.free(x, z, 0.8)) { best = far; lure.to = { x, z }; } }
      const left = lure.to ? follow(me, me.mover, lure.to, { pace: 'trot' }, dt) : 0;
      if (left === null || (left !== 'none' && left > 1 && lure.t < 20)) return;
      me.stop(); me.state.home = { x: me.at.x, z: me.at.z }; forget(me); delete me.state.lure; Object.assign(me.state, { doing: 'stand', left: 2 });
    },
  };
  const next = (me, stage, bait) => { me.state.lure = { id: bait?.id ?? me.state.lure.id, stage, t: 0, ...(['wary', 'creep'].includes(stage) ? { to: me.state.lure.to } : {}) }; if (stage !== 'creep') { me.stop(); forget(me); } };

  return {
    release,
    // Who smells what. A few times a second is enough.
    tick(dt) {
      if (Math.floor(state.clock * 4) === Math.floor((state.clock - dt) * 4)) return;
      const { smells, scorns, alone, reach } = rules();
      for (const bait of lying()) {
        if (bait.kind !== 'bait') continue;
        const by = bait.by && list.find((me) => me.state.id === bait.by);
        if (bait.by && by?.state.lure?.id !== bait.id) delete bait.by; // whoever came for it is gone
        for (const me of list) {
          const wants = kindOf(me)?.bait;
          if (!wants || wants === bait.of || me.state.snubs === bait.id || !idle(me) || span(me.at.x - bait.x, me.at.z - bait.z) > scorns) continue;
          me.state.snubs = bait.id; me.state.lure = { id: bait.id, stage: 'scorn', t: 0 }; forget(me);
        }
        if (bait.by || !list.some((me) => kindOf(me)?.bait === bait.of)) continue;
        if (bait.out === undefined) { // on an island in a pond, or in a zone where none of them live
          const those = list.filter((me, i) => kindOf(me)?.bait === bait.of && list.findIndex((other) => other.state.kind === me.state.kind && other.at.zone === me.at.zone) === i);
          bait.out = !those.some((me) => eatingSpot(me.mover, bait, reach));
          if (bait.out && bait.mine) core.emit('say', eatingSpot(mover, bait, reach) ? 'Nothing that eats this lives here.' : 'No animal can get to it there.');
        }
        if (bait.out) continue;
        let best = null, least = smells;
        for (const me of list) {
          if (!idle(me) || kindOf(me)?.bait !== bait.of || bait.lost?.includes(me.state.id)) continue;
          const far = span(me.at.x - bait.x, me.at.z - bait.z);
          if (far > smells) continue;
          const score = far * 0.5 + (me.state.spared ? 25 : 0); // one you have let go comes last
          if (score < least) { least = score; best = me; }
        }
        if (best) { bait.alone = 0; call(best, bait); continue; }
        // Nobody around? Then one wanders in.
        bait.alone = (bait.alone ?? 0) + 0.25;
        if (bait.alone > alone) { bait.alone = 0; delete bait.lost; wanderIn(bait); }
      }
    },
    // Leads an animal for one step. False if no bait has anything to say to it.
    step(me, dt) {
      const { lure } = me.state;
      if (!lure) return false;
      const bait = find(lure.id), after = lure.stage === 'full' || lure.stage === 'leave';
      if (!bait && !after) { // someone took it away
        release(me); me.stop(); me.face(null); me.watch(null); me.rig.rest(); me.state.baited = 0;
        me.play('look'); Object.assign(me.state, { doing: 'stand', left: 5, bored: 5 });
        return true;
      }
      lure.t += dt;
      if (!['scorn', 'leave'].includes(lure.stage)) me.state.baited = state.clock + rules().stays;
      STAGES[lure.stage](me, lure, bait, dt);
      return true;
    },
  };
}
