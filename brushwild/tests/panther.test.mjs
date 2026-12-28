// The panther: how it stalks you, what gives it away, when it leaves you alone, its pounce, and how it and the deer live together.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hashText } from '../src/lib/random.js';
import { makeScene } from '../src/world/scene.js';
import { loadCode } from '../src/world/zones.js';
import { files, life, read, scenes } from './life.mjs';

const ZONES = ['shore', 'meadow', 'jungle'].map((id) => ({ id, ...read(`data/zones/${id}.json`) }));
await loadCode(ZONES);
const SEEDS = ['1', '2', '3', 'bot', 'live'], span = Math.hypot, STEP = 1 / 120, rules = files['tuning.json'].stalk;
for (const seed of SEEDS) scenes.set(`panther ${seed}`, makeScene(hashText(seed), files['tuning.json'].island, ZONES, files['data/quest.json']));
const off = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

// You, about 20 m from a hungry panther, on open ground. what is told of the hunt is in told, with the time and how far it was.
const start = (seed, n = 0) => {
  const g = life(`panther ${seed}`, undefined, {}, { herd: 'panther deer' }), { core, p, go, scene } = g, animals = core.get('animals'), me = animals.list.filter((one) => one.state.kind === 'panther')[n], { zones } = scene.island;
  let at = null;
  for (let i = 0; i < 900 && !at; i++) { const w = i * 2.4, r = 18 + (i % 90) * 0.08, x = me.at.x + Math.cos(w) * r, z = me.at.z + Math.sin(w) * r; if (me.mover.free(x, z, 0.5) && zones.hidden(x, z) < (i > 400 ? 0.6 : 0.25)) at = { x, z }; }
  go(at.x, at.z); me.state.hunger = 1; Object.assign(me.state, { doing: 'stand', left: 60 });
  const hunt = [], clock = { t: 0 };
  core.on('hunt', ({ what, me: who }) => { if (who === me) hunt.push({ what, t: clock.t, far: span(me.at.x - p.x, me.at.z - p.z), x: me.at.x, z: me.at.z, yaw: p.yaw }); });
  const did = (what) => hunt.some((one) => one.what === what);
  // Walks around on open ground. blind: walks for a while, then stands for a while, and always looks somewhere else than where
  // the panther is, so it is never seen by chance.
  let goal = null, wait = 0;
  const stroll = (pace = 0.45, blind = false) => {
    const there = Math.atan2(p.x - me.at.x, p.z - me.at.z), elsewhere = (x, z) => !blind || Math.abs(off(Math.atan2(p.x - x, p.z - z), there)) > 1.3;
    if ((wait -= STEP) < 0 || span(goal.x - p.x, goal.z - p.z) < 1 || !elsewhere(goal.x, goal.z)) { wait = 9; for (let i = 0; i < 60; i++) { const w = i * 2.4 + clock.t, r = 6 + (i % 10), x = at.x + Math.cos(w) * r, z = at.z + Math.sin(w) * r; if (me.mover.free(x, z, 0.5) && zones.hidden(x, z) < 0.5 && elsewhere(x, z)) { goal = { x, z }; break; } } goal ??= at; }
    look(Math.atan2(p.x - goal.x, p.z - goal.z)); g.input.z = blind && clock.t % 8 > 4 ? 0 : pace;
  };
  const look = (yaw) => { p.yaw += Math.max(-0.03, Math.min(0.03, off(p.yaw, yaw))); };
  return { ...g, animals, me, hunt, did, clock, stroll, look, pass: (seconds, each) => g.run(seconds, () => { clock.t += STEP; return each?.(); }) };
};
const ready = (g) => { g.pass(rules.wakes + rules.calm + 1, () => { g.me.state.hunger = 1; return g.me.state.stalk; }); };

