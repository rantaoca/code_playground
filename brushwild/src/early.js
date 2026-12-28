// The very first code of the page, before main.js and all that it needs: it starts the workers, so that they fetch their own code
// at once, and asks for the data files the island is made from. The first land hangs on both. It imports only what unpacks the
// painter's WebAssembly, since that takes a while too.
import { wasm } from '../vendor/spark/wasm.js';

// A phone with few cores gets fewer. One core stays free for the page.
export const makeWorkers = (code = new URL('./world/worker.js', import.meta.url)) => Array.from({ length: Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 1)) }, () => new Worker(code, { type: 'module' }));
export const early = { workers: makeWorkers(), painter: wasm };

const asked = new Map();
const ask = async (path) => {
  const answer = await fetch(new URL(`../${path}`, import.meta.url));
  if (!answer.ok) throw new Error(`${path} could not be loaded (${answer.status})`);
  return path.endsWith('.json') ? answer.json() : answer.text();
};
// A data file or shader. What was asked for ahead arrives once, whoever wants it later gets it anew.
export function load(path) { const ahead = asked.get(path); asked.delete(path); return ahead ?? ask(path); }
export function ahead(path) { const answer = ask(path); answer.catch(() => {}); asked.set(path, answer); return answer; } // whoever takes it says what went wrong

export const FILES = ['tuning.json', 'data/zones.json', 'data/quest.json', 'data/foods.json', 'data/things.json'];
for (const path of FILES) ahead(path);
asked.get('data/zones.json').then((list) => { for (const id of list) ahead(`data/zones/${id}.json`).then(({ code }) => { if (code) for (const worker of early.workers) worker.postMessage({ type: 'ground', zones: [{ id, code }] }); }, () => {}); }, () => {});
