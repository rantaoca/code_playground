// Paints the outside of the temple: nine stepped terraces, four stairs, an entrance and a shrine on top.
import { clamp, mix, mixColour } from '../lib/math.js';

export function templeSource(scene, tiers) {
  const { island, palette: c } = scene, t = island.temple, { sun } = island;
  const FACES = [0, 1, 2, 3].map((f) => {
    const n = [t.front, t.along, { x: -t.front.x, z: -t.front.z }, { x: -t.along.x, z: -t.along.z }][f];
    return { n, s: { x: -n.z, z: n.x }, light: n.x * sun.x + n.z * sun.z };
  });

  // Every piece that can be painted on its own. Far away one piece is a whole side, close up it is a few metres of one terrace.
  const pieces = tiers.map((tier) => {
    const list = [];
    FACES.forEach((face, f) => {
      const levels = tier.split ? [...Array(t.levels).keys()].map((i) => [i, i + 1]) : [[0, t.levels]];
      for (const [from, to] of levels) {
        const half = t.halfAt(from), parts = tier.split ? Math.max(1, Math.round(half * 2 / tier.split)) : 1;
        for (let k = 0; k < parts; k++) {
          const a = mix(-half, half, k / parts), b = mix(-half, half, (k + 1) / parts), mid = (a + b) / 2;
          list.push({ kind: 'side', f, from, to, a, b, x: face.n.x * half + face.s.x * mid, z: face.n.z * half + face.s.z * mid, y: t.base + t.step * from });
        }
        const far = t.halfAt(from);
        list.push({ kind: 'stair', f, from, to, x: face.n.x * far, z: face.n.z * far, y: t.base + t.step * from });
      }
    });
    list.push({ kind: 'porch', f: 0, x: t.front.x * t.porch.out, z: t.front.z * t.porch.out, y: t.base });
    list.push({ kind: 'shrine', f: 0, x: 0, z: 0, y: t.roof });
    return list.map((piece, i) => ({ ...piece, i, j: 0, key: String(i) }));
  });

  // Weathered stone: warm where the sun falls, violet in the shade, greener near the ground and along ledges.
  const stone = (brush, light, x, y, z, extra = 0) => {
    const high = clamp((y - t.base) / t.tall);
    const bloom = island.fine((x + z) * 0.11 + 5, y * 0.13 + (x - z) * 0.05), stain = island.fine((x - z) * 0.5, y * 0.09);
    const lit = clamp(0.52 + light * 0.75 + bloom * 0.3 + extra);
    let tone = lit > 0.5 ? mixColour(c.rock, c.rockSun, (lit - 0.5) * 2) : mixColour(c.rockShade, c.rock, lit * 2);
    if (stain + (1 - high) * 0.35 > 0.42) tone = mixColour(tone, light > 0 ? c.moss : c.grassCool, 0.42);
    brush.colour(tone).shift(brush.random.bell() * 0.045, brush.random.bell() * 0.018);
  };

  return {
    name: 'temple',
    tiers: tiers.map((tier, n) => ({ ...tier, keys: (x, z, radius) => pieces[n].filter((p) => Math.hypot(p.x - x, p.z - z) < radius + 14) })),
    paint(brush, tierAt, given) {
      const tier = tiers[tierAt], piece = pieces[tierAt][given.i], random = brush.random;
      const { n, s, light } = FACES[piece.f], L = tier.stroke, H = tier.course, detail = tierAt === 2;
      const { x: ox, y: oy, z: oz } = piece;
      // A stroke on a wall of this side: `along` it, at height y, `far` from the temple's middle.
      const onWall = (side, along, y, far, dx, dy, long, wide, alpha, bend = 0) => {
        const f = FACES[side], x = f.n.x * far + f.s.x * along, z = f.n.z * far + f.s.z * along;
        brush.stroke(x - ox, y - oy, z - oz, f.s.x * dx, dy, f.s.z * dx, f.n.x * 0.98, 0.19, f.n.z * 0.98, long, wide, alpha, bend);
        return [x, z];
      };
      const wall = (side, a, b, y0, y1, far, more = 0) => {
        const f = FACES[side], courses = Math.max(1, Math.round((y1 - y0) / H)), tall = (y1 - y0) / courses;
        for (let row = 0; row < courses; row++) for (let u = Math.ceil(a / L) * L + (row % 2) * L * 0.5; u < b + L * 0.25; u += L) {
          if (detail && random() > tier.cover) continue;
          const along = u + random.bell() * L * 0.12, y = y0 + tall * (row + 0.5) + random.bell() * tall * 0.12;
          stone(brush, f.light, f.s.x * along, y, f.s.z * along, more + (random() - 0.5) * 0.12);
          if (detail) {
            const kind = random();
            if (kind < 0.42) { brush.shift(-0.12, 0.01); onWall(side, along, y, far + 0.03, random() < 0.6 ? 1 : 0.1, random() < 0.6 ? 0.05 : 1, L * 0.8, 0.07, 0.9); continue; } // joints and cracks
            if (kind < 0.55) { brush.colour(mixColour(c.moss, c.grassDeep, random())); onWall(side, along, y, far + 0.05, 1, 0.3, 0.4, 0.22, 1.2); continue; }
            onWall(side, along, y, far + 0.02, 1, 0.04, L * 0.9, H * 0.8, 0.8);
          } else onWall(side, along, y, far, 1, random.bell() * 0.05, L * 1.12, tall * 1.12, 1.45);
        }
      };

      if (piece.kind === 'side') {
        for (let i = piece.from; i < piece.to; i++) {
          const half = t.halfAt(i), y0 = t.base + t.step * i, y1 = y0 + t.step;
          const a = tier.split ? piece.a : -half, b = tier.split ? piece.b : half;
          wall(piece.f, a, b, y0, y1, half);
          if (!detail) {
            // Sunken panels in a row, a bright lip along the top and a dark line at the foot give each terrace its edge.
            const gap = 4.3, high = y0 + t.step * 0.6;
            for (let u = Math.ceil((a + 0.01) / gap) * gap; u < b; u += gap) {
              if (Math.abs(u) > half - 1.6 || Math.abs(u) < t.stairHalf + 1.6) continue;
              stone(brush, light - 0.55, u, high, 0, -0.12);
              onWall(piece.f, u, high, half + 0.06, 1, 0, 2.3, 1.5, 1.6);
              stone(brush, light, u, high, 0, 0.16);
              onWall(piece.f, u, high - 0.95, half + 0.1, 1, 0, 2.4, 0.3, 1.2);
            }
            for (let u = a + 1.5; u < b; u += 3) {
              const at = u + random.bell() * 0.3;
              stone(brush, light, u, y1, 0, 0.34);
              onWall(piece.f, at, y1 - 0.2, half + 0.12, 1, random.bell() * 0.02, 3.7, 0.5, 1.4);
              if (i > 0 || tierAt === 0) { brush.colour(mixColour(c.rockShade, c.shadow, 0.4)).shift(random.bell() * 0.03); onWall(piece.f, at, y0 + 0.16, half + 0.07, 1, 0, 3.6, 0.42, 1.1); }
              // Rain stains run down from the ledge.
              if (random() < 0.4) { stone(brush, light - 0.3, u, y1, 0, -0.14); onWall(piece.f, at, y1 - 1.7, half + 0.08, 0.04, 1, 3.2, 0.5, 0.75); }
            }
          }
          // The ledge on top, sunlit, with grass that took root there.
          const inner = i + 1 < t.levels ? t.halfAt(i + 1) : t.topHalf * 0.5, deep = half - inner, rows = detail ? 2 : 1;
          for (let row = 0; row < rows; row++) for (let u = a; u < b; u += L * (detail ? 1.4 : 0.9)) {
            const far = inner + deep * ((row + 0.5 + random.bell() * 0.3) / rows), along = clamp(u, -far, far);
            const x = n.x * far + s.x * along, z = n.z * far + s.z * along, green = random() < 0.42;
            if (green) brush.colour(mixColour(c.grass, c.grassDeep, random())).shift(random.bell() * 0.05, 0.01);
            else stone(brush, 0.6, x, y1, z, 0.1);
            if (green && tierAt > 0) brush.stroke(x - ox, y1 - oy + 0.18, z - oz, random.bell() * 0.3, 1, random.bell() * 0.3, n.x, 0, n.z, 0.55, 0.7, 1.1);
            else brush.stroke(x - ox, y1 - oy + 0.02, z - oz, s.x, 0, s.z, 0, 1, 0, L * 1.1, deep / rows * 1.15, 1.35);
          }
        }
        return { x: ox, y: oy, z: oz };
      }

      if (piece.kind === 'stair') {
        const rise = tierAt === 0 ? 1.5 : tierAt === 1 ? 0.75 : 0.42, half = t.stairHalf;
        const slope = (t.roof - t.base) / (t.foot - t.topHalf), up = 1 / Math.hypot(1, slope), flat = slope * up;
        for (let y = t.base + t.step * piece.from + rise * 0.5; y < t.base + t.step * piece.to; y += rise) {
          const far = t.foot - (y - t.base) / slope;
          for (let u = -half + 0.6; u < half; u += L * (detail ? 1.6 : 0.8)) {
            const along = u + random.bell() * 0.25;
            const x = n.x * far + s.x * along, z = n.z * far + s.z * along;
            // Tread and riser: a light line over a darker one.
            stone(brush, light + 0.25, x, y, z, 0.12);
            brush.stroke(x - ox, y - oy, z - oz, s.x, random.bell() * 0.03, s.z, n.x * flat, up, n.z * flat, L * 1.05, rise * 0.95, 1.3);
            stone(brush, light - 0.35, x, y, z, -0.08);
            brush.stroke(x + n.x * 0.05 - ox, y - rise * 0.32 - oy, z + n.z * 0.05 - oz, s.x, 0, s.z, n.x * flat, up, n.z * flat, L * 0.95, rise * 0.3, 1);
          }
          if (detail) continue;
          for (const edge of [-1, 1]) {
            const along = edge * (half + 0.55), x = n.x * (far + 0.35) + s.x * along, z = n.z * (far + 0.35) + s.z * along;
            stone(brush, light, x, y, z, 0.3);
            brush.stroke(x - ox, y + 0.35 - oy, z - oz, -n.x * up, flat, -n.z * up, n.x * flat, up, n.z * flat, rise * 2.4, 1.3, 1.45);
            // The outer cheek of the stair, seen from the side.
            const cheek = s.x * edge * sun.x + s.z * edge * sun.z;
            stone(brush, cheek, x, y, z, -0.05);
            brush.stroke(x + s.x * edge * 0.62 - ox, y - 0.7 - oy, z + s.z * edge * 0.62 - oz, -n.x * up, flat, -n.z * up, s.x * edge, 0, s.z * edge, rise * 2.4, 1.9, 1.4);
          }
        }
        return { x: ox, y: oy, z: oz };
      }

      if (piece.kind === 'porch') {
        const { half, out, tall, doorHalf, doorTall } = t.porch, y0 = t.base;
        const place = (u, y, v) => [t.along.x * u + t.front.x * v - ox, y - oy, t.along.z * u + t.front.z * v - oz];
        // The doorway narrows step by step towards the top, as in a corbelled arch.
        const opening = (y) => (y < doorTall * 0.62 ? doorHalf : doorHalf * clamp((doorTall - y) / (doorTall * 0.38), 0, 1));
        for (let y = H * 0.5; y < tall; y += H) for (let u = -half + L * 0.3; u < half; u += L * 0.6) {
          if (detail && random() > tier.cover) continue;
          const at = u + random.bell() * L * 0.1;
          if (Math.abs(at) < opening(y) + L * 0.3) continue;
          stone(brush, light, u * 3, y0 + y, u, 0.12);
          brush.stroke(...place(at, y0 + y, out), t.along.x, random.bell() * 0.04, t.along.z, t.front.x, 0, t.front.z, L * 0.72, H * 1.1, 1.5);
        }
        for (const edge of [-1, 1]) for (let y = H * 0.5; y < tall; y += H) for (let v = out - 0.6; v > out - 5; v -= L * 0.8) {
          stone(brush, (t.along.x * sun.x + t.along.z * sun.z) * edge, v, y0 + y, u5(v), 0);
          brush.stroke(...place(edge * half, y0 + y, v), t.front.x, 0, t.front.z, t.along.x * edge, 0, t.along.z * edge, L, H * 1.15, 1.45);
        }
        if (detail) return { x: ox, y: oy, z: oz };
        // The dark inside, deepest in the middle.
        for (let y = 0.25; y < doorTall; y += 0.42) {
          const w = opening(y);
          if (w < 0.1) continue;
          brush.colour(mixColour([0.17, 0.18, 0.28], [0.3, 0.32, 0.42], 1 - y / doorTall)).shift(random.bell() * 0.015);
          brush.stroke(...place(random.bell() * 0.05, y0 + y, out - 0.35), t.along.x, 0, t.along.z, t.front.x, 0, t.front.z, w * 2.5, 0.75, 1.7);
        }
        // A heavy lintel and a cornice, which catch the light.
        for (let u = -half; u <= half; u += 1.3) {
          stone(brush, light, u, y0 + tall, 0, 0.36);
          brush.stroke(...place(u, y0 + tall - 0.2, out + 0.22), t.along.x, 0, t.along.z, t.front.x, 0.1, t.front.z, 2, 0.62, 1.5);
          stone(brush, 0.6, u, y0 + tall, 0, 0.2);
          brush.stroke(...place(u, y0 + tall + 0.05, out - 1.4), t.along.x, 0, t.along.z, 0, 1, 0, 2, 3, 1.4);
          brush.colour(mixColour(c.rockShade, c.shadow, 0.3));
          brush.stroke(...place(u, y0 + tall - 0.72, out + 0.1), t.along.x, 0, t.along.z, t.front.x, 0, t.front.z, 1.9, 0.3, 1.1);
        }
        return { x: ox, y: oy, z: oz };
      }

      // The shrine and its tall crest.
      const body = t.topHalf * 0.62, tall = t.shrineTall * 0.52, y0 = t.roof;
      for (let side = 0; side < 4; side++) {
        const f = FACES[side];
        wall(side, -body, body, y0, y0 + tall, body);
        if (detail) continue;
        for (let u = -body; u <= body; u += 1.6) {
          stone(brush, f.light, u, y0 + tall, 0, 0.36); onWall(side, u, y0 + tall - 0.1, body + 0.3, 1, 0, 2.3, 0.7, 1.5);
          brush.colour(mixColour(c.rockShade, c.shadow, 0.3)); onWall(side, u, y0 + tall - 0.75, body + 0.12, 1, 0, 2.2, 0.35, 1);
        }
        for (let y = 0.3; y < tall * 0.66; y += 0.5) {
          brush.colour([0.2, 0.21, 0.32]).shift(random.bell() * 0.02);
          onWall(side, 0, y0 + y, body + 0.14, 1, 0, 3, 0.9, 1.7);
        }
        // The crest: a wall with openings, set back on the roof.
        const across = side % 2 === 0 ? body * 0.86 : body * 0.3, far = side % 2 === 0 ? body * 0.3 : body * 0.86, y1 = y0 + t.shrineTall;
        wall(side, -across, across, y0 + tall, y1, far);
        if (side % 2 === 0) for (const u of [-0.55, 0, 0.55]) { stone(brush, f.light - 0.6, u, y1, 0, -0.2); onWall(side, u * across, y0 + tall + (y1 - y0 - tall) * 0.5, far + 0.08, 0, 1, 2.6, 0.8, 1.6); }
        for (let u = -across; u <= across; u += 1.5) { stone(brush, f.light, u, y1, 0, 0.4); onWall(side, u, y1 - 0.15, far + 0.1, 1, 0, 2, 0.5, 1.4); }
      }
      return { x: ox, y: oy, z: oz };
    },
  };
}

const u5 = (v) => v * 5;
