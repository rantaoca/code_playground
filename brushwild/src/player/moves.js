// What your hands and feet do in a fight: one attack, a parry and a dodge. Pure rules in fixed steps, so the tests can
// play them. Everything lasting is plain data on the player:
//   attack  { t, x, y, n, struck, length }  the swing you are in. x and y are its way on the screen
//   guard   { from }                        the knife is up since then
//   guardAt, dodgeAt                        when the last parry and dodge counted from, until a strike has used them
//   stagger, numb, exposed                  seconds left in which you reel and can't attack, in which your hand still
//                                           rings from a hit that bounced off, and in which hits hurt more
export const FULL = 100;

export const newMoves = () => ({ health: FULL, attack: null, guard: null, guardAt: -9, dodgeAt: -9, dodgeFrom: { x: 0, z: 0 }, stagger: 0, numb: 0, exposed: 0, swings: 0 });

// A press counts from when it was made. If you were busy then, it counts from the moment you are free again.
function ask(take, action, free, clock) {
  const press = take(action, free);
  if (!press) return null;
  if (!free) { press.waited = true; return null; }
  return { ...press, from: press.waited ? clock : press.at };
}

// Before the body moves. take(action, use) gives a waiting press, and only looks at it if use is false. Returns the dodge
// to start, if any. on.swing() is told about a new attack, on.strike() when its blade arrives.
export function stepMoves(p, dt, clock, take, tuning, windows, on) {
  const { swing, guard, dodgeTime } = tuning;
  p.stagger = Math.max(0, p.stagger - dt); p.numb = Math.max(0, p.numb - dt); p.exposed = Math.max(0, p.exposed - dt);
  if (p.attack) { p.attack.t += dt; if (p.attack.t >= p.attack.length) p.attack = null; }
  if (p.guard && clock - p.guard.from > guard.rest - windows.parry.normal[0]) p.guard = null;

  const landed = !p.dodge || p.dodge.t >= dodgeTime;
  // Dodge and parry come first: they cut any attack short.
  const dodge = ask(take, 'dodge', !p.dodge, clock);
  if (dodge) { p.attack = null; p.guard = null; p.dodgeAt = dodge.from; p.dodgeFrom.x = p.x; p.dodgeFrom.z = p.z; }
  const parry = ask(take, 'parry', !dodge && landed && !p.guard, clock);
  if (parry) { p.attack = null; p.guard = { from: parry.from }; p.guardAt = parry.from; on.guard?.(); }
  const attack = ask(take, 'attack', !dodge && landed && !p.guard && !p.stagger && !p.numb && (!p.attack || p.attack.t >= p.attack.next), clock);
  if (attack) {
    const n = p.swings++;
    // Without a direction, swings go back and forth.
    p.attack = { t: clock - attack.from, x: attack.x ?? (n % 2 ? 0.94 : -0.94), y: attack.y ?? -0.34, n, struck: false, next: swing.next, length: swing.length };
    on.swing?.(p.attack);
  }
  if (p.attack && !p.attack.struck && p.attack.t >= swing.hit) { p.attack.struck = true; on.strike?.(p.attack); }
  return dodge;
}

// How fast you can walk while your hands are busy.
export const slowed = (p) => (p.stagger ? 0.25 : p.attack ? 0.5 : p.guard ? 0.45 : 1);
