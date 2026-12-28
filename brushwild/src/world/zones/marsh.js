// The marsh: wide, flat and still, with one water level. Firm golden ground, slow violet mud, and pools that show the sky. Pale trees
// stand on arching roots, and trails lead under them and over low banks through the water. The totem stands in a round pool of its
// own, under a dead giant that its roots still hold up.
// Every number that can be tuned is in data/zones/marsh.json, under "shape". How its plants look is in marsh-plants.js, what else is
// painted there in marsh-paint.js.
import { clamp, mix, mixColour, smooth } from '../../lib/math.js';
import { hash, noise } from '../../lib/random.js';
import { makeGrid } from '../island.js';

// The feet of the trees: the angle of each root. A trail runs through between them, along angle 0 and half a turn from it.
export const STILTS = [{ high: 3.5, far: 4.5, roots: [0.86, 1.62, 2.34, 3.98, 4.74, 5.5] }, { high: 4.1, far: 4.9, roots: [0.8, 1.5, 2.22, 4.1, 5.42] }, { high: 3.1, far: 4.2, roots: [0.92, 1.9, 4.06, 4.7, 5.36] }];
// The same for the giant over the totem, at size 1. The gap at 0 is the way in.
export const GIANT = { high: 8.6, far: 17.4, roots: [0.66, 1.34, 1.98, 2.72, 3.5, 4.2, 4.86, 5.6] };

