// Serves the brushwild folder on this computer only. Used by the test tools.
import http from 'node:http';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm', '.glsl': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
};

// routes: { '/path': (req, res) => ... } for anything that isn't a plain file.
// transform(file, text) can return a changed text for a script, or null to send it as it is.
// allow(req, res) can refuse a request before anything else happens, and set headers for every answer.
export function startServer({ port = 0, root = ROOT, routes = {}, transform = null, allow = null } = {}) {
  const server = http.createServer((req, res) => {
    if (allow && !allow(req, res)) { res.writeHead(403).end('Refused'); return; }
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
    catch { res.writeHead(400).end(); return; }
    if (routes[pathname]) { routes[pathname](req, res); return; }
    let file = path.join(root, pathname);
    if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
    let stat;
    try {
      stat = statSync(file);
      if (stat.isDirectory()) { file = path.join(file, 'index.html'); stat = statSync(file); }
    } catch { res.writeHead(404).end('Not found'); return; }
    const changed = transform && /\.js$/.test(file) ? transform(path.relative(root, file).split(path.sep).join('/'), readFileSync(file, 'utf8')) : null;
    if (changed !== null) { res.writeHead(200, { 'Content-Type': TYPES['.js'], 'Cache-Control': 'no-store' }).end(changed); return; }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream',
      'Content-Length': stat.size, 'Cache-Control': 'no-store',
    });
    if (req.method === 'HEAD') res.end(); else createReadStream(file).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const url = `http://127.0.0.1:${server.address().port}`;
      resolve({ url, server, close: () => new Promise((done) => { server.closeAllConnections(); server.close(done); }) });
    });
  });
}
