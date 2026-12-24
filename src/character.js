// The student: Rocketbox avatar (MIT) with procedural idle / walk / run / jump / cycling animation.
// Character space: +x = the student's left, +y = up, +z = forward. The model rests in an A-pose.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clamp, lerp } from './util.js';

const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
const FINGERS = ['1', '2', '3', '4'];
const norm = s => s.toLowerCase().replace(/[\s_]/g, '');

// Rotation whose X axis is `a` and whose Z axis is `b` made square to it.
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4();
function frameQ(a, b, out = new THREE.Quaternion()) {
  _x.copy(a).normalize(); _z.copy(b).addScaledVector(_x, -b.dot(_x)).normalize(); _y.crossVectors(_z, _x);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

export async function loadCharacter(url, M) {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url); // models/student.glb: meshopt-compressed (see models/README.md)
  const model = gltf.scene;
  mergeParts(model);
  model.traverse(o => {
    if (o.isMesh) {
      o.castShadow = true; o.receiveShadow = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) { m.envMapIntensity = 0.7; if (m.name === 'hair') { m.alphaTest = 0.45; m.side = THREE.DoubleSide; } }
    }
  });
  const root = new THREE.Group();
  root.add(model);
  model.updateMatrixWorld(true);
  // scale to 1.78 m from its bounding box (the export keeps the source units)
  const bb = new THREE.Box3().setFromObject(model);
  const h = bb.max.y - bb.min.y;
  model.scale.multiplyScalar(1.78 / h);
  model.position.y = -bb.min.y * (1.78 / h);
  model.updateMatrixWorld(true);
  // A sphere round each part in the rest pose, made big enough for any pose (striding, sitting on the bike), so that
  // characters off screen or outside a shadow cascade are skipped. Clones keep it.
  model.traverse(o => { if (o.isSkinnedMesh) { o.computeBoundingSphere(); o.boundingSphere.radius *= 1.35; } });
  const template = clone(model); // untouched rest pose, copied for every other player
  const me = new Animator(root, model);
  template.traverse(o => { if (o.isMesh && o.material.name === 'body') me.bodyMaterial = o.material; });
  me.wear = mat => { model.traverse(o => { if (o.isMesh && o.material.name.startsWith('body')) o.material = mat || me.bodyMaterial; }); };
  me.spawn = shirt => {
    const m = clone(template), r = new THREE.Group(); r.add(m);
    if (shirt) m.traverse(o => { if (o.isMesh && o.material.name === 'body') o.material = shirt; });
    m.updateMatrixWorld(true);
    return new Animator(r, m);
  };
  return me;
}

// The model comes as seven parts but only three materials (body, head, hair). Parts that share a material, a skeleton
// and a place are merged, so that a student costs three draw calls in each pass instead of seven.
function mergeParts(model) {
  const sets = new Map();
  model.traverse(o => {
    if (!o.isSkinnedMesh) return;
    const k = sets.get(o.material) || []; k.push(o); sets.set(o.material, k);
  });
  for (const [material, list] of sets) {
    const [first] = list, same = list.filter(o => o.parent === first.parent && o.skeleton === first.skeleton && o.matrix.equals(first.matrix) && o.bindMatrix.equals(first.bindMatrix));
    if (same.length < 2) continue;
    // parts that share one list of vertices (as in the optimised model) only need their triangle lists joined
    const a0 = first.geometry.attributes, shared = same.every(o => o.geometry.index && Object.keys(a0).every(k => o.geometry.attributes[k] === a0[k]) && Object.keys(o.geometry.attributes).length === Object.keys(a0).length);
    let g;
    if (shared) {
      const idx = same.flatMap(o => Array.from(o.geometry.index.array)), n = a0.position.count;
      g = new THREE.BufferGeometry(); for (const k in a0) g.setAttribute(k, a0[k]);
      g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    } else g = mergeGeometries(same.map(o => o.geometry), false);
    if (!g) continue; // the parts carry different attributes: leave them as they are
    const m = new THREE.SkinnedMesh(g, material); m.name = first.name; m.bindMode = first.bindMode;
    m.matrix.copy(first.matrix); m.matrix.decompose(m.position, m.quaternion, m.scale);
    first.parent.add(m); m.bind(first.skeleton, first.bindMatrix);
    for (const o of same) { o.parent.remove(o); if (!shared) o.geometry.dispose(); } // shared vertices live on in the merged part
  }
}

