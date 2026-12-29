/* Keeps Safari's memory steady. The library makes about 1,300 bind groups (lists of the memory that one step uses) for
   each question. A page can't delete them, and Safari frees them so rarely that an iPhone closes the page after 11 to
   22 questions. So they're reused. See https://github.com/microsoft/onnxruntime/issues/33750. */

const LIMIT = 8000; // Far more than one question needs.
export const counts = { made: 0, reused: 0, bufferMB: 0 };

const ids = new WeakMap();
let lastId = 0;
function idOf(thing) {
  if (!ids.has(thing)) ids.set(thing, ++lastId);
  return ids.get(thing);
}

// The same layout and the same memory make the same bind group.
export function keyOf({ layout, entries }) {
  return entries.reduce((key, { binding, resource: { buffer, offset = 0, size = '' } }) => `${key}|${binding}:${idOf(buffer)}:${offset}:${size}`, `${idOf(layout)}`);
}

const MAP_READ = 1, MAP_WRITE = 2, COPY_DST = 8, UNIFORM = 64; // From GPUBufferUsage.

// The library asks for its memory in the same order for each question, so handing it out in a fixed order gives every
// step the same memory as last time. Needs the library's memory setting `lazyRelease`, or it does its own shuffling.
export function reuseGraphics(Device = globalThis.GPUDevice, Buffer = globalThis.GPUBuffer, Queue = globalThis.GPUQueue) {
  if (!Device) return;
  const { createBindGroup, createBuffer } = Device.prototype, { destroy } = Buffer.prototype, { writeBuffer } = Queue.prototype;

  // Memory the library is done with waits here, to be used again.
  const free = new Map(); // size and usage -> buffers, in the order they were first made
  const kinds = new WeakMap();
  Device.prototype.createBuffer = function (description) {
    const { size, usage, mappedAtCreation } = description;
    const kind = `${size}/${usage}`;
    const waiting = !mappedAtCreation && free.get(kind);
    if (waiting?.length) return waiting.shift();
    counts.bufferMB += size / 1e6;
    const buffer = createBuffer.call(this, description);
    idOf(buffer);
    if (!mappedAtCreation && !(usage & (MAP_READ | MAP_WRITE))) kinds.set(buffer, kind);
    return buffer;
  };
  Buffer.prototype.destroy = function () {
    const kind = kinds.get(this);
    if (!kind) return destroy.call(this);
    if (!free.has(kind)) free.set(kind, []);
    const waiting = free.get(kind);
    if (waiting.includes(this)) return;
    const at = waiting.findIndex((other) => idOf(other) > idOf(this));
    waiting.splice(at < 0 ? waiting.length : at, 0, this);
  };

  // Uniforms are small settings for a step. The same settings always get the same buffer, whichever one was written to.
  const written = new WeakMap(); // buffer -> its bytes
  const settings = new Map(); // bytes -> buffer
  Queue.prototype.writeBuffer = function (buffer, offset, data, from = 0, count) {
    if (!(buffer.usage & UNIFORM)) return writeBuffer.apply(this, arguments);
    const step = ArrayBuffer.isView(data) ? data.BYTES_PER_ELEMENT ?? 1 : 1;
    const start = (data.byteOffset ?? 0) + from * step;
    const length = count === undefined ? data.byteLength - from * step : count * step;
    if (!written.has(buffer)) written.set(buffer, new Uint8Array(buffer.size));
    written.get(buffer).set(new Uint8Array(data.buffer ?? data, start, length), offset);
  };
  function settled(device, resource) {
    const bytes = written.get(resource.buffer);
    if (!bytes) return resource;
    const key = String.fromCharCode(...bytes);
    if (!settings.has(key)) {
      const buffer = createBuffer.call(device, { size: bytes.length, usage: UNIFORM | COPY_DST });
      writeBuffer.call(device.queue, buffer, 0, bytes);
      settings.set(key, buffer);
    }
    return { ...resource, buffer: settings.get(key) };
  }

  const kept = new Map(); // key -> bind group
  Device.prototype.createBindGroup = function (description) {
    const entries = description.entries.map((entry) => ({ ...entry, resource: settled(this, entry.resource) }));
    const key = keyOf({ layout: description.layout, entries });
    if (kept.has(key)) {
      counts.reused++;
      return kept.get(key);
    }
    counts.made++;
    if (kept.size >= LIMIT) {
      kept.clear();
      settings.clear();
    }
    const group = createBindGroup.call(this, { ...description, entries });
    kept.set(key, group);
    return group;
  };
}

// Safari cleans up when a page asks for a lot of memory. This asks for some and drops it, so it's only a nudge.
export function nudgeCleanup() {
  for (let i = 0; i < 16; i++) new ArrayBuffer(16e6);
}

const SIZES = 64, SMALLEST = 192;
const PAD = 151643n; // The model's own padding token.

// Fills every question up to the same size, so the library uses the same memory each time. It doesn't change the answers.
export function sameSize(model, Tensor) {
  const padded = (inputs) => {
    const length = inputs.input_ids.dims[1];
    const size = Math.max(SMALLEST, Math.ceil(length / SIZES) * SIZES);
    const fill = ({ data }, value) =>
      new Tensor('int64', BigInt64Array.from({ length: size }, (_, i) => (i < length ? data[i] : value)), [1, size]);
    return model({ input_ids: fill(inputs.input_ids, PAD), attention_mask: fill(inputs.attention_mask, 0n) });
  };
  padded.dispose = () => model.dispose();
  return padded;
}
