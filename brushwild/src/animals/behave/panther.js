// How a panther spends its day: it sleeps where leaves hide it, stretches, drinks and wanders. Once it is hungry it hunts: a deer
// while you are elsewhere, otherwise you, but only while nothing else holds your attention (calm, see animals.js). A hunt is
// always the same, so you can learn to read it:
//   It creeps from cover to cover, a little closer each time. Every time it moves you hear leaves rustle and see them fly.
//   Look at it for a moment, and it knows it has lost: it stares, then slinks away and leaves you alone for a while.
//   Miss all of that, and it growls, crouches and pounces. The pounce opens a fight (see "ambush" in its file).
// A deer always hears it in time and bounds off, so nothing bloody ever happens.
// Everything it has to remember is plain data in me.state:
//   hunger    0 to 1, and at 1 it hunts
//   stalk     { prey, step, left, t, told, seen, to }: whom, what it is doing (wait, creep, growl or chase), for how much longer,
//             how long the hunt has lasted, how often it rustled, and how much you have seen of it
//   lost      you saw it while it was after you, so now it goes
import { clamp, span, turnTo } from '../../lib/math.js';
import { drinks, toWater, wander } from './ways.js';

const yawTo = (from, to) => Math.atan2(from.x - to.x, from.z - to.z);

export default function panther(me, { you, mover, random, dt, provoke, say, calm, herd, tuning }) {
  const { state, at } = me, { home, roam } = state, { zones } = mover.island, rules = tuning.stalk;
  const start = (doing, seconds) => { state.doing = doing; state.left = seconds; }, far = you ? span(you.x - at.x, you.z - at.z) : 1e9;
  state.left -= dt; state.hunger = Math.min(1, (state.hunger ?? 0.3 + 0.6 * random()) + dt / rules.hungry);
  if (state.chased) state.chased = Math.max(0, state.chased - dt / 40);
  if (state.stalk) { hunt(me, { you, mover, random, dt, provoke, say, calm, herd, rules, start }); return; }

  // --- You, when it isn't hunting ---
  if (state.doing === 'stare') { // It has seen you, or you have seen it.
    me.stop(); me.face(you ? yawTo(at, you) : null); me.watch(you && { x: you.x, y: you.y + 1.5, z: you.z });
    if (state.left > 0) return;
    // Someone who doesn't let it go gets a fight. One you have let go once never fights again.
    state.temper ??= 1.4 + random();
    if (far < 3.4 && !state.spared && (state.chased = (state.chased ?? 0) + 1) > state.temper) { state.chased = 0; me.watch(null); provoke(); return; }
    if (!state.lost && far > 11 && random() < 0.5) { me.watch(null); me.face(null); me.mood('calm'); start('stand', 1.5); return; }
    delete state.lost; slink(me, mover, random, you); start('slink', 9);
    return;
  }
  if (state.doing === 'slink' || state.doing === 'away') {
    if (me.left < 0.7 || state.left < 0) { me.stop(); me.watch(null); me.mood('calm'); start('stand', 2 + random() * 2); }
    return;
  }
  const asleep = state.doing === 'sleep', sight = (asleep ? 3.2 : 9) * (1 - 0.4 * (you ? zones.hidden(you.x, you.z) : 0));
  if (far < sight && !(asleep && (you.speed ?? 0) < 1.5)) { me.stop(); me.play('notice'); start('stare', 2 + random()); return; }

  // --- Its day ---
  if (state.hunger >= 1 && !asleep && pick(me, { you, far, calm, herd, rules, mover })) { me.stop(); me.rig.rest(0.3); return; }
  if (state.doing === 'walk') { if (me.left < 0.6 || state.left < 0) { me.stop(); start('stand', 1.5 + random() * 3); } return; }
  if (state.doing === 'drinks') { if (!drinks(me)) start('stand', 1.5); return; }
  if (state.left > 0) return;
  if (asleep) { me.rig.rest(0.5); me.mood('calm'); me.play('stretch'); start('stand', 3.4); return; }
  const next = random();
  if (next < 0.14) { me.play('look'); start('stand', 4.5); } else if (next < 0.24) { me.play('scent'); start('stand', 3); } else if (next < 0.32) { me.play('shake'); start('stand', 2); } else if (next < 0.38) { me.play('stretch'); start('stand', 4); }
  else if (next < 0.6 && state.hunger < 0.8 && zones.hidden(at.x, at.z) > 0.25) { me.play('sleep'); start('sleep', 25 + random() * 30); }
  else if (next < 0.68 && toWater(me, mover)) start('drinks', 30);
  else if (wander(me, mover, random, home.x, home.z, roam, 'walk', (x, z) => random() * 0.6 + zones.hidden(x, z))) start('walk', 20);
  else start('stand', 1.5);
}

