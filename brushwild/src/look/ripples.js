// What moves on still water and mud: rings, bubbles and clouds of mud. Each is a patch that a worker has painted once
// (EXTRA in ../world/plants.js). The shader makes it grow and fade by the clock (kind "ripple"), so it costs nothing while it shows.
// Whoever wants one: shared.ripple('ring', x, z, { size: metres across at its end, lasts: seconds, wait: seconds until it begins }).
// It lies on the water, or on the ground where there is none.
import { span } from '../lib/math.js';

const MOST = 48;

export default {
  name: 'ripples',
  order: 39,
  after: ['world', 'animals'],
  start(core) {
    const { shared, state } = core, { painter } = shared, { island } = shared.scene, shown = [], waits = new Map();
    let turn = 0;

    const add = (kind, x, z, { size = 1.6, lasts = 1.8, wait = 0, variants = 2, y = null } = {}) => {
      const layers = core.get('world').template(`${kind}${turn++ % variants}`), p = state.player; if (!layers || span(x - p.x, z - p.z) > 60) return false;
      if (shown.length >= MOST) painter.removeGroup(shown.shift().group);
      const group = painter.addGroup({ x, z, radius: size, reach: 60 });
      for (const layer of layers) if (layer.held) painter.addCopy(group, layer.held, { x, y: y ?? Math.max(island.waterAt(x, z), island.floor(x, z)) + 0.012, z, yaw: turn * 2.4, size, reach: 60, bias: layer.bias ?? 0, kind: 'ripple', tint: [state.clock + wait, lasts, layer.from ?? 0.2] });
      shown.push({ group, ends: state.clock + wait + lasts });
      return true;
    };
    shared.ripple = add;
    // Whatever wades makes rings: small ones while it stands, a wake while it moves.
    const wade = (who, x, z, speed, size, dt) => {
      const depth = island.waterAt(x, z) - island.floor(x, z); if (depth < 0.06 || island.fresh(x, z) > 0) return;
      const left = (waits.get(who) ?? 0) - dt * (0.35 + Math.min(2.6, speed)); if (left > 0) { waits.set(who, left); return; }
      waits.set(who, 1); add('ring', x, z, { size: (1.1 + 0.35 * Math.min(4, speed)) * size, lasts: 1.6 + 0.4 * size });
    };
    const undo = [core.on('footfall', ({ x, z, mud }) => { if (mud > 0.5) add('silt', x, z, { size: 0.55, lasts: 5 }); })];

    return {
      get count() { return shown.length; },
      frame(dt) {
        while (shown.length && (shown[0].ends < state.clock || shown[0].ends > state.clock + 60)) painter.removeGroup(shown.shift().group);
        if (!core.ready || state.mode !== 'play') return;
        const p = state.player; if (!p.room) wade('you', p.x - Math.sin(p.yaw) * 0.5, p.z - Math.cos(p.yaw) * 0.5, p.speed, 1, dt);
        for (const me of core.get('animals').list) if (me.seen && me.far < 45 && !(me.at.up < -0.75 * me.size)) wade(me, me.at.x, me.at.z, me.at.speed, me.size, dt);
      },
      stop() { for (const { group } of shown) painter.removeGroup(group); for (const run of undo) run(); shared.ripple = null; },
    };
  },
};
