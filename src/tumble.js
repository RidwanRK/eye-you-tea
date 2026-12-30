// Falling off the glass bridge: a body with weight, instead of someone standing in the air. Ragdoll is the physics: points
// at the joints, held together by the bones between them, that only gravity and the ground act on. On the way down the
// person is tense, and throws their arms and legs about; from the moment they hit the ground they are limp. Tumble puts that
// on a character (src/character.js), then has them lie there for a moment and get up again. For me (src/games/glass-mode.js)
// and, each worked out on the computer that shows it, for everyone else (src/games/plaza-games.js); and for whoever is knocked down or crashes (src/modes/fallen.js, src/fights.js).
// Positions are three.js ones: x east, y up, z south.
import * as THREE from 'three';
import { STAND, applyPose, mix, snapshot, blend } from './games/moves.js';

const G = 9.8, STEP = 1 / 120, ROUNDS = 16; // the fall is as fast as that of shared/sim.js; how often the bones are put right each step
const LIE = 1.3, UP = [0.7, 1.35, 2.15];   // s on the ground; s into getting up: sat up (or on hands and knees), on one knee, standing
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), ease = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

// joint: [radius of the body there (m), how easily it is moved]
const JOINTS = { lsh: [0.1, 0.5], rsh: [0.1, 0.5], lhip: [0.12, 0.4], rhip: [0.12, 0.4], neck: [0.07, 0.6], front: [0.03, 0.6], back: [0.05, 0.6], head: [0.11, 0.8],
  lel: [0.05, 1], rel: [0.05, 1], lha: [0.035, 1.5], rha: [0.035, 1.5], lkn: [0.065, 0.8], rkn: [0.065, 0.8], lft: [0.07, 1.2], rft: [0.07, 1.2] };
const TRUNK = ['lsh', 'rsh', 'lhip', 'rhip', 'neck', 'front', 'back'];
const LIMBS = [['lsh', 'lel', 'lha', 1, false], ['rsh', 'rel', 'rha', -1, false], ['lhip', 'lkn', 'lft', 1, true], ['rhip', 'rkn', 'rft', -1, true]]; // root, middle, end, side, leg

export class Ragdoll {
  // rest: joint -> where it is on someone standing at 0, 0 facing +z; now: where it is at the start; v: their speed (m/s);
  // spin: how fast they begin to turn (radians a second, round each axis of the world); floor(x, z, y): the ground's height
  constructor(rest, now, v, spin, floor) {
    this.rest = rest; this.floor = floor; this.spin = spin.clone(); this.t = this.acc = 0; this.hit = false; this.landed = -1; this.speed = 0;
    this.p = {}; const mid = now.lhip.clone().add(now.neck).multiplyScalar(0.5), r = V();
    for (const k in JOINTS) this.p[k] = { x: now[k].clone(), was: now[k].clone().addScaledVector(r.subVectors(now[k], mid).cross(spin).negate().add(v), -STEP), r: JOINTS[k][0], w: JOINTS[k][1] };
    this.bones = []; const bone = (a, b, least = 1, most = 1) => { const d = rest[a].distanceTo(rest[b]); this.bones.push([this.p[a], this.p[b], d * least, d * most]); };
    TRUNK.forEach((a, i) => TRUNK.slice(i + 1).forEach(b => bone(a, b)));
    for (const [a, b, c] of LIMBS) { bone(a, b); bone(b, c); }
    bone('neck', 'head'); for (const k of ['front', 'back', 'lsh', 'rsh']) bone('head', k, 0.86, 1.14);
    for (const [a, b, d] of [['lkn', 'rkn', 0.14], ['lft', 'rft', 0.12], ['lha', 'front', 0.17], ['rha', 'front', 0.17], ['lsh', 'lha', 0.2], ['rsh', 'rha', 0.2], ['lhip', 'lft', 0.3], ['rhip', 'rft', 0.3], ['lkn', 'front', 0.4], ['rkn', 'front', 0.4], ['lft', 'neck', 0.75], ['rft', 'neck', 0.75]]) this.bones.push([this.p[a], this.p[b], d, Infinity]);
    this.walls = null; // (joint) -> where it has to be to be out of the walls, [x, z], or null if it is clear of them (src/modes/fallen.js)
    this.left = V(); this.up = V(); this.ahead = V(); this.axes();
  }
  // which way the trunk's left, up and front are
  axes() {
    const { lsh, rsh, lhip, rhip } = this.p;
    this.up.copy(lsh.x).add(rsh.x).sub(lhip.x).sub(rhip.x).normalize();
    this.left.copy(lsh.x).sub(rsh.x).add(lhip.x).sub(rhip.x); this.left.addScaledVector(this.up, -this.left.dot(this.up)).normalize();
    this.ahead.crossVectors(this.left, this.up);
  }
  hips(out = V()) { return out.copy(this.p.lhip.x).add(this.p.rhip.x).multiplyScalar(0.5); }
  // the way a limb's middle joint bends, for its upper half along d: the shin backwards, the forearm forwards
  bend(d, leg, out) { out.crossVectors(d, this.left); if (!leg) out.addScaledVector(this.ahead, 0.6); out.addScaledVector(d, -out.dot(d)); return out.normalize().multiplyScalar(leg ? -1 : 1); }

