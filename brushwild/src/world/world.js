// Keeps the land around you loaded: puts what the workers make (supply.js) into the painter, and drops what is far away.
import { makeSupply, recipe } from './supply.js';

const CLOSE = [16, 30], EARLY = 8; // layers of a plant that reach no further than this are put there only while you are near, this many metres before they show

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
    const plants = new Map(), looked = { x: 1e9, z: 0, detail: 0 }; // id of a piece -> what its plants show only close by, and where you were when that was last looked at
    shared.scene = scene;
    // "hides": radius and height of a trunk that nothing shows through.
    let settled = false;
    painter.trunksAt.x = 1e9; painter.trunksNear = (x, z) => { const list = []; scene.near(x, z, 8, ({ rule, x: px, z: pz, y, size }) => { const far = Math.hypot(px - x, pz - z); if (rule.hides && far < 8) list.push({ far, x: px, z: pz, radius: rule.hides[0] * size, top: y + rule.hides[1] * size }); }, scene.tallIn); return list.sort((a, b) => a.far - b.far); };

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
          const close = CLOSE.map(() => []);
          for (const plant of result) {
            for (const layer of templates.get(plant.kind + plant.variant)) {
              if (!layer.held) continue;
              const reach = Math.min(layer.reach, plant.near || limit), copy = { ...plant, reach, inner: layer.inner ?? 0, sway: layer.sway ?? 0, bias: layer.bias ?? 0, kind: layer.skin ? 'skin' : layer.shut ? 'shut' : layer.still ? 'solid' : 'plant' };
              const at = CLOSE.findIndex((far) => reach <= far);
              if (at >= 0) close[at].push(layer.held, copy); else painter.addCopy(group, layer.held, copy);
              if (layer.twin && plant.twin !== undefined) painter.addCopy(group, layer.held, { ...copy, reach: 95, inner: 0, bias: 0, sway: plant.twin, kind: 'twin' });
            }
          }
          plants.set(item.id, close.flatMap((list, i) => (list.length ? [{ x: item.x, z: item.z, half: item.half, reach: CLOSE[i], list, group: null }] : []))); looked.x = 1e9;
          return;
        }
        const patch = addPatch(result);
        if (!patch) { if (result.count) supply.forget(item.id); return; }
        const { spec } = item, group = painter.addGroup({ x: result.at.x, z: result.at.z, radius: patch.radius, reach: spec.reach, room: item.key.space ?? null, margin: spec.reach >= 1e4 && !item.source.startsWith('t') ? 0.5 : 0 });
        loaded.set(item.id, group);
        group.patches.push(patch);
        painter.addCopy(group, patch, {
          ...result.at, reach: spec.reach, inner: result.at.inner ?? spec.inner ?? 0, bias: spec.bias ?? 0, tint: result.at.motion ?? result.at.flow?.way ?? [1, 1, 1], sway: result.at.flow?.speed ?? 0,
          kind: item.key.space ? 'inner' : result.at.flow ? 'flow' : spec.foam ? 'foam' : spec.sea ? 'water' : spec.mirror ? 'mirror' : 'still',
        });
      },
      drop(id) {
        const group = loaded.get(id); if (group) painter.removeGroup(group);
        for (const one of plants.get(id) ?? []) if (one.group) painter.removeGroup(one.group);
        loaded.delete(id); plants.delete(id);
      },
    });

    // Half of all copies would be fine strokes of plants that are too far away to show them.
    const closeBy = ({ x, z }, detail) => {
      if ((x - looked.x) ** 2 + (z - looked.z) ** 2 < 4 && Math.abs(detail - looked.detail) < 0.05) return;
      looked.x = x; looked.z = z; looked.detail = detail;
      for (const list of plants.values()) for (const one of list) {
        const far = Math.hypot(one.x - x, one.z - z) - one.half - one.reach * detail;
        if (!one.group && far < EARLY) {
          one.group = painter.addGroup({ x: one.x, z: one.z, radius: one.half + 6, reach: one.reach });
          for (let i = 0; i < one.list.length; i += 2) painter.addCopy(one.group, one.list[i], one.list[i + 1]);
        } else if (one.group && far > EARLY * 2) { painter.removeGroup(one.group); one.group = null; }
      }
    };

    return {
      scene, workers: supply.workers, ask: supply.ask,
      // The layers of a template, to put copies of it somewhere, or undefined while it is still being painted.
      template: (key) => templates.get(key),
      file() { if (recipe(files) !== supply.recipe) core.use(core.modules.get('world').module); },
      missing: (x, z, far) => supply.missing(x, z, far),
      get pending() { return supply.pending + painter.uploads.length; },
      frame() {
        supply.feed(state.player ?? island.start, Math.max(shared.detail ?? 1, 0.8));
        closeBy(state.player ?? island.start, shared.detail ?? 1);
        if (!settled && supply.near) { core.ready = settled = true; supply.settle(); } // also when the land is made anew after an edit
      },
      stop() {
        supply.stop();
        for (const group of loaded.values()) painter.removeGroup(group);
        for (const list of plants.values()) for (const { group } of list) if (group) painter.removeGroup(group);
        for (const patch of held) painter.removePatch(patch);
      },
    };
  },
};
