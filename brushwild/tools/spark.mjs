// Makes vendor/spark/ from the pinned package: node brushwild/tools/spark.mjs. Run it again if the version ever changes.
// Spark ships its WebAssembly as 2.4 MB of text inside its script. That is most of what the game has to download, and turning it
// back into bytes holds up the page. So it lies beside the script as a compressed file of its own, and vendor/spark/wasm.js
// unpacks it while everything else is still loading. Nothing else in the script changes: tests/tools.test.mjs compares both.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..');
export const PACKAGE = path.join(ROOT, 'node_modules/@sparkjsdev/spark/dist/spark.module.min.js'), VENDOR = path.join(ROOT, 'vendor/spark');
const HELD = /var (\w+) = \(typeof atob == "function" \? \w+ : \w+\)\("([A-Za-z0-9+/=]+)"\)\.buffer, (\w+) = WebAssembly\.compile\(\1\), /;

// The script without its WebAssembly, and that by itself.
export function split(text) {
  const [all, , code, name] = HELD.exec(text) ?? [];
  if (!all) throw new Error('This version of Spark holds its WebAssembly in another way');
  return { script: `import { wasm as ${name} } from "./wasm.js";\n${text.replace(all, 'var ').replace(/\n\/\/# sourceMappingURL=.*$/, '\n')}`, wasm: Buffer.from(code, 'base64') };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { script, wasm } = split(readFileSync(PACKAGE, 'utf8')), packed = gzipSync(wasm, { level: 9 });
  writeFileSync(path.join(VENDOR, 'spark.module.min.js'), script);
  writeFileSync(path.join(VENDOR, 'spark.wasm.bin'), packed);
  console.log(`Script ${script.length} bytes, WebAssembly ${wasm.length}, compressed ${packed.length}.`);
}
