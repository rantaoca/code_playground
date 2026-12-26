const test = require('node:test');
const assert = require('node:assert/strict');
const Cards = require('./cards.js');

const RIGHT = '漬物[つけもの]はご 飯[はん]に 合[あ]います。';

test('audio text has no furigana, brackets or added spaces', () => {
  assert.equal(Cards.spoken(RIGHT), '漬物はご飯に合います。');
  assert.equal(Cards.spoken('追[お]い 払[はら]う'), '追い払う');
  assert.equal(Cards.spoken(' 漬物[つけもの]　は [x]おいしい '), '漬物はおいしい');
  assert.equal(Cards.spoken('ひま'), 'ひま');
  assert.equal(Cards.spoken(''), '');
  assert.equal(Cards.spoken(null), '');
});

test('a correct field is left alone', () => {
  for (const field of [RIGHT, '砂漠[さばく]', '訳[わけ]ではない', '「 静[しず]か」、 試合[しあい]', 'ひま', '今日[きょう] 本[ほん]を']) {
    assert.equal(Cards.tidy(field), field);
  }
});

test('spaces are added before kanji with a reading and removed elsewhere', () => {
  assert.equal(Cards.tidy('漬物[つけもの]は ご飯[はん]に合[あ]います。'), RIGHT);
  assert.equal(Cards.tidy(' 漬物[つけもの] は　おいしい'), '漬物[つけもの]はおいしい');
  assert.equal(Cards.tidy('朝[あさ]ご飯[はん]'), '朝[あさ]ご 飯[はん]');
  assert.equal(Cards.tidy('「静[しず]か」'), '「 静[しず]か」');
});

test('a space that separates two kanji words is kept', () => {
  assert.equal(Cards.tidy('毎日 本[ほん]を'), '毎日 本[ほん]を');
  assert.deepEqual(Cards.parts('毎日 本[ほん]を'), [{ text: '毎日' }, { text: '本', reading: 'ほん' }, { text: 'を' }]);
});

test('readings can cover digits, small ヶ and 々, and kana after a space', () => {
  assert.equal(Cards.tidy('曲は60年代[ろくじゅうねんだい]の'), '曲は 60年代[ろくじゅうねんだい]の');
  assert.equal(Cards.tidy('もう一ヶ月[いっかげつ]'), 'もう 一ヶ月[いっかげつ]');
  assert.equal(Cards.tidy('時々[ときどき]'), '時々[ときどき]');
  assert.equal(Cards.tidy('犬[いぬ]を 追い払う[おいはらう]'), '犬[いぬ]を 追い払う[おいはらう]');
});

test('English words keep their spaces', () => {
  assert.equal(Cards.tidy('Wi Fi を使[つか]う'), 'Wi Fiを 使[つか]う');
});

test('the Anki link has the right deck, tidy furigana, and %20 for spaces', () => {
  const url = Cards.ankiUrl({ expression: '朝[あさ]ご飯[はん]', meaning: 'breakfast & more', image: '' }, { back: 'https://example.com/#added=1' });
  assert.ok(url.startsWith('anki://x-callback-url/addnote?type=Japanese%20Vocab%20AI%20Gen&deck=1%20Japanese%3A%3AJapanese%20Vocab%20AI%20Gen&'));
  const q = new URLSearchParams(url.split('?')[1]);
  assert.equal(q.get('fldExpression'), '朝[あさ]ご 飯[はん]');
  assert.equal(q.get('fldMeaning'), 'breakfast & more');
  assert.equal(q.get('x-success'), 'https://example.com/#added=1');
  assert.ok(!q.has('fldImage') && !q.has('dupes'));
  assert.ok(!url.includes('+'));
  assert.ok(Cards.ankiUrl({ expression: 'ひま', meaning: 'free' }, { again: true }).endsWith('&dupes=1'));
});
