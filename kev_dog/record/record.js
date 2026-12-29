/* Makes ../recordings/<type>.json: runs Kev with the real library, and writes down what it asks the graphics chip to do.
   Usage: npm install, then node record.js <q4f16 or q4> <folder with Kev's onnx files> */

import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { create, globals } from 'webgpu';

const [, , TYPE, FOLDER] = process.argv;
const SIZE = 384; // Enough for all of Jeff's reactions and a message.
Object.assign(globalThis, globals);
const { inputsFor, makePlayer, half } = await import('../player.js');
const { MAP_READ, UNIFORM } = GPUBufferUsage;

// Subgroups work differently on each chip, so the library shouldn't use them.
const plain = (thing) => Object.defineProperty(thing, 'features', { value: new Set([...thing.features].filter((name) => !/^(chromium|subgroup)/.test(name))) });
const gpu = create([]);
const realAdapter = gpu.requestAdapter.bind(gpu);
gpu.requestAdapter = async (options) => plain(await realAdapter(options));
Object.defineProperty(globalThis, 'navigator', { value: { gpu, userAgent: 'recorder', hardwareConcurrency: 1 } });

/* ---------- Listening in ---------- */

const actions = []; // What the chip was told, in order.
const buffers = new Map(), pipelines = new Map(), groups = new Map(), code = new Map(), lists = new Map(), passes = new Map(), mapped = new Map();

let listening = true;
// Calls `note` after the real function, with its result.
function listen(kind, name, note) {
  const real = kind.prototype[name];
  kind.prototype[name] = function (...args) {
    const result = real.apply(this, args);
    if (listening) note.call(this, result, ...args);
    return result;
  };
}
const realDevice = GPUAdapter.prototype.requestDevice;
GPUAdapter.prototype.requestDevice = async function (options) {
  return plain(await realDevice.call(this, { ...options, requiredFeatures: [...(options?.requiredFeatures ?? [])].filter((name) => this.features.has(name)) }));
};
listen(GPUDevice, 'createBuffer', (buffer, { size, usage }) => buffers.set(buffer, { size, usage }));
listen(GPUBuffer, 'getMappedRange', function (range) {
  if (!(buffers.get(this).usage & MAP_READ)) mapped.set(this, range);
});
const realUnmap = GPUBuffer.prototype.unmap;
GPUBuffer.prototype.unmap = function () {
  if (mapped.has(this)) buffers.get(this).content = Buffer.from(mapped.get(this).slice(0));
  mapped.delete(this);
  return realUnmap.call(this);
};
listen(GPUDevice, 'createShaderModule', (module, description) => code.set(module, description.code));
listen(GPUDevice, 'createComputePipeline', (pipeline, { compute }) => pipelines.set(pipeline, code.get(compute.module)));
listen(GPUDevice, 'createComputePipelineAsync', (promise, { compute }) => promise.then((pipeline) => pipelines.set(pipeline, code.get(compute.module))));
listen(GPUDevice, 'createBindGroup', (group, { entries }) => groups.set(group, [...entries].map(({ resource }) => resource)));
listen(GPUDevice, 'createCommandEncoder', (encoder) => lists.set(encoder, []));
listen(GPUCommandEncoder, 'copyBufferToBuffer', function (_, from, fromAt, to, toAt, length) {
  if (fromAt || toAt) throw new Error('A copy with an offset. The recording can’t hold that yet.');
  lists.get(this).push({ kind: 'copy', from, to, length });
});
listen(GPUCommandEncoder, 'beginComputePass', function (pass) { passes.set(pass, { list: lists.get(this) }); });
listen(GPUComputePassEncoder, 'setPipeline', function (_, pipeline) { passes.get(this).pipeline = pipeline; });
listen(GPUComputePassEncoder, 'setBindGroup', function (_, index, group) { passes.get(this).group = group; });
listen(GPUComputePassEncoder, 'dispatchWorkgroups', function (_, x, y = 1, z = 1) {
  const { list, pipeline, group } = passes.get(this);
  list.push({ kind: 'run', pipeline, resources: groups.get(group), count: [x, y, z] });
});
listen(GPUComputePassEncoder, 'dispatchWorkgroupsIndirect', () => { throw new Error('The recording can’t hold this kind of step.'); });
listen(GPUCommandEncoder, 'finish', function (commands) { lists.set(commands, lists.get(this)); });
listen(GPUQueue, 'submit', (_, all) => all.forEach((commands) => actions.push(...lists.get(commands))));
listen(GPUQueue, 'writeBuffer', (_, to, at, data, from = 0, count) => {
  const each = data.BYTES_PER_ELEMENT ?? 1;
  const start = (data.byteOffset ?? 0) + from * each, length = count === undefined ? data.byteLength - from * each : count * each;
  actions.push({ kind: 'write', to, at, bytes: Buffer.from((data.buffer ?? data).slice(start, start + length)) });
});

