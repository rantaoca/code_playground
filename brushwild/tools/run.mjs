// The one way to start every check: node brushwild/tools/run.mjs <serve|test|shots|film|bot|perf|live|prompt> [options]
// Output goes to brushwild/.out/, which git ignores.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { ROOT, startServer } from './server.mjs';

const [command, ...rest] = process.argv.slice(2);
const options = {};
for (let i = 0; i < rest.length; i++) {
  if (!rest[i].startsWith('--')) { (options._ ??= []).push(rest[i]); continue; }
  const next = rest[i + 1];
  options[rest[i].slice(2)] = next === undefined || next.startsWith('--') ? true : rest[++i];
}
const OUT = path.join(ROOT, '.out');
mkdirSync(OUT, { recursive: true });

// Runs another program and passes its exit code on.
const program = (cmd, args) => new Promise((resolve) => {
  spawn(cmd, args, { cwd: ROOT, stdio: 'inherit' }).on('exit', (code) => resolve(code ?? 1));
});

const commands = {
  async serve() {
    const { url } = await startServer({ port: Number(options.port ?? 8123) });
    writeFileSync(path.join(OUT, 'serve.pid'), String(process.pid));
    console.log(`Serving ${url} as process ${process.pid}. Stop it with: kill ${process.pid}`);
    return new Promise(() => {});
  },
  // The type check first (if there is any game code yet), then the unit tests.
  async test() {
    const code = existsSync(path.join(ROOT, 'src')) ? await program(process.execPath, ['node_modules/typescript/bin/tsc', '-p', '.']) : 0;
    const files = readdirSync(path.join(ROOT, 'tests')).filter((f) => f.endsWith('.test.mjs')).map((f) => `tests/${f}`);
    return (await program(process.execPath, ['--test', `--test-concurrency=${availableParallelism()}`, ...(options._ ?? files)])) || code; // node itself would leave one core idle
  },
  shots: () => import('./shots.mjs').then((m) => m.shots({ options })),
  film: () => import('./film.mjs').then((m) => m.film({ options })),
  bot: () => import('./bot.mjs').then((m) => m.bot({ options })),
  live: () => import('./live.mjs').then((m) => m.live()),
  prompt: () => import('./prompt.mjs').then((m) => m.prompt({ options })),
  perf: () => import('./perf.mjs').then((m) => m.perf({ options })),
};

if (!commands[command]) {
  console.error('Usage: node brushwild/tools/run.mjs <serve|test|shots|film|bot|perf|live|prompt> [options]');
  process.exit(2);
}
process.exit((await commands[command]()) ?? 0);
