// The sea turtle's day, how it hides, and that no animal of any kind ever leaves its zone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { life } from './life.mjs';

const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test('a turtle eats, crawls to the sea, swims and comes back, and its track leads to it', () => {
  for (let n = 0; n < 4; n++) {
    const { list, run, scene, p } = life(`turtle ${n}`, undefined, {}, { herd: 'turtle' }), { island } = scene, turtles = list.filter((me) => me.state.kind === 'turtle'), me = turtles[0], seen = new Set();
    assert.ok(turtles.length > 2);
    // Its first track begins near you, and every print on the way is on dry land.
    const prints = me.state.tracks.flatMap((piece) => Array.from({ length: piece.length / 3 }, (_, i) => ({ x: piece[i * 3], z: piece[i * 3 + 1] })));
    assert.ok(far(prints[0], island.start) < 45, `island ${n}: its track begins ${far(prints[0], island.start).toFixed(0)} m from where you wake`); assert.ok(far(prints.at(-1), me.at) < 1.5);
    // It only stops for a moment where a pool lies in the way.
    prints.slice(1).forEach((print, i) => assert.ok(far(print, prints[i]) < 7, `island ${n}: a gap of ${far(print, prints[i]).toFixed(2)} m at print ${i} of ${prints.length}`));
    p.x = me.at.x + 40; p.z = me.at.z; let deepest = 0, home = 0;
    run(420, () => {
      seen.add(me.state.doing); const deep = island.waterAt(me.at.x, me.at.z) - island.floor(me.at.x, me.at.z);
      if (me.state.doing === 'swim') { deepest = Math.max(deepest, deep); home = 1; } else if (home === 1 && me.state.doing === 'eat') home = 2;
      assert.ok(me.mover.free(me.at.x, me.at.z, 0), `island ${n}: in something at ${me.at.x.toFixed(1)}, ${me.at.z.toFixed(1)}`);
      return home === 2;
    });
    assert.deepEqual([...seen].sort(), ['crawl', 'eat', 'sea', 'swim'], `island ${n}`); assert.ok(deepest > 0.7, 'it swims'); assert.equal(home, 2, 'it comes back to its food');
    assert.ok(me.state.tracks.length <= 6 && me.state.tracks.flat().length <= 6 * 26 * 3, 'a track never grows without end');
  }
});

test('it draws in its head when you come close or hit it, never fights, and gets used to you', () => {
  const { list, run, p, state, said, did, go, core, input } = life('turtle 1', undefined, {}, { herd: 'turtle' }), me = list.find((one) => one.state.kind === 'turtle'), yaw = me.at.yaw;
  const walk = (seconds, until) => { input.z = 1; run(seconds, until); input.z = 0; }, come = (m) => { go(me.at.x + Math.sin(yaw + 2) * m, me.at.z + Math.cos(yaw + 2) * m, yaw + 2); };
  const swing = () => { let left = 1; input.take = (action, keep) => { if (action !== 'attack' || !left) return null; if (!keep) left = 0; return { at: state.clock }; }; };
  come(6); run(1); assert.equal(me.state.doing, 'eat', 'from a distance it goes on eating');
  come(5); walk(1.5, () => me.state.doing === 'hide'); assert.equal(me.state.doing, 'hide');
  // Stand still, and it looks out again and minds you no longer.
  assert.ok(run(9, () => me.state.doing === 'meet'), 'it looks out'); run(4); assert.equal(me.state.doing, 'eat'); assert.ok(me.state.trust > 10);
  // The knife does nothing to it, however often.
  come(1.2); const health = p.health;
  for (let i = 0; i < 8; i++) { swing(); run(0.8); assert.equal(me.state.doing, 'hide'); assert.equal(core.get('fight').now, null); }
  assert.equal(p.health, health); assert.equal(me.state.lies, undefined); assert.ok(did.some((one) => one.what === 'shell')); assert.equal(said.filter((line) => /shell/.test(line)).length, 1);
  assert.equal(state.tally.beaten, 0);
  // Go away, and it goes on with its day.
  go(me.at.x + 30, me.at.z); assert.ok(run(14, () => me.state.doing !== 'hide' && me.state.doing !== 'peek'));
});

test('no animal leaves its zone, not while it wanders, flees, fights or comes for bait', () => {
  for (let n = 0; n < 4; n++) {
    const { list, run, scene, p, live, go, core } = life(`fence ${n}`, undefined, {}, { herd: true }), { island } = scene, zone = island.zones.list[0].k;
    const inside = () => { for (const me of list) if (me.at.zone !== undefined) assert.equal(island.zones.at(me.at.x, me.at.z), me.at.zone, `island ${n}: a ${me.state.kind} left its zone, ${me.state.doing} ${me.state.flee?.stage} ${me.state.lure?.stage}`); };
    let i = 0; const watch = () => { if (i++ % 30 === 0) inside(); };
    p.x = p.z = 999; run(30, watch);
    // The one that lives nearest to the border runs from you, with you between it and the sea.
    const boars = list.filter((me) => me.state.kind === 'boar').slice(0, 3), border = (me) => { for (let r = 1; r < 70; r += 1) for (let w = 0; w < 6.28; w += 0.2) { const at = { x: me.at.x + Math.cos(w) * r, z: me.at.z + Math.sin(w) * r }; if (island.inland(at.x, at.z) > 8 && island.zones.at(at.x, at.z) !== zone) return { ...at, r }; } return { x: 0, z: 0, r: 99 }; };
    const [me, other] = boars.map((one) => ({ one, r: border(one).r })).sort((a, b) => a.r - b.r).map(({ one }) => one), over = border(me); assert.ok(over.r < 60, `island ${n}: ${over.r}`);
    const beyond = (one, m) => { const { x, z, r } = border(one); return { x: one.at.x + (x - one.at.x) / r * m, z: one.at.z + (z - one.at.z) / r * m }; };
    const behind = beyond(me, -3); go(behind.x, behind.z); me.state.health = 2; me.flee();
    run(30, () => { watch(); return me.state.flee?.stage === 'spent'; }); inside();
    // Pushed up to the border in a fight.
    const near = beyond(other, 2.5); go(near.x, near.z); assert.ok(core.get('fight').begin(other, { practice: false })); p.health = 1e9;
    let to = near; run(40, () => { watch(); if (i % 60 === 0) to = beyond(other, 3); p.x += (to.x - p.x) * 0.01; p.z += (to.z - p.z) * 0.01; }); inside();
    // Bait beyond the border calls nobody, and says so.
    const { r } = border(me), place = beyond(me, r + 9), spot = core.get('animals').mover.spot(place.x, place.z); assert.notEqual(island.zones.at(spot.x, spot.z), zone);
    core.get('fight').now?.end('lost'); live.lay({ kind: 'bait', of: 'coconut' }, { ...spot, y: island.floor(spot.x, spot.z) }, 0, { mine: true }); go(spot.x + 5, spot.z); run(50, watch); inside();
    assert.ok(!list.some((one) => one.state.lure), 'nobody comes');
  }
});
