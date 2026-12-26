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
let opened; // what a key opens in the database, or null for a wrong key
let broken; // a host that's down
let big; // extra bytes in each small picture

// Stands in for Neon, ElevenLabs, Pixabay, Irasutoya and Claude.
globalThis.fetch = async (address, { method = 'GET', headers = {}, body } = {}) => {
  const url = new URL(address);
  calls.push({ host: url.host, path: url.pathname, query: url.searchParams, method, headers, body });
  if (url.host === broken) return Response.json({ detail: { message: 'quota exceeded' } }, { status: 401 });
  if (url.host === 'data.test') {
    if (headers.Authorization !== 'Bearer good') return Response.json({ message: 'bad token' }, { status: 401 });
    if (url.pathname === '/rpc/start_batch') return Response.json({ id: ID, key: 'batch-key' });
    if (method === 'PATCH') Object.assign(card, JSON.parse(body));
    return Response.json([card]);
  }
  if (url.host === 'claude.test') return claude();
  if (url.host === 'files.test' && method === 'GET') return new Response(`<Key>${ID}/a.png</Key><Key>${ID}/b.mp3</Key>`);
  if (url.host === 'pixabay.com') return Response.json({ hits: [1, 2, 3, 4, 5].map((n) => ({ tags: `dog ${n}`, previewURL: `https://cdn.pixabay.com/small${n}.jpg`, webformatURL: `https://cdn.pixabay.com/a${n}.jpg` })) });
  if (url.host === 'cdn.jsdelivr.net') return new Response(null, { status: url.pathname.endsWith('/2602.svg') ? 200 : 404 });
  if (url.host === 'cdn.pixabay.com' && url.pathname.startsWith('/small')) return new Response(Buffer.concat([PNG, Buffer.alloc(big)]));
  if (url.pathname === '/v1/voices') return Response.json({ voices: [{ voice_id: 'standard12', name: 'A' }, { voice_id: 'library123', name: 'B' }] });
  if (url.host.endsWith('.neon.tech')) {
    const { query } = JSON.parse(body);
    if (/save_/.test(query) && broken === 'save') return Response.json({ message: 'no' }, { status: 400 });
    return Response.json({ rows: [[opened && JSON.stringify(/save_/.test(query) ? { saved: 1 } : opened)]] });
  }
  return new Response(PNG);
};
beforeEach(() => {
  calls = [];
  card = { id: ID, expression: '漬物[つけもの]', example_jpn: '漬物[つけもの]はご 飯[はん]に 合[あ]います。' };
  opened = { words: null, voice: null, cards: [] };
  broken = null;
  big = 0;
  claude = () => Response.json({ claude_code_session_url: 'https://claude.ai/code/session_1' });
});

