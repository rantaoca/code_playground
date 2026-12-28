// The zones: where each one lies, how they blend at a border, and the code of those that have some of their own.
// data/zones.json names them. The first runs all round the island and covers whatever no other zone does. How to add one is
// written in AGENTS.md. Pure maths without drawing, and like supply.js it may not import three.js.
import { smooth } from '../lib/math.js';

// A zone whose file says "code": true has a module, zones/<name>.js, for what data can't say. All parts of it are optional:
//   ground({ land, zone }) -> what its land is like. All of these are optional:
//     height(x, z, y)   the height it has where it would be y
//     water(x, z)       how high the water of its pools of mud and the like stands, or -100
//     slow(x, z)        how fast you walk there, 1 for as usual
//     beyond            { height(x, z, y), water(x, z), wet(x, z), nearest(x, z) }: streams, which also run on through other
//                       zones. wet says how many metres the nearest one is away, 99 for far. nearest is its middle there, as
//                       { x, z, radius }. Its water can be drunk.
//     grow(rule, x, z, chance) -> chance: where its plants grow, on top of what their rules say
//     soil(brush, at, c) -> true if it has painted this stroke of ground itself. at is described in land.js, c is its palette
//     gloom(x, z, clock)  0 to 1, how much mist and shade lies there, on top of the zone's air
//     mud(x, z)         0 to 1, how deep your feet sink in: how a step sounds and looks. slow() says what it does to your pace
//     hidden(x, z)      0 to 1, how well leaves hide you there
//     tint(rule, x, z)  how much lighter or darker than usual a plant is there, about -0.4 to 0.4
//     blocks            [{ x, z, radius }]: round places that trails go around, such as a wall of rock with its pool. Only there
//                       do animals look out for ground that is too steep
//     placed(island) -> [{ kind, x, z, y, size, yaw, variant }]: single plants, once ponds and trails are known
//   plants    { kind: function(random, layer, variant) }, like those in plants.js, which also has tools for them
//   far       { kind: { high, wide, stem, stone, share } }: how its tall plants look as a few strokes far away, see FAR in land.js
//   paint(scene, zone) -> [{ name, tiers, paint }]: other painted things, made like the sources in land.js. If paint() returns
//             a place with flow: { way: [x, y, z] in metres, speed: rounds a second }, its strokes travel, as in a waterfall,
//             in steam or in drifting ash
//   gate      what stands around its totem, like ARCH in totem.js
//   late      () => import('./<name>-late.js'): a module with its plants and paint(), which arrive only once you come near or the
//             first land is there. So a new zone doesn't make the start slower
const CODE = new Map();
// The first gets what the shape of the island hangs on, the second everything.
export const loadGround = (zones) => Promise.all(zones.filter(({ code }) => code === true).map(async ({ id }) => { if (!CODE.has(id)) { const { default: code } = await import(`./zones/${id}.js`); if (!CODE.has(id)) CODE.set(id, { .../** @type {any} */ (code) }); } return CODE.get(id); /* one object for good, also when it is asked for twice at once */ }));
export const loadCode = async (zones) => { for (const code of await loadGround(zones)) if (code.late) { const { plants, paint } = await code.late(); Object.assign(code, { plants, paint, late: null }); } };
const NONE = {};
const codeOf = ({ code, id }) => { if (code === true && !CODE.has(id)) throw new Error(`the code of zone ${id} isn't loaded, see loadGround()`); return (code === true ? CODE.get(id) : code) ?? NONE; }; // tests hand over the module itself

const GAP = 16; // metres around the temple that belong to the first zone, for the path and the door

