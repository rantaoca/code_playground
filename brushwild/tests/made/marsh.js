// A made-up zone, written by following only "How to add a zone" in AGENTS.md. The game never loads it: tests/zones.test.mjs does.
import { mix, mixColour, smooth } from '../../src/lib/math.js';
import { cellKeys } from '../../src/world/land.js';
import { blades, C } from '../../src/world/plants.js';

const WIDE = 1.6; // half of the stream

// A stream runs down from the temple through the middle of the zone.
const streamAt = (zone, x, z) => { const { x: cx, z: cz } = zone.centre, r = Math.hypot(cx, cz); return Math.abs((x * cz - z * cx) / r + Math.sin((x * cx + z * cz) / r * 0.12) * 4); };

export default {
  ground: ({ zone }) => ({
    // Flat, wet land, with the stream cut into it.
    height: (x, z, y) => mix(y * 0.7 - 0.7, y * 0.7, smooth(WIDE * 0.5, WIDE * 2, streamAt(zone, x, z))),
    water: (x, z) => (streamAt(zone, x, z) < WIDE ? 1.2 : -100),
    slow: (x, z) => 0.7 + 0.3 * smooth(WIDE, WIDE * 3, streamAt(zone, x, z)), // mud along it
  }),
  plants: {
    cane(random, layer, variant) {
      blades(layer(5, { reach: 1e4, sway: 0.05 }), random, 5, 2.6, 0.16, 0.2, C.leafDeep, variant ? C.leafSun : C.leaf, 0.3);
      blades(layer(3, { reach: 20, sway: 0.05 }), random, 14, 2.7, 0.05, 0.3, C.leafMid, C.straw, 0.35);
    },
  },
  // Steam over the zone: slow, pale strokes that rise.
  paint: (scene, zone) => [{
    name: 'steam',
    tiers: [{ reach: 60, perStroke: 4, bias: -0.5, keys: cellKeys(12, (x, z) => scene.island.zones.weigh(x, z)[zone.k] > 0.8) }],
    paint(brush, _tier, { x, z }) {
      const y = scene.island.height(x, z), { random } = brush, pale = mixColour(zone.k ? scene.palettes[zone.k].foam : [1, 1, 1], [0.8, 0.85, 0.8], 0.3);
      for (let i = 0; i < 10; i++) brush.colour(pale).stroke((random() - 0.5) * 12, 1.4 + random(), (random() - 0.5) * 12, random.bell(), 0.3, random.bell(), 0.3, 0, 1, 3, 1.1, 0.22);
      return { x, y, z, flow: { way: [0.8, 2.4, 0.3], speed: 0.05 } };
    },
  }],
  // Two posts beside the totem.
  gate: {
    feet: [{ across: -2.4, ahead: 0.4, wide: 0.4 }, { across: 2.4, ahead: 0.4, wide: 0.4 }],
    shade(under, { legs }) { for (const leg of legs) under(leg, 1, 0.5); },
    paint({ brush, totem, coarse, dir, c }) {
      for (const leg of totem.legs) for (let i = 0; i < (coarse ? 3 : 9); i++) {
        const X = leg.x - totem.x, Z = leg.z - totem.z, a = i / 9 * 6.28, n = dir(Math.cos(a), 0, Math.sin(a));
        brush.colour(mixColour(c.earthShade, c.shadow, i % 3 / 4)).stroke(X + n[0] * 0.3, leg.y - totem.y + 1.6, Z + n[2] * 0.3, 0, 1, 0, ...n, 3.4, 0.3, 1.4);
      }
    },
  },
};