test('someone who walks on without looking gets pounced on, but was warned over and over: rustling leaves, then a growl', (t) => {
  const waits = [], notes = [];
  for (const seed of SEEDS) for (const n of [0, 1]) {
    const g = start(seed, n); ready(g); if (!g.me.state.stalk) continue;
    const pounced = g.pass(70, () => { g.stroll(0.45, true); return g.told.some(({ name }) => name === 'ambush'); }); if (!pounced) { notes.push(g.did('spotted') ? 'seen by chance' : 'gave up'); continue; }
    const rustles = g.hunt.filter(({ what }) => what === 'rustle'), growl = g.hunt.find(({ what }) => what === 'growl'), now = g.clock.t, name = `panther ${seed}, ${n}`;
    assert.ok(rustles.length >= 6 && now - rustles[0].t > 7, `${name}: ${rustles.length} rustles, the first ${(now - rustles[0].t).toFixed(1)} s before`);
    assert.ok(rustles.every((one) => one.far < rules.loses) && rustles.at(-1).t > now - 9, 'the last one shortly before'); assert.ok(now - growl.t > 0.9);
    let lands = null; const before = g.p.health; g.input.z = 0;
    g.pass(6, () => { if (g.told.some(({ name }) => name === 'strike')) { lands ??= g.clock.t; return g.clock.t > lands + 0.5; } });
    assert.ok(lands - now > 1.9, `${name}: ${(lands - now).toFixed(2)} s to answer the pounce`); const harm = before - g.p.health; assert.ok(harm > 0 && harm < 29, `${name}: it costs ${harm.toFixed(0)}`); // a boar of that size takes up to 28.75
    waits.push(now - rustles[0].t);
  }
  assert.ok(waits.length >= 8, `${waits.length} of 10 pounced: ${notes}`); t.diagnostic(`it pounces ${Math.min(...waits).toFixed(0)} to ${Math.max(...waits).toFixed(0)} s after the first rustle. Otherwise: ${notes.join(', ') || 'none'}`);
});

test('someone who turns to where it rustles sees it in time, and it slinks away', (t) => {
  let seen = 0, tries = 0; const when = [];
  for (const seed of SEEDS) for (const n of [0, 1]) {
    const g = start(seed, n); ready(g); if (!g.me.state.stalk) continue; tries++;
    const done = g.pass(70, () => {
      const last = g.hunt.findLast(({ what }) => what === 'rustle');
      if (last && g.clock.t - last.t > 0.4 && g.clock.t - last.t < 3) { g.look(Math.atan2(g.p.x - last.x, g.p.z - last.z)); g.input.z = 0; } else g.stroll();
      return g.did('spotted') || g.told.length;
    });
    assert.ok(done, `panther ${seed}, ${n}: something happened`); if (!g.did('spotted')) continue;
    seen++; when.push(g.hunt.at(-1).far); g.input.z = 0; assert.equal(g.me.state.doing, 'stare');
    g.pass(12); assert.ok(span(g.me.at.x - g.p.x, g.me.at.z - g.p.z) > 9, 'it has gone'); assert.ok(!g.told.length && !g.me.state.stalk, 'and doesn’t come back at once');
  }
  assert.ok(tries >= 8 && seen >= tries * 0.9, `${seen} of ${tries}`); t.diagnostic(`${seen} of ${tries} seen in time, ${Math.min(...when).toFixed(0)} to ${Math.max(...when).toFixed(0)} m away`);
});

