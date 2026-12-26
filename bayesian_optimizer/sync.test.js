const test = require('node:test');
const assert = require('node:assert/strict');
const Sync = require('./sync.js');

// Stands in for Neon: same version rule, and the same few requests the app makes.
function makeCloud() {
  const rows = new Map();
  let clock = 0;
  const cloud = {
    rows,
    offline: false,
    before: null, // runs once, just before the next write
    async table(path, { method = 'GET', body } = {}) {
      await null;
      if (cloud.offline) throw Object.assign(new Error('offline'), { code: 'OFFLINE' });
      const query = new URLSearchParams(path.split('?')[1]);
      if (method === 'GET') {
        const list = query.has('id') ? [...query.get('id').matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\(.)/g, '$1')) : null;
        return structuredClone([...rows.values()].filter((r) => !list || list.includes(r.id)).sort((a, b) => a.at - b.at));
      }
      if (cloud.before) {
        const run = cloud.before;
        cloud.before = null;
        run();
      }
      if (method === 'POST') {
        if (rows.has(body.id)) throw Object.assign(new Error('duplicate'), { code: '23505' });
        if (body.data.tooBig) throw Object.assign(new Error('too big'), { code: '23514' });
        rows.set(body.id, { id: body.id, data: structuredClone(body.data), deleted: false, version: 1, at: ++clock });
        return [{ version: 1 }];
      }
      const row = rows.get(query.get('id').slice(3));
      if (!row || row.version !== Number(query.get('version').slice(3))) return [];
      Object.assign(row, structuredClone(body), { version: row.version + 1, at: ++clock });
      return [{ version: row.version }];
    },
  };
  return cloud;
}

let copies = 0;
function makeDevice(cloud) {
  let list = [];
  const device = {
    seen: {},
    get: (id) => list.find((e) => e.id === id) || null,
    ids: () => list.map((e) => e.id),
    clean: (id, data) => (data.unreadable ? null : { ...structuredClone(data), id }),
    put(id, exp) {
      if (device.get(id)) Object.assign(device.get(id), exp);
      else list.unshift(exp);
    },
    drop: (id) => { list = list.filter((e) => e.id !== id); },
    split: (id) => list.push({ ...structuredClone(device.get(id)), id: `copy${++copies}` }),
    remember() {},
    add: (id, runs = []) => list.push({ id, name: id, runs, draft: null }),
    sync: () => Sync.run(device, cloud.table),
    show: () => list.map((e) => `${e.id}:${e.runs}`).sort().join(' '),
  };
  return device;
}
const pair = () => {
  const cloud = makeCloud();
  return [cloud, makeDevice(cloud), makeDevice(cloud)];
};

test('a new experiment, an edit and a delete reach the other device', async () => {
  const [cloud, a, b] = pair();
  a.add('x', [1]);
  await a.sync(); await b.sync();
  assert.equal(b.show(), 'x:1');
  b.get('x').runs.push(2);
  await b.sync(); await a.sync();
  assert.equal(a.show(), 'x:1,2');
  a.drop('x');
  await a.sync(); await b.sync();
  assert.equal(b.show(), '');
  assert.deepEqual(cloud.rows.get('x').data, {}, 'deleting also erases the contents');
});

test('nothing is sent when nothing changed', async () => {
  const [cloud, a] = pair();
  a.add('x', [1]);
  await a.sync();
  const { version } = cloud.rows.get('x');
  assert.equal(await a.sync(), false);
  assert.equal(cloud.rows.get('x').version, version);
});

test('a half-made run stays on its device', async () => {
  const [cloud, a] = pair();
  a.add('x');
  await a.sync();
  a.get('x').draft = { temp: 90 };
  await a.sync();
  assert.equal(cloud.rows.get('x').version, 1);
  assert.equal(cloud.rows.get('x').data.draft, null);
});

test('changes on both devices are both kept', async () => {
  const [, a, b] = pair();
  a.add('x', [1]);
  await a.sync(); await b.sync();
  a.get('x').runs.push('a'); b.get('x').runs.push('b');
  await a.sync(); await b.sync(); await a.sync();
  assert.match(b.show(), /^copy\d+:1,b x:1,a$/);
  assert.equal(a.show(), b.show());
});