// Whom shall it hunt? You if you may be hunted, otherwise a deer that is far from you.
function pick(me, { you, far, calm, herd, rules, mover }) {
  const { state, at } = me, hunt = (prey) => { state.stalk = { prey, step: 'wait', left: 0.5, t: 0, told: 0, seen: 0, tries: 0 }; return true; };
  if (you && !state.spared && calm > rules.calm && far > 9 && far < rules.sees && mover.island.zones.at(you.x, you.z) === at.zone) return hunt('you');
  const kinds = me.entry.kind.hunts ?? [];
  if (you && far < rules.alone) return false;
  let best = null, near = rules.sees;
  for (const one of herd) {
    if (!kinds.includes(one.state.kind) || !one.rig || one.state.lies !== undefined || one.fighting || one.baited || one.state.lure || one.state.flee || (you && span(one.at.x - you.x, one.at.z - you.z) < rules.alone)) continue;
    const d = span(one.at.x - at.x, one.at.z - at.z); if (d < near) { near = d; best = one; }
  }
  return Boolean(best) && hunt(best.state.id);
}

// Off into the leaves, away from you.
function slink(me, mover, random, you) {
  const { at, state } = me, { hidden } = mover.island.zones, from = you ?? at;
  if (!wander(me, mover, random, at.x, at.z, 26, 'trot', (x, z) => Math.min(24, span(x - from.x, z - from.z)) * 0.15 + hidden(x, z) - span(x - state.home.x, z - state.home.z) * 0.02)) me.go(state.home.x, state.home.z, 'trot');
}

