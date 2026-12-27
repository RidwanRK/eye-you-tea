// Food from the shop in someone's right hand, on top of whatever pose they have: a glass or a roll is lifted to the mouth, from a plate
// the left hand eats. For me (src/shop.js) and for everyone else (src/others.js).
import * as THREE from 'three';
import { clamp, lerp } from './util.js';
import { snapshot, blend } from './games/moves.js';

const BITE = 3.2; // s from one bite or sip to the next
const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const _x = new THREE.Vector3(1, 0, 0);

// A: the character (src/character.js); mesh: the food, a child of A.root; it: what it is (MENU); t: s since they had it
export function holdFood(A, mesh, it, t) {
  const L = A.leftSign, roll = it.look === 'roll', u = (t % BITE) / BITE, up = t < 1 ? 0 : ease((u - 0.45) / 0.18) * ease((1 - u) / 0.2);
  const dy = A.model.position.y - A.baseY, dz = A.model.position.z, V = (x, y, z) => new THREE.Vector3(x * L, y, z);
  A.root.updateMatrixWorld(true);
  const along = it.inHand ? V(0.35, 0.1, 1).normalize() : V(0.25, 0, 1).normalize(), palm = it.inHand ? V(1, 0, -0.35) : V(0, 1, 0);
  const hand = it.inHand ? V(lerp(-0.2, -0.1, up), lerp(1.13, roll ? 1.49 : 1.47, up) + dy, lerp(0.28, roll ? 0.22 : 0.2, up) + dz) : V(-0.19, 1.08 + dy, 0.24 + dz);
  A.reach(A.limbs.rarm, hand, V(-0.8, -0.9, -0.3), A.limbs.rhand, along, palm); A.curl('r', it.inHand ? 0.5 : 0.12, it.inHand ? 0.5 : 0.1);
  if (!it.inHand && up > 0) { // plate to mouth
    const bite = ease((u - 0.62) / 0.16); A.reach(A.limbs.larm, V(lerp(0.12, 0.06, bite), lerp(1.2, 1.5, bite) + dy, lerp(0.34, 0.2, bite) + dz), V(0.9, -0.7, -0.2), A.limbs.lhand, V(-0.6, lerp(-0.3, 0.7, bite), 0.3).normalize(), V(-0.3, 0, -1)); A.curl('l', 0.6);
  }
  A.root.updateMatrixWorld(true);
  // on the palm, or in the fingers; tipped towards the mouth
  A.root.worldToLocal(A.bones.rhand.b.getWorldPosition(mesh.position)).addScaledVector(along, it.inHand ? 0.085 : 0.1).add(it.inHand ? V(0.045, roll ? -0.06 : -0.035, 0) : V(0, 0.025, 0));
  mesh.quaternion.setFromAxisAngle(_x, it.inHand ? (roll ? -0.75 : -0.55) * up : 0);
}

// Throwing a stone on the glass bridge (src/games/plaza-games.js), on top of whatever pose they have: the arm as the stone
// leaves the hand, swinging down after it. t: s since then. Returns whether there is more to come.
let was;
export function tossArm(A, t) {
  const L = A.leftSign, k = ease(t / 0.3), dy = A.model.position.y - A.baseY, V = (x, y, z) => new THREE.Vector3(x * L, y, z);
  was = snapshot(A, was); A.root.updateMatrixWorld(true);
  A.reach(A.limbs.rarm, V(lerp(-0.22, -0.08, k), lerp(1.68, 1.12, k) + dy, lerp(0.3, 0.42, k)), V(-1, -0.4, -0.2), A.limbs.rhand, V(0, lerp(0.8, -0.5, k), 1).normalize(), V(0, -1, lerp(0.8, -0.4, k))); A.curl('r', 0.15);
  blend(A, was, 1 - ease(t / 0.06) * ease((TOSS_ARM - t) / 0.3));
  return t < TOSS_ARM;
}
const TOSS_ARM = 0.7;
