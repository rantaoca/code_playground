import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  NEON_BRANCH: 'production',
  NEON_DATA_API_URL: 'https://data.test',
  DATABASE_URL: 'postgresql://owner:secret@ep-x-pooler.c-11.us-east-2.aws.neon.tech/neondb',
  AWS_ENDPOINT_URL_S3: 'https://files.test',
  AWS_REGION: 'us-east-2',
  AWS_ACCESS_KEY_ID: 'id',
  AWS_SECRET_ACCESS_KEY: 'secret',
  ELEVENLABS_API_KEY: 'eleven-key',
  PIXABAY_API_KEY: 'pixabay-key',
  ANKI_ROUTINE_URL: 'https://claude.test/fire',
  ANKI_ROUTINE_TOKEN: 'routine-key',
});
const { default: server } = await import('./index.mjs');

const ID = '11111111-2222-3333-4444-555555555555';
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
let calls; // every request the server made, in order
let card;
let claude; // how Claude's routine answers

// Stands in for Neon, ElevenLabs, Pixabay, Irasutoya and Claude.
globalThis.fetch = async (address, { method = 'GET', headers = {}, body } = {}) => {
  const url = new URL(address);
  calls.push({ host: url.host, path: url.pathname, query: url.searchParams, method, headers, body });
  if (url.host === 'data.test') {
    if (headers.Authorization !== 'Bearer good') return Response.json({ message: 'bad token' }, { status: 401 });
    if (url.pathname === '/rpc/start_batch') return Response.json({ id: ID, key: 'batch-key' });
    if (method === 'PATCH') Object.assign(card, JSON.parse(body));
    return Response.json([card]);
  }
  if (url.host === 'claude.test') return claude();
  if (url.host === 'files.test' && method === 'GET') return new Response(`<Key>${ID}/a.png</Key><Key>${ID}/b.mp3</Key>`);
  if (url.host === 'pixabay.com') return Response.json({ hits: [{ tags: 'dog', webformatURL: 'https://cdn.pixabay.com/a.jpg' }] });
  return new Response(url.host.endsWith('.neon.tech') ? JSON.stringify({ rows: [['{"saved": 1}']] }) : PNG);
};
beforeEach(() => {
  calls = [];
  card = { id: ID, expression: '漬物[つけもの]', example_jpn: '漬物[つけもの]はご 飯[はん]に 合[あ]います。' };
  claude = () => Response.json({ claude_code_session_url: 'https://claude.ai/code/session_1' });
});

const ask = async (route, { pass = 'good', body, origin = 'https://rantaoca.github.io' } = {}) => {
  const [method, path] = route.split(' ');
  const res = await server.fetch(new Request(`https://server.test${path}`, {
    method,
    headers: { origin, ...(pass && { authorization: `Bearer ${pass}` }) },
    body: body === undefined || body instanceof Uint8Array ? body : JSON.stringify(body),
  }));
  return { status: res.status, headers: res.headers, body: await res.json() };
};
const hosts = () => calls.map((c) => c.host);

test('audio is made from the original Japanese, without furigana', async () => {
  const { status } = await ask('POST /audio', { body: { id: ID, part: 'sentence', voice: 'voice12345' } });
  assert.equal(status, 200);
  const sent = JSON.parse(calls.find((c) => c.host === 'api.elevenlabs.io').body);
  assert.equal(sent.text, '漬物はご飯に合います。');
  assert.equal(sent.language_code, 'ja');
  assert.match(card.audio_sentence_url, new RegExp(`^https://files\\.test/anki-jp-vocab/${ID}/[0-9a-f-]{36}\\.mp3$`));
});

test('signed-out visitors never reach the keys', async () => {
  const requests = [
    ['GET /setup'], ['GET /pictures?source=pixabay&q=dog'], ['POST /picture', { id: ID, url: 'https://cdn.pixabay.com/a.jpg' }],
    [`POST /upload?id=${ID}`, PNG], ['POST /audio', { id: ID, part: 'word', voice: 'voice12345' }], ['POST /delete', { id: ID }], ['POST /claude', {}],
  ];
  for (const pass of [null, 'bad']) {
    for (const [route, body] of requests) {
      calls = [];
      assert.equal((await ask(route, { pass, body })).status, 401, route);
      assert.ok(hosts().every((h) => h === 'data.test'), `${route} reached ${hosts()}`);
    }
  }
});