// land: what island.js knows about the shape of the island. specs: the files of the zones, in their order.
export function makeZones(land, specs) {
  const { out, right, side, place, yaw, ashore, inland, patchNoise, temple } = land;
  const list = specs.map((data, k) => {
    // place(ahead, across): metres from where you wake for the first zone, and from its centre for the others, towards the temple.
    /** @type {any} */ const zone = { k, id: data.id ?? data.name.toLowerCase(), name: data.name, data, code: codeOf(data), yaw, centre: land.start, share: () => 1, place: (ahead, across) => place(ahead, across * side) };
    if (!k) return zone;
    const { around, wide, inland: from = 45, soft = 10 } = data.place, c = Math.cos(around), s = -side * Math.sin(around), mid = { x: out.x * c + right.x * s, z: out.z * c + right.z * s };
    const least = temple.foot + GAP, edge = ashore(mid.x, mid.z, from), far = (least + Math.hypot(edge.x, edge.z)) / 2;
    zone.centre = { x: mid.x * far, z: mid.z * far }; zone.yaw = Math.atan2(mid.x, mid.z);
    zone.place = (ahead, across) => ({ x: mid.x * (far - ahead) + mid.z * across * side, z: mid.z * (far - ahead) - mid.x * across * side });
    // How much of the ground here is this zone's, 0 to 1. Its border winds, and is 2 × soft metres wide.
    zone.share = (x, z) => {
      const r = Math.sqrt(x * x + z * z), turn = Math.abs(Math.atan2(mid.x * z - mid.z * x, mid.x * x + mid.z * z));
      let gap = Math.min((wide / 2 - turn) * r, r - least); if (gap < -2.1 * soft) return 0; // the noise below never adds more than that
      gap = Math.min(gap, inland(x, z) - from); if (gap < -2.1 * soft) return 0; if (gap > 2.1 * soft) return 1;
      return smooth(-soft, soft, gap + patchNoise(x * 0.04 + k * 31, z * 0.04) * soft);
    };
    return zone;
  });
  const several = list.length > 1, grounds = list.map((zone) => zone.ground = zone.code.ground?.({ land, zone }) ?? NONE), beyonds = grounds.map((ground) => ground.beyond).filter(Boolean);

  // The share of every zone at a place. A later zone lies over the ones before it. The list is used again by the next call.
  const shares = list.map(() => 1);
  const weigh = (x, z) => {
    let rest = 1;
    for (let k = list.length - 1; k > 0; k--) { shares[k] = rest * list[k].share(x, z); rest -= shares[k]; }
    if (several) shares[0] = rest;
    return shares;
  };
  const mixed = (x, z, value) => { weigh(x, z); let sum = 0; for (let k = 0; k < list.length; k++) if (shares[k] > 0) sum += shares[k] * value(k); return sum; };
  const at = (x, z) => { if (!several) return 0; weigh(x, z); let best = 0; for (let k = 1; k < list.length; k++) if (shares[k] > shares[best]) best = k; return best; };
  const has = (what) => list.some((zone) => zone.data[what] !== undefined), slows = has('slow') || grounds.some((ground) => ground.slow), thirsty = has('thirst'), shaped = grounds.some((ground) => ground.height), wet = grounds.some((ground) => ground.water), muddy = grounds.some((ground) => ground.mud), gloomy = grounds.some((ground) => ground.gloom), hides = grounds.some((ground) => ground.hidden);

  return {
    list, several, weigh, at, blocks: grounds.flatMap((ground) => ground.blocks ?? []),
    // One zone or the other near a border, each place always the same. With this, strokes of both mix there.
    pick(x, z) {
      if (!several) return 0;
      let dice = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; dice -= Math.floor(dice);
      weigh(x, z);
      for (let k = list.length - 1; k > 0; k--) if ((dice -= shares[k]) < 0) return k;
      return 0;
    },
    // Whether some of zone k lies in this square.
    touches(k, x, z, size) {
      if (!several) return true;
      for (let i = 0; i <= 2; i++) for (let j = 0; j <= 2; j++) if (weigh(x + size * i / 2, z + size * j / 2)[k] > 0) return true;
      return false;
    },
    height: (x, z, y) => (shaped ? mixed(x, z, (k) => grounds[k].height?.(x, z, y) ?? y) : y),
    water(x, z) { for (const one of beyonds) { const y = one.water(x, z); if (y > -100) return y; } return wet ? grounds[at(x, z)].water?.(x, z) ?? -100 : -100; },
    // Streams: the height of the land with them cut into it, and how far the nearest one is.
    beyond(x, z, y) { for (const one of beyonds) y = one.height(x, z, y); return y; },
    wet(x, z) { let least = 99; for (const one of beyonds) least = Math.min(least, one.wet(x, z)); return least; },
    // The middle of the nearest one, { x, z, radius }, for whoever wants to drink.
    nearest(x, z) { let best = beyonds[0], least = 1e9; for (const one of beyonds) { const far = one.wet(x, z); if (far < least) { least = far; best = one; } } return best?.nearest(x, z) ?? null; },
    gloom: (x, z, clock) => (gloomy ? mixed(x, z, (k) => grounds[k].gloom?.(x, z, clock) ?? 0) : 0),
    hidden: (x, z) => (hides ? mixed(x, z, (k) => grounds[k].hidden?.(x, z) ?? 0) : 0),
    mud: (x, z) => (muddy ? mixed(x, z, (k) => grounds[k].mud?.(x, z) ?? 0) : 0),
    // How fast you walk, and how fast you get thirsty, 1 for as usual.
    slow: (x, z) => (slows ? mixed(x, z, (k) => (list[k].data.slow ?? 1) * (grounds[k].slow?.(x, z) ?? 1)) : 1),
    thirst: (x, z) => (thirsty ? mixed(x, z, (k) => list[k].data.thirst ?? 1) : 1),
  };
}
