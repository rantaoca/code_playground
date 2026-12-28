// Six boars that walk, trot, run and attack around one spot, for the speed tests.
const PACES = ['walk', 'trot', 'run'];

export function herd(core, spot, count = 6) {
  const animals = core.get('animals'), list = Array.from({ length: count }, (_, i) => {
    const w = i / count * Math.PI * 2, r = 3 + i % 3 * 1.6;
    return { w, r, pace: PACES[i % 3], next: 2 + i, me: animals.add({ seed: 40 + i, x: spot.x + Math.cos(w) * r, z: spot.z + Math.sin(w) * r, yaw: 0 }) };
  });
  return {
    get ready() { return list.every(({ me }) => me.ready); },
    step(dt) {
      for (const one of list) {
        const { me } = one;
        if (!me.rig) continue;
        const speed = me.paces[one.pace].speed * Math.sqrt(me.size);
        one.w += speed / one.r * dt;
        me.go(spot.x + Math.cos(one.w + 0.5) * one.r, spot.z + Math.sin(one.w + 0.5) * one.r, one.pace, { blind: true, speed });
        if ((one.next -= dt) < 0) { one.next = 4; me.play('swipe', { hit: 0.9 }); }
      }
    },
    remove() { for (const { me } of list.splice(0)) animals.remove(me); },
  };
}
