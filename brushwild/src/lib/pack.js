// Writes one splat into 16 bytes, in the layout Spark's shaders read (docs: packed-splats).
// Alpha runs from 0 to 2. Above 1 the dab gets a flat middle and a crisper edge, like wet paint.
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);

export function toHalf(value) {
  f32[0] = value;
  const x = u32[0], sign = (x >>> 16) & 0x8000, e = ((x >>> 23) & 255) - 112, m = x & 0x7fffff;
  if (e <= 0) return e < -10 ? sign : sign | ((m | 0x800000) + (1 << (13 - e)) >> (14 - e));
  if (e >= 31) return sign | 0x7bff;
  const h = (e << 10) + ((m + 0x1000) >> 13);
  return sign | (h > 0x7bff ? 0x7bff : h);
}

const LN_MIN = -12, LN_STEP = 254 / 21;
const byte = (x) => (x <= 0 ? 0 : x >= 1 ? 255 : (x * 255 + 0.5) | 0);
const scale = (s) => { const v = (Math.log(s) - LN_MIN) * LN_STEP; return 1 + (v < 0 ? 0 : v > 254 ? 254 : Math.round(v)); };

export function packSplat(out, at, x, y, z, qx, qy, qz, qw, sx, sy, sz, r, g, b, a) {
  if (qw < 0) { qx = -qx; qy = -qy; qz = -qz; qw = -qw; }
  const angle = 2 * Math.acos(qw > 1 ? 1 : qw), s = Math.sqrt(Math.max(0, 1 - qw * qw));
  let ax = 1, ay = 0, az = 0;
  if (s > 1e-6) { ax = qx / s; ay = qy / s; az = qz / s; }
  const sum = Math.abs(ax) + Math.abs(ay) + Math.abs(az);
  let px = ax / sum, py = ay / sum;
  if (az < 0) {
    const old = px;
    px = (1 - Math.abs(py)) * (px >= 0 ? 1 : -1);
    py = (1 - Math.abs(old)) * (py >= 0 ? 1 : -1);
  }
  const o = at * 4;
  out[o] = (byte(r) | (byte(g) << 8) | (byte(b) << 16) | (byte(a / 2) << 24)) >>> 0;
  out[o + 1] = (toHalf(x) | (toHalf(y) << 16)) >>> 0;
  out[o + 2] = (toHalf(z) | (byte(px * 0.5 + 0.5) << 16) | (byte(py * 0.5 + 0.5) << 24)) >>> 0;
  out[o + 3] = (scale(sx) | (scale(sy) << 8) | (scale(sz) << 16) | (byte(angle / Math.PI) << 24)) >>> 0;
}