  update(dt) { this.acc = Math.min(this.acc + dt, 0.1); while (this.acc >= STEP) { this.acc -= STEP; this.step(); } }
  step() {
    this.t += STEP; const all = Object.values(this.p);
    const loose = this.hit ? 0.996 : 1; // on the ground the joints rub, and it all dies down
    for (const q of all) { _a.subVectors(q.x, q.was).multiplyScalar(loose); q.was.copy(q.x); q.x.add(_a); q.x.y -= G * STEP * STEP; }
    if (this.walls && (this.n = (this.n || 0) + 1) % 3 === 0) for (const q of all) { const to = this.walls(q); if (!to) continue; q.x.x = to[0]; q.x.z = to[1]; q.was.x += (q.x.x - q.was.x) * 0.7; q.was.z += (q.x.z - q.was.z) * 0.7; } // stopped by it
    this.axes(); if (!this.hit) { this.flail(); this.turn(); }
    for (const q of all) this.ground(q, q === this.p.head || TRUNK.some(k => this.p[k] === q));
    for (let i = 0; i < ROUNDS; i++) {
      for (const [a, b, least, most] of this.bones) {
        _a.subVectors(b.x, a.x); const d = _a.length() || 1e-6, to = d < least ? least : d > most ? most : d; if (to === d) continue;
        _a.multiplyScalar((d - to) / d / (a.w + b.w)); a.x.addScaledVector(_a, a.w); b.x.addScaledVector(_a, -b.w);
      }
      this.limits();
      if (this.hit || i === ROUNDS - 1) for (const q of all) if (q.x.y < q.g) q.x.y = q.g;
    }
    if (!this.hit) return;
    this.landed += STEP; // a body gives where it lands: no part of it is thrown up again
    for (const q of all) { q.was.y = Math.max(q.was.y, q.x.y - 0.9 * STEP); _a.subVectors(q.x, q.was); const most = 6 * STEP, d = _a.length(); if (this.landed > 0.1 && d > most) q.was.copy(q.x).addScaledVector(_a, -most / d); }
  }
  // Arms going round for something to hold, legs running on nothing. The trunk is pushed back by as much.
  flail() {
    const t = this.t * 7.5, k = 0.03 * ease(this.t / 0.3), hips = this.hips(_h), push = _p.set(0, 0, 0);
    const go = (name, side, up, ahead) => {
      const q = this.p[name]; _a.copy(hips).addScaledVector(this.left, side).addScaledVector(this.up, up).addScaledVector(this.ahead, ahead).sub(q.x).multiplyScalar(k);
      q.x.add(_a); push.addScaledVector(_a, 1 / q.w);
    };
    for (const [s, l, ph] of [[1, 'l', 0], [-1, 'r', 2.4]]) {
      go(l + 'ha', s * (0.5 + 0.12 * Math.sin(t + ph)), 0.62 + 0.3 * Math.sin(t + ph), 0.16 + 0.26 * Math.cos(t + ph)); go(l + 'el', s * 0.4, 0.48 + 0.12 * Math.sin(t + ph), 0.02);
      go(l + 'kn', s * 0.16, -0.36, 0.2 + 0.18 * Math.sin(t * 0.8 + ph)); go(l + 'ft', s * 0.17, -0.72, -0.06 + 0.22 * Math.sin(t * 0.8 + ph - 0.7));
    }
    let m = 0; for (const n of TRUNK) m += 1 / this.p[n].w;
    for (const n of TRUNK) this.p[n].x.addScaledVector(push, -1 / m);
  }
  // Throwing one's limbs about does not set the body turning (nothing in the air to push against): it goes on as it began.
  turn() {
    const all = Object.values(this.p), mid = _p.set(0, 0, 0), go = _h.set(0, 0, 0); let m = 0, I = 0;
    for (const q of all) { m += 1 / q.w; mid.addScaledVector(q.x, 1 / q.w); go.addScaledVector(_a.subVectors(q.x, q.was), 1 / q.w); }
    mid.divideScalar(m); go.divideScalar(m); const L = _c.set(0, 0, 0);
    for (const q of all) { _a.subVectors(q.x, mid); I += _a.lengthSq() / q.w; L.add(_a.cross(_b.subVectors(q.x, q.was).sub(go)).divideScalar(q.w)); }
    L.divideScalar(-I).addScaledVector(this.spin, STEP).multiplyScalar(0.25); // how much more it should turn in a step
    for (const q of all) q.was.sub(_a.subVectors(q.x, mid).cross(L).negate());
  }
  // what joints do not do: knees and elbows the wrong way, legs far behind, across the body or up to the head
  limits() {
    for (const [a, b, c, side, leg] of LIMBS) {
      const A = this.p[a], B = this.p[b], C = this.p[c], d = _a.subVectors(B.x, A.x).normalize();
      if (leg) {
        const put = (axis, most) => { const over = d.dot(axis) - most; if (over > 0) B.x.addScaledVector(axis, -over * 0.4 * 0.45); };
        put(_b.copy(this.ahead).negate(), 0.3); put(_b.copy(this.left).multiplyScalar(side), 0.6); put(_b.negate(), 0.2); put(this.up, 0.35);
      }
      const n = this.bend(d, leg, _b), wrong = -_c.subVectors(C.x, B.x).dot(n);
      if (wrong > 0) { C.x.addScaledVector(n, wrong * 0.6); B.x.addScaledVector(n, -wrong * 0.3); }
    }
  }
  ground(q, body) {
    const g = q.g = this.floor(q.x.x, q.x.z, q.x.y) + q.r; if (q.x.y >= g) return;
    const vx = q.x.x - q.was.x, vy = q.x.y - q.was.y, vz = q.x.z - q.was.z;
    if (body && !this.hit) { this.hit = true; this.landed = 0; this.speed = -vy / STEP; }
    q.x.y = g; q.was.set(q.x.x - vx * 0.8, g + Math.min(0, vy + G * STEP * STEP * 2) * 0.12, q.x.z - vz * 0.8); // it hardly bounces, and slides a little
  }
}
const _a = V(), _b = V(), _c = V(), _h = V(), _p = V(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), AX = V(1, 0, 0), AY = V(0, 1, 0);
const basis = (left, up, out) => out.setFromRotationMatrix(_m.makeBasis(left, up, _c.crossVectors(left, up)));

