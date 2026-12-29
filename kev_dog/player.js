/* Runs Kev from a recording of what the AI library asks the graphics chip to do (see record/). The library itself isn't
   loaded: Safari spends over 2 GB on optimizing its code, and an iPhone closes the page for that. */

const { MAP_READ, COPY_SRC, COPY_DST, UNIFORM, STORAGE } = globalThis.GPUBufferUsage ?? {};
const STEP = 256; // Where a group of settings may start.
const PARTS = 8; // The work is handed over in parts, so no single one takes long.
const PAD = 151643, QUESTION = 151660, DECIDE = 151661; // Words with a special meaning to Kev.

const bytesOf = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

// The parts of the recording that depend on the question. Kev reads it from the state, up to the question marker, and
// the question after it.
export function inputsFor(ids, size) {
  const words = BigInt64Array.from({ length: size }, (_, i) => BigInt(ids[i] ?? PAD));
  const question = ids.indexOf(QUESTION);
  const flags = (test) => Uint8Array.from({ length: size }, (_, i) => test(i));
  const pairs = (test) => Uint8Array.from({ length: size * size }, (_, i) => test(Math.floor(i / size), i % size));
  return [
    flags((i) => i === question),
    pairs((i, j) => (i < question) === (j < question)),
    flags((i) => i < question),
    new Uint8Array(words.buffer),
    pairs((i, j) => i >= question || j < question),
    flags((i) => ids[i] === DECIDE),
  ];
}

export const half = (h) => {
  const sign = h >> 15 ? -1 : 1, exponent = (h >> 10) & 31, rest = h & 1023;
  if (exponent === 31) return rest ? NaN : sign * Infinity;
  return sign * (exponent ? 2 ** (exponent - 15) * (1 + rest / 1024) : 2 ** -24 * rest);
};

