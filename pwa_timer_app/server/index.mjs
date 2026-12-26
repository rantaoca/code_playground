/*
 * Runs on Neon as the function "pwatimer". Phones stop a web app soon after you leave it, so this waits in its
 * place and sends a push message when the timer ends, which wakes the service worker (../sw.js).
 * The user's pass goes on to Neon's Data API, which checks it.
 */
import { createPrivateKey, generateKeyPairSync, sign } from 'node:crypto';

const env = process.env;
const LIVE = env.NEON_BRANCH === 'production';
const ORIGINS = LIVE ? /^https:\/\/rantaoca\.github\.io$/ : /^(https:\/\/[a-z0-9-]+\.rantaoca\.workers\.dev|http:\/\/localhost(:\d+)?)$/;
const SCHEMA = 'pwa_timer_app';
// Apple, Google, Mozilla and Microsoft, so the function can't be used to reach anything else.
const PUSH_HOSTS = /^([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
// Neon stops a wait after 15 minutes, so a longer one is handed to a new request before that.
const LONGEST_WAIT = 14 * 60;

class Refused extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// ---------- Database ----------

// As the signed-in user.
async function call(pass, name, body) {
  const res = await fetch(`${env.NEON_DATA_API_URL}/rpc/${name}`, {
    method: 'POST',
    headers: { Authorization: pass, 'Content-Profile': SCHEMA, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const out = await res.json().catch(() => null);
  if (res.status === 401) throw new Refused(401, 'Sign in again.');
  if (!res.ok) throw new Refused(400, (out && out.message) || `The database answered ${res.status}.`);
  return out;
}

// As the server itself, over Neon's SQL-over-HTTP endpoint, the one the @neondatabase/serverless driver uses.
async function sql(name, param) {
  const host = new URL(env.DATABASE_URL).hostname.replace(/^[^.]+/, 'api');
  const res = await fetch(`https://${host}/sql`, {
    method: 'POST',
    headers: { 'Neon-Connection-String': env.DATABASE_URL, 'Neon-Raw-Text-Output': 'true', 'Neon-Array-Mode': 'true' },
    body: JSON.stringify({ query: `SELECT ${SCHEMA}.${name}($1)`, params: [param] }),
  });
  if (!res.ok) throw new Error(`The database answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return JSON.parse((await res.json()).rows[0][0]);
}

// ---------- Push messages ----------

const base64url = (value) => Buffer.from(value).toString('base64url');

let pushKey;
async function getPushKey() {
  if (!pushKey) {
    const made = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
    const jwk = await sql('get_push_key', JSON.stringify(made)); // The one made first, if there is one.
    const shared = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);
    pushKey = { secret: createPrivateKey({ key: jwk, format: 'jwk' }), shared: base64url(shared) };
  }
  return pushKey;
}

// The message is empty, because the service worker knows what to say. That way it needs no encryption.
async function push(device, site) {
  const { secret, shared } = await getPushKey();
  const claims = { aud: new URL(device).origin, exp: Math.floor(Date.now() / 1000) + 3600, sub: site };
  const token = `${base64url('{"typ":"JWT","alg":"ES256"}')}.${base64url(JSON.stringify(claims))}`;
  const signature = sign('sha256', token, { key: secret, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  const res = await fetch(device, {
    method: 'POST',
    // TTL: how long to keep trying if the phone is off, in seconds.
    headers: { Authorization: `vapid t=${token}.${signature}, k=${shared}`, TTL: '3600', Urgency: 'high' },
  });
  if (!res.ok) throw new Error(`${new URL(device).host} answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

// ---------- Waiting ----------

const sleep = (seconds) => new Promise((done) => setTimeout(done, seconds * 1000));
// Keeps the function running after it has answered. It's what waitUntil in the @neon/functions package does.
const keepRunning = (work) => globalThis.NEON_REQUEST_CONTEXT?.waitUntil?.(work);

// The alarm's id is the pass here. It never leaves the server.
const handOver = (alarm) => fetch(`${alarm.server}/wait`, { method: 'POST', body: JSON.stringify(alarm) });

const waiting = new Set();
async function wait(alarm, seconds) {
  waiting.add(alarm);
  try {
    await sleep(Math.min(seconds, LONGEST_WAIT));
    if (!waiting.has(alarm)) return; // Handed over, below.
    if (seconds > LONGEST_WAIT) return void await handOver(alarm);
    const due = await sql('take_alarm', alarm.id); // Nothing if it was paused, reset or set again.
    if (due && due.device) await push(due.device, alarm.site);
    else if (due) await wait(alarm, due.secondsLeft);
  } catch (e) {
    console.error(e);
  } finally {
    waiting.delete(alarm);
  }
}

// Neon says so 5 seconds before it stops the function, such as for an update.
process.on('SIGINT', async () => {
  const left = [...waiting];
  waiting.clear();
  await Promise.allSettled(left.map(handOver));
  process.exit(0);
});

// ---------- Requests ----------

const checkDevice = (device) => {
  const url = URL.canParse(device) ? new URL(device) : null;
  if (!url || url.protocol !== 'https:' || url.port || !PUSH_HOSTS.test(url.hostname)) throw new Refused(400, "This browser's notifications aren't supported.");
};

const ROUTES = {
  // What the browser needs to accept messages from this server.
  'GET /key': async (pass) => {
    await call(pass, 'cancel_alarm', { device: '' }); // Checks the pass.
    return { key: (await getPushKey()).shared };
  },
  'POST /start': async (pass, request) => {
    const { device, secondsLeft } = await request.json();
    checkDevice(device);
    const id = await call(pass, 'set_alarm', { device, seconds_left: secondsLeft });
    keepRunning(wait({ id, server: new URL(request.url).origin, site: request.headers.get('origin') }, secondsLeft));
    return { ok: true };
  },
  'POST /stop': async (pass, request) => {
    await call(pass, 'cancel_alarm', { device: (await request.json()).device });
    return { ok: true };
  },
};

async function answer(request) {
  const { pathname } = new URL(request.url);
  if (request.method === 'POST' && pathname === '/wait') {
    const alarm = { ...await request.json(), server: new URL(request.url).origin };
    const found = await sql('take_alarm', alarm.id).catch(() => null);
    if (!found) throw new Refused(404, 'Not found.');
    if (found.device) await push(found.device, alarm.site);
    else keepRunning(wait(alarm, found.secondsLeft));
    return { ok: true };
  }
  const route = ROUTES[`${request.method} ${pathname}`];
  if (!route) throw new Refused(404, 'Not found.');
  const pass = request.headers.get('authorization') || '';
  if (!/^Bearer \S+$/.test(pass)) throw new Refused(401, 'Sign in first.');
  return route(pass, request);
}

export default {
  async fetch(request) {
    const origin = request.headers.get('origin');
    const headers = { Vary: 'Origin', 'Cache-Control': 'no-store', ...(ORIGINS.test(origin || '') && { 'Access-Control-Allow-Origin': origin }) };
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { ...headers, 'Access-Control-Allow-Headers': 'authorization, content-type', 'Access-Control-Max-Age': '86400' } });
    }
    try {
      return Response.json(await answer(request), { headers });
    } catch (e) {
      if (!(e instanceof Refused)) console.error(e);
      const refused = e instanceof Refused ? e : new Refused(500, 'Something went wrong on the server. Try again.');
      return Response.json({ code: 'REFUSED', message: refused.message }, { status: refused.status, headers });
    }
  },
};
