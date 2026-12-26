const { test } = require('node:test');
const assert = require('node:assert');
const Emoji = require('./emoji.js');
const rows = require('./emoji.json').map(([code, ja, en]) => [code, ja.split(','), en.split(',')]);
const codes = (ja, en) => Emoji.find(rows, ja, en).map((e) => e.url.match(/([0-9a-f-]+)\.svg$/)[1]);

test('finds an emoji by its Japanese word', () => {
  assert.equal(codes('傘', '')[0], '2602');
  assert.equal(codes('病院', '')[0], '1f3e5');
});

test('uses the meaning when the Japanese word is unknown', () => {
  assert.ok(codes('怒る', 'to get angry').includes('1f620'));
  assert.ok(codes('漬物', 'Japanese pickles').includes('1f952'));
  assert.ok(codes('食べる', 'to eat').includes('1f374'));
});

test('knows the address of an emoji', () => {
  const code = (emoji) => Emoji.address(emoji).match(/([0-9a-f-]+)\.svg$/)[1];
  assert.equal(code('☂️'), '2602');
  assert.equal(code('👩‍🍳'), '1f469-200d-1f373');
  assert.equal(code('🇯🇵'), '1f1ef-1f1f5');
  assert.equal(code('❤️‍🔥'), '2764-fe0f-200d-1f525');
  for (const [, , , url] of rows.slice(0, 50).map((row) => [...row, Emoji.find([row], row[1][0], '')[0].url])) assert.ok(Emoji.isDrawing(url));
  assert.ok(!Emoji.isDrawing('https://evil.test/2602.svg') && !Emoji.isDrawing(null));
});

test('small words alone match nothing', () => {
  assert.deepEqual(codes('', 'to get up'), []);
  assert.deepEqual(codes('', ''), []);
});

test('gives no more than asked, without repeats', () => {
  const found = codes('鳥', 'bird; chicken');
  assert.equal(found.length, 8);
  assert.equal(new Set(found).size, 8);
});
