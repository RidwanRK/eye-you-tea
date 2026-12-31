// Puts movements downloaded from Mixamo (mixamo.com) into models/motion.bin, next to those of Rocketbox that
// scripts/motion.js puts there. Run: node scripts/mixamo.js <folder of .fbx files>    See models/README.md.
//
// Mixamo's skeleton rests with the arms straight out, ours with them hanging at a slant, and their bones have other axes. So
// what is copied is how far each bone is turned, in space, from where it rests; for the arms, after our own rest pose has been
// brought to theirs.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';

globalThis.window = globalThis; // FBXLoader looks for these while it loads textures, of which there are none here
globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }) };
const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js');

// name: [recording, frames a second, { flip: the other way round (left for right); cut: [from, to], only these seconds of it;
// and what becomes of the way the hips go: loop: any drift is taken out, so that it ends where it began; gait: likewise, and it starts
// as the left heel lands, as those of scripts/motion.js; air: [take-off, landing] in s, the hips stay where they are, as the game
// moves whoever jumps; ledge: how high (cm) what they climb is, from which the hips are measured, and they stay above the feet;
// lies: they are on the ground for some of it; base: the moment (s) from whose place the hips are measured, for those that go somewhere }]
const CLIPS = {
  punchL: ['Punching', 30, {}], punchR: ['Punching', 30, { flip: true }],
  jump: ['Jumping', 30, { cut: [0.5, 1.1], air: [0.53, 1.08] }], leap: ['Running Jump', 30, { cut: [0, 0.65], air: [0.03, 0.6] }],
  slash: ['Stable Sword Outward Slash', 30, { cut: [0.5, 1.5] }], heave: ['Heavy Weapon Swing', 30, { cut: [2.1, 3.2] }], armed: ['Run With Sword', 30, { gait: true }],
  climb: ['Climbing', 30, { cut: [0.9, 2.1], ledge: 129 }], seat: ['Sitting Idle', 10, { loop: true }], dance: ['Locking Hip Hop Dance', 24, { loop: true }],
  faint: ['Standing React Death Backward', 30, { cut: [0.1, 3.6], lies: true }], rise: ['Standing Up', 30, { cut: [0, 1.66], lies: true, base: 1.66 }],
  kick: ['Soccer Penalty Kick', 30, { cut: [0, 1.5], base: 0.73 }], cast: ['Fishing Cast', 30, { cut: [0, 3] }], defeat: ['Defeated', 30, { cut: [0.95, 4.1] }],
  diveR: ['Goalkeeper Diving Save', 30, { cut: [0.3, 3.2], lies: true, base: 1.36 }], diveL: ['Goalkeeper Diving Save', 30, { cut: [0.3, 3.2], lies: true, base: 1.36, flip: true }],
  blockL: ['Goalkeeper Body Block', 30, { cut: [0.1, 2.6], lies: true, base: 0.88 }], blockR: ['Goalkeeper Body Block', 30, { cut: [0.1, 2.6], lies: true, base: 0.88, flip: true }],
};

const SIDED = { clavicle: 'Shoulder', upperarm: 'Arm', forearm: 'ForeArm', hand: 'Hand', thigh: 'UpLeg', calf: 'Leg', foot: 'Foot', toe0: 'ToeBase' };
const THEIRS = { pelvis: 'Hips', spine: 'Spine', spine1: 'Spine1', spine2: 'Spine2', neck: 'Neck', head: 'Head' };
for (const [k, v] of Object.entries(SIDED)) { THEIRS['l' + k] = 'Left' + v; THEIRS['r' + k] = 'Right' + v; }
const PALM = 7; // cm: how high the wrist is of a hand on the floor
const STILL = 89.52; // cm: how high the hips are at rest (src/motion.js)
// how high the hips are: as the feet have it while they stand, as recorded once they lie (their feet may be in the air then)
const lying = (theirs, standing) => { const k = Math.min(1, Math.max(0, (theirs - 40) / 30)); return theirs + (standing - theirs) * k; };
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const dir = process.argv[2]; if (!dir) { console.error('node scripts/mixamo.js <folder of .fbx files>'); process.exit(1); }

