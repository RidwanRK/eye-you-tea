// The student: Rocketbox avatar (MIT) with procedural idle / walk / run / jump / cycling animation.
// Character space: +x = the student's left, +y = up, +z = forward. The model rests in an A-pose.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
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
  const gltf = await new GLTFLoader().loadAsync(url);
  const model = gltf.scene;
  model.traverse(o => {
    if (o.isMesh) {
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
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
    this.phase = 0; this.walkW = 0; this.runW = 0; this.air = 0; this.t = 0; this.lastStep = 0;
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
  update(dt, speed, airborne) {
    this.t += dt;
    const ww = clamp(speed / 1.4, 0, 1), rw = clamp((speed - 1.6) / 3.2, 0, 1);
    this.walkW = lerp(this.walkW, ww, 1 - Math.exp(-dt * 10));
    this.runW = lerp(this.runW, rw, 1 - Math.exp(-dt * 8));
    this.air = lerp(this.air, airborne ? 1 : 0, 1 - Math.exp(-dt * 12));
    const stride = lerp(1.45, 2.7, this.runW);
    const prev = this.phase;
    this.phase += (speed * dt / stride) * Math.PI * 2;
    if (speed < 0.05) this.phase += dt * 0.0;
    // footstep events at each half cycle
    if (Math.floor(prev / Math.PI) !== Math.floor(this.phase / Math.PI) && speed > 0.3 && !airborne) this.onStep && this.onStep(speed);

    const W = this.walkW, Rn = this.runW, A = this.air, ph = this.phase, L = this.leftSign;
    const s = Math.sin(ph), c = Math.cos(ph);
    const breathe = Math.sin(this.t * 1.7) * 0.02 * (1 - W);
    const thighAmp = W * lerp(0.42, 0.72, Rn);
    const kneeAmp = W * lerp(0.55, 1.35, Rn);
    const armAmp = W * lerp(0.32, 0.7, Rn);
    const lean = Rn * 0.2 + W * 0.04;
    // legs: forward is +z; positive X rotation swings a hanging limb backwards
    const legs = (side, ph2) => {
      const sw = Math.sin(ph2), kn = Math.max(0, Math.sin(ph2 + 1.2));
      const thigh = -sw * thighAmp - A * 0.9 - (lean * 0.5 + breathe);
      this.pose(side + 'thigh', [[AX, thigh]]);
      this.pose(side + 'calf', [[AX, kn * kneeAmp + A * 1.4 + W * 0.08]]);
      this.pose(side + 'foot', [[AX, -0.25 * kn * kneeAmp * 0.6 + sw * 0.15 * W - A * 0.3]]);
    };
    legs('l', ph); legs('r', ph + Math.PI);
    // pelvis bob and sway
    const bob = W * (Math.abs(c) * lerp(0.03, 0.07, Rn)) - A * 0.0;
    this.model.position.y = this.baseY - W * lerp(0.02, 0.05, Rn) + bob;
    this.pose('pelvis', [[AY, s * 0.08 * W], [AZ, c * 0.035 * W]]);
    this.pose('spine', [[AX, lean * 0.5 + breathe]]);
    this.pose('spine1', [[AX, lean * 0.35 + breathe], [AY, -s * 0.06 * W]]);
    this.pose('spine2', [[AX, lean * 0.15], [AY, -s * 0.04 * W]]);
    this.pose('head', [[AX, -lean * 0.5]]);
    // Arms hang from the shoulders and swing against the leg on the same side.
    this.root.updateMatrixWorld(true);
    const arm = (side, sign, ph2) => {
      const swing = Math.sin(ph2) * armAmp + Rn * 0.18 - A * 0.5; // + = backwards
      const bend = 0.2 + W * lerp(0.12, 1.25, Rn) + Math.max(0, -Math.sin(ph2)) * armAmp * 0.45 + A * 0.5;
      const out = 0.16 + A * 0.25 + breathe * 0.5;
      const dU = new THREE.Vector3(sign * out, -1, 0).applyAxisAngle(AX, swing);
      const dF = new THREE.Vector3(sign * lerp(0.03, -0.2, Rn), -1, 0).applyAxisAngle(AX, swing - bend);
      this.aim(this.limbs[side + 'arm'], dU, dF);
      this.bones[side + 'hand'].b.quaternion.copy(this.bones[side + 'hand'].rest);
      this.curl(side, 0.24 + Rn * 0.5 + breathe);
    };
    arm('l', L, ph); arm('r', -L, ph + Math.PI);
  }

  // Sit on the bike: hands on the grips, feet on the pedals, one foot down when stopped.
  ride(dt, bike) {
    this.t += dt; this.walkW = this.runW = this.air = 0;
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
      foot.b.quaternion.copy(qF.invert().multiply(this.tmp.setFromAxisAngle(AX, tip)).multiply(foot.restW));
      // hands: palm down over the grip, fingers wrapped round it
      bike.grip(sign, grip, along, palm);
      target.copy(grip).addScaledVector(along, -0.078).addScaledVector(palm, -0.032);
      this.reach(this.limbs[side + 'arm'], target, new THREE.Vector3(sign * 0.75, -0.6, -0.45), this.limbs[side + 'hand'], along, palm);
      this.curl(side, 0.82, 0.7);
    }
  }
  dispose() { this.model.traverse(o => { if (o.isSkinnedMesh) o.skeleton.dispose(); }); }
  standUp() { this.model.position.set(0, this.baseY, 0); }
}
const _foot = new THREE.Vector3(), _ball = new THREE.Vector3();
