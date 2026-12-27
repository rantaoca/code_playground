// Paints what is loose inside the temple: moss, roots, rubble and light in the dusty air. Walls, floors and everything with
// an edge are solid (src/world/stones.js).
import { clamp, hex, mix, mixColour, smooth } from '../lib/math.js';
import { WOOD, lightIn } from './surfaces.js';

const shades = (ramp, k) => { const t = clamp(k / 1.2) * 4, i = Math.min(3, Math.floor(t)); return mixColour(ramp[i], ramp[i + 1], t - i); };
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };

export function chamberSource(scene, tiers, quest) {
  const { inside, island } = scene, { spots } = inside, lights = new Map();
  const lightOf = (name) => { if (!lights.has(name)) lights.set(name, lightIn(inside, quest, name)); return lights.get(name); };
  const list = inside.rooms.map((space, i) => ({ key: String(i), i, j: 0, space: space.name, ...inside.world((space.u0 + space.u1) / 2, (space.v0 + space.v1) / 2), y: space.y0 + 2 }));
  return {
    name: 'chamber', inner: true,
    // Only the rooms around you: world.js says which.
    tiers: tiers.map((tier) => ({ ...tier, keys: (x, z, radius, rooms) => (rooms ? list.filter((one) => rooms.has(one.space)) : []) })),
    paint(brush, tierAt, given) {
      const { space: name } = given, { bright, colour, shafts, look, room } = lightOf(name), { random } = brush, detail = tierAt === 1;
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

      // Everything loose: roots, moss, rubble, dust in the light.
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
      // Moss hangs from the ledges and grows in tufts low on the walls.
      for (let i = 0, n = Math.round(look.moss * (detail ? 260 : 130)); i < n; i++) {
        const side = random() < 0.5 ? -1 : 1, v = mix(room.v0 + 0.3, room.v1 - 0.3, random()), low = random() < 0.55, y = y0 + (low ? random() ** 2 * 1.3 : room.wall - 0.1 - random() * 0.3), p = [side * (W - 0.05), v, y], long = (low ? 0.22 : 0.45) * (0.6 + random());
        if (rough(p) < -0.05) continue;
        stone(p, [-side, 0, 0], 0.04 + random.bell() * 0.12, 0.95); stroke([p[0], v, y - (low ? 0 : long * 0.4)], unit([0, random.bell() * 0.4, low ? 0.7 : -1]), [-side, 0, 0.2], long, detail ? 0.07 : 0.2, 1.3, random.bell() * 0.05, low ? 0 : 0.04);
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
    },
  };
}
