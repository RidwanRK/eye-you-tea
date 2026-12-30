// Food from the shop in someone's hands, on top of whatever pose they have. As one eats here: with the right hand. A glass or a
// roll is lifted to the mouth in it; a plate lies on the left hand while the right one gathers a bite with the fingertips (or a
// fork, for pasta and meat), brings it to the mouth and goes back for more, and they chew. For me (src/shop.js) and for everyone else (src/others.js).
import * as THREE from 'three';
import { clamp, lerp } from './util.js';
import { snapshot, blend } from './games/moves.js';
import { FORK } from './food.js';
import { BITES, wayOf as kindOf } from '../shared/coins.js';

const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const bump = (t, a, b, c, d) => ease((t - a) / (b - a)) * ease((d - t) / (d - c)); // 0 until a, 1 from b to c, 0 again after d
const _x = new THREE.Vector3(1, 0, 0), _z = new THREE.Vector3(0, 0, 1);
// s from one bite or sip to the next, how many there are, and when in each it reaches the mouth
const WAYS = { drink: { every: 5.4, times: BITES.drink, at: 1.5 }, roll: { every: 4.6, times: BITES.roll, at: 1.3 }, plate: { every: 4.4, times: BITES.plate, at: 1.95 } };
const FIRST = 0.9; // s before the first
const wayOf = it => WAYS[kindOf(it)];
const KEPT = 20; // s that stationery is carried before it goes in the bag
/** s it takes to eat or drink it all */
export const lasts = it => { if (it.kept) return KEPT; const w = wayOf(it); return FIRST + w.every * w.times; };
/** How many bites they have had, t seconds in. */
export const bitten = (it, t) => { if (it.kept) return 0; const w = wayOf(it); return clamp(Math.floor((t - FIRST - w.at) / w.every) + 1, 0, w.times); };
/** Where someone is in their meal, t seconds in: which bite, s into it, and how much is left (1 .. 0). */
export function meal(it, t) {
  const w = wayOf(it), T = Math.max(0, t - FIRST), n = Math.min(w.times - 1, Math.floor(T / w.every)), u = t < FIRST ? 0 : T - n * w.every;
  return { n, u, left: 1 - (n + ease((u - w.at) / 0.4)) / w.times };
}

const ARMS = ['neck', 'head', ...['l', 'r'].flatMap(s => ['upperarm', 'forearm', 'hand', ...['0', '1', '2', '3', '4'].flatMap(f => ['', '1', '2'].map(k => `finger${f}${k}`))].map(k => s + k))];
const keep = (A, into) => { for (const k of ARMS) (into[k] ??= new THREE.Quaternion()).copy(A.bones[k].b.quaternion); };
const back = (A, from, w) => { for (const k of ARMS) A.bones[k].b.quaternion.slerp(from[k], w); };
const IN = 0.45, OUT = 0.4; // s for the arms to come up to the food, and to go down again

