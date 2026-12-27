// A made-up animal of another body plan, written by following only "How to add an animal" in AGENTS.md: a small round bird that
// hops, flaps and swims. The game never loads it: tests/beasts.test.mjs does.
import { clamp, ease, TAU } from '../../src/lib/math.js';
import { Rig, Spring } from '../../src/animals/rig.js';

// Its file, as data/animals/skipper.json would be. Moods, colours and most moves are the boar's.
export const skipper = (boar) => {
  const { mane: _mane, hooves: _hooves, nose: _nose, ...rest } = boar;
  return {
    ...rest, name: 'Skipper', plan: 'winged', behaves: 'skipper', over: 'water', prints: 'claws', bait: 'marshberry', size: [0.5, 0.9],
    parts: {
      torso: { pivot: [0, 0.42, 0], along: 2, long: [0.85, 1.15], thick: [0.85, 1.2] }, head: { in: 'torso', pivot: [0, 0.62, -0.16], along: 2, long: [0.9, 1.1], thick: [0.9, 1.15] },
      beak: { in: 'head', pivot: [0, 0.68, 0.34], along: 2, long: [0.7, 1.4], thick: [0.9, 1.1] }, wings: { in: 'torso', pivot: [0.16, 0.48, 0.05], along: 0, long: [0.8, 1.2], thick: [0.9, 1.1] }, legs: { in: 'torso', pivot: [0.08, 0.25, 0], along: 1, long: 'torso', thick: 'torso' },
    },
    bones: [
      { name: 'body', at: [0, 0.42, 0], part: 'torso' }, { name: 'neck', in: 'body', at: [0, 0.56, 0.12], part: 'torso' }, { name: 'head', in: 'neck', at: [0, 0.66, 0.18], part: 'head' }, { name: 'jaw', in: 'head', at: [0, 0.66, 0.32], part: 'head' },
      { name: 'wing', in: 'body', at: [0.16, 0.48, 0.05], part: 'wings', pair: true }, { name: 'tip', in: 'wing', at: [0.42, 0.47, 0.02], part: 'wings', pair: true },
    ],
    legs: { legs: { in: 'body', part: 'legs', joints: [[0.08, 0.28, 0], [0.08, 0.03, 0.02]] } },
    flesh: [
      { bone: 'body', part: 'torso', from: [0, 0.42, 0.08], to: [0, 0.44, -0.16], r: [0.19, 0.14], squash: [1, 1, 1], soft: 0.08 },
      { bone: 'head', part: 'head', from: [0, 0.68, 0.2], to: [0, 0.68, 0.24], r: [0.13, 0.12], squash: [1, 1, 1], soft: 0.06 },
      { bone: 'neck', part: 'torso', from: [0, 0.54, 0.12], to: [0, 0.62, 0.17], r: [0.12, 0.1], squash: [1, 1, 1], soft: 0.08 },
    ],
    jaw: undefined,
    tubes: [{ name: 'beak', bone: 'head', part: 'beak', points: [[0, 0.67, 0.31], [0, 0.66, 0.4], [0, 0.63, 0.47]], r: [0.045, 0.03, 0], colour: 5 }],
    eyes: { at: [0.08, 0.72, 0.29], faces: [0.75, 0.15, 0.65], r: 0.05 }, mouth: { part: 'beak', from: [0.62, 0.46], to: [0.65, 0.34] },
    coat: { ...boar.coat, mark: [...boar.coat.mark, 'tips'] },
    moves: { ...boar.moves, peck: { mood: 'angry', attack: true, glint: [0.6, 1], keys: [[0, {}], [1, { neck: -0.7, nod: -0.5, flap: 1 }], [2, { neck: 0.9, nod: 0.5, flap: -0.4 }, 'rush'], [3, {}]] } },
    fight: { ...boar.fight, bpm: 120, patterns: { 'two pecks': { pose: 'brace', beats: [{ at: 2, ask: 'parry', move: 'peck', wind: 1.2, strike: 0.25, after: 0.5, stand: 1.6, harm: 8 }, { at: 3.5, ask: 'dodge', move: 'peck', wind: 1.2, strike: 0.25, after: 0.6, stand: 1.6, harm: 10 }], open: { at: 4.2, for: 3, hits: 3 } } } },
  };
};

