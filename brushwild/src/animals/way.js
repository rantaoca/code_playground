// A way for an animal around water, trunks, rocks and the temple. mover.js only looks a step ahead, which is enough to
// wander, but not to come from the other side of the pond. Finding a way is done in small pieces, so no step takes long.
import { span } from '../lib/math.js';

const CELL = 1.5, SIDES = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4143], [1, -1, 1.4143], [-1, 1, 1.4143], [-1, -1, 1.4143]];
const key = (i, j) => (i + 512) * 1024 + j + 512;

export class Way {
  // free(x, z, room) says where it can stand. It must be true at the end, but not at the start: it may stand in a tight spot.
  constructor(free, from, to, { room = 0.45, most = 6000 } = {}) {
    this.free = free; this.from = { x: from.x, z: from.z }; this.to = { x: to.x, z: to.z }; this.room = room; this.most = most; this.cuts = 1.3;
    /** @type {{ x: number, z: number }[] | null} */ this.points = null;
    this.done = false; this.long = 0; this.next = 0;
    const i = Math.round((from.x - to.x) / CELL), j = Math.round((from.z - to.z) / CELL);
    this.start = [i, j]; this.cost = new Map([[key(i, j), 0]]); this.came = new Map(); this.shut = new Set(); this.open = []; this.known = new Map();
    this.#add(this.#guess(i, j), i, j);
  }

  #guess(i, j) { const a = Math.abs(i), b = Math.abs(j); return Math.max(a, b) + 0.4143 * Math.min(a, b); }

  // The open cells are a heap, the most promising one first.
  #add(score, i, j) {
    const { open } = this;
    let n = open.length;
    open.push([score, i, j]);
    while (n) { const up = (n - 1) >> 1; if (open[up][0] <= open[n][0]) break; [open[up], open[n]] = [open[n], open[up]]; n = up; }
  }

  #take() {
    const { open } = this, first = open[0], last = open.pop();
    if (!open.length) return first;
    open[0] = last;
    for (let n = 0; ;) {
      let least = n;
      for (const down of [2 * n + 1, 2 * n + 2]) if (down < open.length && open[down][0] < open[least][0]) least = down;
      if (least === n) return first;
      [open[least], open[n]] = [open[n], open[least]]; n = least;
    }
  }

  #clear(i, j) { const k = key(i, j); if (!this.known.has(k)) this.known.set(k, (!i && !j) || this.free(this.to.x + i * CELL, this.to.z + j * CELL, this.room)); return this.known.get(k); }

  // Looks at this many more cells. True when it is done: points then holds the way, or null if there is none.
  work(cells = 60) {
    while (!this.done && cells-- > 0) {
      if (!this.open.length || this.shut.size > this.most) { this.done = true; break; }
      const [, i, j] = this.#take(), k = key(i, j);
      if (this.shut.has(k)) continue;
      this.shut.add(k);
      if (!i && !j) { this.#trace(); break; }
      for (const [a, b, far] of SIDES) {
        const x = i + a, y = j + b, next = key(x, y);
        if (Math.abs(x) > 500 || Math.abs(y) > 500 || this.shut.has(next) || !this.#clear(x, y) || (a && b && !(this.#clear(x, j) && this.#clear(i, y)))) continue;
        const cost = this.cost.get(k) + far;
        if (cost >= (this.cost.get(next) ?? 1e9)) continue;
        this.cost.set(next, cost); this.came.set(next, [i, j]); this.#add(cost + this.#guess(x, y), x, y);
      }
    }
    return this.done;
  }

  #trace() {
    this.done = true; this.points = [];
    for (let at = [0, 0]; at; at = this.came.get(key(at[0], at[1]))) this.points.unshift({ x: this.to.x + at[0] * CELL, z: this.to.z + at[1] * CELL });
    this.points[0] = this.from;
    // Cuts the corners off a way made of squares.
    const straight = [this.points[0]];
    for (let i = 0; i < this.points.length - 1;) {
      let j = Math.min(this.points.length - 1, i + 14);
      while (j > i + 1 && !this.sees(this.points[i], this.points[j])) j--;
      straight.push(this.points[j]); i = j;
    }
    this.points = straight; this.next = 1;
    this.long = this.left(this.from);
    for (const name of ['cost', 'came', 'shut', 'open', 'known']) this[name] = null; // not needed any more
  }

  // Can it walk straight from one place to the other?
  sees(a, b) {
    const far = span(b.x - a.x, b.z - a.z), n = Math.ceil(far / 0.6);
    for (let i = 1; i < n; i++) if (!this.free(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n, this.room)) return false;
    return true;
  }

  // The next point to walk to from here, and whether it goes on from there.
  ahead(at) {
    const { points } = this;
    while (this.next < points.length - 1 && span(points[this.next].x - at.x, points[this.next].z - at.z) < this.cuts) this.next++;
    return points[Math.min(this.next, points.length - 1)];
  }

  get last() { return this.next >= this.points.length - 1; }

  // How far there is still to go, in metres.
  left(at) {
    const { points } = this;
    let far = 0, from = at;
    for (let i = this.next; i < points.length; i++) { far += span(points[i].x - from.x, points[i].z - from.z); from = points[i]; }
    return far;
  }
}

// Walks an animal along a way that is still being found. Says how far there is to go, 'none' if there is no way, or
// null while it thinks. pace is the name of one, or how fast in m/s. Call it in every step.
export function follow(me, mover, to, { pace = 'trot', speed = 0, room = 0.45 * Math.min(1, me.size) } = {}, dt = 1 / 120) {
  if (!me.way || span(me.way.to.x - to.x, me.way.to.z - to.z) > 0.3) { me.way = new Way(mover.free, me.at, to, { room }); me.stuck = 0; if (me.tight) me.way.cuts = 0.4; }
  const { way, at } = me;
  if (!way.done && !way.work()) return null;
  if (!way.points) return 'none';
  const left = way.left(at), point = way.ahead(at);
  me.go(point.x, point.z, pace, { speed, on: !way.last, tight: me.tight });
  // Pushed off its way, or held up by another animal or a log: look for a new one from here, and cut no corners on it.
  if (left > (me.least ?? 1e9) - 0.3) me.stuck = (me.stuck ?? 0) + dt; else { me.least = left; me.stuck = 0; }
  if (me.stuck > 2.5) { me.way = null; me.least = undefined; me.tight = true; }
  return left;
}

export const forget = (me) => { me.way = null; me.least = undefined; me.stuck = 0; me.tight = false; };
