// The brush: turns strokes into small clusters of stretched splats and collects them for one patch.
// Every stroke in a patch has the same number of splats, and strokes come in order of importance,
// so the painter can fade single strokes in and out without storing anything extra.
import { packSplat } from '../lib/pack.js';

export class Brush {
  constructor(random, perStroke = 8) {
    this.random = random;
    this.perStroke = perStroke;
    this.words = new Uint32Array(4096 * 4);
    this.count = 0;
    this.radius = 0;
    this.r = this.g = this.b = 1;
    this.vary = 0.03; // how much bristles differ in lightness
  }

  colour(rgb, light = 0) { this.r = rgb[0] + light; this.g = rgb[1] + light; this.b = rgb[2] + light; return this; }

  // Darker or lighter, warmer or cooler, by up to these amounts.
  shift(light, warm = 0) {
    this.r += light + warm; this.g += light; this.b += light - warm;
    return this;
  }

  // One splat from its centre, three half-widths and an orientation given as two axes at right angles.
  splat(x, y, z, ax, ay, az, bx, by, bz, sa, sb, sc, light, alpha) {
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
    // Rotation matrix with columns a, b, c to a quaternion.
    let qx, qy, qz, qw;
    const t = ax + by + cz;
    if (t > 0) {
      const s = 0.5 / Math.sqrt(t + 1);
      qw = 0.25 / s; qx = (bz - cy) * s; qy = (cx - az) * s; qz = (ay - bx) * s;
    } else if (ax > by && ax > cz) {
      const s = 2 * Math.sqrt(Math.max(1e-9, 1 + ax - by - cz));
      qw = (bz - cy) / s; qx = 0.25 * s; qy = (bx + ay) / s; qz = (cx + az) / s;
    } else if (by > cz) {
      const s = 2 * Math.sqrt(Math.max(1e-9, 1 + by - ax - cz));
      qw = (cx - az) / s; qx = (bx + ay) / s; qy = 0.25 * s; qz = (cy + bz) / s;
    } else {
      const s = 2 * Math.sqrt(Math.max(1e-9, 1 + cz - ax - by));
      qw = (ay - bx) / s; qx = (cx + az) / s; qy = (cy + bz) / s; qz = 0.25 * s;
    }
    if ((this.count + 1) * 4 > this.words.length) {
      const bigger = new Uint32Array(this.words.length * 2);
      bigger.set(this.words);
      this.words = bigger;
    }
    packSplat(this.words, this.count++, x, y, z, qx, qy, qz, qw, sa, sb, sc, this.r + light, this.g + light, this.b + light, alpha);
    const far = Math.sqrt(x * x + y * y + z * z) + Math.max(sa, sb) * 1.5;
    if (far > this.radius) this.radius = far;
  }

  // One brush stroke. It starts in the middle (x, y, z), runs along d, and lies flat against the surface facing n.
  // Bristles sit side by side: the ones in the middle are longer and stronger, so the ends fray out.
  // bend curves it sideways in the surface, droop bends its ends towards -n. Both are in metres at the tips.
  stroke(x, y, z, dx, dy, dz, nx, ny, nz, length, width, alpha = 1.1, bend = 0, droop = 0) {
    const random = this.random, n = this.perStroke;
    const dn = dx * nx + dy * ny + dz * nz;
    dx -= nx * dn; dy -= ny * dn; dz -= nz * dn;
    const dl = 1 / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1);
    dx *= dl; dy *= dl; dz *= dl;
    const sx = ny * dz - nz * dy, sy = nz * dx - nx * dz, sz = nx * dy - ny * dx; // sideways
    const curved = bend !== 0 || droop !== 0;
    const parts = curved ? (n >= 6 ? 3 : 2) : 1, rows = Math.ceil(n / parts);
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / parts), part = i - row * parts;
      const u = rows === 1 ? 0 : ((row + 0.5 + (random() - 0.5) * 0.5) / rows) * 2 - 1;
      const middle = 1 - u * u;
      const reach = (0.62 + 0.38 * middle) * (0.85 + 0.3 * random());
      // v runs from -1 to 1 along the stroke.
      const v = parts === 1 ? (random() - 0.5) * 0.35 * (1 - middle * 0.6) : ((part + 0.5) / parts * 2 - 1) * 0.72;
      const along = v * length * 0.5 * reach, across = u * width * 0.42 + bend * v * v, out = -droop * v * v;
      let ax = dx + sx * (bend * 4 * v / length) - nx * (droop * 4 * v / length);
      let ay = dy + sy * (bend * 4 * v / length) - ny * (droop * 4 * v / length);
      let az = dz + sz * (bend * 4 * v / length) - nz * (droop * 4 * v / length);
      const al = 1 / Math.sqrt(ax * ax + ay * ay + az * az);
      ax *= al; ay *= al; az *= al;
      // Sideways again, at right angles to the bent direction.
      let bx = ny * az - nz * ay, by = nz * ax - nx * az, bz = nx * ay - ny * ax;
      const bl = 1 / Math.sqrt(bx * bx + by * by + bz * bz);
      bx *= bl; by *= bl; bz *= bl;
      this.splat(
        x + dx * along + sx * across + nx * out, y + dy * along + sy * across + ny * out, z + dz * along + sz * across + nz * out,
        ax, ay, az, bx, by, bz,
        length * reach / parts * (parts === 1 ? 0.27 : 0.34), width / rows * 0.62 + width * 0.04, Math.min(width, length) * 0.05 + 0.002,
        (random() - 0.5) * 2 * this.vary, alpha * (0.72 + 0.28 * middle),
      );
    }
  }

  // A round, soft-edged dab: leaves in a clump, a pebble, a petal.
  dab(x, y, z, nx, ny, nz, size, alpha = 1.1, long = 1.5) {
    const a = this.random() * 6.283;
    let dx = Math.cos(a), dy = Math.sin(a) * 0.6, dz = Math.sin(a);
    if (Math.abs(nx * dx + ny * dy + nz * dz) > 0.95) { dx = dz; dz = -dx; }
    this.stroke(x, y, z, dx, dy, dz, nx, ny, nz, size * long, size, alpha);
  }

  finish() {
    return { words: this.words.slice(0, this.count * 4), count: this.count, perStroke: this.perStroke, radius: this.radius };
  }
}
