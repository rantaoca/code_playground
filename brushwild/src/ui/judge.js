// Turns the numbers of a speed test into a pass or a fail. The limits are the phone budgets of the plan.
export const BUDGET = { frame: 33.4, freeze: 100, splats: 500000, memory: 400e6 };

export function judge({ times, freeze, memory, memoryStart, splats, scale, level, seconds, locked }) {
  const sorted = Float32Array.from(times).sort(), n = sorted.length || 1, add = (list) => list.reduce((a, b) => a + b, 0);
  const slow = sorted.slice(Math.floor(n * 0.95)), p95 = sorted[Math.floor(n * 0.95)] ?? Infinity;
  const checks = { smooth: p95 <= BUDGET.frame + 1, freeze: freeze <= BUDGET.freeze, memory: memory <= BUDGET.memory, splats: splats <= BUDGET.splats };
  return {
    pass: Object.values(checks).every(Boolean), failed: Object.keys(checks).filter((k) => !checks[k]),
    rows: [
      ['Average', `${(1000 * n / add(sorted)).toFixed(1)} fps`], ['Slowest 5%', `${(1000 * slow.length / add(slow)).toFixed(1)} fps`], ['Longest freeze', `${Math.round(freeze)} ms`],
      ['Memory', `${Math.round(memory / 1e6)} MB (${memory >= memoryStart ? '+' : ''}${Math.round((memory / memoryStart - 1) * 100)}%)`], ['Most splats', `${Math.round(splats / 1000)}k`],
      ['Resolution', `${scale}x, level ${level}${locked ? ', 30 fps' : ''}`], ['Time', `${Math.round(seconds)} s`],
    ],
  };
}