// Getting up. From the back: sitting up on both hands; from the front: on hands and knees; then one knee, then standing.
// `top` is how high the hips are when standing.
const sat = top => ({ ...STAND, hip: [0, 0.14 - top, -0.1], lean: -0.3, bend: 0.5, head: [0.25, 0, 0], lfoot: [0.14, 0.1, 0.5, 0, 0.1], rfoot: [-0.14, 0.1, 0.38, 0, -0.1], lknee: [0.1, 1, 0.5], rknee: [-0.1, 1, 0.5],
  lhand: [0.3, 0.08, -0.32], rhand: [-0.3, 0.08, -0.32], lpalm: [0, -1, 0], rpalm: [0, -1, 0], lalong: [0.5, 0, -1], ralong: [-0.5, 0, -1], lelbow: [0.3, 0.2, -1], relbow: [-0.3, 0.2, -1], lcurl: 0.1, rcurl: 0.1 });
const fours = top => ({ ...STAND, hip: [0, 0.5 - top, -0.25], lean: 1.15, bend: 0.15, head: [-0.2, 0, 0], lfoot: [0.13, 0.1, -0.62, 1.2, 0], rfoot: [-0.13, 0.1, -0.62, 1.2, 0], lknee: [0.05, -1, 0.6], rknee: [-0.05, -1, 0.6],
  lhand: [0.21, 0.08, 0.36], rhand: [-0.21, 0.08, 0.36], lpalm: [0, -1, 0], rpalm: [0, -1, 0], lalong: [0.1, 0, 1], ralong: [-0.1, 0, 1], lelbow: [0.6, 0, -0.8], relbow: [-0.6, 0, -0.8], lcurl: 0.1, rcurl: 0.1 });
const kneel = top => ({ ...STAND, hip: [0, 0.45 - top, -0.05], lean: 0.3, bend: 0.4, head: [0.1, 0, 0], lfoot: [0.14, 0.1, 0.28, 0, 0.1], rfoot: [-0.13, 0.15, -0.32, 0.75, 0], lknee: [0.2, 0.7, 1], rknee: [-0.1, -0.2, 1],
  lhand: [0.17, 0.58, 0.36], rhand: [-0.27, 0.35, 0.3], lpalm: [0, -1, 0.1], rpalm: [0.6, -0.6, 0], lalong: [-0.3, -0.25, 1], ralong: [0, -0.8, 0.6], lelbow: [0.8, 0.1, -0.6], relbow: [-0.8, 0, -0.6], lcurl: 0.3, rcurl: 0.3 });

