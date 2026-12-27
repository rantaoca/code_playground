// The zones: where each one lies, how they blend at a border, and the code of those that have some of their own.
// data/zones.json names them. The first runs all round the island and covers whatever no other zone does. How to add one is
// written in AGENTS.md. Pure maths without drawing, and like supply.js it may not import three.js.
import { smooth } from '../lib/math.js';

// A zone whose file says "code": true has a module, zones/<name>.js, for what data can't say. All parts of it are optional:
//   ground({ land, zone }) -> { height(x, z, y), water(x, z), slow(x, z) }: the shape of its land from the height y it would
//             have, the level of its streams or -100, and how fast you walk there, 1 for as usual
//   plants    { kind: function(random, layer, variant) }, like those in plants.js, which also has tools for them
//   paint(scene, zone) -> [{ name, tiers, paint }]: other painted things, made like the sources in land.js. If paint() returns
//             a place with flow: { way: [x, y, z] in metres, speed: rounds a second }, its strokes travel, as in a waterfall,
//             in steam or in drifting ash
//   gate      what stands around its totem, like ARCH in totem.js
const CODE = new Map();
export const loadCode = (zones) => Promise.all(zones.filter(({ code, id }) => code === true && !CODE.has(id)).map(async ({ id }) => { CODE.set(id, (await import(`./zones/${id}.js`)).default); }));
const NONE = {};
const codeOf = ({ code, id }) => (code === true ? CODE.get(id) : code) ?? NONE; // tests hand over the module itself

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
      const r = Math.hypot(x, z), turn = Math.abs(Math.atan2(mid.x * z - mid.z * x, mid.x * x + mid.z * z));
      return smooth(-soft, soft, Math.min((wide / 2 - turn) * r, inland(x, z) - from, r - least) + patchNoise(x * 0.04 + k * 31, z * 0.04) * soft);
    };
    return zone;
  });
  const several = list.length > 1, grounds = list.map((zone) => zone.code.ground?.({ land, zone }) ?? NONE);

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
  const has = (what) => list.some((zone) => zone.data[what] !== undefined), slows = has('slow') || grounds.some((ground) => ground.slow), thirsty = has('thirst'), shaped = grounds.some((ground) => ground.height), wet = grounds.some((ground) => ground.water);

  return {
    list, several, weigh, at,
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
    water: (x, z) => (wet ? grounds[at(x, z)].water?.(x, z) ?? -100 : -100),
    // How fast you walk, and how fast you get thirsty, 1 for as usual.
    slow: (x, z) => (slows ? mixed(x, z, (k) => (list[k].data.slow ?? 1) * (grounds[k].slow?.(x, z) ?? 1)) : 1),
    thirst: (x, z) => (thirsty ? mixed(x, z, (k) => list[k].data.thirst ?? 1) : 1),
  };
}
