import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { PNG } from 'pngjs';
import { difference } from '../tools/pictures.mjs';
import { ROOT, startServer } from '../tools/server.mjs';
import { PACKAGE, split, VENDOR } from '../tools/spark.mjs';

test('the vendored libraries are the pinned versions', () => {
  const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.dependencies.three, '0.180.0');
  assert.match(readFileSync(path.join(ROOT, 'vendor/three/three.core.min.js'), 'utf8'), /"180"/);
  // Spark's WebAssembly lies beside its script. Put together again, both are what the package holds.
  const { script, wasm } = split(readFileSync(PACKAGE, 'utf8'));
  assert.equal(readFileSync(path.join(VENDOR, 'spark.module.min.js'), 'utf8'), script);
  assert.ok(gunzipSync(readFileSync(path.join(VENDOR, 'spark.wasm.bin'))).equals(wasm) && WebAssembly.validate(wasm));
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

test('live editing and the prompt box stay off the public site', () => {
  const files = ['index.html', 'tuning.json', ...['src', 'data'].flatMap((dir) => readdirSync(path.join(ROOT, dir), { recursive: true, encoding: 'utf8' }).filter((name) => /\.\w+$/.test(name)).map((name) => `${dir}/${name}`))];
  for (const file of files) assert.doesNotMatch(readFileSync(path.join(ROOT, file), 'utf8'), /dev-(client|events|page|prompt)|brushwild(Dev|Inside)|(^|[/'"])dev\/|dev\.mjs|\.keep\b/, file);
});

test('no check can start the real tool behind the prompt box', () => {
  // Its name stands in one place, in the lines of dev.mjs that only run when you start that file yourself.
  const main = readFileSync(path.join(ROOT, 'dev.mjs'), 'utf8'), at = main.indexOf('if (process.argv[1] ===');
  assert.ok(at > 0 && !/['"]claude['"]/.test(main.slice(0, at)) && /\['claude'\]/.test(main.slice(at)));
  for (const dir of ['tools', 'tests', 'dev']) for (const name of readdirSync(path.join(ROOT, dir), { recursive: true, encoding: 'utf8' }).filter((one) => /\.m?js$/.test(one))) {
    const text = readFileSync(path.join(ROOT, dir, name), 'utf8');
    if (name !== 'tools.test.mjs') assert.doesNotMatch(text, /['"`]claude\b/, name);
    if (name !== 'tools.test.mjs' && /['"]dev\.mjs['"]\), /.test(text)) assert.match(text, /'dev\.mjs'\), '0', '--tool'/, `${name} starts dev.mjs without a stand-in`);
  }
});
