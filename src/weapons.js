// The weapons of the two shops (ARMS in shared/fight.js), as small models, and how they are held and swung: whatever pose the
// body has, the weapon lies in the closed right hand, so it goes along with walking, running and falling by itself; a blow is
// an arm movement on top of that. For me and for everyone else (src/fights.js).
// Each model is one mesh along +y with the middle of the fist at 0; what it hits with faces +z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { box, cylinder } from './kit.js';
import { paint } from './vehicles.js';
import { M } from './materials.js';
import { ARMS, armOf } from '../shared/fight.js';
import { snapshot, blend } from './games/moves.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp01 = t => Math.min(1, Math.max(0, t)), ease = t => { t = clamp01(t); return t * t * (3 - 2 * t); };
const flat = g => (g.index ? g.toNonIndexed() : g);
const rod = (hex, r, from, to, r2 = r, n = 12) => paint(cylinder(r, to - from, n, false, r2).translate(0, from, 0), hex);
const slab = (hex, w, h, d, x, y, z) => paint(box(w, h, d).translate(x, y, z), hex);
// half a ring from (0, y) round to one side (+z), going down (way -1) or up
const hook = (hex, r, thick, y, way, wide = 1, arc = Math.PI) => paint(flat(new THREE.TorusGeometry(r, thick, 8, 16, arc)).scale(1, 1, wide).rotateY(Math.PI / 2).rotateX(way > 0 ? 0 : Math.PI).translate(0, y, r), hex);

const LOOKS = {
  // folded and tied, with a crook for a handle
  umbrella: () => [rod(0x5a3218, 0.011, -0.06, 0.07), hook(0x5a3218, 0.034, 0.011, -0.06, -1), rod(0xb9bec4, 0.005, 0.07, 0.82), rod(0x17181c, 0.016, 0.1, 0.2, 0.034), rod(0x1d1f25, 0.034, 0.2, 0.42, 0.027), rod(0x17181c, 0.027, 0.42, 0.76, 0.007), rod(0x8c2430, 0.0345, 0.235, 0.26, 0.034)],
  tsquare: () => [slab(0xd8b06c, 0.046, 0.84, 0.005, 0, 0.32, 0), slab(0x7a4a22, 0.005, 0.84, 0.0062, 0.021, 0.32, 0), slab(0x7a4a22, 0.005, 0.84, 0.0062, -0.021, 0.32, 0), slab(0x8a5527, 0.27, 0.052, 0.018, 0, 0.755, 0.004), ...[-0.012, 0.012].map(x => paint(cylinder(0.004, 0.004, 8, false).rotateX(Math.PI / 2).translate(x, 0.755, 0.013), 0xc9ccd0))],
  metre: () => [slab(0xb4bac1, 0.034, 1.0, 0.004, 0, 0.43, 0), ...[1, -1].flatMap(s => Array.from({ length: 49 }, (_, i) => { const ten = i % 5 === 4, w = ten ? 0.015 : 0.008; return slab(0x24262b, w, 0.0016, 0.0005, s * (0.017 - w / 2), -0.05 + i * 0.02, s * 0.0021); }))],
  lathi: () => [rod(0xc79a4f, 0.0165, -0.2, 1.12, 0.0145), ...Array.from({ length: 7 }, (_, i) => rod(0x8f6528, 0.0182, -0.13 + i * 0.19, -0.119 + i * 0.19, 0.0178)), rod(0x7a5320, 0.0172, -0.215, -0.2), rod(0x5b3d18, 0.015, 1.12, 1.13), rod(0x9b2a22, 0.0185, -0.065, 0.06, 0.018)],
  bat: () => {
    const g = new THREE.Shape(); g.moveTo(-0.018, 0.17); g.lineTo(-0.054, 0.26); g.lineTo(-0.054, 0.7); g.quadraticCurveTo(-0.05, 0.75, 0, 0.752); g.quadraticCurveTo(0.05, 0.75, 0.054, 0.7); g.lineTo(0.054, 0.26); g.lineTo(0.018, 0.17);
    const spine = flat(new THREE.CylinderGeometry(0.047, 0.047, 0.48, 3, 1)).rotateY(Math.PI).scale(1, 1, 0.55).translate(0, 0.47, -0.012);
    return [rod(0x1c1c1e, 0.0165, -0.13, 0.17, 0.0165), ...Array.from({ length: 9 }, (_, i) => rod(0x2c2d31, 0.0175, -0.125 + i * 0.032, -0.119 + i * 0.032)), paint(flat(new THREE.ExtrudeGeometry(g, { depth: 0.024, bevelEnabled: false, curveSegments: 6 })).translate(0, 0, -0.012), 0xe3cf9c), paint(spine, 0xd7bf88), slab(0xb3202f, 0.07, 0.11, 0.0006, 0, 0.6, 0.0124), slab(0xf6f2e6, 0.05, 0.016, 0.0006, 0, 0.6, 0.0128)];
  },
  hockey: () => [rod(0x17181c, 0.0165, -0.13, 0.2, 0.0165), paint(cylinder(0.0155, 0.62, 12, false, 0.019).scale(1, 1, 1.25).translate(0, 0.2, 0), 0x243f8f), slab(0xf6f2e6, 0.0335, 0.05, 0.043, 0, 0.55, 0), slab(0xe07b39, 0.035, 0.018, 0.046, 0, 0.6, 0), hook(0x1a2f6e, 0.052, 0.019, 0.82, 1, 1.15)],
};
const made = new Map(), LAST = ['position', 'normal', 'uv', 'color'];
/** The model of weapon number n (from 1). */
export function weapon(n) {
  const { key } = ARMS[n - 1]; let g = made.get(key);
  if (!g) { g = mergeGeometries(LOOKS[key]().map(p => { for (const k of Object.keys(p.attributes)) if (!LAST.includes(k)) p.deleteAttribute(k); return p; })); g.computeBoundingBox(); made.set(key, g); }
  const m = new THREE.Mesh(g, M.paint); m.castShadow = m.receiveShadow = true; m.userData.arm = n; return m;
}