class Animator {
  constructor(root, model) {
    this.root = root; this.model = model;
    this.bones = {};
    const rootInv = new THREE.Quaternion().copy(model.getWorldQuaternion(new THREE.Quaternion())).invert();
    model.traverse(o => {
      if (!o.isBone) return;
      const k = norm(o.name).replace(/^bip01/, '');
      const restW = o.getWorldQuaternion(new THREE.Quaternion()).premultiply(rootInv);
      this.bones[k] = { b: o, rest: o.quaternion.clone(), restW, restPos: o.position.clone(), wp: o.getWorldPosition(new THREE.Vector3()) };
    });
    // which arm is on which side (character's left = +x or -x?)
    const la = this.bones.lupperarm, ra = this.bones.rupperarm;
    this.leftSign = la && ra ? Math.sign(la.wp.x - ra.wp.x) || 1 : 1;
    this.act = null; // what they are doing besides walking (src/emotes.js perform)
    this.phase = 0; this.walkW = 0; this.runW = 0; this.air = 0; this.t = 0;
    this.push = this.bank = this.dip = this.dipV = this.sink = this.lastSpeed = this.lastYaw = 0; this.wasAir = false;
    const ankle = this.bones.lfoot.wp, ball = this.bones.ltoe0.wp.z - ankle.z;
    this.foot = { up: ankle.y, toe: ball, heel: -ball * 0.4 }; // ankle height, and how far the ball and heel are from it
    this.onStep = null;
    this.q = new THREE.Quaternion(); this.tmp = new THREE.Quaternion();
    this.baseY = model.position.y;
    this.limbs = {};
    for (const [side, sign] of [['l', this.leftSign], ['r', -this.leftSign]]) {
      this.limbs[side + 'arm'] = this.measureLimb(side + 'upperarm', side + 'forearm', side + 'hand');
      this.limbs[side + 'leg'] = this.measureLimb(side + 'thigh', side + 'calf', side + 'foot', AX);
      this.limbs[side + 'hand'] = this.measureHand(side, sign);
    }
  }
  // Rest directions, lengths and hinge of a two-bone limb.
  measureLimb(up, low, end, hinge) {
    const A = this.bones[up], B = this.bones[low], C = this.bones[end];
    const u = B.wp.clone().sub(A.wp), f = C.wp.clone().sub(B.wp);
    const n = hinge ? hinge.clone() : new THREE.Vector3().crossVectors(u, f).normalize();
    return { up: A, low: B, lu: u.length(), lf: f.length(), uInv: frameQ(u, n).invert(), fInv: frameQ(f, n).invert() };
  }
  // Which way the fingers and the palm point at rest, and the axis each finger bends around.
  measureHand(side, sign) {
    const at = k => this.bones[side + k].wp;
    const along = at('finger2').clone().sub(at('hand')).normalize();
    const across = at('finger1').clone().sub(at('finger4'));
    const palm = new THREE.Vector3().crossVectors(along, across).multiplyScalar(sign).normalize();
    const axis = k => new THREE.Vector3().crossVectors(at(k + '1').clone().sub(at(k)), palm).normalize();
    const axes = {}; for (const f of ['0', ...FINGERS]) axes[f] = axis('finger' + f);
    return { bone: this.bones[side + 'hand'], inv: frameQ(along, palm).invert(), axes };
  }
  // Orientation of a bone's parent in character space.
  parentQ(B) {
    return this.model.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(B.b.parent.getWorldQuaternion(new THREE.Quaternion()));
  }
  // Point the two bones of a limb along dU and dF (character space). `palm` turns the wrist: the
  // forearm takes half of that twist so the skin does not pinch, and fingers follow `along`.
  aim(L, dU, dF, hand, along, palm) {
    const n = new THREE.Vector3().crossVectors(dU, dF).normalize();
    const qU = frameQ(dU, n).multiply(L.uInv).multiply(L.up.restW);
    const qF = frameQ(dF, n).multiply(L.fInv);
    if (hand) {
      const flat = palm.clone().addScaledVector(dF, -palm.dot(dF) / dF.lengthSq()).normalize();
      const a = Math.atan2(new THREE.Vector3().crossVectors(n, flat).dot(dF) / dF.length(), n.dot(flat));
      qF.premultiply(new THREE.Quaternion().setFromAxisAngle(dF.clone().normalize(), a * 0.5));
    }
    qF.multiply(L.low.restW);
    L.up.b.quaternion.copy(this.parentQ(L.up).invert().multiply(qU));
    L.low.b.quaternion.copy(qU.clone().invert().multiply(qF));
    if (hand) hand.bone.b.quaternion.copy(qF.clone().invert().multiply(frameQ(along, palm)).multiply(hand.inv).multiply(hand.bone.restW));
    return qF;
  }
  // Two-bone IK: put the end of the limb at `target` (character space), bending towards `pole`.
  reach(L, target, pole, hand, along, palm) {
    const S = this.root.worldToLocal(L.up.b.getWorldPosition(new THREE.Vector3()));
    const t = target.clone().sub(S), d = clamp(t.length(), 0.1, (L.lu + L.lf) * 0.998); t.normalize();
    const perp = pole.clone().addScaledVector(t, -pole.dot(t)).normalize();
    const c = clamp((L.lu * L.lu + d * d - L.lf * L.lf) / (2 * L.lu * d), -1, 1);
    const dU = t.clone().multiplyScalar(c * L.lu).addScaledVector(perp, Math.sqrt(1 - c * c) * L.lu);
    const dF = t.multiplyScalar(d).sub(dU);
    return this.aim(L, dU, dF, hand, along, palm);
  }
  // Bend the fingers towards the palm: 0 = flat hand, 1 = closed fist.
  curl(side, amount, thumb = amount * 0.5) {
    const { axes } = this.limbs[side + 'hand'];
    FINGERS.forEach((f, i) => {
      const a = amount * (1 + i * 0.07); // the little finger closes a bit more
      this.pose(`${side}finger${f}`, [[axes[f], a * 1.05]]);
      this.pose(`${side}finger${f}1`, [[axes[f], a * 1.45]]);
      this.pose(`${side}finger${f}2`, [[axes[f], a * 0.95]]);
    });
    this.pose(side + 'finger0', [[axes[0], thumb * 0.5]]);
    this.pose(side + 'finger01', [[axes[0], thumb * 0.8]]);
    this.pose(side + 'finger02', [[axes[0], thumb * 0.9]]);
  }
  // rotate a bone by `angle` around a character-space axis, on top of its rest pose (layered list)
  pose(k, rots) {
    const B = this.bones[k]; if (!B) return;
    const R = this.q.identity();
    for (const [axis, a] of rots) R.premultiply(this.tmp.setFromAxisAngle(axis, a));
    // local' = restLocal * (restW^-1 * R * restW)
    const d = B.restW.clone().invert().multiply(R).multiply(B.restW);
    B.b.quaternion.copy(B.rest).multiply(d);
  }
  // Walking and running. Each foot follows a path that stands still on the ground while it carries weight,
  // so it never slides, and the hips, knees and arms follow from that. `phase` runs 0..2 pi per two steps;
  // the left heel lands at 0 and the right one at pi.
  update(dt, speed, airborne) {
    this.t += dt;
    const ease = k => 1 - Math.exp(-dt * k);
    if (this.walkW < 0.03 && speed > 0.05) this.phase = GAIT.duty * TAU; // set off with the left foot
    const W = this.walkW = lerp(this.walkW, clamp(speed / 0.7, 0, 1), ease(speed > 0.3 ? 14 : 9));
    const Rn = this.runW = lerp(this.runW, clamp((speed - 1.7) / 2.9, 0, 1), ease(10));
    const A = this.air = lerp(this.air, airborne ? 1 : 0, ease(12)), mix = ([walk, run]) => lerp(walk, run, Rn);
    const stride = speed < 1.45 ? lerp(0.75, GAIT.stride[0], speed / 1.45) : lerp(GAIT.stride[0], GAIT.stride[1], clamp((speed - 1.45) / 3.55, 0, 1));
    const prev = this.phase; this.phase += (speed * dt / stride) * TAU;
    if (Math.floor(prev / Math.PI) !== Math.floor(this.phase / Math.PI) && speed > 0.3 && !airborne) this.onStep?.(speed);

    // the body leans into a change of speed and into a turn, and the knees give when landing
    if (dt > 0) {
      const yaw = this.root.rotation.y, turn = Math.atan2(Math.sin(yaw - this.lastYaw), Math.cos(yaw - this.lastYaw)) / dt;
      this.push = lerp(this.push, clamp((speed - this.lastSpeed) / dt * 0.018, -0.12, 0.14), ease(9));
      this.bank = lerp(this.bank, clamp(speed * turn / 9.8, -0.2, 0.2), ease(7));
      this.lastYaw = yaw; this.lastSpeed = speed;
      if (this.wasAir && !airborne) this.dipV = 1.1;
      this.wasAir = airborne;
      const n = Math.ceil(dt * 120); for (let i = 0; i < n; i++) { this.dipV += (-this.dip * 190 - this.dipV * 22) * dt / n; this.dip += this.dipV * dt / n; }
    }

    const p = this.phase / TAU, g = { stride, duty: Math.min(GAIT.duty, GAIT.reach / stride), front: mix(GAIT.front), strike: mix(GAIT.strike), off: mix(GAIT.off), rise: mix(GAIT.rise), lift: mix(GAIT.lift), kick: mix(GAIT.kick) };
    const L = this.leftSign, s = Math.sin(this.phase), c = Math.cos(this.phase), breathe = Math.sin(this.t * 1.7) * 0.02 * (1 - W);
    const feet = [['l', L, footAt(p, g, this.foot)], ['r', -L, footAt(p + 0.5, g, this.foot)]].map(([side, sign, f]) => {
      const rest = this.bones[side + 'foot'].wp, close = 4 * W * (1 - W) * Math.min(0.05, Math.abs(f.z) * 0.15); // feet lift a little to come together when stopping
      const at = new THREE.Vector3(lerp(rest.x, sign * mix([0.085, 0.05]), W), rest.y + f.y * W + close, rest.z + f.z * W);
      at.lerp(_foot.set(rest.x, rest.y + 0.2 - (sign === L ? 0 : 0.06), rest.z + (sign === L ? 0.16 : -0.2)), A); // in the air: one knee up, one leg trailing
      return { side, sign, at, down: f.down, pitch: lerp(f.pitch * W, 0.55, A), toe: f.toe * W * (1 - A) };
    });

    // hips: highest over the standing leg when walking, lowest there when running; they swing over that leg and turn with the stride
    const top = mix([0.31, (0.5 + g.duty) / 2]), hipTurn = -L * c * W * mix([0.085, 0.13]), hipDrop = L * Math.sin(this.phase + 0.35) * W * mix([0.05, 0.06]), G = 1 - A;
    const hip = this.bones.pelvis.wp, sway = L * s * W * mix([0.022, 0.012]) - this.bank * 0.12;
    let hipY = hip.y - 0.006 - W * mix([0.028, 0.055]) * G + W * G * mix([0.014, 0.032]) * Math.cos(2 * TAU * (p - top)) - this.dip;
    let over = 0; for (const f of feet) if (f.down && A < 0.5) { // never higher than the standing leg is long
      const leg = this.limbs[f.side + 'leg'], len = (leg.lu + leg.lf) * 0.996, dx = f.at.x - (this.bones[f.side + 'thigh'].wp.x + sway), dz = f.at.z;
      over = Math.max(over, hipY - f.at.y - Math.sqrt(Math.max(0.2, len * len - dx * dx - dz * dz)));
    }
    this.sink = lerp(this.sink, Math.min(over, 0.1), ease(20)); hipY -= this.sink;
    this.model.position.set(sway, this.baseY + hipY - hip.y, 0);

    const lean = W * mix([0.03, 0.2]) + this.push + this.dip * 1.2, chest = L * c * W * mix([0.07, 0.16]), twist = (chest - hipTurn) / 3, bend = (lean + breathe) / 3, roll = (-this.bank * 0.8 - hipDrop) / 3;
    this.pose('pelvis', [[AX, lean * 0.3], [AZ, hipDrop], [AY, hipTurn]]);
    for (const k of ['spine', 'spine1', 'spine2']) this.pose(k, [[AX, bend * 0.7], [AZ, roll], [AY, twist]]);
    // the eyes stay level and on the way ahead
    this.pose('neck', [[AX, -lean * 0.3], [AZ, this.bank * 0.3], [AY, -chest * 0.5]]);
    this.pose('head', [[AX, -lean * 0.45], [AZ, this.bank * 0.3], [AY, -chest * 0.5]]);

    this.root.updateMatrixWorld(true);
    for (const { side, sign, at, pitch, toe } of feet) {
      const qF = this.reach(this.limbs[side + 'leg'], at, _pole.set(sign * 0.08, 0.15, 1)), foot = this.bones[side + 'foot'];
      foot.b.quaternion.copy(qF.invert().multiply(this.tmp.setFromAxisAngle(AX, pitch)).multiply(foot.restW));
      this.pose(side + 'toe0', [[AX, toe]]);
    }
    // Arms hang from the shoulders and swing against the leg on the same side; elbows bend for running.
    const arm = (side, sign, ph) => {
      const back = Math.cos(ph - 0.15), ahead = Math.max(0, -back); // back: 1 = arm behind, as the leg on this side lands ahead
      const swing = W * (back * mix([0.3, 0.62]) + mix([0.02, 0.12])) - lean * 0.5 - A * 0.5; // + = backwards
      const elbow = 0.2 + W * (mix([0.1, 1.3]) + ahead * mix([0.22, 0.2])) + A * 0.5;
      const out = 0.15 + W * Rn * 0.06 + A * 0.25 + breathe * 0.5;
      const dU = new THREE.Vector3(sign * out, -1, 0).applyAxisAngle(AX, swing).applyAxisAngle(AY, chest);
      const dF = new THREE.Vector3(sign * lerp(0.05, -0.1 - ahead * 0.22, Rn * W), -1, 0).applyAxisAngle(AX, swing - elbow).applyAxisAngle(AY, chest);
      this.aim(this.limbs[side + 'arm'], dU, dF, this.limbs[side + 'hand'], dF, _pole.set(-sign, 0, -0.35)); // palms face the body
      this.curl(side, 0.32 + Rn * 0.42 + breathe);
    };
    arm('l', L, this.phase); arm('r', -L, this.phase + Math.PI);
  }

