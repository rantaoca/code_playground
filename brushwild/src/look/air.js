// The air of the place you are in: the colours of the sky and the mist, how far you see, and the light on things and animals.
// tuning.json "sky" has it for the whole island. A zone's file may change any of it with "air", and at its border one slowly
// becomes the other: "air": { "mist", "warm", "middle", "zenith": colours, "mistReach": metres, "light": [red, green, blue] }
import { hex } from '../lib/math.js';

const COLOURS = ['mist', 'warm', 'middle', 'zenith'], NUMBERS = 3 * COLOURS.length + 4; // then how far you see, and the light

export function makeAir(core) {
  const now = new Float32Array(NUMBERS), goal = new Float32Array(NUMBERS), air = { mist: [0, 0, 0], warm: [0, 0, 0], middle: [0, 0, 0], zenith: [0, 0, 0], mistReach: 260, light: [1, 1, 1] };
  const flat = (one) => [...COLOURS.flatMap((name) => hex(one[name])), one.mistReach, ...(one.light ?? [1, 1, 1])];
  let zones = null, all = [], fresh = true;
  const read = () => { all = zones?.list.map(({ data }) => flat({ ...core.tuning.sky, ...data.air })) ?? [flat(core.tuning.sky)]; fresh = true; };
  const show = () => { COLOURS.forEach((name, i) => { for (let k = 0; k < 3; k++) air[name][k] = now[i * 3 + k]; }); air.mistReach = now[NUMBERS - 4]; for (let k = 0; k < 3; k++) air.light[k] = now[NUMBERS - 3 + k]; };
  read(); now.set(all[0]); show();
  return {
    air, read,
    // True if anything changed.
    frame(dt, scene, p) {
      if (scene && scene.island.zones !== zones) { zones = scene.island.zones; read(); }
      if (!fresh && !(zones?.several && p && !p.room)) return false;
      goal.fill(0);
      const shares = zones && p ? zones.weigh(p.x, p.z) : null;
      for (let k = 0; k < all.length; k++) { const share = shares ? shares[k] : k ? 0 : 1; if (share) for (let i = 0; i < NUMBERS; i++) goal[i] += all[k][i] * share; }
      const soon = fresh ? 1 : 1 - Math.exp(-1.2 * dt); let far = 0;
      for (let i = 0; i < NUMBERS; i++) { const step = (goal[i] - now[i]) * soon; now[i] += step; far = Math.max(far, Math.abs(step)); }
      const changed = fresh || far > 1e-5; fresh = false;
      if (changed) show();
      return changed;
    },
  };
}
