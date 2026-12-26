/*
 * Runs on Neon as the function "ankijpvocab". It holds the keys for ElevenLabs, Pixabay and Claude,
 * so they never reach the page. Three kinds of caller:
 * - The page, with the signed-in user's pass. It's handed on to Neon's Data API, which checks it and
 *   limits every request to that user's own rows.
 * - Any Claude session, with the key its person made on the page. It reaches their cards. See api.md.
 *   Claude chats use the same key through the connector. See connector.mjs.
 * - Claude's routine, with a one-time key that reaches a single batch. See routine.md.
 */
import { createHash, createHmac, randomUUID } from 'node:crypto';
import Cards from '../cards.js';
import Emoji from '../review/emoji.js';
import { connect } from './connector.mjs';

const env = process.env;
const LIVE = env.NEON_BRANCH === 'production';
const ORIGINS = LIVE ? /^https:\/\/rantaoca\.github\.io$/ : /^(https:\/\/[a-z0-9-]+\.rantaoca\.workers\.dev|http:\/\/localhost(:\d+)?)$/;
const SCHEMA = 'anki_jp_vocab';
const BUCKET = 'anki-jp-vocab';
const MAX_FILE = 8e6;
const MAX_LOOK = 105e3; // Pictures in one answer to a chat, which takes 150,000 characters.

// An error whose message is meant for the person using the page.
class Refused extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// ---------- Database ----------

