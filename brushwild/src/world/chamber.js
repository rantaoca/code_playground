// Paints the inside of the temple: cut stone in the light that falls in, moss, roots, dry channels, and what stands there.
// Each surface of each room is a piece of its own, so the painter can leave out what is behind you.
import { clamp, hex, mix, mixColour, smooth } from '../lib/math.js';
import { lightIn, surfacesOf } from './surfaces.js';

const LINEN = ['#4a4560', '#8a8499', '#cfc4bb', '#f3e9d8', '#fffaf0'].map(hex), WOOD = ['#332a3f', '#5f4a52', '#94755f', '#c9a883', '#f0d9b4'].map(hex), METAL = ['#20263a', '#3f4c63', '#6f7f8e', '#aeb9bb', '#eef0e6'].map(hex);
const shades = (ramp, k) => { const t = clamp(k / 1.2) * 4, i = Math.min(3, Math.floor(t)); return mixColour(ramp[i], ramp[i + 1], t - i); };
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };

export function chamberSource(scene, tiers, quest) {
  const { inside, island } = scene, { spots } = inside, lights = new Map();
  const lightOf = (name) => { if (!lights.has(name)) lights.set(name, lightIn(inside, quest, name)); return lights.get(name); };
  // What is drawn by solid plates instead (src/quest/scenery.js): no strokes there.
  const plates = [...spots.walls, ...spots.baits.filter((one) => one.floor > 1)].map((one) => ({ room: one.room, u0: one.u - one.wide / 2, u1: one.u + one.wide / 2, y0: one.y - one.tall / 2, y1: one.y + one.tall / 2, v: one.v }))
    .concat(Object.keys(quest.parts).map((_, i) => spots.niches[i]).map((one) => ({ room: one.room, u0: one.u - 0.5, u1: one.u + 0.5, y0: one.y - 0.5, y1: one.y + 0.5, v: one.v })));
  const pieces = inside.spaces.flatMap((space) => [...surfacesOf(inside, space.name).map((surface) => ({ space, surface })),
    ...inside.solids.filter((one) => one.room === space.name && one.name !== 'sockets').map((solid) => ({ space, solid })), ...(space.kind === 'room' ? [{ space, extras: true }] : [])]).map((piece, i) => {
    const { space, surface: s, solid } = piece;
    const at = s ? [0, 1, 2].map((k) => s.o[k] + s.a[k] * s.A / 2 + s.b[k] * s.B / 2) : solid ? [solid.u, solid.v, solid.y + solid.tall / 2] : [(space.u0 + space.u1) / 2, (space.v0 + space.v1) / 2, space.y0 + 2];
    const { x, z } = inside.world(at[0], at[1]);
    return { ...piece, at, i, j: 0, key: String(i), space: space.name, x, z, y: at[2] };
  });

  const list = pieces.map(({ key, i, j, x, y, z, space }) => ({ key, i, j, x, y, z, space })); // what goes to the workers and back
  return {
    name: 'chamber', inner: true,
    // Only the rooms around you: world.js says which.
    tiers: tiers.map((tier) => ({ ...tier, keys: (x, z, radius, rooms) => (rooms ? list.filter((one) => rooms.has(one.space)) : []) })),
    paint(brush, tierAt, given) {
      const tier = tiers[tierAt], piece = pieces[given.i], { at: O, space: name } = piece, { bright, colour, shafts, look, room } = lightOf(name), { random } = brush, detail = tierAt === 1;
      const { temple } = island, space = inside.byName.get(name), stairs = space.kind === 'stairs';
      const vec = ([u, v, y]) => [temple.along.x * u + temple.front.x * v, y, temple.along.z * u + temple.front.z * v];
      const point = (p) => { const w = vec(p); return [w[0] - given.x, w[1] - given.y, w[2] - given.z]; };
      const downAt = (v) => (stairs ? clamp(space.y0 < space.y1 ? (space.v1 - v) / (space.v1 - space.v0) : (v - space.v0) / (space.v1 - space.v0)) : 0);
      const rough = (p) => island.fine(p[0] * 0.9 + p[2] * 0.35 + 7, p[1] * 0.9 - p[2] * 0.6) * 0.6 + island.fine(p[0] * 0.23 + 31, p[1] * 0.23 + p[2] * 0.4) * 0.6;
      // Stone in the light of this place. more makes it lighter, green covers it with moss.
      const stone = (p, n, more = 0, green = 0) => {
        const k = bright(...p, ...n) * (1 + rough(p) * 0.26) + more;
        let tone = colour(k, downAt(p[1]));
        if (green > 0) tone = mixColour(tone, mixColour(hex('#2f5148'), hex('#a9b863'), clamp(k * 0.95)), green);
        return brush.colour(tone).shift(random.bell() * 0.03, random.bell() * 0.012);
      };
      const block = (p, a, n, long, wide, alpha = 1.75) => brush.block(...point(p), ...vec(a), ...vec(n), long, wide, alpha);
      const stroke = (p, a, n, long, wide, alpha = 1.2, bend = 0, droop = 0) => brush.stroke(...point(p), ...vec(a), ...vec(n), long, wide, alpha, bend, droop);
      const bare = (p, long) => piece.surface && plates.some((one) => one.room === name && Math.abs(one.v - p[1]) < 0.4 && p[0] > one.u0 - long * 0.4 && p[0] < one.u1 + long * 0.4 && p[2] > one.y0 - 0.2 && p[2] < one.y1 + 0.2);
      // Damp gathers low on the walls and below the gaps in the ceiling.
      const mossy = (p, low) => clamp(look.moss * 1.7 - 0.25 + rough(p) * 1.1 + low * look.moss * 1.2) * (detail ? 1 : 0.7);

      // Rows of cut stones on a surface, each row shifted by half a stone.
      const courses = (s, { long: L, high: H, along = 0 }) => {
        const rows = Math.max(1, Math.round(s.B / H)), high = s.B / rows, middle = s.A / 2, floor = s.what === 'floor' || s.what === 'ceiling' || s.what === 'under';
        for (let row = 0; row < rows; row++) {
          const b = high * (row + 0.5), wide = s.half ? s.half(b) : middle, from = middle - wide, to = middle + wide;
          for (let a = from - (row % 2) * L * 0.5; a < to; a += L) {
            let a0 = Math.max(from, a), a1 = Math.min(to, a + L);
            for (const [h0, h1, , top] of s.holes) if (b < top) { if (a0 >= h0 && a1 <= h1) a1 = a0; else if (a0 < h0 && a1 > h0) a1 = h0; else if (a0 < h1 && a1 > h1) a0 = h1; }
            const long = a1 - a0;
            if (long < 0.1) continue;
            const p = [0, 1, 2].map((k) => s.o[k] + s.a[k] * (a0 + a1) / 2 + s.b[k] * b), low = floor ? 0.2 : 1 - clamp(b / 2.2);
            if (bare(p, long)) continue;
            const chip = random.bell() * 0.06, n = s.n;
            if (!detail) { stone(p, n, chip + along, mossy(p, low) > 0.55 ? 0.55 : 0); block(p, s.a, n, long * 1.03, high * 1.03); continue; }
            const kind = random(), off = (da, db, dn = 0.015) => p.map((x, k) => x + s.a[k] * da + s.b[k] * db + n[k] * dn), k = bright(...p, ...n);
            if (kind < 0.62) { // joints: dark below the stone, a thin light edge on top of it
              stone(p, n, -0.17 * Math.min(1, k * 1.6)); stroke(off(0, -high * 0.5), s.a, n, long * 1.04, 0.05, 1.25);
              if (random() < 0.5) { stone(p, n, 0.13 * Math.min(1, k * 2)); stroke(off(0, high * 0.42), s.a, n, long * 0.86, 0.045, 0.9); }
            }
            if (kind < 0.5) { stone(p, n, -0.16 * Math.min(1, k * 1.6)); stroke(off(-long * 0.5, 0), s.b, n, high * 1.02, 0.045, 1.2); }
            if (kind > 0.45) { stone(p, n, random.bell() * 0.12); stroke(off(random.bell() * long * 0.25, random.bell() * high * 0.2, 0.01), s.a, n, long * (0.4 + 0.4 * random()), high * (0.3 + 0.35 * random()), 0.75, random.bell() * 0.03); }
            const green = mossy(p, low);
            if (green > 0.32 && random() < green) { stone(p, n, 0.05 + random() * 0.1, 0.9); stroke(off(random.bell() * long * 0.4, -high * 0.3, 0.03), s.a, n, 0.35 + 0.5 * random(), 0.12 + 0.16 * random(), 1.2, random.bell() * 0.05, floor ? 0 : 0.03); }
          }
        }
      };
      // A box of stone or anything else, seen from all sides and from above.
      const box = (c, half, paint, { L = 0.6, H = 0.42, top = true } = {}) => {
        const sides = [[[1, 0, 0], [0, 1, 0], half[1], half[0]], [[1, 0, 0], [0, -1, 0], half[1], half[0]], [[0, 1, 0], [1, 0, 0], half[0], half[1]], [[0, 1, 0], [-1, 0, 0], half[0], half[1]]];
        for (const [a, n, out, wide] of sides) {
          const rows = Math.max(1, Math.round(half[2] * 2 / H)), across = Math.max(1, Math.round(wide * 2 / L)), high = half[2] * 2 / rows, long = wide * 2 / across;
          for (let r = 0; r < rows; r++) for (let q = 0; q < across; q++) paint([0, 1, 2].map((k) => c[k] + n[k] * out + a[k] * (-wide + long * (q + 0.5)) + (k === 2 ? -half[2] + high * (r + 0.5) : 0)), a, n, long, high, r / rows);
        }
        if (!top) return;
        const rows = Math.max(1, Math.round(half[1] * 2 / H)), across = Math.max(1, Math.round(half[0] * 2 / L)), high = half[1] * 2 / rows, long = half[0] * 2 / across;
        for (let r = 0; r < rows; r++) for (let q = 0; q < across; q++) paint([c[0] - half[0] + long * (q + 0.5), c[1] - half[1] + high * (r + 0.5), c[2] + half[2]], [1, 0, 0], [0, 0, 1], long, high, 1);
      };
      const cut = (p, a, n, long, high) => {
        if (!detail) { stone(p, n, random.bell() * 0.05); block(p, a, n, long * 1.03, high * 1.03, 1.8); return; }
        if (random() < 0.7) { stone(p, n, -0.14); stroke(p.map((x, k) => x + n[k] * 0.012 - (k === 2 && !n[2] ? high * 0.5 : 0)), a, n, long, 0.035, 1.1); }
        stone(p, n, random.bell() * 0.1); stroke(p.map((x, k) => x + n[k] * 0.01), a, n, long * 0.7, high * 0.4, 0.7);
      };

      if (piece.surface) {
        const s = piece.surface;
        if (s.what === 'steps') {
          const count = Math.round(s.A / 0.6), run = (space.v1 - space.v0) / count, up = space.y1 > space.y0 ? 1 : -1, rise = Math.abs(space.y1 - space.y0) / count;
          for (let i = 0; i < count; i++) {
            const v = space.v0 + run * (i + 0.5), y = mix(space.y0, space.y1, (i + 0.5) / count), across = detail ? 5 : 3, long = (space.u1 - space.u0) / across;
            for (let k = 0; k < across; k++) {
              const u = space.u0 + long * (k + 0.5), worn = 0.06 * (1 - Math.abs(u - space.lane) / space.half), p = [u, v, y];
              // The tread, and the riser that you see on your way up.
              if (!detail) {
                stone(p, [0, 0, 1], 0.05 + worn + random.bell() * 0.04, mossy(p, Math.abs(k - 1)) > 0.7 ? 0.5 : 0); block(p, [1, 0, 0], [0, 0, 1], long * 1.03, run * 1.06, 1.8);
                const r = [u, v - up * run * 0.5, y - rise * 0.5]; stone(r, [0, -up, 0], -0.05); block(r, [1, 0, 0], [0, -up, 0], long * 1.03, rise * 1.05, 1.8);
              } else {
                const edge = [u, v - up * run * 0.47, y + 0.012]; stone(edge, [0, 0, 1], 0.2 + worn); stroke(edge, [1, 0, 0], [0, 0, 1], long * 1.05, 0.05, 1.2);
                const back = [u, v + up * run * 0.42, y + 0.01]; stone(back, [0, 0, 1], -0.16); stroke(back, [1, 0, 0], [0, 0, 1], long * 1.05, 0.1, 1);
              }
            }
          }
          return given;
        }
        const big = s.what === 'floor' ? { long: 1.25, high: 0.95 } : s.what === 'ceiling' || s.what === 'under' || s.what === 'riser' ? { long: 1.5, high: 0.6 } : { long: 1.05, high: 0.52 };
        courses(s, big);
        if (detail || s.what !== 'wall') return given;
        // Heavy stones frame every opening.
        for (const [h0, h1, , top] of s.holes) {
          const at = (a, b, d) => [0, 1, 2].map((k) => s.o[k] + s.a[k] * a + s.b[k] * b + s.n[k] * d), n = 7;
          for (let i = 0; i < n; i++) for (const [a, way] of [[h0 - 0.24, 1], [h1 + 0.24, -1]]) { const p = at(a, top * (i + 0.5) / n, 0.1); stone(p, s.n, 0.1 + random.bell() * 0.05); block(p, s.b, s.n, top / n * 1.02, 0.5 + (i % 2) * 0.12, 1.85); const q = at(a + way * 0.26, top * (i + 0.5) / n, 0); stone(q, s.a.map((x) => x * way), 0.05); block(q, s.b, s.a.map((x) => x * way), top / n * 1.02, 0.3, 1.8); }
          for (let i = 0; i < 3; i++) { const p = at(mix(h0 - 0.5, h1 + 0.5, (i + 0.5) / 3), top + 0.26, 0.13); stone(p, s.n, 0.16); block(p, s.a, s.n, (h1 - h0 + 1) / 3 * 1.02, 0.56, 1.85); }
        }
        return given;
      }

      if (piece.solid) {
        const one = piece.solid, wide = (one.u1 - one.u0) / 2, deep = (one.v1 - one.v0) / 2, c = [one.u, one.v, one.y];
        if (one.name === 'pillar') {
          // Drums of stone on a square foot, and a wide head that carries the ceiling.
          box([c[0], c[1], c[2] + 0.17], [wide * 1.02, deep * 1.02, 0.17], cut, { L: 0.5, H: 0.34 });
          box([c[0], c[1], c[2] + one.tall - 0.2], [wide * 1.15, deep * 1.15, 0.28], cut, { L: 0.5, H: 0.5, top: false });
          const r = wide * 0.86, drums = Math.round(one.tall / 0.62), high = one.tall / drums;
          for (let i = 0; i < drums; i++) for (let k = 0; k < 9; k++) {
            const w = (k + (i % 2) * 0.5) / 9 * Math.PI * 2, n = [Math.cos(w), Math.sin(w), 0], p = [c[0] + n[0] * r, c[1] + n[1] * r, c[2] + 0.3 + high * (i + 0.5) * 0.92], a = [-n[1], n[0], 0];
            if (!detail) { stone(p, n, random.bell() * 0.05, mossy(p, 1 - i / drums) > 0.75 ? 0.6 : 0); block(p, a, n, r * 0.74, high * 0.95, 1.8); } else { stone(p, n, -0.13); stroke([p[0], p[1], p[2] - high * 0.45], a, n, r * 0.76, 0.04, 1.2); if (random() < 0.4) { stone(p, n, 0.12); stroke(p, [0, 0, 1], n, high * 0.6, 0.12, 0.7); } }
          }
        } else if (one.name === 'machine') cloth(one);
        else if (one.name === 'bench') {
          const wood = (p, a, n, long, high) => { brush.colour(shades(WOOD, bright(...p, ...n) * (1 + rough(p) * 0.3) + random.bell() * 0.07)).shift(random.bell() * 0.02); if (detail) stroke(p.map((x, k) => x + n[k] * 0.01), a, n, long * 0.9, 0.05, 0.9, random.bell() * 0.02); else block(p, n[2] ? [0, 1, 0] : a, n, (n[2] ? high : long) * 1.03, (n[2] ? long : high) * 1.03, 1.8); };
          box([c[0], c[1], c[2] + one.tall - 0.05], [wide, deep, 0.05], wood, { L: 0.26, H: 0.7 });
          box([c[0], c[1], c[2] + 0.24], [wide * 0.86, deep * 0.94, 0.03], wood, { L: 0.3, H: 0.7 });
          for (const u of [-1, 1]) for (const v of [-1, 1]) box([c[0] + u * wide * 0.82, c[1] + v * deep * 0.9, c[2] + one.tall / 2 - 0.05], [0.055, 0.055, one.tall / 2 - 0.05], wood, { L: 0.12, H: 0.4, top: false });
        } else if (one.name === 'altar') {
          box([c[0], c[1], c[2] + 0.12], [wide, deep, 0.12], cut, { L: 0.8, H: 0.24 });
          box([c[0], c[1], c[2] + 0.5], [wide * 0.86, deep * 0.78, 0.3], cut, { L: 0.62, H: 0.3, top: false });
          box([c[0], c[1], c[2] + one.tall - 0.12], [wide, deep, 0.12], cut, { L: 0.84, H: 0.4 });
          if (!detail) for (const way of [-1, 1]) for (let i = 0; i < 9; i++) { // a band of waves in the stone
            const u = c[0] - wide * 0.76 + wide * 1.52 * (i + 0.5) / 9, p = [u, c[1] + way * (deep * 0.78 + 0.015), c[2] + 0.52], n = [0, way, 0];
            stone(p, n, -0.2); stroke(p, [1, 0, 0], n, 0.27, 0.05, 1.5, 0.09); stone(p, n, 0.16); stroke([u, p[1], p[2] - 0.045], [1, 0, 0], n, 0.25, 0.03, 1.2, 0.09);
          }
        } else if (one.name === 'stele') {
          box([c[0], c[1], c[2] + 0.1], [wide * 1.08, deep * 1.4, 0.1], cut, { L: 0.6, H: 0.2 });
          box([c[0], c[1], c[2] + one.tall / 2], [wide, deep * 0.94, one.tall / 2], cut, { L: 0.8, H: 0.5 });
        }
        return given;
      }

      // Everything loose: roots, channels, rubble, dust in the light.
      const { y0, tall } = room, W = room.u1;
      const root = (from, way, long, thick, hang) => {
        let p = [...from], d = [...way]; const steps = Math.ceil(long / 0.34);
        for (let i = 0; i < steps; i++) {
          const t = i / steps, r = thick * (1 - 0.75 * t), next = p.map((x, k) => x + d[k] * 0.34), n = unit([-(p[0] || 0.1), 0.3, 0.2]), mid = p.map((x, k) => (x + next[k]) / 2), k = bright(...mid, 0, 0.5, 0.5);
          if (!detail || random() < 0.7) { brush.colour(shades(WOOD, k * 0.95 + (detail ? 0.18 : 0) + random.bell() * 0.05)); stroke(detail ? [mid[0] + n[0] * r * 0.5, mid[1] + n[1] * r * 0.5, mid[2] + r * 0.3] : mid, d, n, 0.46, detail ? r * 0.4 : r * 1.5, 1.35, random.bell() * 0.04); }
          p = next; d = unit([d[0] + random.bell() * 0.35, d[1] + random.bell() * 0.35, d[2] + random.bell() * 0.2 - hang]);
          if (p[2] < y0 + 0.05) { p[2] = y0 + 0.05; d[2] = 0; d = unit(d); }
        }
      };
      for (let i = 0; i < look.roots; i++) {
        const side = random() < 0.5 ? -1 : 1, v = mix(room.v0 + 0.8, room.v1 - 0.8, random());
        if (i % 3 === 0) root([side * W * (0.1 + 0.22 * random()), v, y0 + tall - 0.05], [0, 0, -1], 0.8 + 1.6 * random(), 0.05, 0.3);
        else root([side * (W - 0.1), v, y0 + room.wall * (0.75 + 0.25 * random())], unit([-side * 0.1, random.bell(), -0.8]), 2 + 3 * random(), 0.09, 0.14);
      }
      if (!detail) for (const at of look.channels) for (let i = 0, n = Math.round((room.v1 - room.v0) / 0.8); i < n; i++) {
        // A dry channel: a dark bed between two lines of kerb stones, with stains of the water that is gone.
        const v = room.v0 + (i + 0.5) * 0.8, u = at * W, p = [u, v, y0 + 0.02];
        stone(p, [0, 0, 1], -0.24, 0.35); block(p, [0, 1, 0], [0, 0, 1], 0.83, 0.62, 1.9);
        for (const way of [-1, 1]) { const q = [u + way * 0.4, v, y0 + 0.07]; stone(q, [0, 0, 1], 0.12 + random.bell() * 0.04); block(q, [0, 1, 0], [0, 0, 1], 0.79, 0.2, 1.9); const r = [u + way * 0.3, v, y0 + 0.04]; stone(r, [-way, 0, 0], -0.1); block(r, [0, 1, 0], [-way, 0, 0], 0.8, 0.1, 1.8); }
        if (random() < 0.6) { stone(p, [0, 0, 1], 0.1); stroke([u + random.bell() * 0.1, v, y0 + 0.03], [0, 1, 0], [0, 0, 1], 0.9, 0.08, 0.9, random.bell() * 0.06); }
      }
      for (let i = 0, n = Math.round((14 + look.moss * 30) * (detail ? 2.5 : 1)); i < n; i++) { // rubble and dust along the walls
        const side = random() < 0.5 ? -1 : 1, near = random() ** 2, u = side * (W - 0.15 - near * 1.6), v = mix(room.v0 + 0.2, room.v1 - 0.2, random()), size = (detail ? 0.08 : 0.2) * (0.5 + random()), p = [u, v, y0 + size * 0.35];
        if (Math.abs(u) < 7 && room.v0 + 1 > v) continue; // keep the openings clear
        stone(p, [0, 0, 1], 0.06, random() < look.moss ? 0.8 : 0); brush.dab(...point(p), 0, 1, 0, size, 1.3);
        if (!detail) { stone(p, [-side, 0, 0], -0.12); brush.dab(...point([u - side * size * 0.3, v, y0 + size * 0.15]), 0.4, 0.6, 0, size * 0.8, 1.2); }
      }
      if (!detail) for (const one of shafts) { // light that hangs in the dusty air, and the bright gap it comes through
        const glow = hex(look.glow), gap = one.from;
        for (let i = 0; i < 5; i++) { brush.colour(glow, 0.06); block([gap[0], gap[1] + (i - 2) * one.wide * 0.32, gap[2] - 0.04], [1, 0, 0], [0, 0, -1], one.wide * 1.5, one.wide * 0.34, 1.9); }
        const side = unit([one.way[1], -one.way[0], 0]);
        for (let i = 0; i < 13; i++) {
          const w = (i / 13) * Math.PI * 2, r = one.wide * (i % 3 === 0 ? 0.25 : 0.62), t = 0.5 + random.bell() * 0.05, c = [0, 1, 2].map((k) => mix(one.from[k], one.to[k], t));
          brush.colour(glow); stroke([c[0] + Math.cos(w) * r, c[1] + Math.sin(w) * r, c[2]], one.way, [side[1], -side[0], 0.01], one.long * 1.02, one.wide * 0.85, 0.075 * one.strong);
        }
      } else for (const one of shafts) for (let i = 0; i < 46; i++) {
        const t = random(), c = [0, 1, 2].map((k) => mix(one.from[k], one.to[k], t)), w = random() * 7, r = one.wide * Math.sqrt(random());
        brush.colour(hex(look.glow)); brush.dab(...point([c[0] + Math.cos(w) * r, c[1] + Math.sin(w) * r, c[2]]), 0, 0, 1, 0.022, 0.8, 1);
      }
      return given;

      // Something large under a dust sheet: folds hang from its edges, and a little metal shows below.
      function cloth(one) {
        const wide = (one.u1 - one.u0) / 2, deep = (one.v1 - one.v0) / 2, y = one.y, n = detail ? 74 : 40, high = one.tall;
        const outline = (w) => { const c = Math.cos(w), s = Math.sin(w), k = (Math.abs(c) ** 5 + Math.abs(s) ** 5) ** -0.2; return [c * k * wide, s * k * deep]; };
        const top = (u) => high * (0.86 + 0.14 * smooth(0.5, -0.4, u / wide)) - (u > wide * 0.45 ? 0.3 : 0); // higher on one side
        const linen = (p, nn, more) => brush.colour(shades(LINEN, bright(...p, ...nn) * 0.66 + more)).shift(random.bell() * 0.02);
        for (let i = 0; i < n; i++) {
          const w = (i + random() * 0.4) / n * Math.PI * 2, [u, v] = outline(w), fold = Math.sin(w * 13 + Math.sin(w * 5) * 1.4), out = 1 + 0.045 * fold, h = top(u), nn = unit([Math.cos(w) + Math.cos(w + 1.57) * fold * 0.5, Math.sin(w) + Math.sin(w + 1.57) * fold * 0.5, 0.12]);
          const rows = detail ? 2 : 3, hem = 0.2 + 0.09 * Math.sin(w * 4 + 1);
          for (let r = 0; r < rows; r++) {
            const t = (r + 0.5) / rows, flare = 1 + 0.07 * (1 - t), p = [one.u + u * out * flare, one.v + v * out * flare, y + mix(hem, h, t)];
            linen(p, nn, fold * 0.17 - 0.1 * (1 - t) + (detail ? (random() < 0.5 ? 0.12 : -0.14) : 0)); stroke(p, [random.bell() * 0.05, random.bell() * 0.05, 1], nn, (h - hem) / rows * 1.35, detail ? 0.05 : wide * 0.26, detail ? 0.9 : 1.7, random.bell() * 0.03);
          }
          if (!detail) { const p = [one.u + u * 0.94, one.v + v * 0.94, y + 0.12]; brush.colour(shades(METAL, bright(...p, ...nn) * 0.8)); stroke(p, [-Math.sin(w), Math.cos(w), 0], nn, wide * 0.3, 0.26, 1.7); }
        }
        for (let i = 0, m = detail ? 46 : 34; i < m; i++) { // over the top, sagging between what stands below
          const u = (random() * 2 - 1) * wide * 0.95, v = (random() * 2 - 1) * deep * 0.95, p = [one.u + u, one.v + v, y + top(u) - 0.05 * Math.sin(v * 4) ** 2 - 0.02], nn = unit([Math.sin(u * 3) * 0.25, Math.sin(v * 4) * 0.3, 1]);
          linen(p, nn, detail ? random.bell() * 0.16 : 0.04); stroke(p, [1, random.bell() * 0.6, 0], nn, detail ? 0.6 : 1, detail ? 0.05 : 0.6, detail ? 0.8 : 1.7, random.bell() * 0.08);
        }
      }
    },
  };
}
