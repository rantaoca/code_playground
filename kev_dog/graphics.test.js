import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reuseBindGroups, sameSize } from './graphics.js';

class Device {
  createBindGroup() { return {}; }
  createBuffer() { return new Buffer(); }
}
class Buffer {
  destroy() { this.gone = true; }
}
reuseBindGroups(Device, Buffer);
const device = new Device();
const buffer = () => device.createBuffer({ size: 8 });
const group = (layout, ...entries) =>
  device.createBindGroup({ layout, entries: entries.map((resource, binding) => ({ binding, resource })) });

test('reuses a bind group only when everything is the same', () => {
  const layout = {}, a = buffer(), b = buffer();
  const first = group(layout, { buffer: a }, { buffer: b });
  assert.equal(group(layout, { buffer: a }, { buffer: b }), first);
  assert.notEqual(group(layout, { buffer: b }, { buffer: a }), first);
  assert.notEqual(group({}, { buffer: a }, { buffer: b }), first);
  assert.notEqual(group(layout, { buffer: a, offset: 4 }, { buffer: b }), first);
  assert.notEqual(group(layout, { buffer: a, size: 4 }, { buffer: b }), first);
});

test('forgets a bind group when its memory is deleted', () => {
  const layout = {}, a = buffer(), b = buffer();
  const first = group(layout, { buffer: a }), other = group(layout, { buffer: b });
  a.destroy();
  assert.ok(a.gone);
  assert.notEqual(group(layout, { buffer: a }), first);
  assert.equal(group(layout, { buffer: b }), other);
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
