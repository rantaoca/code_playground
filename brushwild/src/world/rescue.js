// After an update the island may have another shape: more sea, a cliff, a pond where you stood. A save from before it keeps all
// that you did, and this puts you, your things and the animals at the nearest sensible place. save.js says from which version
// a save is. Pure maths, no drawing.
import { makeMover } from '../animals/mover.js';

const DEEP = 20; // metres out at sea where a thing is still easy to swim to

export function rescue(state, scene) {
  const { from } = state;
  delete state.from;
  if (!from) return;
  const { island } = scene, mover = makeMover(scene), { player: p, things, quest, animals = {} } = state;
  const land = (one, room) => {
    const far = Math.hypot(one.x, one.z) || 1, on = island.inland(one.x, one.z) < 7 ? island.ashore(one.x / far, one.z / far, 9) : one;
    return mover.spot(on.x, on.z, room);
  };
  // Swimming near the shore and standing anywhere on land is fine. In a rock, on a cliff or far out isn't.
  const fine = (one, room) => {
    const d = island.inland(one.x, one.z);
    if (d < 6) return d > -DEEP && island.cliffAt(one.x, one.z) < 0.3;
    return island.pondEdge(one.x, one.z) < 0 || mover.free(one.x, one.z, room);
  };
  if (p && p.x !== undefined && !p.room && !fine(p, 0.35)) Object.assign(p, land(p, 0.6));
  for (const one of things.lying ?? []) if (!one.room && !fine(one, 0.3)) { Object.assign(one, land(one, 0.5)); delete one.y; }
  // The first island was a third as wide, and the jungle took over part of the meadow: other plants stand there now, and
  // animals live a little further on.
  if (from < 3) things.picked = {};
  // Before the jungle there was one totem, by the shore, and it always had the first letter. Now the seed deals two, so the
  // letter on your map is the one that this totem has today.
  if (from < 3 && quest && !quest.open && quest.letters.length) { const { notch } = scene.totems[0]; quest.letters = [notch]; quest.word = quest.word.length ? [notch] : []; }
  for (const zone of island.zones.list) (zone.data.animals ?? []).forEach((one, n) => {
    const me = animals[`${zone.id}-${one.kind}-${n}`]; if (!me) return;
    const home = mover.home(one, zone);
    me.home = home; me.born = { ...home };
    // One that is running from you stays where you can find it by its trail.
    if (me.flee ? !fine(me, 0.6) : Math.hypot(me.x - home.x, me.z - home.z) > me.roam) { delete me.flee; delete me.trail; Object.assign(me, home); }
  });
}
