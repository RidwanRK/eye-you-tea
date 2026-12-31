// The student: a Rocketbox avatar (MIT). Standing, walking and running are motion capture (src/motion.js), fitted to the
// ground and to how they really move by IK; riding, and the poses of the games and emotes, are worked out here.
// Character space: +x = the student's left, +y = up, +z = forward. The model rests in an A-pose.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clamp, lerp } from './util.js';
import { gait, Idle } from './motion.js';
import { LOOKS, COLOURS, lookOf } from './looks.js';
import { outfit, tuck } from './outfits.js';
import { asset } from './assets.js';
import { skin, HAIR } from './skin.js';

const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
const FINGERS = ['1', '2', '3', '4'];
const norm = s => s.toLowerCase().replace(/[\s_]/g, '');

// Rotation whose X axis is `a` and whose Z axis is `b` made square to it.
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4();
function frameQ(a, b, out = new THREE.Quaternion()) {
  _x.copy(a).normalize(); _z.copy(b).addScaledVector(_x, -b.dot(_x)).normalize(); _y.crossVectors(_z, _x);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

let scale = 0; // from the avatars' centimetres to metres, by the student, who is 1.78 m: the others are as tall as they are next to that

// One of the people in LOOKS: { look, model (in its rest pose, to be copied), body (its body material) }
async function loadPerson(look) {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(asset(`models/${LOOKS[look].file}.glb`)); // meshopt-compressed (see models/README.md)
  const model = gltf.scene, person = { look, model, body: null, materials: new Set() };
  mergeParts(model);
  model.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    const m = o.material; person.materials.add(m); m.envMapIntensity = 0.7;
    if (m.name === 'hair') { m.alphaTest = 0.45; m.side = THREE.DoubleSide; m.alphaToCoverage = true; m.color.setRGB(...HAIR); } // the last: soft ends to the hair, where there is antialiasing
    if (m.name === 'head' || m.name === 'body') skin(m);
    if (m.name === 'body') person.body = m;
  });
  model.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(model); scale ||= 1.78 / (bb.max.y - bb.min.y);
  model.scale.multiplyScalar(scale); model.position.y = -bb.min.y * scale;
  model.updateMatrixWorld(true);
  // A sphere round each part in the rest pose, made big enough for any pose (striding, sitting on the bike), so that
  // characters off screen or outside a shadow cascade are skipped. Clones keep it.
  model.traverse(o => { if (o.isSkinnedMesh) { o.computeBoundingSphere(); o.boundingSphere.radius *= 1.35; } });
  return person;
}

