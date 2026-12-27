// Live editing on this computer: node brushwild/dev.mjs [port]
// Serves the folder on localhost only. When a file changes, the running game takes in just that part:
// - shaders, tuning.json and data files are handed to the modules that use them
// - a behaviour module (one that core.use() plugs in) is swapped, with the state of the game kept
// - core.js, main.js, index.html and the libraries reload the page, and you come back to the same place
// If new code fails, the last working version keeps running and the error shows on screen.
// Nothing in this file is used by the public site.
import { existsSync, readFileSync, statSync, watch } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, startServer } from './tools/server.mjs';

const LINK = /(from\s*|import\s*\(?\s*|new URL\(\s*)(['"])(\.{1,2}\/[^'"]+\.js)\2/g;

export async function startDev({ port = 0, root = ROOT } = {}) {
  const versions = new Map(), listeners = new Set(), seen = new Map();
  const read = (file) => { try { return readFileSync(path.join(root, file), 'utf8'); } catch { return null; } };
  const links = (file) => [...(read(file) ?? '').matchAll(LINK)].map((m) => path.posix.join(path.posix.dirname(file), m[3]));
  // Every game file that main.js leads to, and what each one imports.
  const graph = () => {
    const found = new Map(), queue = ['src/main.js', 'src/ui/debug.js', 'src/ui/perf.js', 'src/ui/zoo.js', 'src/ui/charge.js', 'src/ui/rhythm.js'];
    while (queue.length) { const file = queue.pop(); if (found.has(file)) continue; found.set(file, links(file)); queue.push(...found.get(file)); }
    return found;
  };
  // Modules that core.use() can swap: they export a default with a name and a start().
  const nameOf = (file) => /export default \{\s*(?:\/\/.*\n\s*)*name: '(\w+)'/.exec(read(file) ?? '')?.[1];

  // main.js uses this one only for the first land. After that the world module makes its own.
  const once = (file, used) => file === 'src/main.js' && used === 'src/world/supply.js';
  // The plug-ins that must be replaced when a file changes, or null if the whole page has to reload.
  const affected = (changed) => {
    const files = graph(), dirty = new Set([changed]), plugins = new Map();
    for (let grew = true; grew;) {
      grew = false;
      for (const [file, uses] of files) if (!dirty.has(file) && uses.some((u) => dirty.has(u) && !nameOf(u) && !once(file, u))) { dirty.add(file); grew = true; }
    }
    for (const file of dirty) { versions.set(file, (versions.get(file) ?? 0) + 1); const name = nameOf(file); if (name) plugins.set(name, file); }
    if (dirty.has('src/main.js') || !files.has(changed)) return null;
    return [...plugins].map(([name, file]) => ({ name, url: `/${file}?v=${versions.get(file)}` }));
  };

  const send = (message) => { for (const res of listeners) res.write(`data: ${JSON.stringify(message)}\n\n`); };
  const change = (file) => {
    const text = read(file);
    if (text === null || seen.get(file) === text) return; // Editors often save the same text twice.
    seen.set(file, text);
    if (/\.(glsl|json)$/.test(file) && !/^package|^tsconfig/.test(file)) send({ file, text });
    else if (/^src\/.*\.js$/.test(file)) { const plugins = affected(file); send(plugins?.length ? { file, plugins } : { file, reload: true }); } else if (file === 'index.html' || file.startsWith('vendor/')) send({ file, reload: true });
    else if (file.endsWith('.css')) send({ file, style: true });
  };

  const page = (req, res) => {
    const html = read('index.html').replace('<script type="module" src="src/main.js">', '<script src="/dev-client.js"></script>\n  <script type="module" src="src/main.js">');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(html);
  };
  const server = await startServer({
    port, root,
    routes: {
      '/': page, '/index.html': page,
      '/dev-client.js': (req, res) => res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(`(${client})();`),
      '/dev-events': (req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' }).write('retry: 500\n\n');
        listeners.add(res);
        req.on('close', () => listeners.delete(res));
      },
    },
    // Imports of files that changed point at their newest version, so the browser fetches them again.
    transform: (file, text) => (file.endsWith('.js') && file.startsWith('src/')
      ? text.replace(LINK, (all, before, quote, link) => { const v = versions.get(path.posix.join(path.posix.dirname(file), link)); return v ? `${before}${quote}${link}?v=${v}${quote}` : all; }) : null),
  });

  const pending = new Map();
  const watcher = watch(root, { recursive: true }, (event, name) => {
    if (!name) return;
    const file = name.split(path.sep).join('/');
    if (/^(node_modules|\.out|\.undo|tests|tools)\//.test(file) || !existsSync(path.join(root, file)) || statSync(path.join(root, file)).isDirectory()) return;
    clearTimeout(pending.get(file));
    pending.set(file, setTimeout(() => { pending.delete(file); change(file); }, 40));
  });
  return { url: server.url, close: () => { watcher.close(); for (const res of listeners) res.end(); return server.close(); } };
}

// Runs in the page, before the game starts.
function client() {
  const w = /** @type {any} */ (window), KEY = 'brushwild:place';
  const kept = sessionStorage.getItem(KEY);
  if (kept) { sessionStorage.removeItem(KEY); try { w.brushwildPlace = JSON.parse(kept); } catch { /* Start afresh. */ } }
  const oops = () => document.getElementById('oops');
  const fail = (file, error) => { console.warn(file, error); oops().hidden = false; oops().textContent = `${file}\n${error?.message ?? error}\nThe last working version keeps running.`; };
  const events = new EventSource('/dev-events');
  events.onmessage = async ({ data }) => {
    const { file, text, plugins, reload, style } = JSON.parse(data), core = w.brushwild;
    if (style) { document.querySelectorAll('link[rel=stylesheet]').forEach((link) => { link.href = `${link.getAttribute('href').split('?')[0]}?v=${Date.now()}`; }); return; }
    if (reload || !core) { if (core) sessionStorage.setItem(KEY, JSON.stringify({ ...core.state, mode: core.state.mode })); location.reload(); return; }
    oops().hidden = true;
    try {
      if (text !== undefined) core.setFile(file, file.endsWith('.json') ? JSON.parse(text) : text);
      else for (const { name, url } of plugins) { const module = await import(url); if (core.modules.has(name)) core.use(module.default); }
      document.dispatchEvent(new CustomEvent('brushwild-swapped', { detail: file }));
    } catch (error) { fail(file, error); }
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { url } = await startDev({ port: Number(process.argv[2] ?? 8124) });
  console.log(`${url}/?debug\nEdit anything in brushwild/src, brushwild/data or tuning.json and watch it change. Stop with Ctrl+C.`);
}
