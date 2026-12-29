import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDownloader } from './download.js';

const FILE = Uint8Array.from({ length: 20_000_123 }, (_, i) => i % 251);
const PATH = 'onnx/model.onnx_data';

function setup(fail = () => false) {
  const kept = new Map(), asked = [];
  const store = { match: async (k) => kept.get(k)?.clone(), put: async (k, r) => void kept.set(k, r) };
  const realFetch = async (url, { headers }) => {
    const [from, to] = headers.Range.match(/\d+/g).map(Number);
    asked.push(from / 8e6);
    if (fail(from / 8e6, asked.length)) throw new TypeError('Load failed');
    const bytes = FILE.slice(from, to + 1);
    return new Response(bytes, { status: 206, headers: { 'content-range': `bytes ${from}-${from + bytes.length - 1}/${FILE.length}` } });
  };
  const { getWeights } = makeDownloader({ realFetch, openStore: async () => store, pause: async () => {} });
  async function get(path, onProgress) {
    const all = new Uint8Array(FILE.length);
    await getWeights(path, async (bytes, at) => all.set(bytes, at), onProgress);
    return all;
  }
  return { asked, get };
}
const whole = (bytes) => Buffer.from(bytes).equals(Buffer.from(FILE));

test('puts the pieces together, and keeps them', async () => {
  const { asked, get } = setup();
  const steps = [];
  assert.ok(whole(await get(PATH, (loaded, total) => steps.push(loaded / total))));
  assert.equal(steps.at(-1), 1);
  assert.deepEqual(asked, [0, 1, 2]);
  assert.ok(await whole(await get(PATH)));
  assert.equal(asked.length, 3);
});

test('tries a piece again after a dropped connection', async () => {
  const { asked, get } = setup((piece, count) => piece === 1 && count < 4);
  assert.ok(await whole(await get(PATH)));
  assert.deepEqual(asked, [0, 1, 1, 1, 2]);
});

test('gives up with the place it stopped, then carries on from there', async () => {
  let offline = true;
  const { asked, get } = setup((piece) => offline && piece === 1);
  await assert.rejects(async () => whole(await get(PATH)), /model.onnx_data stopped at 8 MB: Load failed/);
  offline = false;
  asked.length = 0;
  assert.ok(await whole(await get(PATH)));
  assert.deepEqual(asked, [1, 2]);
});

test('small files are kept, and missing files and other sites are left alone', async () => {
  const { fetchKept } = makeDownloader({ realFetch: async () => new Response('no', { status: 404 }), openStore: async () => { throw new Error('private'); } });
  assert.equal((await fetchKept('https://huggingface.co/a/b/resolve/main/x.json')).status, 404);
  assert.equal((await fetchKept('https://cdn.jsdelivr.net/x.wasm')).status, 404);
  const small = makeDownloader({ realFetch: async () => new Response('{"a":1}', { status: 206, headers: { 'content-range': 'bytes 0-6/7' } }), openStore: async () => { throw new Error('private'); } });
  const answer = await small.fetchKept('https://huggingface.co/a/b/resolve/main/x.json');
  assert.equal(answer.headers.get('content-length'), '7');
  assert.deepEqual(await answer.json(), { a: 1 });
});