// My own character, who can also make everybody else (spawn). prepare(material): called for every material that comes later.
export async function loadCharacter(motion) {
  const people = [await loadPerson(0)], coming = [], me = new Animator(new THREE.Group(), clone(people[0].model), motion);
  me.prepare = null;
  me.materials = () => people.flatMap(p => [...(p?.materials || [])]);
  // Has a look been loaded? If not, it is from now on.
  me.has = look => { if (!people[look]) me.fetch(look); return !!people[look]; };
  me.fetch = look => (coming[look] ??= loadPerson(look).then(p => { people[look] = p; if (me.prepare) p.materials.forEach(me.prepare); }, e => { console.warn(`${LOOKS[look].file} did not load:`, e); setTimeout(() => { coming[look] = undefined; }, 20000); }));
  me.become = async look => { me.wanted = look; if (!people[look]) await me.fetch(look); if (people[look] && me.wanted === look && me.look !== look) me.fit(clone(people[look].model), look); };
  // The clothes of an outfit, ready to be worn. shirt: a player's choice (src/looks.js). Clothes are made for the body someone
  // has: the student stands in for a look not loaded yet.
  const clothes = (look, shirt) => { const p = people[look], o = outfit(p, (shirt || 0) % COLOURS); if (me.prepare) p.materials.forEach(me.prepare); return o; };
  me.shirt = i => clothes(0, i).body; // the student's body material in that outfit, without what is worn on top; null: their own
  me.clothe = (A, shirt) => A.dress(clothes(A.look, shirt));
  // shirt: a material for the body, or null for their own
  me.spawn = (shirt, look = 0) => {
    const p = people[look] || people[0], A = new Animator(new THREE.Group(), clone(p.model), motion, p.look); A.body = p.body;
    A.wear(shirt); return A;
  };
  me.spawnAs = shirt => { const A = me.spawn(null, lookOf(shirt)); me.clothe(A, shirt); return A; }; // someone as they chose to be
  me.body = people[0].body; const fit = me.fit; me.fit = function (model, look) { fit.call(this, model, look); this.body = people[look].body; };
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
  constructor(root, model, motion, look = 0) {
    this.root = root; this.motion = motion; this.model = null; this.body = null;
    this.onStep = null; // (speed): a foot has come down
    this.gaze = null;   // where they look, from straight ahead: [left, down] in radians, or null
    this.fit(model, look);
  }
  // Put this body on: everything about it is measured afresh, in its rest pose.
  fit(model, look) {
    this.model?.removeFromParent(); this.worn = []; this.model = model; this.look = look; model.updateMatrixWorld(true);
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
    this.fed = null; // food in their hands (src/carry.js)
    this.act = null; // what they are doing besides walking (src/emotes.js perform)
    this.phase = 0; this.walkW = 0; this.air = 0; this.airT = 0; this.t = 0;
    this.push = this.bank = this.sink = this.dip = this.dipV = this.lastSpeed = this.lastYaw = 0; this.wasAir = false;
    const ankle = this.bones.lfoot.wp;
    this.foot = { up: ankle.y, toe: this.bones.ltoe0.wp.y }; // heights at rest of the ankle and of the ball of the foot
    this.size = this.bones.pelvis.wp.y / 0.8952; // how long their legs are, next to those of who was recorded
    const M = this.motion, who = this.who = LOOKS[look].who;
    this.idle = new Idle(M, who); this.stand = M.pose(); this.pace = M.pose(); this.other = M.pose();
    this.track = M.bones.map(k => this.bones[k]?.b); this.digits = M.fingers.map(k => this.bones[k]?.b);
    this.lids = ['l', 'r'].flatMap(k => [['top', -0.72], ['bottom', 0.2]].map(([e, a]) => { const B = this.bones[`${k}eyeblink${e}`]; return B && { b: B.b, at: B.restPos, q: B.rest, eye: this.bones[k + 'eye'].restPos, shut: a }; })).filter(Boolean);
    this.blinkAt = Math.random() * 4; this.shut = 0;
    this.steps = { l: planted(), r: planted() }; this.place = new THREE.Vector3(1e9, 0, 0); // see the feet, below
    this.gazeYaw = this.gazePitch = 0;
    this.q = new THREE.Quaternion(); this.tmp = new THREE.Quaternion();
    this.baseY = model.position.y;
    this.limbs = {};
    for (const [side, sign] of [['l', this.leftSign], ['r', -this.leftSign]]) {
      this.limbs[side + 'arm'] = this.measureLimb(side + 'upperarm', side + 'forearm', side + 'hand');
      this.limbs[side + 'leg'] = this.measureLimb(side + 'thigh', side + 'calf', side + 'foot', AX);
      this.limbs[side + 'hand'] = this.measureHand(side, sign);
    }
    this.root.add(model);
  }
  // Another material for the body (a dyed shirt), or null for its own.
  wear(mat) { this.model.traverse(o => { if (o.isMesh && !this.worn.includes(o) && o.material.name.startsWith('body')) o.material = mat || this.body; }); }
  // A whole outfit (src/outfits.js), in place of what they had on.
  dress({ body, bald, parts }) {
    for (const m of this.worn) m.removeFromParent();
    this.wear(body); let skin;
    this.model.traverse(o => { if (!o.isSkinnedMesh) return; if (o.material.name.startsWith('body')) skin = o; if (o.material.name === 'hair') o.visible = !bald; });
    this.worn = parts.map(({ geometry, material }) => {
      const m = new THREE.SkinnedMesh(geometry, material); m.name = 'worn'; m.castShadow = skin.castShadow; m.receiveShadow = true; m.boundingSphere = skin.boundingSphere.clone();
      m.position.copy(skin.position); m.quaternion.copy(skin.quaternion); m.scale.copy(skin.scale); skin.parent.add(m); m.updateMatrixWorld(true); m.bind(skin.skeleton, skin.bindMatrix);
      if (m.morphTargetInfluences) { m.userData.thighs = [this.bones.lthigh.b, this.bones.rthigh.b]; m.onBeforeRender = m.onBeforeShadow = tuck; }
      return m;
    });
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
  // The eyes shut for a moment every few seconds.
  blink() {
    if (this.chewing) { this.chewing = false; this.pose('mjaw', []); } // the mouth is shut unless src/carry.js opens it
    if (this.t > this.blinkAt + 0.22) this.blinkAt = this.t + (Math.random() < 0.15 ? 0.12 : 1.5 + Math.random() * 4.5);
    const k = clamp(1 - Math.abs(this.t - this.blinkAt - 0.09) / 0.08, 0, 1);
    if (!k && !this.shut) return;
    this.shut = k; // the lids turn round the middle of the eye; z is the head's own axis from ear to ear
    for (const l of this.lids) { _q.setFromAxisAngle(AZ, -l.shut * k); l.b.quaternion.copy(l.q).premultiply(_q); l.b.position.copy(l.at).sub(l.eye).applyQuaternion(_q).add(l.eye); }
  }
  // Put on a pose of src/motion.js.
  wearPose(p) {
    for (let i = 0; i < this.track.length; i++) this.track[i]?.quaternion.fromArray(p.q, i * 4);
    if (p.fingers) for (let i = 0; i < this.digits.length; i++) this.digits[i]?.quaternion.fromArray(p.fingers, i * 4);
    this.model.position.set(p.hip[0] * this.size, this.baseY + p.hip[1] * this.size, p.hip[2] * this.size);
  }
  // A clip played as it was recorded, t seconds in (the emotes).
  play(name, t) { this.wearPose(this.motion.sample(name, t / this.motion.clips[name].secs, this.pace)); this.root.updateMatrixWorld(true); }
  // Sitting on a seat `top` metres above the feet, t seconds in: as recorded, but with the hips on that seat and the feet on the floor.
  sit(t, top) {
    this.play('seat', t); const root = this.root, to = SIDES.map(s => { const f = this.bones[s + 'foot'].b, v = root.worldToLocal(f.getWorldPosition(new THREE.Vector3())); v.y = this.foot.up; v.z -= this.model.position.z + 0.05; return [v, f.getWorldQuaternion(new THREE.Quaternion())]; });
    this.model.position.set(0, this.baseY + top + 0.09 - this.bones.pelvis.wp.y, -0.05); root.updateMatrixWorld(true);
    SIDES.forEach((s, i) => this.legTo(s, ...to[i])); root.updateMatrixWorld(true);
  }
  // Getting up a low wall: t seconds into the recording, the top `up` metres above where they are now.
  scale(t, up) { this.wearPose(this.motion.moment('climb', t, this.pace)); this.model.position.y += up; this.root.updateMatrixWorld(true); }
  // Turn a bone further by `angle` round a character-space axis, from wherever it is now.
  turn(k, axis, angle) {
    const B = this.bones[k], P = this.parentQ(B); _q.setFromAxisAngle(axis, angle);
    B.b.quaternion.premultiply(P).premultiply(_q).premultiply(P.invert());
  }
  // Standing, walking and running, at any speed: the two recordings nearest in speed are mixed, in step, and played as fast
  // as the ground goes by. `phase` runs 0..1 per two steps; the left heel lands at 0, the right one half way.
  update(dt, speed, airborne) {
    this.t += dt;
    const M = this.motion, ease = k => 1 - Math.exp(-dt * k), root = this.root;
    if (this.walkW < 0.03 && speed > 0.05) this.phase = 0.6; // set off with the left foot
    const moving = speed > 0.08; if (!moving && this.lastSpeed > 0.08) this.idle.settle();
    const W = this.walkW = lerp(this.walkW, moving ? clamp(speed / 0.5, 0, 1) : 0, ease(moving ? 11 : 8));
    if (airborne) this.airT = this.wasAir ? this.airT + dt : 0; // s off the ground
    const A = this.air = lerp(this.air, airborne ? 1 : 0, ease(airborne ? 18 : 14)), g = gait(M, this.who, speed);
    const prev = this.phase; this.phase += speed * dt / (g.stride * this.size) * (1 - A * 0.75); // the legs all but stop in the air
    if (Math.floor(prev * 2) !== Math.floor(this.phase * 2) && speed > 0.3 && !airborne) this.onStep?.(speed);

    // the body leans into a change of speed and into a turn, and the knees give when landing
    if (dt > 0) {
      const yaw = root.rotation.y, turn = Math.atan2(Math.sin(yaw - this.lastYaw), Math.cos(yaw - this.lastYaw)) / dt;
      this.push = lerp(this.push, clamp((speed - this.lastSpeed) / dt * 0.016, -0.13, 0.13), ease(7));
      this.bank = lerp(this.bank, clamp(speed * turn / 9.8, -0.24, 0.24), ease(6));
      this.lastYaw = yaw; this.lastSpeed = speed;
      if (this.wasAir && !airborne) { this.dipV = 1.5; if (this.airT > 0.3 && speed > 2.5) this.phase = Math.floor(this.phase) + 0.99; } // a running jump comes down on the left foot
      this.wasAir = airborne;
      const n = Math.ceil(dt * 120); for (let i = 0; i < n; i++) { this.dipV += (-this.dip * 150 - this.dipV * 19) * dt / n; this.dip += this.dipV * dt / n; }
    }

    let p = this.stand;
    if (W < 0.995) p.copy(this.idle.step(dt)).fingers = this.idle.now.fingers;
    if (W > 0.005) {
      const q = M.sample(g.a, this.phase, this.pace), hand = g.w < 0.5 ? q.fingers : M.clips[g.b].fingers;
      if (g.w > 0.005) q.mix(M.sample(g.b, this.phase, this.other), g.w);
      p.mix(q, W * W * (3 - 2 * W)); if (W > 0.5) p.fingers = hand;
    }
    if (A > 0.01) { // off the ground: a jump from standing, or from a run
      const at = ([up, down]) => Math.min(up + this.airT * (down - up) / FLIGHT, down - 0.02), w = clamp((speed - 1.2) / 2.3, 0, 1), fingers = p.fingers;
      p.mix(M.moment('jump', at(JUMP), this.other).mix(M.moment('leap', at(LEAP), this.pace), w), A).fingers = fingers;
    }
    this.wearPose(p);
    if (Math.abs(this.push) + Math.abs(this.bank) + this.dip > 1e-3) {
      root.updateMatrixWorld(true);
      this.turn('pelvis', AX, this.push * 0.6 + this.dip * 0.9); this.turn('pelvis', AZ, -this.bank * 0.45);
      this.turn('spine1', AX, this.push * 0.4 + this.dip * 1.1); this.turn('spine1', AZ, -this.bank * 0.35);
      this.turn('head', AX, -this.push * 0.6 - this.dip * 1.4); this.turn('head', AZ, this.bank * 0.5);
    }
    this.lookAbout(ease(5), 1 - A);
    this.feet(dt, g, W, A);
    this.blink();
  }
  // The head, and a little of the chest, turned to where they look.
  lookAbout(k, w) {
    const [yaw, pitch] = this.gaze || NOWHERE, far = Math.abs(yaw) > 2; // not over their shoulder
    this.gazeYaw = lerp(this.gazeYaw, far ? 0 : clamp(yaw, -1.15, 1.15) * w, k); this.gazePitch = lerp(this.gazePitch, far ? 0 : clamp(pitch, -0.45, 0.5) * w, k);
    if (Math.abs(this.gazeYaw) + Math.abs(this.gazePitch) < 1e-3) return;
    for (const [b, y, q] of [['spine2', 0.18, 0], ['neck', 0.32, 0.4], ['head', 0.5, 0.6]]) { _axis.set(Math.cos(this.gazeYaw * y), 0, -Math.sin(this.gazeYaw * y)); this.turn(b, AY, this.gazeYaw * y); if (q) this.turn(b, _axis, this.gazePitch * q); }
  }

  // The feet. While a foot carries weight it stays where it came down in the world, however the body above it moves: `off` is
  // how far that is from where the recording has it, and it fades once the foot lifts. Someone who comes to a stop, or
  // is turned round, with their feet in the wrong place takes a small step with each instead of sliding them.
  feet(dt, g, W, A) {
    const root = this.root; root.updateMatrixWorld(true);
    const far = this.place.distanceTo(root.position) > 1; this.place.copy(root.position); // taken elsewhere: start afresh
    const u = this.phase - Math.floor(this.phase), S = this.steps, going = W > 0.5;
    for (const side of SIDES) {
      const f = S[side], foot = this.bones[side + 'foot'].b, toe = this.bones[side + 'toe0'].b;
      foot.getWorldPosition(f.ankle); foot.getWorldQuaternion(f.q); toe.getWorldPosition(f.at);
      const [a, b] = g.down[side], x = u - a - Math.floor(u - a), down = A < 0.3 && (!going || x < b - a);
      if (far || dt === 0) { f.down = false; f.off.set(0, 0, 0); f.step = 1; }
      if (down) {
        if (!f.down) { f.lock.copy(f.at).add(f.off); f.step = 1; }
        if (f.step < 1) { // on its way to a better place
          f.step = Math.min(1, f.step + dt / STEP); const k = f.step * f.step * (3 - 2 * f.step);
          f.off.copy(f.from).multiplyScalar(1 - k); f.lock.copy(f.at).add(f.off);
        } else { f.off.subVectors(f.lock, f.at); if (going && f.off.length() > 0.18) { f.off.setLength(0.18); f.lock.copy(f.at).add(f.off); } }
      } else { f.off.multiplyScalar(Math.exp(-dt * 14)); f.step = 1; }
      f.off.y = 0; f.down = down;
    }
    if (!going && A < 0.3 && S.l.step >= 1 && S.r.step >= 1) { // both are down: the one further out goes first
      const f = S.l.off.lengthSq() > S.r.off.lengthSq() ? S.l : S.r;
      if (f.off.length() > 0.045) { f.step = 0; f.from.copy(f.off); }
    }
    // the hips are never higher than the legs reach
    let over = 0; const T = [];
    for (const side of SIDES) {
      const f = S[side], leg = this.limbs[side + 'leg'], t = f.ankle.clone().add(f.off); root.worldToLocal(t);
      if (f.step < 1) t.y += Math.sin(f.step * Math.PI) * Math.min(0.09, 0.03 + f.from.length() * 0.22);
      if (A < 0.5) t.y = Math.max(t.y, this.foot.up * 0.9);
      T.push(t); const h = root.worldToLocal(leg.up.b.getWorldPosition(_hip)), r = (leg.lu + leg.lf) * 0.997;
      if (f.down) over = Math.max(over, h.y - t.y - Math.sqrt(Math.max(0.1, r * r - (h.x - t.x) ** 2 - (h.z - t.z) ** 2)));
    }
    const low = this.dip * (1 - A) + (this.sink = lerp(this.sink, Math.min(over, 0.15), 1 - Math.exp(-dt * 18)));
    if (low) { this.model.position.y -= low; root.updateMatrixWorld(true); }
    SIDES.forEach((side, i) => { if (low || S[side].off.lengthSq() > 1e-8 || S[side].step < 1) this.legTo(side, T[i], S[side].q); });
    root.updateMatrixWorld(true);
  }
  // Move the ankle to `target` (character space) by as little as it takes: the knee opens or closes, then the leg swings
  // from the hip. The foot keeps its own turn, q (world).
  legTo(side, target, q) {
    const at = k => this.root.worldToLocal(this.bones[side + k].b.getWorldPosition(new THREE.Vector3())), S = at('thigh'), K = at('calf'), F = at('foot');
    const U = K.clone().sub(S), D = F.clone().sub(K), lu = U.length(), lf = D.length(), d = clamp(target.distanceTo(S), 0.2, (lu + lf) * 0.9995);
    const n = new THREE.Vector3().crossVectors(U, D), knee = AX.clone().applyQuaternion(this.parentQ(this.bones[side + 'calf']).multiply(this.bones[side + 'thigh'].restW.clone().invert()));
    n.addScaledVector(knee, 0.08 * lu * lf).normalize(); // the knee's own hinge decides when the leg is all but straight
    this.turnBy(side + 'calf', _q.setFromAxisAngle(n, Math.acos(clamp((d * d - lu * lu - lf * lf) / (2 * lu * lf), -1, 1)) - U.angleTo(D)));
    this.turnBy(side + 'thigh', _q.setFromUnitVectors(at('foot').sub(S).normalize(), target.clone().sub(S).normalize()));
    const foot = this.bones[side + 'foot'].b; foot.quaternion.copy(foot.parent.getWorldQuaternion(_q).invert().multiply(q));
  }
  turnBy(k, R) { const B = this.bones[k], P = this.parentQ(B); B.b.quaternion.premultiply(P).premultiply(R).premultiply(P.invert()); }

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
  still(dt) { this.act = null; this.t += dt; this.blink(); this.place.x = 1e9; this.walkW = this.air = this.push = this.bank = this.dip = this.dipV = this.sink = this.lastSpeed = 0; this.wasAir = false; this.lastYaw = this.root.rotation.y; }
  dispose() { this.model.traverse(o => { if (o.isSkinnedMesh) o.skeleton.dispose(); }); }
  standUp() { this.act = null; this.model.position.set(0, this.baseY, 0); }
}
const _foot = new THREE.Vector3(), _ball = new THREE.Vector3(), _pole = new THREE.Vector3(), _axis = new THREE.Vector3(), _hip = new THREE.Vector3(), _q = new THREE.Quaternion();
const SIDES = ['l', 'r'], NOWHERE = [0, 0];
const JUMP = [0.53, 1.08], LEAP = [0.03, 0.6]; // when the feet leave the ground and are back on it, in s of the two recordings
const FLIGHT = 0.64; // s a jump takes on level ground (shared/sim.js); falling for longer, they stay as they are just before they land
const STEP = 0.3;  // s for a foot to step to a better place
const planted = () => ({ down: false, step: 1, lock: new THREE.Vector3(), off: new THREE.Vector3(), from: new THREE.Vector3(), at: new THREE.Vector3(), ankle: new THREE.Vector3(), q: new THREE.Quaternion() });
