// Getting on a motorbike or a bicycle and off it again, as the rider or on the back: a few steps up to it, hands to the bars, the far leg
// over the tail, down onto the seat, and the stand up; the same backwards to get off. Only a picture: the simulation has someone on
// or off at once (shared/sim.js), and each computer works this out for everybody it draws (src/player.js, src/others.js).
//
// It goes from one whole pose to another: standing beside the motorbike (`stand`), and sitting on it (`sat`, from Animator.ride or
// pillion in src/character.js). The body is mixed between the two, and the feet and hands are led along paths of their own.
// Everything is kept in the motorbike's own space (F: where it stands and points, but upright; +x its left, +z ahead), so
// that a driver who sets off at once takes the passenger along.
import * as THREE from 'three';
import { clamp, lerp } from './util.js';
import { angleTo } from '../shared/math.js';
import { clip, sample } from './games/moves.js';

const FULL = 2.1, PACE = 3;         // how long swing() is, in its own time; m/s up to it
const ON = 1.15, OFF = 1, SAT = 1.5; // s that getting on and off take; when in swing() they have sat down, and can ride away
const BESIDE = 0.47, REACH = 3;     // m from its middle that one stands to get on; further away than this, nothing is shown
const AX = new THREE.Vector3(1, 0, 0), AZ = new THREE.Vector3(0, 0, 1), ONE = new THREE.Vector3(1, 1, 1), SIDES = ['l', 'r'];
const ease = v => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); }, during = (u, a, b) => ease((u - a) / (b - a)), bump = (u, a, b) => Math.sin(clamp((u - a) / (b - a), 0, 1) * Math.PI) ** 2;
// Smoothly through places at times: keys [t, x, y, z].
const along = (t, keys) => V().fromArray(sample(clip(keys.map(([t, ...p]) => ({ t, p }))), t).p);
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();

export class Mount {
  /** A: the character; bike: what it is drawn on (src/motorbike.js, src/bike.js); spot: where they stand, { x, y, h, a } on the map; on: getting on, else
   * off (then they must still be in their pose on it); back: as the passenger. null if they are not next to it. */
  static start(A, bike, spot, on, back = false) { return Math.hypot(spot.x - bike.x, spot.y - bike.y) > REACH ? null : new Mount(A, bike, spot, on, back); }
  constructor(A, bike, spot, on, back) {
    this.A = A; this.bike = bike; this.on = on; this.back = back; this.t = 0; this.F = new THREE.Matrix4(); this.inv = new THREE.Matrix4(); this.fq = Q(); this.frame();
    const at = this.local(spot), seat = back ? bike.seat2 : bike.seat; this.seat = seat;
    this.side = at.x < -0.02 ? -1 : 1; this.far = this.side * A.leftSign > 0 ? 'r' : 'l'; // the leg that goes over
    this.beside = V().set(this.side * (BESIDE + (back ? -0.05 : this.side * 0.04)), at.y, seat.z + 0.18); // on its left a parked one leans towards them
    this.secs = on ? ON : OFF;
    this.from = at; this.yaw = spot.a - bike.heading;
    const d = Math.hypot(at.x - this.beside.x, at.z - this.beside.z); this.walkT = clamp(d / PACE, d < 0.05 ? 0 : on ? 0.16 : 0.3, 0.6);
    if (on && d > 0.5 && at.z > this.beside.z + 0.5) this.walkT += 0.2; // from the front: it is further than it looks
    this.stand = this.sat = null;
    if (!on) { this.sat = this.grab(); bike.group.updateMatrixWorld(true); this.G0 = bike.group.matrixWorld.clone().invert().multiply(this.F); this.rootAt = A.root.position.clone().applyMatrix4(this.inv); this.rootQ = this.fq.clone().invert().multiply(A.root.quaternion); }
  }
  /** how far they are, in the time of swing() below */
  get s() { return clamp(this.on ? (this.t - this.walkT) / this.secs : 1 - this.t / this.secs, 0, 1) * FULL; }
  /** whether they cannot do anything else yet: once on the seat they can ride, while the stand and their feet go up */
  get busy() { return !this.on || this.s < SAT; }
  /** The motorbike under its rider, before they are posed: on its stand until they have sat down and push it up (again: as they get off).
   * parked, ridden: how it leans then */
  tilt(parked, ridden) { const { s } = this, b = this.bike; b.lean = lerp(parked, ridden, during(s, 1.42, 1.84)) - 0.035 * bump(s, 1.28, 1.62) + 0.02 * bump(s, 1.6, 1.95); b.fold = during(s, 1.5, 1.7); b.sag = 0.035 * bump(s, 1.3, 1.72) - 0.01 * bump(s, 1.7, 2); } // it rocks and sinks as they land on it
  /** whether they have both feet on the ground again, and need the motorbike no more */
  get clear() { return !this.on && this.t >= this.secs; }
  frame() { const b = this.bike; this.heading = b.heading; this.fq.setFromAxisAngle(_y, b.heading); this.F.compose(_v.set(b.x, b.h, -b.y), this.fq, ONE); this.inv.copy(this.F).invert(); }
  local(s) { return V().set(s.x, s.h, -s.y).applyMatrix4(this.inv); }

