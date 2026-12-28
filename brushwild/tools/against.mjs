// How much slower or faster this version is than an older one: perf --only walk --against <commit>. A copy of the old one goes
// into .out, and both are measured in turns, since this computer changes its speed from hour to hour. Two pairs, and a third
// if they disagree. Nothing else may run meanwhile.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import { LIMITS } from './perf.mjs';

const ROOT = path.resolve(import.meta.dirname, '..'), TURNING = 'Main thread per frame, with drawing calls';

// The old version, taken out of git once.
function copyOf(commit) {
  const git = (...args) => execFileSync('git', args, { cwd: path.dirname(ROOT), maxBuffer: 1e9 }), id = String(git('rev-parse', '--short', `${commit}^{commit}`)).trim(), to = path.join(ROOT, '.out', `against-${id}`), copy = path.join(to, path.basename(ROOT));
  if (!existsSync(copy)) {
    mkdirSync(to, { recursive: true });
    execFileSync('tar', ['-x', '-C', to], { input: git('archive', '--format=tar', id, path.basename(ROOT)) });
    symlinkSync(path.join(ROOT, 'node_modules'), path.join(copy, 'node_modules'));
  }
  return { id, copy };
}

// The rows of one run that say how many milliseconds a frame takes on average. Rows about drawing belong to the one above them.
function measure(root, only) {
  const { stdout } = spawnSync(process.execPath, ['tools/run.mjs', 'perf', '--only', only.join(',')], { cwd: root, encoding: 'utf8', timeout: 90000 * only.length }), found = new Map(); let above = '';
  for (const line of stdout.split('\n')) {
    const [, name, ms] = line.match(/^(?:ok|OVER) +(.+?) {2,}([\d.]+) ms on average/) ?? [], part = /^(with|and) /.test(name ?? ''); if (!name) continue;
    if (!part) above = name.replace(', processor slowed 4x', '');
    found.set(part && above ? `${above}, ${name}` : name.replace(', processor slowed 4x', ''), Number(ms));
  }
  return found;
}

export async function against(commit, only) {
  const { id, copy } = copyOf(commit), pairs = [], more = (name) => pairs.map(([old, now]) => now.get(name) - old.get(name)), mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  const agree = () => { const list = more(TURNING); return Math.max(...list) - Math.min(...list) < 0.6 || list.every((ms) => ms <= LIMITS.more) || list.every((ms) => ms > LIMITS.more); };
  while (pairs.length < 2 || (pairs.length < 3 && only.includes('walk') && !agree())) pairs.push([measure(copy, only), measure(ROOT, only)]);
  for (const name of pairs[0][1].keys()) if (pairs[0][0].has(name)) console.log(`      ${name.padEnd(52)} ${pairs.map(([old, now]) => `${old.get(name)} > ${now.get(name)}`).join(', ')} ms: ${mean(more(name)) < 0 ? '' : '+'}${mean(more(name)).toFixed(1)} since ${id}`);
  if (!only.includes('walk')) return 0;
  const added = mean(more(TURNING)), ok = added <= LIMITS.more;
  console.log(`${ok ? 'ok  ' : 'OVER'}  Turning on the shore with drawing calls: ${added.toFixed(1)} ms more than ${id}. One step may add ${LIMITS.more}.`);
  return ok ? 0 : 1;
}
