/* Finds emoji for a word. The list, emoji.json, is made by emoji.build.mjs. */
const Emoji = (function () {
  'use strict';

  // One file per emoji, named by its code. Made to match emoji.json, so keep this version the same as there.
  const PICTURES = 'https://cdn.jsdelivr.net/npm/@twemoji/svg@15.0.0/';
  // Twemoji leaves out the "show as emoji" mark, except in joined emoji.
  function address(emoji) {
    const codes = [...emoji].map((c) => c.codePointAt(0).toString(16));
    return `${PICTURES}${(codes.includes('200d') ? codes : codes.filter((c) => c !== 'fe0f')).join('-')}.svg`;
  }
  const isDrawing = (url) => String(url || '').startsWith(PICTURES);

  // Too common in meanings to say anything about the picture.
  const SMALL_WORDS = new Set('a an and at be by do for from get go have in is it japanese make not of on one or out someone something that the to up very with'.split(' '));

  // Each row is [code, Japanese words, English words], with the emoji's name first.
  function find(rows, japanese, english, limit = 8) {
    const found = new Set();
    const add = (column, word) => rows
      .map((row) => ({ row, at: row[column].indexOf(word) }))
      .filter((hit) => hit.at >= 0)
      .sort((a, b) => a.at - b.at)
      .forEach((hit) => found.add(hit.row));

    add(1, japanese.trim());
    const meanings = english.toLowerCase().split(/[;,/()]/).map((m) => m.trim().replace(/^(to|an?|the) /, '')).filter(Boolean);
    for (const meaning of meanings) add(2, meaning);
    if (!found.size) {
      // Nothing for "Japanese pickles" as a whole, so try each word, also without its plural s.
      for (const word of meanings.join(' ').split(/\s+/)) {
        if (!SMALL_WORDS.has(word)) [word, word.replace(/s$/, '')].forEach((w) => add(2, w));
      }
    }
    return [...found].slice(0, limit).map(([code, , [name]]) => ({ name, url: `${PICTURES}${code}.svg` }));
  }

  let list;
  async function search(japanese, english) {
    list = list || fetch('emoji.json').then((res) => res.json()).then((rows) => rows.map(([code, ja, en]) => [code, ja.split(','), en.split(',')]));
    return list.then((rows) => find(rows, japanese, english), () => { list = null; return []; }); // The other pictures still work without it.
  }

  return { find, search, address, isDrawing };
})();
if (typeof module !== 'undefined') module.exports = Emoji;