  // Sit on the bike: hands on the grips, feet on the pedals, one foot down when stopped.
  ride(dt, bike) {
    this.still(dt);
    const L = this.leftSign, breathe = Math.sin(this.t * 1.9) * 0.012, down = bike.footDown;
    const hip = this.bones.pelvis.wp;
    const push = Math.sin(bike.crank) * bike.pedalling;
    this.model.position.set(0, this.baseY + bike.seat.y - hip.y, bike.seat.z - hip.z);
    this.pose('pelvis', [[AX, 0.06], [AZ, push * 0.025]]);
    this.pose('spine', [[AX, 0.06]]);
    this.pose('spine1', [[AX, 0.13 + breathe], [AZ, -push * 0.02]]);
    this.pose('spine2', [[AX, 0.12 + breathe], [AY, bike.steer * 0.25]]);
    this.pose('head', [[AX, -0.28], [AY, bike.steer * 0.5]]);
    this.root.updateMatrixWorld(true);

    const target = new THREE.Vector3(), along = new THREE.Vector3(), palm = new THREE.Vector3(), grip = new THREE.Vector3();
    for (const [side, sign] of [['l', L], ['r', -L]]) {
      // feet: the ball of the foot sits on the pedal, the ankle is behind and above it
      const free = side === 'l' ? down : 0;
      bike.pedal(sign, target);
      const tip = lerp(0.12 + 0.16 * Math.sin(bike.crank + (sign > 0 ? 0 : Math.PI)), 0.68, free);
      target.lerp(_foot.set(sign * 0.25, 0.035, 0.0), free);
      const ball = _ball.set(0, 0.1, -0.125).applyAxisAngle(AX, tip);
      target.add(ball); target.x += sign * -0.02;
      const pole = new THREE.Vector3(sign * (0.12 + free * 0.15), 0.25, 1);
      const qF = this.reach(this.limbs[side + 'leg'], target, pole);
      const foot = this.bones[side + 'foot'];
      foot.b.quaternion.copy(qF.invert().multiply(this.tmp.setFromAxisAngle(AX, tip)).multiply(foot.restW)); this.pose(side + 'toe0', []); this.pose('neck', []);
      // hands: palm down over the grip, fingers wrapped round it
      bike.grip(sign, grip, along, palm);
      target.copy(grip).addScaledVector(along, -0.078).addScaledVector(palm, -0.032);
      this.reach(this.limbs[side + 'arm'], target, new THREE.Vector3(sign * 0.75, -0.6, -0.45), this.limbs[side + 'hand'], along, palm);
      this.curl(side, 0.82, 0.7);
    }
  }
  // Sit behind the rider of a motorbike (motorbike.js): feet on the back pegs, hands on the rider's waist.
  pillion(dt, bike) {
    this.still(dt);
    const L = this.leftSign, breathe = Math.sin(this.t * 1.7) * 0.012, hip = this.bones.pelvis.wp;
    this.model.position.set(0, this.baseY + bike.seat2.y - hip.y, bike.seat2.z - hip.z);
    this.pose('pelvis', [[AX, 0.02]]);
    this.pose('spine', [[AX, 0.03]]);
    this.pose('spine1', [[AX, 0.05 + breathe]]);
    this.pose('spine2', [[AX, 0.05 + breathe]]);
    this.pose('neck', []);
    this.pose('head', [[AX, -0.1], [AY, 0.12]]); // looking past the rider
    this.root.updateMatrixWorld(true);
    const target = new THREE.Vector3(), along = new THREE.Vector3(), palm = new THREE.Vector3();
    for (const [side, sign] of [['l', L], ['r', -L]]) {
      const tip = 0.1, foot = this.bones[side + 'foot'];
      bike.peg2(sign, target).add(_ball.set(0, 0.1, -0.125).applyAxisAngle(AX, tip));
      const qF = this.reach(this.limbs[side + 'leg'], target, _pole.set(sign * 0.45, 0.35, 1));
      foot.b.quaternion.copy(qF.invert().multiply(this.tmp.setFromAxisAngle(AX, tip)).multiply(foot.restW)); this.pose(side + 'toe0', []);
      along.set(-sign * 0.25, -0.1, 1).normalize(); palm.set(-sign, 0, -0.25).normalize();
      bike.waist(sign, target).addScaledVector(along, -0.08);
      this.reach(this.limbs[side + 'arm'], target, new THREE.Vector3(sign * 0.8, -0.7, -0.3), this.limbs[side + 'hand'], along, palm);
      this.curl(side, 0.35, 0.2);
    }
  }
  // seated: what walking had built up is forgotten
  still(dt) { this.act = null; this.t += dt; this.walkW = this.runW = this.air = this.push = this.bank = this.dip = this.dipV = this.sink = this.lastSpeed = 0; this.wasAir = false; this.lastYaw = this.root.rotation.y; }
  dispose() { this.model.traverse(o => { if (o.isSkinnedMesh) o.skeleton.dispose(); }); }
  standUp() { this.act = null; this.model.position.set(0, this.baseY, 0); }
}
const _foot = new THREE.Vector3(), _ball = new THREE.Vector3(), _pole = new THREE.Vector3();

