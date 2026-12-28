// The small fish of the marsh. Nobody can catch one but a crane: one jumps when a toad waits for it, and a beak is quicker than a
// tongue (behave/crane.js). There is one shape, drawn only while a fish is in the air or in a beak.
//   core.emit('fish', { how: 'near' | 'jumps', x, z })          rings on the water, then it leaps
//   core.emit('fish', { how: 'caught' | 'missed', me })         me is the crane
import * as THREE from 'three';
import { clamp, mix, span } from '../lib/math.js';
import { FigureShape } from '../look/figures.js';
import { addThing, Copies } from '../survive/shapes.js';

const MOST = 3, HIGH = 0.95, AIR = 0.86, GULP = 1.05; // how many at once, how high one leaps, for how long, and seconds in the beak
const COLOURS = { back: '#3d5f6b', side: '#a9c3c2', belly: '#eef0e2', fin: '#6f8f94', eye: '#1c1a26' };
const SHAPE = [
  { a: [0, 0, -0.1], b: [0, 0, 0.02], r: [0.024, 0.042], paint: 'side', flat: 0.55, detail: 1.3 }, { a: [0, 0, 0.02], b: [0, 0, 0.13], r: [0.042, 0.012], paint: 'side', flat: 0.55, detail: 1.3 },
  { a: [0, 0.018, -0.08], b: [0, 0.02, 0.08], r: [0.02, 0.024], paint: 'back', flat: 0.7 }, { a: [0, -0.017, -0.07], b: [0, -0.018, 0.05], r: [0.018, 0.024], paint: 'belly', flat: 0.7 },
  { a: [0, 0, 0.12], b: [0, 0.045, 0.19], r: [0.008, 0.022], paint: 'fin', flat: 0.3 }, { a: [0, 0, 0.12], b: [0, -0.045, 0.19], r: [0.008, 0.022], paint: 'fin', flat: 0.3 },
  { a: [0, 0.035, 0], b: [0, 0.062, 0.04], r: [0.012, 0.006], paint: 'fin', flat: 0.3 },
  { a: [-0.021, 0.008, -0.085], b: [0.021, 0.008, -0.085], r: [0.0085, 0.0085], paint: 'eye' },
];

export default {
  name: 'fish',
  order: 38.5, // after the animals, before the ripples
  after: ['animals', 'look'],
  start(core) {
    const { shared, state, files } = core, { island } = shared.scene, shown = [], m = new THREE.Matrix4(), turn = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), at = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    // Only an island with somebody who fishes has fish.
    const fishers = island.zones.list.some(({ data }) => (data.animals ?? []).some(({ kind }) => files[`data/animals/${kind}.json`]?.beak));
    let figure = null;
    if (fishers) {
      figure = new Copies(addThing(new FigureShape(), 0, SHAPE, COLOURS, 0.7).repeat(MOST), MOST, { vertex: files['src/look/shaders/figure.vert.glsl'], fragment: files['src/look/shaders/figure.frag.glsl'] });
      figure.sun.set(island.sun.x, island.sun.y + 0.25, island.sun.z).normalize(); shared.figures.add(figure.object); shared.prepare(figure.object).catch(() => {});
    }
    const beakOf = ({ rig, entry }) => rig.point(rig.index.head, entry.animal.beak), wet = (x, z) => island.waterAt(x, z) - island.floor(x, z) > 0.03;
    const undo = core.on('fish', ({ how, x, z, me }) => {
      if (me?.rig && x === undefined) [x, , z] = beakOf(me);
      const water = wet(x, z), ring = (size, wait = 0) => water && shared.ripple?.('ring', x, z, { size, lasts: 1.5, wait });
      if (how === 'near') { ring(0.8); if (water) shared.ripple?.('bubbles', x, z, { size: 0.3, lasts: 1.2 }); return; }
      ring(1.3); ring(2, 0.14); core.emit('drip', { x, z, size: how === 'missed' ? 0.35 : 0.5 });
      if (how === 'missed') return;
      if (how === 'jumps') { if (shown.length >= MOST) shown.shift(); shown.push({ x, z, t: 0, yaw: (x * 7 + z * 13) % 6.28, me: null }); return; }
      const near = shown.find((fish) => !fish.me && span(fish.x - x, fish.z - z) < 2.5); // the one that has just jumped, or one out of the water
      if (near) Object.assign(near, { me, held: 0, from: [near.px, near.py, near.pz] }); else { if (shown.length >= MOST) shown.shift(); shown.push({ x, z, t: 0, yaw: 0, me, held: 0.1, from: null }); }
    });

    return {
      get count() { return shown.length; },
      frame(dt) {
        if (!figure) return;
        if (state.mode !== 'play') dt = 0;
        for (let i = shown.length - 1; i >= 0; i--) {
          const fish = shown[i], { me } = fish; fish.t += dt; if (me) fish.held += dt;
          if (me ? fish.held > GULP || !me.rig : fish.t > AIR) { shown.splice(i, 1); if (!me) core.emit('drip', { x: fish.x, z: fish.z, size: 0.4 }); }
        }
        figure.count = shown.length;
        shown.forEach((fish, i) => {
          const { me, t, yaw } = fish, u = t / AIR, y = island.waterAt(fish.x, fish.z);
          let size = 1.5;
          if (me) { // across the beak, wriggling, then head first down its throat
            const [bx, by, bz] = beakOf(me), k = fish.from ? clamp(fish.held / 0.07) : 1, down = clamp((fish.held - 0.62) / 0.36), [hx, hy, hz] = me.rig.point(me.rig.index.head, me.rig.skull);
            at.set(mix(mix(fish.from?.[0] ?? bx, bx, k), hx, down), mix(mix(fish.from?.[1] ?? by, by, k), hy, down), mix(mix(fish.from?.[2] ?? bz, bz, k), hz, down));
            size *= me.size * (1 - 0.65 * down); e.set(0.5 * Math.sin(fish.held * 34) * (1 - down) - down, me.at.yaw + mix(1.4, 0, down), 0);
          } else { at.set(fish.x + Math.sin(yaw) * (0.5 - u) * 0.7, y + HIGH * 4 * u * (1 - u) - 0.1, fish.z + Math.cos(yaw) * (0.5 - u) * 0.7); e.set((0.5 - u) * 2.3, yaw, 0.3 * Math.sin(t * 30)); }
          [fish.px, fish.py, fish.pz] = [at.x, at.y, at.z];
          m.compose(at, turn.setFromEuler(e), one.setScalar(size)); figure.bones[i].copy(m);
        });
      },
      stop() { undo(); figure?.dispose(); },
    };
  },
};
