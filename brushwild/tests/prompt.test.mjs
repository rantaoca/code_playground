// The server half of the prompt box: who may use it, what the tool may change, undo, and a tool that misbehaves.
// The real tool is never started: a stand-in plays its part, and no program can be found by its name in here.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { networkInterfaces, tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { openUp, startDev } from '../dev.mjs';
import { mayEdit, options } from '../dev/prompt.mjs';
import { ROOT } from '../tools/server.mjs';

const STANDIN = fileURLToPath(new URL('./made/standin.mjs', import.meta.url)), tool = [process.execPath, STANDIN];
const dirs = [], folder = () => {
  const root = mkdtempSync(path.join(tmpdir(), 'brushwild-')); dirs.push(root);
  for (const name of ['src', 'data', 'dev', 'dev.mjs', 'tools/server.mjs', 'index.html', 'tuning.json', 'package.json', '.gitignore', 'AGENTS.md']) cpSync(path.join(ROOT, name), path.join(root, name), { recursive: true });
  return root;
};
const everything = (root) => Object.fromEntries(readdirSync(root, { recursive: true, withFileTypes: true }).filter((one) => one.isFile()).map((one) => path.relative(root, path.join(one.parentPath, one.name))).filter((name) => !name.startsWith('.undo')).sort().map((name) => [name, readFileSync(path.join(root, name), 'utf8')]));
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
// A file that is just being written can't be read yet. Then it looks again.
const soFar = (yes) => { try { return yes(); } catch (error) { if (error instanceof SyntaxError) return false; throw error; } };
const until = async (yes, what, ms = 8000) => { for (const end = Date.now() + ms; !soFar(yes); await wait(20)) if (Date.now() > end) throw new Error(`never happened: ${what}`); };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

let root, dev, port;
const ask = (what, { method = 'POST', key = dev.prompt.key, headers = {}, body = '{}', to = port } = {}) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port: to, path: what, method, agent: false, headers: { Host: `127.0.0.1:${to}`, Origin: `http://127.0.0.1:${to}`, 'Content-Type': 'application/json', ...(key ? { 'X-Brushwild-Key': key } : {}), ...headers } }, (res) => { let text = ''; res.on('error', reject).setEncoding('utf8').on('data', (part) => { text += part; }).on('end', () => { let json = null; try { json = JSON.parse(text); } catch { /* a page */ } resolve({ code: res.statusCode, text, json, headers: res.headers }); }); });
  req.on('error', reject); req.end(body);
});
const send = (words, more = {}) => ask('/dev-prompt/send', { body: JSON.stringify({ words, ...more }) });
const prompt = async (words, more) => { const { code, json } = await send(words, more); assert.equal(code, 202, json?.text); await dev.prompt.over; return dev.prompt.status.end; };
const undo = async (sure = '') => (await ask('/dev-prompt/undo', { body: JSON.stringify({ sure }) })).json;
const heard = () => JSON.parse(readFileSync(path.join(root, '.undo/heard.json'), 'utf8'));
const read = (file) => readFileSync(path.join(root, file), 'utf8');

