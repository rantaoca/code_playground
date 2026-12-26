/* The review page. Cards live in the database, the keys in the server function (../server), the furigana rules in ../cards.js. */
(function () {
  'use strict';

  const SCHEMA = 'anki_jp_vocab';
  const EXPIRES = 3 * 60 * 60 * 1000; // A batch's key stops working after this, as set in ../db/001_cards.sql.
  const main = document.getElementById('app');
  const sheet = document.getElementById('sheet');
  const toastBox = document.getElementById('toast');

  // ---------- Small helpers ----------

  // Strings become text nodes, never HTML.
  function h(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else if (k === 'value' || k === 'checked' || k === 'disabled') node[k] = v;
      else node.setAttribute(k, v);
    }
    node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
    return node;
  }

  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const furigana = (text) => Cards.parts(text).map((p) => (p.reading ? h('ruby', null, p.text, h('rt', null, p.reading)) : p.text));
  const word = (card) => Cards.spoken(card.expression);

  let toastTimer;
  function toast(message) {
    toastBox.textContent = message;
    toastBox.hidePopover();
    toastBox.showPopover(); // Again each time, so it's above a sheet opened since.
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastBox.hidePopover(), 5000);
  }

  // Runs a button's work once at a time, and says what went wrong.
  const doing = (work) => async (e) => {
    const button = e.submitter || e.currentTarget;
    e.preventDefault();
    if (button.getAttribute('aria-busy')) return;
    button.setAttribute('aria-busy', 'true');
    try {
      await work(button);
    } catch (err) {
      toast(err.message);
    } finally {
      button.removeAttribute('aria-busy');
    }
  };

  function ago(time) {
    const minutes = Math.round((Date.now() - new Date(time)) / 60000);
    if (minutes < 1) return 'just now';
    return minutes < 60 ? `${plural(minutes, 'minute')} ago` : `${plural(Math.round(minutes / 60), 'hour')} ago`;
  }

  // ---------- Cards ----------

  const SAMPLES = [
    { expression: '傘[かさ]', meaning: 'umbrella', example_jpn: '雨[あめ]が 降[ふ]りそうだから、 傘[かさ]を 持[も]っていこう。', example: "It looks like rain, so let's take an umbrella.", image_url: new URL('sample.svg', location.href).href },
    { expression: '漬物[つけもの]', meaning: 'Japanese pickles', example_jpn: '漬物[つけもの]はご 飯[はん]に 合[あ]います。', example: 'Pickles go well with rice.' },
    { expression: '迷[まよ]う', meaning: 'to get lost; to hesitate', example_jpn: 'どれを 買[か]うか 迷[まよ]っています。', example: "I can't decide which one to buy.", status: 'needs_edit', note: 'Use a sentence about getting lost.' },
  ].map((card, i) => ({ id: `sample-${i}`, status: 'review', note: '', ...card }));

  let signedIn = false;
  let cards = null; // every card except the added ones; null until loaded
  let added = null; // loaded when that queue is opened
  let batches = []; // what Claude is working on
  let setup = null; // which services the server has keys for
  let onSetup = null; // redraws an open sheet that was still waiting for that
  let position = 0; // in Needs review
  let failure = ''; // why the cards couldn't be loaded

  const db = (path, options) => Account.table(SCHEMA, path, { prefer: 'return=representation', ...options });
  const server = (path, body) => Account.server('ankijpvocab', path, body);
  const queue = (status) => (status === 'added' ? added || [] : (cards || []).filter((c) => c.status === status));
  const find = (id) => [...(cards || []), ...(added || [])].find((c) => c.id === id);

  async function loadAdded() {
    added = signedIn ? await db('cards?status=eq.added&order=moved_at.desc,seq.desc&limit=2000') : added || [];
  }

  async function refresh() {
    if (!signedIn) return;
    const before = batches;
    [cards, batches] = await Promise.all([
      db('cards?status=neq.added&order=moved_at,seq'),
      db('batches?select=id,words,session_url,started_at&order=started_at'),
      added && loadAdded(),
    ]);
    const late = batches.filter((b) => !b.words && Date.now() - new Date(b.started_at) > EXPIRES);
    if (late.length) {
      for (const batch of late) await endBatch(batch);
      toast("Claude didn't finish, so the cards are back in Needs edit.");
      return refresh();
    }
    if (before.some((b) => !batches.some((now) => now.id === b.id))) toast('Claude is done.');
    drawEmoji();
  }

  // Puts a changed card back in the lists.
  function put(row) {
    cards = cards.filter((c) => c.id !== row.id);
    if (added) added = added.filter((c) => c.id !== row.id);
    if (row.status !== 'added') cards.push(row);
    else if (added) added.unshift(row);
    // Same order as the database: by when a card joined its queue. Stable, so samples stay put.
    cards.sort((a, b) => (a.moved_at < b.moved_at ? -1 : a.moved_at > b.moved_at ? 1 : (a.seq || 0) - (b.seq || 0)));
  }

  async function change(card, patch) {
    if (!signedIn) return put({ ...card, ...patch, ...(patch.status && { moved_at: new Date().toISOString() }) });
    // Only if it's still in the queue it was opened from.
    const [row] = await db(`cards?id=eq.${card.id}&status=eq.${card.status}`, { method: 'PATCH', body: patch });
    if (row) return put(row);
    await refresh();
    draw();
    throw new Error('That card moved in the meantime.');
  }

  async function remove(card) {
    if (signedIn) await server('delete', { id: card.id });
    cards = cards.filter((c) => c.id !== card.id);
    if (added) added = added.filter((c) => c.id !== card.id);
  }

  async function endBatch(batch) {
    await db(`batches?id=eq.${batch.id}`, { method: 'DELETE', prefer: 'return=minimal' });
    batches = batches.filter((b) => b.id !== batch.id);
  }

  function needSignIn() {
    if (!signedIn) throw new Error('These are examples. Sign in to do that with your own cards.');
  }

  // ---------- Bottom sheets ----------

  function openSheet(title, ...content) {
    sheet.replaceChildren(
      h('div', { class: 'sheet-head' }, h('h2', { id: 'sheet-title' }, title), h('button', { class: 'plain', type: 'button', onclick: () => sheet.close() }, 'Close')),
      ...content.flat().filter(Boolean));
    if (!sheet.open) sheet.showModal();
  }
  sheet.addEventListener('click', (e) => e.target === sheet && sheet.close()); // A tap outside.
  sheet.addEventListener('close', () => {
    stopSound();
    onSetup = null;
    sheet.replaceChildren();
    draw();
  });

  // ---------- Sound ----------

  let sound = null;
  function stopSound() {
    if (sound) sound.pause();
    sound = null;
    if (window.speechSynthesis) speechSynthesis.cancel();
  }

  const PARTS = {
    word: { name: 'Word', text: 'expression', url: 'audio_word_url' },
    sentence: { name: 'Sentence', text: 'example_jpn', url: 'audio_sentence_url' },
  };

  async function play(card, part) {
    stopSound();
    const { text, url } = PARTS[part];
    if (card[url]) {
      sound = new Audio(card[url]);
      return sound.play();
    }
    if (!window.speechSynthesis) throw new Error('This browser has no voice of its own.');
    const speech = new SpeechSynthesisUtterance(Cards.spoken(card[text]));
    speech.lang = 'ja-JP';
    speechSynthesis.speak(speech);
  }

  const playButton = (card, part) =>
    h('button', {
      class: `play${card[PARTS[part].url] ? ' recorded' : ''}`, type: 'button', onclick: doing(() => play(card, part)),
      'aria-label': `Play the ${part} (${card[PARTS[part].url] ? 'recording' : "device's voice"})`,
    }, '▶\uFE0E');

  function audioSheet(card) {
    if (!setup) onSetup = () => audioSheet(card);
    const voices = (setup && setup.voices) || [];
    // Kept in the database, so the cards Claude makes use it too.
    const choose = () => {
      setup.voice = voice.value;
      db('rpc/choose_voice', { method: 'POST', body: { new_voice: voice.value } }).catch((e) => toast(e.message));
    };
    const voice = h('select', { id: 'voice', onchange: choose }, voices.map((v) => h('option', { value: v.id, selected: v.id === setup.voice }, v.name)));
    const record = (parts) => doing(async (button) => {
      needSignIn();
      const label = button.textContent;
      button.textContent = 'Recording…';
      try {
        for (const part of parts) put(await server('audio', { id: card.id, part, voice: voice.value }));
      } finally {
        button.textContent = label;
      }
      audioSheet(find(card.id));
      await play(find(card.id), parts[0]);
    });
    // Without a recording, Anki reads the field with the phone's own voice.
    const clear = (part) => doing(async () => {
      stopSound();
      await change(card, { [PARTS[part].url]: null });
      audioSheet(find(card.id));
    });
    const parts = Object.keys(PARTS).filter((part) => card[PARTS[part].text]);
    openSheet('Audio',
      h('ul', { class: 'rows' }, parts.map((part) => h('li', null,
        playButton(card, part),
        h('span', null, h('strong', null, PARTS[part].name), h('span', { class: 'muted small' }, card[PARTS[part].url] ? 'Recorded' : "Your device's voice")),
        card[PARTS[part].url] && h('button', { type: 'button', onclick: clear(part), 'aria-label': `Remove the ${part} recording` }, 'Remove'),
        voices.length > 0 && h('button', { type: 'button', onclick: record([part]) }, card[PARTS[part].url] ? 'Record again' : 'Record')))),
      voices.length
        ? [h('label', { class: 'field', for: 'voice' }, 'Voice', voice),
          h('button', { class: 'primary wide', type: 'button', onclick: record(parts) }, parts.length > 1 ? 'Record both' : 'Record')]
        : h('p', { class: 'muted small' }, notConnected('ElevenLabs', 'Cards use your device’s Japanese voice until then.')));
  }

  function notConnected(name, meanwhile) {
    if (!signedIn) return `Sign in to use ${name}. ${meanwhile}`;
    if (!setup) return 'Checking what’s connected…';
    return `${setup.problem || `${name} isn’t connected yet.`} ${meanwhile}`;
  }

  // ---------- Pictures ----------

  const SITES = {
    irasutoya: ['Irasutoya', 'https://www.irasutoya.com/'],
    wikipedia: ['Wikipedia', 'https://ja.wikipedia.org/'],
    pixabay: ['Pixabay', 'https://pixabay.com/'],
  };

  function pictureSheet(card) {
    if (!setup) onSetup = () => pictureSheet(card);
    const sources = signedIn && setup ? Object.keys(SITES).filter((name) => name === 'wikipedia' || setup.pictures.includes(name)) : [];
    let source = sources[0];
    // Pixabay's tags work best in English.
    const suggested = { irasutoya: word(card), wikipedia: word(card), pixabay: card.meaning.split(/[;,(]/)[0].trim() || word(card) };
    const emoji = h('div', { class: 'emoji', hidden: '' });
    const found = h('div', { class: 'found' });
    const input = h('input', { type: 'search', id: 'search', value: suggested[source] || '', enterkeyhint: 'search', autocomplete: 'off' });
    const pills = h('div', { class: 'pills', role: 'radiogroup', 'aria-label': 'Search in' }, sources.map((name) => h('label', null,
      h('input', { type: 'radio', name: 'source', value: name, checked: name === source, onchange: () => { choose(name); search(); } }), h('span', null, SITES[name][0]))));

    const use = async (work) => {
      needSignIn();
      put(await work());
      sheet.close();
    };
    const save = (picture, type) => use(async () => server(`upload?id=${card.id}`, await shrink(await picture, type)));
    // The server fetches pictures from sites that don't let a page do it.
    const pick = {
      irasutoya: (url) => use(() => server('picture', { id: card.id, url })),
      pixabay: (url) => use(() => server('picture', { id: card.id, url })),
      wikipedia: (url) => save(download(url).then((res) => res.blob())),
      emoji: (url) => save(emojiPicture(url), 'image/png'),
    };
    const choices = (from, results) => results.map((p) => h('button', { type: 'button', 'aria-label': p.title, onclick: doing(() => pick[from](p.url)) },
      h('img', { src: p.thumb, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' })));

    function choose(name) {
      if (input.value.trim() === suggested[source]) input.value = suggested[name];
      source = name;
      pills.querySelector(`[value=${name}]`).checked = true;
    }
    async function searchEmoji(q) {
      const results = await (Object.values(suggested).includes(q) ? Emoji.search(word(card), card.meaning) : Emoji.search(q, q));
      if (q !== input.value.trim()) return;
      emoji.replaceChildren(...choices('emoji', results.map(({ name, url }) => ({ title: name, thumb: url, url }))));
      emoji.hidden = !results.length;
    }
    async function search() {
      const [from, q] = [source, input.value.trim()];
      const say = (...text) => found.replaceChildren(h('p', { class: 'muted small' }, ...text));
      searchEmoji(q);
      if (!q) return say('Type something to search for.');
      say('Searching…');
      let results;
      try {
        results = await (from === 'wikipedia' ? searchWikipedia(q) : server(`pictures?source=${from}&q=${encodeURIComponent(q)}`));
      } catch (e) {
        return say(e.message);
      }
      if (from !== source || q !== input.value.trim()) return; // A newer search is on its way.
      if (!results.length && from === 'irasutoya' && q === suggested.irasutoya) {
        choose(sources.includes('pixabay') ? 'pixabay' : 'wikipedia');
        return search();
      }
      if (!results.length) return say(`${SITES[from][0]} has nothing for “${q}”. Try a simpler word, or something from the sentence.`);
      found.replaceChildren(
        h('div', { class: 'grid' }, choices(from, results)),
        h('p', { class: 'muted small' }, 'Pictures from ', h('a', { href: SITES[from][1], target: '_blank', rel: 'noopener' }, SITES[from][0]),
          ', emoji from ', h('a', { href: 'https://github.com/jdecked/twemoji', target: '_blank', rel: 'noopener' }, 'Twemoji')));
    }

    async function paste() {
      needSignIn();
      const items = await navigator.clipboard.read().catch(() => []); // Refused, or nothing there.
      for (const item of items) {
        const type = item.types.find((t) => t.startsWith('image/'));
        if (type) return save(item.getType(type));
      }
      throw new Error('There’s no picture to paste. Hold a picture in Safari and tap Copy first.');
    }
    const canPaste = navigator.clipboard && navigator.clipboard.read;
    const file = h('input', { type: 'file', accept: 'image/*', id: 'file', class: 'hidden-input', onchange: () => {
      if (!file.files[0]) return;
      toast('Uploading…');
      save(file.files[0]).catch((e) => toast(e.message));
    } });

    openSheet('Picture',
      sources.length
        ? [h('form', { class: 'search', onsubmit: (e) => { e.preventDefault(); input.blur(); search(); } },
          h('label', { class: 'visually-hidden', for: 'search' }, 'Search for a picture'), input, h('button', null, 'Search')), emoji, pills]
        : h('p', { class: 'muted small' }, notConnected('picture search', '')),
      found,
      h('div', { class: 'actions' },
        canPaste && h('button', { type: 'button', onclick: doing(paste) }, 'Paste a picture'),
        h('label', { class: 'button', for: 'file' }, 'Upload a photo'), file,
        card.image_url && h('button', { type: 'button', onclick: doing(async () => { await change(card, { image_url: null }); sheet.close(); }) }, 'Remove picture')));
    if (sources.length) search();
  }

  async function download(url) {
    const res = await fetch(url, { referrerPolicy: 'no-referrer' }).catch(() => null);
    if (!res || !res.ok) throw new Error(`Couldn’t reach ${new URL(url).hostname}. Wait a moment, then try again.`);
    return res;
  }

  // The main picture of each matching article. Only freely licensed ones, which is Wikipedia's default.
  async function searchWikipedia(q) {
    const language = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(q) ? 'ja' : 'en';
    const res = await download(`https://${language}.wikipedia.org/w/api.php?${new URLSearchParams({
      action: 'query', format: 'json', formatversion: 2, origin: '*',
      generator: 'search', gsrsearch: q, gsrlimit: 12, prop: 'pageimages', piprop: 'thumbnail', pithumbsize: 500, pilimit: 12,
    })}`);
    const { query } = await res.json();
    return ((query && query.pages) || []).filter((page) => page.thumbnail).sort((a, b) => a.index - b.index)
      .map((page) => ({ title: page.title, thumb: page.thumbnail.source, url: page.thumbnail.source }));
  }

  // Twemoji are drawings without a size of their own.
  async function emojiPicture(url) {
    const svg = await (await download(url)).text();
    return new Blob([svg.replace('<svg ', '<svg width="512" height="512" ')], { type: 'image/svg+xml' });
  }

  // Claude chooses an emoji by its character. Anki needs a PNG, so it's drawn here the first time its card is seen.
  const drawn = new Set();
  async function drawEmoji() {
    for (const { id, image_url: url, status } of cards) {
      if (!Emoji.isDrawing(url) || status === 'editing' || drawn.has(id + url)) continue;
      drawn.add(id + url); // Once, even if it fails. The next visit tries again.
      try {
        const picture = await shrink(await emojiPicture(url), 'image/png');
        if ((find(id) || {}).image_url !== url) continue; // Changed in the meantime.
        put(await server(`upload?id=${id}`, picture));
        if (!busy()) draw();
      } catch (e) {}
    }
  }

  // Phone photos are huge and can carry the place they were taken. Redrawing fixes both. PNG keeps a see-through background.
  async function shrink(file, type = 'image/jpeg') {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode().catch(() => { throw new Error("This browser can't open that file as a picture."); });
      const scale = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = h('canvas', { width: Math.round(img.naturalWidth * scale), height: Math.round(img.naturalHeight * scale) });
      const ink = canvas.getContext('2d');
      if (type === 'image/jpeg') {
        ink.fillStyle = '#fff';
        ink.fillRect(0, 0, canvas.width, canvas.height);
      }
      ink.drawImage(img, 0, 0, canvas.width, canvas.height);
      return await new Promise((done) => canvas.toBlob(done, type, 0.88));
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // ---------- Text, notes and deleting ----------

  function textSheet(card) {
    const area = (name, label, value, attrs) => h('label', { class: 'field' }, h('span', null, label), h('textarea', { name, rows: 1, ...attrs }, value));
    const japanese = (name, label, value, attrs) => {
      const preview = h('p', { class: 'preview', lang: 'ja' }, furigana(value));
      const field = area(name, label, value, { lang: 'ja', autocapitalize: 'off', oninput: (e) => preview.replaceChildren(...furigana(e.target.value)), ...attrs });
      return h('div', { class: 'field' }, field, preview);
    };
    const form = h('form', {
      onsubmit: doing(async () => {
        const f = form.elements;
        const line = (field) => field.value.replace(/\s+/g, ' ').trim();
        const patch = { expression: Cards.tidy(f.expression.value), meaning: line(f.meaning), example_jpn: Cards.tidy(f.example_jpn.value), example: line(f.example) };
        if (!patch.expression || !patch.meaning) throw new Error('A card needs a word and a meaning.');
        await change(card, patch);
        sheet.close();
      }),
    },
    japanese('expression', 'Word', card.expression, { maxlength: 200, required: '' }),
    area('meaning', 'Meaning', card.meaning, { maxlength: 500, required: '' }),
    japanese('example_jpn', 'Sentence', card.example_jpn, { rows: 2, maxlength: 1000 }),
    area('example', 'Sentence in English', card.example, { rows: 2, maxlength: 1000 }),
    h('p', { class: 'muted small' }, 'Write furigana as 漬物[つけもの]. The spaces Anki needs are added for you.'),
    h('button', { class: 'primary wide' }, 'Save'));
    openSheet('Edit text', form);
  }

  function noteSheet(card) {
    const moving = card.status !== 'needs_edit';
    const note = h('textarea', { name: 'note', rows: 3, maxlength: 1000, required: '', placeholder: 'Use a simpler sentence' }, moving ? '' : card.note);
    openSheet('What should Claude change?', h('form', {
      onsubmit: doing(async () => {
        const text = note.value.trim();
        if (!text) throw new Error('Say what to change.');
        await change(card, { note: text, status: 'needs_edit' });
        if (moving) toast(`${word(card)} moved to Needs edit.`);
        sheet.close();
      }),
    }, h('label', { class: 'field' }, h('span', { class: 'visually-hidden' }, 'Note'), note),
    h('button', { class: 'primary wide' }, moving ? 'Move to Needs edit' : 'Save note')));
    note.focus();
  }

  function deleteSheet(card) {
    openSheet(`Delete ${word(card)}?`,
      h('p', null, 'This deletes the card, its picture and its audio for good. A card already in Anki stays there.'),
      h('div', { class: 'actions' },
        h('button', { type: 'button', onclick: () => sheet.close() }, 'Keep it'),
        h('button', {
          class: 'primary', type: 'button', onclick: doing(async () => {
            await remove(card);
            toast(`${word(card)} deleted.`);
            sheet.close();
            if (location.hash.startsWith('#card/')) goBack(card.status);
          }),
        }, 'Delete')));
  }

  // ---------- Anki ----------

  // The last card sent to Anki, kept through a reload, so the page can ask what happened to it.
  const SENT = 'anki-jp-vocab.sent';
  const sent = {
    get: () => { try { return sessionStorage.getItem(SENT); } catch (e) { return null; } },
    set: (id) => { try { id ? sessionStorage.setItem(SENT, id) : sessionStorage.removeItem(SENT); } catch (e) {} },
  };

  const here = location.origin + location.pathname;
  const ankiLink = (card, again) => Cards.ankiUrl({
    expression: card.expression, meaning: card.meaning, exampleJpn: card.example_jpn, example: card.example,
    image: card.image_url, audioWord: card.audio_word_url, audioSentence: card.audio_sentence_url,
  }, { back: `${here}#done/${card.id}`, again });
  const addButton = (card, label, again) =>
    h('a', { class: 'button primary', href: ankiLink(card, again), onclick: () => sent.set(card.id) }, label);

  // Anki opens the page at #done/<id> once it has the card.
  async function markAdded(id) {
    sent.set(null);
    const card = find(id);
    if (card && card.status === 'review') await change(card, { status: 'added' });
    toast(card ? `✓ ${word(card)} is in Anki.` : '✓ Added to Anki.');
  }

  // Back from Anki without that: it was cancelled, or Anki refused the card, which it doesn't report.
  function askWhatHappened() {
    const card = find(sent.get());
    if (!card || card.status !== 'review' || sheet.open) return;
    sent.set(null);
    openSheet(`Did Anki add ${word(card)}?`,
      h('p', null, 'Anki didn’t say. It refuses a word it already has.'),
      h('div', { class: 'actions stack' },
        h('button', { type: 'button', onclick: doing(async () => { await markAdded(card.id); sheet.close(); }) }, 'Yes, mark it as added'),
        h('a', { class: 'button', href: ankiLink(card, true), onclick: () => { sent.set(card.id); sheet.close(); } }, 'Add it even if Anki has it'),
        h('button', { class: 'plain', type: 'button', onclick: () => sheet.close() }, 'No, keep it here')));
  }

  // ---------- Claude ----------

  const claudeReady = () => Boolean(signedIn && setup && setup.claude);
  const watch = (batch) => /^https:\/\/claude\.ai\//.test(batch.session_url || '') && h('a', { href: batch.session_url, target: '_blank', rel: 'noopener' }, 'Watch');
  const lines = (text) => text.split('\n').filter((l) => l.trim()).length;

  async function sendToClaude(words) {
    needSignIn();
    await server('claude', words ? { words } : {});
    await refresh();
  }

  // Word lists Claude is turning into cards, shown above the cards to review.
  function wordBatches() {
    return batches.filter((b) => b.words).map((batch) => {
      const late = Date.now() - new Date(batch.started_at) > EXPIRES;
      return h('div', { class: 'notice' }, late
        ? [h('p', null, `Claude didn’t finish your ${plural(lines(batch.words), 'line')} of words.`),
          h('div', { class: 'actions' },
            h('button', { type: 'button', onclick: doing(async () => { await sendToClaude(batch.words); await endBatch(batch); draw(); }) }, 'Try again'),
            h('button', { class: 'plain', type: 'button', onclick: doing(async () => { await endBatch(batch); draw(); }) }, 'Forget them'))]
        : h('p', null, `Claude is making cards from ${plural(lines(batch.words), 'line')}, sent ${ago(batch.started_at)}. `, watch(batch)));
    });
  }

  // ---------- Screens ----------

  const QUEUES = [
    ['review', 'Needs review'],
    ['needs_edit', 'Needs edit'],
    ['editing', 'Being edited'],
    ['added', 'Added'],
  ];
  const goBack = (status) => { location.hash = `#${status}`; };

  const top = (link) => h('div', { class: 'top' }, link || h('a', { class: 'back', href: '../../' }, '← Coding playground'),
    !link && h('a', { class: 'back', href: '#new' }, 'Add words'));

  const tabs = (current) => h('nav', { class: 'tabs', 'aria-label': 'Queues' }, QUEUES.map(([status, name]) =>
    h('a', { href: `#${status}`, 'aria-current': status === current ? 'page' : null },
      h('strong', null, status === 'added' ? '✓' : String(queue(status).length)), h('span', null, name))));

  const signInNotice = () => !signedIn && Account.available && h('div', { class: 'notice row' },
    h('p', null, 'These are examples. Your own cards are saved to your account.'),
    h('a', { class: 'button', href: '../../account/?from=anki-jp-vocab/review' }, 'Sign in'));

  const empty = (title, text, ...more) => h('div', { class: 'empty' }, h('h2', null, title), h('p', { class: 'muted' }, text), ...more);

  // One whole card. `tools` is false while Claude has it.
  function cardView(card, tools = true) {
    return h('article', { class: 'flash' },
      card.image_url
        ? h('img', { class: 'picture', src: card.image_url, alt: `Picture for ${word(card)}`, referrerpolicy: 'no-referrer' })
        : h('div', { class: 'picture none' }, tools ? h('button', { class: 'plain', type: 'button', onclick: () => pictureSheet(card) }, 'Add a picture') : 'No picture'),
      h('div', { class: 'words' },
        h('div', { class: 'line' }, h('h2', { class: 'expression', lang: 'ja' }, furigana(card.expression)), playButton(card, 'word')),
        h('p', { class: 'meaning' }, card.meaning),
        card.example_jpn && h('div', { class: 'line example' }, h('p', { lang: 'ja' }, furigana(card.example_jpn)), playButton(card, 'sentence')),
        card.example && h('p', { class: 'muted' }, card.example),
        card.note && h('p', { class: 'note' }, h('strong', null, card.status === 'review' ? 'You asked: ' : 'Note: '), card.note)),
      tools && h('div', { class: 'tools' },
        h('button', { type: 'button', onclick: () => textSheet(card) }, 'Text'),
        h('button', { type: 'button', onclick: () => pictureSheet(card) }, 'Picture'),
        h('button', { type: 'button', onclick: () => audioSheet(card) }, 'Audio'),
        h('button', { type: 'button', onclick: () => deleteSheet(card) }, 'Delete')));
  }

  function reviewScreen() {
    const list = queue('review');
    position = Math.max(0, Math.min(position, list.length - 1));
    const card = list[position];
    if (!card) {
      return [...wordBatches(), empty('Nothing to review', 'Send Claude some words, and the cards it makes will wait here.', h('a', { class: 'button primary', href: '#new' }, 'Add words'))];
    }
    const step = (by) => () => { position += by; stopSound(); draw(); };
    return [
      ...wordBatches(),
      cardView(card),
      h('div', { class: 'pager' },
        h('button', { class: 'plain', type: 'button', disabled: position === 0, onclick: step(-1) }, '← Previous'),
        h('span', { class: 'muted small' }, `${position + 1} of ${list.length}`),
        h('button', { class: 'plain', type: 'button', disabled: position === list.length - 1, onclick: step(1) }, 'Next →')),
      h('div', { class: 'decide' },
        h('button', { type: 'button', onclick: () => noteSheet(card) }, 'Needs edit'),
        addButton(card, 'Add to Anki')),
    ];
  }

  const list = (items) => h('ul', { class: 'list' }, items.map((card) => h('li', null, h('a', { href: `#card/${card.id}` },
    h('strong', { lang: 'ja' }, word(card)), h('span', { class: 'muted' }, card.meaning),
    card.note && card.status !== 'added' && h('span', { class: 'small' }, `“${card.note}”`)))));

  function needsEditScreen() {
    const items = queue('needs_edit');
    if (!items.length) return empty('No edits waiting', 'When a card isn’t right, tap Needs edit and say why. Claude fixes them together.');
    return [
      list(items),
      h('div', { class: 'decide' }, h('button', {
        class: 'primary', type: 'button', disabled: signedIn && !claudeReady(),
        onclick: doing(async () => { await sendToClaude(); location.hash = '#editing'; }),
      }, `Send ${items.length > 50 ? 'the first 50' : items.length} to Claude`)),
      signedIn && !claudeReady() && h('p', { class: 'muted small' }, notConnected('Claude', 'You can still change the cards yourself.')),
    ];
  }

  function editingScreen() {
    const working = batches.filter((b) => queue('editing').some((c) => c.batch_id === b.id)); // Not one whose cards were all taken back.
    if (!working.length) return empty('Claude isn’t editing anything', 'Cards you send to Claude wait here until they’re fixed.');
    return working.map((batch) => h('section', null,
      h('div', { class: 'section-head' },
        h('h2', null, `Sent ${ago(batch.started_at)}`), watch(batch),
        h('button', { class: 'plain', type: 'button', onclick: doing(async () => { await endBatch(batch); await refresh(); draw(); }) }, 'Take all back')),
      list(queue('editing').filter((c) => c.batch_id === batch.id))));
  }

  let lookup = '';
  function addedScreen() {
    if (!added) {
      loadAdded().then(draw, (e) => toast(e.message));
      return h('p', { class: 'muted' }, 'Loading…');
    }
    if (!added.length) return empty('Nothing added yet', 'Cards you add to Anki are kept here, so you can send one again.');
    const results = h('div');
    const search = () => {
      const q = lookup.trim().toLowerCase();
      const hits = added.filter((c) => [word(c), c.expression, c.meaning].some((text) => text.toLowerCase().includes(q)));
      results.replaceChildren(hits.length ? list(hits.slice(0, 100)) : h('p', { class: 'muted' }, 'No card matches.'));
    };
    search();
    return [
      h('input', { type: 'search', value: lookup, placeholder: 'Find a word', 'aria-label': 'Find a word', oninput: (e) => { lookup = e.target.value; search(); } }),
      results,
    ];
  }

  // A card opened from one of the lists.
  function cardScreen(card) {
    const [status, name] = QUEUES.find(([s]) => s === card.status);
    const move = (to, message) => doing(async () => { await change(card, { status: to }); toast(message); goBack(status); });
    const decide = {
      review: () => [h('button', { type: 'button', onclick: () => noteSheet(card) }, 'Needs edit'), addButton(card, 'Add to Anki')],
      needs_edit: () => [
        h('button', { type: 'button', onclick: () => noteSheet(card) }, 'Change note'),
        h('button', { class: 'primary', type: 'button', onclick: move('review', `${word(card)} is back in Needs review.`) }, 'Back to review')],
      editing: () => [h('button', { class: 'primary', type: 'button', onclick: move('needs_edit', `${word(card)} is back in Needs edit.`) }, 'Take back')],
      added: () => [addButton(card, 'Send again', true)],
    }[status]();
    return [top(h('a', { class: 'back', href: `#${status}` }, `← ${name}`)), cardView(card, status !== 'editing'), h('div', { class: 'decide' }, decide)];
  }

  function newScreen() {
    const words = h('textarea', { rows: 10, maxlength: 20000, required: '', lang: 'ja', placeholder: 'ひま　free\n漬物　つけもの\n鳥　とり　bird' });
    const ready = !signedIn || claudeReady();
    return [
      top(h('a', { class: 'back', href: '#review' }, '← Cards')),
      h('h1', null, 'Add words', h('span', { class: 'dot' }, '.')),
      h('form', {
        class: 'new',
        onsubmit: doing(async () => {
          if (!words.value.trim()) throw new Error('Paste some words first.');
          await sendToClaude(words.value.trim());
          words.value = '';
          location.hash = '#review';
        }),
      },
      h('label', { class: 'field' }, h('span', null, 'Paste a list in any format. Claude makes a card for each word.'), words),
      h('button', { class: 'primary wide', disabled: !ready }, 'Send to Claude'),
      !ready && h('p', { class: 'muted small' }, notConnected('Claude', ''))),
      signedIn && setup && h('section', { class: 'key' },
        h('h2', null, 'From any Claude chat'),
        h('p', null, 'Connect Claude once, then ask for cards in any chat. ', setup.key_made_at
          ? `You made a key on ${new Date(setup.key_made_at).toLocaleDateString()}. A new one turns it off.` : 'It can’t sign in as you or delete anything.'),
        h('button', { type: 'button', onclick: doing(makeKey) }, setup.key_made_at ? 'Make a new key' : 'Connect Claude')),
    ];
  }

  async function makeKey() {
    const key = await db('rpc/make_key', { method: 'POST', body: {} });
    setup.key_made_at = new Date().toISOString();
    const copy = (name, value) => h('div', { class: 'copy' }, h('strong', null, name), h('code', null, value),
      h('button', { type: 'button', 'aria-label': `Copy the ${name.toLowerCase()}`, onclick: doing(async (button) => { await navigator.clipboard.writeText(value); button.textContent = 'Copied'; }) }, 'Copy'));
    openSheet('Connect Claude',
      h('p', null, 'On ', h('a', { href: 'https://claude.ai/customize/connectors', target: '_blank', rel: 'noopener' }, 'claude.ai/customize/connectors'),
        ', add a custom connector with this address. For the sign-in, choose API key.'),
      copy('Address', `${Account.serverAddress('ankijpvocab')}/mcp`),
      copy('Key', key),
      h('p', { class: 'muted small' }, 'The key is shown only once, and never belongs in a chat. For Claude Code, save it in your environment’s network secrets instead.'));
  }

  // Cards Claude made in a chat, carried in the link after #cards=
  function readLinkedCards(text) {
    const made = JSON.parse(decodeURIComponent(text));
    const clean = (value) => String(value || '').trim();
    const good = (Array.isArray(made) ? made : [made]).map((c) => ({
      expression: Cards.tidy(clean(c.expression)), meaning: clean(c.meaning), example_jpn: Cards.tidy(clean(c.exampleJpn)), example: clean(c.example),
    })).filter((c) => c.expression && c.meaning);
    if (!good.length) throw new Error('no cards');
    return good;
  }

  function linkedScreen(text) {
    let made;
    try {
      made = readLinkedCards(text);
    } catch (e) {
      return [top(h('a', { class: 'back', href: '#review' }, '← Cards')), empty('This link has no cards in it', 'Ask Claude to make the link again.')];
    }
    return [
      top(h('a', { class: 'back', href: '#review' }, '← Cards')),
      h('h1', null, `Save ${plural(made.length, 'card')}?`),
      h('ul', { class: 'list' }, made.map((card) => h('li', null, h('div', null, h('strong', { lang: 'ja' }, word(card)), h('span', { class: 'muted' }, card.meaning))))),
      h('div', { class: 'decide' }, signedIn
        ? h('button', {
          class: 'primary', type: 'button', onclick: doing(async () => {
            await db('cards', { method: 'POST', body: made });
            await refresh();
            position = queue('review').length - made.length;
            history.replaceState(null, '', '#review'); // So reloading doesn't save them twice.
            draw();
          }),
        }, 'Save to Needs review')
        : h('a', { class: 'button primary', href: '../../account/?from=anki-jp-vocab/review' }, 'Sign in to save them')),
      !signedIn && h('p', { class: 'muted small' }, 'Then open the link again.'),
    ];
  }

  function draw() {
    const [route, id] = location.hash.slice(1).split(/[/=](.*)/s);
    let screen;
    if (failure) {
      screen = [top(), h('h1', null, 'Anki cards', h('span', { class: 'dot' }, '.')),
        empty('Your cards didn’t load', failure, h('button', { class: 'primary', type: 'button', onclick: start }, 'Try again'), h('a', { class: 'button', href: '../../account/?from=anki-jp-vocab/review' }, 'Sign in'))];
    } else if (!cards) screen = [top(), h('h1', null, 'Anki cards', h('span', { class: 'dot' }, '.')), h('p', { class: 'muted' }, 'Loading…')];
    else if (route === 'new') screen = newScreen();
    else if (route === 'cards') screen = linkedScreen(id);
    else if (route === 'card' && find(id)) screen = cardScreen(find(id));
    else {
      const [status] = QUEUES.find(([s]) => s === route) || QUEUES[0];
      const show = { review: reviewScreen, needs_edit: needsEditScreen, editing: editingScreen, added: addedScreen }[status];
      screen = [top(), h('h1', null, 'Anki cards', h('span', { class: 'dot' }, '.')), signInNotice(), tabs(status), show()];
    }
    main.replaceChildren(...screen.flat().filter(Boolean));
  }

  // ---------- Starting, and keeping up with Claude and other tabs ----------

  // Not while something is being typed, so nothing is lost.
  const busy = () => sheet.open || Boolean(main.querySelector('form')) || document.activeElement.matches('input');

  async function catchUp() {
    if (!signedIn || document.hidden || failure || busy()) return;
    try {
      await refresh();
      if (!busy()) draw();
    } catch (e) {} // The next try may work.
  }

  async function start() {
    failure = '';
    cards = null;
    draw();
    try {
      signedIn = Boolean(Account.available && Account.remembered());
      if (signedIn) await refresh(); // Fails if the sign-in has run out.
      else cards = SAMPLES.slice();
    } catch (e) {
      failure = e.message;
      return draw();
    }
    const done = location.hash.match(/^#done\/(.+)/);
    if (done) {
      history.replaceState(null, '', '#review'); // So reloading doesn't say it again.
      await markAdded(done[1]).catch((e) => toast(e.message));
    }
    draw();
    if (signedIn) {
      setup = await server('setup').catch((e) => ({ pictures: [], voices: [], claude: false, problem: e.message }));
      const words = main.querySelector('.new textarea');
      if (sheet.open && onSetup) onSetup();
      else if (!busy() || (words && !words.value)) draw();
    }
  }

  window.addEventListener('hashchange', () => {
    if (location.hash.startsWith('#done/')) return start();
    stopSound();
    draw();
    scrollTo(0, 0);
  });
  document.addEventListener('visibilitychange', async () => {
    // Anki's confirmation opens in a tab of its own, which may still be saving.
    if (sent.get()) await new Promise((done) => setTimeout(done, 1500));
    if (document.hidden) return;
    await catchUp();
    askWhatHappened();
  });
  window.addEventListener('pageshow', (e) => e.persisted && catchUp());
  setInterval(() => batches.length && catchUp(), 15000);
  start();
})();
