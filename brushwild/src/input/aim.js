// What a finger touches in the picture: an animal, or your left hand with what it holds. Everything is in CSS pixels.
import * as THREE from 'three';
import { SHEET } from '../quest/chart.js';

const v = new THREE.Vector3();
// Where a point of the world is on the screen, how far ahead it is, and how many pixels a metre is there.
function project({ matrixWorldInverse, projectionMatrix: { elements: e } }, x, y, z) {
  v.set(x, y, z).applyMatrix4(matrixWorldInverse);
  const w = Math.max(0.05, -v.z);
  return { x: (0.5 + v.x * e[0] / w * 0.5) * innerWidth, y: (0.5 - v.y * e[5] / w * 0.5) * innerHeight, ahead: -v.z, metre: e[5] / w * innerHeight / 2 };
}

// The animal under this point of the screen, or null. Generous, since it moves.
export function animalAt(core, x, y) {
  let best = null, near = 14;
  for (const me of core.get('animals')?.list ?? []) {
    if (!me.rig || me.state.lies !== undefined) continue;
    const at = project(core.shared.camera, me.at.x, me.rig.y + 0.5 * me.size, me.at.z);
    if (at.ahead > 0.2 && at.ahead < near && Math.hypot(x - at.x, y - at.y) < Math.max(34, 0.72 * me.size * at.metre + 14)) { best = me; near = at.ahead; }
  }
  return best;
}

// The part of the screen that belongs to your left hand while it holds something: the hand, the arm below it, and all of an
// open sheet. Null with an empty hand.
export function handArea({ state, shared: { camera, leftHand, sheet, raised } }) {
  if (!state.hands.left || !leftHand) return null;
  const at = project(camera, leftHand.x, leftHand.y, leftHand.z), r = Math.max(84, 0.1 * at.metre), area = { left: at.x - r, right: at.x + r, top: at.y - r, bottom: innerHeight, x: at.x, y: at.y };
  if (raised && sheet) for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    v.set(x * SHEET.wide / 2, y * SHEET.tall / 2, 0).applyMatrix4(sheet);
    const corner = project(camera, v.x, v.y, v.z);
    area.left = Math.min(area.left, corner.x); area.right = Math.max(area.right, corner.x); area.top = Math.min(area.top, corner.y);
  }
  return area;
}
export const within = (area, x, y) => Boolean(area) && x > area.left && x < area.right && y > area.top && y < area.bottom;
