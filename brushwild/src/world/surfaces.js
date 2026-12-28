// The walls, floors and ceilings of the rooms inside the temple, and how light falls on them. stones.js makes them solid.
// A surface starts at `o` and runs `A` metres along `a` and `B` metres along `b`; it faces `n`. All are (u, v, y) in the
// temple's own directions. holes are [a0, a1, b0, b1]. half(b) is where a wall ends at the sides, below a stepped ceiling.
import { clamp, hex, mix, mixColour, smooth } from '../lib/math.js';
import { hash, rng } from '../lib/random.js';

// What a surface is made of, for the shader (src/look/shaders/stone.glsl).
export const KIND = { STONE: 0, WOOD: 1, ROUND: 2, CLOTH: 3, WIRE: 4, POURED: 5, GLASS: 6, TUBE: 7 };
export const WOOD = ['#332a3f', '#5f4a52', '#94755f', '#c9a883', '#f0d9b4'].map(hex), LINEN = ['#4a4560', '#8a8499', '#cfc4bb', '#f3e9d8', '#fffaf0'].map(hex);
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };

// A stepped vault: the ceiling closes in from the walls, one ledge above the other.
export function vault(room) {
  const wide = room.u1, steps = Math.max(2, Math.round((room.tall - room.wall) / 0.55)), narrow = wide * 0.3;
  return Array.from({ length: steps + 1 }, (_, i) => ({ half: mix(wide, narrow, i / steps), y: mix(room.wall, room.tall, i / steps) }));
}

// Where stones have fallen out of the side walls: for each row of them [v0, v1, from, to], heights above the floor. In the look
// of a room "breaks" says at which side (0 for the wall with the writing), how far along, how wide and how high.
export function breaksOf(look, room) {
  return (look.breaks ?? []).map(({ side, along, wide, from, to }, k) => {
    const random = rng(hash(k, 57)), n = Math.max(3, Math.round((to - from) / 0.3)), middle = side ? mix(room.v1, room.v0, along) : mix(room.u0, room.u1, along), rows = [];
    for (let i = 0; i < n; i++) {
      const round = Math.sqrt(Math.sin(Math.PI * (i + 0.6) / (n + 0.2))), half = wide / 2 * (0.35 + 0.65 * round), lean = (i / n - 0.5) * 0.25 * wide * (k % 2 ? 1 : -1);
      rows.push([middle + lean - half * (0.72 + 0.4 * random()), middle + lean + half * (0.72 + 0.4 * random()), mix(from, to, i / n), mix(from, to, (i + 1) / n)]);
    }
    return { side, middle, wide, from, to, rows };
  });
}

export function surfacesOf(inside, name) {
  const space = inside.byName.get(name), { u0, u1, v0, y0, tall } = space, v1 = space.edge ?? space.v1, y1 = inside.floorIn(space, v1), deep = v1 - v0, list = [];
  const add = (what, o, a, b, n, A, B, more = {}) => list.push({ space: name, what, o, a, b, n, A, B, holes: [], ...more });
  if (space.kind === 'room') {
    const wide = u1 - u0, ledges = vault(space);
    // Openings: stairs and doors that begin at one of the two end walls.
    const openings = (v) => inside.spaces.filter((one) => one.kind !== 'room' && one.v0 - 0.2 < v && one.v1 + 0.2 > v && Math.abs(inside.floorIn(one, v) - y0) < 0.5).map((one) => [one.u0 - u0, one.u1 - u0, 0, one.tall]);
    const half = (b) => { for (const { half: h, y } of ledges) if (b < y) return h; return ledges.at(-1).half; };
    add('floor', [u0, v0, y0], [1, 0, 0], [0, 1, 0], [0, 0, 1], wide, deep);
    add('wall', [u0, v0, y0], [0, 1, 0], [0, 0, 1], [1, 0, 0], deep, space.wall);
    add('wall', [u1, v0, y0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], deep, space.wall);
    add('wall', [u0, v0, y0], [1, 0, 0], [0, 0, 1], [0, 1, 0], wide, tall, { holes: openings(v0), half });
    add('wall', [u0, v1, y0], [1, 0, 0], [0, 0, 1], [0, -1, 0], wide, tall, { holes: openings(v1), half });
    for (let i = 1; i < ledges.length; i++) {
      const from = ledges[i - 1], to = ledges[i];
      for (const way of [-1, 1]) {
        add('riser', [way * to.half, v0, y0 + from.y], [0, 1, 0], [0, 0, 1], [-way, 0, 0], deep, to.y - from.y);
        add('under', [way * from.half, v0, y0 + from.y], [0, 1, 0], [-way, 0, 0], [0, 0, -1], deep, from.half - to.half);
      }
    }
    add('ceiling', [-ledges.at(-1).half, v0, y0 + tall], [0, 1, 0], [1, 0, 0], [0, 0, -1], deep, ledges.at(-1).half * 2);
  } else {
    const slant = [0, deep, y1 - y0], long = Math.hypot(...slant), a = norm(slant), up = norm([0, y0 - y1, deep]);
    add(space.kind === 'stairs' ? 'steps' : 'floor', [u0, v0, y0], a, [1, 0, 0], up, long, u1 - u0);
    add('wall', [u0, v0, y0], a, [0, 0, 1], [1, 0, 0], long, tall);
    add('wall', [u1, v0, y0], a, [0, 0, 1], [-1, 0, 0], long, tall);
    add('ceiling', [u0, v0, y0 + tall], a, [1, 0, 0], up.map((x) => -x), long, u1 - u0);
  }
  return list;
}

