// The numbers behind ?debug: splats, frame time, memory, quality level and the input used.
const element = /** @type {HTMLElement} */ (document.getElementById('debug'));

export default {
  name: 'debug',
  order: 99,
  start(core) {
    const { shared } = core, times = new Float32Array(90);
    let i = 0, next = 0;
    const off = core.on('beat', (ms) => { times[i++ % 90] = ms; });
    element.hidden = false;
    return {
      frame() {
        if (performance.now() < next) return;
        next = performance.now() + 400;
        const { quality } = shared, mb = (bytes) => `${Math.round(bytes / 1e6)} MB`, memory = shared.memory(), sorted = [...times].sort((a, b) => a - b);
        const mean = sorted.reduce((a, b) => a + b, 0) / 90, p = core.state.player, { parts } = memory;
        element.textContent = [
          `splats   ${Math.round(shared.spark.activeSplats / 1000)}k of ${Math.round(quality.now.splats / 1000)}k`,
          `frame    ${(mean * quality.rest).toFixed(1)} ms, slow ${(sorted[85] * quality.rest).toFixed(1)}`,
          `our work ${shared.work.toFixed(1)} ms`,
          `memory   ${mb(memory.total)}${memory.measured ? '' : ' (guess)'}`,
          `quality  ${quality.level + 1} of ${quality.levels.length}${quality.locked ? ', 30 fps' : ''}`,
          `scale    ${quality.now.scale}, reach ${quality.detail.toFixed(2)}`,
          `pictures ${mb(parts.textures + parts.targets + parts.buffers)}`,
          `strokes  ${Math.round(shared.painter.splatsHeld / 1000)}k held${shared.painter.full ? ', FULL' : ''}`,
          `input    ${{ keys: 'keyboard', touch: 'touch', pad: 'controller' }[shared.using]}`,
          `seed     ${core.state.seed}`,
          `at       ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`,
        ].join('\n');
      },
      stop() { off(); element.hidden = true; },
    };
  },
};
