// How your hands move while you eat, cut, drink, pick something up or put it down: where each hand should be at every
// moment. Everything is in metres in front of your eyes: x right, y up, -z ahead. src/player/hands.js moves the hands there.
// Where a food is cracked, scooped or bitten comes from its data file: eat.moves in data/foods.json.
import * as THREE from 'three';
import { clamp, mix, smooth, TAU } from '../lib/math.js';

export const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const one = vec(1, 1, 1);
const LEFT = 1, RIGHT = 0;
// Two hands as one bowl: how far each is from the middle, and how it is turned in and rolled over from lying flat. With the
// pose `scoop` in hands.js, the little fingers then touch along their whole length, and nothing crosses the middle.
export const CUPPED = { x: 0.0432, turn: 0.09, roll: 0.36 }, ONE_PALM = { x: 0.065, turn: 0.1, roll: 0.12 };

// The sheet of leather or map in your hand, seen from your eyes. Raised to be read it leans back, so that your left hand holds
// it with a straight wrist. Otherwise your hand carries it low, almost lying flat, so that it doesn't hide the way.
// PINCH is where the left hand is on it: the fingers behind the sheet, the thumb in front, at the lower left.
const LEAN = 0.6, SLANT = 0.62;
const sheetTurn = new THREE.Quaternion().setFromEuler(new THREE.Euler(-LEAN, 0.05, 0.035, 'YXZ')), lowTurn = new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.12, 0.3, 0.1, 'YXZ'));
const slantS = Math.sin(SLANT), slantC = Math.cos(SLANT), PLANE = 0.0215, EDGE = 0.086;
// The hand's own axes on the sheet: x along (-c, s, 0), its back away from you, its fingers up and to the right.
const pinchTurn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(vec(-slantC, slantS, 0), vec(0, 0, -1), vec(-slantS, -slantC, 0)));
const pinchAt = vec(-0.064, -0.136, -PLANE).addScaledVector(vec(-slantC, slantS, 0), -0.02).addScaledVector(vec(-slantS, -slantC, 0), EDGE);
export const PINCH = new THREE.Matrix4().compose(pinchAt, pinchTurn, vec(1, 1, 1));
const turned = new THREE.Quaternion(), place = vec(), carried = vec();
// Where the sheet is on a screen of this shape. up is 0 when your hand carries it low, 1 when it is raised.
export const sheetAt = ({ spread, low, back }, out, up = 1) => {
  const wide = clamp((spread - 0.12) / 0.13);
  place.set(mix(0.004, -0.05, wide), mix(-0.105, -0.072, wide), mix(-0.44, -0.462, wide)); // all of it in the picture, also on a phone on its side
  carried.copy(pinchAt).applyQuaternion(lowTurn).negate(); carried.x -= spread * 0.96; carried.y += low - 0.012; carried.z += back - 0.04;
  return out.compose(carried.lerp(place, up), turned.slerpQuaternions(lowTurn, sheetTurn, up), one);
};

// Where the knife hand waits while you read: in front of the sheet's plane and beside it, or below the picture on a narrow screen.
export const asideOf = ({ spread, low, back }, out) => { const wide = clamp((spread - 0.12) / 0.13); return out.set(spread + 0.06, low - mix(0.24, 0.06, wide), back + mix(0.17, 0.02, wide)); };

// How high the blade is above what it knocks on, this long before (below 0) or after the knock.
const blow = (t) => (t < -0.3 ? 0.055 : t < -0.09 ? mix(0.055, 0.105, smooth(-0.3, -0.09, t)) : t < 0 ? mix(0.105, 0, (t + 0.09) / 0.09) : mix(0, 0.055, smooth(0.03, 0.2, t)));

