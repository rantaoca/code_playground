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
    // What swims under water, or under mud, can't be seen. Its wake can: rings, stirred up mud and bubbles, close enough together to
    // point the way. One that lies in wait with only its eyes out breathes, so bubbles come up now and then.
    const below = (me, dt) => {
      const { x, z, speed, yaw } = me.at, { size } = me, under = me.low === 'under', left = (waits.get(me) ?? 0) - dt * (under ? 1.6 + Math.min(8, speed) : 1); if (left > 0) { waits.set(me, left); return; }
      waits.set(me, under ? 1.1 : 2.2 + (turn * 0.37) % 1.6);
      const wet = me.deep > 0.05, side = (turn % 2 ? 1 : -1) * 0.3 * size, a = x + Math.cos(yaw) * side, b = z - Math.sin(yaw) * side;
      if (!under) { add('bubbles', x - Math.sin(yaw) * 0.5 * size + side * 0.4, z - Math.cos(yaw) * 0.5 * size, { size: 0.5 * size, lasts: 1.6 }); add('ring', x, z, { size: 1.7 * size, lasts: 2.4 }); return; }
      if (wet) add('ring', x, z, { size: (1.9 + 0.12 * speed) * size, lasts: 1.9 });
      add('silt', a, b, { size: (wet ? 1.5 : 1) * size, lasts: wet ? 3.4 : 5 }); add('bubbles', a, b, { size: 0.75 * size, lasts: 1.1 + (turn % 3) * 0.3 });
    };
    // Something big goes in or comes out: three rings, one after the other, and a cloud of mud.
    const plunge = ({ x, z, size = 1 }) => { for (let i = 0; i < 3; i++) add('ring', x, z, { size: (2 + 1.1 * i) * size, lasts: 1.7 + 0.5 * i, wait: 0.16 * i }); add('silt', x, z, { size: 2.1 * size, lasts: 4 }); add('bubbles', x, z, { size: 1.1 * size, lasts: 1.6, wait: 0.2 }); };
    const undo = [core.on('splash', plunge), core.on('footfall', ({ x, z, mud }) => { if (mud > 0.5) add('silt', x, z, { size: 0.55, lasts: 5 }); })];

    return {
      get count() { return shown.length; },
      frame(dt) {
        while (shown.length && (shown[0].ends < state.clock || shown[0].ends > state.clock + 60)) painter.removeGroup(shown.shift().group);
        if (!core.ready || state.mode !== 'play') return;
        const p = state.player; if (!p.room) wade('you', p.x - Math.sin(p.yaw) * 0.5, p.z - Math.cos(p.yaw) * 0.5, p.speed, 1, dt);
        for (const me of core.get('animals').list) if (!me.seen || me.far > 45) continue; else if (me.low) below(me, dt); else if (!(me.at.up < -0.75 * me.size)) wade(me, me.at.x, me.at.z, me.at.speed, me.size, dt);
      },
      stop() { for (const { group } of shown) painter.removeGroup(group); for (const run of undo) run(); shared.ripple = null; },
    };
  },
};
