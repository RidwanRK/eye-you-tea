// Makes models/motion.bin, the motion-captured movements of the students, from the FBX recordings of Microsoft
// Rocketbox (MIT licence). See models/README.md for where to get them. Run: node scripts/motion.js <folder of .fbx files>
//
// The recordings are for the very skeleton the students have, so bone turns are copied as they are. The file is
//   [length of the JSON: u32] [JSON, padded to 4 bytes] [per clip, per frame: hip x, y, z in 0.1 mm, then x, y, z of each bone's turn; all i16]
// with w left out (each turn is stored with w >= 0). See src/motion.js for the other end.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';

globalThis.window = globalThis; // FBXLoader looks for these while it loads textures, of which there are none here
globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }) };
const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js');

const SIDE = ['clavicle', 'upperarm', 'forearm', 'hand', 'thigh', 'calf', 'foot', 'toe0'];
const BONES = ['pelvis', 'spine', 'spine1', 'spine2', 'neck', 'head', 'leye', 'reye', ...SIDE.map(b => 'l' + b), ...SIDE.map(b => 'r' + b)];
const FINGERS = ['l', 'r'].flatMap(s => [0, 1, 2, 3, 4].flatMap(f => ['', '1', '2'].map(j => `${s}finger${f}${j}`)));

// name: [recording, frames a second, 'gait' for one that travels: it starts as the left heel lands]
const CLIPS = {
  stroll: ['m_walk_stroll_01', 30, 'gait'], walk: ['m_walk_neutral', 30, 'gait'], run: ['m_run_neutral', 30, 'gait'], sprint: ['m_run_fast_01', 30, 'gait'],
  walkF: ['f_walk_neutral', 30, 'gait'], runF: ['f_run_neutral', 30, 'gait'],
  idle: ['m_idle_breathe_02', 15], idle2: ['m_idle_neutral_01', 15], idleF: ['f_idle_neutral_01', 15],
  look: ['m_idle_look_around_01', 15], look2: ['m_idle_look_around_03', 15], scratch: ['m_idle_scratch_head_01', 20], shake: ['m_idle_shake_arms_01', 20], stretch: ['m_idle_stretch_arms_01', 20], face: ['m_idle_touch_face_01', 20],
  wave: ['m_wave_01', 30], clap: ['m_claphands_01', 30], cheer: ['m_cheer_05', 30], dance: ['m_dancing_cool', 20],
  sit: ['m_sit_chair_breathe_01', 15],
};

const norm = s => s.toLowerCase().replace(/[\s_]/g, '').replace(/^bip01/, '');
const dir = process.argv[2], v = new THREE.Vector3(), q = new THREE.Quaternion();
if (!dir) { console.error('node scripts/motion.js <folder of .fbx files>'); process.exit(1); }

const clips = {}, data = []; let at = 0;
for (const [name, [file, fps, gait]] of Object.entries(CLIPS)) {
  const b = fs.readFileSync(path.join(dir, file + '.fbx')), o = new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''), secs = o.animations[0].duration;
  const mixer = new THREE.AnimationMixer(o); mixer.clipAction(o.animations[0]).play();
  const bones = { root: null }; o.traverse(x => { if (x.name === 'Bip01') bones.root = x; else if (/^Bip01/.test(x.name)) bones[norm(x.name)] ??= x; });
  const time = t => { mixer.setTime(Math.min(Math.max(((t % secs) + secs) % secs, 1e-5), secs - 1e-5)); o.updateMatrixWorld(true); };
  const n = Math.round(secs * fps);
  time(0); const z0 = bones.root.position.z; time(secs - 1e-4); const speed = gait ? (bones.root.position.z - z0) / 100 / secs : 0;
  // a clip that travels: from the moment the left foot is furthest ahead of the hips
  let t0 = 0, far = -1e9;
  if (gait) for (let i = 0; i < 400; i++) { time(i / 400 * secs); const d = bones.lfoot.getWorldPosition(v).z - bones.root.position.z; if (d > far) { far = d; t0 = i / 400 * secs; } }
  // when a foot carries weight: while the ball of it is slower over the ground than half the body, as [from, to] in cycles
  const grounded = (bone, t0) => {
    const N = 120, x = []; for (let i = 0; i <= N; i++) { const t = t0 + i / N * secs; time(t); x.push(bones[bone].getWorldPosition(v).z + (t - (((t % secs) + secs) % secs)) * speed * 100); }
    const still = x.slice(1).map((z, i) => (z - x[i]) / 100 / (secs / N) < speed * 0.4); let best = [0, 0];
    for (let i = 0; i < N; i++) if (still[i] && !still[(i + N - 1) % N]) { let k = 0; while (k < N && still[(i + k) % N]) k++; if (k > best[1]) best = [i, k]; }
    const from = best[0] / N > 0.75 ? best[0] / N - 1 : best[0] / N; return [+from.toFixed(3), +(from + best[1] / N).toFixed(3)];
  };
  const out = new Int16Array(n * (3 + BONES.length * 3)), hand = FINGERS.map(() => new THREE.Vector4()); let k = 0;
  for (let i = 0; i < n; i++) {
    const t = t0 + i / n * secs; time(t);
    const p = bones.root.position, on = ((t % secs) + secs) % secs;
    for (const x of [p.x, p.y, p.z - z0 - speed * 100 * on]) out[k++] = Math.round(x * 100); // cm to 0.1 mm
    for (const b of BONES) {
      q.copy(bones[b].quaternion); if (b === 'pelvis') q.premultiply(bones.root.quaternion); // the model has the two in one
      q.normalize(); if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      out[k++] = Math.round(q.x * 32767); out[k++] = Math.round(q.y * 32767); out[k++] = Math.round(q.z * 32767);
    }
    FINGERS.forEach((f, j) => { const r = bones[f].quaternion, s = hand[j], g = s.x * r.x + s.y * r.y + s.z * r.z + s.w * r.w < 0 ? -1 : 1; s.x += g * r.x; s.y += g * r.y; s.z += g * r.z; s.w += g * r.w; });
  }
  const down = gait && { l: grounded('ltoe0', t0), r: grounded('rtoe0', t0) };
  clips[name] = { at, n, ...(down ? { down } : {}), secs: +secs.toFixed(4), speed: +speed.toFixed(3), fingers: hand.map(s => s.normalize().toArray().map(x => +x.toFixed(3))) };
  at += out.length; data.push(out); console.log(name.padEnd(8), n, 'frames', secs.toFixed(2), 's', speed.toFixed(2), 'm/s', down ? JSON.stringify(down) : '');
}
let json = JSON.stringify({ bones: BONES, fingers: FINGERS, clips }); while ((json.length + 4) % 4) json += ' ';
const head = Buffer.alloc(4); head.writeUInt32LE(json.length);
const file = Buffer.concat([head, Buffer.from(json), ...data.map(d => Buffer.from(d.buffer))]);
fs.writeFileSync(new URL('../models/motion.bin', import.meta.url), file); console.log('models/motion.bin', (file.length / 1024).toFixed(0), 'KB');
