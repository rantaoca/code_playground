import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startServer } from '../tools/server.mjs';

test('the vendored libraries are the pinned versions', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));
  const core = readFileSync(new URL('../vendor/three/three.core.min.js', import.meta.url), 'utf8');
  assert.equal(pkg.dependencies.three, '0.180.0');
  assert.match(core, /"180"/);
});

test('the server serves files here and nothing outside the folder', async () => {
  const { url, close } = await startServer();
  try {
    assert.match(url, /^http:\/\/127\.0\.0\.1:/);
    assert.equal((await fetch(`${url}/package.json`)).status, 200);
    assert.notEqual((await fetch(`${url}/..%2findex.html`)).status, 200);
    assert.equal((await fetch(`${url}/missing.js`)).status, 404);
  } finally { await close(); }
});
