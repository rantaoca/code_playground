// The trunk of a tall palm, for each variant: where it is at t, from 0 at the ground to 1 at its crown, in metres at size 1.
// Plants are painted from it (plants.js), and coconuts hang from its end (scene.js).
const PALMS = [{ tall: 8.6, lean: 1.5, bend: 0.6 }, { tall: 7.4, lean: 2.9, bend: 1.5 }, { tall: 9.6, lean: 0.9, bend: -0.7 }];
export const trunkOf = (variant) => { const { tall, lean, bend } = PALMS[variant]; return (t) => [lean * t * t, tall * t, bend * Math.sin(t * 2.6) * 0.5]; };
