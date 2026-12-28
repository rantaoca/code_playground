// Paints pieces of the island, makes animals and sounds, away from the main thread, so nothing stutters while they load.
// The code for animals and sounds arrives with the first of them, so it doesn't hold up the first land.
import { makeStudio } from './studio.js';
import { loadCode, loadGround } from './zones.js';

let studio, begun = null;

onmessage = async ({ data }) => {
  try {
    if (data.type === 'ground') { await loadGround(data.zones); return; } // ahead of time, see early.js
    if (data.type === 'island') { begun = loadGround(data.zones).then(() => { studio = makeStudio(data.seed, data.spec, data.zones, data.layers, data.quest); }); await begun; return; }
    if (data.type === 'zone') { begun = begun.then(() => loadCode([data.zone])).then(() => studio.add(data.k)); await begun; return; } // whatever is asked for after this waits for it
    if (data.type === 'sound') { const { INSTRUMENTS } = await import('../sound/instruments.js'), result = data.names.map((name) => INSTRUMENTS[name]()); postMessage({ id: data.id, result }, { transfer: result.map((samples) => samples.buffer) }); return; }
    if (data.type === 'animal') {
      const { buildAnimal } = await import('../animals/build.js'), animal = buildAnimal(data.kind, data.seed);
      postMessage({ id: data.id, result: animal }, { transfer: [...animal.discs.map((d) => d.buffer), animal.coat.data.buffer, animal.coat.form.buffer] });
      return;
    }
    await begun;
    if (data.type === 'strokes') { const result = studio.strokes(); postMessage({ id: data.id, result }, { transfer: [result.data.buffer] }); return; }
    if (data.type === 'stones') { const result = studio.stones(data.name); postMessage({ id: data.id, result }, { transfer: [...Object.values(result.faces), ...Object.values(result.lines)].map((list) => list.buffer) }); return; }
    const result = data.type === 'template' ? studio.template(data.kind, data.variant)
      : data.type === 'plants' ? studio.plants(data.cells, data.size) : studio.patch(data.source, data.tier, data.key);
    const send = data.type === 'template' ? result.map((l) => l.patch.words.buffer) : result.words ? [result.words.buffer] : [];
    postMessage({ id: data.id, result }, { transfer: send });
  } catch (error) {
    postMessage({ id: data.id, error: String(error?.stack ?? error) });
  }
};
