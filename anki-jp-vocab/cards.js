/* Card rules shared by the pages, the server and the tests: furigana, spoken text, and the AnkiMobile link. */
const Cards = (function () {
  'use strict';

  // Must match MODEL_NAME and DECK_NAME in app.py.
  const NOTE_TYPE = 'Japanese Vocab AI Gen';
  const DECK = '1 Japanese::Japanese Vocab AI Gen';

  // Field here -> parameter AnkiMobile expects (case-sensitive).
  const FIELDS = {
    expression: 'fldExpression',
    meaning: 'fldMeaning',
    exampleJpn: 'fldExampleJpn',
    example: 'fldExample',
    image: 'fldImage',
    audioWord: 'fldAudioWord',
    audioSentence: 'fldAudioSentence',
    tags: 'tags',
  };

  // Splits "ご 飯[はん]に" into { text: 'ご' }, { text: '飯', reading: 'はん' }, { text: 'に' }.
  // A reading covers the kanji and digits right before it, or everything after a space if that ends in kana.
  const BASE = '\\p{Script=Han}〆ヶヵ0-9０-９';
  const PART = new RegExp(
    `([${BASE}]+|(?<=^|\\s)[^\\s\\[\\]]*[^\\s\\[\\]${BASE}])\\[([^\\[\\]]*)\\]|\\[[^\\]]*\\]|\\s+|[^\\s]`, 'gu');
  const LATIN = /[A-Za-z0-9]/;

  function parts(text) {
    const source = String(text || '').trim();
    const out = [];
    for (const m of source.matchAll(PART)) {
      const last = out[out.length - 1];
      if (m[2]) {
        out.push({ text: m[1], reading: m[2] });
        continue;
      }
      let plain = m[1] || m[0];
      if (plain[0] === '[') continue; // a reading with nothing to sit on
      // Spaces only mark where furigana starts, except between English words.
      if (/^\s/.test(plain)) plain = LATIN.test(source[m.index - 1]) && LATIN.test(source[m.index + plain.length]) ? ' ' : '';
      if (!plain) continue;
      if (last && !last.reading) last.text += plain;
      else out.push({ text: plain });
    }
    return out;
  }

  // As Anki needs it: one half-width space before each reading's kanji, unless it starts the field, and none elsewhere.
  const tidy = (text) =>
    parts(text).map((p, i) => (p.reading ? `${i ? ' ' : ''}${p.text}[${p.reading}]` : p.text)).join('');

  // As a voice should read it: the original Japanese, without furigana, brackets or added spaces.
  const spoken = (text) => parts(text).map((p) => p.text).join('');

  // encodeURIComponent, not URLSearchParams: Anki needs spaces as %20, not +.
  const query = (params) => params.map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('&');

  // Opens AnkiMobile and adds the card. Anki opens `back` once it has. `again` allows a word Anki already has.
  function ankiUrl(card, { back, again } = {}) {
    const value = (key) => (key === 'expression' || key === 'exampleJpn' ? tidy(card[key]) : card[key]);
    return 'anki://x-callback-url/addnote?' + query([
      ['type', NOTE_TYPE],
      ['deck', DECK],
      ...Object.keys(FIELDS).filter((key) => card[key]).map((key) => [FIELDS[key], value(key)]),
      ...(again ? [['dupes', '1']] : []),
      ...(back ? [['x-success', back]] : []),
    ]);
  }

  return { DECK, FIELDS, parts, tidy, spoken, query, ankiUrl };
})();
if (typeof module !== 'undefined') module.exports = Cards;
