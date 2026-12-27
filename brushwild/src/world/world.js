// Keeps the land around you loaded: puts what the workers make (supply.js) into the painter, and drops what is far away.
import { makeSupply, recipe } from './supply.js';

export default {
  name: 'world',
  order: 40,
  after: ['look'],
  start(core) {
    const { files, state, shared } = core, { painter } = shared, early = shared.supply;
    // At the start of the game the workers have been busy for a while already.
    const supply = early?.recipe === recipe(files) ? early : makeSupply({ files, seed: state.seed, onError: core.onError });
    if (early && early !== supply) early.stop();
    shared.supply = null;
    const { scene } = supply, { island } = scene, templates = new Map(), held = [], loaded = new Map(); // id of a piece -> its group in the painter
    shared.scene = scene;

    const addPatch = (result) => {
      if (!result.count) return null;
      const patch = painter.addPatch(result);
      if (!patch) painter.full++; // no room left: shown in ?debug, and checked by the perf command
      return patch;
    };

    supply.connect({
      template(key, list) {
        for (const layer of list) { layer.held = addPatch(layer.patch); if (layer.held) held.push(layer.held); }
        templates.set(key, list);
      },
      piece(item, result) {
        if (item.cells) {
          const limit = item.size === 'small' ? 60 : files['tuning.json'].layers.plants[item.size], group = painter.addGroup({ x: item.x, z: item.z, radius: item.half + 6, reach: limit });
          loaded.set(item.id, group);
          for (const plant of result) {
            for (const layer of templates.get(plant.kind + plant.variant)) {
              if (!layer.held) continue;
              painter.addCopy(group, layer.held, {
                ...plant, reach: Math.min(layer.reach, plant.near || limit), inner: layer.inner ?? 0, sway: layer.sway ?? 0, bias: layer.bias ?? 0, kind: layer.still ? 'solid' : 'plant',
              });
            }
          }
          return;
        }
        const patch = addPatch(result);
        if (!patch) { if (result.count) supply.forget(item.id); return; }
        const { spec } = item, group = painter.addGroup({ x: result.at.x, z: result.at.z, radius: patch.radius, reach: spec.reach, room: item.key.space ?? null, margin: spec.reach >= 1e4 && !item.source.startsWith('t') ? 0.5 : 0 });
        loaded.set(item.id, group);
        group.patches.push(patch);
        painter.addCopy(group, patch, {
          ...result.at, reach: spec.reach, inner: result.at.inner ?? spec.inner ?? 0, bias: spec.bias ?? 0, tint: result.at.motion ?? result.at.flow?.way ?? [1, 1, 1], sway: result.at.flow?.speed ?? 0,
          kind: item.key.space ? 'inner' : result.at.flow ? 'flow' : spec.foam ? 'foam' : spec.sea ? 'water' : 'still',
        });
      },
      drop(id) { const group = loaded.get(id); if (group) painter.removeGroup(group); loaded.delete(id); },
    });

    return {
      scene, workers: supply.workers, ask: supply.ask,
      // The layers of a template, to put copies of it somewhere, or undefined while it is still being painted.
      template: (key) => templates.get(key),
      file() { if (recipe(files) !== supply.recipe) core.use(core.modules.get('world').module); },
      missing: (x, z, far) => supply.missing(x, z, far),
      get pending() { return supply.pending + painter.uploads.length; },
      frame() {
        supply.feed(state.player ?? island.start, Math.max(shared.detail ?? 1, 0.8));
        if (!core.ready && supply.near) { core.ready = true; supply.settle(); }
      },
      stop() {
        supply.stop();
        for (const group of loaded.values()) painter.removeGroup(group);
        for (const patch of held) painter.removePatch(patch);
      },
    };
  },
};
