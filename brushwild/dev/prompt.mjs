// Asks a command-line tool to change the game, from inside the running game. Only for dev.mjs, on your own computer.
// dev/page.js is the part of it in the page. This part
// - lets in only requests from the page that dev.mjs served, with the key it was given,
// - runs the tool, one prompt at a time, and passes on what it says,
// - keeps a restore point before each prompt, for undo, and puts back whatever the tool may not change.
import { spawn } from 'node:child_process';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// --- The tool, all in one place --------------------------------------------------------------------------------------
// UNCHECKED: these options were written from memory. The real tool was never run while this was built. If it doesn't know one
// of them, the game says which. Correct it here. Never add an option that skips its questions about permissions.
const EDITS = ['src/**', 'data/**', 'tuning.json', 'index.html'], LOCKED = ['dev.mjs', 'dev/**', 'tools/**', 'tests/**', 'vendor/**', 'node_modules/**', 'package.json', 'package-lock.json', 'tsconfig.json', '*.md', '.*', '.*/**', '**/.*', '**/.*/**'];
const FORBIDDEN = ['Bash', 'PowerShell', 'WebFetch', 'WebSearch', 'Task', 'Agent', 'NotebookEdit', 'Skill'];
export const options = (talk) => [
  '-p', // answers one prompt, which it reads from its standard input, and ends
  '--output-format', 'stream-json', '--verbose', // one JSON object per line
  '--tools', 'Read,Glob,Grep,Edit,Write', // the only tools there are
  '--allowedTools', ['Read(./**)', ...EDITS.map((file) => `Edit(./${file})`)].join(','), // Edit also stands for Write
  '--disallowedTools', [...FORBIDDEN, ...LOCKED.map((file) => `Edit(./${file})`)].join(','), // wins over what your own settings allow
  '--permission-mode', 'default', // whatever isn't allowed above is refused, since nobody is there to ask
  '--strict-mcp-config', // no other servers or connectors
  ...(talk ? ['--resume', talk] : []), // goes on with the conversation
];
// What went wrong, in words that say what to do. The first that fits what the tool wrote.
const TROUBLE = [
  [/unknown (?:option|argument)s?:? *['"“]?(-{1,2}[\w-]+)/i, ([, name]) => `The tool doesn’t know the option ${name}. Correct it at the top of brushwild/dev/prompt.mjs, then start dev.mjs again.`],
  [/no conversation found|(?:conversation|session)[^\n]{0,60}(?:not found|expired|doesn.t exist|does not exist)/i, () => 'That conversation has ended. Send it again to begin a new one.', 'ended'],
  [/please run \/login|not (?:logged|signed) in|log ?in again|invalid (?:api key|authentication)|authentication[ _]error|oauth token/i, () => 'You aren’t signed in. Open a terminal, run the tool once and sign in there. Then send this again.'],
];
// The prompt, as the tool gets it.
const letter = ({ words, at, now, picture, first }) => `${first ? `You are changing Brushwild, a game that is running in front of me. Work in this folder. You can read all of it, but edit only src/, data/, tuning.json and index.html, and you can't run commands. AGENTS.md explains how the game is built. Prefer a number in tuning.json or data/ over new code. The running game takes in what you change as soon as you are done. Answer in one to three short, plain sentences.

` : ''}What I want:
${words}

${at ? `I am pointing at: ${at.name}${at.files.length ? ` (made by ${at.files.join(', ')})` : ''}\n` : ''}${now ? `The game at this moment:\n${now}\n` : ''}${picture ? `A picture of this moment is in ${picture}. Look at it if it helps.\n` : ''}`;
// ---------------------------------------------------------------------------------------------------------------------

const KEEP = 20, LARGEST = 4e6, LINES = 60, WORDS = 8000; // restore points, bytes of a request, lines and letters
const HOME = '.undo', SKIP = new Set(['node_modules', '.out', HOME]);
const hash = (data) => createHash('sha256').update(data).digest('hex');
const short = (text, most = 400) => { const one = String(text).trim(); return one.length > most ? `${one.slice(0, most)}…` : one; };

// What the tool may change: what the game loads. The rest of the folder runs on your computer.
export const mayEdit = (file) => (/^(src|data)\/./.test(file) || file === 'tuning.json' || file === 'index.html') && !file.split('/').some((part) => part.startsWith('.'));

// Every file in the folder, as paths with /. Links are left alone.
function list(root, dir = '', found = []) {
  for (const one of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const file = dir ? `${dir}/${one.name}` : one.name;
    if (SKIP.has(file) || one.name === '.DS_Store') continue;
    if (one.isDirectory()) list(root, file, found); else if (one.isFile()) found.push(file);
  }
  return found;
}

// tool: the command and its first arguments, or null for none. tell(status) hears every change. hold(yes) stops the game from taking in
// files while the tool is at work, so that it never gets half of a change. patience: seconds of silence before the tool is stopped.
export function makePrompt({ root, tool = null, tell = () => {}, hold = () => {}, patience = 600 }) {
  const key = randomBytes(32).toString('hex'), home = path.join(root, HOME), full = (file) => path.join(root, ...file.split('/'));
  const status = { tool: Boolean(tool), running: false, since: 0, words: '', lines: /** @type {{ who: string, text: string }[]} */ ([]), end: /** @type {null | { how: string, text: string, changed: boolean }} */ (null), back: /** @type {string | null} */ (null), talk: false };
  let talk = null, child = null, over = Promise.resolve(), finishNow = () => {}, stopper = () => {};

  // --- Restore points ---
  const read = (file) => JSON.parse(fs.readFileSync(path.join(home, file), 'utf8'));
  const write = (file, value) => { fs.mkdirSync(home, { recursive: true }); fs.writeFileSync(path.join(home, `${file}.new`), JSON.stringify(value, null, 1)); fs.renameSync(path.join(home, `${file}.new`), path.join(home, file)); };
  const numbered = (dir) => { try { return fs.readdirSync(dir).filter((name) => /^\d+$/.test(name)).map(Number).sort((a, b) => a - b); } catch { return []; } };
  const points = () => numbered(home).filter((n) => fs.existsSync(path.join(home, String(n), 'point.json')));
  const prune = (dir) => { for (const n of numbered(dir).slice(0, -KEEP)) fs.rmSync(path.join(dir, String(n)), { recursive: true }); };
  const hashes = () => Object.fromEntries(list(root).filter(mayEdit).map((file) => [file, hash(fs.readFileSync(full(file)))]));
  const differ = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((file) => a[file] !== b[file]).sort();
  const refresh = () => { const last = points().at(-1); status.back = last === undefined ? null : short(read(`${last}/point.json`).words, 80); status.talk = Boolean(talk); };

  // Copies what the tool may change. It gets its number last, so half a copy is never used.
  const save = (words) => {
    const n = (numbered(home).at(-1) ?? 0) + 1, made = path.join(home, 'new'), before = {};
    fs.rmSync(made, { recursive: true, force: true });
    for (const file of list(root).filter(mayEdit)) { const data = fs.readFileSync(full(file)), to = path.join(made, 'files', file); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, data); before[file] = hash(data); }
    fs.mkdirSync(made, { recursive: true });
    fs.writeFileSync(path.join(made, 'point.json'), JSON.stringify({ words, before, after: null }));
    fs.renameSync(made, path.join(home, String(n)));
    prune(home);
    return n;
  };
  // Nothing is ever thrown away: what gives way to an older version is kept in .undo/aside/.
  const setAside = (files) => {
    const dir = path.join(home, 'aside'), n = (numbered(dir).at(-1) ?? 0) + 1;
    for (const file of files) if (fs.existsSync(full(file))) { const to = path.join(dir, String(n), file); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(full(file), to); }
    prune(dir);
    return `${HOME}/aside/${n}/`;
  };
  // Puts a file back, or takes away one that wasn't there.
  const put = (file, data) => {
    if (data) { fs.mkdirSync(path.dirname(full(file)), { recursive: true }); fs.writeFileSync(full(file), data); return; }
    fs.rmSync(full(file), { force: true });
    for (let dir = path.posix.dirname(file); dir !== '.' && fs.readdirSync(full(dir)).length === 0; dir = path.posix.dirname(dir)) fs.rmdirSync(full(dir));
  };

  // Takes back what the last prompt changed, and nothing else. If you have edited one of those files since, it first asks.
  const undo = (sure) => {
    if (child) return { code: 409, text: 'Stop it first.' };
    const n = points().at(-1);
    if (n === undefined) return { code: 200, text: 'Nothing to undo.' };
    const { before, after, words } = read(`${n}/point.json`), now = hashes();
    // Without a list from after the prompt (dev.mjs was killed in the middle of it) nobody knows who changed what.
    const files = differ(before, after ?? now).filter((file) => mayEdit(file) && now[file] !== before[file]), yours = files.filter((file) => !after || now[file] !== after[file]);
    const mark = hash(JSON.stringify([n, yours.map((file) => now[file] ?? '')]));
    if (yours.length && sure !== mark) return { code: 200, sure: mark, text: `${yours.join(', ')} changed after that prompt, perhaps by your own hand. Undo once more to lose that too.` };
    const old = files.map((file) => [file, before[file] ? fs.readFileSync(path.join(home, String(n), 'files', ...file.split('/'))) : null]);
    setAside(files);
    for (const [file, data] of old) put(file, data);
    fs.rmSync(path.join(home, String(n)), { recursive: true });
    status.lines = []; status.words = ''; status.end = null;
    refresh(); tell(status);
    return { code: 200, text: `Undone: “${short(words, 60)}”` };
  };

  // Everything the tool may not change, in memory, where it can't reach it. What is installed is too large for that, so there only
  // sizes and times are compared.
  const guard = () => {
    const locked = () => list(root).filter((file) => !mayEdit(file)), kept = new Map(locked().map((file) => [file, fs.readFileSync(full(file))]));
    const installed = () => { try { return fs.readdirSync(full('node_modules'), { recursive: true, encoding: 'utf8' }).map((name) => { const { size, mtimeMs } = fs.lstatSync(path.join(root, 'node_modules', name)); return `${name} ${size} ${mtimeMs}`; }).join('\n'); } catch { return ''; } };
    const was = installed();
    return () => {
      const wrong = [...new Set([...kept.keys(), ...locked()])].filter((file) => { const was = kept.get(file); return !was || !fs.existsSync(full(file)) || !was.equals(fs.readFileSync(full(file))); }).sort(), said = [];
      if (wrong.length) { const where = setAside(wrong); for (const file of wrong) put(file, kept.get(file)); said.push(`Put back ${wrong.join(', ')}: only you may change that. The other version is in ${where}`); }
      if (installed() !== was) said.push('Something in node_modules changed. Delete that folder and run npm ci before you use the tools.');
      return said;
    };
  };

  // --- Running the tool ---
  const add = (who, text) => { status.lines.push({ who, text: short(text, 1500) }); if (status.lines.length > LINES) status.lines.shift(); };

  const start = ({ words, at, now, picture }) => {
    let shown = null;
    fs.mkdirSync(home, { recursive: true });
    if (picture) { shown = `${HOME}/screen.jpg`; fs.writeFileSync(path.join(root, shown), picture); }
    const n = save(words), putBack = guard(), first = !talk;
    let half = '', noise = '', result = null, why = null, silence, ended = false, resolve;
    over = new Promise((done) => { resolve = done; });
    Object.assign(status, { running: true, since: Date.now(), words, lines: [], end: null });
    hold(true); refresh(); tell(status);

    const stop = (reason, at_once = false) => {
      why ??= reason;
      child?.kill(at_once ? 'SIGKILL' : 'SIGTERM');
      if (!at_once) setTimeout(() => { if (!ended) mine.kill('SIGKILL'); }, 1500).unref();
    };
    const listen = () => { clearTimeout(silence); silence = setTimeout(() => stop(`Nothing came from the tool for ${Math.round(patience / 60) || 1} minutes, so it was stopped.`), patience * 1000); silence.unref(); };
    const hear = (line) => {
      let one; try { one = JSON.parse(line); } catch { /* not for us */ }
      if (typeof one !== 'object' || one === null) { noise = `${noise}${line}\n`.slice(-3000); return; }
      if (typeof one.session_id === 'string' && /^\w[\w-]{3,99}$/.test(one.session_id) && one.session_id !== talk) { talk = one.session_id; write('talk.json', talk); }
      if (one.type === 'result') result = one;
      if (one.type !== 'assistant' || !Array.isArray(one.message?.content)) return;
      for (const part of one.message.content) {
        if (part?.type === 'text' && typeof part.text === 'string' && part.text.trim()) add('tool', part.text);
        if (part?.type !== 'tool_use') continue;
        const about = part.input?.file_path ?? part.input?.pattern ?? '';
        add('note', `${part.name} ${String(about).replace(`${root}${path.sep}`, '')}`.trim());
        if (FORBIDDEN.includes(part.name) || /^mcp__/.test(part.name)) stop(`It tried to use ${part.name}, which it may not, so it was stopped.`);
      }
      tell(status);
    };

    // Always runs exactly once, whatever has happened.
    const finish = (code) => {
      if (ended) return;
      ended = true; clearTimeout(silence); child = null;
      if (half.trim()) hear(half);
      const said = [];
      let changed = [];
      try {
        said.push(...putBack());
        const point = read(`${n}/point.json`), after = hashes();
        changed = differ(point.before, after);
        if (changed.length) write(`${n}/point.json`, { ...point, after }); else fs.rmSync(path.join(home, String(n)), { recursive: true });
      } catch (error) { said.push(`The folder couldn’t be compared with the restore point: ${error.message}`); }
      const problem = result?.is_error ? `${result.result ?? ''} ${(result.errors ?? []).join?.(' ') ?? ''} ${result.subtype ?? ''}` : '', wrote = `${problem}\n${noise}`, known = why || (code === 0 && result && !result.is_error) ? null : TROUBLE.find(([look]) => look.test(wrote));
      if (known?.[2] === 'ended') { talk = null; write('talk.json', null); }
      const failed = why ?? (known ? known[1](known[0].exec(wrote)) : result?.is_error ? `The tool gave up: ${short(problem)}` : code !== 0 ? `The tool ended with an error (${code}). ${short(noise.trim().split('\n').slice(-6).join('\n'))}` : !result ? `The tool said nothing that this can read.${noise.trim() ? ` It began with: ${short(noise, 160)}` : ''}` : null);
      const files = changed.length ? `Changed ${changed.join(', ')}.` : 'No file was changed.';
      status.end = { how: why ? 'stopped' : failed ? 'failed' : 'done', text: [failed, files, ...said].filter(Boolean).join('\n'), changed: changed.length > 0 };
      status.running = false;
      refresh(); hold(false); tell(status); resolve();
    };

    // A list of arguments, never a shell, and your words go in through standard input.
    const [command, ...given] = tool;
    let mine;
    try { mine = child = spawn(command, [...given, ...options(talk)], { cwd: root, shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }); } catch (error) { why = `“${command}” couldn’t be started: ${error.message}`; finish(null); return; }
    stopper = () => stop('Stopped.');
    finishNow = () => { stop('dev.mjs was stopped.', true); finish(null); };
    mine.on('error', (error) => { why ??= /** @type {any} */ (error).code === 'ENOENT' ? `“${command}” wasn’t found. Install it, or say where it is: node brushwild/dev.mjs --tool /path/to/it` : `“${command}” couldn’t be started: ${error.message}`; finish(null); });
    mine.stdin.on('error', () => {}); // it ended before it had read everything
    mine.stdin.end(letter({ words, at, now, picture: shown, first }));
    mine.stdout.setEncoding('utf8').on('data', (text) => { listen(); half += text; const lines = half.split('\n'); half = lines.pop().slice(-LARGEST); for (const line of lines) if (line.trim()) hear(line); });
    mine.stderr.setEncoding('utf8').on('data', (text) => { listen(); noise = `${noise}${text}`.slice(-3000); });
    mine.on('close', (code) => finish(code));
    mine.on('exit', (code) => { setTimeout(() => finish(code), 1000).unref(); }); // something it started may still hold the line
    listen();
  };

  // --- Requests ---
  const right = (given) => typeof given === 'string' && timingSafeEqual(createHash('sha256').update(given).digest(), createHash('sha256').update(key).digest());
  const asText = (x, most) => (typeof x === 'string' ? x.replace(/\0/g, '').slice(0, most) : '');
  const does = {
    '/dev-prompt/send': (body) => {
      if (!tool) return { code: 503, text: 'dev.mjs was started without a tool.' };
      if (child) return { code: 409, text: 'It is still at work on the last one.' };
      const words = asText(body.words, WORDS).trim();
      if (!words) return { code: 400, text: 'Say what you want.' };
      const at = body.at && typeof body.at === 'object' && asText(body.at.name, 80) ? { name: asText(body.at.name, 80), files: (Array.isArray(body.at.files) ? body.at.files : []).filter((file) => typeof file === 'string' && mayEdit(file) && !file.includes('..') && fs.existsSync(full(file))).slice(0, 8) } : null;
      const bytes = Buffer.from(/^data:image\/jpeg;base64,([\w+/=]+)$/.exec(asText(body.picture, LARGEST))?.[1] ?? '', 'base64'), picture = bytes[0] === 0xff && bytes[1] === 0xd8 ? bytes : null;
      start({ words, at, now: asText(body.now, 4000), picture });
      return { code: 202, text: '' };
    },
    '/dev-prompt/stop': () => { stopper(); return { code: 200, text: child ? 'Stopping.' : 'Nothing is running.' }; },
    '/dev-prompt/undo': (body) => undo(asText(body.sure, 100)),
    '/dev-prompt/new': () => { if (child) return { code: 409, text: 'Stop it first.' }; talk = null; write('talk.json', null); Object.assign(status, { lines: [], words: '', end: null }); refresh(); tell(status); return { code: 200, text: 'A new conversation.' }; },
  };
  const handle = (run) => (req, res) => {
    const answer = (code, more = {}, headers = {}) => { req.resume(); res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers }).end(JSON.stringify({ ...more, status })); };
    const refuse = (code, text, headers) => { req.resume(); res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers }).end(JSON.stringify({ text })); };
    if (req.method !== 'POST') { refuse(405, 'Only POST.', { Allow: 'POST' }); return; }
    if (req.headers.origin !== `http://${req.headers.host}`) { refuse(403, 'Only from the game’s own page.'); return; } // dev.mjs has checked the host
    if (!right(req.headers['x-brushwild-key'])) { refuse(403, 'dev.mjs was started again. Reload the page.'); return; }
    if (!/^application\/json(;|$)/.test(req.headers['content-type'] ?? '')) { refuse(415, 'Only JSON.'); return; }
    if (Number(req.headers['content-length'] ?? 0) > LARGEST) { refuse(413, 'Too large.'); return; }
    const parts = []; let size = 0;
    req.on('data', (part) => { size += part.length; if (size <= LARGEST) parts.push(part); });
    req.on('end', () => {
      if (size > LARGEST) { refuse(413, 'Too large.'); return; }
      let body; try { body = JSON.parse(Buffer.concat(parts).toString('utf8') || '{}'); } catch { /* answered below */ }
      if (typeof body !== 'object' || body === null || Array.isArray(body)) { refuse(400, 'Not a JSON object.'); return; }
      try { const { code, ...more } = run(body); answer(code, more); } catch (error) { console.error(error); answer(500, { text: `That failed: ${error.message}` }); }
    });
  };

  try { const was = read('talk.json'); if (typeof was === 'string') talk = was; } catch { /* no conversation yet */ }
  refresh();
  return {
    key, right, status, routes: Object.fromEntries(Object.entries(does).map(([name, run]) => [name, handle(run)])),
    get over() { return over; },
    // The server ends: so does the tool, at once.
    close() { if (child) finishNow(); },
  };
}