function hunt(me, { you, mover, random, dt, provoke, say, calm, herd, rules, start }) {
  const { state, at } = me, { stalk } = state, { zones } = mover.island, yours = stalk.prey === 'you', one = yours ? null : herd.find((other) => other.state.id === stalk.prey);
  const prey = yours ? you : one?.rig && one.state.lies === undefined && !one.fighting ? { x: one.at.x, z: one.at.z, yaw: one.at.yaw, y: one.rig.y, speed: one.at.speed } : null;
  const far = prey ? span(prey.x - at.x, prey.z - at.z) : 1e9;
  const stop = (hunger) => { delete state.stalk; state.hunger = hunger; me.stop(); me.face(null); me.watch(null); if (me.rig.act?.name === 'stalk') me.rig.rest(0.4); if (yours) say('hunted'); };
  stalk.t += dt; stalk.left -= dt;
  // It has lost you, or you are safe for now.
  if (!prey || far > rules.loses || stalk.t > rules.gives || (yours && (calm < 0 || zones.at(prey.x, prey.z) !== at.zone)) || (!yours && you && span(you.x - at.x, you.z - at.z) < rules.alone * 0.6)) { stop(0.4); me.mood('calm'); start('stand', 2); return; }
  const next = (step, left) => { stalk.step = step; stalk.left = left; };

  if (yours) {
    // Do you see it? It has to be about where you look, and not all leaves.
    const looks = Math.abs(turnTo(you.yaw, yawTo(you, at))) < rules.view, open = clamp(1.1 - 0.75 * zones.hidden(at.x, at.z)), close = clamp(1.75 - far / 15, 0, 1.4);
    stalk.seen = clamp(stalk.seen + (looks && stalk.step !== 'growl' ? open * close * (stalk.step === 'creep' ? 1.4 : 1) / rules.seen : -0.12) * dt);
    if (stalk.seen >= 1) { stop(0.3); me.mood('alert'); me.play('notice'); state.chased = Math.max(state.chased ?? 0, 0.6); state.lost = true; start('stare', 1.7); say('spotted'); return; }
  }

  if (stalk.step === 'creep') {
    me.watch({ x: prey.x, y: prey.y + 1, z: prey.z });
    if (!(me.rig.act?.name === 'stalk')) me.play('stalk');
    if (yours && (stalk.rustle = (stalk.rustle ?? 0) - dt) < 0) { stalk.rustle = 0.75; say('rustle'); }
    if (me.left < 0.5 || stalk.left < 0 || (yours && far < 4.6)) { me.stop(); next('wait', yours ? rules.waits[0] + random() * (rules.waits[1] - rules.waits[0]) : 1 + random()); }
    return;
  }
  if (stalk.step === 'chase') { // a deer that has heard it and runs
    if (far < 2.4 || stalk.left < 0 || far > 16) { stop(0); me.play('flop'); start('stand', 4); return; }
    me.go(prey.x, prey.z, 'run', { speed: Math.min(me.paces.run.speed, (far - 1.6) * 3) });
    return;
  }
  me.stop(); me.face(yawTo(at, prey)); me.watch({ x: prey.x, y: prey.y + 1, z: prey.z });
  if (me.rig.act?.name !== 'stalk') me.play('stalk');
  if (stalk.step === 'growl') {
    if (stalk.left > 0) return;
    if (calm > rules.grace && far < rules.leap + 2.5 && clear(me, mover, prey)) { stop(0); provoke('pounce'); return; }
    next('wait', 0.8);
    return;
  }
  // Waiting in the leaves.
  if (!yours && far < (one.state.flee ? 14 : 7)) { me.play('flee'); next('chase', 3.2); return; }
  if (!yours && one.state.flee) { stop(0); me.play('flop'); start('stand', 4); return; }
  if (stalk.left > 0) return;
  if (yours && calm < rules.grace) { stalk.left = 0.6; return; } // something holds your attention: it waits
  if (yours && far < rules.leap && stalk.told >= rules.told && you.health > rules.spares && clear(me, mover, prey)) { next('growl', rules.growls); say('growl'); return; }
  // The next place, closer to where the prey will be. It keeps out of sight, and never crosses right in front of you.
  const want = Math.max(rules.leap - 1.4, rules.from - stalk.told * rules.closer), late = Math.min(1.6, far / 9), px = prey.x - Math.sin(prey.yaw) * prey.speed * late, pz = prey.z - Math.cos(prey.yaw) * prey.speed * late;
  let best = null, most = -1e9;
  for (let i = 0; i < 18; i++) {
    const w = Math.atan2(at.x - px, at.z - pz) + random.bell() * 0.95, r = want + random.bell() * 1.2, x = px + Math.sin(w) * r, z = pz + Math.cos(w) * r, way = span(x - at.x, z - at.z);
    if (way > 16 || !mover.free(x, z, 0.5)) continue;
    const ahead = Math.abs(turnTo(prey.yaw, yawTo(prey, { x, z })));
    const score = zones.hidden(x, z) * 1.6 - way * 0.06 - (ahead < 0.6 ? 0.9 : 0) - (way < 1.2 ? 0.8 : 0); if (score > most) { most = score; best = { x, z }; }
  }
  if (!best) { stalk.left = 0.5; if (++stalk.tries > 12) { stop(0.5); start('stand', 2); } return; }
  const quick = prey.speed > 4 ? 'run' : prey.speed > 1.2 ? 'trot' : 'creep';
  me.go(best.x, best.z, quick, { speed: quick === 'creep' ? 0 : Math.min(me.paces[quick].speed, prey.speed * 1.25 + 0.6) });
  stalk.told++; stalk.rustle = 0; next('creep', 4.5);
}

// Nothing stands between them.
function clear(me, mover, prey) {
  const { at } = me, far = span(prey.x - at.x, prey.z - at.z);
  for (let d = 0.8; d < far - 1; d += 0.6) if (!mover.free(at.x + (prey.x - at.x) * d / far, at.z + (prey.z - at.z) * d / far, 0.1)) return false;
  return true;
}