// ---------------------------------------------------------------- how a foot moves, as [walking, running]
const TAU = Math.PI * 2;
const GAIT = {
  stride: [1.38, 3.2],   // metres covered by two steps
  duty: 0.6, reach: 0.83, // part of the cycle a foot is on the ground, and the furthest the body moves over it in metres:
                         // long strides shorten the contact, and under half the cycle both feet leave the ground
  front: [0.29, 0.3],    // how far ahead of the hips the foot lands
  strike: [-0.32, -0.06], // foot angle on landing (toes up is negative)
  off: [1.0, 1.0],       // and on pushing off, heel up
  rise: [0.5, 0.42],     // when in the ground phase the heel starts to come up
  lift: [0.04, 0.25],   // extra height while the foot swings forward
  kick: [0.05, 0.6],     // extra heel-up angle early in the swing
};
// Cubic from a to b with the given slopes.
const hermite = (a, b, sa, sb, t) => { const u = t * t, v = u * t; return a * (2 * v - 3 * u + 1) + sa * (v - 2 * u + t) + b * (3 * u - 2 * v) + sb * (v - u); };

// The foot on the ground, k = 0 landing .. 1 pushing off. It rolls over the heel, then over the ball of the foot,
// and the point it rolls over stays put. y and z are the ankle's distance from where it is when standing.
function planted(k, g, { up, toe, heel }) {
  const land = clamp(1 - k / 0.16, 0, 1), rise = clamp((k - g.rise) / (1 - g.rise), 0, 1);
  const pitch = g.strike * land * land + g.off * rise * rise, over = pitch < 0 ? heel : toe, s = Math.sin(pitch), c = Math.cos(pitch);
  return { y: up * c + over * s - up, z: g.front - g.stride * g.duty * k + over + up * s - over * c, pitch };
}
// The foot at any point p of the cycle (0 = landing). Position, angle and their speeds all join up smoothly.
function footAt(p, g, shape) {
  p -= Math.floor(p);
  if (p < g.duty) { const f = planted(p / g.duty, g, shape); f.down = true; f.toe = -Math.max(0, f.pitch); return f; }
  const E = 1e-3, u = (p - g.duty) / (1 - g.duty), rate = (1 - g.duty) / g.duty / E;
  const a = planted(1, g, shape), a0 = planted(1 - E, g, shape), b = planted(0, g, shape), b1 = planted(E, g, shape);
  const join = (q, t, k) => hermite(a[q], b[q], (a[q] - a0[q]) * rate / k, (b1[q] - b[q]) * rate * 0.7, t), bump = u * u * (1 - u) ** 3 / 0.03456;
  // the foot levels out early in the swing, and the toes relax as it leaves the ground
  const pitch = join('pitch', 1 - (1 - u) ** 1.6, 1.6) + g.kick * bump, toe = -g.off * Math.max(0, 1 - u * 2.5) ** 2;
  const clear = shape.up * Math.cos(pitch) + shape.toe * Math.sin(pitch) - shape.up + 0.085 * Math.sin(clamp(pitch + toe, 0, 1.5)) + 0.012 * bump; // ankle height that keeps the toes off the ground
  return { y: Math.max(clear, join('y', u, 1) + g.lift * bump), z: join('z', u, 1), pitch, toe, down: false };
}
