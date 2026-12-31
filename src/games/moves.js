// Whole-body poses for the people in the mini-games, on top of the student's skeleton tools (src/character.js):
// two-bone IK for arms and legs, bone turns, finger curls. A pose is a plain object of numbers; clips are lists of
// poses at times, played back with smooth (Catmull-Rom) curves, so a few hand-made key poses give a fluid movement.
//
// Pose fields, in metres and radians, in the character's own space: +x is the character's LEFT, +y up, +z forward.
// (The code turns that into the model's own axes, so poses work whichever way the model was built.)
//   hip [x, y, z]            the pelvis moved from where it stands (y < 0: knees bend)
//   lean, turn, roll         the pelvis tipped forward, turned to the left, tipped to the left
//   bend, twist, side        the spine bent forward, turned to the left, bent to the left (spread over three bones)
//   head [down, left, tilt]  the neck and head, looking down, to the left, head tilted to the left
//   lfoot, rfoot [x, y, z, pitch, yaw]  ankle (pitch > 0: toes down, heel up; yaw > 0: toes turned to the left)
//   lknee, rknee [x, y, z]   which way the knee points
//   lhand, rhand [x, y, z]   wrist
//   larm, rarm [angle, out]  instead of the wrist: a straight arm swung round from the shoulder; 0 hangs down, and on
//                            through back (pi / 2), up (pi) and forward (3 pi / 2); out: away from the body
//   lelbow, relbow [x, y, z] which way the elbow points
//   lpalm, rpalm, lalong, ralong [x, y, z]  the palm's facing and the fingers' direction (else: palm in, fingers on)
//   lcurl, rcurl             fingers: 0 open, 1 a fist
import * as THREE from 'three';

const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
const SIDED = ['foot', 'knee', 'hand', 'elbow', 'palm', 'along', 'curl', 'toe'];
const VECTORS = new Set(['hip', 'head', ...SIDED.flatMap(k => ['l' + k, 'r' + k])]);

export const STAND = {
  hip: [0, 0, 0], lean: 0, turn: 0, roll: 0, bend: 0, twist: 0, side: 0, head: [0, 0, 0],
  lfoot: [0.12, 0.1, 0, 0, 0], rfoot: [-0.12, 0.1, 0, 0, 0], lknee: [0.08, 0.15, 1], rknee: [-0.08, 0.15, 1],
  lhand: [0.25, 0.87, 0.05], rhand: [-0.25, 0.87, 0.05], lelbow: [0.5, -0.3, -0.8], relbow: [-0.5, -0.3, -0.8],
  lcurl: 0.35, rcurl: 0.35, ltoe: 0, rtoe: 0,
};

// ---------------------------------------------------------------- putting a pose on a character
export function applyPose(A, p) {
  const L = A.leftSign, h = p.hip || STAND.hip, x = v => v[0] * L;
  A.model.position.set(x(h), A.baseY + h[1], h[2]);
  A.pose('pelvis', [[AX, p.lean || 0], [AZ, -(p.roll || 0) * L], [AY, (p.turn || 0) * L]]);
  const b = (p.bend || 0) / 3, s = -(p.side || 0) * L / 3, t = (p.twist || 0) * L / 3;
  for (const k of ['spine', 'spine1', 'spine2']) A.pose(k, [[AX, b], [AZ, s], [AY, t]]);
  const hd = p.head || STAND.head;
  A.pose('neck', [[AX, hd[0] * 0.4], [AZ, -hd[2] * L * 0.4], [AY, hd[1] * L * 0.4]]);
  A.pose('head', [[AX, hd[0] * 0.6], [AZ, -hd[2] * L * 0.6], [AY, hd[1] * L * 0.6]]);
  A.root.updateMatrixWorld(true);
  for (const side of ['l', 'r']) {
    const f = p[side + 'foot']; if (!f) continue;
    const kn = p[side + 'knee'] || STAND[side + 'knee'];
    const qF = A.reach(A.limbs[side + 'leg'], new THREE.Vector3(x(f), f[1], f[2]), new THREE.Vector3(x(kn), kn[1], kn[2]));
    const foot = A.bones[side + 'foot'];
    foot.b.quaternion.copy(qF.invert().multiply(_q.setFromAxisAngle(AY, (f[4] || 0) * L)).multiply(_q2.setFromAxisAngle(AX, f[3] || 0)).multiply(foot.restW));
    A.pose(side + 'toe0', [[AX, p[side + 'toe'] || 0]]);
  }
  applyArms(A, p);
}
// Only the arms of a pose, whatever the rest of the body does.
export function applyArms(A, p) {
  const L = A.leftSign, x = v => v[0] * L;
  for (const side of ['l', 'r']) {
    const hand = p[side + 'hand'], arm = p[side + 'arm']; if (!hand && !arm) continue;
    const out = side === 'l' ? 1 : -1;
    const e = p[side + 'elbow'] || STAND[side + 'elbow'], palm = p[side + 'palm'] || [-out, 0, 0.15];
    const limb = A.limbs[side + 'arm'], S = A.root.worldToLocal(limb.up.b.getWorldPosition(_v)).clone();
    const T = arm ? new THREE.Vector3(out * L * Math.sin(arm[1]), -Math.cos(arm[0]) * Math.cos(arm[1]), -Math.sin(arm[0]) * Math.cos(arm[1])).multiplyScalar((limb.lu + limb.lf) * 0.985).add(S) : new THREE.Vector3(x(hand), hand[1], hand[2]);
    const along = p[side + 'along'] ? new THREE.Vector3(x(p[side + 'along']), p[side + 'along'][1], p[side + 'along'][2]).normalize() : T.clone().sub(S).normalize();
    const pv = new THREE.Vector3(x(palm), palm[1], palm[2]);
    if (Math.abs(pv.clone().normalize().dot(along)) > 0.97) pv.add(new THREE.Vector3(0, 0, 0.5)); // never along the fingers
    A.reach(limb, T, new THREE.Vector3(x(e), e[1], e[2]), A.limbs[side + 'hand'], along, pv);
    A.curl(side, p[side + 'curl'] ?? 0.35);
  }
  A.root.updateMatrixWorld(true);
}