export function makeDoing() {
  // What the hands should do now, and how the thing looks: cut open, its lid (0 to 1 on its way), a piece on the knife, gone.
  /** @type {any} */
  const out = { left: null, right: null, halves: 0, knife: true, opens: false, open: false, lid: 0, bite: 0, winds: 0, water: 0, ripple: 0, cups: false, both: true, gone: false, catches: false };
  /** @type {any[]} */ const hands = [{ at: vec(), turn: [0, 0, 0], tip: null, reach: 0, rate: 26, point: vec() }, { at: vec(), turn: [0, 0, 0], reach: 0 }];
  const work = vec(), spot = vec();

  // now: shared.doing. thing: the middle of what the left hand holds, seen from your eyes, and up: which way it opens.
  // frame: { spread, low, back }, where hands rest on this screen. lefty: whether the left hand holds something.
  // sheet: where the open map is, and tip: where on it the knife cuts now, { x, y, up }. wall: where it cuts into the door.
  return function doing(now, { thing, frame, food, tuning, lefty, target, sheet, tip, wall }) {
    const { spread, low, back } = frame, { t } = now, [right, left] = hands;
    out.left = out.right = null; right.ahead = false; out.knife = true; out.open = out.opens = false; out.lid = out.bite = out.winds = out.water = out.ripple = out.halves = 0; out.cups = false; out.gone = out.catches = false;
    right.tip = null; right.bent = left.bent = false; right.reach = 0; right.rate = 26;
    // In front of you, where both hands meet to work. Wide screens show less below, so there it is lower down.
    const wide = clamp((spread - 0.12) / 0.13);
    work.set(-0.05 - 0.018 * wide, low * 0.74 - 0.01 - 0.045 * wide, back);
    const knock = (height, slant = 0) => { // the blade lies across the thing, its edge down
      out.right = right; right.point.set(thing.x + 0.004, thing.y + 0.05 + height, thing.z + 0.012 + height * 0.3); right.reach = 0.135;
      right.tip = [-0.95, -0.25 + slant + height * 2.4, 0.1];
    };

    if (now.what === 'eat' && food) {
      const { moves } = food.eat, last = moves.at(-1)[1] + 0.25;
      const torn = moves.find(([what]) => what === 'tear')?.[1];
      if (torn) { // both hands pull it apart, then you eat one half after the other. The knife is at your belt meanwhile
        const [, one, two] = moves.map(([, when]) => when), { long } = now, gone = smooth(0, 0.24, t) * (1 - smooth(long - 0.24, long, t));
        out.knife = t < 0.24 || t > long - 0.24; out.open = t >= torn; out.opens = t >= torn - 0.1; out.halves = t < 0.24 || t > two + 0.12 ? 0 : 1; out.gone = t > one + 0.12;
        const up = (when) => smooth(when - 0.42, when - 0.08, t) * (1 - smooth(when + 0.14, when + 0.4, t)), pull = smooth(torn - 0.28, torn - 0.04, t) * 0.35 + 0.65 * smooth(torn - 0.02, torn + 0.14, t), strain = Math.sin(t * 46) * 0.0022 * smooth(torn - 0.3, torn - 0.1, t) * (t < torn ? 1 : 0);
        for (const hand of [left, right]) {
          const side = hand === left ? -1 : 1, eats = up(hand === left ? one : two);
          hand.at.set((side > 0 ? 0.017 + 0.035 * pull : -0.052) + 0.028 * pull * side + strain * side, work.y + 0.02 * pull, work.z);
          hand.turn = [mix(0.3, 0.5, eats), -(0.25 - 0.3 * pull) * -side, (Math.PI - 0.12 - 0.35 * pull) * -side];
          if (hand === left) { hand.at.lerp(spot.set(-0.034, -0.235, -0.27), eats); hand.at.y -= 0.34 * smooth(one + 0.2, one + 0.5, t); } else { hand.at.lerp(spot.set(0.034, -0.235, -0.27), eats); hand.at.y -= 0.36 * Math.max(1 - smooth(0.24, torn - 0.26, t), gone > 0 && t > two ? smooth(two + 0.3, long - 0.24, t) : 0); }
          if (hand === right && out.knife) { hand.at.set(spread, low - 0.34 * gone, back); hand.turn = [0.42, 0.42, -1.18]; }
        }
        out.left = left; out.right = right;
        return out;
      }
      out.left = left; left.turn = [0.3, -0.25, Math.PI - 0.12]; left.at.copy(work);
      const cracked = moves.find(([what]) => what === 'split' || what === 'roll')?.[1] ?? 0;
      out.open = Boolean(food.open) && t >= cracked; out.opens = Boolean(food.open) && t >= cracked - 0.14; // your fingers make room first
      out.lid = out.open && cracked ? clamp((t - cracked) / 0.45) : 0;
      // The move that is nearest in time decides.
      let i = 0;
      while (i < moves.length - 1 && t > moves[i][1] + (moves[i][0] === 'scoop' ? 0.62 : 0.2)) i++;
      const [what, when] = moves[i], from = t - when;
      if (what === 'knock' || what === 'split') { knock(blow(from)); left.at.y -= 0.012 * Math.max(0, 1 - Math.abs(from - 0.03) / 0.06); } else if (what === 'scoop') {
        // The tip digs in, then carries a piece to your mouth.
        const dig = smooth(-0.32, -0.06, from) * (1 - smooth(0.08, 0.36, from)), eat = smooth(0.1, 0.42, from) * (1 - smooth(0.5, 0.75, from));
        out.right = right; right.reach = 0.232;
        right.point.set(mix(thing.x + 0.035, thing.x - 0.004 + 0.012 * Math.sin(from * 22) * dig, dig), thing.y + mix(0.075, 0.012, dig), thing.z + 0.01);
        spot.set(0.0, -0.165, -0.25); right.point.lerp(spot, eat);
        right.tip = [-0.93, mix(-0.28, -0.05, eat), mix(-0.05, 0.1, eat)];
        out.bite = from > 0.02 && from < 0.46 ? 1 : 0;
      } else if (what === 'pop') { // a string is held over your mouth, and eaten from below
        const up = Math.max(smooth(-0.6, -0.14, from) * (1 - smooth(0.24, 0.55, from)), i ? 0.45 * (1 - smooth(0.24, 0.55, from)) : 0);
        left.at.set(mix(-spread + 0.02, -0.05, up), mix(low + 0.125, 0.0, up), mix(back, back + 0.03, up)); left.turn = [mix(0.74, 0.66, up), mix(-0.55, -0.8, up), mix(1.14, 1.16, up)];
      } else if (what === 'roll') { // your fist goes round and winds it up: the ends get shorter until all of it is in your hand
        const w = smooth(-0.6, 0, from) * TAU * 2, on = smooth(-0.6, -0.42, from) * (1 - smooth(-0.04, 0.12, from));
        left.at.x += (0.024 * Math.sin(w) - 0.035) * on; left.at.y += 0.022 * (1 - Math.cos(w)) * on; left.turn = [0.2 + 0.22 * Math.cos(w) * on, -0.5 + 0.2 * Math.sin(w) * on, 1.25 + 0.42 * Math.sin(w) * on];
        out.winds = smooth(-0.55, 0, from);
        out.right = right; right.at.set(spread + 0.05, low * 1.2, back + 0.02); right.turn = [0.42, 0.42, -1.18]; // out of the way
      } else { // sip, bite and chew bring the food itself to your mouth
        const up = smooth(-0.55, -0.12, from) * (1 - smooth(0.3, 0.6, from));
        spot.set(-0.034, -0.235, -0.27); left.at.lerp(spot, up); left.turn = food.hold.way === 'grip' ? [mix(0.2, 0.45, up), -0.5, 1.25] : [mix(0.3, what === 'sip' ? 0.8 : 0.5, up), -0.25, Math.PI - 0.12];
        out.right = right; right.at.set(spread + 0.05, low * 1.2, back + 0.02); right.turn = [0.42, 0.42, -1.18];
      }
      // What is left is thrown aside, out of sight.
      if (t > last) { const away = smooth(0, 0.3, t - last); left.at.x -= 0.1 * away; left.at.y -= 0.34 * away; out.gone = t > last + 0.3 || !food.open || food.eat.all === true; out.right = null; }
    } else if (now.what === 'cut' && food) {
      const { chops, done } = tuning.cut;
      out.left = left; left.turn = [0.36, -0.25, Math.PI - 0.1]; left.at.copy(work);
      out.open = Boolean(food.open) && t >= chops[0]; out.opens = Boolean(food.open) && t >= chops[0] - 0.14; out.lid = out.open ? clamp((t - chops[0]) / 0.45) : 0;
      let near = chops[0];
      for (const one of chops) if (Math.abs(t - one) < Math.abs(t - near) || (one > near && t > near + 0.13)) near = one;
      if (t < done + 0.12) { knock(blow(t - near) * 0.8 - (food.torn ? 0.012 : near > chops[0] ? 0.036 : 0.004), 0.06); left.at.y -= 0.01 * Math.max(0, 1 - Math.abs(t - near - 0.03) / 0.06); }
    } else if (now.what === 'whack' && target) {
      // The blade is drawn back to the side and strikes the trunk, twice. Then the left hand opens for what falls.
      const { hits, loose, caught } = tuning.whack, n = t > hits[0] + 0.1 ? 1 : 0, from = t - hits[n], ready = n ? smooth(-0.22, -0.1, from) : smooth(0.02, hits[0] - 0.1, t);
      const away = from < -0.09 ? ready : from < 0 ? 1 - ((from + 0.09) / 0.09) ** 2 : 0.35 * smooth(0, 0.12, from);
      if (t < hits[1] + 0.3) {
        // Along the line of sight the hand goes only as far as the arm is long.
        out.right = right; right.point.copy(target).multiplyScalar(Math.min(1, 0.56 / Math.max(0.01, -target.z))).add(spot.set(0.26 * away, 0.08 * away, 0.12 * away)); right.reach = 0.15; right.rate = from > -0.1 && from < 0.03 ? 90 : 34;
        right.tip = [-0.9 + 1.3 * away, 0.34 + 0.5 * away, -0.3 - 0.1 * away];
      }
      const up = smooth(hits[1] - 0.05, loose + 0.22, t) * (1 - smooth(caught + 0.04, now.long, t)), dips = Math.max(0, 1 - Math.abs(t - caught - 0.05) / 0.09);
      if (t > hits[1] - 0.05) { out.left = left; left.at.set(mix(-spread, -spread * 0.62, up), mix(low, low * 0.6, up) - 0.035 * dips, mix(back, back - 0.03, up)); left.turn = [0.36, -0.34, Math.PI - 0.3]; out.catches = true; }
    } else if (now.what === 'drink') {
      // The knife goes to your belt, and your hands meet in the water.
      const { cups, sips } = tuning.drink, { long } = now, away = smooth(0, 0.28, t) * (1 - smooth(long - 0.22, long, t)), hidden = t > 0.3 && t < long - 0.24;
      out.knife = !hidden; out.cups = hidden;
      let dip = 0, sip = 0;
      cups.forEach((cup, i) => { dip = Math.max(dip, smooth(cup - 0.42, cup - 0.05, t) * (1 - smooth(cup + 0.1, cup + 0.4, t))); sip = Math.max(sip, smooth(cup + 0.22, sips[i] - 0.06, t) * (1 - smooth(sips[i] + 0.24, sips[i] + 0.5, t))); if (t > cup && t < sips[i] + 0.2) out.water = 1 - 0.85 * smooth(sips[i] - 0.08, sips[i] + 0.2, t); out.ripple += clamp((t - cup) / 0.55) % 1; });
      // Both hands are one bowl that moves and tilts as a whole. It forms on its way up and parts again out of sight.
      const both = out.both = !lefty, apart = 0.05 * (1 - smooth(0.36, 0.56, t)), sunk = 0.3 * (1 - smooth(0.3, 0.54, t) + smooth(long - 0.5, long - 0.26, t));
      const { x, turn, roll } = both ? CUPPED : ONE_PALM, y = mix(mix(low * 0.86, low * 1.05, dip), low * 0.8, sip) - sunk, z = mix(mix(back, back - 0.1, dip), back + 0.08, sip), tilt = mix(0.12 - 0.3 * dip, 0.2, sip);
      for (const hand of both ? [RIGHT, LEFT] : [RIGHT]) {
        const one = hands[hand], mirror = hand === LEFT ? -1 : 1;
        if (hidden) { one.bent = true; one.at.set((x + apart) * mirror, y, z); one.turn = [tilt, turn * mirror, (roll - Math.PI) * mirror, 'XYZ']; } else {
          one.at.set(hand === RIGHT ? spread : -spread, low - 0.34 * away, back); one.turn = hand === RIGHT ? [0.42, 0.42, -1.18] : [0.42, -0.2, 0.95];
        }
        out[hand === RIGHT ? 'right' : 'left'] = one;
      }
      // What you hold stays out of the way.
      if (!both) { out.left = left; left.bent = false; left.turn = null; left.at.set(-spread * 1.12, low * 1.06, back); }
    } else if (now.what === 'etch' && wall) {
      // Along the line of sight the hand goes only as far as the arm is long, as at a palm.
      if (!now.made) { out.right = right; right.point.copy(wall).multiplyScalar(Math.min(1, 0.58 / Math.max(0.01, -wall.z))); right.reach = 0.225; right.ahead = true; right.tip = [-0.84, -0.32, -0.44]; right.rate = now.share > 0.01 ? 70 : 5 + 17 * smooth(0, 0.4, t); }
    } else if (now.what === 'score' || now.what === 'engrave') {
      if (now.made) { out.right = right; asideOf(frame, right.at); right.turn = [0.42, 0.42, -1.18]; } else if (sheet && tip) {
        // The point of the knife follows the line, its handle towards you and out of the way.
        out.right = right; right.point.set(tip.x, tip.y, 0.001 + 0.011 * tip.up).applyMatrix4(sheet); right.reach = 0.235;
        right.tip = [-0.95, -0.12, -0.24]; right.rate = now.share > 0.01 ? 85 : 26;
      }
    } else if ((now.what === 'pick' || now.what === 'give') && target) {
      // Straight to the thing, as far as your arm goes.
      const picked = now.what === 'give' ? 0.38 : tuning.hand.picked, go = t < picked ? smooth(0, picked, t) : 1 - smooth(picked + 0.04, now.long, t);
      spot.copy(target); if (spot.length() > 0.5) spot.setLength(0.5);
      spot.x = clamp(spot.x, -spread * 1.2, spread * 0.4) - 0.01; spot.y = clamp(spot.y, low * 0.95, -0.03); spot.z = Math.min(spot.z, back + 0.02);
      out.left = left; left.at.set(-spread, low, back).lerp(spot, go); left.turn = [mix(0.35, -0.1, go), mix(-0.2, -0.1, go), mix(0.95, 1.25, go)]; left.bent = go > 0.1;
    } else if (now.what === 'listen') { // close to your ear, where you can still see it
      const up = smooth(0, 0.45, t) * (1 - smooth(now.long - 0.5, now.long, t));
      out.left = left; left.at.set(mix(-spread, -spread * 0.86, up), mix(low, -0.085, up), mix(back, back + 0.13, up)); left.turn = [mix(0.35, 0.75, up), mix(-0.2, 0.25, up), mix(0.95, 1.05, up)];
    } else if (now.what === 'drop') {
      const { dropped } = tuning.hand, go = t < dropped ? smooth(0, dropped, t) : 1 - smooth(dropped + 0.05, now.long, t);
      out.left = left; left.at.set(mix(-spread, -spread * 0.72, go), low - 0.02 * go, back - 0.13 * go); left.turn = null;
    }
    return out;
  };
}