/* ---------- Asking the library ---------- */

const ort = await import('onnxruntime-web/webgpu');
ort.env.wasm.numThreads = 1;
const data = readFileSync(`${FOLDER}/model_${TYPE}.onnx_data`), graph = readFileSync(`${FOLDER}/model_${TYPE}.onnx`);
const session = await ort.InferenceSession.create(new Uint8Array(graph), {
  executionProviders: ['webgpu'],
  externalData: [{ path: `model_${TYPE}.onnx_data`, data: new Uint8Array(data) }],
});
const loading = actions.splice(0);

// Questions of different shapes, with Kev's markers in place and other words in between.
function sample(state, options) {
  const words = (n, first) => Array.from({ length: n }, (_, i) => first + i * 7);
  return [151659, ...words(state, 1000), 151660, ...words(12, 2000), ...options.flatMap((n) => [151648, ...words(n, 3000 + n), 151649]), 151661];
}
async function record(ids) {
  const full = BigInt64Array.from({ length: SIZE }, (_, i) => BigInt(ids[i] ?? 151643));
  const { logits } = await session.run({
    input_ids: new ort.Tensor('int64', full, [1, SIZE]),
    attention_mask: new ort.Tensor('int64', new BigInt64Array(SIZE).fill(1n), [1, SIZE]),
  });
  return { ids, actions: actions.splice(0), answer: Buffer.from(logits.data.slice().buffer) };
}
const [first, second] = [await record(sample(4, [5, 9])), await record(sample(17, [3, 8, 20, 6]))];
console.log(`Recorded ${first.actions.length} actions.`);

/* ---------- Writing it down ---------- */

const numbers = new Map(), sizes = [];
function numberOf(buffer) {
  if (!numbers.has(buffer)) {
    numbers.set(buffer, sizes.length);
    sizes.push(buffers.get(buffer).size);
  }
  return numbers.get(buffer);
}
const listOf = () => {
  const at = new Map(), all = [];
  return { all, add(key, value = key) { if (!at.has(key)) at.set(key, all.push(value) - 1); return at.get(key); } };
};
const uploads = ({ actions }) => actions.filter(({ kind, from }) => kind === 'copy' && buffers.get(from).content).map(({ from, length }) => buffers.get(from).content.subarray(0, length));
const [firstUploads, secondUploads] = [uploads(first), uploads(second)];
const [firstInputs, secondInputs] = [first, second].map(({ ids }) => inputsFor(ids, SIZE).map((bytes) => Buffer.from(bytes)));

