// Makes emoji.json: every Twemoji picture with its Japanese and English words, which come from Unicode through emojibase.
// To update it, change the versions below and in emoji.js, then run in an empty folder:
//   npm install emojibase-data@18.0.0 @twemoji/svg@15.0.0 && node <this file> node_modules
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const from = process.argv[2];
const read = (language) => JSON.parse(readFileSync(`${from}/emojibase-data/${language}/data.json`, 'utf8'));
const pictures = new Set(readdirSync(`${from}/@twemoji/svg`));
const english = new Map(read('en').map((e) => [e.hexcode, e]));

const rows = [];
for (const emoji of read('ja')) {
  // Twemoji leaves out the "show as emoji" mark, except in joined emoji.
  const code = emoji.hexcode.toLowerCase();
  const file = code.includes('200d') ? code : code.replace('-fe0f', '');
  // Male, female and right-facing versions would only repeat the plain one.
  if (/200d-(2640|2642|27a1)/.test(code) || emoji.group === undefined || !pictures.has(`${file}.svg`)) continue;
  const words = (e) => [e.label, ...(e.tags || [])].join(',').toLowerCase();
  rows.push([file, words(emoji), words(english.get(emoji.hexcode))]);
}
writeFileSync(new URL('emoji.json', import.meta.url), `[\n${rows.map((row) => JSON.stringify(row)).join(',\n')}\n]\n`);
console.log(`${rows.length} emoji`);
