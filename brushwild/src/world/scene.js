// Puts the plants and rocks of each zone on the island, from the rules in the zone's data file.
// Each place is decided on its own from the seed, so the order in which land is visited never matters.
import { clamp, hex, mix, smooth } from '../lib/math.js';
import { hash, hashText } from '../lib/random.js';
import { makeIsland, PLANT_CELL } from './island.js';

export function makeScene(seed, spec, zones) {
  const island = makeIsland(seed, spec);
  const zone = zones[0]; // One zone for now. With more, pick by position here.
  const palette = Object.fromEntries(Object.entries(zone.palette).map(([name, text]) => [name, hex(text)]));
  const rules = zone.plants.map((rule) => ({ ...rule, id: hashText(rule.kind + (rule.name ?? '')) }));
  const { start, out, right, side, sun, temple } = island;

  // The view from where you wake to the pond and the temple stays free of tall plants.
  const inView = (x, z) => {
    const dx = x - start.x, dz = z - start.z;
    const ahead = -(dx * out.x + dz * out.z), across = (dx * right.x + dz * right.z) * side;
    return ahead > -6 && ahead < 78 && across > -5.5 - ahead * 0.05 && across < 8 + ahead * 0.22;
  };

  const allowed = (rule, x, z) => {
    const d = island.inland(x, z);
    if (d < rule.inland[0] || d > rule.inland[1]) return 0;
    let chance = rule.chance;
    if (rule.clump) chance *= smooth(-0.15, 0.4, island.patchNoise(x / rule.clump + rule.id % 97, z / rule.clump));
    if (rule.pond) {
      const p = island.pondEdge(x, z);
      chance *= smooth(rule.pond[0], rule.pond[0] + 0.5, p) * (1 - smooth(rule.pond[1] - 1, rule.pond[1], p));
    } else if (island.pondEdge(x, z) < (rule.solid ? 2.5 : 1)) return 0;
    if (!rule.path && island.pathGap(x, z) < (rule.pathGap ?? 1.4)) return 0;
    if (Math.max(Math.abs(temple.local(x, z).u), Math.abs(temple.local(x, z).v)) < temple.foot + (rule.templeGap ?? 2)) return 0;
    if (rule.tall && inView(x, z)) return 0;
    if (rule.hides && island.toPond(x, z) < 0) return 0;
    if (rule.cliff !== undefined) chance *= rule.cliff ? smooth(0.3, 0.7, island.cliffAt(x, z)) : 1 - smooth(0.2, 0.5, island.cliffAt(x, z));
    return chance;
  };

  const make = (rule, h, x, z, given = {}) => {
    const r = (shift) => ((hash(h, shift) & 0xffff) / 0xffff);
    const size = given.size ?? mix(rule.size[0], rule.size[1], r(1));
    const light = (r(3) - 0.5) * 2 * (rule.vary ?? 0.08), warm = (r(4) - 0.5) * (rule.vary ?? 0.08);
    return {
      kind: rule.kind, variant: given.variant ?? hash(h, 5) % (rule.variants ?? 1), rule,
      x, z, y: (rule.floats ? island.pond.level : island.height(x, z)) - (rule.sink ?? 0) * size, yaw: given.yaw ?? r(2) * Math.PI * 2, size,
      tint: [1 + light + warm, 1 + light, 1 + light - warm],
    };
  };

  const cells = new Map();
  const plantsIn = (cx, cz) => {
    const key = cx * 65536 + cz;
    const known = cells.get(key);
    if (known) return known;
    /** @type {any[] & { solid?: any[] }} */ const list = [];
    const x0 = cx * PLANT_CELL, z0 = cz * PLANT_CELL, x1 = x0 + PLANT_CELL, z1 = z0 + PLANT_CELL;
    for (const rule of rules) {
      const s = rule.spacing;
      for (let i = Math.floor(x0 / s) - 1; i <= x1 / s; i++) for (let j = Math.floor(z0 / s) - 1; j <= z1 / s; j++) {
        const h = hash(seed, rule.id, i, j);
        const x = (i + 0.15 + 0.7 * ((h & 0xffff) / 0xffff)) * s, z = (j + 0.15 + 0.7 * ((h >>> 16) / 0xffff)) * s;
        if (x < x0 || x >= x1 || z < z0 || z >= z1) continue;
        const chance = allowed(rule, x, z);
        if (chance > 0 && (hash(h, 9) & 0xffff) / 0xffff < chance) list.push(make(rule, h, x, z));
      }
    }
    (zone.placed ?? []).forEach((piece, n) => {
      const at = island.place(piece.ahead, piece.across * side);
      if (at.x < x0 || at.x >= x1 || at.z < z0 || at.z >= z1) return;
      const rule = rules.find((r) => r.kind === piece.kind);
      list.push(make(rule, hash(seed, 77, n), at.x, at.z, { ...piece, yaw: piece.yaw === undefined ? undefined : island.yaw + piece.yaw * side }));
    });
    if (cells.size > 900) cells.clear();
    list.solid = list.filter((plant) => plant.rule.solid);
    cells.set(key, list);
    return list;
  };

  const near = (x, z, radius, visit) => {
    const c = PLANT_CELL;
    for (let i = Math.floor((x - radius) / c); i <= (x + radius) / c; i++) for (let j = Math.floor((z - radius) / c); j <= (z + radius) / c; j++) {
      for (const plant of plantsIn(i, j)) visit(plant);
    }
  };

  // The same for trunks and rocks alone. There are few of those, so this is quick enough to ask at every step.
  const solids = (x, z, radius, visit) => {
    const c = PLANT_CELL;
    for (let i = Math.floor((x - radius) / c); i <= (x + radius) / c; i++) for (let j = Math.floor((z - radius) / c); j <= (z + radius) / c; j++) {
      const { solid } = plantsIn(i, j);
      for (let k = 0; k < solid.length; k++) visit(solid[k], solid[k].rule.solid * solid[k].size);
    }
  };

  // How much shade falls on the ground here, from 0 to 1: from crowns, and from the temple.
  const shade = (x, z) => {
    let dark = 0;
    near(x, z, 9, (p) => {
      if (!p.rule.shade) return;
      const [radius, tall] = p.rule.shade, k = p.size * tall / sun.y * 0.55;
      const dx = x - p.x + sun.x * k, dz = z - p.z + sun.z * k, d = Math.sqrt(dx * dx + dz * dz) / (radius * p.size);
      if (d < 1.25) dark = Math.max(dark, (1 - smooth(0.55, 1.25, d)) * (0.75 + 0.35 * island.fine(x * 1.3, z * 1.3)));
      const foot = Math.hypot(x - p.x, z - p.z) / (radius * 0.35 * p.size);
      if (foot < 1) dark = Math.max(dark, 0.7 * (1 - foot));
    });
    // March towards the sun and see whether the temple is in the way.
    const r = Math.sqrt(x * x + z * z);
    if (r < 130) {
      const y = island.height(x, z);
      for (let t = 3; t < 60; t += 5) {
        if (temple.top(x + sun.x * t, z + sun.z * t) > y + sun.y * t + 0.5) { dark = Math.max(dark, 0.85); break; }
      }
    }
    return clamp(dark);
  };

  return { island, zone, palette, plantsIn, near, solids, shade };
}
