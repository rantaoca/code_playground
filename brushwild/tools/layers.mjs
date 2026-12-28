// How many layers of paint lie on one pixel. Every splat in the picture is a small see-through sheet, and a graphics chip
// has to work on each pixel of each sheet, also where it is almost invisible. That is the slowest part on a phone, and the
// time of the processor doesn't show it. So this draws the same splats once more, without colours: each adds 1 wherever it lies.
// Call it after settle(). Returns the average over the picture, and the average of its worst part, an eighth of the
// picture's width across.
import { place, settle } from './game.mjs';

export async function layersOfPaint(page) {
  // Now and then the splats are being sorted at that moment and the picture stays empty: draw once more.
  for (let i = 0; i < 6; i++) { const one = await count(page); if (one.mean > 1) return one; await page.evaluate(() => /** @type {any} */ (window).brushwildPaint()); }
  throw new Error('No splats could be counted');
}

// Turning to a much fuller picture lowers the detail too far at first, and it takes seconds to come back. Counted too early,
// the same paint gave anything from 472 to 512 layers.
async function steady(page) {
  const detail = () => page.evaluate(() => /** @type {any} */ (window).brushwild.shared.quality.detail);
  for (let i = 0, was = -1; i < 12; i++) { await settle(page); const now = await detail(); if (Math.abs(now - was) < 0.003) return; was = now; }
  throw new Error('The detail of the picture never came to rest');
}

// The most layers in a zone: at its places with the most trees and at those with the most low plants, looking four ways.
// Returns { mean, worst } of the heaviest of these pictures.
export async function mostLayers(page, zone, { places = 2, ways = 4 } = {}) {
  const spots = await page.evaluate(({ zone, places }) => {
    const { scene } = /** @type {any} */ (window).brushwild.shared, { island } = scene, k = island.zones.list.findIndex(({ id }) => id === zone), out = [];
    for (let x = -390; x <= 390; x += 20) for (let z = -390; z <= 390; z += 20) {
      if (island.inland(x, z) < 15 || Math.hypot(x, z) < 50 || island.zones.at(x, z) !== k || island.fresh(x, z) < 1) continue;
      let trees = 0, low = 0; scene.near(x, z, 16, ({ rule }) => { if (rule.tall) trees++; else low++; }); out.push({ x, z, trees, low });
    }
    const best = (what) => [...out].sort((a, b) => b[what] - a[what]).slice(0, places);
    return [...best('trees'), ...best('low')];
  }, { zone, places });
  const most = { mean: 0, worst: 0 };
  for (const at of spots) for (let n = 0; n < ways; n++) {
    const a = n / ways * Math.PI * 2;
    await place(page, { mode: 'play', knife: true, spot: [at, { x: at.x + Math.sin(a) * 9, z: at.z + Math.cos(a) * 9 }] }); await steady(page);
    const { mean, worst } = await layersOfPaint(page); most.mean = Math.max(most.mean, mean); most.worst = Math.max(most.worst, worst);
  }
  return most;
}

const count = (page) => page.evaluate(async () => {
  const THREE = await import('three'), { shared } = /** @type {any} */ (window).brushwild, { renderer, spark, camera, world, quality, pixels } = shared, { material } = spark;
  const share = Math.min(1, quality.now.scale / pixels.ratio), width = Math.round(pixels.width * share), height = Math.round(pixels.height * share);
  const target = new THREE.WebGLRenderTarget(width, height, { type: THREE.FloatType, depthBuffer: false }), was = { fragmentShader: material.fragmentShader, blending: material.blending, blendSrc: material.blendSrc, blendDst: material.blendDst, blendEquation: material.blendEquation, depthTest: material.depthTest };
  const gl = renderer.getContext(); gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_float_blend');
  Object.assign(material, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, depthTest: false, fragmentShader: 'precision highp float;\nprecision highp int;\n#include <splatDefines>\nin vec4 vRgba; in vec2 vSplatUv; in vec3 vNdc; flat in uint vSplatIndex; flat in float adjustedStdDev; out vec4 count;\nvoid main() { count = vec4(1.0, dot(vSplatUv, vSplatUv) > adjustedStdDev * adjustedStdDev ? 0.0 : min(1.0, vRgba.a) * exp(-0.5 * dot(vSplatUv, vSplatUv)), 0.0, 1.0); }', needsUpdate: true });
  const hidden = world.children.filter((one) => one !== spark && one.visible); for (const one of hidden) one.visible = false;
  renderer.setRenderTarget(target); renderer.setClearColor(0x000000, 0); renderer.clear(true, false, false); renderer.render(world, camera);
  const data = new Float32Array(width * height * 4); renderer.readRenderTargetPixels(target, 0, 0, width, height, data);
  renderer.setRenderTarget(null); for (const one of hidden) one.visible = true;
  Object.assign(material, was, { needsUpdate: true }); target.dispose();
  const cell = Math.round(width / 8), rows = Math.ceil(height / cell), sums = new Float64Array(8 * rows), counts = new Float64Array(8 * rows); let all = 0, paint = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const n = data[(y * width + x) * 4], k = Math.min(7, Math.floor(x / cell)) + 8 * Math.floor(y / cell); all += n; paint += data[(y * width + x) * 4 + 1]; sums[k] += n; counts[k]++; }
  return { mean: all / width / height, worst: Math.max(...[...sums].map((sum, k) => (counts[k] > cell * cell * 0.4 ? sum / counts[k] : 0))), paint: paint / width / height, width, height };
});