test('it never pounces while something else holds your attention, nor soon after waking, loading or another hunt', () => {
  const quiet = {
    'you do something': (g) => { g.core.shared.doing = { what: 'gulp', t: 0, go: () => {} }; }, 'you read the map': (g) => { g.core.shared.raised = true; }, 'you are inside': (g) => { g.p.room = 'door'; },
    'bait lies near': (g) => { g.state.things.lying.push({ id: 'b', kind: 'bait', of: 'nightfig', x: g.p.x + 2, y: g.p.y, z: g.p.z, by: 'none', lost: g.animals.list.map((one) => one.state.id) }); }, 'you are nearly dead': (g) => { g.p.health = rules.spares - 5; },
    'you never learned to fight': (g) => { g.state.settings.practised = false; }, 'you have no knife': (g) => { g.state.hands.right = null; }, 'you just woke up': (g) => { g.core.emit('wake'); },
  };
  for (const [why, set] of Object.entries(quiet)) for (const seed of ['1', 'bot']) {
    const g = start(seed); ready(g); assert.ok(g.me.state.stalk, 'it had begun');
    set(g); const long = why === 'you just woke up' ? rules.wakes : 40; g.pass(long, () => { g.state.hands.left = null; g.p.water = 100; return g.told.length; });
    assert.equal(g.told.length, 0, `${why}: no fight`);
  }
  // From the moment the game goes on, and after a hunt.
  for (const seed of SEEDS) {
    const g = start(seed); g.pass(rules.wakes, () => g.me.state.stalk); assert.ok(g.clock.t >= rules.wakes - 0.1, 'safe at first');
    ready(g); g.pass(60, () => { g.stroll(); return g.told.some(({ name }) => name === 'end') || g.did('hunted'); }); if (g.core.shared.foe) { g.core.get('fight').now.end('lost'); g.pass(0.2); }
    const from = g.clock.t; g.input.z = 0; g.hunt.length = 0;
    g.pass(rules.apart * 0.9, () => { for (const one of g.animals.list) if (one.state.kind === 'panther') one.state.hunger = 1; return g.animals.hunted; }); assert.ok(g.clock.t - from > rules.apart * 0.85, `hunted again after ${(g.clock.t - from).toFixed(0)} s`);
  }
});

test('one you let go never hunts you again', () => {
  const g = start('2'); g.me.state.spared = true; g.pass(90, () => { g.me.state.hunger = 1; g.stroll(); return g.animals.hunted && g.me.state.stalk?.prey === 'you'; });
  assert.ok(g.me.state.stalk?.prey !== 'you'); assert.ok(!g.told.length);
});

test('with nobody near it hunts deer, which always hear it in time and get away unharmed', (t) => {
  let hunts = 0, runs = 0; const gaps = [];
  for (const seed of SEEDS) {
    const g = start(seed), { me, animals, go } = g, deer = animals.list.filter((one) => one.state.kind === 'deer'), one = deer.sort((a, b) => span(a.at.x - me.at.x, a.at.z - me.at.z) - span(b.at.x - me.at.x, b.at.z - me.at.z))[0];
    const spot = me.mover.spot(one.at.x + 15, one.at.z); me.place(spot.x, spot.z, 0); Object.assign(me.state, { doing: 'stand', left: 60, hunger: 1 }); 
    const away = me.mover.spot(one.at.x + 70, one.at.z + 60, 0.5); go(away.x, away.z);
    let least = 1e9; g.pass(75, () => { if (me.state.stalk) { hunts += me.state.stalk.counted ? 0 : 1; me.state.stalk.counted = true; } for (const it of deer) { least = Math.min(least, span(it.at.x - me.at.x, it.at.z - me.at.z)); if (it.state.flee?.by === me.state.id) { runs += it.state.flee.counted ? 0 : 1; it.state.flee.counted = true; } } });
    for (const it of deer) { assert.ok(it.state.lies === undefined && (it.state.health ?? 1e9) > 0 && !it.state.flee, 'unharmed, and settled'); assert.ok(it.mover.free(it.at.x, it.at.z, 0.1)); }
    assert.ok(!g.told.length, 'no fight'); gaps.push(least);
  }
  assert.ok(hunts >= 4 && runs >= 4, `${hunts} hunts, ${runs} deer ran`); assert.ok(Math.min(...gaps) > 1.2, `it never got closer than ${Math.min(...gaps).toFixed(1)} m`);
  t.diagnostic(`${hunts} hunts, ${runs} deer ran away, ${Math.min(...gaps).toFixed(1)} m between them at the closest`);
});