function ground({ land, zone }) {
  const { seed, fine, temple, pathGap } = land, { shape } = zone.data, { level, firm, pool: P, mere: M, soft, reeds: beds } = shape;
  const broad = noise(hash(seed, 81)), edges = noise(hash(seed, 82)), growth = noise(hash(seed, 83)), lakes = noise(hash(seed, 84)), ridges = noise(hash(seed, 89)), dice = (n, k) => (hash(n, k) & 0xffff) / 0xffff;
  const totem = land.totemAt(zone.data.totem);

  // Quick answer for everywhere else on the island.
  const far = Math.hypot(zone.centre.x, zone.centre.z), mid = { x: zone.centre.x / far, z: zone.centre.z / far }, most = Math.cos(zone.data.place.wide / 2 + 0.16);
  const away = (x, z) => { const r = Math.sqrt(x * x + z * z); return r < temple.foot + 14 || x * mid.x + z * mid.z < r * most; };

  // Pools stand on a loose grid, one to a square, and run into each other where the lakes are. What dives into one must be able to
  // come up in another, so a lonely one is left out.
  const could = new Map(), pools = new Map(), E = P.every, keyOf = (i, j) => (i + 512) * 1024 + j + 512;
  const tryPool = (i, j) => {
    const key = keyOf(i, j); let pool = could.get(key); if (pool !== undefined) return pool;
    const h = hash(seed, 85, i, j), x = (i + 0.12 + 0.76 * dice(h, 1)) * E, z = (j + 0.12 + 0.76 * dice(h, 2)) * E, lake = smooth(P.lakes[0], P.lakes[1], lakes(x * 0.0105, z * 0.0105)), radius = mix(P.size[0], P.size[1], dice(h, 3)) + P.wide * lake;
    pool = null;
    if (dice(h, 4) < P.chance + lake && !away(x, z) && Math.hypot(x - totem.x, z - totem.z) > M.radius + radius + 5) {
      let inside = true; for (let k = 0; inside && k < 8; k++) inside = zone.share(x + Math.cos(k * 0.785) * (radius + 5), z + Math.sin(k * 0.785) * (radius + 5)) > 0.96;
      if (inside) pool = { x, z, radius, key: `${i},${j}`, n: h };
    }
    could.set(key, pool); return pool;
  };
  const gapTo = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) - a.radius - b.radius, mere = { x: totem.x, z: totem.z, radius: M.radius, key: 'mere', n: hash(seed, 86) };
  const poolIn = (i, j) => {
    const key = keyOf(i, j); let pool = pools.get(key); if (pool !== undefined) return pool;
    pool = tryPool(i, j);
    if (pool) {
      let near = gapTo(pool, mere) < P.next;
      for (let a = -2; a <= 2 && !near; a++) for (let b = -2; b <= 2 && !near; b++) { const other = a || b ? tryPool(i + a, j + b) : null; near = Boolean(other) && gapTo(pool, other) < P.next; }
      if (!near) pool = null;
    }
    pools.set(key, pool); return pool;
  };
  // Every pool within so many metres, for what dives.
  const poolsNear = (x, z, reach) => {
    const list = Math.hypot(x - mere.x, z - mere.z) - mere.radius < reach ? [mere] : [], n = Math.ceil((reach + P.size[1] + P.wide) / E) + 1, ci = Math.floor(x / E), cj = Math.floor(z / E);
    for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++) { const pool = poolIn(i, j); if (pool && Math.hypot(x - pool.x, z - pool.z) - pool.radius < reach) list.push(pool); }
    return list;
  };

  // The shape of one spot, before anyone walked there: metres to the edge of the nearest water (negative inside), which pool that is,
  // and how muddy it is. The last one is kept, since whoever paints asks several times. Winding ridges stay firm between the pools,
  // so that there is a dry way almost everywhere, if you look for it.
  const NONE = { x: 1e9, z: 1e9, edge: 99, home: 1e9, mud: 0, pool: null }, now = { ...NONE };
  const spot = (x, z) => {
    if (now.x === x && now.z === z) return now;
    if (away(x, z)) return NONE;
    now.x = x; now.z = z;
    const wave = 1 + P.wobble * edges(x * 0.12, z * 0.12) + 0.05 * edges(x * 0.4, z * 0.4), ci = Math.floor(x / E), cj = Math.floor(z / E), home = now.home = Math.hypot(x - totem.x, z - totem.z);
    let edge = 99, pool = null;
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) { const p = poolIn(i, j); if (!p) continue; const d = Math.hypot(x - p.x, z - p.z) - p.radius * wave; if (d < edge) { edge = d; pool = p; } }
    if (home < M.radius + 14) { const d = Math.max(home - M.radius * (0.5 + 0.5 * wave), M.island * (0.6 + 0.4 * wave) - home); if (d < edge) { edge = d; pool = mere; } }
    const speck = fine(x * 0.35, z * 0.35), lie = broad(x * 0.026, z * 0.026) + 0.15 * fine(x * 0.17, z * 0.17);
    let mud = Math.max(smooth(soft.at[0], soft.at[1], lie), 1 - smooth(soft.ring[0], soft.ring[1], edge + speck));
    if (mud > 0) mud *= smooth(soft.ridge[0], soft.ridge[1], Math.abs(ridges(x * soft.ridge[2], z * soft.ridge[2])) + 0.02 * speck + 0.12 * (1 - smooth(0.2, 1.4, edge)));
    if (home < M.radius - 2) mud = 1 - smooth(0.1, 0.9, edge); // the island in the round pool is firm almost to the water
    now.edge = edge; now.pool = pool; now.mud = mud;
    return now;
  };

  // How far a trail is. It stays firm all the way, and runs on a low bank where it crosses water.
  const path = { x: 1e9, z: 1e9, gap: 9, laid: 0 };
  const gapAt = (x, z) => { if (path.x !== x || path.z !== z || path.laid !== land.trails.length) { path.x = x; path.z = z; path.laid = land.trails.length; path.gap = Math.min(9, pathGap(x, z)); } return path.gap; };
  const trod = (x, z) => 1 - smooth(shape.path[0], shape.path[1], gapAt(x, z) + 0.3 * fine(x * 0.5, z * 0.5));
  const muddy = (x, z) => { const { mud } = spot(x, z); return mud > 0 ? mud * (1 - trod(x, z)) : 0; };

  const mire = (x, z) => { const m = muddy(x, z); return m > 0 ? m * smooth(-2.2, -0.6, spot(x, z).edge) : 0; };

  const height = (x, z) => {
    const { mud, home } = spot(x, z), high = home < M.radius ? level + firm.high : level + firm.high + firm.swell * fine(x * 0.1, z * 0.1) + firm.knolls * smooth(0.12, 0.6, broad(x * 0.04 + 9, z * 0.04));
    return mix(high, level + soft.high + 0.05 * fine(x * 0.3, z * 0.3), mud);
  };
  const beyond = {
    height(x, z, y) {
      const { edge } = spot(x, z); if (edge > 7) return y;
      const share = zone.share(x, z), bank = trod(x, z);
      if (edge < 0.6) y = mix(y, level - P.deep, smooth(0.6, -P.bank, edge) * share);
      return bank > 0 && share > 0.3 ? mix(y, Math.max(y, level + shape.path[2]), bank) : y;
    },
    water: (x, z) => { const { edge } = spot(x, z); return edge < 0.7 ? level : -100; },
    // On the bank of a trail the water is as far as the bank is wide.
    wet: (x, z) => { const { edge } = spot(x, z); return edge < 1.5 && gapAt(x, z) < 3 ? Math.max(edge, shape.path[1] - 0.35 - gapAt(x, z)) : edge; },
    nearest(x, z) { const { pool } = spot(x, z); if (pool) return pool; let best = mere, least = 1e9; for (const one of poolsNear(x, z, 90)) { const d = gapTo(one, { x, z, radius: 0 }); if (d < least) { least = d; best = one; } } return best; },
  };

  // Reeds as tall as you and taller stand in beds, thick by the water and on firm ground. Open mudflats stay bare.
  const bed = (x, z) => { const { mud, edge, home } = spot(x, z); return home < M.radius + 9 ? 0 : smooth(beds.at[0], beds.at[1], growth(x * 0.03, z * 0.03) + 0.1 * fine(x * 0.3, z * 0.3)) * (1 - 0.94 * smooth(0.3, 0.7, mud) * smooth(1.8, 3.6, edge)); };
  const hidden = (x, z) => { const { edge } = spot(x, z); return edge > 0.3 && edge < 90 ? smooth(0.35, 0.75, bed(x, z)) * smooth(1.6, 2.8, gapAt(x, z)) : 0; };

  const grow = (rule, x, z, chance) => {
    const { edge, home, mud } = spot(x, z), { on, by } = rule, soiled = muddy(x, z);
    if (home < M.radius + (rule.clear ?? 1.2)) { if (!rule.mere || home < M.island + 0.6) return 0; chance *= rule.mere; } // little grows around the totem
    if (by) { if (edge < by[0] || edge > by[1] || beyond.wet(x, z) > by[1]) return 0; chance *= smooth(by[0], by[0] + 0.6, edge) * (1 - smooth(by[1] - 0.8, by[1], edge)); } else if (edge < (rule.wet ?? 0.5)) return 0;
    if (on === 'firm') chance *= 1 - smooth(0.25, 0.6, soiled); else if (on === 'mud') chance *= smooth(0.4, 0.8, soiled) * mud;
    if (rule.bed) chance *= rule.bed > 0 ? smooth(0.2, 0.6, bed(x, z)) : 1 - smooth(0.05, 0.4, bed(x, z));
    if (!rule.path && stilts().at(x, z).some((one) => Math.hypot(one.x - x, one.z - z) < (rule.solid ? 6.5 : 0) * one.size)) return 0;
    return chance;
  };

  // The trees on stilts: some stand right over a trail, so that you walk under them, the others wherever there is room.
  /** @type {any} */ let standing = null;
  const stilts = () => {
    if (standing) return standing;
    const list = [], T = shape.trees, over = (x, z, size, variant, yaw) => STILTS[variant].roots.map((w) => ({ x: x + Math.cos(yaw + w) * STILTS[variant].far * size, z: z + Math.sin(yaw + w) * STILTS[variant].far * size }));
    const room = (x, z, size, apart) => { const { home } = spot(x, z); return !away(x, z) && home > M.radius + 9 * size && Math.hypot(x, z) > temple.foot + 26 && [0, 2.1, 4.2].every((w) => zone.share(x + Math.cos(w) * 8, z + Math.sin(w) * 8) > 0.93) && list.every((one) => Math.hypot(one.x - x, one.z - z) > apart); };
    const wide = 0.42, stands = (feet) => feet.every(({ x, z }) => gapAt(x, z) > wide + 1.5);
    for (const [t, trail] of land.trails.entries()) {
      let since = T.trail * 0.55;
      for (let i = 2; i < trail.length - 2; i++) {
        since += Math.hypot(trail[i].x - trail[i - 1].x, trail[i].z - trail[i - 1].z); if (since < T.trail) continue;
        const { x, z } = trail[i], h = hash(seed, 87, t, i), size = mix(1, 1.18, dice(h, 1)), variant = h % 2, yaw = Math.atan2(trail[i + 2].z - trail[i - 2].z, trail[i + 2].x - trail[i - 2].x) + (dice(h, 2) < 0.5 ? Math.PI : 0), feet = over(x, z, size, variant, yaw);
        if (room(x, z, size, 17) && stands(feet)) { list.push({ x, z, size, variant, yaw, feet }); since = 0; }
      }
    }
    const n = Math.ceil(land.half / T.every);
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      const h = hash(seed, 88, i, j), x = (i + 0.2 + 0.6 * dice(h, 1)) * T.every, z = (j + 0.2 + 0.6 * dice(h, 2)) * T.every; if (dice(h, 3) > T.chance || away(x, z)) continue;
      const size = mix(T.size[0], T.size[1], dice(h, 4)), variant = h % 3, yaw = dice(h, 5) * 6.283, feet = over(x, z, size, variant, yaw);
      if (spot(x, z).edge > -4 && gapAt(x, z) > 8 && room(x, z, size, 15) && stands(feet)) list.push({ x, z, size, variant, yaw, feet });
    }
    standing = makeGrid(24); standing.list = list; for (const one of list) standing.add(one, one.x, one.z, 7 * one.size);
    return standing;
  };

  // Good places to live: pools with others close by. The first is on the way to the totem, the next three are the nearest ones to the
  // temple's door, where the toads' meat goes, and the rest lie far from each other.
  let dens = null;
  const den = (n) => {
    if (!dens) {
      const all = [], m = Math.ceil(land.half / E);
      for (let i = -m; i <= m; i++) for (let j = -m; j <= m; j++) { const at = poolIn(i, j); if (at && at.radius > 6 && Math.hypot(at.x, at.z) > temple.foot + 34 && poolsNear(at.x, at.z, 26).length > 2) all.push({ at, far: Math.hypot(at.x - totem.x, at.z - totem.z) }); }
      all.sort((a, b) => Math.abs(a.far - 44) - Math.abs(b.far - 44)); dens = all.splice(0, 1).map(({ at }) => at);
      const apart = (at) => Math.min(...dens.map((one) => Math.hypot(one.x - at.x, one.z - at.z)));
      const fromDoor = ({ at }) => Math.hypot(at.x - temple.front.x * temple.foot, at.z - temple.front.z * temple.foot), near = [...all].sort((a, b) => fromDoor(a) - fromDoor(b));
      for (const one of near) if (dens.length < 4 && apart(one.at) > 34) { dens.push(one.at); all.splice(all.indexOf(one), 1); }
      while (all.length && dens.length < 12) { all.sort((a, b) => apart(b.at) - apart(a.at)); dens.push(all.shift().at); }
    }
    return dens[n % Math.max(1, dens.length)] ?? mere;
  };

  // Pools run into each other, so the edge of one may lie in the middle of the next. This asks for land close by.
  const shore = (x, z) => { for (let w = 0; w < 12; w++) if (spot(x + Math.cos(w * 0.5236) * 6.5, z + Math.sin(w * 0.5236) * 6.5).edge > 0.4) return true; return false; };
  // Where something can dive in or come up, between so many metres from a place: at most one spot in each pool, deep enough, the
  // nearest first. key tells the pools apart.
  const dives = (x, z, near, far) => {
    const list = [];
    for (const pool of poolsNear(x, z, far)) {
      const from = Math.atan2(z - pool.z, x - pool.x); let best = null, least = far;
      for (const turn of [0, 0.5, -0.5, 1.1, -1.1, 2, -2, Math.PI]) for (let r = pool.radius + 1; r > (pool.key === 'mere' ? M.island + 1.5 : 0); r -= 0.7) {
        const px = pool.x + Math.cos(from + turn) * r, pz = pool.z + Math.sin(from + turn) * r, d = Math.hypot(px - x, pz - z), { edge } = spot(px, pz); if (d < near || d >= least || edge > -2.4 || edge < -5 || spot(px, pz).pool !== pool || gapAt(px, pz) < 3.2 || !shore(px, pz)) continue; // in the middle of a lake you couldn't get near it
        best = { x: px, z: pz, key: pool.key }; least = d; break;
      }
      if (best) list.push({ ...best, far: least });
    }
    return list.sort((a, b) => a.far - b.far);
  };

  // The way in to the totem: the giant stands so that the gap between its roots lies over the trail that leads there.
  let way = null;
  const door = () => {
    if (way !== null) return way;
    let least = 1e9; way = Math.atan2(land.start.z - totem.z, land.start.x - totem.x);
    for (const trail of land.trails) for (const p of trail) { const off = Math.abs(Math.hypot(p.x - totem.x, p.z - totem.z) - M.radius); if (off < least && off < 4) { least = off; way = Math.atan2(p.z - totem.z, p.x - totem.x); } }
    return way;
  };
  const placed = () => {
    const size = M.radius / 15, at = door();
    return [
      { kind: 'vault', x: totem.x, z: totem.z, y: level, size, variant: 0, yaw: -at },
      ...GIANT.roots.map((w, i) => ({ kind: 'rootfoot', x: totem.x + Math.cos(at + w) * GIANT.far * size, z: totem.z + Math.sin(at + w) * GIANT.far * size, size: 1.5, variant: i % 3, yaw: -at - w })),
      ...stilts().list.flatMap((one) => [{ kind: 'stilt', x: one.x, z: one.z, y: level, size: one.size, variant: one.variant, yaw: -one.yaw }, ...one.feet.map(({ x, z }, i) => ({ kind: 'rootfoot', x, z, size: 0.9, variant: i % 3, yaw: -one.yaw - STILTS[one.variant].roots[i] }))]),
    ];
  };

  // Ground: trodden straw along the trails, cushions of gold and olive grass where it is firm, and dark mud that shines where it is wet.
  const { right } = land;
  const soil = (brush, at, c) => {
    const { x, z, X, Y, Z, n, size, blades, light, dark, slope } = at, { random } = brush, { edge, home } = spot(x, z), speck = at.fine, gap = gapAt(x, z), bank = trod(x, z), under = edge < 0 ? edge + bank * 9 : edge;
    if (blades > 0.3 && home < M.radius + 2) return true;
    if (under < -0.5 - size * 0.1) { // the floor of a pool, flat and dark: it shows where the strokes of the water leave a gap
      if (!blades && size > 0.9) brush.colour(mixColour(mixColour(c.waterBank, c.waterDeep, clamp(0.35 - under * 0.25)), c.water, 0.2 * random())).stroke(X, Math.min(Y, level - 0.12), Z, right.x, 0, right.z, 0, 1, 0, Math.min(at.long * 1.2, -under * 2.2 + 0.6), at.width * 1.15, 1.6);
      return true;
    }
    // Near water a broad stroke gets shorter, so that it doesn't lie over it.
    const free = edge < 0 ? Math.max(0.3, shape.path[1] - gap) : Math.max(0.35, edge + 0.5), room = size > 1.2 ? clamp(free / (size * 0.5), 0.16, 1) : 1, long = at.long * room, width = at.width * Math.sqrt(room), face = size > 3 ? [0, 1, 0] : [n.x, n.y, n.z]; // broad washes lie level, or they stand up out of the banks
    const way = Math.max(at.paved, 1 - smooth(1.05, 1.8, gap + speck * 0.5)), wet = spot(x, z).mud * (1 - bank) + speck * 0.14 + random.bell() * 0.07;
    if (wet > 0.5 && way < 0.5) {
      if (blades) return true;
      const near = 1 - smooth(0.2, 3.2, edge + speck), mood = random(), lean = random.bell() * 0.25, tone = mixColour(mixColour(c.mud, c.mudWarm, clamp(0.5 + broad(x * 0.06, z * 0.06))), c.mudDeep, clamp(0.2 + speck * 0.5 + near * 0.4)), shine = mood < 0.13 + 0.1 * near;
      brush.colour(mixColour(shine ? mixColour(tone, c.mudShine, size > 1.5 ? 0.45 : 0.4) : mood > 0.92 ? mixColour(tone, c.mudDry, 0.5) : tone, c.shadow, dark * 0.45)).shift(random.bell() * 0.022, random.bell() * 0.01);
      if (size < 0.7 && mood > 0.84) { brush.colour(mixColour(c.mudDeep, c.mudShine, random() < 0.3 ? 0.7 : 0)).dab(X, Y + 0.012, Z, ...face, 0.05 + 0.07 * random(), 1.3); return true; } // holes and small stones near your feet
      brush.stroke(X, Y + (shine ? 0.01 : 0), Z, right.x + lean * right.z, 0, right.z - lean * right.x, ...face, long * (shine ? 0.95 : 1.25), width * (shine ? 0.7 : 1.15), 1.35, random.bell() * size * 0.1);
      return true;
    }
    if (way > random()) {
      if (blades) return true;
      const lie = random() < 0.7; let tone = mixColour(c.trod, c.trodSun, clamp(0.45 + speck * 0.8));
      if (random() < 0.18) tone = mixColour(tone, c.trodShade, 0.7); else if (random() < 0.12) tone = mixColour(tone, c.goldSun, 0.7);
      brush.colour(mixColour(tone, c.shadow, dark * 0.42)).shift(light * 0.4 + random.bell() * 0.025, random.bell() * 0.01).stroke(X, Y, Z, lie ? at.dx : -at.dz, 0, lie ? at.dz : at.dx, ...face, long * 0.9, width * 0.85, 1.35, random.bell() * size * 0.1);
      return true;
    }
    const lush = clamp(0.5 + broad(x * 0.09, z * 0.09) * 0.75 + speck * 0.4), mood = random();
    let tone = mixColour(mixColour(c.goldSun, c.gold, clamp(lush * 2)), c.olive, smooth(0.35, 0.75, lush));
    tone = mixColour(tone, c.oliveDeep, smooth(0.72, 1.05, lush) * 0.7);
    if (mood < 0.14) tone = mixColour(tone, c.trodSun, 0.6); else if (mood > 0.86) tone = mixColour(tone, c.oliveCool, 0.5); else if (mood > 0.76) tone = mixColour(tone, c.oliveSun, 0.6);
    brush.colour(mixColour(tone, c.shadowGreen, dark * 0.55)).shift(light * 0.5 + random.bell() * 0.04, random.bell() * 0.015);
    if (blades) { if (random() < 0.85 && slope < 0.3) brush.tuft(X, Y, Z, blades * (0.55 + 0.55 * random()), width, size * 0.5); } else brush.stroke(X, Y, Z, at.dx, 0, at.dz, ...face, long, width * 1.15, 1.35);
    return true;
  };

  return {
    height, beyond, grow, placed, soil, den, hidden, blocks: [],
    // Mud slows you. In water it no longer counts, since wading has a speed of its own.
    mud: mire, slow: (x, z) => mix(1, soft.slow, mire(x, z)),
    // For what is painted here, for its animals and for the tests.
    afloat: () => level, level, mirrors: (x, z, near) => (spot(x, z).edge < near ? level : undefined), totem, mere, spot, poolIn, poolsNear, dives, bed, trod, muddy, stilts, door, shape,
  };
}

const far = { stilt: { high: 10, wide: 6.4, stem: true }, vault: { high: 19, wide: 3, stem: true }, snag: { high: 5, wide: 1, stem: true } };
export default { ground, far, late: () => import('./marsh-late.js') };
