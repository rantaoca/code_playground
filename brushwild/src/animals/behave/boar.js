// How a boar spends its day, for now: it stands, sniffs and looks around, wanders near its home, notices you, and trots
// off when you come too close. Follow it and it turns to fight. Everything it has to remember is plain data in me.state, so it can be saved.
const NOTICE = 10, LOSE = 15, CLOSE = 4.2;

export default function boar(me, { you, mover, random, dt, provoke }) {
  const { state, at } = me, { home, roam } = state, far = you ? Math.hypot(you.x - at.x, you.z - at.z) : 1e9;
  state.left -= dt;
  if (state.chased) state.chased = Math.max(0, state.chased - dt / 30); // it forgets

  // A new thing to do, for some seconds.
  const start = (doing, seconds) => { state.doing = doing; state.left = seconds; };
  const wander = (x, z, reach, pace) => {
    for (let i = 0; i < 12; i++) {
      const w = random() * Math.PI * 2, r = reach * Math.sqrt(random()), px = x + Math.cos(w) * r, pz = z + Math.sin(w) * r;
      if (Math.hypot(px - at.x, pz - at.z) > 2 && mover.free(px, pz, 0.7)) { me.go(px, pz, pace); return true; }
    }
    return false;
  };

  if (state.doing === 'away') {
    if (me.left < 0.7 || state.left < 0) { me.stop(); start('watch', 2 + random() * 2); }
    return;
  }
  if (state.doing === 'watch') {
    me.watch(you && { x: you.x, y: you.y + 1.5, z: you.z });
    me.face(you ? Math.atan2(at.x - you.x, at.z - you.z) : null);
    if (far < CLOSE && state.left < 1.6) {
      // Some lose their patience sooner than others. One you let go never fights again.
      state.temper ??= 1.2 + random() * 1.4; state.chased = (state.chased ?? 0) + 1;
      if (provoke && !state.spared && state.chased > state.temper) { state.chased = 0; provoke(); return; }
      // Away from you, but not far from home.
      const dx = (at.x - you.x) / far, dz = (at.z - you.z) / far;
      if (wander(at.x + dx * 9 + (home.x - at.x) * 0.3, at.z + dz * 9 + (home.z - at.z) * 0.3, 3.5, far < 2.6 ? 'run' : 'trot')) { me.watch(null); start('away', 7); }
      return;
    }
    if (far > LOSE || (state.left < -9 && far > CLOSE + 2)) { me.watch(null); me.mood('calm'); me.face(null); state.bored = far > LOSE ? 0 : 12; start('stand', 1.5); }
    return;
  }

  // Seen you.
  state.bored = Math.max(0, (state.bored ?? 0) - dt);
  if (far < CLOSE || (far < NOTICE && !state.bored)) { me.stop(); me.play('notice'); start('watch', 2.2); return; }
  if (state.doing === 'walk') { if (me.left < 0.6 || state.left < 0) { me.stop(); start('stand', 2 + random() * 4); } return; }
  if (state.left > 0) return;
  // Bored of standing: do something small, or go somewhere.
  const pick = random() * (state.walks > 1 ? 0.5 : 1); state.walks = pick < 0.5 ? 0 : (state.walks ?? 0) + 1; // it never just walks on and on
  if (pick < 0.2) { me.play('look'); start('stand', 5); } else if (pick < 0.42) { me.play('sniff'); start('stand', 4.5); } else if (pick < 0.5) { me.play('shake'); start('stand', 2.5); } else if (wander(home.x, home.z, roam, random() < 0.25 ? 'trot' : 'walk')) start('walk', 14); else start('stand', 2);
}