// ---------------------------------------------------------------- clips
// keys: [{ t, ...pose fields }]; each key takes what it leaves out from the one before (the first from `base`).
export function clip(keys, base = STAND) {
  let prev = base;
  const full = keys.map(k => (prev = { ...prev, ...k }));
  return { keys: full, end: full[full.length - 1].t };
}
// The pose at time t: Catmull-Rom through the keys (with the time between keys taken into account).
export function sample(c, t) {
  const K = c.keys; if (t <= K[0].t) return { ...K[0] }; if (t >= c.end) return { ...K[K.length - 1] };
  let i = 0; while (K[i + 1].t < t) i++;
  const a = K[Math.max(0, i - 1)], b = K[i], d = K[i + 1], e = K[Math.min(K.length - 1, i + 2)];
  const h = d.t - b.t, u = (t - b.t) / h, u2 = u * u, u3 = u2 * u;
  const H = [2 * u3 - 3 * u2 + 1, u3 - 2 * u2 + u, -2 * u3 + 3 * u2, u3 - u2];
  const tan = (p0, p1, p2, t0, t2) => (t2 > t0 ? (p2 - p0) / (t2 - t0) : 0) * h;
  const one = (k, j) => { const g = o => (j < 0 ? o[k] : o[k][j]); return H[0] * g(b) + H[1] * tan(g(a), g(b), g(d), a.t, d.t) + H[2] * g(d) + H[3] * tan(g(b), g(d), g(e), b.t, e.t); };
  const out = { t };
  for (const k in b) { if (k === 't') continue; const v = b[k]; out[k] = Array.isArray(v) ? v.map((_, j) => one(k, j)) : typeof v === 'number' ? one(k, -1) : v; }
  return out;
}
// a, b: poses; w = 0 gives a, 1 gives b
export function mix(a, b, w) {
  const out = { ...a };
  for (const k in b) {
    const x = a[k], y = b[k];
    if (Array.isArray(y)) out[k] = y.map((v, j) => (x ? x[j] ?? v : v) + (v - (x ? x[j] ?? v : v)) * w);
    else if (typeof y === 'number') out[k] = (x ?? y) + (y - (x ?? y)) * w;
    else if (w >= 0.5) out[k] = y;
  }
  return out;
}
// The same pose for the other side of the body: left and right swapped.
export function mirror(p) {
  const out = {};
  for (const k in p) {
    let v = p[k], key = k;
    if (k.length > 1 && (k[0] === 'l' || k[0] === 'r') && SIDED.includes(k.slice(1))) key = (k[0] === 'l' ? 'r' : 'l') + k.slice(1);
    if (Array.isArray(v)) { v = [...v]; if (VECTORS.has(k)) v[0] = -v[0]; if (k === 'head') { v[1] = -v[1]; v[2] = -v[2]; } if (/foot$/.test(k) && v.length > 4) v[4] = -v[4]; }
    else if (['turn', 'roll', 'twist', 'side'].includes(k)) v = -v;
    out[key] = v;
  }
  return out;
}
// Two poses' worth of bone turns blended, for the step from the walking cycle into a clip and back.
export function snapshot(A, into = { q: new Map(), pos: new THREE.Vector3() }) {
  for (const k in A.bones) { const q = into.q.get(k); if (q) q.copy(A.bones[k].b.quaternion); else into.q.set(k, A.bones[k].b.quaternion.clone()); }
  into.pos.copy(A.model.position); return into;
}
export function blend(A, snap, w) { // w: how much of the snapshot to keep
  if (w <= 0) return;
  for (const k in A.bones) A.bones[k].b.quaternion.slerp(snap.q.get(k), w);
  A.model.position.lerp(snap.pos, w); A.root.updateMatrixWorld(true);
}

