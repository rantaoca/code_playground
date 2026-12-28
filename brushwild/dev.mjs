// Live editing on this computer: node brushwild/dev.mjs [port] [--tool path]
// Serves the folder on localhost only. When a file changes, the running game takes in just that part:
// - shaders, tuning.json and data files are handed to the modules that use them
// - a behaviour module (one that core.use() plugs in) is swapped, with the state of the game kept
// - core.js, main.js, index.html and the libraries reload the page, and you come back to the same place
// If new code fails, the last working version keeps running and the error shows on screen.
// It also adds the prompt box and the replay (dev/), and refuses requests that don't come from this computer's own pages.
// Nothing in this file is used by the public site.
import { existsSync, readFileSync, statSync, watch } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makePrompt } from './dev/prompt.mjs';
import { ROOT, startServer } from './tools/server.mjs';

const LINK = /(from\s*|import\s*\(?\s*|new URL\(\s*)(['"])(\.{1,2}\/[^'"]+\.js)\2/g;

// For the replay: a module's own variables can't be reached from outside, so the page gets a way in to those of the rules.
// They are found by how this project writes them, four spaces in: every let, and every const that holds {}, dice or presses.
const RULES = /name: '(player|things|quest|animals|fight|input)'/;
export function openUp(file, text) {
  if (file === 'src/lib/random.js') return text.replace(/\n( +)return next;/, '\n$1next.keep = (to) => (to === undefined ? s : (s = to)); return next;');
  const name = RULES.exec(text)?.[1], from = text.indexOf('  start(core) {\n');
  if (!name || from < 0) return text;
  const vars = [], consts = [];
  for (const [, kind, line] of text.slice(from).matchAll(/^ {4}(let|const) (.*)$/gm)) {
    let depth = 0, quote = '', part = '';
    const parts = [];
    for (const c of line) {
      if (quote) { if (c === quote) quote = ''; } else if (/['"`]/.test(c)) quote = c; else if (/[([{]/.test(c)) depth++; else if (/[)\]}]/.test(c)) depth--; else if (!depth && (c === ',' || c === ';')) { parts.push(part); part = ''; if (c === ';') break; continue; }
      part += c;
    }
    for (const [, one, value] of [...parts, part].map((text) => /^\s*([\w$]+)\s*(?:=\s*(.*))?$/.exec(text)).filter(Boolean)) if (kind === 'let') vars.push(one); else if (/^(\{|rng\(|new Presses\()/.test(value ?? '')) consts.push(one);
  }
  const at = from + '  start(core) {'.length, way = `{ get: () => ({ ${[...vars, ...consts].join(', ')} }), set: (to) => { ${vars.length ? `({ ${vars.join(', ')} } = to);` : ''} } }`;
  return `${text.slice(0, at)} globalThis.brushwildInside?.('${name}', ${way});${text.slice(at)}`;
}

// tool: the command that the prompt box runs, with its first arguments. Without it nothing can be started. Only the last lines of
// this file name the real one, so that no test starts it by accident.
/** @param {{ port?: number, root?: string, tool?: string[] | null, patience?: number }} options */
export async function startDev({ port = 0, root = ROOT, tool = null, patience } = {}) {
  const versions = new Map(), listeners = new Map(), seen = new Map();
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

  // These are used only for the first land. After that the world module makes its own.
  const once = (file, used) => (file === 'src/main.js' && used === 'src/world/supply.js') || (file === 'src/early.js' && used === 'src/world/worker.js');
  // The plug-ins that must be replaced when these files change, or null if the whole page has to reload.
  const affected = (changed) => {
    const files = graph(), dirty = new Set(changed), plugins = new Map();
    for (let grew = true; grew;) {
      grew = false;
      for (const [file, uses] of files) if (!dirty.has(file) && uses.some((u) => dirty.has(u) && !nameOf(u) && !once(file, u))) { dirty.add(file); grew = true; }
    }
    for (const file of dirty) { versions.set(file, (versions.get(file) ?? 0) + 1); const name = nameOf(file); if (name) plugins.set(name, file); }
    if (!plugins.size || dirty.has('src/main.js') || changed.some((file) => !files.has(file))) return null;
    return [...plugins].map(([name, file]) => ({ name, url: `/${file}?v=${versions.get(file)}` }));
  };

  const send = (message) => { for (const [res] of listeners) res.write(`data: ${JSON.stringify(message)}\n\n`); };
  // Takes in everything that has changed at once, so files that belong together arrive together.
  const change = (files) => {
    const list = [], code = [];
    for (const file of files) {
      const text = read(file);
      if (text === null || seen.get(file) === text) continue; // Editors often save the same text twice.
      seen.set(file, text);
      if (/\.(glsl|json)$/.test(file) && !/^package|^tsconfig/.test(file)) list.push({ file, text });
      else if (/^src\/.*\.js$/.test(file)) code.push(file);
      else if (file === 'index.html' || file.startsWith('vendor/')) list.push({ file, reload: true });
      else if (file.endsWith('.css')) list.push({ file, style: true });
    }
    if (code.length) { const plugins = affected(code); list.push(plugins ? { file: code.join(', '), plugins } : { file: code.join(', '), reload: true }); }
    if (list.length) send({ list });
  };

  // While the tool is at work, its changes wait until it is done.
  const pending = new Set();
  let timer, held = false;
  const soon = () => { clearTimeout(timer); if (!held) timer = setTimeout(() => { const files = [...pending]; pending.clear(); change(files); }, 40); };
  const prompt = makePrompt({ root, tool, patience, hold(yes) { held = yes; soon(); }, tell(status) { for (const [res, trusted] of listeners) if (trusted) res.write(`data: ${JSON.stringify({ status })}\n\n`); } });

  const page = (req, res) => {
    const early = versions.get('src/early.js'); // main.js imports its newest version, so the page has to begin with that one
    const html = read('index.html').replace('src="src/early.js"', `src="src/early.js${early ? `?v=${early}` : ''}"`).replace('<script type="module" src="src/main.js">', `<script src="/dev-client.js" data-key="${prompt.key}"></script>\n  <script type="module" src="/dev-page.js"></script>\n  <script type="module" src="src/main.js">`);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(html);
  };
  // A web page elsewhere could give its own name the address 127.0.0.1 and so reach this server. The browser then sends that name.
  const allow = (req, res) => {
    res.setHeader('X-Frame-Options', 'DENY'); res.setHeader('Cross-Origin-Resource-Policy', 'same-origin'); res.setHeader('X-Content-Type-Options', 'nosniff');
    return [`127.0.0.1:${req.socket.localPort}`, `localhost:${req.socket.localPort}`].includes(req.headers.host ?? '');
  };
  const server = await startServer({
    port, root, allow,
    routes: {
      '/': page, '/index.html': page,
      '/dev-client.js': (req, res) => res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(`(${client})();`),
      '/dev-page.js': (req, res) => res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' }).end(readFileSync(new URL('./dev/page.js', import.meta.url), 'utf8')),
      // What the prompt box shows goes only to a page with the key.
      '/dev-events': (req, res) => {
        const given = new URL(req.url, 'http://localhost').searchParams.get('key'), trusted = prompt.right(given);
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' }).write(`retry: 500\n\ndata: ${JSON.stringify(trusted ? { status: prompt.status } : { stale: given !== null })}\n\n`);
        listeners.set(res, trusted);
        req.on('close', () => listeners.delete(res));
      },
      ...prompt.routes,
    },
    // Imports of files that changed point at their newest version, so the browser fetches them again.
    transform: (file, text) => (file.endsWith('.js') && file.startsWith('src/')
      ? openUp(file, text).replace(LINK, (all, before, quote, link) => { const v = versions.get(path.posix.join(path.posix.dirname(file), link)); return v ? `${before}${quote}${link}?v=${v}${quote}` : all; }) : null),
  });

  const watcher = watch(root, { recursive: true }, (event, name) => {
    if (!name) return;
    const file = name.split(path.sep).join('/');
    if (/^(node_modules|\.out|\.undo|tests|tools|dev)\//.test(file) || !existsSync(path.join(root, file)) || statSync(path.join(root, file)).isDirectory()) return;
    pending.add(file); soon();
  });
  return { url: server.url, prompt, affected, close: () => { prompt.close(); watcher.close(); clearTimeout(timer); for (const [res] of listeners) res.end(); return server.close(); } };
}

// Runs in the page, before the game starts.
function client() {
  const w = /** @type {any} */ (window), KEY = 'brushwild:place';
  const kept = sessionStorage.getItem(KEY);
  if (kept) { sessionStorage.removeItem(KEY); try { w.brushwildPlace = JSON.parse(kept); } catch { /* Start afresh. */ } }
  const key = document.currentScript.dataset.key; delete document.currentScript.dataset.key;
  w.brushwildDev = { key, status: null };
  const oops = () => document.getElementById('oops'), told = (name, detail) => document.dispatchEvent(new CustomEvent(name, { detail }));
  const fail = (file, error) => { console.warn(file, error); oops().hidden = false; oops().textContent = `${file}\n${error?.message ?? error}\nThe last working version keeps running.`; };
  const events = new EventSource(`/dev-events?key=${key}`);
  events.onmessage = async ({ data }) => {
    const { list, status, stale } = JSON.parse(data), core = w.brushwild;
    if (status || stale) { w.brushwildDev.status = status ?? { stale: true }; told('brushwild-status'); }
    if (!list) return;
    if (!core?.ready || list.some(({ reload }) => reload)) {
      const place = core?.ready ? { ...core.state, mode: core.state.mode === 'prompt' ? 'pause' : core.state.mode } : w.brushwildPlace;
      if (place) sessionStorage.setItem(KEY, JSON.stringify(place));
      location.reload(); return;
    }
    oops().hidden = true;
    for (const { file, text, plugins, style } of list) try {
      if (style) document.querySelectorAll('link[rel=stylesheet]').forEach((link) => { link.href = `${link.getAttribute('href').split('?')[0]}?v=${Date.now()}`; });
      else if (text !== undefined) core.setFile(file, file.endsWith('.json') ? JSON.parse(text) : text);
      else for (const { name, url } of plugins) { const module = await import(url); if (core.modules.has(name)) core.use(module.default); }
      told('brushwild-swapped', file);
    } catch (error) { fail(file, error); }
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), at = args.indexOf('--tool'), given = at < 0 ? null : path.resolve(args.splice(at, 2)[1] ?? '');
  if (given && !(existsSync(given) && statSync(given).isFile())) { console.error(`There is no tool at ${given}.`); process.exit(2); }
  const dev = await startDev({ port: Number(args[0] ?? 8124), tool: !given ? ['claude'] : /\.m?js$/.test(given) ? [process.execPath, given] : [given] });
  process.on('exit', () => dev.prompt.close());
  for (const name of /** @type {const} */ (['SIGINT', 'SIGTERM', 'SIGHUP'])) process.on(name, () => process.exit(0));
  console.log(`${dev.url}/?debug
Edit anything in brushwild/src, brushwild/data or tuning.json and watch it change.
  T  say what to change. ${given ?? 'claude'} then edits src/, data/, tuning.json and index.html, nothing else
  B  go back 5 seconds. They play again until you press something
  U  undo what the last prompt changed
Stop with Ctrl+C.`);
}
