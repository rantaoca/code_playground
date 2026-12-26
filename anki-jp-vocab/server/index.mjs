/*
 * Runs on Neon as the function "ankijpvocab". It holds the keys for ElevenLabs, Pixabay and Claude,
 * so they never reach the page. Two kinds of caller:
 * - The page, with the signed-in user's pass. It's handed on to Neon's Data API, which checks it and
 *   limits every request to that user's own rows.
 * - Claude's routine, with a one-time key that reaches a single batch. See routine.md.
 */
import { createHash, createHmac, randomUUID } from 'node:crypto';
import Cards from '../cards.js';

const env = process.env;
const LIVE = env.NEON_BRANCH === 'production';
const ORIGINS = LIVE ? /^https:\/\/rantaoca\.github\.io$/ : /^(https:\/\/[a-z0-9-]+\.rantaoca\.workers\.dev|http:\/\/localhost(:\d+)?)$/;
const SCHEMA = 'anki_jp_vocab';
const BUCKET = 'anki-jp-vocab';
const MAX_FILE = 8e6;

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

// The routine has no sign-in, so its two database functions run over Neon's SQL-over-HTTP endpoint,
// the one the @neondatabase/serverless driver uses.
async function batch(call, params) {
  const host = new URL(env.DATABASE_URL).hostname.replace(/^[^.]+/, 'api');
  const res = await fetch(`https://${host}/sql`, {
    method: 'POST',
    headers: { 'Neon-Connection-String': env.DATABASE_URL, 'Neon-Raw-Text-Output': 'true', 'Neon-Array-Mode': 'true' },
    body: JSON.stringify({ query: `SELECT ${SCHEMA}.${call}`, params }),
  });
  const out = await res.json().catch(() => null);
  if (!res.ok) throw new Refused(400, (out && out.message) || `The database answered ${res.status}.`);
  const [[value]] = out.rows;
  if (value === null) throw new Refused(404, 'This batch is over, or the key is wrong.');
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

async function saveImage(pass, id, bytes) {
  if (!bytes.length || bytes.length > MAX_FILE) throw new Refused(400, 'That picture is too big.');
  await readCard(pass, id);
  return saveCard(pass, `id=eq.${id}`, { image_url: await store(id, bytes, imageKind(bytes)) });
}

// ---------- Pictures ----------

const get = (url, options) => fetch(url, { signal: AbortSignal.timeout(20000), ...options });

async function searchIrasutoya(q) {
  const res = await get(`https://www.irasutoya.com/feeds/posts/summary?alt=json&max-results=12&q=${encodeURIComponent(q)}`);
  if (!res.ok) throw new Refused(502, 'Irasutoya is busy. Wait a moment, then search again.');
  const { feed } = await res.json();
  return (feed.entry || []).filter((e) => e.media$thumbnail).map((e) => {
    // The size is part of the address: /s72-c/ is a thumbnail.
    const sized = (size) => e.media$thumbnail.url.replace(/\/s\d+[^/]*\//, `/s${size}/`).replace(/^http:/, 'https:');
    return { title: e.title.$t, thumb: sized(400), url: sized(800) };
  });
}

async function searchPixabay(q) {
  const search = async (type) => {
    const params = new URLSearchParams({
      key: env.PIXABAY_API_KEY, q: q.slice(0, 100), image_type: type, safesearch: 'true', per_page: '12',
      lang: /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(q) ? 'ja' : 'en',
    });
    const res = await get(`https://pixabay.com/api/?${params}`);
    if (!res.ok) throw new Refused(502, `Pixabay answered ${res.status}. Check its key.`);
    return (await res.json()).hits.map((hit) => ({ title: hit.tags, thumb: hit.webformatURL, url: hit.webformatURL }));
  };
  const drawings = await search('illustration');
  return drawings.length ? drawings : search('all');
}

const SOURCES = { irasutoya: searchIrasutoya, ...(env.PIXABAY_API_KEY && { pixabay: searchPixabay }) };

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
const PICTURE_HOSTS = /^(([a-z0-9-]+\.)?bp\.blogspot\.com|blogger\.googleusercontent\.com|(cdn\.)?pixabay\.com)$/;
async function fetchPicture(address) {
  const url = URL.canParse(address) ? new URL(address) : null;
  if (!url || url.protocol !== 'https:' || !PICTURE_HOSTS.test(url.host)) throw new Refused(400, "That picture isn't from Irasutoya or Pixabay.");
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

const SPOKEN = { word: ['expression', 'audio_word_url'], sentence: ['example_jpn', 'audio_sentence_url'] };
async function record(pass, { id, part, voice }) {
  if (!env.ELEVENLABS_API_KEY) throw new Refused(400, "ElevenLabs isn't connected yet.");
  if (!SPOKEN[part] || !/^[A-Za-z0-9]{8,40}$/.test(voice || '')) throw new Refused(400, 'Choose a voice.');
  const [source, target] = SPOKEN[part];
  const written = (await readCard(pass, id))[source];
  const text = Cards.spoken(written);
  if (!text) throw new Refused(400, 'There is nothing to read.');
  const res = await elevenLabs(`text-to-speech/${voice}?output_format=mp3_44100_128`, {
    method: 'POST',
    body: JSON.stringify({ text, model_id: 'eleven_v3', language_code: 'ja' }),
  });
  const url = await store(id, new Uint8Array(await res.arrayBuffer()), { ext: 'mp3', type: 'audio/mpeg' });
  // Only if the text is still what was read out.
  return saveCard(pass, `id=eq.${id}&${source}=eq.${encodeURIComponent(written)}`, { [target]: url });
}

// ---------- Claude ----------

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
    await signedIn(pass);
    const setup = { pictures: Object.keys(SOURCES), claude: claudeReady(), voices: [] };
    if (!env.ELEVENLABS_API_KEY) return setup;
    return listVoices().then((voices) => ({ ...setup, voices }), (e) => ({ ...setup, problem: e.message }));
  },
  'GET /pictures': async (pass, request, url) => {
    await signedIn(pass);
    return searchPictures(url.searchParams.get('source'), (url.searchParams.get('q') || '').trim());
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
  // For Claude's routine. Here the pass is the batch's key.
  'GET /batch': (key) => batch('open_batch($1)', [key.slice(7)]),
  'POST /batch': async (key, request) => {
    const { cards } = await request.json();
    if (!Array.isArray(cards)) throw new Refused(400, 'Send {"cards": [...]}.');
    return batch('save_batch($1, $2::jsonb)', [key.slice(7), JSON.stringify(cards)]);
  },
};

async function answer(request) {
  const url = new URL(request.url);
  const route = ROUTES[`${request.method} ${url.pathname}`];
  if (!route) throw new Refused(404, 'Not found.');
  const pass = request.headers.get('authorization') || '';
  if (!/^Bearer \S+$/.test(pass)) throw new Refused(401, 'Sign in first.');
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
      return Response.json(await answer(request), { headers });
    } catch (e) {
      if (!(e instanceof Refused)) console.error(e);
      const refused = e instanceof Refused ? e : e instanceof SyntaxError ? new Refused(400, "That isn't valid JSON.") : new Refused(500, 'Something went wrong on the server. Try again.');
      return Response.json({ code: 'REFUSED', message: refused.message }, { status: refused.status, headers });
    }
  },
};