test('the same change on both devices makes no copy', async () => {
  const [, a, b] = pair();
  a.add('x', [1]);
  await a.sync(); await b.sync();
  a.get('x').runs.push(2); b.get('x').runs.push(2);
  await a.sync(); await b.sync();
  assert.equal(b.show(), 'x:1,2');
});

test('an edit beats a delete, whichever device deleted', async () => {
  for (const deleterFirst of [true, false]) {
    const [, a, b] = pair();
    a.add('x', [1]);
    await a.sync(); await b.sync();
    a.drop('x'); b.get('x').runs.push(2);
    for (const d of deleterFirst ? [a, b, a] : [b, a, b]) await d.sync();
    assert.equal(a.show(), 'x:1,2');
    assert.equal(b.show(), 'x:1,2');
  }
});

test('undoing a delete after it synced brings it back', async () => {
  const [, a, b] = pair();
  a.add('x', [1]);
  await a.sync(); await b.sync();
  a.drop('x');
  await a.sync();
  a.add('x', [1]);
  await a.sync(); await b.sync();
  assert.equal(b.show(), 'x:1');
});

test('losing the saved list never deletes anything in the cloud', async () => {
  const [, a] = pair();
  a.add('x', [1]);
  await a.sync();
  a.drop('x'); a.seen = {}; // the app keeps both in one record, so they go together
  await a.sync();
  assert.equal(a.show(), 'x:1');
});

test('a change that lands mid-sync is not overwritten', async () => {
  const [cloud, a, b] = pair();
  a.add('x', [1]);
  await a.sync(); await b.sync();
  a.get('x').runs.push('a');
  cloud.before = () => {
    const row = cloud.rows.get('x');
    row.data.runs.push('b'); row.version++;
  };
  await a.sync(); await b.sync();
  assert.match(b.show(), /^copy\d+:1,a x:1,b$/);
});

test('typing on this device mid-sync is not lost', async () => {
  const [cloud, a, b] = pair();
  a.add('x', [1]);
  cloud.before = () => a.get('x').runs.push(2);
  await a.sync(); await a.sync(); await b.sync();
  assert.equal(b.show(), 'x:1,2');
});

test('one bad experiment does not hold up the rest', async () => {
  const [cloud, a, b] = pair();
  a.add('big'); a.get('big').tooBig = true;
  a.add('ok', [1]);
  await assert.rejects(a.sync(), /too big/);
  cloud.rows.set('odd', { id: 'odd', data: { unreadable: true }, deleted: false, version: 1, at: 99 });
  await b.sync();
  assert.equal(b.show(), 'ok:1');
  assert.equal(cloud.rows.get('odd').version, 1);
});

test('two devices end up the same after random use, and no run is lost', async () => {
  let seed = 7;
  const rand = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  for (let game = 0; game < 300; game++) {
    const cloud = makeCloud();
    const devices = [makeDevice(cloud), makeDevice(cloud), makeDevice(cloud)];
    const made = new Set();
    for (let step = 0; step < 40; step++) {
      const d = devices[rand(3)];
      const ids = d.ids();
      const act = rand(10);
      if (act < 2) d.add(`e${game}_${step}`);
      else if (act < 5 && ids.length) { d.get(ids[rand(ids.length)]).runs.push(step); made.add(step); }
      else if (act === 5) cloud.offline = !cloud.offline;
      else await d.sync().catch((e) => { if (e.code !== 'OFFLINE') throw e; });
    }
    cloud.offline = false;
    for (let i = 0; i < 3; i++) for (const d of devices) await d.sync();
    assert.equal(devices[0].show(), devices[1].show());
    assert.equal(devices[1].show(), devices[2].show());
    const kept = new Set(devices[0].ids().flatMap((id) => devices[0].get(id).runs));
    for (const run of made) assert.ok(kept.has(run), `run ${run} was lost in game ${game}`);
  }
});

test('odd ids are looked up safely', async () => {
  const [, a, b] = pair();
  a.add('we"ird\\,(id)', [1]);
  await a.sync(); await b.sync();
  assert.equal(b.show(), 'we"ird\\,(id):1');
});
