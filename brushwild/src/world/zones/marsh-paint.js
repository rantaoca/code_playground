// What the marsh has besides ground and plants: its still water, the mist that lies on it, and the seeds that drift by. How the
// land is shaped is in marsh.js.
import { clamp, mix, mixColour, smooth } from '../../lib/math.js';
import { cellKeys, spread } from '../land.js';

export function paint(scene, zone) {
  const { island, palettes } = scene, c = palettes[zone.k], g = zone.ground, { layers } = zone.data, { level, spot, trod } = g, { fine, right, out } = island;
  // Squares that hold any water, or any marsh at all.
  const holds = (cell, test) => { const known = new Map(); return cellKeys(cell, (x, z) => { const key = `${x},${z}`; let yes = known.get(key); if (yes === undefined) { yes = false; for (let a = 0; a < 7 && !yes; a++) for (let b = 0; b < 7 && !yes; b++) yes = test(x + (a / 6 - 0.5) * cell, z + (b / 6 - 0.5) * cell, cell / 11); known.set(key, yes); } return yes; }); };
  const wet = (x, z, near) => spot(x, z).edge < near, inside = (x, z) => zone.share(x, z) > 0.6;

  // Still water. The shader mixes in the sky that it mirrors, more the flatter you look at it. These strokes give it depth, dark
  // banks and a few light lines. They lie across your view, so that the water reads as level.
  const water = {
    name: 'marsh water',
    tiers: layers.water.map((tier) => ({ ...tier, mirror: true, keys: holds(tier.cell, wet) })),
    paint(brush, tier, { i, j, x: ox, z: oz }) {
      const { cell, stroke: size, cover, part } = layers.water[tier], wide = size * 0.3, { random } = brush;
      spread(brush, cell, Math.round(cover * cell * cell / (size * wide)), (px, pz) => {
        const x = i * cell + px, z = j * cell + pz, { edge } = spot(x, z), rim = part === 'rim'; if (edge > (rim ? 0.1 : 0.22)) return;
        const bank = trod(x, z), lean = random.bell() * 0.14, lie = [right.x + lean * right.z, 0, right.z - lean * right.x, 0, 1, 0]; if (bank > 0.45) return;
        const room = Math.min(1, (0.55 - edge * 1.7) / size) * (1 - 0.6 * bank); if (!rim && room < 0.2 && size > 5) return;
        const deep = smooth(0.2, 4, -edge), drift = fine(x * 0.12, z * 0.3);
        if (part === 'wash') {
          let tone = mixColour(c.waterBank, mixColour(c.water, c.waterDeep, clamp(0.3 + deep * 0.55 + drift * 0.4)), smooth(0, 1.6, -edge));
          if (random() < 0.16) tone = mixColour(tone, c.waterViolet, 0.5);
          brush.colour(tone).shift(random.bell() * 0.02).stroke(x - ox, 0, z - oz, ...lie, size * room * (0.85 + 0.4 * random()), wide * Math.sqrt(room), 1.8);
        } else if (part === 'light') {
          brush.colour(1 - smooth(0.2, 1.5, -edge) > random() ? mixColour(c.waterBank, c.waterDeep, random() * 0.6) : mixColour(c.waterSky, random() < 0.4 ? c.waterViolet : c.water, 0.25 + 0.5 * random())).shift(random.bell() * 0.02);
          brush.stroke(x - ox, 0.006, z - oz, ...lie, size * (0.7 + 0.6 * random()), wide * (0.35 + 0.5 * random()), 0.6);
        } else if (edge > -1.5) { // a thin light line where the water meets mud, and weed that gathers there
          const weed = fine(x * 0.5, z * 0.5) > 0.1; if (!weed && random() < 0.5) return;
          brush.colour(weed ? mixColour(c.weed, c.oliveDeep, random() * 0.6) : c.waterSky).shift(random.bell() * 0.03);
          if (weed) brush.dab(x - ox, 0.012, z - oz, 0, 1, 0, 0.09 + 0.12 * random(), 1.4, 1.4); else brush.stroke(x - ox, 0.01, z - oz, ...lie, size, 0.035, 1);
        }
      });
      return { x: ox, y: level, z: oz };
    },
  };

  // Mist lies on water and mud in low, flat wisps that wander along slowly. Close to you there is none, so it never hides a way.
  const { mist: M, seeds: S } = layers;
  const mist = {
    name: 'marsh mist',
    tiers: [{ ...M, perStroke: 2, keys: cellKeys(M.cell, inside) }],
    paint(brush, tier, { i, j, x: ox, z: oz }) {
      const { random } = brush;
      spread(brush, M.cell, M.count, (px, pz, k) => {
        const x = i * M.cell + px, z = j * M.cell + pz, { edge, mud } = spot(x, z), floor = k % 5 < 3 ? 0 : 1; if (edge > 90 || random() > 0.25 + 0.75 * Math.max(mud, edge < 1 ? 1 : 0)) return;
        const long = mix(M.size[0], M.size[1], random()), lean = random.bell() * 0.3;
        brush.colour(mixColour(random() < 0.3 ? c.mistGold : c.mist, c.mistCool, random() * 0.6)).shift(random.bell() * 0.015).stroke(x - ox, M.high[floor] + random.bell() * 0.12, z - oz, right.x + out.x * lean, 0, right.z + out.z * lean, out.x, 0.12, out.z, long, M.thick[floor] * (0.8 + 0.5 * random()), M.alpha[floor]);
      });
      return { x: ox, y: level, z: oz, flow: { way: [right.x * M.drift, 0.25, right.z * M.drift], speed: M.speed } };
    },
  };
  // Seeds of the reeds, on air you can't feel.
  const seeds = {
    name: 'marsh seeds',
    tiers: [{ ...S, perStroke: 1, keys: cellKeys(S.cell, inside) }],
    paint(brush, tier, { i, j, x: ox, z: oz }) {
      const { random } = brush;
      for (let k = 0; k < S.count; k++) brush.colour(c.seed).dab((random() - 0.5) * S.cell, 0.6 + S.tall * random(), (random() - 0.5) * S.cell, 0, 0.3, 1, 0.035 + 0.03 * random(), 1.3, 1.3);
      return { x: ox, y: level, z: oz, flow: { way: [right.x * 2.4, 0.7, right.z * 2.4], speed: S.speed } };
    },
  };
  return [water, mist, seeds];
}