const TILT = 0.4; // rad: a stick lies across the palm at a slant, its end a little towards the fingertips
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _d = V(), _p = V(), _x = V(), _a = V(), _b = V(), AX = V(1, 0, 0), AY = V(0, 1, 0);
// Which way a weapon in the right hand points, and which way the palm faces, on someone in their rest pose.
function gripOf(A) {
  if (A.gripAt === A.model) return A.grip;
  const at = k => A.bones['rfinger' + k].wp, along = at('2').clone().sub(A.bones.rhand.wp).normalize(), across = at('1').clone().sub(at('4')); across.addScaledVector(along, -across.dot(along)).normalize();
  const palm = V().crossVectors(along, across).multiplyScalar(-A.leftSign).normalize();
  A.gripAt = A.model; return A.grip = { dir: across.clone().multiplyScalar(Math.cos(TILT)).addScaledVector(along, Math.sin(TILT)), palm };
}
/** The weapon where the right hand is now: after every pose. mesh: a child of A.root. */
export function inHand(A, mesh) {
  const g = gripOf(A), hand = A.bones.rhand; A.root.updateMatrixWorld(true);
  _q.copy(A.root.getWorldQuaternion(_q2)).invert().multiply(hand.b.getWorldQuaternion(_q2)).multiply(_q2.copy(hand.restW).invert()); // how the hand is turned from how it is at rest
  _d.copy(g.dir).applyQuaternion(_q); _p.copy(g.palm).applyQuaternion(_q); _x.crossVectors(_d, _p);
  mesh.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _d, _p));
  // the middle of the fist: before the knuckles, where the fingers close
  mesh.position.copy(A.root.worldToLocal(hand.b.getWorldPosition(_a))).lerp(A.root.worldToLocal(A.bones.rfinger2.b.getWorldPosition(_b)), 0.86).addScaledVector(_p, 0.03);
}
/** Carrying it about: the hand closed round it, the wrist bent so that its end hangs. */
export function carryArm(A, mesh, walking = true) {
  if (walking) A.turn('rhand', AX, 0.55);
  A.curl('r', 0.95, 0.8); inHand(A, mesh);
}

// ---------------------------------------------------------------- blows
// Key poses, in the character's own space (+x to their left): the wrist, which way the weapon points, which way the palm goes,
// and how far the chest is turned (to the left). The first is wound up, the second is the moment it lands, the third past it.
const SWEEP = [ // most of them: from over the right shoulder down across to the left
  { w: [-0.36, 1.5, 0.0], d: [-0.15, 0.75, -0.6], p: [0.35, 0.25, 1], turn: -0.55 }, { w: [-0.06, 1.22, 0.5], d: [0.3, 0.12, 1], p: [1, -0.5, -0.2], turn: 0.18 }, { w: [0.24, 0.98, 0.34], d: [0.9, -0.45, 0.1], p: [0.1, -0.5, -1], turn: 0.6 }];
const HEAVE = [ // the heavy ones, with both hands: a wide blow round to the left
  { w: [-0.3, 1.3, 0.1], d: [-0.6, 0.65, -0.55], p: [-0.2, 0.3, 1], turn: -0.8 }, { w: [-0.02, 1.13, 0.46], d: [0.1, 0.02, 1], p: [1, -0.1, -0.1], turn: 0.2 }, { w: [0.24, 1.18, 0.28], d: [0.95, 0.3, -0.1], p: [-0.1, 0.1, -1], turn: 0.85 }];
