import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createPublicKey, verify } from 'node:crypto';

Object.assign(process.env, { NEON_BRANCH: 'test', NEON_DATA_API_URL: 'https://data.test', DATABASE_URL: 'postgres://u:p@ep-x-pooler.test.neon.tech/neondb' });
const { default: server } = await import('./index.mjs');

const SITE = 'https://abc-code-playground.rantaoca.workers.dev';
const PHONE = 'https://web.push.apple.com/abc';
const realFetch = globalThis.fetch;
let alarm, pushKey, pushed, work, handed;

// A stand-in for the database and the push services.
beforeEach(() => {
  alarm = null; pushed = []; work = []; handed = [];
  globalThis.NEON_REQUEST_CONTEXT = { waitUntil: (promise) => work.push(promise) };
  globalThis.fetch = async (address, { headers, body } = {}) => {
    const url = new URL(address);
    if (url.host === 'data.test') {
      if (headers.Authorization !== 'Bearer good') return Response.json({}, { status: 401 });
      const args = JSON.parse(body);
      if (url.pathname.endsWith('set_alarm')) return Response.json((alarm = { id: crypto.randomUUID(), device: args.device, end: Date.now() + args.seconds_left * 1000 }).id);
      if (alarm?.device === args.device) alarm = null;
      return new Response(null, { status: 204 });
    }
    if (url.pathname === '/sql') {
      const { query, params } = JSON.parse(body);
      let out = null;
      if (query.includes('get_push_key')) out = pushKey ??= JSON.parse(params[0]);
      else if (alarm?.id === params[0]) {
        const left = (alarm.end - Date.now()) / 1000;
        out = left <= 1 ? { device: alarm.device } : { secondsLeft: left };
        if (left <= 1) alarm = null;
      }
      return Response.json({ rows: [[out && JSON.stringify(out)]] });
    }
    if (url.pathname === '/wait') return handed.push(JSON.parse(body)), Response.json({ ok: true });
    pushed.push({ address, headers, body });
    return new Response(null, { status: 201 });
  };
});
afterEach(() => { globalThis.fetch = realFetch; });

const ask = async (path, body, { pass = 'Bearer good', origin = SITE } = {}) => {
  const res = await server.fetch(new Request(`https://timer.test${path}`, { method: body ? 'POST' : 'GET', headers: { origin, ...(pass && { authorization: pass }) }, body: body && JSON.stringify(body) }));
  return { status: res.status, allowed: res.headers.get('access-control-allow-origin'), body: await res.json() };
};

test('sends a signed message when the time is up', async () => {
  const { body: { key } } = await ask('/key');
  assert.equal(Buffer.from(key, 'base64url').length, 65);
  assert.equal((await ask('/start', { device: PHONE, secondsLeft: 0.05 })).status, 200);
  assert.equal(pushed.length, 0);
  await Promise.all(work);
  assert.equal(pushed.length, 1);
  const [{ address, headers, body }] = pushed;
  assert.equal(address, PHONE);
  assert.equal(body, undefined);
  const [, token, shared] = headers.Authorization.match(/^vapid t=(\S+), k=(\S+)$/);
  assert.equal(shared, key);
  const [head, claims, signature] = token.split('.');
  const { aud, sub, exp } = JSON.parse(Buffer.from(claims, 'base64url'));
  assert.deepEqual({ aud, sub }, { aud: 'https://web.push.apple.com', sub: SITE });
  assert.ok(exp > Date.now() / 1000 && exp < Date.now() / 1000 + 86400);
  const { kty, crv, x, y } = pushKey;
  assert.ok(verify('sha256', `${head}.${claims}`, { key: createPublicKey({ key: { kty, crv, x, y }, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')));
});

test('a paused or reset timer sends nothing', async () => {
  await ask('/start', { device: PHONE, secondsLeft: 0.05 });
  await ask('/stop', { device: PHONE });
  await Promise.all(work);
  assert.equal(pushed.length, 0);
});

test('starting again replaces the earlier wait', async () => {
  await ask('/start', { device: PHONE, secondsLeft: 0.05 });
  await ask('/start', { device: PHONE, secondsLeft: 0.15 });
  await Promise.all(work);
  assert.equal(pushed.length, 1);
});

test('a wait longer than Neon allows is handed on', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await ask('/start', { device: PHONE, secondsLeft: 3600 });
  t.mock.timers.tick(14 * 60 * 1000);
  await Promise.all(work);
  assert.deepEqual(handed, [{ id: alarm.id, server: 'https://timer.test', site: SITE }]);
  assert.equal(pushed.length, 0);
});

test('takes over a wait only for a real alarm', async () => {
  assert.equal((await ask('/wait', { id: 'made-up', server: 'https://evil.test' }, { pass: '' })).status, 404);
  await ask('/start', { device: PHONE, secondsLeft: 0.05 });
  assert.equal((await ask('/wait', { id: alarm.id, site: SITE }, { pass: '' })).status, 200);
  await Promise.all(work);
  assert.equal(pushed.length, 1, 'and still sends once');
});

test('needs a sign-in, and sends only to push services', async () => {
  assert.equal((await ask('/key', null, { pass: '' })).status, 401);
  assert.equal((await ask('/key', null, { pass: 'Bearer bad' })).status, 401);
  assert.equal((await ask('/start', { device: PHONE, secondsLeft: 1 }, { pass: 'Bearer bad' })).status, 401);
  for (const device of ['https://example.com/x', 'http://web.push.apple.com/x', 'https://push.apple.com.evil.test/x', 'https://web.push.apple.com:8080/x', 'nonsense', undefined]) {
    assert.equal((await ask('/start', { device, secondsLeft: 1 })).status, 400, String(device));
  }
  assert.equal(work.length, 0);
});

test('answers only this site', async () => {
  assert.equal((await ask('/key')).allowed, SITE);
  assert.equal((await ask('/key', null, { origin: 'https://evil.test' })).allowed, null);
});