// A: the character (src/character.js); mesh: the food (src/food.js), a child of A.root; it: what it is (MENU); t: s since they had it
export function holdFood(A, mesh, it, t) {
  const F = A.fed ??= { at: -9, w: 0, walk: {}, held: {} }, gone = A.t - F.at; if (gone > 0.6 || gone < 0) F.w = 0; else F.w = Math.min(1, F.w + gone / IN);
  F.at = A.t; if (F.w < 1) keep(A, F.walk);
  const L = A.leftSign, { n, u, left } = meal(it, t), plate = !it.inHand, roll = it.look === 'roll', V = (x, y, z) => new THREE.Vector3(x * L, y, z), of = k => A.root.worldToLocal(A.bones[k].b.getWorldPosition(new THREE.Vector3()));
  const up = it.kept ? 0 : plate ? bump(u, 1.15, 1.85, 2.15, 2.85) : roll ? bump(u, 0.45, 1.15, 1.65, 2.35) : bump(u, 0.5, 1.35, 2.25, 3.05); // how near the mouth the hand is
  // the head comes down a little to a bite, looks at the plate in between, and goes back with a sip
  const open = it.kept ? 0 : plate ? bump(u, 1.55, 1.85, 1.95, 2.15) : roll ? bump(u, 0.8, 1.1, 1.25, 1.5) : 0.35 * bump(u, 1.1, 1.35, 2.2, 2.45), chew = plate ? bump(u, 2.1, 2.35, 3.9, 4.25) : roll ? bump(u, 1.45, 1.75, 3.9, 4.3) : 0;
  const sip = !it.kept && !plate && !roll ? bump(u, 1.2, 1.7, 2.1, 2.7) : 0, look = plate ? 0.3 * bump(u, 0, 0.45, 1.1, 1.6) * (n % 3 === 2 ? 0.5 : 1) : 0;
  A.turn('neck', _x, 0.06 * up - 0.05 * sip + look * 0.4); A.turn('head', _x, (roll ? 0.12 : plate ? 0.1 : 0.04) * up - 0.16 * sip + look * 0.6 + 0.012 * chew * Math.sin(A.t * 8.6));
  A.pose('mjaw', [[_x, 0.21 * open + chew * 0.022 * (1 + Math.sin(A.t * 8.6))]]); A.chewing = !it.kept; // blink() shuts it again
  A.root.updateMatrixWorld(true);

  // the hands go with the chest as it rises, sways and leans, the mouth is wherever the head has it
  const chest = of('spine2').sub(A.bones.spine2.wp), mouth = of('mupperlip').add(of('mbottomlip')).multiplyScalar(0.5), size = A.bones.spine2.wp.y / 1.289, at = (x, y, z) => V(x, y * size, z).add(chest);
  const rest = mesh.userData.rest;
  if (plate) {
    const along = V(-0.35, 0.02, 1).normalize(), hand = at(0.17, 1.045, 0.21);
    A.reach(A.limbs.larm, hand, V(0.7, -1, -0.35), A.limbs.lhand, along, V(0, 1, 0)); A.curl('l', 0.14, 0.1);
    A.root.updateMatrixWorld(true);
    mesh.position.copy(of('lhand')).addScaledVector(along, 0.105).add(V(0, 0.027, 0)); mesh.quaternion.identity();
    if (rest) rest.scale.set(lerp(0.5, 1, left), Math.max(0.12, left), lerp(0.5, 1, left)); rest.visible = left > 0.02;
    // the right hand: round and round on the plate to gather a bite, up to the mouth, in, and down again
    const { bite, fork } = mesh.userData, a = n * 2.4, stir = bump(u, 0.1, 0.4, 0.8, 1.15), box = it.look === 'meatBox' ? 0.03 : 0;
    const from = mesh.position.clone().add(V(-0.035 + 0.018 * Math.cos(a) + 0.014 * stir * Math.cos(u * 8), 0.03 + box + 0.014 * left + 0.03 * bump(u, 2.7, 3.1, 4.2, 4.4) + 0.006 * stir * Math.sin(u * 8), 0.02 * Math.sin(a) + 0.014 * stir * Math.sin(u * 8)));
    const to = mouth.clone().add(V(0, 0.001, fork ? 0.004 : 0.014 - 0.008 * bump(u, 1.8, 1.95, 2.05, 2.2)));
    const tip = from.lerp(to, up).add(V(-0.03, 0, 0.05).multiplyScalar(Math.sin(up * Math.PI)));
    const dir = V(lerp(0.5, 0.72, up), lerp(-0.72, 0.3, up), lerp(0.25, -0.52, up)).normalize(), palm = V(lerp(0.35, -0.3, up), lerp(-0.45, 0.4, up), -0.85), elbow = V(-0.75, lerp(-0.9, -0.75, up), -0.25);
    const tine = fork ? V(lerp(0.45, 0.62, up), lerp(-0.75, 0.12, up), lerp(0.3, -0.75, up)).normalize() : null, want = fork ? tip.clone().addScaledVector(tine, -FORK) : tip;
    const pinch = 0.42 + 0.1 * stir * Math.sin(u * 8), wrist = want.clone().addScaledVector(dir, -0.15);
    let ends; for (let i = 0; i < 3; i++) { // where the fingertips meet depends on how they are bent: put them there, then the hand is moved by what is missing
      A.reach(A.limbs.rarm, wrist, elbow, A.limbs.rhand, dir, palm); A.curl('r', pinch, 0.95); A.root.updateMatrixWorld(true);
      ends = of('rfinger12').add(of('rfinger22')).add(of('rfinger02')).multiplyScalar(1 / 3).addScaledVector(dir, 0.016); wrist.add(want).sub(ends);
    }
    if (fork) { fork.visible = true; fork.position.copy(ends).sub(mesh.position); fork.quaternion.setFromUnitVectors(_z, tine); }
    if (bite) { bite.visible = u > 0.85 && u < 2.02; bite.position.copy(fork ? ends.clone().addScaledVector(tine, FORK - 0.01) : ends).sub(mesh.position); bite.scale.setScalar(ease((u - 0.85) / 0.25) || 0.01); }
  } else {
    // a glass is tipped the further the less there is in it, about its rim at the lips; a roll points at the mouth, shorter with each bite
    const tilt = roll ? 0.12 + 0.75 * up : lerp(0.04, 0.3, up) + sip * lerp(0.95, 0.3, left), tall = roll ? 0.07 + 0.113 * lerp(0.25, 1, left) : 0.084;
    if (rest) rest.scale.y = lerp(0.25, 1, left);
    mesh.quaternion.setFromAxisAngle(_x, -tilt);
    const edge = new THREE.Vector3(0, tall, roll ? 0 : -0.033).applyQuaternion(mesh.quaternion), lips = mouth.clone().add(V(0, roll ? 0 : -0.002, roll ? 0.012 : 0.004)).sub(edge);
    const low = at(-0.13, roll ? 1.05 : 1.09, 0.3); mesh.position.copy(low).lerp(lips, up).add(V(0, 0, 0.045 * Math.sin(up * Math.PI)));
    // the fingers go round it, the thumb towards the face
    const along = V(lerp(0.5, 0.75, up), lerp(0.05, 0.2, up), lerp(0.95, 0.5, up)).normalize(), palm = V(0.9, 0, -0.45), grip = new THREE.Vector3(0, 0.045, 0).applyQuaternion(mesh.quaternion).add(mesh.position);
    const flat = palm.clone().addScaledVector(along, -palm.dot(along)).normalize();
    A.reach(A.limbs.rarm, grip.addScaledVector(along, -0.088).addScaledVector(flat, -(roll ? 0.042 : 0.047)), V(-0.8, -0.9, -0.2), A.limbs.rhand, along, palm); A.curl('r', it.kept ? 0.75 : 0.52, 0.55);
  }
  if (F.w < 1) back(A, F.walk, 1 - ease(F.w));
  keep(A, F.held); A.root.updateMatrixWorld(true);
}
// Every time they are posed with nothing in their hands: the arms go down from where the food was, instead of dropping at once.
export function letGo(A) {
  const F = A.fed; if (!F) return;
  const t = A.t - F.at; if (t < 0 || t > OUT) { A.fed = null; return; }
  back(A, F.held, 1 - ease(t / OUT)); A.root.updateMatrixWorld(true);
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