// One request to Neon's Data API as the signed-in user.
async function data(pass, path, { method = 'GET', body } = {}) {
  if (!pass.startsWith('Bearer ')) throw new Refused(401, 'Sign in first.');
  const res = await fetch(`${env.NEON_DATA_API_URL}/${path}`, {
    method,
    headers: {
      Authorization: pass,
      'Accept-Profile': SCHEMA,
      'Content-Profile': SCHEMA,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: body && JSON.stringify(body),
  });
  const out = await res.json().catch(() => null);
  if (res.status === 401) throw new Refused(401, 'Sign in again.');
  if (!res.ok) throw new Refused(400, (out && out.message) || `The database answered ${res.status}.`);
  return out;
}

const signedIn = (pass) => data(pass, 'cards?select=id&limit=1');

async function readCard(pass, id) {
  if (!/^[0-9a-f-]{36}$/.test(id || '')) throw new Refused(400, 'Which card?');
  const [card] = await data(pass, `cards?id=eq.${id}`);
  if (!card) throw new Refused(404, 'That card is gone.');
  return card;
}

async function saveCard(pass, filter, change) {
  const [card] = await data(pass, `cards?${filter}`, { method: 'PATCH', body: change });
  if (!card) throw new Refused(409, 'The card changed in the meantime. Try again.');
  return card;
}

// Claude has no sign-in, so its database functions run over Neon's SQL-over-HTTP endpoint,
// the one the @neondatabase/serverless driver uses.
async function sql(call, params) {
  const host = new URL(env.DATABASE_URL).hostname.replace(/^[^.]+/, 'api');
  const res = await fetch(`https://${host}/sql`, {
    method: 'POST',
    headers: { 'Neon-Connection-String': env.DATABASE_URL, 'Neon-Raw-Text-Output': 'true', 'Neon-Array-Mode': 'true' },
    body: JSON.stringify({ query: `SELECT ${SCHEMA}.${call}`, params }),
  });
  const out = await res.json().catch(() => null);
  if (!res.ok) throw new Refused(400, (out && out.message) || `The database answered ${res.status}.`);
  const [[value]] = out.rows;
  return JSON.parse(value);
}

// ---------- Files ----------

const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const hmac = (key, value) => createHmac('sha256', key).update(value).digest();
const escape = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

// One request to Neon's file storage, signed the way S3 wants it (Signature Version 4).
async function storage(method, key, { query = {}, body = '', headers = {} } = {}) {
  const endpoint = new URL(env.AWS_ENDPOINT_URL_S3);
  const path = `/${[BUCKET, ...key.split('/')].map(escape).join('/')}`;
  const search = Object.entries(query).map(([k, v]) => `${escape(k)}=${escape(v)}`).sort().join('&');
  const now = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  const signed = { ...headers, host: endpoint.host, 'x-amz-content-sha256': sha256(body), 'x-amz-date': now };
  const names = Object.keys(signed).sort();
  const request = [method, path, search, ...names.map((n) => `${n}:${signed[n]}`), '', names.join(';'), sha256(body)].join('\n');
  const scope = `${now.slice(0, 8)}/${env.AWS_REGION}/s3/aws4_request`;
  const secret = scope.split('/').reduce(hmac, `AWS4${env.AWS_SECRET_ACCESS_KEY}`);
  const signature = hmac(secret, ['AWS4-HMAC-SHA256', now, scope, sha256(request)].join('\n')).toString('hex');
  const { host, ...sent } = signed;
  const res = await fetch(`${endpoint.origin}${path}${search && `?${search}`}`, {
    method,
    headers: {
      ...sent,
      Authorization: `AWS4-HMAC-SHA256 Credential=${env.AWS_ACCESS_KEY_ID}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}`,
    },
    body: body || undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Storage ${method} answered ${res.status}: ${text.slice(0, 300)}`);
  return text;
}

// Files are public, so AnkiMobile can fetch them. The random name keeps the link from being guessed.
async function store(cardId, bytes, { ext, type }) {
  const key = `${cardId}/${randomUUID()}.${ext}`;
  await storage('PUT', key, { body: bytes, headers: { 'content-type': type, 'cache-control': 'public, max-age=31536000, immutable' } });
  return `${env.AWS_ENDPOINT_URL_S3}/${BUCKET}/${key}`;
}

const unstore = async (address) => address.startsWith(env.AWS_ENDPOINT_URL_S3) && storage('DELETE', address.split(`/${BUCKET}/`)[1]);

async function deleteFiles(cardId) {
  const list = await storage('GET', '', { query: { 'list-type': '2', prefix: `${cardId}/` } });
  for (const [, key] of list.matchAll(/<Key>([^<]+)<\/Key>/g)) await storage('DELETE', key);
}

// What the file really is, whatever its name or type claims.
function imageKind(bytes) {
  const start = Buffer.from(bytes.subarray(0, 12)).toString('latin1');
  if (start.startsWith('\x89PNG\r\n\x1a\n')) return { ext: 'png', type: 'image/png' };
  if (start.startsWith('\xff\xd8\xff')) return { ext: 'jpg', type: 'image/jpeg' };
  if (start.startsWith('GIF8')) return { ext: 'gif', type: 'image/gif' };
  if (start.startsWith('RIFF') && start.endsWith('WEBP')) return { ext: 'webp', type: 'image/webp' };
  throw new Refused(400, "That file isn't a picture Anki can show.");
}

async function storeImage(id, bytes) {
  if (!bytes.length || bytes.length > MAX_FILE) throw new Refused(400, 'That picture is too big.');
  return store(id, bytes, imageKind(bytes));
}

async function saveImage(pass, id, bytes) {
  await readCard(pass, id);
  return saveCard(pass, `id=eq.${id}`, { image_url: await storeImage(id, bytes) });
}

// ---------- Pictures ----------

const JAPANESE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const get = (url, options) => fetch(url, { signal: AbortSignal.timeout(20000), ...options });

async function searchIrasutoya(q) {
  const res = await get(`https://www.irasutoya.com/feeds/posts/summary?alt=json&max-results=12&q=${encodeURIComponent(q)}`);
  if (!res.ok) throw new Refused(502, 'Irasutoya is busy. Wait a moment, then search again.');
  const { feed } = await res.json();
  return (feed.entry || []).filter((e) => e.media$thumbnail).map((e) => {
    // The size is part of the address: /s72-c/ is a thumbnail.
    const sized = (size) => e.media$thumbnail.url.replace(/\/s\d+[^/]*\//, `/s${size}/`).replace(/^http:/, 'https:');
    return { title: e.title.$t, small: sized('240-rj'), thumb: sized(400), url: sized(800) };
  });
}

async function searchPixabay(q) {
  const search = async (type) => {
    const params = new URLSearchParams({
      key: env.PIXABAY_API_KEY, q: q.slice(0, 100), image_type: type, safesearch: 'true', per_page: '12',
      lang: JAPANESE.test(q) ? 'ja' : 'en',
    });
    const res = await get(`https://pixabay.com/api/?${params}`);
    if (!res.ok) throw new Refused(502, `Pixabay answered ${res.status}. Check its key.`);
    return (await res.json()).hits.map((hit) => ({ title: hit.tags, small: hit.previewURL, thumb: hit.webformatURL, url: hit.webformatURL }));
  };
  const drawings = await search('illustration');
  return drawings.length ? drawings : search('all');
}

// The main picture of each matching article. Only freely licensed ones, which is Wikipedia's default.
// The page searches Wikipedia by itself, so this is for Claude.
async function searchWikipedia(q) {
  const language = JAPANESE.test(q) ? 'ja' : 'en';
  const res = await get(`https://${language}.wikipedia.org/w/api.php?${new URLSearchParams({
    action: 'query', format: 'json', formatversion: 2,
    generator: 'search', gsrsearch: q, gsrlimit: 12, prop: 'pageimages', piprop: 'thumbnail', pithumbsize: 500, pilimit: 12,
  })}`, { headers: { 'User-Agent': 'anki-jp-vocab' } });
  if (!res.ok) throw new Refused(502, 'Wikipedia is busy. Use another source.');
  const { query } = await res.json();
  return ((query && query.pages) || []).filter((page) => page.thumbnail).sort((a, b) => a.index - b.index)
    .map(({ title, thumbnail: { source } }) => ({ title, small: source.replace('/500px-', '/250px-'), thumb: source, url: source }));
}

const SOURCES = { irasutoya: searchIrasutoya, wikipedia: searchWikipedia, ...(env.PIXABAY_API_KEY && { pixabay: searchPixabay }) };

// Pixabay asks apps to keep each search for a day instead of repeating it.
const searches = new Map();
async function searchPictures(source, q) {
  if (!SOURCES[source] || !q) throw new Refused(400, 'Search for something.');
  const name = `${source} ${q}`;
  const kept = searches.get(name);
  if (kept && kept.until > Date.now()) return kept.results;
  const results = await SOURCES[source](q);
  if (searches.size > 500) searches.clear();
  searches.set(name, { results, until: Date.now() + 864e5 });
  return results;
}

// Only these sites, so the function can't be used to reach anything else.
const PICTURE_HOSTS = /^(([a-z0-9-]+\.)?bp\.blogspot\.com|blogger\.googleusercontent\.com|(cdn\.)?pixabay\.com|(upload|thumb)\.wikimedia\.org)$/;
async function fetchPicture(address) {
  const url = URL.canParse(address) ? new URL(address) : null;
  if (!url || url.protocol !== 'https:' || !PICTURE_HOSTS.test(url.host)) throw new Refused(400, "That picture isn't from one of the picture sites.");
  const res = await get(url, { redirect: 'error' });
  if (!res.ok) throw new Refused(502, "Couldn't get that picture. Try another.");
  return new Uint8Array(await res.arrayBuffer());
}

// ---------- Audio ----------

async function elevenLabs(path, options) {
  const res = await fetch(`https://api.elevenlabs.io/v1/${path}`, {
    signal: AbortSignal.timeout(60000),
    ...options,
    headers: { 'xi-api-key': env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json' },
  });
  if (res.ok) return res;
  const { detail } = await res.json().catch(() => ({}));
  throw new Refused(502, `ElevenLabs: ${(detail && detail.message) || res.status}`);
}

async function listVoices() {
  const { voices } = await (await elevenLabs('voices')).json();
  return voices.map((v) => ({ id: v.voice_id, name: v.name }));
}

// Reads the original Japanese, never the furigana.
async function speak(id, written, voice) {
  const res = await elevenLabs(`text-to-speech/${voice}?output_format=mp3_44100_128`, {
    method: 'POST',
    body: JSON.stringify({ text: Cards.spoken(written), model_id: 'eleven_v3', language_code: 'ja' }),
  });
  return store(id, new Uint8Array(await res.arrayBuffer()), { ext: 'mp3', type: 'audio/mpeg' });
}

const SPOKEN = { word: ['expression', 'audio_word_url'], sentence: ['example_jpn', 'audio_sentence_url'] };
async function record(pass, { id, part, voice }) {
  if (!env.ELEVENLABS_API_KEY) throw new Refused(400, "ElevenLabs isn't connected yet.");
  if (!SPOKEN[part] || !/^[A-Za-z0-9]{8,40}$/.test(voice || '')) throw new Refused(400, 'Choose a voice.');
  const [source, target] = SPOKEN[part];
  const written = (await readCard(pass, id))[source];
  if (!Cards.spoken(written)) throw new Refused(400, 'There is nothing to read.');
  const url = await speak(id, written, voice);
  // Only if the text is still what was read out.
  return saveCard(pass, `id=eq.${id}&${source}=eq.${encodeURIComponent(written)}`, { [target]: url });
}

// ---------- Cards from Claude ----------

// Which cards a key opens, and how they're saved. A person's key opens the ones waiting for them.
const KEYS = {
  batch: { read: 'open_batch($1)', save: 'save_batch($1, $2::jsonb, $3::jsonb)', refused: [404, 'This batch is over, or the key is wrong.'] },
  cards: { read: 'read_cards($1)', save: 'save_cards($1, $2::jsonb, $3::jsonb)', refused: [401, "That key doesn't work. Make a new one on the page."] },
};
async function use(kind, does, pass, ...params) {
  const found = await sql(KEYS[kind][does], [pass.replace(/^\w+ /, ''), ...params]);
  if (!found) throw new Refused(...KEYS[kind].refused);
  return found;
}

// Checked here, before anything is paid for. The database has the same limits.
const LIMITS = { expression: [1, 200], meaning: [1, 500], exampleJpn: [0, 1000], example: [0, 1000] };
function checkText(sent) {
  const text = {};
  for (const [field, [least, most]] of Object.entries(LIMITS)) {
    text[field] = /^(expression|exampleJpn)$/.test(field) ? Cards.tidy(sent[field]) : String(sent[field] || '').trim();
    if (text[field].length < least || text[field].length > most) throw new Refused(400, `${sent.expression || 'A card'}: ${field} is ${text[field] ? 'too long' : 'missing'}.`);
  }
  return text;
}

const PART_FIELDS = { word: ['expression', 'audioWord'], sentence: ['exampleJpn', 'audioSentence'] };
// New cards get both recordings. An old one gets a new recording only in place of one its new text made wrong,
// because one that's missing may have been removed. `record` overrides that.
function partsToRecord(card, old, record) {
  return Object.keys(PART_FIELDS).filter((part) => {
    const [text, audio] = PART_FIELDS[part];
    if (!Cards.spoken(card[text])) return false;
    if (Array.isArray(record)) return record.includes(part);
    return !old || Boolean(old[audio] && Cards.spoken(old[text]) !== Cards.spoken(card[text]));
  });
}

// Copies a picture from a search, a file as a data: address, or an emoji. An emoji is only pointed to: the page draws it.
async function takePicture(id, picture) {
  if (/^https?:/.test(picture)) return storeImage(id, await fetchPicture(picture));
  const [, base64] = /^data:image\/\w+;base64,(.+)$/s.exec(picture) || [];
  if (base64) return storeImage(id, new Uint8Array(Buffer.from(base64, 'base64')));
  const drawing = Emoji.address(picture.trim().slice(0, 40));
  if (!(await get(drawing, { method: 'HEAD' })).ok) throw new Refused(400, `“${picture.slice(0, 40)}” isn't an emoji with a drawing.`);
  return drawing;
}

// Saves what Claude made, with pictures and recordings. A card whose picture or recording fails is saved without it.
async function saveMade(kind, pass, { cards: sent }) {
  if (!Array.isArray(sent) || !sent.length) throw new Refused(400, 'Send {"cards": [...]} with at least one card.');
  const { words, voice: chosen, cards: before } = await use(kind, 'read', pass);
  const fixing = kind === 'batch' && !words;
  const added = [];
  const changed = [];
  const jobs = [];
  for (const { id, picture, record, ...text } of sent) {
    const old = before.find((c) => c.id === id);
    if (id && !old) continue; // Taken back, deleted, or in Anki by now.
    if (!id && fixing) throw new Refused(400, "Keep each card's id.");
    const card = { ...old, ...checkText({ ...old, ...text }), id: id || randomUUID() };
    (old ? changed : added).push(card);
    if (picture) jobs.push({ card, what: 'picture', field: 'image', make: () => takePicture(card.id, String(picture)) });
    for (const part of partsToRecord(card, old, record)) {
      const [source, field] = PART_FIELDS[part];
      jobs.push({ card, what: `${part} recording`, field, make: (voice) => speak(card.id, card[source], voice) });
    }
  }
  if (words && !added.length) throw new Refused(400, 'Send at least one new card.');

  const problems = [];
  const made = [];
  let voice = null;
  if (jobs.some((job) => job.field !== 'image')) {
    try {
      if (!env.ELEVENLABS_API_KEY) throw new Refused(400, "ElevenLabs isn't connected yet.");
      voice = chosen || (await listVoices())[0].id; // A standard voice comes first. Those work on every plan, others only on a paid one.
    } catch (e) {
      problems.push(`No recordings. ${e.message}`);
    }
  }
  const waiting = jobs.filter((job) => job.field === 'image' || voice).values();
  const work = async () => {
    for (const { card, what, field, make } of waiting) {
      try {
        made.push(card[field] = await make(voice));
      } catch (e) {
        if (!(e instanceof Refused)) console.error(e);
        problems.push(`${Cards.spoken(card.expression)}: no ${what}. ${e.message}`);
      }
    }
  };
  await Promise.all([work(), work()]); // Two at a time, which every ElevenLabs plan allows.

  try {
    return { ...await use(kind, 'save', pass, JSON.stringify(added), JSON.stringify(changed)), problems };
  } catch (e) {
    await Promise.all(made.map(unstore)).catch(console.error);
    throw e;
  }
}

const waiting = async (pass) => ({ cards: (await use('cards', 'read', pass)).cards });

// Picture search is for the page and for Claude.
async function mayLook(pass) {
  if (pass.startsWith('Key ')) return use('cards', 'read', pass);
  return /^Bearer [0-9a-f]{64}$/.test(pass) ? use('batch', 'read', pass) : signedIn(pass);
}

// What the connector's tools do.
const TOOLS = (pass) => ({
  list_waiting_cards: () => waiting(pass),
  add_cards: ({ cards }) => saveMade('cards', pass, { cards: Array.isArray(cards) ? cards.map(({ id, ...card }) => card) : cards }),
  change_cards: ({ cards }) => {
    if (!Array.isArray(cards) || !cards.every((card) => card.id)) throw new Refused(400, 'Each card needs its id.');
    return saveMade('cards', pass, { cards });
  },
  async find_pictures({ source, search, skip = 0 }) {
    const found = (await searchPictures(source, String(search || '').trim())).slice(skip, skip + 4);
    const looks = await Promise.all(found.map((p) => fetchPicture(p.small).then((bytes) => [p, bytes, imageKind(bytes).type], () => null)));
    let room = MAX_LOOK;
    const shown = looks.filter((look) => look && (room -= look[1].length) >= 0);
    if (!shown.length) return [{ type: 'text', text: 'Nothing found. Try a simpler word, another source, or something from the sentence.' }];
    return shown.flatMap(([p, bytes, mimeType]) => [
      { type: 'text', text: `${p.title}\n${p.url}` },
      { type: 'image', data: Buffer.from(bytes).toString('base64'), mimeType },
    ]);
  },
});

// ---------- Starting Claude's routine ----------

const claudeReady = () => Boolean(env.ANKI_ROUTINE_URL && env.ANKI_ROUTINE_TOKEN);

async function sendToClaude(pass, { words }) {
  if (!claudeReady()) throw new Refused(400, "Claude isn't connected yet.");
  const { id, key } = await data(pass, 'rpc/start_batch', { method: 'POST', body: { new_words: words || null } });
  const row = `batches?id=eq.${id}&select=id`; // Users can't read a batch's key hash, so not every column.
  try {
    const res = await get(env.ANKI_ROUTINE_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.ANKI_ROUTINE_TOKEN}`, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: JSON.stringify({ database: LIVE ? 'live' : 'test', key }) }),
    });
    const out = await res.json().catch(() => null);
    if (res.status === 429) throw new Refused(429, 'Claude has had too many batches this hour. Try again later.');
    if (!res.ok) throw new Refused(502, `Claude didn't start: ${(out && out.error && out.error.message) || res.status}`);
    // Only for the "Watch" link, so the batch goes on without it.
    await data(pass, row, { method: 'PATCH', body: { session_url: out.claude_code_session_url } }).catch(console.error);
  } catch (e) {
    await data(pass, row, { method: 'DELETE' }); // Returns the cards to Needs edit.
    throw e instanceof Refused ? e : new Refused(502, "Couldn't reach Claude. Try again.");
  }
  return { ok: true };
}

// ---------- Requests ----------

async function deleteCard(pass, { id }) {
  await readCard(pass, id);
  await deleteFiles(id); // First, so if it fails the card is still there to try again.
  await data(pass, `cards?id=eq.${id}`, { method: 'DELETE' });
  return { ok: true };
}

const ROUTES = {
  'GET /setup': async (pass) => {
    const [mine] = await data(pass, 'settings?select=voice,key_made_at');
    const setup = { ...mine, pictures: Object.keys(SOURCES), claude: claudeReady(), voices: [] };
    if (!env.ELEVENLABS_API_KEY) return setup;
    return listVoices().then((voices) => ({ ...setup, voices }), (e) => ({ ...setup, problem: e.message }));
  },
  'GET /pictures': async (pass, request, url) => {
    await mayLook(pass);
    return searchPictures(url.searchParams.get('source'), (url.searchParams.get('q') || '').trim());
  },
  'GET /picture': async (pass, request, url) => {
    await mayLook(pass);
    const bytes = await fetchPicture(url.searchParams.get('url'));
    return new Response(bytes, { headers: { 'Content-Type': imageKind(bytes).type } });
  },
  'POST /picture': async (pass, request) => {
    const { id, url } = await request.json();
    await readCard(pass, id);
    return saveImage(pass, id, await fetchPicture(url));
  },
  'POST /upload': async (pass, request, url) => {
    await signedIn(pass);
    if (Number(request.headers.get('content-length')) > MAX_FILE) throw new Refused(400, 'That picture is too big.');
    return saveImage(pass, url.searchParams.get('id'), new Uint8Array(await request.arrayBuffer()));
  },
  'POST /audio': async (pass, request) => record(pass, await request.json()),
  'POST /delete': async (pass, request) => deleteCard(pass, await request.json()),
  'POST /claude': async (pass, request) => sendToClaude(pass, await request.json()),
  // For Claude. Here the pass is a key.
  'GET /cards': (pass) => waiting(pass),
  'POST /cards': async (pass, request) => saveMade('cards', pass, await request.json()),
  // The connector never starts a conversation or keeps one, which is what these two would be for.
  'GET /mcp': async () => { throw new Refused(405, 'Send a POST.'); },
  'DELETE /mcp': async () => { throw new Refused(405, 'Send a POST.'); },
  'POST /mcp': async (pass, request) => {
    await use('cards', 'read', pass);
    const out = await connect(await request.json(), TOOLS(pass));
    return out || new Response(null, { status: 202 });
  },
  'GET /batch': async (pass) => {
    const { words, cards } = await use('batch', 'read', pass);
    return { words, cards };
  },
  'POST /batch': async (pass, request) => saveMade('batch', pass, await request.json()),
};

async function answer(request) {
  const url = new URL(request.url);
  const route = ROUTES[`${request.method} ${url.pathname}`];
  if (!route) throw new Refused(404, 'Not found.');
  // A person's key has a header of its own, because a cloud session can add it to every request, the routine's too.
  const bearer = request.headers.get('authorization') || '';
  const key = request.headers.get('x-api-key') || '';
  const pass = /^Bearer anki_\S+$/.test(bearer) ? bearer.replace('Bearer', 'Key') // How the connector sends it, unless told otherwise.
    : /^Bearer \S+$/.test(bearer) ? bearer : /^\S+$/.test(key) ? `Key ${key}` : '';
  if (!pass) throw new Refused(401, 'Sign in first.');
  return route(pass, request, url);
}

export default {
  async fetch(request) {
    const origin = request.headers.get('origin');
    const headers = {
      Vary: 'Origin',
      'Cache-Control': 'no-store',
      ...(ORIGINS.test(origin || '') && { 'Access-Control-Allow-Origin': origin }),
    };
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { ...headers, 'Access-Control-Allow-Headers': 'authorization, content-type', 'Access-Control-Max-Age': '86400' } });
    }
    try {
      const out = await answer(request);
      if (!(out instanceof Response)) return Response.json(out, { headers });
      Object.entries(headers).forEach(([name, value]) => out.headers.set(name, value));
      return out;
    } catch (e) {
      if (!(e instanceof Refused)) console.error(e);
      const refused = e instanceof Refused ? e : e instanceof SyntaxError ? new Refused(400, "That isn't valid JSON.") : new Refused(500, 'Something went wrong on the server. Try again.');
      return Response.json({ code: 'REFUSED', message: refused.message }, { status: refused.status, headers });
    }
  },
};
