// Turns the numbers of a speed test into a pass or a fail. The limits are the phone budgets of the plan. The user set average
// and slowest, in pictures a second.
export const BUDGET = { average: 59, slowest: 40, frame: 33.4, freeze: 100, splats: 500000, memory: 400e6 };
const NAMES = { average: 'average fps', slowest: 'slowest 5%', smooth: 'smooth', freeze: 'freeze', memory: 'memory', splats: 'splats' };

// turn: how many milliseconds the screen takes for one picture when nothing is drawn. Some screens and power saving modes show
// fewer than 60 a second. Then nobody can say how fast the game is, so pass is null, unless something else is over its budget.
export function judge({ times, freeze, memory, memoryStart, splats, scale, level, seconds, locked, turn = 1000 / 60 }) {
  const sorted = Float32Array.from(times).sort(), n = sorted.length || 1, add = (list) => list.reduce((a, b) => a + b, 0);
  const slow = sorted.slice(Math.floor(n * 0.95)), p95 = sorted[Math.floor(n * 0.95)] ?? Infinity, average = 1000 * sorted.length / add(sorted) || 0, slowest = 1000 * slow.length / add(slow) || 0;
  const capped = turn > 17.6 ? Math.round(1000 / turn) : 0; // under 57 a second
  const checks = { ...(capped ? {} : { average: average >= BUDGET.average, slowest: slowest >= BUDGET.slowest }), smooth: p95 <= BUDGET.frame + 1, freeze: freeze <= BUDGET.freeze, memory: memory <= BUDGET.memory, splats: splats <= BUDGET.splats };
  const failed = Object.keys(checks).filter((k) => !checks[k]).map((k) => NAMES[k]), down = (fps) => (Math.floor(fps * 10) / 10).toFixed(1); // so that 58.97 doesn't read as 59.0
  return {
    pass: failed.length ? false : capped ? null : true, failed, capped,
    rows: [
      ['Average', `${down(average)} fps`], ['Slowest 5%', `${down(slowest)} fps`], ['Longest freeze', `${Math.ceil(freeze)} ms`],
      ['Memory', `${Math.ceil(memory / 1e6)} MB (${memory >= memoryStart ? '+' : ''}${Math.round((memory / memoryStart - 1) * 100)}%)`], ['Most splats', `${Math.ceil(splats / 1000)}k`],
      ['Resolution', `${scale}x, level ${level}${locked ? ', 30 fps' : ''}`], ['Time', `${Math.round(seconds)} s`],
      ...(capped ? [['Screen rate', `at most ${capped} fps`]] : []),
    ],
  };
}
