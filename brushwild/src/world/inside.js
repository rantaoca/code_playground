// The inside of the temple: its rooms and stairs, where you can stand, and what stands there. Pure maths without drawing,
// so walking, painting and the tests share it. Rooms lie above each other, so a place inside needs the name of its room.
// Everything is in the temple's own directions: u across, v out of the front. y is the height in the world.
//   hall, then one room for each floor of the quest, then the machine. A stair leads from each room to the next one.
import { clamp, mix } from '../lib/math.js';
import { CARVED } from '../quest/door.js';

const STEP = 0.25; // the hall lies this much higher than the ground outside, so no grass or sand gets in
const DOWN = 7; // from one floor to the next
const LANE = 5.7, WIDE = 1.6; // where the stairs go down beside the middle, and half their width
const FRONT = { u: 7, v0: 17, v1: 32 }, BACK = { u: 8, v0: -13, v1: 5 };
export const BODY = 0.34;

export function makeInside(temple, floors) {
  const { base, porch } = temple, ground = base + STEP;
  /** @type {any[]} */ const spaces = [], solids = [], gates = [], rooms = [];
  const names = ['hall', ...floors.map((_, i) => `floor ${i + 1}`), 'machine'];

  names.forEach((name, i) => {
    const { u, v0, v1 } = i % 2 ? BACK : FRONT, y = ground - DOWN * i;
    const room = { name, kind: 'room', level: i, u0: -u, u1: u, v0, v1, y0: y, y1: y, tall: i ? 5.4 : 8.2, wall: i ? 4.2 : 5, floor: i > 0 && i <= floors.length ? i : 0 };
    spaces.push(room); rooms.push(room);
  });
  // The way in. It reaches a little beyond the front, where the land takes over.
  spaces.push({ name: 'door', kind: 'door', level: 0, u0: -1.62, u1: 1.62, v0: FRONT.v1 - 0.1, v1: porch.out + 1.2, y0: ground, y1: base, tall: porch.doorTall, edge: porch.out });
  // Stairs lie side by side, so they never cross.
  for (let k = 0; k < names.length - 1; k++) {
    const lane = k === 0 ? 0 : k % 2 ? LANE : -LANE, half = k ? 1.3 : WIDE, down = k % 2 === 0, y = ground - DOWN * k;
    spaces.push({ name: `stairs ${k + 1}`, kind: 'stairs', level: k, u0: lane - half, u1: lane + half, v0: BACK.v1 - 0.1, v1: FRONT.v0 + 0.1, y0: down ? y - DOWN : y, y1: down ? y : y - DOWN, tall: 3.4, lane, half, k });
    // The stone slab that closes it, just inside the opening.
    const v = down ? FRONT.v0 - 0.3 : BACK.v1 + 0.3;
    gates.push({ name: `gate ${k + 1}`, k, space: `stairs ${k + 1}`, room: names[k], u0: lane - half, u1: lane + half, v0: v - 0.2, v1: v + 0.2, v, y, tall: 3.4, face: down ? 1 : -1, open: false });
  }
  const last = rooms.at(-1), front = last.v1 === FRONT.v1;

  const solid = (room, u, v, wide, deep, tall, name = '') => { const one = { name, room, u, v, u0: u - wide, u1: u + wide, v0: v - deep, v1: v + deep, y: rooms.find((r) => r.name === room).y0, tall }; solids.push(one); return one; };
  /** @type {any} */ const spots = { altar: solid('hall', 0, 23.2, 1.25, 0.6, 1.02, 'altar'), stele: solid('hall', 3.15, 22.3, 0.8, 0.2, 2, 'stele') };
  for (const u of [-4.4, 4.4]) for (const v of [20.2, 27.6]) solid('hall', u, v, 0.45, 0.45, 5, 'pillar');
  // Where the stairs come in beside the middle, the pillars before them leave the wall with the writing in view.
  for (const room of rooms) if (room.floor) for (const u of [-4.8, 4.8]) for (const v of [room.v0 + 5.2, room.v1 - (room.floor > 2 ? 7.6 : 5.6)]) solid(room.name, u, v, 0.5, 0.5, 4.2, 'pillar');
  // The machine stands in the middle of the last room, a row of sockets before it, and the workbench by the wall.
  const middle = (last.v0 + last.v1) / 2 + (front ? 0.8 : -0.8), to = front ? -1 : 1; // sockets face the stairs
  spots.machine = solid(last.name, -0.4, middle, 1.9, 1, 2.5, 'machine');
  spots.sockets = { room: last.name, u: -0.4, v: middle + to * 1.75, y: last.y0, face: to, gap: 1.25 };
  solid(last.name, -0.4, middle + to * 1.75, 2.1, 0.24, 1.1, 'sockets');
  spots.bench = solid(last.name, -5.6, middle + to * 0.6, 0.5, 1.5, 0.88, 'bench');
  // Four niches in the back wall of the hall, two on each side of the stairs.
  spots.niches = [-3.1, 3.1, -5.2, 5.2].map((u) => ({ room: 'hall', u, v: FRONT.v0, y: ground + 1.25 }));
  // The walls with writing: on each floor the one you see when you come in. The bait for the next floor is beside it.
  spots.walls = rooms.filter((room) => room.floor).map((room) => { const back = room.v0 === BACK.v0; return { room: room.name, floor: room.floor, u: 0, v: back ? room.v0 : room.v1, face: back ? 1 : -1, y: room.y0 + 2.1, wide: 3.5, tall: 3.5 }; });
  spots.baits = floors.map((_, i) => (i === 0 ? { room: 'hall', floor: 1, u: spots.stele.u, v: spots.stele.v1, face: 1, y: ground + 1.12, wide: 1.36, tall: 1.36 } : { ...spots.walls[i - 1], floor: i + 1, u: 5.9, y: rooms[i].y0 + 1.7, wide: 2.2, tall: 2.2 }));

  // The stone door behind the front, with its carving. It sinks into the ground.
  const way = { name: 'way', room: null, u0: -1.8, u1: 1.8, v0: porch.out - 0.95, v1: porch.out - 0.55, v: porch.out - 0.55, y: base, tall: porch.doorTall + 0.1, open: false, wakes: false };
  spots.door = { u: 0, v: way.v1, face: 1, y: base + 1.52, ...CARVED };
  spots.entrance = { u: 0, v: porch.out + 0.3, face: 1, y: base + 6.42, wide: 5.2, tall: 1.5 }; // over the door, outside

  const byName = new Map(spaces.map((space) => [space.name, space]));
  const floorIn = (space, v) => (space.y0 === space.y1 ? space.y0 : mix(space.y0, space.y1, clamp((v - space.v0) / (space.v1 - space.v0))));
  const within = (space, u, v) => u >= space.u0 && u <= space.u1 && v >= space.v0 && v <= space.v1;
  // The space around a point at about this height, or null inside the walls. Rooms come before what leads to them.
  const find = (u, v, y) => {
    for (const space of spaces) if (within(space, u, v) && Math.abs(floorIn(space, v) - y) < 0.95) return space;
    return null;
  };
  const EDGE = Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)]);
  // Is there room for something round here, on the floor nearest to y? Returns the space, or null.
  const stand = (u, v, y, radius = BODY) => {
    const here = find(u, v, y);
    if (!here) return null;
    const floor = floorIn(here, v);
    for (const [a, b] of EDGE) if (!find(u + a * radius, v + b * radius, floor)) return null;
    for (const list of [solids, gates, [way]]) for (const one of list) {
      if (one.open || Math.abs(one.y - floor) > 2.5) continue;
      const du = u - clamp(u, one.u0, one.u1), dv = v - clamp(v, one.v0, one.v1);
      if (du * du + dv * dv < radius * radius) return null;
    }
    return here;
  };

  const { local, world } = temple;
  return {
    temple, spaces, rooms, solids, gates, spots, byName, ground, names,
    // The door outside. open: nothing is in the way any more. wakes: it may open soon, so the rooms are made ready.
    way,
    find, stand, floorIn, local, world,
    // How high the floor of a room is at a place in the world.
    floorAt(name, x, z) { const space = byName.get(name); return space ? floorIn(space, local(x, z).v) : ground; },
    // Holds someone outside away from the front of the porch, whose stones stand out a little. The open doorway lets you through.
    front(at) {
      const { u, v } = local(at.x, at.z), gap = porch.out + 0.16 + BODY - v;
      if (gap <= 0 || gap > 0.8 || Math.abs(u) > porch.half + 0.1 || (way.open && Math.abs(u) < 1.62 - BODY)) return;
      at.x += temple.front.x * gap; at.z += temple.front.z * gap;
    },
    // Has someone on the land outside reached the doorway? Nobody has while the door is closed.
    enters(p) { if (!way.open) return false; const { u, v } = local(p.x, p.z); return Math.abs(u) < 1.62 - BODY && v < porch.out + 0.4 && v > porch.out - 1 && Math.abs(p.y - base) < 1; },
    leaves(p) { return p.room === 'door' && local(p.x, p.z).v > porch.out + 0.45; },
    // Which other spaces can be seen from each. A closed slab hides what is behind it.
    sees(name) {
      const space = byName.get(name), list = new Set([name]), open = (stairs) => gates.find((gate) => gate.space === stairs)?.open;
      if (!space) return list;
      const roomOf = (level) => names[level];
      if (space.kind === 'room') {
        if (space.level === 0) list.add('door');
        for (const other of spaces) if (other.kind === 'stairs' && (other.k === space.level || other.k === space.level - 1) && open(other.name)) { list.add(other.name); list.add(roomOf(other.k === space.level ? other.k + 1 : other.k)); }
      } else if (space.kind === 'door') { list.add('hall'); if (open('stairs 1')) list.add('stairs 1'); } else if (space.kind === 'stairs') { list.add(roomOf(space.k)); list.add(roomOf(space.k + 1)); if (space.k === 0) list.add('door'); }
      return list;
    },
    // The rooms you can walk to from outside, with the slabs as they are now.
    reached() { const list = new Set(way.open ? ['door', 'hall'] : []); if (!way.open) return list; for (const gate of gates) { if (!gate.open) break; list.add(gate.space); list.add(names[gate.k + 1]); } return list; },
    // Is a name in a save still a place?
    has: (name) => byName.has(name),
  };
}