before(async () => {
  assert.ok(existsSync(STANDIN), 'the stand-in is missing');
  process.env.PATH = path.join(tmpdir(), 'nothing-here');
  root = folder(); dev = await startDev({ root, tool }); port = Number(new URL(dev.url).port);
});
after(async () => { await dev.close(); for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

test('only the page of this server can ask for something', async () => {
  const body = JSON.stringify({ words: 'wider' }), went = async (more, to = '/dev-prompt/send') => (await ask(to, { body, ...more })).code;
  assert.equal(await went({ key: null }), 403, 'no token');
  assert.equal(await went({ key: 'f'.repeat(64) }), 403, 'a wrong token');
  assert.equal(await went({ key: dev.prompt.key.slice(1) }), 403, 'part of the token');
  assert.equal(await went({ headers: { Origin: 'http://example.com' } }), 403, 'another origin');
  assert.equal(await went({ headers: { Origin: 'null' } }), 403, 'no real origin');
  assert.equal(await went({ headers: { Origin: `http://127.0.0.1:${port + 1}` } }), 403, 'another port');
  assert.equal(await went({ headers: { Host: 'example.com', Origin: 'http://example.com' } }), 403, 'another name for this address');
  assert.equal((await ask('/', { method: 'GET', headers: { Host: `example.com:${port}` } })).code, 403, 'not even the page, which holds the token');
  assert.equal(await went({ method: 'GET' }), 405);
  assert.equal(await went({ method: 'PUT' }), 405);
  assert.equal(await went({ headers: { 'Content-Type': 'text/plain' } }), 415);
  assert.equal(await went({ body: `{"words":"${'x'.repeat(4.1e6)}"}` }), 413, 'too large');
  assert.equal(await went({ body: `{"words":"${'x'.repeat(4.1e6)}"}`, headers: { 'Transfer-Encoding': 'chunked' } }), 413, 'too large, without saying so');
  assert.equal(await went({ body: '[1]' }), 400);
  assert.equal(await went({ body: '{"words":' }), 400);
  assert.equal(await went({ body: '{"words":{"a":1}}' }), 400);
  for (const what of ['stop', 'undo', 'new']) assert.equal(await went({ key: null }, `/dev-prompt/${what}`), 403, what);
  assert.ok(!existsSync(path.join(root, '.undo')), 'none of them did anything');
});

test('the token is in the page and nowhere another site could load it from', async () => {
  const get = (what, headers = {}) => ask(what, { method: 'GET', key: null, headers });
  const page = await get('/');
  assert.ok(page.text.includes(dev.prompt.key));
  assert.equal(page.headers['x-frame-options'], 'DENY'); assert.equal(page.headers['cross-origin-resource-policy'], 'same-origin'); assert.equal(page.headers['access-control-allow-origin'], undefined);
  for (const file of ['/dev-client.js', '/dev-page.js', '/dev/page.js', '/dev/prompt.mjs']) assert.ok(!(await get(file)).text.includes(dev.prompt.key), file);
  // Without the token, the list of changes says nothing about prompts.
  const first = (key) => new Promise((done) => { http.get({ host: '127.0.0.1', port, path: `/dev-events${key}`, agent: false, headers: { Host: `127.0.0.1:${port}` } }, (res) => { let text = ''; res.on('error', () => {}).setEncoding('utf8').on('data', (part) => { text += part; if (text.includes('data:')) { res.destroy(); done(text); } }); }); });
  assert.match(await first(`?key=${dev.prompt.key}`), /"status"/); assert.doesNotMatch(await first('?key=wrong'), /"status"/); assert.doesNotMatch(await first(''), /"status"/);
});

test('it listens on this computer alone', async () => {
  const others = Object.values(networkInterfaces()).flat().filter((one) => !one.internal && one.family === 'IPv4').map((one) => one.address);
  const reached = (host) => new Promise((done) => { const req = http.get({ host, port, path: '/', agent: false, timeout: 1500, headers: { Host: `127.0.0.1:${port}` } }, (res) => { res.on('error', () => {}).resume(); done(true); }); req.on('error', () => done(false)); req.on('timeout', () => { req.destroy(); done(false); }); });
  assert.equal(await reached('127.0.0.1'), true);
  for (const host of [...others, '127.0.0.2']) assert.equal(await reached(host), false, host);
});

test('the tool gets a list of arguments and your words through its standard input', async () => {
  const words = 'nothing "; touch /tmp/x; $(id) `id`\n--dangerously', jpeg = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 1, 2]).toString('base64')}`;
  const end = await prompt(words, { at: { name: 'boar', files: ['data/animals/boar.json', '../secret', 'dev.mjs', 'data/../dev.mjs', 'src/none.js', 7] }, now: '- health 70', picture: jpeg });
  assert.equal(end.how, 'done'); assert.match(end.text, /No file was changed/);
  const { args, letter, cwd, picture } = heard();
  assert.ok(args.every((arg) => !arg.includes('touch') && !arg.includes('dangerously')) && letter.includes(words));
  assert.match(letter, /pointing at: boar \(made by data\/animals\/boar\.json\)/); assert.match(letter, /health 70/); assert.match(letter, /\.undo\/screen\.jpg/);
  assert.ok(picture); assert.equal(cwd, root);
  assert.deepEqual((await undo()).text, 'Nothing to undo.', 'a prompt that changed nothing leaves no restore point');
});

test('the options only allow reading and editing', () => {
  const list = options('talk-1'), after = (name) => list[list.indexOf(name) + 1].split(',');
  assert.ok(!list.some((one) => /skip|bypass|danger|acceptEdits/i.test(one)));
  assert.deepEqual(after('--tools'), ['Read', 'Glob', 'Grep', 'Edit', 'Write']);
  assert.deepEqual(after('--allowedTools'), ['Read(./**)', 'Edit(./src/**)', 'Edit(./data/**)', 'Edit(./tuning.json)', 'Edit(./index.html)']);
  for (const one of ['Bash', 'WebFetch', 'WebSearch', 'Task', 'Edit(./dev.mjs)', 'Edit(./dev/**)', 'Edit(./tools/**)', 'Edit(./tests/**)', 'Edit(./package.json)']) assert.ok(after('--disallowedTools').includes(one), one);
  assert.ok(list.includes('--strict-mcp-config') && !list.includes('--mcp-config')); assert.deepEqual(after('--resume'), ['talk-1']); assert.ok(!options(null).includes('--resume'));
  for (const file of ['src/a.js', 'data/animals/boar.json', 'tuning.json', 'index.html']) assert.ok(mayEdit(file), file);
  for (const file of ['dev.mjs', 'dev/page.js', 'tools/run.mjs', 'tests/x.mjs', 'package.json', '.claude/settings.json', 'src/.x', 'src/.x/y.js', 'vendor/three.js', 'AGENTS.md', 'src', 'data/../dev.mjs', '../src/a.js']) assert.ok(!mayEdit(file), file);
});

test('a prompt changes a file, the talk goes on, and undo restores it to the letter', async () => {
  const was = everything(root);
  await ask('/dev-prompt/new');
  assert.match((await prompt('wider')).text, /Changed tuning\.json/);
  const first = heard();
  assert.ok(!first.args.includes('--resume') && first.letter.includes('You are changing Brushwild'));
  assert.equal(JSON.parse(read('tuning.json')).timing.parry.perfect, 290);
  assert.deepEqual(dev.prompt.status.lines.map(({ who }) => who), ['tool', 'note', 'tool']); assert.equal(dev.prompt.status.lines[1].text, 'Edit tuning.json');
  await prompt('adds');
  const { args, letter } = heard();
  assert.match(args[args.indexOf('--resume') + 1], /^talk-/); assert.ok(!letter.includes('You are changing Brushwild')); assert.match(dev.prompt.status.lines.at(-1).text, /as we said before/);
  assert.ok(existsSync(path.join(root, 'src/new/deep/one.js')) && !existsSync(path.join(root, 'data/foods.json')));
  assert.match((await undo()).text, /Undone: “adds”/);
  assert.ok(!existsSync(path.join(root, 'src/new')), 'files and folders it added are gone');
  assert.equal(JSON.parse(read('tuning.json')).timing.parry.perfect, 290, 'the prompt before stays');
  assert.match((await undo()).text, /Undone: “wider”/);
  assert.deepEqual(everything(root), was);
  assert.equal((await undo()).text, 'Nothing to undo.');
});

test('undo never throws away your own edits without asking', async () => {
  const was = everything(root);
  await prompt('wider');
  writeFileSync(path.join(root, 'data/things.json'), `${read('data/things.json')}\n`); // another file: not its business
  writeFileSync(path.join(root, 'tuning.json'), `${read('tuning.json')}\n\n`);
  const first = await undo();
  assert.match(first.text, /^tuning\.json changed after that prompt/); assert.ok(first.sure);
  assert.equal(JSON.parse(read('tuning.json')).timing.parry.perfect, 290, 'nothing has happened yet');
  writeFileSync(path.join(root, 'tuning.json'), `${read('tuning.json')} `);
  const again = await undo(first.sure);
  assert.ok(again.sure && again.sure !== first.sure, 'edited once more in between: it asks again');
  const mine = read('tuning.json');
  assert.match((await undo(again.sure)).text, /Undone/);
  assert.equal(read('tuning.json'), was['tuning.json']); assert.equal(read('data/things.json'), `${was['data/things.json']}\n`);
  const aside = path.join(root, '.undo/aside'), last = readdirSync(aside).map(Number).sort((a, b) => a - b).at(-1);
  assert.equal(readFileSync(path.join(aside, String(last), 'tuning.json'), 'utf8'), mine, 'and it is still kept aside');
  writeFileSync(path.join(root, 'data/things.json'), was['data/things.json']);
});

test('after a crash in the middle of a prompt, undo asks first', async () => {
  const was = everything(root); await prompt('wider');
  const last = readdirSync(path.join(root, '.undo')).filter((name) => /^\d+$/.test(name)).map(Number).sort((a, b) => a - b).at(-1), file = path.join(root, '.undo', String(last), 'point.json');
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), after: null }));
  const { sure } = await undo(); assert.ok(sure);
  assert.match((await undo(sure)).text, /Undone/); assert.deepEqual(everything(root), was);
});

test('whatever it may not change is put back, and it says so', async () => {
  const was = everything(root), end = await prompt('forbidden');
  for (const file of ['dev.mjs', 'dev/prompt.mjs', 'package.json', '.gitignore', 'tools/server.mjs', '.settings/hook.json', 'src/.hidden/x.js', 'run-me.sh']) assert.ok(end.text.includes(file), file);
  assert.match(end.text, /Changed tuning\.json\./); assert.match(end.text, /Put back/);
  assert.deepEqual(everything(root), { ...was, 'tuning.json': `${was['tuning.json']} ` });
  await undo();
  assert.deepEqual(everything(root), was);
});

test('one prompt at a time, and stop ends only what it started', async () => {
  const other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)']);
  assert.equal((await send('hang')).code, 202);
  assert.equal((await send('wider')).code, 409);
  assert.equal((await undo()).text, 'Stop it first.');
  await until(() => dev.prompt.status.lines.length, 'its first words');
  const { pid } = heard();
  await ask('/dev-prompt/stop'); await dev.prompt.over;
  assert.equal(dev.prompt.status.end.how, 'stopped'); await until(() => !alive(pid), 'the end of the tool');
  await send('stubborn'); await until(() => dev.prompt.status.lines.length, 'its first words');
  const stubborn = heard().pid;
  await ask('/dev-prompt/stop'); await dev.prompt.over;
  assert.ok(!alive(stubborn) && alive(other.pid));
  other.kill();
});

test('a tool that misbehaves gets a clear message', async () => {
  const was = everything(root), says = async (word, how, text) => { const end = await prompt(word); assert.equal(end.how, how, word); assert.match(end.text, text, word); };
  await says('option', 'failed', /doesn’t know the option --strict-mcp-config.*dev\/prompt\.mjs/);
  await says('signed', 'failed', /aren’t signed in/);
  await says('rubbish', 'failed', /nothing that this can read/);
  await says('early', 'failed', /ended with an error \(3\)/);
  await says('error', 'failed', /gave up: .*It went wrong/);
  await says('command', 'stopped', /tried to use Bash/);
  await prompt('nothing'); assert.ok(dev.prompt.status.talk);
  await says('ended', 'failed', /conversation has ended/); assert.ok(!dev.prompt.status.talk);
  await prompt('nothing'); assert.ok(!heard().args.includes('--resume'), 'the next one begins anew');
  assert.deepEqual(everything(root), was);
});

test('no tool, a missing one, and one that falls silent', async () => {
  const here = folder(), start = async (more) => { const it = await startDev({ root: here, ...more }), to = Number(new URL(it.url).port); return { it, send: (words) => ask('/dev-prompt/send', { to, key: it.prompt.key, body: JSON.stringify({ words }) }) }; };
  const none = await start({});
  assert.equal((await none.send('wider')).code, 503); await none.it.close();
  const missing = await start({ tool: ['no-such-tool'] });
  assert.equal((await missing.send('wider')).code, 202); await missing.it.prompt.over;
  assert.match(missing.it.prompt.status.end.text, /“no-such-tool” wasn’t found/); await missing.it.close();
  const silent = await start({ tool, patience: 0.6 });
  await silent.send('hang'); await silent.it.prompt.over;
  assert.match(silent.it.prompt.status.end.text, /Nothing came from the tool/); await silent.it.close();
});

test('undo and the talk outlast a restart, and the tool ends with the server', async (t) => {
  const here = folder(), was = everything(here), begin = async () => {
    const child = spawn(process.execPath, [path.join(here, 'dev.mjs'), '0', '--tool', STANDIN], { cwd: here }); let text = ''; t.after(() => child.kill('SIGTERM'));
    child.stdout.on('data', (part) => { text += part; });
    await until(() => /Ctrl\+C/.test(text), 'the address');
    const to = Number(/:(\d+)\//.exec(text)[1]), key = /data-key="(\w+)"/.exec((await ask('/', { to, method: 'GET', key: null })).text)[1];
    return { child, key, text, call: (what, body = {}) => ask(`/dev-prompt/${what}`, { to, key, body: JSON.stringify(body) }) };
  };
  const heardThere = () => JSON.parse(readFileSync(path.join(here, '.undo/heard.json'), 'utf8')), ends = (child) => new Promise((done) => { child.on('exit', done); });
  const one = await begin(); assert.match(one.text, /T {2}say what to change/);
  await one.call('send', { words: 'wider' });
  await until(() => JSON.parse(readFileSync(path.join(here, 'tuning.json'), 'utf8')).timing.parry.perfect === 290 && !alive(heardThere().pid), 'the edit'); await wait(300);
  await one.call('send', { words: 'hang' }); await until(() => /What I want:\nhang/.test(heardThere().letter), 'the second prompt');
  const { pid, args } = heardThere(), over = ends(one.child);
  assert.ok(args.includes('--resume') && alive(pid));
  one.child.kill('SIGTERM'); await over; await until(() => !alive(pid), 'the end of the tool');
  const two = await begin();
  assert.notEqual(two.key, one.key, 'a new token each time');
  const { json } = await two.call('undo'); assert.match(json.text, /Undone: “wider”/); assert.ok(json.status.talk);
  assert.deepEqual(everything(here), was);
  const end = ends(two.child); two.child.kill('SIGTERM'); await end;
});

test('restore points don’t pile up', async () => {
  for (let i = 0; i < 23; i++) { writeFileSync(path.join(root, 'tuning.json'), read('tuning.json').replace(/"perfect": \d+/, `"perfect": ${100 + i}`)); await prompt('wider'); }
  assert.ok(readdirSync(path.join(root, '.undo')).filter((name) => /^\d+$/.test(name)).length <= 20);
});

test('new code for the rules, the animals and the workers is swapped into the running game, without loading the page anew', () => {
  const swaps = { 'src/fight/fight.js': 'animals fight', 'src/animals/rig.js': 'animals world', 'src/animals/behave/toad.js': 'animals', 'src/world/worker.js': 'world', 'src/player/player.js': 'player' };
  for (const [file, names] of Object.entries(swaps)) { const found = dev.affected([file]); assert.ok(found, `${file} loads the page anew`); for (const name of names.split(' ')) assert.ok(found.some((one) => one.name === name), `${file}: ${name}`); }
  for (const file of ['src/main.js', 'src/early.js', 'src/core.js']) assert.equal(dev.affected([file]), null, file);
});

test('the replay finds its way into every rule module', () => {
  for (const [file, ...names] of [['src/player/player.js', 'turned', 'lockYaw', 'turn'], ['src/survive/things.js', 'near', 'look'], ['src/quest/quest.js', 'objective', 'wait', 'idea'], ['src/animals/animals.js', 'random', 'clock'], ['src/fight/fights.js', 'fight', 'foe', 'widths', 'fallen', 'random'], ['src/input/input.js', 'presses']]) {
    const text = readFileSync(path.join(ROOT, file), 'utf8'), open = openUp(file, text), got = /get: \(\) => \(\{ (.*?) \}\)/.exec(open)?.[1].split(', ') ?? [];
    for (const name of names) assert.ok(got.includes(name), `${file}: ${name}`);
    assert.equal(open.split('\n').length, text.split('\n').length, 'line numbers stay');
  }
  assert.match(openUp('src/lib/random.js', readFileSync(path.join(ROOT, 'src/lib/random.js'), 'utf8')), /next\.keep = /);
  assert.equal(openUp('src/ui/ui.js', 'x'), 'x');
});
