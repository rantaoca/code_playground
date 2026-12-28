// After an update the island may have another shape: more sea, a cliff, a pond where you stood. A save from before it keeps all
// that you did, and this puts you, your things and the animals at the nearest sensible place. save.js says from which version
// a save is. Pure maths, no drawing.
import { makeMover } from '../animals/mover.js';
import { notches } from '../quest/rules.js';

const DEEP = 20; // metres out at sea where a thing is still easy to swim to
// What the island had in each version of a save: how many zones, and how many totems. The current version needs no entry.
const HAD = { 1: { zones: 2, totems: 1 }, 2: { zones: 2, totems: 1 }, 3: { zones: 3, totems: 2 } };

export function rescue(state, scene) {
  const { from } = state;
  delete state.from;
  if (!from) return;
  const { island } = scene, mover = makeMover(scene), had = HAD[from], { player: p, things, quest, animals = {} } = state;
  const land = (one, room) => {
    const far = Math.hypot(one.x, one.z) || 1, on = island.inland(one.x, one.z) < 7 ? island.ashore(one.x / far, one.z / far, 9) : one;
    // The nearest place that is firm, too: you would sink into mud, and lose a thing in it.
    for (let r = 0; r < 60; r += 1) for (let i = 0, n = Math.max(1, Math.round(r * 5)); i < n; i++) { const w = i / n * Math.PI * 2, x = on.x + Math.cos(w) * r, z = on.z + Math.sin(w) * r; if (firm(x, z, room)) return { x, z }; }
    return mover.spot(on.x, on.z, room);
  };
  const firm = (x, z, room) => mover.free(x, z, room) && island.zones.mud(x, z) < 0.25;
  // Swimming near the shore and standing anywhere on land is fine. In a rock, on a cliff or far out isn't. Where a zone is new
  // since then, there was dry land: whoever stood there stands on firm ground, not in a pool or in mud.
  const fine = (one, room) => {
    const d = island.inland(one.x, one.z);
    if (d < 6) return d > -DEEP && island.cliffAt(one.x, one.z) < 0.3;
    if (island.zones.at(one.x, one.z) >= had.zones) return firm(one.x, one.z, room);
    return island.pondEdge(one.x, one.z) < 0 || mover.free(one.x, one.z, room);
  };
  if (p && p.x !== undefined && !p.room && !fine(p, 0.35)) Object.assign(p, land(p, 0.6));
  for (const one of things.lying ?? []) if (!one.room && !fine(one, 0.3)) { Object.assign(one, land(one, 0.5)); delete one.y; }
  // The first island was a third as wide, and new zones took over parts of the meadow: other plants stand there now, and
  // animals live a little further on.
  things.picked = {};
  // The seed deals the letters anew when there is one more totem. The letters on your map are those that the same totems have today.
  if (quest && !quest.open && quest.letters.length) {
    const dealt = notches(island.seed, had.totems), today = (list) => list.filter((n) => dealt.includes(n)).map((n) => scene.totems[dealt.indexOf(n)].notch).sort((a, b) => a - b);
    quest.letters = today(quest.letters); quest.word = today(quest.word);
  }
  for (const zone of island.zones.list) (zone.data.animals ?? []).forEach((one, n) => {
    const me = animals[`${zone.id}-${one.kind}-${n}`]; if (!me) return;
    const home = mover.home(one, zone);
    me.home = home; me.born = { ...home };
    // One that is running from you stays where you can find it by its trail.
    if (me.flee ? !fine(me, 0.6) : Math.hypot(me.x - home.x, me.z - home.z) > me.roam) { delete me.flee; delete me.trail; Object.assign(me, home); }
  });
}
