import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reuseGraphics, sameSize } from './graphics.js';

const STORAGE = 128, UNIFORM = 64, MAP_READ = 1;
let real = [];
class Queue {
  writeBuffer(buffer, offset, bytes) { buffer.bytes = [...bytes]; }
}
class Buffer {
  destroy() { this.gone = true; }
}
class Device {
  queue = new Queue();
  createBindGroup({ entries }) { return { entries }; }
  createBuffer(description) { return real[real.push(Object.assign(new Buffer(), description)) - 1]; }
}
reuseGraphics(Device, Buffer, Queue);
const device = new Device(), layout = {};
const memory = (size = 8) => device.createBuffer({ size, usage: STORAGE });
const settings = (...bytes) => {
  const buffer = device.createBuffer({ size: 4, usage: UNIFORM });
  device.queue.writeBuffer(buffer, 0, new Uint8Array(bytes));
  return buffer;
};
const group = (l, ...entries) => device.createBindGroup({ layout: l, entries: entries.map((resource, binding) => ({ binding, resource })) });

test('reuses a bind group only when everything is the same', () => {
  const a = memory(), b = memory();
  const first = group(layout, { buffer: a }, { buffer: b });
  assert.equal(group(layout, { buffer: a }, { buffer: b }), first);
  for (const other of [group(layout, { buffer: b }, { buffer: a }), group({}, { buffer: a }, { buffer: b }), group(layout, { buffer: a, offset: 4 }, { buffer: b }), group(layout, { buffer: a, size: 4 }, { buffer: b })]) assert.notEqual(other, first);
});

test('the same settings get the same bind group, and different ones never do', () => {
  const a = memory();
  const one = settings(1, 2, 3, 4), same = settings(1, 2, 3, 4), two = settings(1, 2, 3, 5);
  const first = group(layout, { buffer: a }, { buffer: one });
  assert.equal(group(layout, { buffer: a }, { buffer: same }), first);
  assert.notEqual(group(layout, { buffer: a }, { buffer: two }), first);
  assert.deepEqual(first.entries[1].resource.buffer.bytes, [1, 2, 3, 4]);
  device.queue.writeBuffer(one, 0, new Uint8Array([9, 9, 9, 9])); // Later steps write over the same buffer.
  assert.deepEqual(group(layout, { buffer: a }, { buffer: one }).entries[1].resource.buffer.bytes, [9, 9, 9, 9]);
  assert.deepEqual(first.entries[1].resource.buffer.bytes, [1, 2, 3, 4]);
});

test('every question gets the same memory in the same order, however it was given back', () => {
  const question = (giveBack) => {
    const used = [memory(100), memory(100), memory(200), memory(100)];
    giveBack(used).forEach((buffer) => buffer.destroy());
    return used;
  };
  const first = question((used) => used);
  const made = real.length;
  assert.deepEqual(question((used) => used.toReversed()).map((b) => first.indexOf(b)), [0, 1, 2, 3]);
  assert.deepEqual(question((used) => [used[2], used[0], used[3], used[1]]).map((b) => first.indexOf(b)), [0, 1, 2, 3]);
  assert.equal(real.length, made);
});

test('memory the page can read is really deleted', () => {
  const buffer = device.createBuffer({ size: 8, usage: MAP_READ });
  buffer.destroy();
  assert.ok(buffer.gone);
  assert.notEqual(device.createBuffer({ size: 8, usage: MAP_READ }), buffer);
});

test('fills questions up to one size', async () => {
  class Tensor { constructor(type, data, dims) { Object.assign(this, { type, data, dims }); } }
  const model = sameSize((inputs) => inputs, Tensor);
  const ask = (n) => model({ input_ids: new Tensor('int64', BigInt64Array.from({ length: n }, () => 7n), [1, n]), attention_mask: new Tensor('int64', BigInt64Array.from({ length: n }, () => 1n), [1, n]) });
  const { input_ids, attention_mask } = ask(130);
  assert.deepEqual([input_ids.dims, attention_mask.dims], [[1, 192], [1, 192]]);
  assert.equal(attention_mask.data.reduce((a, b) => a + b), 130n);
  assert.equal(input_ids.data[130], 151643n);
  assert.deepEqual([ask(192), ask(193)].map((i) => i.input_ids.dims[1]), [192, 256]);
});
