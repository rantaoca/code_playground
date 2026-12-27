// Keeps the land around you loaded: asks the workers for the nearest missing pieces and drops the far ones.
import { hashText } from '../lib/random.js';
import { PLANT_CELL } from './island.js';
import { loadModel } from './model.js';
import { EXTRA } from './plants.js';
import { makeScene } from './scene.js';
import { makeSources } from './studio.js';

const PLANTS_FAR = 64; // Tall plants load in big cells, for the whole island. Small ones in cells of 16 m.

export default {
  name: 'world',
  order: 40,
  after: ['look'],
  start(core) {
    const { files, state } = core, { layers } = core.tuning;
    const zones = files['data/zones.json'].map((name) => files[`data/zones/${name}.json`]);
    const seed = typeof state.seed === 'number' ? state.seed : hashText(String(state.seed));
    const quest = files['data/quest.json'], scene = makeScene(seed, core.tuning.island, zones, quest), sources = makeSources(scene, layers, quest);
    const { island, inside } = scene, porch = inside.world(0, island.temple.porch.out);
    core.shared.scene = scene;
    const painter = core.shared.painter;

    // Workers, each busy with at most two jobs, so a new request never waits behind a long queue.
    const count = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 1));
    const workers = Array.from({ length: count }, () => {
      const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      const entry = { worker, jobs: 0 };
      worker.onmessage = ({ data }) => {
        entry.jobs--;
        const job = waiting.get(data.id);
        waiting.delete(data.id);
        if (data.error) core.onError(new Error(data.error), 'world worker');
        else job?.done(data.result);
      };
      worker.onerror = (event) => core.onError(new Error(event.message), 'world worker');
      worker.postMessage({ type: 'island', seed, spec: core.tuning.island, zones, layers, quest });
      return entry;
    });
    const waiting = new Map();
    let nextId = 1;
    // item says which piece of land it is for. Other work, such as an animal, says so with true.
    const ask = (message, done, item = null) => {
      const entry = workers.reduce((a, b) => (b.jobs < a.jobs ? b : a));
      if (entry.jobs >= 2) return false;
      entry.jobs++;
      waiting.set(nextId, { done, item });
      entry.worker.postMessage({ ...message, id: nextId++ });
      return true;
    };

    // Plant templates: painted once, shared by every copy.
    const templates = new Map(), kinds = [];
    for (const zone of zones) for (const { kind, variants = 1, sway } of zone.plants) for (let v = 0; v < variants; v++) if (!kinds.some((k) => k.key === kind + v)) kinds.push({ key: kind + v, kind, v, sway });
    for (const [kind, variants] of Object.entries(EXTRA)) for (let v = 0; v < variants; v++) kinds.push({ key: kind + v, kind, v, sway: undefined });
    const held = [];

    const loaded = new Map(); // key -> { group, far limit }
    let wanted = [], checked = { x: 1e9, z: 1e9, detail: 0 }, stopped = false;
    // The inside of the temple is loaded as a whole when you come near its door.
    const all = new Set(inside.spaces.map((space) => space.name)), roomsAt = (x, z, room, far) => (room || (inside.way.wakes && Math.hypot(x - porch.x, z - porch.z) < far) ? all : null);

    const addPatch = (result) => {
      if (!result.count) return null;
      const patch = painter.addPatch(result);
      if (!patch) painter.full++; // no room left: shown in ?debug, and checked by the perf command
      return patch;
    };

    const layerKeys = (x, z, detail, rooms) => {
      const list = [];
      for (const source of Object.values(sources)) source.tiers.forEach((tier, t) => {
        const radius = tier.reach >= 1e4 ? island.half + layers.mist : tier.reach * detail + 5;
        for (const key of tier.keys(x, z, radius, rooms)) {
          const far = source.inner ? 20 : Math.hypot(key.x - x, key.z - z);
          // Coarse layers first, near before far.
          list.push({ id: `${source.name}/${t}/${key.key}`, source: source.name, tier: t, key, spec: tier, order: far / Math.min(tier.reach, 600) + t * 0.35 });
        }
      });
      const near = 46 * detail, c = PLANT_CELL;
      for (let i = Math.floor((x - near) / c); i <= (x + near) / c; i++) for (let j = Math.floor((z - near) / c); j <= (z + near) / c; j++) {
        const far = Math.hypot((i + 0.5) * c - x, (j + 0.5) * c - z);
        if (far < near + c) list.push({ id: `small/${i},${j}`, small: true, cells: [[i, j]], x: (i + 0.5) * c, z: (j + 0.5) * c, half: c * 0.71, order: 0.5 + far / 50 });
      }
      const f = PLANTS_FAR, edge = Math.ceil(island.half * 1.12 / f);
      for (let i = -edge; i < edge; i++) for (let j = -edge; j < edge; j++) {
        const cx = (i + 0.5) * f, cz = (j + 0.5) * f, far = Math.hypot(cx - x, cz - z);
        if (Math.hypot(cx, cz) > island.half * 1.12 + f * 0.71) continue;
        const cells = [];
        for (let a = 0; a < f / c; a++) for (let b = 0; b < f / c; b++) cells.push([i * f / c + a, j * f / c + b]);
        list.push({ id: `tall/${i},${j}`, cells, x: cx, z: cz, half: f * 0.71, order: 0.2 + far / 300 });
      }
      return list;
    };

    const receive = (item, result) => {
      if (stopped || !loaded.has(item.id)) return;
      const entry = loaded.get(item.id);
      if (item.cells) {
        const group = entry.group = painter.addGroup({ x: item.x, z: item.z, radius: item.half + 6, reach: item.small ? 60 : 1e4 });
        for (const plant of result) {
          if (Boolean(plant.near) !== Boolean(item.small)) continue;
          for (const layer of templates.get(plant.kind + plant.variant)) {
            if (!layer.held) continue;
            painter.addCopy(group, layer.held, {
              ...plant, reach: Math.min(layer.reach, plant.near || 1e4), inner: layer.inner ?? 0, sway: layer.sway ?? 0, kind: layer.still ? 'solid' : 'plant',
            });
          }
        }
      } else {
        const patch = addPatch(result);
        if (!patch) { if (result.count) loaded.delete(item.id); return; } // asked for again once you have moved on
        const { spec } = item, group = entry.group = painter.addGroup({ x: result.at.x, z: result.at.z, radius: patch.radius, reach: spec.reach, room: item.key.space ?? null, margin: spec.reach >= 1e4 && !item.source.startsWith('t') ? 0.5 : 0 });
        group.patches.push(patch);
        painter.addCopy(group, patch, {
          ...result.at, reach: spec.reach, inner: result.at.inner ?? spec.inner ?? 0, bias: spec.bias ?? 0, tint: result.at.motion ?? [1, 1, 1],
          kind: item.key.space ? 'inner' : spec.foam ? 'foam' : spec.sea ? 'water' : 'still',
        });
      }
      entry.ready = true;
    };

    const plan = (x, z, detail, room) => {
      const list = layerKeys(x, z, detail, roomsAt(x, z, room, 34)), ids = new Set(list.map((item) => item.id));
      // Keep a margin before dropping land, so walking back and forth over a border loads nothing.
      const keep = new Set(layerKeys(x, z, detail * 1.25, roomsAt(x, z, room, 46)).map((item) => item.id));
      for (const [id, entry] of loaded) if (!ids.has(id) && !keep.has(id)) { if (entry.group) painter.removeGroup(entry.group); loaded.delete(id); }
      wanted = list.filter((item) => !loaded.has(item.id)).sort((a, b) => b.order - a.order);
    };

    // The part of the data files this module was built from.
    const recipe = () => JSON.stringify([core.tuning.island, core.tuning.layers, files['data/zones.json'].map((name) => files[`data/zones/${name}.json`]), files['data/quest.json']]), built = recipe();

    return {
      scene, workers: count,
      // Has a worker make something. False when all of them are busy: ask again later.
      ask: (message, done) => ask(message, (result) => { if (!stopped) done(result); }, true),
      // The layers of a template, to put copies of it somewhere, or undefined while it is still being painted.
      template: (key) => templates.get(key),
      file() { if (recipe() !== built) core.use(core.modules.get('world').module); },
      get pending() { return wanted.length + waiting.size + kinds.length + painter.uploads.length; },
      frame() {
        while (kinds.length) {
          const { key, kind, v, sway } = kinds[kinds.length - 1];
          const keep = (list) => {
            if (stopped) return;
            for (const layer of list) { layer.held = addPatch(layer.patch); if (layer.held) held.push(layer.held); }
            templates.set(key, list);
          };
          if (kind.endsWith('.spz')) {
            const id = nextId++;
            waiting.set(id, {});
            loadModel(new URL(`../../${kind}`, import.meta.url).href, { sway }).catch((error) => { core.onError(error, kind); return []; }).then((list) => { waiting.delete(id); keep(list); });
          } else if (!ask({ type: 'template', kind, variant: v }, keep)) break;
          kinds.pop();
        }
        const at = state.player ?? island.start, detail = Math.max(core.shared.detail ?? 1, 0.8);
        if (Math.hypot(at.x - checked.x, at.z - checked.z) > 2.5 || Math.abs(detail - checked.detail) > 0.06) {
          checked = { x: at.x, z: at.z, detail };
          plan(at.x, at.z, detail, state.player?.room);
        }
        const templatesReady = !kinds.length && templates.size && [...waiting.values()].every((job) => job.item);
        for (let tries = 0; wanted.length && tries < 4; tries++) {
          let item = wanted[wanted.length - 1];
          if (item.cells && !templatesReady) { item = wanted.findLast((w) => !w.cells); if (!item) break; }
          const asked = ask(item.cells ? { type: 'plants', cells: item.cells } : { type: 'patch', source: item.source, tier: item.tier, key: item.key }, (result) => receive(item, result));
          if (!asked) break;
          waiting.get(nextId - 1).item = item;
          wanted.splice(wanted.indexOf(item), 1);
          loaded.set(item.id, { group: null, ready: false });
        }
        if (!core.ready && !kinds.length && wanted.length + waiting.size < 40) core.ready = true;
      },
      stop() {
        stopped = true;
        for (const { worker } of workers) worker.terminate();
        for (const { group } of loaded.values()) if (group) painter.removeGroup(group);
        for (const patch of held) painter.removePatch(patch);
      },
    };
  },
};
