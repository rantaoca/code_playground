// Counts everything the game holds in one place. Graphics memory is counted by listening to the calls that reserve it,
// so nothing can be forgotten, whoever made it. What the browser doesn't tell is estimated, and marked as such.
const BYTES = {
  R8: 1, RG8: 2, RGBA8: 4, SRGB8_ALPHA8: 4, R32UI: 4, R32F: 4, RG32UI: 8, RG32F: 8, RG16F: 4, RGBA16F: 8, RGBA32UI: 16, RGBA32I: 16, RGBA32F: 16,
  DEPTH_COMPONENT16: 2, DEPTH_COMPONENT24: 4, DEPTH24_STENCIL8: 4, DEPTH_COMPONENT32F: 4, RGBA: 4, RGB: 3, RED: 1, RG: 2,
};
const WORKER = 9e6, LIBRARIES = 2.2e7; // Estimates: one worker's heap, and code and WebAssembly outside the script heap.

export function countGraphics(gl) {
  if (gl.counted) return gl.counted;
  const sizes = new Map(), names = Object.fromEntries(Object.entries(BYTES).map(([name, bytes]) => [gl[name], bytes]));
  const counted = gl.counted = { textures: 0, buffers: 0, targets: 0 };
  const set = (kind, thing, bytes) => {
    if (!thing) return;
    const old = sizes.get(thing) ?? 0;
    if (bytes) sizes.set(thing, bytes); else sizes.delete(thing);
    counted[kind] += bytes - old;
  };
  const BOUND = { [gl.TEXTURE_2D]: gl.TEXTURE_BINDING_2D, [gl.TEXTURE_2D_ARRAY]: gl.TEXTURE_BINDING_2D_ARRAY, [gl.TEXTURE_3D]: gl.TEXTURE_BINDING_3D, [gl.ARRAY_BUFFER]: gl.ARRAY_BUFFER_BINDING, [gl.ELEMENT_ARRAY_BUFFER]: gl.ELEMENT_ARRAY_BUFFER_BINDING, [gl.PIXEL_PACK_BUFFER]: gl.PIXEL_PACK_BUFFER_BINDING, [gl.PIXEL_UNPACK_BUFFER]: gl.PIXEL_UNPACK_BUFFER_BINDING, [gl.UNIFORM_BUFFER]: gl.UNIFORM_BUFFER_BINDING };
  const bound = (target) => (BOUND[target] ? gl.getParameter(BOUND[target]) : null);
  const wrap = (name, after) => { const run = gl[name].bind(gl); gl[name] = (...args) => { const result = run(...args); after(...args); return result; }; };
  const mips = (levels) => (levels > 1 ? 4 / 3 : 1);
  wrap('texStorage2D', (t, levels, format, w, h) => set('textures', bound(t), w * h * (names[format] ?? 4) * mips(levels)));
  wrap('texStorage3D', (t, levels, format, w, h, d) => set('textures', bound(t), w * h * d * (names[format] ?? 4) * mips(levels)));
  wrap('texImage2D', (t, level, format, w, h) => { if (level === 0 && typeof h === 'number') set('textures', bound(t), w * h * (names[format] ?? 4)); });
  wrap('texImage3D', (t, level, format, w, h, d) => { if (level === 0) set('textures', bound(t), w * h * d * (names[format] ?? 4)); });
  wrap('bufferData', (t, data) => set('buffers', bound(t), typeof data === 'number' ? data : data?.byteLength ?? 0));
  wrap('renderbufferStorage', (t, format, w, h) => set('targets', gl.getParameter(gl.RENDERBUFFER_BINDING), w * h * (names[format] ?? 4)));
  for (const [name, kind] of [['deleteTexture', 'textures'], ['deleteBuffer', 'buffers'], ['deleteRenderbuffer', 'targets']]) {
    const run = gl[name].bind(gl);
    gl[name] = (thing) => { set(kind, thing, 0); run(thing); };
  }
  return counted;
}

// Everything together, in bytes, by kind.
export function countMemory({ gl, workers, sounds = 0 }) {
  const { textures, buffers, targets } = countGraphics(gl), { drawingBufferWidth: w, drawingBufferHeight: h } = gl;
  const heap = /** @type {any} */ (performance).memory?.usedJSHeapSize;
  const parts = {
    textures, buffers, targets: targets + w * h * 4 * 2, // The canvas has a front and a back.
    scripts: (heap ?? 5e7) + LIBRARIES, workers: workers * WORKER, sounds,
  };
  return { parts, total: Object.values(parts).reduce((a, b) => a + b, 0), measured: Boolean(heap) };
}
