import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PNG } from 'pngjs';
import { difference } from '../tools/pictures.mjs';
import { ROOT, startServer } from '../tools/server.mjs';

test('the vendored libraries are the pinned versions', () => {
  const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.dependencies.three, '0.180.0');
  assert.match(readFileSync(path.join(ROOT, 'vendor/three/three.core.min.js'), 'utf8'), /"180"/);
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

test('two pictures that differ in one corner are measured as such', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'brushwild-'));
  try {
    const save = (name, changed) => {
      const png = new PNG({ width: 10, height: 10 });
      png.data.fill(255);
      for (let i = 0; i < changed; i++) png.data.set([0, 0, 0, 255], i * 4);
      writeFileSync(path.join(dir, name), PNG.sync.write(png));
      return path.join(dir, name);
    };
    const plain = save('a.png', 0);
    assert.equal(difference(plain, save('b.png', 0)), 0);
    assert.equal(difference(plain, save('c.png', 5)), 0.05);
  } finally { rmSync(dir, { recursive: true }); }
});

test('the game loads nothing from outside its own folder', () => {
  const files = readdirSync(path.join(ROOT, 'src'), { recursive: true, encoding: 'utf8' }).filter((f) => /\.(js|css|glsl)$/.test(f)).map((f) => path.join('src', f));
  for (const file of ['index.html', ...files]) assert.doesNotMatch(readFileSync(path.join(ROOT, file), 'utf8').replaceAll('http://www.w3.org/2000/svg', ''), /https?:\/\//, file);
});

test('live editing stays off the public site', () => {
  assert.doesNotMatch(readFileSync(path.join(ROOT, 'index.html'), 'utf8'), /dev-client|dev-events/);
});
