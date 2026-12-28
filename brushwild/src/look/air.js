// The air of the place you are in: the colours of the sky and the mist, how far you see, and the light on things and animals.
// tuning.json "sky" has it for the whole island. A zone's file may change any of it with "air", and at its border one slowly
// becomes the other: "air": { "mist", "warm", "middle", "zenith": colours, "mistReach": metres, "light": [red, green, blue] }
// "gloom" in there has the same for a dense bank of mist or ash. Its zone says where those lie (see zones.js).
import { hex, mix } from '../lib/math.js';

const COLOURS = ['mist', 'warm', 'middle', 'zenith'], NUMBERS = 3 * COLOURS.length + 4; // then how far you see, and the light

export function makeAir(core) {
  const now = new Float32Array(NUMBERS), goal = new Float32Array(NUMBERS), air = { mist: [0, 0, 0], warm: [0, 0, 0], middle: [0, 0, 0], zenith: [0, 0, 0], mistReach: 260, light: [1, 1, 1] };
  const flat = (one) => [...COLOURS.flatMap((name) => hex(one[name])), one.mistReach, ...(one.light ?? [1, 1, 1])];
  let zones = null, all = [], deep = [], fresh = true;
  const read = () => { all = zones?.list.map(({ data }) => flat({ ...core.tuning.sky, ...data.air })) ?? [flat(core.tuning.sky)]; deep = zones?.list.map(({ data }, k) => (data.air?.gloom ? flat({ ...core.tuning.sky, ...data.air, ...data.air.gloom }) : all[k])) ?? all; fresh = true; };
  const show = () => { COLOURS.forEach((name, i) => { for (let k = 0; k < 3; k++) air[name][k] = now[i * 3 + k]; }); air.mistReach = now[NUMBERS - 4]; for (let k = 0; k < 3; k++) air.light[k] = now[NUMBERS - 3 + k]; };
  read(); now.set(all[0]); show();
  return {
    air, read,
    gloom: 0, // how deep in such a bank you are, 0 to 1
    // sees: with the effect of some foods, mist hides nothing from you. True if anything changed.
    frame(dt, scene, p, clock = 0) {
      if (scene && scene.island.zones !== zones) { zones = scene.island.zones; read(); }
      if (!fresh && !(zones?.several && p && !p.room)) return false;
      goal.fill(0);
      const sees = Boolean(p?.effect?.sees), thick = zones && p && !p.room ? zones.gloom(p.x, p.z, clock) : 0, shares = zones && p ? zones.weigh(p.x, p.z) : null, deeper = sees ? thick * 0.12 : thick;
      this.gloom += (thick - this.gloom) * (1 - Math.exp(-1.2 * dt));
      for (let k = 0; k < all.length; k++) { const share = shares ? shares[k] : k ? 0 : 1; if (share) for (let i = 0; i < NUMBERS; i++) goal[i] += mix(all[k][i], deep[k][i], deeper) * share; }
      if (sees) goal[NUMBERS - 4] = Math.max(goal[NUMBERS - 4] * 1.6, Math.min(300, goal[NUMBERS - 4] * 3));
      const soon = fresh ? 1 : 1 - Math.exp(-1.2 * dt); let far = 0;
      for (let i = 0; i < NUMBERS; i++) { const step = (goal[i] - now[i]) * soon; now[i] += step; far = Math.max(far, Math.abs(step)); }
      const changed = fresh || far > 1e-5; fresh = false;
      if (changed) show();
      return changed;
    },
  };
}
