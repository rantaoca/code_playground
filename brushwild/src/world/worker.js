// Paints pieces of the island away from the main thread, so land can load without a stutter.
import { makeStudio } from './studio.js';

let studio;

onmessage = ({ data }) => {
  try {
    if (data.type === 'island') { studio = makeStudio(data.seed, data.spec, data.zones, data.layers); return; }
    const result = data.type === 'template' ? studio.template(data.kind, data.variant)
      : data.type === 'plants' ? studio.plants(data.cells) : studio.patch(data.source, data.tier, data.key);
    const send = data.type === 'template' ? result.map((l) => l.patch.words.buffer) : result.words ? [result.words.buffer] : [];
    postMessage({ id: data.id, result }, { transfer: send });
  } catch (error) {
    postMessage({ id: data.id, error: String(error?.stack ?? error) });
  }
};