export class Tumble {
  // A: the character, posed as they are now; v: their speed (three.js, m/s); floor(x, z, y); onHit(speed): on the ground
  constructor(A, v, floor, onHit) {
    this.A = A; this.onHit = onHit; this.t = 0; this.up = -1; this.heading = 0; this.floor = floor; this.stay = false; // stay: not getting up
    const wp = k => A.bones[k].wp, rest = { lsh: wp('lupperarm'), rsh: wp('rupperarm'), lhip: wp('lthigh'), rhip: wp('rthigh'), lel: wp('lforearm'), rel: wp('rforearm'), lha: wp('lhand'), rha: wp('rhand'), lkn: wp('lcalf'), rkn: wp('rcalf'), lft: wp('lfoot'), rft: wp('rfoot'), neck: wp('neck'), head: wp('head').clone().add(V(0, 0.09, 0.02)) };
    const chest = rest.neck.clone().lerp(wp('pelvis'), 0.4); rest.front = chest.clone().add(V(0, 0, 0.13)); rest.back = chest.clone().add(V(0, 0, -0.1));
    this.side = A.leftSign; this.restHips = rest.lhip.clone().add(rest.rhip).multiplyScalar(0.5);
    const up = rest.lsh.clone().add(rest.rsh).sub(rest.lhip).sub(rest.rhip).normalize(), left = rest.lsh.clone().sub(rest.rsh).add(rest.lhip).sub(rest.rhip); left.addScaledVector(up, -left.dot(up)).normalize();
    this.restQ = basis(left, up, new THREE.Quaternion()).invert();
    A.root.updateMatrixWorld(true);
    const now = {}; const at = { lsh: 'lupperarm', rsh: 'rupperarm', lhip: 'lthigh', rhip: 'rthigh', lel: 'lforearm', rel: 'rforearm', lha: 'lhand', rha: 'rhand', lkn: 'lcalf', rkn: 'rcalf', lft: 'lfoot', rft: 'rfoot', neck: 'neck' };
    for (const k in at) now[k] = A.bones[at[k]].b.getWorldPosition(V());
    const q = A.root.getWorldQuaternion(new THREE.Quaternion()); for (const k of ['front', 'back', 'head']) now[k] = rest[k].clone().sub(rest.neck).applyQuaternion(q).add(now.neck);
    // They tip over the way they were going, or either way from standing: about a quarter turn on the way down, so that they land flat.
    const ahead = V(0, 0, 1).applyQuaternion(q), side = V(1, 0, 0).applyQuaternion(q), high = Math.max(1, now.lhip.y - floor(now.lhip.x, now.lhip.z, 0)), secs = Math.sqrt(2 * high / G);
    const way = Math.hypot(v.x, v.z) > 0.6 ? Math.sign(v.dot(ahead)) || 1 : Math.random() < 0.6 ? -1 : 1;
    const spin = side.multiplyScalar(way * (1.35 + Math.random() * 0.45) / secs).addScaledVector(ahead, (Math.random() - 0.5) * 0.9 / secs).addScaledVector(AY, (Math.random() - 0.5) * 1.2);
    this.doll = new Ragdoll(rest, now, v, spin, floor);
    this.from = { snap: snapshot(A), q, hips: this.doll.hips() };
  }
  get down() { return this.doll.hit; }
  hips() { return this.doll.hips(); }