// `graph` is the file that describes Kev. It also holds a few small parts of him. The rest is given to `load`.
export async function makePlayer({ recording, graph, adapter, log = () => {} }) {
  const { size, buffers, pipelines, uniforms, steps } = recording;
  const biggest = Math.max(...buffers);
  const device = await adapter.requestDevice({
    requiredFeatures: recording.type === 'q4f16' ? ['shader-f16'] : [],
    requiredLimits: { maxBufferSize: Math.max(biggest, 268435456), maxStorageBufferBindingSize: Math.max(biggest, 134217728), maxStorageBuffersPerShaderStage: Math.max(8, ...pipelines.map(({ bindings }) => bindings.match(/storage/g).length)), maxComputeInvocationsPerWorkgroup: adapter.limits.maxComputeInvocationsPerWorkgroup, maxComputeWorkgroupSizeX: adapter.limits.maxComputeWorkgroupSizeX, maxComputeWorkgroupStorageSize: adapter.limits.maxComputeWorkgroupStorageSize },
  });
  let broken;
  device.lost.then(({ message }) => { broken = new Error(`the graphics chip stopped: ${message}`); });
  device.addEventListener('uncapturederror', ({ error }) => { broken ??= error; });
  const { queue } = device;
  const make = (bytes, usage) => device.createBuffer({ size: Math.ceil(bytes / 16) * 16, usage });
  const store = buffers.map((bytes) => make(bytes, STORAGE | COPY_SRC | COPY_DST));

  // Takes a piece of Kev's data that starts at `start`, and waits until the chip has it. So there's never a second copy.
  async function load(bytes, start) {
    for (const [buffer, at, length] of recording.weights) {
      const from = Math.max(at, start), to = Math.min(at + length, start + bytes.length);
      if (from < to) queue.writeBuffer(store[buffer], from - at, bytes, from - start, to - from);
    }
    await queue.onSubmittedWorkDone();
    if (broken) throw broken;
  }
  for (const [buffer, at, length] of recording.small) queue.writeBuffer(store[buffer], 0, graph, at, length);
  for (const [buffer, base64] of recording.own) queue.writeBuffer(store[buffer], 0, bytesOf(base64));

  const settings = make(uniforms.length * STEP, UNIFORM | COPY_DST);
  const settingSizes = uniforms.map((base64, i) => {
    const bytes = bytesOf(base64);
    queue.writeBuffer(settings, i * STEP, bytes);
    return bytes.length;
  });
  const fixedBytes = bytesOf(recording.fixed);
  const fixed = make(fixedBytes.length, COPY_SRC | COPY_DST);
  queue.writeBuffer(fixed, 0, fixedBytes);
  const inputs = steps.filter(([kind]) => kind === 'input').map(([, , , bytes]) => make(bytes, COPY_SRC | COPY_DST));
  const answer = make(recording.answer[1], MAP_READ | COPY_DST);

  const programs = await Promise.all(pipelines.map(async ({ code, bindings }) => {
    const layout = device.createBindGroupLayout({ entries: bindings.split(',').map((type, binding) => ({ binding, visibility: 4, buffer: { type } })) });
    const pipeline = await device.createComputePipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
      compute: { module: device.createShaderModule({ code }), entryPoint: 'main' },
    });
    return { layout, pipeline, types: bindings.split(',') };
  }));
  log(`${programs.length} programs ready`);

  // Bind groups list the memory a step uses. They're made once, and used for every question.
  const groups = new Map();
  const work = steps.map(([kind, ...rest]) => {
    if (kind !== 'run') return [kind, ...rest];
    const [program, uses, x, y, z] = rest;
    const { layout, pipeline, types } = programs[program];
    const key = `${program}/${JSON.stringify(uses)}`;
    if (!groups.has(key)) {
      groups.set(key, device.createBindGroup({ layout, entries: uses.map((use, binding) => {
        if (types[binding] === 'uniform') return { binding, resource: { buffer: settings, offset: use * STEP, size: settingSizes[use] } };
        const [buffer, offset, length] = Array.isArray(use) ? use : [use, 0, buffers[use]];
        return { binding, resource: { buffer: store[buffer], offset, size: length } };
      }) }));
    }
    return [kind, pipeline, groups.get(key), x, y, z];
  });
  if (broken) throw broken;

  // Answers with one number for each word.
  async function ask(ids) {
    if (broken) throw broken;
    if (ids.length > size) throw new Error(`that’s too long for Jeff: ${ids.length} pieces of text, and he can take ${size}`);
    inputsFor(ids, size).forEach((bytes, i) => queue.writeBuffer(inputs[i], 0, bytes));
    const perPart = Math.ceil(work.length / PARTS);
    for (let from = 0; from < work.length; from += perPart) {
      const commands = device.createCommandEncoder();
      let pass;
      const stop = () => { pass?.end(); pass = null; };
      for (const [kind, a, b, c, d, e] of work.slice(from, from + perPart)) {
        if (kind === 'run') {
          pass ??= commands.beginComputePass();
          pass.setPipeline(a);
          pass.setBindGroup(0, b);
          pass.dispatchWorkgroups(c, d, e);
          continue;
        }
        stop();
        if (kind === 'fixed') commands.copyBufferToBuffer(fixed, a, store[b], 0, c);
        if (kind === 'input') commands.copyBufferToBuffer(inputs[a], 0, store[b], 0, c);
        if (kind === 'copy') commands.copyBufferToBuffer(store[a], 0, store[b], 0, c);
      }
      stop();
      if (from + perPart >= work.length) commands.copyBufferToBuffer(store[recording.answer[0]], 0, answer, 0, recording.answer[1]);
      queue.submit([commands.finish()]);
    }
    await answer.mapAsync(1);
    const bytes = answer.getMappedRange().slice(0, recording.answer[1]);
    answer.unmap();
    if (broken) throw broken;
    return recording.type === 'q4f16' ? Float32Array.from(new Uint16Array(bytes), half) : new Float32Array(bytes);
  }
  return { load, ask };
}
