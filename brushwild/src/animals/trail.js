// Paints the trails of animals that have run away: prints, bent grass and dabs of their own colour that drift in the
// breeze. Where a trail runs is kept with the animal (me.state.trail, see flee.js), so it is saved too.
import { span } from '../lib/math.js';

export default {
  name: 'trail',
  order: 38, // after the animals have moved
  after: ['world', 'animals'],
  start(core) {
    const { shared } = core, { painter, scene } = shared, { island } = scene, { list } = core.get('animals'), shown = new Map(); // trail -> { group, n }
    let wait = 0;

    // Puts copies of a template there. False if it isn't painted yet.
    const put = (group, key, place) => {
      const layers = core.get('world').template(key);
      if (!layers) return false;
      for (const layer of layers) if (layer.held) painter.addCopy(group, layer.held, { ...place, reach: layer.reach, sway: layer.sway ?? 0, kind: layer.still ? 'solid' : 'plant' });
      return true;
    };
    const grow = (one, trail, colours, prints) => {
      while (one.n * 3 < trail.length) {
        const i = one.n, x = trail[i * 3], z = trail[i * 3 + 1], yaw = trail[i * 3 + 2], place = { x, y: island.floor(x, z), z, yaw };
        one.group ??= painter.addGroup({ x, z, radius: 4, reach: 62 });
        one.group.radius = Math.max(one.group.radius, span(x - one.group.x, z - one.group.z) + 3);
        if (!put(one.group, `${prints}${i % 2}`, place) || (i % 2 && !put(one.group, `drift${i % 3}`, { ...place, yaw: yaw + i * 2.4, tint: colours[i % 4 === 1 ? 0 : 2] }))) return;
        one.n++;
      }
    };

    return {
      get count() { return shown.size; },
      frame(dt) {
        if (!core.ready) return;
        for (const [trail, one] of shown) if (one.gone !== undefined) {
          one.gone += dt / core.tuning.flee.fades;
          if (one.gone < 1) painter.fadeGroup(one.group, 1 - one.gone); else { painter.removeGroup(one.group); shown.delete(trail); }
        }
        if ((wait -= dt) > 0) return;
        wait = 0.15;
        const now = new Set();
        for (const me of list) {
          const { trail } = me.state, coat = me.entry?.animal?.traits.coat;
          if (!trail || !coat) continue;
          now.add(trail);
          if (!shown.has(trail)) shown.set(trail, { group: null, n: 0 });
          grow(shown.get(trail), trail, coat.colours, me.entry.kind.prints ?? 'prints');
        }
        // Found: it fades away.
        for (const [trail, one] of shown) if (!now.has(trail) && one.gone === undefined) { if (one.group) one.gone = 0; else shown.delete(trail); }
      },
      stop() { for (const { group } of shown.values()) if (group) painter.removeGroup(group); shown.clear(); },
    };
  },
};
