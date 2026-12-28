// Puts the plants and rocks of each zone on the island, from the rules in the zone's data file.
// Each place is decided on its own from the seed, so the order in which land is visited never matters.
import { clamp, hex, mix, smooth } from '../lib/math.js';
import { hash, hashText } from '../lib/random.js';
import { makeInside } from './inside.js';
import { makeIsland, PLANT_CELL, TIDE } from './island.js';
import { trunkOf } from './palm.js';
import { totemsOf } from './totem.js';

// quest is data/quest.json: how many floors the temple has, and the word on the totems.
export function makeScene(seed, spec, zones, quest = { floors: [], word: '' }) {
  const island = makeIsland(seed, spec, zones), inside = makeInside(island.temple, quest.floors), totems = totemsOf(island, zones, quest.word);
  const areas = island.zones, { several } = areas;
  // A zone's file only names the colours that differ from the first zone's.
  const palettes = zones.map((zone) => Object.fromEntries(Object.entries({ ...zones[0].palette, ...zone.palette }).map(([name, text]) => [name, hex(text)]))), palette = palettes[0];
  const paletteAt = several ? (x, z) => palettes[areas.pick(x, z)] : () => palette;
  const rules = areas.list.flatMap(({ k, id, data }) => data.plants.map((rule) => ({ ...rule, zone: k, id: hashText((k ? id : '') + rule.kind + (rule.name ?? '')), ...(rule.with ? { with: hashText((k ? id : '') + rule.with) } : {}) })));
  const { start, out, right, side, sun, temple } = island;

  // The view from where you wake to the pond and the temple stays free of tall plants.
  const clear = Math.hypot(start.x, start.z) - temple.foot - 2;
  const inView = (x, z) => {
    const dx = x - start.x, dz = z - start.z;
    const ahead = -(dx * out.x + dz * out.z), across = (dx * right.x + dz * right.z) * side;
    return ahead > -6 && ahead < clear && across > -5.5 - ahead * 0.05 && across < 8 + Math.min(ahead, 80) * 0.22;
  };

  const allowed = (rule, x, z) => {
    const d = island.inland(x, z);
    if (d < rule.inland[0] || d > rule.inland[1]) return 0;
    let chance = rule.chance;
    if (several && !(chance *= areas.weigh(x, z)[rule.zone])) return 0;
    if (rule.clump) { const { rare = 0 } = rule; chance *= smooth(rare - 0.15, rare + 0.4, island.patchNoise(x / rule.clump + (rule.with ?? rule.id) % 97, z / rule.clump)); }
    if (rule.pond) {
      const p = island.pondEdge(x, z);
      chance *= smooth(rule.pond[0], rule.pond[0] + 0.5, p) * (1 - smooth(rule.pond[1] - 1, rule.pond[1], p));
    } else if (island.pondEdge(x, z) < (rule.solid ? 2.5 : 1)) return 0;
    if (rule.tide) { const t = island.tideEdge(x, z); return t < rule.tide[0] || t > rule.tide[1] ? 0 : chance; } // in the pools of the tide
    if (rule.shelf) { if (island.tideEdge(x, z) < 1.1) return 0; chance *= smooth(0.3, 0.7, island.shelfAt(x, z, d)); } else if (rule.shelf === false && island.onRock(x, z, d)) return 0;
    if (!rule.path && island.pathGap(x, z) < (rule.pathGap ?? 1.4)) return 0;
    if (Math.max(Math.abs(temple.local(x, z).u), Math.abs(temple.local(x, z).v)) < temple.foot + (rule.templeGap ?? 2)) return 0;
    { const { u, v } = temple.local(x, z), ahead = v - temple.porch.out; if (!rule.path && ahead > -1 && ahead < 8 && Math.abs(u) < 2.1 + ahead * 0.1) return 0; } // nothing hides what is carved in the door
    if (rule.tall && inView(x, z)) return 0;
    const { grow } = areas.list[rule.zone].ground;
    if (grow) { if (!(chance = grow(rule, x, z, chance))) return 0; } else if (areas.wet(x, z) < (rule.solid ? 1.4 : 0.35)) return 0; // no other zone's plants in a stream
    for (const totem of totems) if (totem.clear(x, z, rule)) return 0;
    if (rule.level) { const y = island.height(x, z); for (let i = 0; i < 6; i++) if (Math.abs(island.height(x + 1.4 * Math.cos(i * 1.05), z + 1.4 * Math.sin(i * 1.05)) - y) > rule.level) return 0; } // so that all its fruit is within reach
    if (rule.hides && island.toPond(x, z) < 0) return 0;
    if (rule.cliff !== undefined) chance *= rule.cliff ? smooth(0.3, 0.7, island.cliffAt(x, z)) : 1 - smooth(0.2, 0.5, island.cliffAt(x, z));
    return chance;
  };

  const make = (rule, h, x, z, given = {}) => {
    const r = (shift) => ((hash(h, shift) & 0xffff) / 0xffff);
    const size = given.size ?? sizeOf(rule, h);
    // tint: how much more light falls on a small plant here than on others.
    const { tint } = areas.list[rule.zone].ground, light = (r(3) - 0.5) * 2 * (rule.vary ?? 0.08) + (tint ? tint(rule, x, z) : 0), warm = (r(4) - 0.5) * (rule.vary ?? 0.08);
    const variant = given.variant ?? hash(h, 5) % (rule.variants ?? 1), yaw = given.yaw ?? (rule.facing === 'sun' ? -Math.atan2(sun.z, sun.x) : r(2) * Math.PI * 2), c = Math.cos(yaw), s = Math.sin(yaw);
    return {
      kind: rule.kind, variant, rule, posts: rule.posts?.[variant].map(([a, b, wide]) => ({ x: x + (c * a + s * b) * size, z: z + (c * b - s * a) * size, wide: wide * size })),
      x, z, y: given.y ?? (rule.tide ? TIDE : rule.floats ? areas.list[rule.zone].ground.afloat?.() ?? island.poolAt(x, z).level : island.height(x, z)) - (rule.sink ?? 0) * size, yaw, size,
      tint: [1 + light + warm, 1 + light, 1 + light - warm], twin: rule.twin ? areas.list[rule.zone].ground.mirrors?.(x, z, rule.twin) : undefined, // how high the still water is that shows it upside down
    };
  };

  // Each rule has a grid of its own. Where the plant of one grid point would stand, and whether one grows there.
  const spot = { h: 0, x: 0, z: 0 };
  const spotOf = (rule, i, j) => {
    const h = spot.h = hash(seed, rule.id, i, j), s = rule.spacing;
    spot.x = (i + 0.15 + 0.7 * ((h & 0xffff) / 0xffff)) * s; spot.z = (j + 0.15 + 0.7 * ((h >>> 16) / 0xffff)) * s;
    return spot;
  };
  // The dice come first: looking at the place only ever lowers the chance, or raises it to rule.banks beside a stream.
  const grows = (rule, { h, x, z }) => { const dice = (hash(h, 9) & 0xffff) / 0xffff; return dice < Math.max(rule.chance, rule.banks ?? 0) && dice < allowed(rule, x, z); };
  // What bears food keeps clear of everything solid, as wide as that is painted (rule.wide, at size 1): no pod inside the roots of
  // a giant. If its place is taken it stands somewhere else in its own square of the grid, so there is as much food as the odds say.
  const wide = rules.filter((rule) => rule.wide), sizeOf = (rule, h) => mix(rule.size[0], rule.size[1], (hash(h, 1) & 0xffff) / 0xffff), bearsAt = (rule, h) => rule.food && (rule.bears === undefined || (hash(h, 13) & 0xffff) / 0xffff < rule.bears);
  const crowded = (rule, h, x, z, moved) => {
    const own = rule.wide * sizeOf(rule, h), rank = rules.indexOf(rule);
    for (const one of placed) if (one.rule.wide && Math.hypot(one.x - x, one.z - z) < own + one.rule.wide * one.size) return true;
    for (const other of wide) {
      const food = other.food && rules.indexOf(other); if (food > rank) continue; // of two that bear food, the first rule goes first
      const s = other.spacing, far = own + other.wide * other.size[1];
      for (let i = Math.ceil((x - far) / s - 0.85); i <= (x + far) / s - 0.15; i++) for (let j = Math.ceil((z - far) / s - 0.85); j <= (z + far) / s - 0.15; j++) {
        const at = food < rank ? stands(other, i, j) : spotOf(other, i, j), gap = at ? Math.hypot(at.x - x, at.z - z) : far;
        if (gap < far && gap > 0 && (other !== rule || moved || at.h < h || !bearsAt(rule, at.h)) && gap < own + other.wide * sizeOf(other, at.h) && (food < rank || grows(other, at))) return true;
      }
    }
    return false;
  };
  const yields = (rule, h, x, z) => first.some((one) => Math.hypot(one.x - x, one.z - z) < one.rule.wide * one.size + rule.wide * sizeOf(rule, h));
  // Where the plant of a grid point really stands, or null.
  const found = new Map(), stands = (rule, i, j) => {
    const { h, x, z } = spotOf(rule, i, j); if (!bearsAt(rule, h)) return grows(rule, spot) && !yields(rule, h, x, z) ? { h, x, z } : null;
    let mine = found.get(rule); if (!mine) found.set(rule, mine = new Map());
    const key = i * 65536 + j; let at = mine.get(key); if (at !== undefined) return at;
    at = grows(rule, spot) ? { h, x, z } : null;
    for (let n = 0; at && crowded(rule, h, at.x, at.z, n > 0); n++) {
      do { n++; const w = hash(h, 20 + n); at = { h, x: (i + 0.3 + 0.4 * (w & 0xffff) / 0xffff) * rule.spacing, z: (j + 0.3 + 0.4 * (w >>> 16) / 0xffff) * rule.spacing }; } while (n < 24 && !grows(rule, at)); // the middle of the square, so that two that moved don't meet
      if (n >= 24) at = null;
    }
    mine.set(key, at); return at;
  };
  // The ones a zone's file puts at a fixed place, but none on a trail.
  const placed = areas.list.flatMap(({ k, data, place, yaw }) => (data.placed ?? []).map((piece, n) => {
    const at = place(piece.ahead, piece.across), rule = rules.find((r) => r.zone === k && r.kind === piece.kind);
    return { ...make(rule, hash(seed, 77, n + k * 1000), at.x, at.z, { ...piece, yaw: piece.yaw === undefined ? undefined : yaw + piece.yaw * side }), n, ...(piece.bears === undefined ? {} : { bears: piece.bears }) };
  }).filter((plant) => !plant.rule.solid || island.pathGap(plant.x, plant.z, 0.1) > plant.rule.solid * plant.size + 0.8));
  // And those that belong to the shape of its land, such as stepping stones.
  for (const { k, ground } of areas.list) for (const [n, piece] of (ground.placed?.(island) ?? []).entries()) {
    const one = make(rules.find((r) => r.zone === k && r.kind === piece.kind), hash(seed, 79, n + k * 1000), piece.x, piece.z, piece), parts = one.posts ?? (one.rule.solid ? [{ x: one.x, z: one.z, wide: one.rule.solid * one.size }] : []);
    if (parts.every((part) => island.pathGap(part.x, part.z) > part.wide + 0.8)) placed.push({ ...one, n: 1000 + n });
  }
  const first = placed.filter(({ rule, bears }) => rule.food && bears !== false); // they can't move, so whatever else is solid keeps clear of them

  // The plants in squares of 16 m, for the rules that pass a test. Lists are kept for a while. Whoever asks for something solid
  // or for shade looks at the big ones, and never has to work out a thousand tufts of grass.
  const part = (test) => {
    const mine = rules.filter(test), cells = new Map(), set = placed.filter(({ rule }) => test(rule));
    return (cx, cz) => {
      const key = cx * 65536 + cz, known = cells.get(key);
      if (known) return known;
      /** @type {any[]} */ const list = [];
      const x0 = cx * PLANT_CELL, z0 = cz * PLANT_CELL, x1 = x0 + PLANT_CELL, z1 = z0 + PLANT_CELL;
      const here = areas.list.map(({ k }) => areas.touches(k, x0, z0, PLANT_CELL));
      for (const rule of mine) {
        if (!here[rule.zone]) continue;
        const s = rule.spacing;
        for (let i = Math.floor(x0 / s) - 1; i <= x1 / s; i++) for (let j = Math.floor(z0 / s) - 1; j <= z1 / s; j++) {
          if (!rule.food) { const { h, x, z } = spotOf(rule, i, j); if (x >= x0 && x < x1 && z >= z0 && z < z1 && grows(rule, spot) && !(rule.wide && yields(rule, h, x, z))) list.push(make(rule, h, x, z)); continue; }
          const one = stands(rule, i, j); if (one && one.x >= x0 && one.x < x1 && one.z >= z0 && one.z < z1) list.push(make(rule, one.h, one.x, one.z));
        }
      }
      for (const plant of set) if (plant.x >= x0 && plant.x < x1 && plant.z >= z0 && plant.z < z1) list.push(plant);
      if (cells.size > 900) cells.clear();
      cells.set(key, list);
      return list;
    };
  };
  const tallIn = part((rule) => rule.tall), lowIn = part((rule) => !rule.tall && !rule.near), smallIn = part((rule) => !rule.tall && rule.near), bigIn = part((rule) => rule.tall || !rule.near), plantsIn = (cx, cz) => [...bigIn(cx, cz), ...smallIn(cx, cz)];

  // Every plant that bears food, on the whole island, worked out once. Each has an id that lasts as long as the seed does,
  // and fruits: where each one hangs. foods is data/foods.json. On a rule that `bears` only a share of its plants do, and
  // their fruit hangs high up in the crown, out of reach: high is true.
  /** @type {any[] | null} */ let bearing = null;
  const foodPlants = (foods) => {
    if (bearing) return bearing;
    bearing = [];
    const bear = (plant, of, id, h) => {
      const { bears } = plant.rule, high = bears !== undefined;
      if (high && !(plant.bears ?? (hash(h, 13) & 0xffff) / 0xffff < bears)) return;
      const { grows } = foods[of], [cx, cy, cz] = high ? trunkOf(plant.variant)(1) : [0, 0, 0], c = Math.cos(plant.yaw), s = Math.sin(plant.yaw), k = plant.size;
      const [sx, , sz] = high ? trunkOf(plant.variant)(0.16) : [0, 0, 0]; // the trunk leans: where it is as high as your eyes
      bearing.push({ id, of, high, stem: { x: plant.x + (c * sx + s * sz) * k, z: plant.z + (c * sz - s * sx) * k }, x: plant.x, y: plant.y, z: plant.z, yaw: plant.yaw, size: k, fruits: (high ? grows.high : grows).at.map(([x, y, z]) => ({ x: plant.x + (c * (x + cx) + s * (z + cz)) * k, y: plant.y + (y + cy) * k, z: plant.z + (c * (z + cz) - s * (x + cx)) * k })) });
    };
    for (const rule of rules) {
      if (!foods[rule.food]) continue;
      // What grows on the shelves is only looked for there, or this would take most of the start.
      const s = rule.spacing, places = rule.shelf || rule.tide ? island.shelves.map(({ x, z }) => [x, z, 26]) : [[0, 0, island.half * 1.2]], done = new Set();
      for (const [cx, cz, far] of places) for (let i = Math.floor((cx - far) / s); i <= (cx + far) / s; i++) for (let j = Math.floor((cz - far) / s); j <= (cz + far) / s; j++) {
        if (done.has(i * 1e5 + j)) continue;
        done.add(i * 1e5 + j); const one = stands(rule, i, j); if (one) bear(make(rule, one.h, one.x, one.z), rule.food, `${rule.zone ? `${areas.list[rule.zone].id} ` : ''}${rule.kind}/${i},${j}`, one.h);
      }
      for (const plant of placed) if (plant.rule === rule) bear(plant, rule.food, `${rule.kind}/placed ${plant.n}`, hash(seed, 78, plant.n));
    }
    return bearing;
  };

  const near = (x, z, radius, visit, of = plantsIn) => {
    const c = PLANT_CELL;
    for (let i = Math.floor((x - radius) / c); i <= (x + radius) / c; i++) for (let j = Math.floor((z - radius) / c); j <= (z + radius) / c; j++) {
      for (const plant of of(i, j)) visit(plant);
    }
  };

  // The same for trunks and rocks alone. There are few of those, so this is quick enough to ask at every step.
  const solids = (x, z, radius, visit) => {
    const c = PLANT_CELL;
    for (let i = Math.floor((x - radius) / c); i <= (x + radius) / c; i++) for (let j = Math.floor((z - radius) / c); j <= (z + radius) / c; j++) {
      const list = bigIn(i, j);
      for (let k = 0; k < list.length; k++) { const one = list[k]; if (one.posts) for (const post of one.posts) visit(post, post.wide); else if (one.rule.solid) visit(one, one.rule.solid * one.size); }
    }
    for (const totem of totems) if (Math.abs(totem.x - x) < radius + 6 && Math.abs(totem.z - z) < radius + 6) for (const one of totem.solids) visit(one, one.wide);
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
    }, bigIn);
    for (const totem of totems) dark = Math.max(dark, totem.shade(x, z));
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

  return { island, inside, totems, palette, palettes, paletteAt, plantsIn, tallIn, lowIn, smallIn, foodPlants, near, solids, shade };
}