const programs = listOf(), uniforms = listOf(), settings = new Map(), fixed = [], steps = [];
let fixedSize = 0, upload = 0, input = 0, last;
for (const { kind, from, to, at, bytes, length, pipeline, resources, count } of first.actions) {
  if (kind === 'write') {
    const before = settings.get(to) ?? Buffer.alloc(buffers.get(to).size);
    settings.set(to, Buffer.concat([before.subarray(0, at), bytes, before.subarray(at + bytes.length)]));
  } else if (kind === 'copy' && buffers.get(from).content) {
    const [mine, other] = [firstUploads[upload], secondUploads[upload++]];
    if (mine.equals(other)) {
      steps.push(['fixed', fixedSize, numberOf(to), length]);
      fixed.push(mine);
      fixedSize += length;
    } else {
      // It depends on the question, so player.js has to come up with the same.
      if (!mine.equals(firstInputs[input]) || !other.equals(secondInputs[input])) throw new Error(`Input ${input} isn’t what player.js makes of the question.`);
      steps.push(['input', input++, numberOf(to), length]);
    }
  } else if (kind === 'copy') {
    last = { from, length }; // The last thing that's read is the answer.
    if (!(buffers.get(to).usage & MAP_READ)) steps.push(['copy', numberOf(from), numberOf(to), length]);
  } else {
    const source = pipelines.get(pipeline);
    const bindings = resources.map((_, i) => {
      const [, type] = new RegExp(`@binding\\(${i}\\)\\s*var<([^>]*)>`).exec(source);
      return type.startsWith('uniform') ? 'uniform' : type.includes('read_write') ? 'storage' : 'read-only-storage';
    }).join();
    const uses = resources.map(({ buffer, offset = 0, size }) => {
      if (buffers.get(buffer).usage & UNIFORM) return uniforms.add(settings.get(buffer).toString('base64'));
      return offset || (size && size !== buffers.get(buffer).size) ? [numberOf(buffer), offset, size] : numberOf(buffer);
    });
    steps.push(['run', programs.add(source, { code: source, bindings }), uses, ...count]);
  }
}
if (input !== firstInputs.length) throw new Error('The question isn’t used the way player.js expects.');

// Where each part of Kev is in his files, so the recording doesn't have to hold it.
const weights = [], small = [], own = [];
let near = 0;
for (const { kind, from, to, length } of loading) {
  if (kind !== 'copy' || !numbers.has(to)) continue;
  const bytes = buffers.get(from).content.subarray(0, length);
  let at = length < 64 ? -1 : data.indexOf(bytes, near);
  if (at < 0 && length >= 64) at = data.indexOf(bytes);
  if (at >= 0 && at % 4 === 0) {
    weights.push([numberOf(to), at, length]);
    near = at + length;
    continue;
  }
  at = length < 64 ? -1 : graph.indexOf(bytes);
  if (at >= 0) small.push([numberOf(to), at, length]);
  else own.push([numberOf(to), bytes.toString('base64')]);
}
const recording = { type: TYPE, size: SIZE, buffers: sizes, weights, small, own, pipelines: programs.all, multiply: programs.all.findIndex(({ code }) => code.includes('kTileN')), uniforms: uniforms.all, fixed: gzipSync(Buffer.concat(fixed), { level: 9 }).toString('base64'), steps, answer: [numberOf(last.from), last.length] };

/* ---------- Playing it back ---------- */

listening = false;
const right = TYPE === 'q4f16' ? Float32Array.from(new Uint16Array(second.answer.buffer, second.answer.byteOffset, SIZE), half) : new Float32Array(second.answer.buffer, second.answer.byteOffset, SIZE);
for (const multiply of ['library', 'rows4', 'rows8']) {
  const player = await makePlayer({ recording, graph: new Uint8Array(graph), adapter: await gpu.requestAdapter(), multiply });
  await player.load(new Uint8Array(data), 0);
  const same = await player.ask(second.ids); // Not the one that was recorded.
  const gap = Math.max(...second.ids.map((_, i) => Math.abs(same[i] - right[i])));
  console.log(`Biggest difference from the library, multiplying with ${multiply}: ${gap}`);
  if (!(gap < 0.01)) throw new Error('The recording doesn’t give the same answers.');
}
writeFileSync(new URL(`../recordings/${TYPE}.json`, import.meta.url), JSON.stringify(recording));
process.exit(0);
