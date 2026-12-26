/*
 * Keeps this device's experiments and the signed-in user's copies in Neon the same.
 * No DOM access and no network of its own, so Node can test it.
 *
 * Every copy in Neon has a version number that goes up on each change. For each
 * experiment, this device remembers the version and contents of the last sync (`seen`).
 * Comparing both sides with that shows which side changed.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Sync = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // A half-made run (`draft`) stays on this device: it isn't part of the experiment yet.
  const upload = (exp) => ({ ...exp, draft: null });

  // Same contents, same text, whatever order the database returns the keys in.
  function sorted(v) {
    if (Array.isArray(v)) return `[${v.map(sorted).join(',')}]`;
    if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${sorted(v[k])}`).join(',')}}`;
    return JSON.stringify(v === undefined ? null : v);
  }

  // cyrb53: a short fingerprint, so `seen` stays small. Not for security.
  function fingerprint(exp) {
    const text = sorted(upload(exp));
    let a = 0xdeadbeef;
    let b = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  }

  /* What to do about one experiment. `mine` is its fingerprint here, `row` its copy in Neon, `seen` the last sync. */
  function decide(mine, row, seen) {
    if (!mine) {
      if (!row || row.deleted) return seen ? 'forget' : 'nothing';
      return seen && seen.version === row.version ? 'remove' : 'pull'; // An edit elsewhere beats a delete here.
    }
    if (!row) return 'add';
    const changedHere = !seen || seen.print !== mine;
    const changedThere = !seen || seen.version !== row.version;
    if (row.deleted) return changedHere ? 'push' : 'drop'; // And an edit here beats a delete elsewhere.
    if (changedHere && changedThere) return 'compare';
    if (changedHere) return 'push';
    return changedThere ? 'pull' : 'nothing';
  }

  const inList = (ids) => encodeURIComponent(`(${ids.map((id) => `"${id.replace(/["\\]/g, '\\$&')}"`).join(',')})`);

  /*
   * One full sync. `device` is this browser's side:
   *   get(id), ids(), clean(id, data), put(id, data), drop(id), split(id), seen, remember()
   * `table(path, options)` sends one request to Neon. Returns true if anything here changed.
   */
  async function run(device, table) {
    let changed = false;
    let failure = null;
    const print = (id) => (device.get(id) ? fingerprint(device.get(id)) : null);

    // Something can change on either side while requests are in flight. Those experiments get another look.
    for (let round = 0; round < 4; round++) {
      let again = false;
      const rows = new Map((await table('experiments?select=id,version,deleted&order=updated_at.asc')).map((r) => [r.id, r]));
      const plan = [...new Set([...rows.keys(), ...device.ids(), ...Object.keys(device.seen)])].map((id) => {
        const mine = print(id);
        return { id, mine, row: rows.get(id), todo: decide(mine, rows.get(id), device.seen[id]) };
      });

      const wanted = plan.filter((p) => p.todo === 'pull' || p.todo === 'compare').map((p) => p.id);
      const data = new Map();
      for (let i = 0; i < wanted.length; i += 50) {
        for (const r of await table(`experiments?select=id,version,deleted,data&id=in.${inList(wanted.slice(i, i + 50))}`)) data.set(r.id, r);
      }

      for (const { id, mine, row, todo } of plan) {
        if (todo === 'nothing') continue;
        if (print(id) !== mine) {
          again = true;
          continue;
        }
        if (todo === 'forget') delete device.seen[id];
        else if (todo === 'drop') {
          device.drop(id);
          delete device.seen[id];
          changed = true;
        } else if (todo === 'pull' || todo === 'compare') {
          const fresh = data.get(id);
          if (!fresh || fresh.deleted) {
            again = true;
            continue;
          }
          const theirs = device.clean(id, fresh.data);
          if (!theirs) continue; // Unreadable here, perhaps from a newer version of the app. Leave both alone.
          const same = mine === fingerprint(theirs);
          if (!same) {
            if (todo === 'compare') {
              device.split(id); // Both sides changed: keep this device's version as a separate copy.
              again = true;
            }
            device.put(id, theirs);
            changed = true;
          }
          device.seen[id] = { version: fresh.version, print: fingerprint(theirs) };
        } else {
          const at = `experiments?select=version&id=eq.${encodeURIComponent(id)}`;
          const body = todo === 'remove' ? { data: {}, deleted: true } : { data: upload(device.get(id)), deleted: false };
          let saved;
          try {
            saved = todo === 'add'
              ? await table('experiments?select=version', { method: 'POST', body: { id, data: body.data }, prefer: 'return=representation' })
              : await table(`${at}&version=eq.${row.version}`, { method: 'PATCH', body, prefer: 'return=representation' }); // Only if nobody changed it since we looked.
          } catch (e) {
            if (e.code === 'OFFLINE' || e.code === 'SIGNED_OUT') throw e;
            if (e.code === '23505') again = true; // Another tab or device just added it.
            else failure = e; // One experiment Neon won't take shouldn't hold up the others.
            continue;
          }
          if (!saved.length) again = true;
          else if (todo === 'remove') delete device.seen[id];
          else device.seen[id] = { version: saved[0].version, print: mine };
        }
        device.remember();
      }
      if (!again) break;
    }
    if (failure) throw failure;
    return changed;
  }

  return { run, decide, fingerprint };
});