// ---------------------------------------------------------------- our skeleton at rest, from the student
const glb = fs.readFileSync(new URL('../models/student.glb', import.meta.url)), gltf = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
const nodes = gltf.nodes.map(n => { const o = new THREE.Object3D(); o.name = n.name || ''; if (n.matrix) { o.matrix.fromArray(n.matrix); o.matrix.decompose(o.position, o.quaternion, o.scale); } if (n.translation) o.position.fromArray(n.translation); if (n.rotation) o.quaternion.fromArray(n.rotation); if (n.scale) o.scale.fromArray(n.scale); return o; });
gltf.nodes.forEach((n, i) => n.children?.forEach(c => nodes[i].add(nodes[c])));
const ours = new THREE.Group(); for (const i of gltf.scenes[gltf.scene || 0].nodes) ours.add(nodes[i]); ours.updateMatrixWorld(true);
const bones = {}; for (const o of nodes) { const k = o.name.toLowerCase().replace(/[\s_]/g, ''); if (k.startsWith('bip01')) bones[k.slice(5)] ??= o; }
const place = o => o.getWorldPosition(V()), turned = o => o.getWorldQuaternion(Q());
const rest = Object.fromEntries(Object.entries(bones).map(([k, o]) => [k, { q: o.quaternion.clone(), w: turned(o), p: place(o) }]));
const cm = STILL / rest.pelvis.p.y; // our units in cm

// a turn that takes direction a to b, and c, as near as can be, to d
const frame = (a, c) => { const x = a.clone().normalize(), z = c.clone().addScaledVector(x, -c.dot(x)).normalize(); return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, V().crossVectors(z, x), z)); };
const bring = (a, c, b, d) => frame(b, d).multiply(frame(a, c).invert());

// ---------------------------------------------------------------- the file as it is
const url = new URL('../models/motion.bin', import.meta.url), old = fs.readFileSync(url), n0 = old.readUInt32LE(0), head = JSON.parse(old.subarray(4, 4 + n0).toString());
const all = new Int16Array(old.buffer.slice(old.byteOffset + 4 + n0, old.byteOffset + old.length)), size = 3 + head.bones.length * 3, clips = {}, data = []; let at = 0;
const put = (name, c, d) => { clips[name] = { ...c, at }; data.push(d); at += d.length; };
for (const [name, c] of Object.entries(head.clips)) if (!CLIPS[name]) put(name, c, all.slice(c.at, c.at + c.n * size));

