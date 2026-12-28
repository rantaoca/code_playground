import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findCode } from './start.js';

const SHA = 'a'.repeat(40);
const github = (head, status = 200) => async () => new Response(JSON.stringify({ head }), { status });

test('runs the exact version of a pull request from this repository', async () => {
  const { version, folder } = await findCode('13', github({ sha: SHA, repo: { full_name: 'rantaoca/code_playground' } }));
  assert.equal(version, 'aaaaaaa');
  assert.equal(folder, `https://cdn.jsdelivr.net/gh/rantaoca/code_playground@${SHA}/kev_dog/`);
});

test('refuses anything else', async () => {
  await assert.rejects(findCode('13', github({ sha: SHA, repo: { full_name: 'stranger/code_playground' } })), /this repository/);
  await assert.rejects(findCode('13', github({ sha: SHA, repo: null })), /this repository/);
  await assert.rejects(findCode('13', github({ sha: '../x', repo: { full_name: 'rantaoca/code_playground' } })), /this repository/);
  await assert.rejects(findCode('13', github({}, 404)), /404/);
  let asked = false;
  await assert.rejects(findCode('../../x', async () => { asked = true; }), /number/);
  assert.equal(asked, false);
});
