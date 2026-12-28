// The WebAssembly of Spark, which tools/spark.mjs took out of its script. It is compressed here, because not every web server
// compresses such a file. If one unpacks it on the way, that is fine too: then it begins like any WebAssembly.
const packed = (bytes) => bytes[0] === 0x1f && bytes[1] === 0x8b;
export const wasm = fetch(new URL('./spark.wasm.bin', import.meta.url)).then(async (answer) => {
  if (!answer.ok) throw new Error(`The painter could not be loaded (${answer.status})`);
  const all = await answer.arrayBuffer();
  if (!packed(new Uint8Array(all, 0, 2))) return WebAssembly.compile(all);
  return WebAssembly.compile(await new Response(new Blob([all]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
});
wasm.catch(() => {}); // whoever needs it says so
