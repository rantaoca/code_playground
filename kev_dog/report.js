/* A log of what happened, and checks that find out why Kev didn't start. Phones have no console to look at. */

import { MODEL_URL } from './download.js';

const SAVED = 'kev_dog.report';
const LIMIT = 20000;
// Kept in the browser, so it's still there if the phone closes the page.
let text = localStorage.getItem(SAVED) ?? '';
let onChange = () => {};
const start = performance.now();

export const report = () => text;
export function watchReport(callback) {
  onChange = callback;
  onChange(text);
}
export function log(line) {
  text = `${text}${((performance.now() - start) / 1000).toFixed(1)}s ${line}\n`.slice(-LIMIT);
  try {
    localStorage.setItem(SAVED, text);
  } catch { /* A full store shouldn't stop anything. */ }
  onChange(text);
}
// Earlier tries stay in the report, so testing again can't wipe out what went wrong.
export function startReport() {
  if (text) log('----------');
  log(`${new Date().toISOString()} ${location.host}`);
}
export const explain = (e) => `${e?.name ?? 'Error'}: ${e?.message ?? e}${e?.cause ? ` (${e.cause})` : ''}`;

// Writes down why the browser takes the graphics chip away.
export function watchGraphics() {
  if (typeof GPUAdapter === 'undefined') return;
  const real = GPUAdapter.prototype.requestDevice;
  GPUAdapter.prototype.requestDevice = async function (...args) {
    const device = await real.apply(this, args);
    device.lost.then(({ reason, message }) => reason !== 'destroyed' && log(`graphics chip lost: ${reason} ${message}`));
    device.addEventListener('uncapturederror', ({ error }) => log(`graphics error: ${explain(error).slice(0, 300)}`));
    return device;
  };
}

// Notes that the page is still there, every second. A page that's closed the normal way takes the note away, so a note
// left behind means the phone closed it. This also catches a crash while nothing was happening.
const ALIVE = 'kev_dog.alive';
export function watchForCrash() {
  const left = localStorage.getItem(ALIVE);
  if (left) log(`the phone closed the page ${left}`);
  localStorage.removeItem(ALIVE);
  const note = () => localStorage.setItem(ALIVE, `${((performance.now() - start) / 1000).toFixed(0)}s after opening it, while ${document.visibilityState}`);
  let timer;
  addEventListener('pagehide', () => {
    clearInterval(timer);
    localStorage.removeItem(ALIVE);
  });
  document.addEventListener('visibilitychange', () => log(`page ${document.visibilityState}`));
  return () => {
    clearInterval(timer);
    note();
    timer = setInterval(note, 1000);
  };
}

async function check(name, run, seconds = 20) {
  const from = performance.now();
  let timer;
  const tooLong = new Promise((_, no) => { timer = setTimeout(() => no(new Error(`no answer in ${seconds}s`)), seconds * 1000); });
  let result;
  try {
    result = `ok   ${name}: ${await Promise.race([run(), tooLong])}`;
  } catch (e) {
    result = `FAIL ${name}: ${explain(e)}`;
  }
  clearTimeout(timer);
  log(`${result} [${Math.round(performance.now() - from)} ms]`);
}

async function get(url, options, read = (r) => r.arrayBuffer().then((b) => `${b.byteLength} bytes`)) {
  const r = await fetch(url, { cache: 'no-store', ...options });
  const where = r.url ? new URL(r.url).host : r.type;
  return `${r.status} from ${where}, ${r.type === 'opaque' ? 'reachable' : await read(r)}`;
}
const range = (from, to) => ({ headers: { Range: `bytes=${from}-${to}` } });