class Winged extends Rig {
  static poses = ['flap'];
  constructor(animal, kind, size) { super(animal, kind, size); this.legs = animal.legs; this.hop = 0; this.beat = 0; this.lag = new Spring(); }
  // It gets along in hops: each one a leap, with both feet together.
  carry(at, ground, dt) {
    const { x, z, speed, up = 0 } = at, flies = up > 0.3; this.going = ease(this.going, speed > 0.05 ? 1 : 0, 9, dt);
    this.hop = speed > 0.05 && !flies ? (this.hop + dt * 2.6) % 1 : ease(this.hop, 0, 9, dt);
    this.beat += dt * (flies ? 5 : 0.4); this.flies = ease(this.flies ?? 0, flies ? 1 : 0, 6, dt);
    this.y = ground(x, z) + Math.sin(Math.PI * this.hop) * 0.14 * this.size * this.going;
  }
  body(_at, dt) {
    const { index, gaze } = this, p = (name) => this.p(name), flap = Math.sin(TAU * this.beat) * (0.08 + 0.8 * this.flies) + p('flap'), late = this.lag.to(flap, 120, 10, dt);
    this.breath = Math.sin(this.clock * 2);
    this.bone(index.body, p('pitch') + 0.5 * this.flies, p('yaw'), p('roll'), p('side'), p('up'), -p('ahead'));
    this.bone(index.neck, p('neck'), p('neckTurn') + gaze.yaw * 0.4, 0); this.bone(index.head, p('nod') + gaze.pitch, p('turn') + gaze.yaw * 0.6, p('tilt')); this.bone(index.jaw, -p('jaw'), 0, 0);
    for (const [side, way] of /** @type {[string, number][]} */ ([['R', 1], ['L', -1]])) { this.bone(index[`wing${side}`], 0, way * (1 - this.flies) * -1.2, way * flap); this.bone(index[`tip${side}`], 0, 0, way * clamp(late, -0.8, 0.8)); }
    for (const { first } of this.legs) { this.bone(first, -1.1 * this.flies - Math.sin(Math.PI * this.hop) * 0.6, 0, 0); this.bone(first + 1, 0.8 * this.flies, 0, 0); }
  }
}

export const winged = {
  Rig: Winged,
  spine: ['body', 'neck', 'head'],
  low: ({ bones, legs }) => bones[legs[0].first].at[1] * 0.6,
  fit: (kind, _traits, place) => -place('legs', kind.legs.legs.joints[1].map((x, i) => (i === 1 ? 0 : x)))[1],
  limbs({ kind, shape, bone, bones, both }) {
    const { in: parent, part, joints } = kind.legs.legs;
    return both.map(([side, turn]) => { bone(`leg${side}`, parent, shape.at(part, turn(joints[0]))); bone(`foot${side}`, `leg${side}`, shape.at(part, turn(joints[1]))); return { side: side === 'R' ? 1 : -1, first: bones.length - 2, foot: [bones.at(-1).at[0], 0, bones.at(-1).at[2]] }; });
  },
  skin({ tube, shape, bones, index, legs, both }, level) {
    for (const { first } of legs) {
      const a = bones[first].at, b = bones[first + 1].at; tube([{ p: a, r: 0.022, bone: first }, { p: b, r: 0.016, bone: first + 1 }], { colour: 6 });
      for (const toe of level ? [0] : [-1, 0, 1]) tube([{ p: b, r: 0.014, bone: first + 1 }, { p: [b[0] + toe * 0.05, 0.006, b[2] - 0.09], r: 0.006, bone: first + 1 }], { colour: 6 }); // webbed later
    }
    // Feathers: flat strips along the wing, in the colours of the coat.
    const n = level ? 4 : 9; for (const [side, turn] of both) for (let i = 0; i < n; i++) {
      const t = i / (n - 1), root = [0.16 + 0.34 * t, 0.48, 0.05], bone = index.get(t < 0.55 ? `wing${side}` : `tip${side}`), at = (p) => shape.at('wings', turn(p));
      tube([{ p: at(root), r: 0.04, bone }, { p: at([root[0] + 0.05 * t, 0.475, -0.1]), r: 0.045, bone }, { p: at([root[0] + 0.12 * t, 0.47, -0.26]), r: 0, bone }], { up: [0, 1, 0], flat: 0.2, kind: 4 });
    }
  },
  coats: ({ coat }) => ({ tips: (p) => Math.abs(p.x) - 0.3 - 0.06 * coat.wide }),
};

// It paddles and hops about, and flies off when you come close.
export function behave(me, { you, mover, random, dt }) {
  const { state, at } = me, far = Math.hypot(you.x - at.x, you.z - at.z); state.left -= dt;
  if (far < 6 && !state.high) { state.high = 1; const w = Math.atan2(at.x - you.x, at.z - you.z); me.go(at.x + Math.sin(w) * 14, at.z + Math.cos(w) * 14, 'run', { blind: true }); } else if (state.high && (me.left < 1 || far > 16)) { state.high = 0; me.stop(); }
  at.over = state.high ? 'air' : 'water'; at.up += clamp((state.high ? 3 : 0) - at.up, -2 * dt, 2.5 * dt);
  if (!state.high && state.left < 0) { state.left = 2 + random() * 3; const w = random() * TAU, x = state.home.x + Math.cos(w) * state.roam, z = state.home.z + Math.sin(w) * state.roam; if (mover.free(x, z, 0.3, 'water')) me.go(x, z, 'walk'); }
}
