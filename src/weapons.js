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
const runs = new WeakMap();
/** Carrying it about: the hand closed round it, the wrist bent so that its end hangs. */
export function carryArm(A, mesh, walking = true) {
  const w = walking ? clamp01((A.lastSpeed - 2) / 1.5) * A.walkW * (1 - A.air) : 0; // running, the arm is that of someone recorded running with a sword
  if (walking) A.turn('rhand', AX, 0.55);
  if (w > 0.01) { let p = runs.get(A); if (!p) runs.set(A, p = A.motion.pose()); A.motion.sample('armed', A.phase, p); for (const k of ['rclavicle', 'rupperarm', 'rforearm', 'rhand']) A.bones[k].b.quaternion.slerp(_q.fromArray(p.q, A.motion.bones.indexOf(k) * 4), w); }
  A.curl('r', 0.95, 0.8); inHand(A, mesh);
}

// ---------------------------------------------------------------- blows
/** s that a blow with weapon n (0: fists) takes to see. */
export const blowTime = n => armOf(n).at + 0.42;
// Every blow is a recording (scripts/mixamo.js), from the fist or weapon drawn back until after it has landed.
// The feet stay where they are and pivot on their balls, as the hips and knees turn into it; on the move, the hips and legs go on
// walking instead. Those recorded stood sideways on and turned a long way (the chest up to 110 degrees), which wrings the waist of someone
// standing square: so they turn by TURN of that, and the arms swing further by what is missing, to land where they did.
// drawn, lands: s into the recording at which it is drawn back, and at which it lands
const PUNCH = { drawn: 0.31, lands: 0.53 }, SLASH = { clip: 'slash', drawn: 0.64, lands: 0.86 }, HEAVE = { clip: 'heave', drawn: 2.24, lands: 2.59 }; // punchL, and punchR, its mirror image; the light weapons; the heavy ones, with both hands
const CROUCH = 0.05; // m the hips go down at most: the recording stands with its feet wide apart, we do not
const TURN = 0.6, KNEES = 0.75, PIVOT = 0.6; // of the turn of the hips, how much the knees and the feet go along with
const RAISE = 0.1, TRUNK = ['neck', 'head', ...['l', 'r'].flatMap(s => ['clavicle', 'upperarm', 'forearm', 'hand'].map(k => s + k))];
const blows = new WeakMap(), _h = V(), _hip = new THREE.Quaternion(), _spine = new THREE.Quaternion(), _still = new THREE.Quaternion();
// which way a bone faces (radians to the left of ahead), next to how it is at rest
const yawOf = (A, k) => { const B = A.bones[k]; _f.set(0, 0, 1).applyQuaternion(A.root.getWorldQuaternion(_q).invert().multiply(B.b.getWorldQuaternion(_q2)).multiply(_q2.copy(B.restW).invert())); return Math.atan2(_f.x, _f.z); };
const _f = V(), _y = new THREE.Quaternion();
const leg = () => ({ at: V(), ball: V(), foot: new THREE.Quaternion(), thigh: new THREE.Quaternion() }), SIDES = ['l', 'r'];
/** A blow with weapon n, t seconds in, on top of the pose they have; left: a punch with the left. Afterwards inHand puts the weapon there. Returns whether there is more to come. */
export function strikeArm(A, n, t, left = false) {
  const W = armOf(n), at = W.at, end = blowTime(n), R = !n ? PUNCH : W.fells ? HEAVE : SLASH; if (t >= end) return false;
  A.face?.feel('effort');
  let S = blows.get(A); if (!S) blows.set(A, S = { pose: A.motion.pose(), was: snapshot(A), last: snapshot(A), from: snapshot(A), t: Infinity, seen: -1, chained: false, legs: { l: leg(), r: leg() } });
  if (t < S.t) { S.chained = A.t - S.seen < 0.15; if (S.chained) [S.from, S.last] = [S.last, S.from]; } // straight after another: from where that one had got to
  S.t = t; S.seen = A.t; A.root.updateMatrixWorld(true); snapshot(A, S.was);
  for (const s of SIDES) { const g = S.legs[s], f = A.bones[s + 'foot'].b; A.root.worldToLocal(f.getWorldPosition(g.at)); f.getWorldQuaternion(g.foot); A.root.worldToLocal(A.bones[s + 'toe0'].b.getWorldPosition(g.ball)); A.bones[s + 'thigh'].b.getWorldQuaternion(g.thigh); }
  const faced = yawOf(A, 'pelvis');
  const M = A.motion, s = t < at ? R.drawn + (R.lands - R.drawn) * t / at : R.lands + t - at, p = n ? M.moment(R.clip, s, S.pose) : M.sample(left ? 'punchL' : 'punchR', s / M.clips.punchL.secs, S.pose), q = (k, out) => out.fromArray(p.q, M.bones.indexOf(k) * 4);
  const still = (1 - clamp01(A.walkW)) * (1 - clamp01(A.air)), pelvis = A.bones.pelvis.b;
  _still.copy(pelvis.quaternion); for (const k of ['pelvis', 'spine', 'spine1', 'spine2', ...TRUNK]) q(k, A.bones[k].b.quaternion);
  A.root.updateMatrixWorld(true); const hips = yawOf(A, 'pelvis'), less = (TURN - 1) * yawOf(A, 'spine2');
  A.turn('pelvis', AY, (TURN - 1) * hips); A.bones.pelvis.b.updateMatrixWorld(true); A.turn('spine1', AY, less - (TURN - 1) * hips); A.bones.spine1.b.updateMatrixWorld(true);
  for (const s of SIDES) A.turn(s + 'upperarm', AY, -Math.max(-0.5, Math.min(0.5, less)));
  // on the move: the hips as they were, the chest facing as it does now
  const chest = A.bones.spine.b; chest.getWorldQuaternion(_spine); pelvis.quaternion.slerp(_still, 1 - still); pelvis.updateMatrixWorld(true); chest.quaternion.copy(pelvis.getWorldQuaternion(_hip).invert().multiply(_spine));
  _h.set(p.hip[0] * A.size, A.baseY + p.hip[1] * A.size, p.hip[2] * A.size); _h.y = Math.min(Math.max(_h.y, A.model.position.y - CROUCH), A.model.position.y); A.model.position.lerp(_h, still);
  // their eyes stay on whom they hit, however far the chest turns
  A.root.updateMatrixWorld(true); const H = A.bones.head; _h.set(0, 0, 1).applyQuaternion(A.root.getWorldQuaternion(_hip).invert().multiply(H.b.getWorldQuaternion(_spine)).multiply(_spine.copy(H.restW).invert()));
  A.turn('head', AY, -0.8 * Math.atan2(_h.x, _h.z)); // not the neck: the arms hang from it
  if (n) { A.curl('r', 0.95, 0.8); A.curl('l', W.fells ? 0.95 : 0.5, W.fells ? 0.8 : 0.3); if (W.fells) bothHands(A); } else { A.curl('l', 1.1, 0.9); A.curl('r', 1.1, 0.9); }
  const up = ease(t / RAISE); if (S.chained) blend(A, S.from, 1 - up);
  blend(A, S.was, 1 - (S.chained ? 1 : up) * ease((end - t) / 0.24));
  A.root.updateMatrixWorld(true);
  const turned = yawOf(A, 'pelvis') - faced;
  for (const s of SIDES) { // the legs hang from the spine: back to where they were pointing, and round with the hips; then the feet to where they stood
    const g = S.legs[s], T = A.bones[s + 'thigh'].b; T.quaternion.copy(T.parent.getWorldQuaternion(_hip).invert().multiply(_y.setFromAxisAngle(AY, turned * KNEES)).multiply(g.thigh)); T.updateMatrixWorld(true);
    _y.setFromAxisAngle(AY, turned * PIVOT); A.legTo(s, g.at.sub(g.ball).applyQuaternion(_y).add(g.ball), g.foot.premultiply(_y));
  }
  A.root.updateMatrixWorld(true); snapshot(A, S.last); return true;
}
// The left hand on the grip of what the right one holds as well, just below it.
const held = new THREE.Object3D();
function bothHands(A) {
  inHand(A, held); const D = V(0, 1, 0).applyQuaternion(held.quaternion), P = V(0, 0, 1).applyQuaternion(held.quaternion), L = A.leftSign;
  const along = D.clone().multiplyScalar(Math.sin(TILT)).addScaledVector(V().crossVectors(P, D), L * Math.cos(TILT));
  A.reach(A.limbs.larm, A.root.worldToLocal(A.bones.rhand.b.getWorldPosition(V())).addScaledVector(D, -0.1).addScaledVector(P, 0.055), V(0.7 * L, -0.8, 0), A.limbs.lhand, along, P.negate()); A.curl('l', 0.95, 0.8);
}
/** Hit, and still on their feet: the chest is knocked back for a moment. (dx, dy): where the blow went, seen from them: to their left, ahead. */
export function flinch(A, t, left = 0, ahead = -1) {
  const k = ease(t / 0.06) * ease((FLINCH - t) / 0.3); if (t >= FLINCH) return false;
  A.face?.feel('pain');
  for (const [b, f] of [['spine', 0.12], ['spine1', 0.2], ['head', 0.16]]) { A.turn(b, AX, f * k * ahead); A.turn(b, _axis.set(0, 0, 1), -f * k * left * A.leftSign); }
  A.root.updateMatrixWorld(true); return true;
}
const FLINCH = 0.42, _axis = V();
