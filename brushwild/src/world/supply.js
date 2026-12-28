// Has the workers make the island, nearest pieces first, and says which pieces are needed around a place.
// It draws nothing and needs no library, so it begins while those are still on their way (see main.js): what is made in the
// meantime waits here until the world module takes it with connect().
import { hashText } from '../lib/random.js';
import { PLANT_CELL } from './island.js';
import { EXTRA } from './plants.js';
import { makeScene } from './scene.js';
import { makeSources } from './studio.js';

const PLANTS = /** @type {[string, number, number][]} */ ([['small', 16, 0.5], ['low', 32, 0.4], ['tall', 64, 0.2]]); // how wide the squares are in which each size loads, and how soon
const QUEUE = 2, FIRST = 12; // jobs a worker has at most, in play and while the first land is made

// The part of the data files that the island is made from. When it changes, the island is made anew.
export const recipe = (files) => JSON.stringify([files['tuning.json'].island, files['tuning.json'].layers, zonesOf(files), files['data/quest.json']]);
export const zonesOf = (files) => files['data/zones.json'].map((id) => ({ id, ...files[`data/zones/${id}.json`] }));

export function makeSupply({ files, seed: named, onError }) {
  const seed = typeof named === 'number' ? named : hashText(String(named));
  const { island: spec, layers } = files['tuning.json'], zones = zonesOf(files), quest = files['data/quest.json'];
  const scene = makeScene(seed, spec, zones, quest), sources = makeSources(scene, layers, quest), { island, inside } = scene, porch = inside.world(0, island.temple.porch.out);
  const waiting = new Map(), arrived = [];
  let nextId = 1, most = FIRST, stopped = false, sink = null;

  // A few jobs for each worker, so it is never idle, but a new request never waits behind a long queue.
  const count = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 1));
  const workers = Array.from({ length: count }, () => {
    const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), entry = { worker, jobs: 0 };
    worker.onmessage = ({ data }) => {
      entry.jobs--;
      const job = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.error) onError(new Error(data.error), 'world worker');
      else if (!stopped) job?.done(data.result);
      if (most === FIRST) more();
    };
    worker.onerror = (event) => onError(new Error(event.message), 'world worker');
    worker.postMessage({ type: 'island', seed, spec, zones, layers, quest });
    return entry;
  });
  // item says which piece of land it is for. Other work, such as an animal, says so with true.
  const ask = (message, done, item = null) => {
    const entry = workers.reduce((a, b) => (b.jobs < a.jobs ? b : a));
    if (entry.jobs >= (item === true ? QUEUE : most)) return false;
    entry.jobs++;
    waiting.set(nextId, { done, item });
    entry.worker.postMessage({ ...message, id: nextId++ });
    return true;
  };
  const deliver = (kind, thing, result) => { if (sink) sink[kind](thing, result); else arrived.push([kind, thing, result]); };

  // Plant templates: painted once, shared by every copy. Those that only grow in zones with a place of their own wait until you
  // come near one, or until the first land is there: "late" has the numbers of these zones.
  const kinds = [], templates = new Set(), LATE = 60;
  for (const [k, zone] of zones.entries()) for (const { kind, variants = 1, sway } of zone.plants) for (let v = 0; v < variants; v++) if (!kinds.some((one) => one.key === kind + v)) kinds.unshift({ key: kind + v, kind, v, sway, late: k > 1 ? k : 0 });
  const places = zones.map((_, k) => k).slice(2);
  // Whether what grows in this square can be put there already. here: { x, z, half }
  const ready = (here) => { here.zones ??= places.filter((k) => island.zones.touches(k, here.x - here.half, here.z - here.half, here.half * 2)); return !here.zones.length || !kinds.some(({ late }) => here.zones.includes(late)); };
  let begun = false;
  const prints = zones.flatMap(({ animals = [] }) => animals.map(({ kind }) => [files[`data/animals/${kind}.json`]?.prints, 2])).filter(([name]) => name);
  for (const [kind, variants] of [...Object.entries(EXTRA), ...prints]) for (let v = 0; v < variants; v++) if (!kinds.some((k) => k.key === kind + v)) kinds.push({ key: kind + v, kind, v, sway: undefined });

  const asked = new Map(); // id -> piece, for all that are here or on their way
  let wanted = [], checked = { x: 1e9, z: 1e9, detail: 0 };
  // The inside of the temple is loaded as a whole when you come near its door.
  const all = new Set(inside.spaces.map((space) => space.name)), roomsAt = (x, z, room, far) => (room || (inside.way.wakes && Math.hypot(x - porch.x, z - porch.z) < far) ? all : null);

  // spare: look further than strokes show, by a quarter of it, at most this many metres.
  const pieces = (x, z, detail, rooms, spare = 0) => {
    const list = [], wide = (reach) => reach * detail + Math.min(spare, reach * detail * 0.25);
    for (const source of Object.values(sources)) source.tiers.forEach((tier, t) => {
      const radius = tier.reach >= 1e4 ? layers.sight : wide(tier.reach) + 5;
      for (const key of tier.keys(x, z, radius, rooms)) {
        const far = source.inner ? 20 : Math.hypot(key.x - x, key.z - z);
        // Coarse layers first, near before far.
        list.push({ id: `${source.name}/${t}/${key.key}`, source: source.name, tier: t, key, spec: tier, order: far / Math.min(tier.reach, 600) + t * 0.35 });
      }
    });
    // Plants: grass only near you, bushes further, trees furthest. Beyond, woods are painted as strokes (land.js).
    for (const [size, f, first] of PLANTS) {
      const reach = wide(layers.plants[size]), c = PLANT_CELL, n = f / c, r = f * 0.71;
      for (let i = Math.floor((x - reach) / f); i <= (x + reach) / f; i++) for (let j = Math.floor((z - reach) / f); j <= (z + reach) / f; j++) {
        const cx = (i + 0.5) * f, cz = (j + 0.5) * f, far = Math.hypot(cx - x, cz - z);
        if (far > reach + r || island.inland(cx, cz) < -r - 12) continue;
        const cells = [];
        for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) cells.push([i * n + a, j * n + b]);
        list.push({ id: `${size}/${i},${j}`, size, cells, x: cx, z: cz, half: r, order: first + far / 100 });
      }
    }
    return list;
  };

  const plan = (x, z, detail, room) => {
    const list = pieces(x, z, detail, roomsAt(x, z, room, 34)), keep = new Set(list.map((item) => item.id));
    // Keep a margin before dropping land, so walking back and forth over a border loads nothing.
    for (const { id } of pieces(x, z, detail, roomsAt(x, z, room, 46), 16)) keep.add(id);
    for (const id of asked.keys()) if (!keep.has(id)) { asked.delete(id); sink?.drop(id); }
    wanted = list.filter((item) => !asked.has(item.id)).sort((a, b) => b.order - a.order);
  };

  // Hands out work until every worker has enough.
  function more() {
    if (stopped) return;
    while (kinds.length && (begun || !kinds.at(-1).late || !ready({ x: checked.x, z: checked.z, half: LATE }))) {
      const { key, kind, v, sway } = kinds[kinds.length - 1], keep = (list) => { templates.add(key); deliver('template', key, list); };
      if (kind.endsWith('.spz')) {
        const id = nextId++;
        waiting.set(id, {});
        import('./model.js').then(({ loadModel }) => loadModel(new URL(`../../${kind}`, import.meta.url).href, { sway })).catch((error) => { onError(error, kind); return []; }).then((list) => { waiting.delete(id); if (!stopped) keep(list); });
      } else if (!ask({ type: 'template', kind, variant: v }, keep)) break;
      kinds.pop();
    }
    const templatesReady = kinds.every(({ late }) => late) && templates.size && [...waiting.values()].every((job) => job.item), may = (one) => !one.cells || (templatesReady && (!kinds.length || ready(one)));
    while (wanted.length) {
      let item = wanted[wanted.length - 1];
      if (!may(item)) { item = wanted.findLast(may); if (!item) break; }
      if (!ask(item.cells ? { type: 'plants', cells: item.cells, size: item.size } : { type: 'patch', source: item.source, tier: item.tier, key: item.key }, (result) => { if (asked.get(item.id) !== item) return; item.here = true; deliver('piece', item, result); }, item)) break;
      wanted.splice(wanted.indexOf(item), 1);
      asked.set(item.id, item);
    }
  }

  return {
    scene, recipe: recipe(files), workers: count,
    // Has a worker make something else. False when all of them are busy: ask again later.
    ask: (message, done) => ask(message, done, true),
    // What is still missing.
    get pending() { return wanted.length + waiting.size + kinds.length; },
    // How many pieces within so many metres, of layers that reach that far, are not there yet.
    missing: (x, z, far) => pieces(x, z, 1, null).filter((item) => !asked.get(item.id)?.here && Math.hypot((item.key?.x ?? item.x) - x, (item.key?.z ?? item.z) - z) < far && (item.spec?.reach ?? 1e4) > far).length,
    // Enough is there to walk around: only far pieces are missing.
    get near() { return (!kinds.length || (kinds.every(({ late }) => late) && ready({ x: checked.x, z: checked.z, half: LATE }))) && wanted.length + waiting.size < 40 + (kinds.length ? wanted.filter((one) => one.cells && !ready(one)).length : 0); },
    // Call it whenever you may have moved.
    feed({ x, z, room = null }, detail) {
      if (Math.hypot(x - checked.x, z - checked.z) > 2.5 || Math.abs(detail - checked.detail) > 0.06) { checked = { x, z, detail }; plan(x, z, detail, room); }
      more();
    },
    // The first land is there: from now on, short queues.
    settle() { most = QUEUE; begun = true; },
    // Where everything goes: { template(key, layers), piece(item, result), drop(id) }. First what has arrived already.
    connect(to) { sink = to; for (const [kind, thing, result] of arrived.splice(0)) if (kind !== 'piece' || asked.get(thing.id) === thing) sink[kind](thing, result); },
    // There was no room for this piece: ask for it again once you have moved on.
    forget(id) { asked.delete(id); },
    stop() { stopped = true; for (const { worker } of workers) worker.terminate(); },
  };
}