const ask = async (route, { pass = 'good', key, body, origin = 'https://rantaoca.github.io' } = {}) => {
  const [method, path] = route.split(' ');
  const res = await server.fetch(new Request(`https://server.test${path}`, {
    method,
    headers: { origin, ...(pass && { authorization: `Bearer ${pass}` }), ...(key && { 'x-api-key': key }) },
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

const KEY = 'anki_1';
const BATCH = 'b'.repeat(64);
const made = { expression: '傘[かさ]', meaning: 'umbrella', exampleJpn: '傘[かさ]を持[も]つ。', example: 'I take an umbrella.' };
const old = { ...made, id: ID, status: 'needs_edit', note: 'Too hard', image: 'https://files.test/old.png', audioWord: null, audioSentence: 'https://files.test/old.mp3' };
const saved = () => {
  const { query, params } = JSON.parse(calls.find((c) => /save_/.test(c.body)).body);
  return { query, key: params[0], added: JSON.parse(params[1]), changed: JSON.parse(params[2]) };
};
const read = () => calls.filter((c) => c.path.startsWith('/v1/text-to-speech/')).map((c) => [c.path.split('/').at(-1), JSON.parse(c.body).text]);

test("a new card gets its picture and both recordings, in the chosen voice or the first one", async () => {
  const { body } = await ask('POST /cards', { pass: null, key: KEY, body: { cards: [{ ...made, picture: 'https://cdn.pixabay.com/a.jpg' }] } });
  assert.deepEqual(body, { saved: 1, problems: [] });
  assert.deepEqual(read(), [['standard12', '傘'], ['standard12', '傘を持つ。']]);
  const { query, key, added: [card], changed } = saved();
  assert.match(query, /save_cards/);
  assert.equal(key, KEY);
  assert.deepEqual(changed, []);
  assert.equal(card.exampleJpn, '傘[かさ]を 持[も]つ。'); // tidied
  const file = (type) => new RegExp(`^https://files\\.test/anki-jp-vocab/${card.id}/[0-9a-f-]{36}\\.${type}$`);
  assert.match(card.image, file('png'));
  assert.match(card.audioWord, file('mp3'));
  assert.match(card.audioSentence, file('mp3'));

  calls = [];
  opened.voice = 'chosen1234';
  await ask('POST /cards', { pass: null, key: KEY, body: { cards: [{ ...made, picture: `data:image/png;base64,${PNG.toString('base64')}` }] } });
  assert.deepEqual(read().map(([voice]) => voice), ['chosen1234', 'chosen1234']);
  assert.match(saved().added[0].image, /\.png$/);
});

test('a fixed card gets a new recording only where one went out of date', async () => {
  opened.cards = [old];
  const send = async (change) => {
    calls = [];
    assert.equal((await ask('POST /batch', { pass: BATCH, body: { cards: [{ id: ID, ...change }] } })).status, 200);
    return saved().changed[0];
  };
  let card = await send({ expression: '雨傘[あまがさ]', exampleJpn: '傘[かさ]を 買[か]う。' });
  assert.deepEqual(read().map(([, text]) => text), ['傘を買う。']); // The word's recording was removed, so it stays away.
  assert.equal(card.audioWord, null);
  assert.notEqual(card.audioSentence, old.audioSentence);
  assert.equal(card.meaning, 'umbrella');
  assert.equal(card.image, old.image);

  card = await send({ meaning: 'an umbrella' });
  assert.deepEqual(read(), []);
  assert.equal(card.audioSentence, old.audioSentence);

  await send({ record: ['word'] });
  assert.deepEqual(read().map(([, text]) => text), ['傘']);
});

test('a card is still saved when its picture or recordings fail', async () => {
  broken = 'api.elevenlabs.io';
  opened.voice = 'chosen1234';
  const { body } = await ask('POST /cards', { pass: null, key: KEY, body: { cards: [{ ...made, picture: 'https://evil.test/a.png' }] } });
  assert.equal(body.saved, 1);
  assert.equal(body.problems.length, 3);
  assert.ok(!hosts().includes('evil.test'));
  assert.equal(saved().added[0].audioWord, undefined);
});

test('files are deleted again if the cards could not be saved', async () => {
  broken = 'save';
  assert.equal((await ask('POST /cards', { pass: null, key: KEY, body: { cards: [made] } })).status, 400);
  const files = (method) => calls.filter((c) => c.host === 'files.test' && c.method === method).map((c) => c.path).sort();
  assert.equal(files('PUT').length, 2);
  assert.deepEqual(files('DELETE'), files('PUT'));
});

test('a wrong key or a malformed card costs nothing', async () => {
  const refuse = async (status, route, options) => {
    calls = [];
    assert.equal((await ask(route, options)).status, status, route);
    assert.ok(hosts().every((h) => h === 'data.test' || h.endsWith('.neon.tech')), `${route} reached ${hosts()}`);
    assert.ok(!calls.some((c) => /save_/.test(c.body)));
  };
  const [cards, look] = [{ cards: [made] }, 'GET /picture?url=https://cdn.pixabay.com/a.jpg'];
  await refuse(400, 'POST /cards', { pass: null, key: KEY, body: { cards: [made, { ...made, meaning: ' ' }] } });
  await refuse(400, 'POST /cards', { pass: null, key: KEY, body: { cards: [{ ...made, example: 'x'.repeat(1001) }] } });
  await refuse(400, 'POST /cards', { pass: null, key: KEY, body: { card: made } });
  opened.cards = [old];
  await refuse(400, 'POST /batch', { pass: BATCH, body: cards }); // a fix without its id
  opened = null;
  for (const route of ['GET /cards', 'GET /pictures?source=pixabay&q=dog', look]) await refuse(401, route, { pass: null, key: 'wrong' });
  await refuse(401, 'POST /cards', { pass: null, key: 'wrong', body: cards });
  for (const route of ['GET /batch', 'GET /pictures?source=pixabay&q=dog', look]) await refuse(404, route, { pass: BATCH });
  await refuse(404, 'POST /batch', { pass: BATCH, body: cards });
  await refuse(401, look, { pass: 'bad' });
  await refuse(401, 'GET /cards', { pass: null });
});

test("a person's key can't act as their sign-in", async () => {
  for (const [route, body] of [['GET /setup'], ['POST /delete', { id: ID }], ['POST /claude', {}], ['POST /audio', { id: ID, part: 'word', voice: 'voice12345' }]]) {
    calls = [];
    assert.equal((await ask(route, { pass: null, key: KEY, body })).status, 401, route);
    assert.equal(calls.length, 0);
  }
});

test('Claude can look at a picture before choosing it', async () => {
  const res = await server.fetch(new Request('https://server.test/picture?url=https://cdn.pixabay.com/a.jpg', { headers: { 'x-api-key': KEY } }));
  assert.equal(res.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), PNG);
});

test('an emoji can be the picture', async () => {
  const { body } = await ask('POST /cards', { pass: null, key: KEY, body: { cards: [{ ...made, picture: '☂️', record: [] }, { ...made, picture: 'umbrella', record: [] }] } });
  assert.equal(body.problems.length, 1);
  assert.match(saved().added[0].image, /^https:\/\/cdn\.jsdelivr\.net\/.*\/2602\.svg$/);
  assert.equal(saved().added[1].image, undefined);
  assert.ok(!hosts().includes('files.test'));
});

const chat = async (method, params, options = { pass: KEY }) => {
  calls = [];
  return (await ask('POST /mcp', { ...options, origin: '', body: { jsonrpc: '2.0', id: 7, method, params } })).body;
};
const tool = async (name, args) => (await chat('tools/call', { name, arguments: args })).result;

test('a chat can find out what the connector does, with the key sent either way', async () => {
  const { id, result } = await chat('initialize', { protocolVersion: '2025-06-18' });
  assert.equal(id, 7);
  assert.equal(result.protocolVersion, '2025-06-18');
  assert.equal((await chat('initialize', { protocolVersion: '1999-01-01' })).result.protocolVersion, '2025-11-25');
  const { tools } = (await chat('tools/list', {}, { pass: null, key: KEY })).result;
  assert.ok(tools.every((t) => t.title && t.description && 'readOnlyHint' in t.annotations));
  assert.equal((await chat('nonsense')).error.code, -32601);
  assert.equal((await chat('tools/call', { name: 'nonsense' })).error.code, -32602);
  assert.equal((await ask('GET /mcp', { pass: KEY })).status, 405);
  const note = new Request('https://server.test/mcp', { method: 'POST', headers: { 'x-api-key': KEY }, body: '{"jsonrpc":"2.0","method":"notifications/initialized"}' });
  assert.equal((await server.fetch(note)).status, 202);
});

test('the connector needs a working key', async () => {
  opened = null;
  for (const options of [{ pass: null }, { pass: KEY }, { pass: 'good' }]) {
    const { status } = await ask('POST /mcp', { ...options, body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } });
    assert.equal(status, 401);
  }
});

test('a chat sees small pictures with their full addresses, and no more than fit', async () => {
  let { content } = await tool('find_pictures', { source: 'pixabay', search: 'puppy' });
  assert.deepEqual(content.map((c) => c.type), Array(4).fill(['text', 'image']).flat());
  assert.equal(content[0].text, 'dog 1\nhttps://cdn.pixabay.com/a1.jpg');
  assert.deepEqual([content[1].mimeType, content[1].data], ['image/png', PNG.toString('base64')]);
  ({ content } = await tool('find_pictures', { source: 'pixabay', search: 'puppy', skip: 4 }));
  assert.equal(content[0].text, 'dog 5\nhttps://cdn.pixabay.com/a5.jpg');
  big = 40e3;
  ({ content } = await tool('find_pictures', { source: 'pixabay', search: 'puppy' }));
  assert.equal(content.length, 4);
  assert.ok(JSON.stringify(content).length < 150e3);
  assert.match((await tool('find_pictures', { source: 'nowhere', search: 'x' })).content[0].text, /Search for something/);
});

test('a chat adds and changes cards, and hears what went wrong', async () => {
  opened.cards = [old];
  assert.deepEqual(JSON.parse((await tool('list_waiting_cards')).content[0].text), { cards: [old] });
  assert.deepEqual(JSON.parse((await tool('add_cards', { cards: [{ ...made, id: ID }] })).content[0].text), { saved: 1, problems: [] });
  assert.equal(saved().changed.length, 0); // Adding never changes a card.
  await tool('change_cards', { cards: [{ id: ID, meaning: 'an umbrella' }] });
  assert.equal(saved().changed[0].meaning, 'an umbrella');
  for (const [name, args] of [['change_cards', { cards: [made] }], ['add_cards', { cards: [{ expression: '傘' }] }], ['add_cards', {}]]) {
    const { isError, content } = await tool(name, args);
    assert.ok(isError && content[0].text, name);
    assert.ok(!calls.some((c) => /save_/.test(c.body)));
  }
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