  // Every frame, once the character has been put where they would be, standing (their place, and heading a). hurry: they are
  // walking off already. Returns whether there is more to come.
  update(dt, a, hurry = false) {
    const { A, doll } = this, root = A.root; this.t += dt;
    if (this.up < 0) {
      const flying = !doll.hit; doll.update(dt); if (flying && doll.hit) this.onHit?.(doll.speed);
      if (this.stay || doll.landed < (hurry ? 0.3 : LIE)) { this.wear(); return true; }
      this.up = 0; const upright = snapshot(A), q = root.quaternion.clone(), p = root.position.clone();
      this.wear(); this.lying = { snap: snapshot(A), q: root.quaternion.clone(), hips: this.at('pelvis') };
      blend(A, upright, 1); root.quaternion.copy(q); root.position.copy(p);
      this.back = doll.ahead.y > 0; const d = doll.up; // sitting up they face their feet; on hands and knees, the way their head was
      this.heading = Math.atan2(this.back ? -d.x : d.x, this.back ? -d.z : d.z);
    }
    this.up += dt * (hurry ? 2 : 1); const u = this.up, [one, two, end] = UP; if (u >= end) { this.level(a); return false; }
    const top = A.bones.pelvis.wp.y, low = this.back ? sat(top) : fours(top), kn = kneel(top), stand = snapshot(A), yaw = this.heading + Math.atan2(Math.sin(a - this.heading), Math.cos(a - this.heading)) * ease((u - two) / (end - two));
    this.level(yaw);
    if (u < one) {
      const k = ease(u / one); applyPose(A, low); const to = this.at('pelvis');
      blend(A, this.lying.snap, 1 - k); root.quaternion.copy(_q.copy(this.lying.q).slerp(root.quaternion, k)); this.hang(_h.copy(this.lying.hips).lerp(to, k));
    } else if (u < two) applyPose(A, mix(low, kn, ease((u - one) / (two - one))));
    else { applyPose(A, kn); blend(A, stand, ease((u - two) / (end - two))); }
    this.clear(); return true;
  }
  level(a) { this.A.root.rotation.set(0, a, 0); this.A.root.updateMatrixWorld(true); }
  at(k) { this.A.root.updateMatrixWorld(true); return this.A.bones[k].b.getWorldPosition(V()); }
  hang(hips) { this.A.root.position.add(hips.clone().sub(this.at('pelvis'))); this.A.root.updateMatrixWorld(true); }
  // nothing under the ground on the way up
  clear() {
    let lift = 0; for (const [k, r] of [['lhand', 0.03], ['rhand', 0.03], ['lcalf', 0.05], ['rcalf', 0.05], ['lfoot', 0.06], ['rfoot', 0.06], ['pelvis', 0.1], ['head', 0.08]]) { const p = this.at(k); lift = Math.max(lift, this.floor(p.x, p.z, p.y) + r - p.y); }
    if (lift > 0) { this.A.root.position.y += lift; this.A.root.updateMatrixWorld(true); }
  }

  // The character as the ragdoll is: the whole of them turned with the trunk, then the head and limbs along its bones.
  wear() {
    const { A, doll } = this, root = A.root, k = ease(this.t / 0.18); doll.axes();
    A.model.position.set(0, A.baseY, 0); for (const b of ['pelvis', 'spine', 'spine1', 'spine2', 'neck', 'head', 'lclavicle', 'rclavicle', 'ltoe0', 'rtoe0']) A.pose(b, []);
    basis(doll.left, doll.up, root.quaternion).multiply(this.restQ);
    root.position.copy(doll.hips()).sub(_a.copy(this.restHips).applyQuaternion(root.quaternion)); root.updateMatrixWorld(true);
    const inv = root.quaternion.clone().invert(), P = doll.p, dir = (from, to) => V().subVectors(P[to].x, P[from].x).applyQuaternion(inv).normalize();
    const was = doll.rest.head.clone().sub(doll.rest.neck).normalize(), axis = V().crossVectors(was, dir('neck', 'head')), tilt = Math.asin(Math.min(1, axis.length()));
    if (tilt > 1e-3) { axis.normalize(); A.pose('neck', [[axis, tilt * 0.5]]); A.pose('head', [[axis, tilt * 0.5]]); }
    root.updateMatrixWorld(true);
    for (const [r, m, e, side, leg] of LIMBS) {
      const U = dir(r, m), F = dir(m, e), l = r[0], bend = doll.bend(_b.copy(U).applyQuaternion(root.quaternion), leg, V()).applyQuaternion(inv); F.addScaledVector(bend, Math.max(0.06, 0.06 - F.dot(bend))).normalize(); // never quite straight: the bend says which way the limb is turned
      if (leg) {
        A.aim(A.limbs[l + 'leg'], U, F); const low = A.bones[l + 'calf'], foot = A.bones[l + 'foot'];
        foot.b.quaternion.copy(low.restW).invert().multiply(_q.setFromAxisAngle(AX, 0.45)).multiply(foot.restW); // the foot hangs from the ankle
      } else {
        const palm = V(-side * this.side, 0, -0.35); if (Math.abs(palm.clone().normalize().dot(F)) > 0.9) palm.set(0, -0.5, 1);
        A.aim(A.limbs[l + 'arm'], U, F, A.limbs[l + 'hand'], F, palm); A.curl(l, doll.hit ? 0.35 : 0.12);
      }
    }
    if (k < 1) { blend(A, this.from.snap, 1 - k); root.quaternion.slerp(this.from.q, 1 - k); this.hang(doll.hips()); }
    root.updateMatrixWorld(true);
  }
}
