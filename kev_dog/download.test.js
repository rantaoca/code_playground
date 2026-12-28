import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeFetch } from './download.js';

const FILE = Uint8Array.from({ length: 20_000_123 }, (_, i) => i % 251);
const URL_ = 'https://huggingface.co/a/b/resolve/main/model.onnx_data';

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
  return { asked, get: makeFetch({ realFetch, openStore: async () => store, pause: async () => {} }) };
}
const whole = async (answer) => Buffer.from(await answer.arrayBuffer()).equals(Buffer.from(FILE));

test('puts the pieces together, and keeps them', async () => {
  const { asked, get } = setup();
  const answer = await get(URL_);
  assert.equal(answer.headers.get('content-length'), String(FILE.length));
  assert.ok(await whole(answer));
  assert.deepEqual(asked, [0, 1, 2]);
  assert.ok(await whole(await get(URL_)));
  assert.equal(asked.length, 3);
});

test('tries a piece again after a dropped connection', async () => {
  const { asked, get } = setup((piece, count) => piece === 1 && count < 4);
  assert.ok(await whole(await get(URL_)));
  assert.deepEqual(asked, [0, 1, 1, 1, 2]);
});

test('gives up with the place it stopped, then carries on from there', async () => {
  let offline = true;
  const { asked, get } = setup((piece) => offline && piece === 1);
  await assert.rejects(async () => whole(await get(URL_)), /model.onnx_data stopped at 8 MB: Load failed/);
  offline = false;
  asked.length = 0;
  assert.ok(await whole(await get(URL_)));
  assert.deepEqual(asked, [1, 2]);
});

test('leaves missing files and other sites alone', async () => {
  const get = makeFetch({ realFetch: async () => new Response('no', { status: 404 }), openStore: async () => { throw new Error('private'); } });
  assert.equal((await get(URL_)).status, 404);
  assert.equal((await get('https://cdn.jsdelivr.net/x.wasm')).status, 404);
});