test('pictures come only from the two picture sites', async () => {
  for (const url of ['https://evil.test/a.png', 'http://cdn.pixabay.com/a.png', 'https://cdn.pixabay.com.evil.test/a.png', 'https://cdn.pixabay.com:8443/a.png', 'file:///etc/passwd', '']) {
    assert.equal((await ask('POST /picture', { body: { id: ID, url } })).status, 400, url);
  }
  assert.ok(hosts().every((h) => h === 'data.test'));
  assert.equal((await ask('POST /picture', { body: { id: ID, url: 'https://1.bp.blogspot.com/x/s800/a.png' } })).status, 200);
  assert.match(card.image_url, /\.png$/);
});

test('uploads must really be pictures', async () => {
  const bad = await ask(`POST /upload?id=${ID}`, { body: new TextEncoder().encode('<script>alert(1)</script>') });
  assert.equal(bad.status, 400);
  assert.ok(!hosts().includes('files.test'));
  assert.equal((await ask(`POST /upload?id=${ID}`, { body: new Uint8Array(PNG) })).status, 200);
});

test('Pixabay searches are kept for a day', async () => {
  await ask('GET /pictures?source=pixabay&q=cat');
  await ask('GET /pictures?source=pixabay&q=cat');
  assert.equal(hosts().filter((h) => h === 'pixabay.com').length, 1);
});

test('deleting a card deletes its files first', async () => {
  await ask('POST /delete', { body: { id: ID } });
  assert.deepEqual(calls.filter((c) => c.method === 'DELETE').map((c) => c.path), [`/anki-jp-vocab/${ID}/a.png`, `/anki-jp-vocab/${ID}/b.mp3`, '/cards']);
});

test('Claude gets the batch key and nothing else', async () => {
  assert.equal((await ask('POST /claude', { body: {} })).status, 200);
  const fired = calls.find((c) => c.host === 'claude.test');
  assert.equal(fired.headers.Authorization, 'Bearer routine-key');
  assert.deepEqual(JSON.parse(JSON.parse(fired.body).text), { database: 'live', key: 'batch-key' });
});

test('if Claude does not start, the batch ends and the cards go back', async () => {
  for (const fail of [() => new Response('no', { status: 500 }), () => new Response('{}', { status: 429 }), () => { throw new TypeError('offline'); }]) {
    calls = [];
    claude = fail;
    const { status, body } = await ask('POST /claude', { body: { words: '傘' } });
    assert.ok(status >= 400 && body.message.includes('Claude'));
    assert.equal(calls.at(-1).method, 'DELETE');
    assert.equal(calls.at(-1).path, '/batches');
    assert.equal(calls.at(-1).query.get('select'), 'id'); // Neon refuses the request if it asks for the key hash.
  }
});

test("Claude's reply is saved with its key, and a malformed one is refused", async () => {
  assert.deepEqual((await ask('POST /batch', { pass: 'k1', body: { cards: [] } })).body, { saved: 1 });
  assert.equal(calls[0].host, 'api.c-11.us-east-2.aws.neon.tech');
  assert.deepEqual(JSON.parse(calls[0].body).params, ['k1', '[]']);
  assert.equal((await ask('POST /batch', { pass: 'k1', body: { card: [] } })).status, 400);
  assert.equal((await ask('POST /batch', { pass: null, body: { cards: [] } })).status, 401);
  assert.equal(calls.length, 1);
});

test('only the live site may call the live server from a browser', async () => {
  const allowed = async (origin) => (await ask('GET /setup', { origin })).headers.get('access-control-allow-origin');
  assert.equal(await allowed('https://rantaoca.github.io'), 'https://rantaoca.github.io');
  assert.equal(await allowed('https://evil.example.com'), null);
  assert.equal(await allowed('http://localhost:8080'), null);
});

test('no answer contains a key', async () => {
  for (const route of ['GET /setup', 'GET /pictures?source=pixabay&q=x', 'GET /nothing']) {
    assert.doesNotMatch(JSON.stringify((await ask(route)).body), /eleven-key|pixabay-key|routine-key|secret/);
  }
});
