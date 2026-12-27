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
    if (tier.reach > 30) list.push({ kind: 'dark', f: 0, x: t.front.x * t.porch.out, z: t.front.z * t.porch.out, y: t.base });
    list.push({ kind: 'shrine', f: 0, x: 0, z: 0, y: t.roof });
    return list.map((piece, i) => ({ ...piece, i, j: 0, key: String(i) }));
  });

  // Weathered stone: warm where the sun falls, violet in the shade, greener near the ground and along ledges.
  const stone = (brush, light, x, y, z, extra = 0) => {
    const high = clamp((y - t.base) / t.tall);
    const bloom = island.fine((x + z) * 0.11 + 5, y * 0.13 + (x - z) * 0.05), stain = island.fine((x - z) * 0.5, y * 0.09);
    const lit = clamp(0.52 + light * 0.75 + bloom * 0.3 + extra);
    let tone = lit > 0.5 ? mixColour(c.rock, c.rockSun, (lit - 0.5) * 2) : mixColour(c.rockShade, c.rock, lit * 2);
    if (stain + (1 - high) * 0.3 > 0.5) tone = mixColour(tone, light > 0 ? c.moss : c.grassCool, 0.34);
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
      const onBlock = (side, along, y, far, long, wide, alpha) => {
        const f = FACES[side], x = f.n.x * far + f.s.x * along, z = f.n.z * far + f.s.z * along;
        brush.block(x - ox, y - oy, z - oz, f.s.x, 0, f.s.z, f.n.x, 0, f.n.z, long, wide, alpha);
      };
      // Rows of cut stones, each row shifted by half a stone. The ends are flush, so corners stay sharp.
      const wall = (side, a, b, y0, y1, far, more = 0, edges = true) => {
        const f = FACES[side], courses = Math.max(1, Math.round((y1 - y0) / H)), tall = (y1 - y0) / courses;
        for (let row = 0; row < courses; row++) {
          const y = y0 + tall * (row + 0.5);
          for (let u = Math.floor(a / L) * L + (row % 2) * L * 0.5; u < b; u += L) {
            const from = edges ? Math.max(a, u) : u, to = edges ? Math.min(b, u + L) : u + L;
            if (to - from < L * 0.12 || (!edges && (u + L * 0.5 < a || u + L * 0.5 >= b))) continue;
            const along = (from + to) / 2, long = to - from;
            if (!detail) {
              stone(brush, f.light, f.s.x * along, y, f.s.z * along, more + random.bell() * 0.07);
              onBlock(side, along, y, far, long * 1.02, tall * 1.02);
              continue;
            }
            // Close up: joints, chips and moss on the stones below.
            if (random() > tier.cover) continue;
            const kind = random();
            stone(brush, f.light, f.s.x * along, y, f.s.z * along, more);
            if (kind < 0.36) { brush.shift(-0.15, -0.01); onWall(side, along, y - tall * 0.5, far + 0.03, 1, random.bell() * 0.03, long, 0.05, 1); } else if (kind < 0.6) { brush.shift(-0.13, -0.01); onWall(side, from, y, far + 0.03, 0.04, 1, tall * 1.05, 0.05, 1); } else if (kind < 0.72) {
              brush.colour(mixColour(c.moss, c.grassDeep, random()));
              onWall(side, along, y - tall * 0.3, far + 0.05, 1, 0.1, 0.7, 0.24, 1.2, 0.04);
            } else { brush.shift(random.bell() * 0.07); onWall(side, along, y, far + 0.02, 1, 0.08, long * 0.8, tall * 0.55, 0.8); }
          }
        }
      };

      if (piece.kind === 'side') {
        for (let i = piece.from; i < piece.to; i++) {
          const half = t.halfAt(i), y0 = t.base + t.step * i, y1 = y0 + t.step, whole = !tier.split;
          const a = whole ? -half : piece.a, b = whole ? half : piece.b, lap = y0 + t.step * 0.5;
          // Lower half: a plain wall. Upper half: a frame that sticks out, with a shaded band in it.
          wall(piece.f, a, b, y0, lap, half, -0.08, whole);
          wall(piece.f, a, b, lap, y1, half + 0.28, 0.06, whole);
          if (!detail) {
            const run = (from, to, long, paint) => { const n2 = Math.max(1, Math.round((to - from) / long)); for (let k = 0; k < n2; k++) paint(mix(from, to, (k + 0.5) / n2), (to - from) / n2 * 1.03); };
            const dim = mixColour(c.rockShade, light > 0 ? c.rock : c.shadow, 0.3);
            // Shadow under the frame, then the shaded band with its row of carved stones.
            run(a, b, 3.6, (u, long) => { brush.colour(dim, light > 0 ? 0.06 : 0).shift(random.bell() * 0.02); onBlock(piece.f, u, lap - 0.22, half + 0.31, long, 0.4, 1.5); });
            run(a + (whole ? 0.9 : 0), b - (whole ? 0.9 : 0), 3.4, (u, long) => { stone(brush, light - 0.5, u, lap, i, -0.1); onBlock(piece.f, u, lap + t.step * 0.235, half + 0.34, long, t.step * 0.2, 1.6); });
            const gap = 2.9;
            for (let u = Math.ceil((a + 0.01) / gap) * gap; u < b; u += gap) {
              if (Math.abs(u) > half - 1.8 || Math.abs(u) < t.stairHalf + 1.5) continue;
              stone(brush, light, u, lap, i, 0.12);
              onBlock(piece.f, u, lap + t.step * 0.235, half + 0.42, 0.95, 0.85, 1.6);
            }
            // A sunlit lip along the top.
            run(a, b, 3.8, (u, long) => { stone(brush, light, u, y1, i, 0.36); onBlock(piece.f, u, y1 - 0.22, half + 0.46, long, 0.5, 1.7); });
            for (let u = a + 1; u < b; u += 2.4) {
              const at = u + random.bell() * 1.2, pick = random();
              if (pick < 0.3) { stone(brush, light - 0.35, at, y1, i, -0.12); onWall(piece.f, at, y1 - 1.5, half + 0.48, 0.05, 1, 2.6, 0.4, 0.7); } // rain stains
              else if (pick < 0.5) { // creepers hanging over the edge
                for (let k = -1; k <= 1; k++) {
                  const long = (k ? 0.9 : 1.7) + random() * 1.1;
                  brush.colour(mixColour(light > 0 ? c.grass : c.grassCool, c.grassDeep, random())).shift(random.bell() * 0.04, 0.01);
                  onWall(piece.f, at + k * 0.55 + random.bell() * 0.2, y1 - long * 0.38, half + 0.52, random.bell() * 0.2, 1, long, 0.6, 1.3);
                }
              }
            }
          }
          // The ledge on top, with grass that took root there.
          const inner = i + 1 < t.levels ? t.halfAt(i + 1) : t.topHalf * 0.5, deep = half - inner + 0.4, long = L * (detail ? 1.4 : 0.9);
          for (let u = a; u < b; u += long) {
            const far = inner + deep * (detail ? random() : 0.5), along = clamp(u + long * 0.5, -far + long * 0.4, far - long * 0.4);
            const x = n.x * far + s.x * along, z = n.z * far + s.z * along, green = random() < 0.45;
            if (green) brush.colour(mixColour(c.grass, c.grassDeep, random())).shift(random.bell() * 0.05, 0.01);
            else stone(brush, 0.6, x, y1, z, 0.12);
            if (green && tierAt > 0) brush.stroke(x + n.x * deep * 0.3 - ox, y1 - oy + 0.2, z + n.z * deep * 0.3 - oz, random.bell() * 0.3, 1, random.bell() * 0.3, n.x, 0, n.z, 0.6, 0.7, 1.15);
            else brush.block(x - ox, y1 - oy + 0.02, z - oz, s.x, 0, s.z, 0, 1, 0, long * 1.02, detail ? 0.5 : deep * 1.02, 1.4);
          }
        }
        return { x: ox, y: oy, z: oz, faces: n }; // out of sight from behind the temple
      }

      if (piece.kind === 'stair') {
        const rise = tierAt === 0 ? 1.5 : tierAt === 1 ? 0.75 : 0.42, half = t.stairHalf;
        const slope = (t.roof - t.base) / (t.foot - t.topHalf), up = 1 / Math.hypot(1, slope), flat = slope * up;
        for (let y = t.base + t.step * piece.from + rise * 0.5; y < t.base + t.step * piece.to; y += rise) {
          const far = t.foot - (y - t.base) / slope;
          const across = Math.max(2, Math.round(half * 2 / (L * (detail ? 1.5 : 0.85)))), long = half * 2 / across;
          for (let k = 0; k < across; k++) {
            const along = -half + long * (k + 0.5);
            const x = n.x * far + s.x * along, z = n.z * far + s.z * along;
            // Tread and riser: a light line over a darker one.
            stone(brush, light + 0.25, x, y, z, 0.12);
            brush.block(x - ox, y - oy, z - oz, s.x, 0, s.z, n.x * flat, up, n.z * flat, long * 1.02, rise * 1.05, 1.5);
            stone(brush, light - 0.55, x, y, z, -0.14);
            brush.block(x + n.x * (flat * 0.4) - ox, y + up * 0.4 - rise * 0.34 - oy, z + n.z * (flat * 0.4) - oz, s.x, 0, s.z, n.x * flat, up, n.z * flat, long * 1.02, rise * 0.3, 1.35);
          }
          if (detail) continue;
          for (const edge of [-1, 1]) {
            const along = edge * (half + 0.55), x = n.x * (far + 0.35) + s.x * along, z = n.z * (far + 0.35) + s.z * along;
            stone(brush, light, x, y, z, 0.3);
            brush.block(x - ox, y + 0.35 - oy, z - oz, -n.x * up, flat, -n.z * up, n.x * flat, up, n.z * flat, rise * 2.1, 1.25, 1.6);
            // The outer cheek of the stair, seen from the side.
            const cheek = s.x * edge * sun.x + s.z * edge * sun.z;
            stone(brush, cheek, x, y, z, -0.05);
            brush.stroke(x + s.x * edge * 0.62 - ox, y - 0.7 - oy, z + s.z * edge * 0.62 - oz, -n.x * up, flat, -n.z * up, s.x * edge, 0, s.z * edge, rise * 2.4, 1.9, 1.5);
          }
        }
        return { x: ox, y: oy, z: oz, faces: n }; // out of sight from behind the temple
      }

      if (piece.kind === 'porch' || piece.kind === 'dark') {
        const { half, out, tall, doorHalf, doorTall } = t.porch, y0 = t.base;
        const place = (u, y, v) => [t.along.x * u + t.front.x * v - ox, y - oy, t.along.z * u + t.front.z * v - oz];
        // The doorway leans in a little towards the top, under one heavy flat stone.
        const opening = (y) => (y > doorTall ? 0 : doorHalf * mix(1, 0.76, y / doorTall));
        const rows = Math.round(tall / Math.min(H, 0.8)), high = tall / rows;
        if (piece.kind === 'dark') { // the dark inside, deepest in the middle. It gives way to the real hall as you come closer
          for (let y = high * 0.5; y < doorTall; y += high) {
            const w = opening(y);
            if (w < 0.45) continue;
            brush.colour(mixColour([0.17, 0.18, 0.28], [0.3, 0.32, 0.42], 1 - y / doorTall)).shift(random.bell() * 0.015);
            brush.block(...place(0, y0 + y, out - 0.35), t.along.x, 0, t.along.z, t.front.x, 0, t.front.z, w * 2.16, high * 1.1, 1.9);
          }
          return { x: ox, y: oy, z: oz, inner: 30 };
        }
        for (let row = 0; row < rows; row++) for (const edge of [-1, 1]) {
          const y = high * (row + 0.5), door = opening(y), jamb = door && !detail ? 0.45 : 0, gap = door + jamb, count = Math.max(1, Math.round((half - gap) / Math.min(L, 1.7))), long = (half - gap) / count;
          // Narrow stones beside the doorway have short soft ends, so they never reach into the dark.
          if (jamb) { stone(brush, light, door * edge * 3, y0 + y, door, 0.2 + random.bell() * 0.05); brush.block(...place(edge * (door + jamb * 0.6), y0 + y, out + 0.04), t.along.x, 0, t.along.z, t.front.x, 0, t.front.z, jamb, high * 1.02, 1.75); }
          for (let k = 0; k < count; k++) {
            if (detail && random() > tier.cover) continue;
            const at = edge * (gap + long * (k + 0.5));
            stone(brush, light, at * 3, y0 + y, at, 0.12 + random.bell() * 0.06);
            if (detail) {
              brush.shift(-0.12 + random.bell() * 0.04);
              if (random() < 0.5) brush.stroke(...place(at, y0 + y - high * 0.5, out + 0.03), t.along.x, 0, t.along.z, t.front.x, 0, t.front.z, long * 1.05, 0.05, 1.1);
              else brush.stroke(...place(at - long * 0.5, y0 + y, out + 0.03), 0.04, 1, 0, t.front.x, 0, t.front.z, high * 1.05, 0.05, 1.1);
            }
            else brush.block(...place(at, y0 + y, out), t.along.x, 0, t.along.z, t.front.x, 0, t.front.z, long * 1.02, high * 1.02, 1.75);
          }
        }
        for (const edge of [-1, 1]) for (let y = H * 0.5; y < tall; y += H) for (let v = out - 0.6; v > out - 5; v -= L * 0.8) {
          stone(brush, (t.along.x * sun.x + t.along.z * sun.z) * edge, v, y0 + y, v * 5, 0);
          brush.block(...place(edge * half, y0 + y, v), t.front.x, 0, t.front.z, t.along.x * edge, 0, t.along.z * edge, L * 0.85, H * 1.02, 1.6);
        }
        if (detail) return { x: ox, y: oy, z: oz };
        // A heavy lintel and a cornice, which catch the light.
        for (let u = -half; u <= half; u += 1.3) {
          stone(brush, light, u, y0 + tall, 0, 0.36);
          brush.block(...place(u, y0 + tall - 0.2, out + 0.22), t.along.x, 0, t.along.z, t.front.x, 0, t.front.z, 1.36, 0.6, 1.75);
          stone(brush, 0.6, u, y0 + tall, 0, 0.2);
          brush.block(...place(u, y0 + tall + 0.05, out - 1.4), t.along.x, 0, t.along.z, 0, 1, 0, 1.36, 3, 1.5);
          brush.colour(mixColour(c.rockShade, c.shadow, 0.3));
          brush.block(...place(u, y0 + tall - 0.72, out + 0.1), t.along.x, 0, t.along.z, t.front.x, 0, t.front.z, 1.36, 0.3, 1.4);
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
          stone(brush, f.light, u, y0 + tall, 0, 0.36); onBlock(side, u, y0 + tall - 0.1, body + 0.3, 1.64, 0.7);
          brush.colour(mixColour(c.rockShade, c.shadow, 0.3)); onBlock(side, u, y0 + tall - 0.62, body + 0.12, 1.64, 0.35, 1.4);
        }
        for (let y = 0.3; y < tall * 0.66; y += 0.5) {
          brush.colour([0.2, 0.21, 0.32]).shift(random.bell() * 0.02);
          onBlock(side, 0, y0 + y, body + 0.14, 2.7, 0.55, 1.9);
        }
        // The crest: a wall with openings, set back on the roof.
        const across = side % 2 === 0 ? body * 0.86 : body * 0.3, far = side % 2 === 0 ? body * 0.3 : body * 0.86, y1 = y0 + t.shrineTall;
        wall(side, -across, across, y0 + tall, y1, far);
        if (side % 2 === 0) for (const u of [-0.55, 0, 0.55]) { stone(brush, f.light - 0.6, u, y1, 0, -0.2); onBlock(side, u * across, y0 + tall + (y1 - y0 - tall) * 0.5, far + 0.08, 0.9, 2.4, 1.8); }
        for (let u = -across; u <= across; u += 1.5) { stone(brush, f.light, u, y1, 0, 0.4); onBlock(side, u, y1 - 0.15, far + 0.1, 1.55, 0.5); }
      }
      return { x: ox, y: oy, z: oz };
    },
  };
}
