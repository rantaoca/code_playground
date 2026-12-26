/* Sign-in shared by every project, on top of Neon Auth and Neon's Data API. No page elements in here. */
const Account = (function () {
  'use strict';

  // These addresses are public by design: row-level security protects the data, not secrecy.
  const LIVE = {
    auth: 'https://ep-proud-water-borhwyrp.neonauth.c-11.us-east-2.aws.neon.tech/neondb/auth',
    data: 'https://ep-proud-water-borhwyrp.apirest.c-11.us-east-2.aws.neon.tech/neondb/rest/v1',
    server: 'https://br-late-cell-boz9w5tv-NAME.compute.c-11.us-east-2.aws.neon.tech',
  };
  const TEST = {
    auth: 'https://ep-wandering-credit-bohoic6j.neonauth.c-11.us-east-2.aws.neon.tech/neondb/auth',
    data: 'https://ep-wandering-credit-bohoic6j.apirest.c-11.us-east-2.aws.neon.tech/neondb/rest/v1',
    server: 'https://br-mute-bar-boyp085h-NAME.compute.c-11.us-east-2.aws.neon.tech',
  };
  const db = location.protocol === 'file:' ? null : location.hostname === 'rantaoca.github.io' ? LIVE : TEST;

  // Who signed in on this browser. Only a hint for the page: Neon decides who is really signed in.
  const KEY = 'playground.account';
  function remembered() {
    try {
      const who = JSON.parse(localStorage.getItem(KEY));
      return who && typeof who.id === 'string' && typeof who.email === 'string' ? who : null;
    } catch (e) {
      return null;
    }
  }
  function remember(user) {
    try {
      if (user) localStorage.setItem(KEY, JSON.stringify({ id: user.id, email: user.email }));
      else localStorage.removeItem(KEY);
    } catch (e) {}
  }

  class AccountError extends Error {
    constructor(code, message) {
      super(message);
      this.code = code;
    }
  }

  async function request(url, options) {
    let res;
    try {
      res = await fetch(url, { cache: 'no-store', ...options });
    } catch (e) {
      throw new AccountError('OFFLINE', "Couldn't connect. Check your internet and try again.");
    }
    const body = await res.json().catch(() => null);
    if (res.ok) return { res, body };
    const code = (body && body.code) || String(res.status);
    if (code === 'REFUSED') throw new AccountError(code, body.message); // Worded for people by a project's server.
    if (code === 'INVALID_EMAIL_OR_PASSWORD') throw new AccountError(code, 'Wrong email or password.');
    if (code === 'INVALID_TOKEN') throw new AccountError(code, 'That link has expired. Ask for a new one.');
    if (res.status === 429) throw new AccountError('TOO_MANY', 'Too many tries. Wait a minute, then try again.');
    throw new AccountError(code, `Something went wrong (${(body && body.message) || res.status}).`);
  }

  const auth = (path, body) =>
    request(db.auth + path, {
      credentials: 'include',
      ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });

  // The pass for the database lasts 15 minutes. Timed on this device's clock, so a wrong clock doesn't matter.
  let pass = null;
  async function session() {
    if (pass && Date.now() < pass.until) return pass;
    pass = null;
    const { res, body } = await auth('/get-session');
    const jwt = res.headers.get('set-auth-jwt');
    if (!body || !body.user || !jwt) return null;
    const { exp, iat } = JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    remember(body.user);
    pass = { user: body.user, jwt, until: Date.now() + (exp - iat - 60) * 1000 };
    return pass;
  }

  return {
    available: Boolean(db),
    remembered,
    session,

    async signIn(email, password) {
      const { body } = await auth('/sign-in/email', { email, password });
      pass = null;
      // The browser may accept the answer but drop the cookie, so check before saying it worked.
      if (!(await session())) throw new AccountError('NO_COOKIE', "This browser didn't keep the sign-in. On an iPhone, it needs iOS 26.2 or later.");
      return body.user;
    },

    async signOut() {
      await auth('/sign-out', {});
      pass = null;
      remember(null);
    },

    // Always reports success, so nobody can use it to find out who has an account.
    sendPasswordLink: (email, returnTo) => auth('/request-password-reset', { email, redirectTo: returnTo }),
    setPassword: (token, newPassword) => auth('/reset-password', { token, newPassword }),

    // One request to a project's own tables, as the signed-in user.
    async table(schema, path, { method = 'GET', body, prefer } = {}) {
      const s = await session();
      if (!s) throw new AccountError('SIGNED_OUT', 'Sign in again to sync.');
      const headers = { Authorization: `Bearer ${s.jwt}`, 'Accept-Profile': schema };
      if (method !== 'GET') Object.assign(headers, { 'Content-Type': 'application/json', 'Content-Profile': schema });
      if (prefer) headers.Prefer = prefer;
      return (await request(`${db.data}/${path}`, { method, headers, body: body && JSON.stringify(body) })).body;
    },

    serverAddress: (name) => db.server.replace('NAME', name),

    // One request to a project's server function, as the signed-in user. A body makes it a POST: a file as it is, anything else as JSON.
    async server(name, path, body) {
      const s = await session();
      if (!s) throw new AccountError('SIGNED_OUT', 'Sign in again.');
      const headers = { Authorization: `Bearer ${s.jwt}` };
      if (body && !(body instanceof Blob)) headers['Content-Type'] = 'application/json';
      return (await request(`${this.serverAddress(name)}/${path}`, {
        method: body ? 'POST' : 'GET',
        headers,
        body: body && !(body instanceof Blob) ? JSON.stringify(body) : body,
      })).body;
    },
  };
})();
