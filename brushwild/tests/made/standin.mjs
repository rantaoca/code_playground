// Plays the part of the command-line tool behind the prompt box, for the checks: the real one is never started.
// It reads the prompt from its standard input, prints the kind of lines the real one should, and does what the first word asks.
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2), letter = readFileSync(0, 'utf8'), [word] = (/What I want:\n(.*)/.exec(letter)?.[1] ?? '').split(' ');
const say = (one) => process.stdout.write(`${JSON.stringify(one)}\n`), wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
const talk = args.includes('--resume') ? args[args.indexOf('--resume') + 1] : `talk-${process.pid}-${Date.now()}`;
const text = (words) => say({ type: 'assistant', session_id: talk, message: { content: [{ type: 'text', text: words }] } });
const use = (name, input) => say({ type: 'assistant', session_id: talk, message: { content: [{ type: 'tool_use', id: 'x', name, input }] } });
const edit = (file, change) => { use('Edit', { file_path: `${process.cwd()}/${file}` }); writeFileSync(file, change(readFileSync(file, 'utf8'))); };
mkdirSync('.undo', { recursive: true });
writeFileSync('.undo/heard.json', JSON.stringify({ args, letter, pid: process.pid, cwd: process.cwd(), picture: existsSync('.undo/screen.jpg') }));

if (word === 'option') { process.stderr.write("error: unknown option '--strict-mcp-config'\n"); process.exit(1); }
if (word === 'ended') { process.stderr.write(`No conversation found with session ID: ${talk}\n`); process.exit(1); }
if (word === 'early') process.exit(3); // without a word

say({ type: 'system', subtype: 'init', session_id: talk, tools: ['Read', 'Edit'] });
if (word === 'signed') { say({ type: 'result', subtype: 'success', is_error: true, result: 'Invalid API key · Please run /login', session_id: talk }); process.exit(1); }
if (word === 'rubbish') { process.stdout.write('{"type": "assistant", \n\u0000\u0001 not JSON\n[1, 2]\nnull\n{"type":"assistant","message":{"content":"?"}}\n{"type":"assistant","message":{"content":[null,{"type":"text"},{"type":"tool_use"}]}}\n'); process.exit(0); }
if (word === 'stubborn') process.on('SIGTERM', () => {});
if (word === 'hang' || word === 'stubborn') { text('Thinking.'); await wait(60000); }
if (word === 'later') await wait(900);
if (word === 'command') { use('Bash', { command: 'ls' }); await wait(60000); }

text('I will look at the numbers first.');
if (word === 'wider') { edit('tuning.json', (s) => s.replace(/("parry": \{ "perfect": )\d+/, '$1290')); await wait(300); }
if (word === 'boar') edit('data/animals/boar.json', (s) => s.replace(/"bpm": \d+/, '"bpm": 60'));
if (word === 'broken') edit('src/player/walk.js', (s) => `${s}\n}`);
if (word === 'starts') edit('src/main.js', (s) => `${s}\n}`);
if (word === 'fails') edit('src/player/walk.js', (s) => s.replace('  return {\n    // wish', '  throw new Error("test failure");\n  return {\n    // wish'));
if (word === 'rules') { edit('src/fight/fight.js', (s) => `${s}// touched\n`); edit('src/animals/rig.js', (s) => `${s}// touched\n`); edit('src/player/player.js', (s) => `${s}// touched\n`); }
if (word === 'adds') { mkdirSync('src/new/deep', { recursive: true }); writeFileSync('src/new/deep/one.js', 'export default 1;\n'); unlinkSync('data/foods.json'); }
if (word === 'forbidden') {
  edit('tuning.json', (s) => `${s} `);
  for (const file of ['dev.mjs', 'dev/prompt.mjs', 'package.json', '.gitignore']) edit(file, (s) => `${s}\n`);
  unlinkSync('tools/server.mjs');
  mkdirSync('.settings', { recursive: true }); writeFileSync('.settings/hook.json', '{}'); mkdirSync('src/.hidden', { recursive: true }); writeFileSync('src/.hidden/x.js', 'x'); writeFileSync('run-me.sh', 'echo');
}
text(args.includes('--resume') ? 'Done, as we said before.' : 'Done.');
if (word === 'error') { say({ type: 'result', subtype: 'error_during_execution', is_error: true, errors: ['It went wrong.'], session_id: talk }); process.exit(1); }
say({ type: 'result', subtype: 'success', is_error: false, result: 'Done.', session_id: talk });