const PUNCH = [{ w: [-0.2, 1.28, 0.1], turn: -0.45 }, { w: [0.02, 1.43, 0.8], turn: 0.42 }, { w: [-0.08, 1.38, 0.5], turn: 0.15 }];
const lerp3 = (a, b, k) => V(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
/** s that a blow with weapon n (0: fists) takes to see. */
export const blowTime = n => armOf(n).at + 0.42;
const snaps = new WeakMap();
/** A blow, t seconds in, on top of the pose they have; left: a punch with the left. Afterwards inHand puts the weapon there. Returns whether there is more to come. */
export function strikeArm(A, n, t, left = false) {
  const W = armOf(n), end = blowTime(n); if (t >= end) return false;
  const K = n ? (W.fells ? HEAVE : SWEEP) : PUNCH, up = W.at * 0.55, past = W.at + 0.13, L = A.leftSign, s = left ? -1 : 1, high = A.bones.spine2.wp.y / 1.289;
  const [a, b, k] = t < up ? [K[0], K[0], 0] : t < W.at ? [K[0], K[1], ((t - up) / (W.at - up)) ** 1.6] : t < past ? [K[1], K[2], 1 - (1 - (t - W.at) / (past - W.at)) ** 2] : [K[2], K[2], 0];
  const was = snapshot(A, snaps.get(A)); snaps.set(A, was);
  const turn = (a.turn + (b.turn - a.turn) * k) * L * s; for (const [bone, f] of [['spine', 0.3], ['spine1', 0.35], ['spine2', 0.35]]) A.turn(bone, AY, turn * f); A.turn('head', AY, -turn * 0.75); A.turn('spine1', AX, 0.16 * ease(t / W.at));
  A.root.updateMatrixWorld(true);
  const drop = A.model.position.y - A.baseY, w = lerp3(a.w, b.w, k), flip = v => { v.x *= L * s; return v; }; w.y = w.y * high + drop; flip(w);
  const arm = left ? 'larm' : 'rarm', hand = left ? 'lhand' : 'rhand', side = left ? 'l' : 'r';
  if (!n) {
    const along = flip(V(0.12, 0.05 - 0.25 * (1 - k), 1).normalize()); // straight on from the forearm
    A.reach(A.limbs[arm], w, flip(V(-0.7, -0.8, -0.2)), A.limbs[hand], along, flip(V(0.35, -1, 0))); A.curl(side, 1.1, 0.9);
    // the other fist kept before the chin
    const o = left ? 'r' : 'l', m = V(0.13 * L * s, 1.3 * high + drop, 0.3); A.reach(A.limbs[o + 'arm'], m, V(0.6 * L * s, -1, 0), A.limbs[o + 'hand'], V(-0.3 * L * s, 0.9, 0.5).normalize(), V(-1 * L * s, 0, -0.3)); A.curl(o, 1.1, 0.9);
  } else {
    const D = flip(lerp3(a.d, b.d, k)).normalize(), P = flip(lerp3(a.p, b.p, k)); P.addScaledVector(D, -P.dot(D)).normalize();
    const E = V().crossVectors(P, D).multiplyScalar(L), along = D.clone().multiplyScalar(Math.sin(TILT)).addScaledVector(E, Math.cos(TILT)); // the fingers, for the weapon to point along D
    A.reach(A.limbs.rarm, w, flip(V(-0.8, -0.7, -0.2)), A.limbs.rhand, along, P); A.curl('r', 0.95, 0.8);
    if (W.fells) { // the left hand on the grip as well, below the right
      const to = w.clone().addScaledVector(D, -0.1).addScaledVector(P, 0.055); A.reach(A.limbs.larm, to, V(0.7 * L, -0.8, 0), A.limbs.lhand, along, P.clone().negate()); A.curl('l', 0.95, 0.8);
    }
  }
  blend(A, was, 1 - ease(t / Math.min(0.1, up)) * ease((end - t) / 0.24)); return true;
}
/** Hit, and still on their feet: the chest is knocked back for a moment. (dx, dy): where the blow went, seen from them: to their left, ahead. */
export function flinch(A, t, left = 0, ahead = -1) {
  const k = ease(t / 0.06) * ease((FLINCH - t) / 0.3); if (t >= FLINCH) return false;
  for (const [b, f] of [['spine', 0.12], ['spine1', 0.2], ['head', 0.16]]) { A.turn(b, AX, f * k * ahead); A.turn(b, _axis.set(0, 0, 1), -f * k * left * A.leftSign); }
  A.root.updateMatrixWorld(true); return true;
}
const FLINCH = 0.42, _axis = V();