const network = () => {
  const small = `${MODEL_URL}config.json`, big = `${MODEL_URL}onnx/model_q4f16.onnx_data`;
  return [
    ['this site', () => get('dog.js')],
    ['library site', () => get('https://cdn.jsdelivr.net/npm/open-jev@0.1.2/package.json')],
    ['Hugging Face, any answer at all', () => get(small, { mode: 'no-cors' })],
    ['Hugging Face, list of files', () => get('https://huggingface.co/api/models/onnx-community/kev-0.6b-ONNX')],
    ['small file', () => get(small)],
    ['small file, as a piece', () => get(small, range(0, 7999999))],
    ['small file, as a piece with a time limit', () => get(small, { ...range(0, 7999999), signal: AbortSignal.timeout(20000) })],
    ['small file, normal caching', () => get(small, { cache: 'default' })],
    ['big file, any answer at all', () => get(big, { mode: 'no-cors', ...range(0, 99) })],
    ['big file, 100 bytes', () => get(big, range(0, 99))],
    ['big file, 8 MB piece', () => get(big, range(8000000, 15999999)), 60],
    ['big file, no piece', () => get(big, {}, async (r) => { const reader = r.body.getReader(); const { value } = await reader.read(); reader.cancel(); return `first ${value.length} of ${r.headers.get('content-length')} bytes`; })],
  ];
};

async function storage() {
  const { usage, quota } = await navigator.storage.estimate();
  const store = await caches.open('kev_dog.check');
  await store.put('https://check.invalid/', new Response(new Uint8Array(8e6)));
  const back = (await (await store.match('https://check.invalid/')).arrayBuffer()).byteLength;
  await caches.delete('kev_dog.check');
  return `${Math.round(usage / 1e6)} of ${Math.round(quota / 1e6)} MB used, wrote and read ${back} bytes`;
}

async function graphics() {
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error('no graphics chip offered');
  const { maxBufferSize, maxStorageBufferBindingSize } = adapter.limits;
  log(`     chip: ${adapter.info?.vendor} ${adapter.info?.architecture}, biggest buffer ${Math.round(maxBufferSize / 1e6)} MB, biggest binding ${Math.round(maxStorageBufferBindingSize / 1e6)} MB, ${[...adapter.features].join(' ')}`);
  const half = adapter.features.has('shader-f16');
  const device = await adapter.requestDevice({ requiredFeatures: half ? ['shader-f16'] : [] });
  const type = half ? 'f16' : 'f32';
  const module = device.createShaderModule({ code: `${half ? 'enable f16;' : ''} @group(0) @binding(0) var<storage, read_write> out: array<u32>; @compute @workgroup_size(1) fn main() { out[0] = u32(${type}(out[0]) * ${type}(2)); }` });
  const pipeline = await device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint: 'main' } });
  const work = device.createBuffer({ size: 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
  const out = device.createBuffer({ size: 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(work, 0, new Uint32Array([21]));
  const commands = device.createCommandEncoder(), pass = commands.beginComputePass();
  pass.setPipeline(pipeline);
  pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: work } }] }));
  pass.dispatchWorkgroups(1);
  pass.end();
  commands.copyBufferToBuffer(work, 0, out, 0, 4);
  device.queue.submit([commands.finish()]);
  await out.mapAsync(GPUMapMode.READ);
  const answer = new Uint32Array(out.getMappedRange())[0];
  device.destroy();
  if (answer !== 42) throw new Error(`it says 21 × 2 is ${answer}`);
  return `a small ${type} sum works`;
}

export async function runChecks() {
  log(`device: ${navigator.userAgent}`);
  log(`online ${navigator.onLine}, on home screen ${matchMedia('(display-mode: standalone)').matches}, ${navigator.hardwareConcurrency} cores, service worker ${Boolean(navigator.serviceWorker?.controller)}`);
  for (const [name, run, seconds] of network()) await check(name, run, seconds);
  await check('storage', storage);
  await check('graphics chip', graphics);
  // Last, because running out of memory closes the page.
  log('     next: asking for 335 MB of memory. If the report ends here, that closed the page.');
  await check('memory', async () => {
    const block = new Uint8Array(335357952);
    for (let i = 0; i < block.length; i += 4096) block[i] = 1;
    return '335 MB is fine';
  });
  log('done');
}