for (const [name, [file, fps, { flip = false, cut, loop, gait, air, ledge, lies, base }]] of Object.entries(CLIPS)) {
  const b = fs.readFileSync(path.join(dir, file + '.fbx')), o = new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''); o.updateMatrixWorld(true);
  const theirs = {}; o.traverse(x => { const m = /^mixamorig\d*:?(.+)$/.exec(x.name); if (m) theirs[m[1]] ??= x; });
  // seen in a mirror, their left hand is a right one
  const of = k => { const t = THEIRS[k]; return theirs[flip ? t.replace(/^Left|^Right/, s => (s === 'Left' ? 'Right' : 'Left')) : t]; };
  const P = x => { const v = place(x); if (flip) v.x = -v.x; return v; }, W = x => { const q = turned(x); if (flip) { q.y = -q.y; q.z = -q.z; } return q; };
  const finger = (s, f) => theirs[`${(s === 'l') !== flip ? 'Left' : 'Right'}Hand${f}1`];
  const start = {}, fit = {}; for (const k in THEIRS) { start[k] = W(of(k)).invert(); fit[k] = Q(); }
  for (const s of ['l', 'r']) {
    const A = k => rest[s + k].p, B = k => P(of(s + k)), to = (a, b) => b.clone().sub(a);
    const across = to(A('finger4'), A('finger1')), across2 = to(P(finger(s, 'Pinky')), P(finger(s, 'Index')));
    fit[s + 'upperarm'].setFromUnitVectors(to(A('upperarm'), A('forearm')).normalize(), to(B('upperarm'), B('forearm')).normalize());
    fit[s + 'forearm'] = bring(to(A('forearm'), A('hand')), across, to(B('forearm'), B('hand')), across2);
    fit[s + 'hand'] = bring(to(A('hand'), A('finger2')), across, to(B('hand'), P(finger(s, 'Middle'))), across2);
  }
  const hips0 = P(of('pelvis')), scale = (rest.lthigh.p.y - rest.lfoot.p.y) * cm / (P(of('lthigh')).y - P(of('lfoot')).y), feet0 = ['lfoot', 'rfoot'].map(k => P(of(k)).y);
  const clip = o.animations.reduce((x, y) => (y.tracks.length > x.tracks.length ? y : x)), long = clip.duration, mixer = new THREE.AnimationMixer(o); mixer.clipAction(clip).play();
  const [from, to] = cut || [0, long], secs = to - from, at2 = t => { mixer.setTime(Math.min(Math.max(t, 1e-5), long - 1e-5)); o.updateMatrixWorld(true); }, hipsAt = t => { at2(t); return P(of('pelvis')); };
  // the way they go, taken out: in a straight line from the hips at one time to those at another
  const [t1, t2] = air || [0, long], h1 = hipsAt(t1), h2 = hipsAt(t2), goes = loop || gait || air, gone = t => (goes ? h2.clone().sub(h1).multiplyScalar((t - t1) / (t2 - t1)) : V());
  const h0 = base === undefined ? hips0 : hipsAt(base);
  let t0 = from, far = -1e9; if (gait) for (let i = 0; i < 400; i++) { const t = i / 400 * long, h = hipsAt(t).z, d = P(of('lfoot')).z - h; if (d > far) { far = d; t0 = t; } }
  const n = Math.round(secs * fps), out = new Int16Array(n * size); let k = 0;
  for (let i = 0; i < n; i++) {
    const t = gait ? (t0 + i / n * secs) % long : from + i / n * secs; at2(t);
    for (const [k2, B] of Object.entries(bones)) B.quaternion.copy(rest[k2].q);
    for (const k2 of head.bones) if (THEIRS[k2]) { // parents come before their children in this list
      const B = bones[k2]; ours.updateMatrixWorld(true);
      B.quaternion.copy(turned(B.parent).invert()).multiply(W(of(k2)).multiply(start[k2]).multiply(fit[k2]).multiply(rest[k2].w));
    }
    ours.updateMatrixWorld(true);
    // the hips as far from the ground as leaves the lower foot where theirs is
    const h = P(of('pelvis')).sub(h0).sub(gone(t)).multiplyScalar(scale), low = Math.min(...['lfoot', 'rfoot'].map((f, j) => P(of(f)).y - feet0[j])) * scale, mine = Math.min(...['lfoot', 'rfoot'].map(f => place(bones[f]).y - rest[f].p.y)) * cm;
    if (air) { h.x -= (h1.x - hips0.x) * scale; h.z -= (h1.z - hips0.z) * scale; }
    const y = air ? STILL : ledge ? (P(of('pelvis')).y - ledge) * scale : lies ? lying(P(of('pelvis')).y, STILL + low - mine) : STILL + low - mine; if (ledge) h.x = h.z = 0;
    if (loop || lies) for (const s of ['l', 'r']) { // our arms are longer next to our legs: a hand that leans on the floor stays above it
      const B = bones[s + 'upperarm'], S = place(B), d = place(bones[s + 'hand']).sub(S), len = d.length(), up = (PALM - (y - STILL)) / cm - S.y;
      if (d.y >= up) continue;
      const flat = Math.hypot(d.x, d.z) || 1e-6, dy = Math.max(-0.999, up / len), k = Math.sqrt(1 - dy * dy) / flat, e = V().set(d.x * k, dy, d.z * k);
      const now = turned(B); B.quaternion.copy(turned(B.parent).invert()).multiply(Q().setFromUnitVectors(d.normalize(), e)).multiply(now); ours.updateMatrixWorld(true);
    }
    for (const x of [h.x, y, h.z]) out[k++] = Math.round(x * 100); // cm to 0.1 mm
    for (const b2 of head.bones) { const q = bones[b2].quaternion.normalize(), g = q.w < 0 ? -32767 : 32767; out[k++] = Math.round(q.x * g); out[k++] = Math.round(q.y * g); out[k++] = Math.round(q.z * g); }
  }
  put(name, { n, ...(cut ? { from } : {}), secs: +secs.toFixed(4), speed: 0, fingers: head.clips.idle.fingers }, out); // relaxed: the game closes the fists itself
  console.log(name.padEnd(8), n, 'frames', secs.toFixed(2), 's');
}
let json = JSON.stringify({ ...head, clips }); while ((Buffer.byteLength(json) + 4) % 4) json += ' ';
const len = Buffer.alloc(4); len.writeUInt32LE(Buffer.byteLength(json));
const done = Buffer.concat([len, Buffer.from(json), ...data.map(d => Buffer.from(d.buffer, d.byteOffset, d.byteLength))]);
fs.writeFileSync(url, done); console.log('models/motion.bin', (done.length / 1024).toFixed(0), 'KB');