// A lamp in a room is a tube of light. In the look of the room "tubes" says where its two ends hang, how far along the room (0 at
// the wall with the writing) and how high above the floor. The one that is "on" lights the room, the others are dead.
export function tubesOf(look, room, written = room.v0 < 0 ? room.v0 : room.v1) {
  const way = written === room.v0 ? 1 : -1;
  return (look.tubes ?? []).map(({ from, to, on = 0 }) => ({ on, ends: [from, to].map(([u, far, up]) => [u, written + way * far, room.y0 + up]) }));
}

// How bright it is at a point (u, v, y) that faces n, from 0 to about 1.3, for one space. lamp says how much of that comes from
// a tube, which may flicker.
export function lightIn(inside, quest, name) {
  const space = inside.byName.get(name), level = space.kind === 'stairs' ? null : space.level;
  const lookOf = (room) => quest.looks[room.floor ? quest.floors[room.floor - 1].look : room.name], rooms = inside.rooms, room = level === null ? rooms[space.k] : rooms[level], look = lookOf(room), below = level === null ? lookOf(rooms[space.k + 1]) : null;
  const at = (r, [a, b], y) => [a * r.u1, mix(r.v1, r.v0, b), y];
  // A shaft comes down from a gap in the ceiling and lights a spot on the floor.
  const shafts = space.kind === 'room' ? look.shafts.map((one) => {
    const from = at(room, one.from, room.y0 + room.tall), to = at(room, one.to, room.y0 + (name === 'hall' ? 1 : 0)), way = [0, 1, 2].map((i) => to[i] - from[i]), long = Math.hypot(...way);
    return { ...one, from, to, long, way: way.map((x) => x / long) };
  }) : [];
  const { v0, v1 } = space, burning = space.kind === 'room' ? tubesOf(look, room).filter(({ on }) => on) : [];
  // A tube is long, so its light comes from a few places along it.
  const lamp = (u, v, y, nu, nv, ny) => burning.reduce((sum, { on, ends: [a, b] }) => sum + [0.12, 0.5, 0.88].reduce((k, t) => {
    const d = [mix(a[0], b[0], t) - u, mix(a[1], b[1], t) - v, mix(a[2], b[2], t) - y], l = Math.hypot(...d) || 1;
    return k + on * (0.22 + 0.78 * Math.max(0, (nu * d[0] + nv * d[1] + ny * d[2]) / l)) * 3.7 / (l * l + 3.2);
  }, 0), 0);
  const bright = (u, v, y, nu, nv, ny) => {
    let k = 0.2 + 0.07 * ny, sun = 0;
    if (level === 0) {
      // Daylight from the doorway fans out over the hall.
      const du = -u, dv = 37.5 - v, dy = room.y0 + 2.4 - y, d = Math.hypot(du, dv, dy), face = Math.max(0, (nu * du + nv * dv + ny * dy) / d);
      const fan = space.kind === 'door' ? 1 : 1 - smooth(1.5 + (32 - v) * 0.3, 3.4 + (32 - v) * 0.75, Math.abs(u));
      k += (0.12 + 0.88 * face) * fan * 34 / (d * d + 26);
      if (space.kind === 'door') k += 0.26 * smooth(33.5, 38.6, v);
    } else if (level === null) {
      // Stairs get what falls in from above, and a little from below.
      const down = space.y0 < space.y1 ? (v1 - v) / (v1 - v0) : (v - v0) / (v1 - v0);
      k += 0.34 * (1 - down) ** 2 + 0.2 * down ** 3 + 0.06 * ny;
    }
    for (const { from, to, way, wide, strong } of shafts) {
      const p = [u - from[0], v - from[1], y - from[2]], t = p[0] * way[0] + p[1] * way[1] + p[2] * way[2], off = Math.hypot(p[0] - way[0] * t, p[1] - way[1] * t, p[2] - way[2] * t);
      const face = -(nu * way[0] + nv * way[1] + ny * way[2]);
      sun = Math.max(sun, strong * (1 - smooth(wide * 0.72, wide * 1.12, off)) * smooth(0, 0.25, face));
      // The lit spot throws light back into the room.
      const d = [to[0] - u, to[1] - v, to[2] + 0.35 - y], l = Math.hypot(...d);
      k += strong * (0.25 + 0.75 * Math.max(0, (nu * d[0] + nv * d[1] + ny * d[2]) / Math.max(l, 0.2))) * 4.2 * wide / (l * l + 6);
      const g = Math.hypot(u - from[0], v - from[1], y - from[2]); k += strong * 0.9 / (g * g + 1.2); // and the edges of the gap
    }
    k += lamp(u, v, y, nu, nv, ny);
    // Corners gather shade.
    if (space.kind === 'room') {
      const near = Math.min(...[u - space.u0, space.u1 - u, v - v0, v1 - v, y - space.y0].filter((x) => x > 0.03).map((x) => x), 9);
      k *= mix(0.72, 1, smooth(0, 1.3, near));
      k *= mix(1, 0.62, smooth(space.wall - 0.6, space.tall, y - space.y0));
    }
    if (space.kind === 'door' && k > 0.62) k = 0.62 + (k - 0.62) * 0.5; // bright, but the stones can still be told apart
    return Math.max(k, k * (1 - sun * 0.35) + sun * 0.62);
  };
  const ramp = (of) => ['dark', 'shade', 'stone', 'sun', 'glow'].map((key) => hex(of[key])), own = ramp(look), other = below ? ramp(below) : own;
  const colour = (k, along = 0) => { // along: 0 to 1 on the way down a flight of stairs
    const t = clamp(k / 1.2) * 4, i = Math.min(3, Math.floor(t)), c = mixColour(own[i], own[i + 1], t - i);
    return along ? mixColour(c, mixColour(other[i], other[i + 1], t - i), along) : c;
  };
  return { bright, lamp, colour, shafts, look, room, ramps: { ramp: own, other, moss: look.moss, wires: look.wires?.map(hex) } };
}