// Losing: a recording (`defeat`: scripts/mixamo.js) of someone who throws up their fists, stamps, and looks up at the sky. t: s since it began.
// On top of whatever pose they have, which it comes out of and goes back into. Returns whether there is more to come.
const DEFEAT = { from: 0.95, fists: 2.2, to: 4.1 }, calm = new WeakMap();
export function defeated(A, t) {
  const T = DEFEAT.from + t, smooth = v => { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); }; if (t <= 0 || T >= DEFEAT.to) return t <= 0;
  A.face?.feel('sad');
  const was = snapshot(A, calm.get(A)); calm.set(A, was);
  A.wearPose(A.motion.moment('defeat', T, A.pace)); const fist = 0.35 + 0.65 * smooth(t / 0.25) * smooth((DEFEAT.fists - T) / 0.4 + 1); A.curl('l', fist); A.curl('r', fist);
  blend(A, was, 1 - smooth(t / 0.3) * smooth((DEFEAT.to - T) / 0.4)); return true;
}

// ---------------------------------------------------------------- equipment on a body
// Something worn on a bone (gloves, pads, a helmet), made in the character's rest pose space: it follows the bone.
export class Worn {
  constructor(A, bone, mesh) {
    this.A = A; this.B = A.bones[bone]; this.mesh = mesh; mesh.matrixAutoUpdate = true;
    mesh.geometry.translate(-this.B.wp.x, -this.B.wp.y, -this.B.wp.z); // made around the bone's place at rest
  }
  update() {
    const A = this.A, B = this.B, mq = A.model.getWorldQuaternion(_q);
    const qc = mq.clone().invert().multiply(B.b.getWorldQuaternion(_q2)); // the bone in character space
    this.mesh.quaternion.copy(mq).multiply(qc.multiply(B.restW.clone().invert()));
    B.b.getWorldPosition(this.mesh.position);
  }
}
// Turn the head of someone in pose p towards a place in the world: as far as a neck goes. w: how much of it.
export function watch(A, p, target, w = 1) {
  const e = A.root.worldToLocal(target.clone()), h = p.hip || STAND.hip, lean = (p.lean || 0) + (p.bend || 0);
  const dx = e.x * A.leftSign - h[0], dy = e.y - (1.62 + h[1] - lean * 0.12), dz = e.z - h[2] - lean * 0.4, flat = Math.hypot(dx, dz);
  if (flat < 0.3) return p;
  let yaw = Math.atan2(dx, dz) - (p.turn || 0) - (p.twist || 0); yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
  if (Math.abs(yaw) > 2.2) return p; // behind them
  const to = [Math.max(-0.7, Math.min(0.8, Math.atan2(-dy, flat) - lean * Math.cos(yaw) * 0.8)), Math.max(-1.3, Math.min(1.3, yaw)), 0], was = p.head || STAND.head;
  return { ...p, head: to.map((v, i) => was[i] + (v - was[i]) * w) };
}
// World position of a bone (a fresh vector).
export const at = (A, bone) => A.bones[bone].b.getWorldPosition(new THREE.Vector3());
// The middle of the palm, in the world.
export const palm = (A, side) => at(A, side + 'hand').lerp(at(A, side + 'finger2'), 0.55);
// Closest distance from point p to segment a-b, and the closest point (into c).
export function toSegment(p, a, b, c) {
  _w.subVectors(b, a); const L = _w.lengthSq(), t = L > 1e-9 ? Math.max(0, Math.min(1, _v.subVectors(p, a).dot(_w) / L)) : 0;
  c.copy(a).addScaledVector(_w, t); return p.distanceTo(c);
}
