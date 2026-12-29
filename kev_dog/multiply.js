/* Kev spends most of his time multiplying big tables of numbers. The library's program for that has 128 workers wait for
   each other all the time. In this one, each works alone on a few rows, which can suit a phone's chip better. */

// `number` is the kind of number the chip uses (f16 or f32). `rows` is how many rows one worker does: 4 or 8.
export function multiplyCode(number, rows) {
  const fours = Array.from({ length: rows / 4 }, (_, i) => i);
  const table = (four, at) => `mat4x4<${number}>(${[0, 1, 2, 3].map((r) => `a[at + ${four * 4 + r}u * u.a_columns + ${at}]`).join(', ')})`;
  return `${number === 'f16' ? 'enable f16;' : ''}
@group(0) @binding(0) var<storage, read> a: array<vec4<${number}>>;
@group(0) @binding(1) var<storage, read> b: array<vec4<u32>>;
@group(0) @binding(2) var<storage, read> scales: array<${number}>;
@group(0) @binding(3) var<storage, read_write> output: array<${number}>;
struct Sizes { batch: u32, rows: u32, columns: u32, a_columns: u32, b_columns: u32, blocks: u32 }
@group(0) @binding(4) var<uniform> u: Sizes;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let column = id.x;
  let row = id.y * ${rows}u;
  if (column >= u.columns) { return; }
${fours.map((f) => `  var sum${f} = vec4<${number}>();`).join('\n')}
  for (var block = 0u; block < u.blocks; block++) {
    let packed = b[column * u.blocks + block];
    let scale = scales[column * u.blocks + block];
    for (var i = 0u; i < 4u; i++) {
      // Each number of Kev is 4 bits: 0 to 15, for -8 to 7.
      let low = vec4<${number}>(unpack4xU8(packed[i] & 0x0F0F0F0Fu));
      let high = vec4<${number}>(unpack4xU8((packed[i] >> 4u) & 0x0F0F0F0Fu));
      let first = (vec4<${number}>(low.x, high.x, low.y, high.y) - 8) * scale;
      let second = (vec4<${number}>(low.z, high.z, low.w, high.w) - 8) * scale;
      let at = row * u.a_columns + block * 8u + i * 2u;
${fours.map((f) => `      sum${f} += first * ${table(f, '0u')} + second * ${table(f, '1u')};`).join('\n')}
    }
  }
${fours.flatMap((f) => [0, 1, 2, 3].map((r) => `  output[(row + ${f * 4 + r}u) * u.columns + column] = sum${f}[${r}];`)).join('\n')}
}`;
}

// How many groups of 64 workers it takes, from the library's own settings for this step.
export function multiplyGroups(settings, rows) {
  const [, height, width] = new Uint32Array(settings.buffer, settings.byteOffset, 3);
  return [Math.ceil(width / 64), Math.ceil(height / rows), 1];
}
