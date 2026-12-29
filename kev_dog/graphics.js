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
  let key = `${idOf(layout)}`;
  for (const { binding, resource } of entries) {
    if (!resource.buffer) return null;
    key += `|${binding}:${idOf(resource.buffer)}:${resource.offset ?? 0}:${resource.size ?? ''}`;
  }
  return key;
}

export function reuseBindGroups(Device = globalThis.GPUDevice, Buffer = globalThis.GPUBuffer) {
  if (!Device) return;
  const kept = new Map(); // key -> bind group
  const users = new Map(); // buffer id -> keys that use it

  const { createBindGroup, createBuffer } = Device.prototype;
  Device.prototype.createBindGroup = function (description) {
    const key = keyOf(description);
    const found = key && kept.get(key);
    if (found) {
      counts.reused++;
      return found;
    }
    counts.made++;
    const group = createBindGroup.call(this, description);
    if (key) {
      if (kept.size >= LIMIT) {
        kept.clear();
        users.clear();
      }
      kept.set(key, group);
      for (const { resource } of description.entries) {
        const id = idOf(resource.buffer);
        if (!users.has(id)) users.set(id, new Set());
        users.get(id).add(key);
      }
    }
    return group;
  };
  Device.prototype.createBuffer = function (description) {
    counts.bufferMB += description.size / 1e6;
    return createBuffer.call(this, description);
  };

  // A bind group whose memory is gone is no use to anyone.
  const { destroy } = Buffer.prototype;
  Buffer.prototype.destroy = function () {
    const id = idOf(this);
    for (const key of users.get(id) ?? []) kept.delete(key);
    users.delete(id);
    return destroy.call(this);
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