  /** dt later: puts them where they are by then. spot: where they stand now (getting off). Returns false once there is nothing more to show. */
  step(dt, spot = null, hurry = 1) {
    if (this.on) this.frame(); if (spot) { this.from = this.local(spot); if (this.from.length() > REACH) return false; }
    this.t += dt * clamp(this.on ? Math.abs(this.bike.v) : 1, hurry, 3); // it is moving already: they had better hurry
    if (this.t >= this.secs + this.walkT) return false;
    if (this.on) { if (this.t < this.walkT) this.walk(dt, this.from, this.beside, this.t / this.walkT); else this.swing(dt, this.s); }
    else if (this.t < this.secs) this.swing(dt, this.s); else this.walk(dt, this.beside, this.from, (this.t - this.secs) / this.walkT);
    return true;
  }
  put(p, yaw) { const r = this.A.root; r.position.copy(p).applyMatrix4(this.F); r.rotation.set(0, this.heading + yaw, 0); r.updateMatrixWorld(true); }
  // On foot from one place to another beside it; a step or two is taken sideways, further they turn to where they go.
  walk(dt, a, b, u) {
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), turn = this.on && d > 0.5 && u < 0.5;
    if (this.on) this.yaw += angleTo(this.yaw, turn ? clamp(Math.atan2(dx, dz), -1.3, 1.3) : 0) * (1 - Math.exp(-dt * 13)); else this.yaw = 0;
    if (!this.on && !this.landed) { this.landed = true; this.A.standUp(); }
    this.put(_p.lerpVectors(a, b, ease(u)), this.yaw); this.A.update(dt, d > 0.5 ? 6 * u * (1 - u) * d / this.walkT : 0, false); // setting off, and slowing down
  }

  // s: seconds into it, 0 standing beside it .. FULL sitting on it, ready to go. As the rider: a hand on the near grip, a dip and a turn away to
  // gather speed; then thrown forward over the tank, the free arm out for balance, the far leg goes up behind and over the tail, its knee bent; that foot comes down on the
  // other side, and they drop onto the seat, fold up a little and straighten; then the motorbike is pushed upright, the stand kicked up, and the foot goes on its peg. A passenger holds on to
  // the rider's shoulders, and has both feet on the pegs at the end.
  swing(dt, s) {
    const { A, bike, side, far, back } = this, root = A.root, near = far === 'r' ? 'l' : 'r', G = bike.group;
    if (!this.stand) {
      if (!this.on) { A.standUp(); this.put(this.beside, 0); A.update(0, 0, false); }
      this.stand = this.grab(); this.standQ = this.fq.clone().invert().multiply(root.quaternion);
    }
    let moved = null;
    if (this.on) { // the pose on the seat, as it is by now
      root.position.copy(G.position); root.rotation.copy(G.rotation); root.updateMatrixWorld(true);
      if (back) A.pillion(dt, bike); else A.ride(dt, bike);
      this.sat = this.grab(this.sat || undefined); this.rootAt = root.position.clone().applyMatrix4(this.inv); this.rootQ = this.fq.clone().invert().multiply(root.quaternion);
    } else { A.t += dt; A.blink(); if (!back) { G.updateMatrixWorld(true); moved = _m.copy(this.inv).multiply(G.matrixWorld).multiply(this.G0); } } // what they hold and sit on leans over with the motorbike
    const { stand, sat } = this, on = v => (moved ? v.clone().applyMatrix4(moved) : v.clone()), seat = on(sat.hip), floor = stand[near + 'foot'].at.y, sh = back ? 0 : -Math.sin(G.rotation.z), sz = this.seat.z;
    const X = (x, y) => side * x + sh * y, P = v => [v.x, v.y, v.z], body = during(s, 0.65, 1.65);
    root.position.lerpVectors(this.beside, on(this.rootAt), body).applyMatrix4(this.F); root.quaternion.slerpQuaternions(this.standQ, this.rootQ, body).premultiply(this.fq);
    const grab1 = during(s, 0.05, 0.42), lean1 = during(s, 0.14, 0.5), grab2 = during(s, back ? 1.0 : 0.98, 1.36), curl = { [near]: grab1, [far]: Math.max(lean1 * 0.35, grab2) };
    for (const [k, B] of Object.entries(A.bones)) B.b.quaternion.slerpQuaternions(stand.q.get(k), sat.q.get(k), /^[lr]finger/.test(k) ? curl[k[0]] : body);

    // the hips: onto the near leg, up and across, down on the seat, which gives a little
    const h = stand.hip, x = k => lerp(h.x, seat.x, k);
    const hip = along(s, [[0, ...P(h)], [0.3, h.x + side * 0.05, h.y - 0.085, h.z - 0.03], [0.7, x(0.26), h.y + 0.02, lerp(h.z, seat.z, 0.3)], [1.0, x(0.66), Math.max(h.y, seat.y) + 0.085, lerp(h.z, seat.z, 0.6)], [1.28, x(0.98), seat.y + 0.055, seat.z + 0.03], [1.48, seat.x, seat.y - 0.03, seat.z], [1.72, ...P(seat)], [FULL, ...P(seat)]]);
    root.updateMatrixWorld(true); root.worldToLocal(hip.applyMatrix4(this.F)); const r = A.bones.pelvis.wp; A.model.position.set(hip.x - r.x, A.baseY + hip.y - r.y, hip.z - r.z); root.updateMatrixWorld(true);
    // the body: bent forward over the tank, the hip of the far leg back and up; the chest winds up, is thrown forward and round,
    // and folds and springs back as they land
    const bend = bump(s, 0.08, 1.42), open = bump(s, 0.2, 1.24), lift = bump(s, 0.28, 1.16), sit = bump(s, 1.3, 1.75), chest = along(s, CHEST);
    A.turn('pelvis', AX, 0.4 * bend); A.turn('pelvis', AY, -side * 0.42 * open); A.turn('pelvis', AZ, -side * 0.34 * lift); root.updateMatrixWorld(true);
    for (const [k, w] of [['spine', 0.3], ['spine1', 0.35], ['spine2', 0.35]]) { A.turn(k, AZ, side * chest.z * w); A.turn(k, AY, side * chest.y * w); A.turn(k, AX, chest.x * w); }
    root.updateMatrixWorld(true); const down = bump(s, -0.25, 0.95); A.turn('neck', AX, -0.2 * bend + 0.12 * down); A.turn('head', AX, -0.3 * bend + 0.2 * down + 0.16 * sit); A.turn('head', AY, -side * (0.2 * down + 0.45 * chest.y)); A.turn('head', AZ, -side * 0.4 * chest.z); root.updateMatrixWorld(true);

    // the far foot
    const a = stand[far + 'foot'], b = sat[far + 'foot'], up = this.up ??= b.at.y > floor + 0.12, end = up ? on(b.at) : b.at.clone(), plant = back ? end : up ? V().set(-side * 0.27 + sh * 0.35, floor, sz + 0.2) : end, zt = sz - 0.5;
    const foot = along(s, [[0, ...P(a.at)], [0.2, ...P(a.at)], [0.44, X(0.3, 0.2), floor + 0.33, sz - 0.33], [0.67, X(0.25, 0.9), 0.99, zt - 0.02], [0.84, X(-0.02, 1), 1.19, zt + 0.08], [1.0, X(-0.27, 1), 1.02, sz - 0.16], [1.18, X(-0.36, 0.5), 0.52, sz + 0.12], [1.36, ...P(plant)], [1.62, ...P(plant)], [1.84, (plant.x + end.x) / 2 - side * 0.05, Math.max(plant.y, end.y) + (up && !back ? 0.03 : 0), (plant.z + end.z) / 2], [2.07, ...P(end)], [FULL, ...P(end)]]);
    const tip = along(s, [[0, 0, 0, 0], [0.2, 0.12, 0, 0], [0.44, 0.85, 0, 0], [0.7, 1.05, 0, 0], [0.95, 0.6, 0, 0], [1.18, 0.3, 0, 0], [1.36, 0, 0, 0], [FULL, 0, 0, 0]]).x, knee = along(s, [[0, -side * 0.1, 0.1, 1], [0.44, -side * 0.35, -0.1, 0.9], [0.67, -side * 0.85, -0.25, 0.5], [0.86, -side * 1, 0.05, 0.45], [1.1, -side * 0.6, 0.4, 0.9], [1.4, -side * 0.25, 0.25, 1], [FULL, -side * 0.13, 0.25, 1]]);
    const flat = back ? during(s, 0.95, 1.36) : during(s, 1.62, 2.06);
    this.lead(far, 'foot', foot, _q.slerpQuaternions(a.q, b.q, flat).premultiply(_r.setFromAxisAngle(AX, tip)).premultiply(_r.setFromAxisAngle(AY, -side * 0.5 * open)), knee, during(s, 0.15, 0.45) * (1 - during(s, 1.8, FULL)));

    // the near one stands until the other is down, kicks the stand up on its way, and comes to where it stays
    const c = stand[near + 'foot'], d = sat[near + 'foot'], to = d.at.y > floor + 0.12 ? on(d.at) : d.at.clone(), kick = !back && near === 'l', heel = bump(s, 0.5, 1.4);
    const n = along(s, [[0, ...P(c.at)], [1.4, ...P(c.at)], [1.57, kick ? 0.27 : (c.at.x + to.x) / 2, Math.max(floor + 0.08, (c.at.y + to.y) / 2 + 0.05), kick ? c.at.z - 0.06 : (c.at.z + to.z) / 2], [1.8, ...P(to)], [FULL, ...P(to)]]); n.y += 0.05 * heel;
    this.lead(near, 'foot', n, _q.slerpQuaternions(c.q, d.q, during(s, 1.42, 1.8)).premultiply(_r.setFromAxisAngle(AX, 0.36 * heel + (kick ? 0.25 * bump(s, 1.42, 1.8) : 0))));

    // the hands; hold: where they are on the way: out over the motorbike, or the shoulders in front
    G.updateMatrixWorld(true);
    for (const [w, k, y] of [[near, grab1, side], [far, grab2, -side]]) {
      const e = stand[w + 'hand'], g = sat[w + 'hand'], at = on(g.at), elbow = V().set(y * 0.8, -0.8, -0.25); let p, q, w0 = 0;
      if (back) { const first = w === near ? during(s, 0.05, 0.42) : during(s, 0.3, 0.75), last = during(s, 1.45, 1.85); p = e.at.clone().lerp(V().set(y * 0.17, 1.5, sz + 0.27), first).lerp(at, last); p.y += 0.06 * Math.sin(first * Math.PI); q = _q.slerpQuaternions(e.q, g.q, Math.max(first * 0.75, last)); w0 = first * (1 - last); }
      else if (w === near) { p = e.at.clone().lerp(at, k); p.y += 0.07 * Math.sin(k * Math.PI); q = _q.slerpQuaternions(e.q, g.q, k); w0 = k * (1 - during(s, 1.4, 2)); elbow.set(y * 0.95, 0.1, -0.6); }
      else { // it swings back, then up and out, and round to its grip
        p = along(s, [[0, ...P(e.at)], [0.28, e.at.x + side * 0.04, e.at.y + 0.08, e.at.z - 0.22], [0.72, X(-0.36, 1.3), 1.34, sz + 0.34], [1.02, X(-0.42, 1.2), 1.24, sz + 0.5], [1.3, ...P(at)], [FULL, ...P(at)]]);
        q = _q.slerpQuaternions(e.q, g.q, Math.max(lean1 * 0.6, k)); w0 = lean1 * (1 - during(s, 1.3, 1.8)); elbow.set(y * 0.15, -0.7, -0.75);
      }
      this.lead(w, 'hand', p, q, elbow, w0);
    }
    root.updateMatrixWorld(true);
  }
  // The pose they have now: every bone's turn, and where the feet and hands are.
  grab(into = { q: new Map(), hip: V(), ...Object.fromEntries(SIDES.flatMap(s => [s + 'foot', s + 'hand']).map(k => [k, { at: V(), q: Q() }])) }) {
    const { A } = this; A.root.updateMatrixWorld(true); A.bones.pelvis.b.getWorldPosition(into.hip).applyMatrix4(this.inv); const back = _r.copy(this.fq).invert();
    for (const k in A.bones) { const q = into.q.get(k); if (q) q.copy(A.bones[k].b.quaternion); else into.q.set(k, A.bones[k].b.quaternion.clone()); }
    for (const s of SIDES) for (const e of ['foot', 'hand']) { const o = into[s + e], b = A.bones[s + e].b; b.getWorldPosition(o.at).applyMatrix4(this.inv); b.getWorldQuaternion(o.q).premultiply(back); }
    return into;
  }
  // Puts a foot or a hand at `at`, turned to q (both in F), as far as the leg or arm reaches; it bends the way it is bent already,
  // or, as far as w says, towards `pole`.
  lead(s, end, at, q, pole = null, w = 0) {
    const { A } = this, leg = end === 'foot', [up, low] = leg ? [s + 'thigh', s + 'calf'] : [s + 'upperarm', s + 'forearm'], tip = s + end, where = k => A.root.worldToLocal(A.bones[k].b.getWorldPosition(V()));
    const T = A.root.worldToLocal(at.applyMatrix4(this.F)), T0 = T.clone(), S0 = where(up), K = where(low), E = where(tip), U = K.clone().sub(S0), D = E.sub(K), lu = U.length(), lf = D.length(), d = clamp(T.distanceTo(S0), 0.15, (lu + lf) * 0.998);
    const n = V().crossVectors(U, D); if (leg) n.addScaledVector(AX.clone().applyQuaternion(A.parentQ(A.bones[low]).multiply(A.bones[up].restW.clone().invert())), 0.08 * lu * lf); // the knee has a hinge
    else if (pole) n.addScaledVector(V().crossVectors(pole, U.clone().add(D).normalize()).normalize(), 0.2 * lu * lf); // an arm all but straight bends where the elbow should go
    n.normalize(); A.turnBy(low, Q().setFromAxisAngle(n, Math.acos(clamp((d * d - lu * lu - lf * lf) / (2 * lu * lf), -1, 1)) - U.angleTo(D)));
    A.turnBy(up, Q().setFromUnitVectors(where(tip).sub(S0).normalize(), T.sub(S0).normalize()));
    if (w > 0) { const a = A.bones[up].b.quaternion, b = A.bones[low].b.quaternion, a0 = a.clone(), b0 = b.clone(); A.reach(A.limbs[s + (leg ? 'leg' : 'arm')], T0, pole); a.copy(a0.slerp(a, w)); b.copy(b0.slerp(b, w)); }
    const b = A.bones[tip].b; b.quaternion.copy(b.parent.getWorldQuaternion(Q()).invert().multiply(this.fq).multiply(q));
  }
}
// The chest on top of the hips, by the time of swing(): forward, turned and tipped towards the side they get on from.
const CHEST = [[0, 0, 0, 0], [0.27, 0.34, -0.3, 0.12], [0.72, 0.62, 0.62, 0.42], [1.02, 0.46, 0.3, 0.12], [1.26, 0.1, -0.12, -0.16], [1.5, 0.42, -0.1, -0.08], [1.74, -0.08, 0.05, 0.05], [1.93, 0.05, 0, 0], [FULL, 0, 0, 0]];
const AY = new THREE.Vector3(0, 1, 0), _y = AY, _m = new THREE.Matrix4(), _v = V(), _p = V(), _q = Q(), _r = Q();
