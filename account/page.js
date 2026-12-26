/* The sign-in page: sign in, set a password from an emailed link, sign out. Accounts are never created here. */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const here = new URL(location.href);
  // Only a plain folder path, so a link can't send anyone to another site.
  const from = /^[a-z0-9_-]+(\/[a-z0-9_-]+)*$/i.test(here.searchParams.get('from') || '') ? here.searchParams.get('from') : null;
  const token = here.searchParams.get('token');
  const badLink = here.searchParams.has('error');

  const clean = new URL(here.pathname, here.origin);
  if (from) clean.searchParams.set('from', from);
  history.replaceState(null, '', clean); // Keeps the one-time token out of the address bar and history.

  if (from) {
    $('back').href = `../${from}/`;
    $('back').textContent = '← Back';
  }

  const TITLES = { 'sign-in': 'Sign in', ask: 'Set or reset password', choose: 'Choose a password', 'signed-in': 'Signed in' };
  function show(view, message = '') {
    for (const id of Object.keys(TITLES)) $(id).hidden = id !== view;
    $('title').textContent = TITLES[view];
    document.title = `${TITLES[view]} · Coding playground`;
    $('message').textContent = message;
    const field = $(view).querySelector('input');
    if (field) field.focus();
  }
  const say = (message) => { $('message').textContent = message; };

  function onSubmit(id, work) {
    const form = $(id);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const button = form.querySelector('button');
      button.disabled = true;
      say('Working…');
      try {
        await work(form.elements);
      } catch (err) {
        say(err.message);
      } finally {
        button.disabled = false;
      }
    });
  }

  onSubmit('sign-in', async ({ email, password }) => {
    const user = await Account.signIn(email.value.trim(), password.value);
    password.value = '';
    if (from) location.replace(`../${from}/`);
    else show('signed-in', `You're signed in as ${user.email}.`);
  });

  onSubmit('ask', async ({ email }) => {
    await Account.sendPasswordLink(email.value.trim(), clean.href);
    say('If that email has an account, a link is on its way. It works for 1 hour.');
  });

  onSubmit('choose', async ({ password }) => {
    try {
      await Account.setPassword(token, password.value);
    } catch (e) {
      if (e.code === 'INVALID_TOKEN') return show('ask', e.message);
      throw e;
    }
    password.value = '';
    show('sign-in', 'Password saved. Sign in with it.');
  });

  $('forgot').addEventListener('click', () => {
    $('ask').elements.email.value = $('sign-in').elements.email.value;
    show('ask', "We'll email you a link to choose a password.");
  });
  $('never-mind').addEventListener('click', () => show('sign-in'));
  $('sign-out').addEventListener('click', async () => {
    try {
      await Account.signOut();
      show('sign-in', 'Signed out. Anything saved on this device is still here.');
    } catch (e) {
      say(e.message);
    }
  });

  async function start() {
    if (!Account.available) return say("Sign-in isn't set up on this address yet.");
    if (token) return show('choose', 'Use at least 8 characters.');
    if (badLink) return show('ask', 'That link has expired. Ask for a new one.');
    if (Account.remembered()) {
      say('Checking…');
      try {
        const s = await Account.session();
        if (s) return show('signed-in', `You're signed in as ${s.user.email}.`);
      } catch (e) {
        return show('sign-in', e.message);
      }
    }
    show('sign-in');
  }
  start();
})();
