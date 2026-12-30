// The clothes of src/looks.js, made out of the two people as they came (src/character.js). Shirts, trousers and shoes are
// painted onto a copy of the body's texture, keeping its folds. What the model has no shape for is made here, to
// the measure of that body: the skirt of a panjabi or kameez, cut from the cloth of its shirt, and what is worn on top (a hijab, an orna, a backpack,
// a cap, glasses), all in one mesh of painted cloth. Both move with the bones like the body itself. So an outfit costs at most two
// more draw calls. Each is made the first time somebody wears it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LOOKS } from './looks.js';
import { clamp, lerp } from './util.js';
import { skin } from './skin.js';

const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const rgb = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ARM = /arm|hand|finger/i;
let cloth = null; // what is worn on top

// person: one of loadPerson in src/character.js. { body: material or null for their own, bald: no hair showing, parts: [{ geometry, material }] }
export function outfit(person, colour) {
  const made = person.outfits ??= new Map(); if (made.has(colour)) return made.get(colour);
  const o = LOOKS[person.look].outfits[colour], out = { body: null, bald: !!(o.hijab || o.topi), parts: [] };
  if (o.top) { out.body = paintBody(person, o); if (!out.body) return out; person.materials.add(out.body); }
  const m = person.measure ??= measure(person);
  if (o.gown) out.parts.push({ geometry: finish(gown(person, m, o), m), material: out.body || person.body });
  const worn = [];
  if (o.cap) worn.push(...cap(m, o.cap)); if (o.topi) worn.push(topi(m, o.topi)); if (o.glasses) worn.push(...glasses(m, o.glasses));
  if (o.hijab) worn.push(...hijab(m, o.hijab)); if (o.orna) worn.push(...orna(m, o.orna)); if (o.pack) worn.push(...pack(m, o.pack));
  if (worn.length) {
    cloth ??= new THREE.MeshStandardMaterial({ name: 'cloth', vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, envMapIntensity: 0.7 });
    person.materials.add(cloth); out.parts.push({ geometry: finish(mergeGeometries(worn), m), material: cloth });
  }
  made.set(colour, out); return out;
}

// ---------------------------------------------------------------- paint
// Where things are on the body textures (1024 px): which part of the clothes a pixel belongs to, and how light that part is on average.
const SHEETS = {
  m: { part(x, y, r, g, b) {
    if (b > 104 && b > r + 5 && b >= g) return 'top';
    if ((x < 312 || x > 712) && y < 476) return 'legs';
    if (y > 715 && Math.max(r, g, b) < 100 && (x > 206 && x < 432 || x > 592 && x < 818)) return 'shoes';
    return null;
  }, light: { top: 168, legs: 44, shoes: 34 }, neck: 463 },
  f: { part(x, y, r, g, b) {
    const side = x < 512 ? x : 1023 - x;
    if (side >= 344 && y < 809) return 'top';
    if (y < 306 && side > 140 && r + g + b < 420) return 'shoes';
    if (y > 268 && y < 540 && r > b + 25) return 'arms';
    if (y > 573 && side < 344) return r > b + 22 && y < 645 && side > 225 ? null : 'legs'; // the belt stays
    return null;
  }, light: { top: 122, legs: 78, shoes: 46, arms: 185 }, neck: 410, logo: [440, 490, 584, 632] },
};
// px: across from the middle of the cloth; y: down it from the neck
const PRINTS = {
  check: (x, y) => (Math.abs(x % 30) < 4 ? 0.45 : 0) + (Math.abs(y % 30) < 4 ? 0.45 : 0) + (Math.abs((x + 15) % 30) < 1.5 || Math.abs((y + 15) % 30) < 1.5 ? 0.25 : 0),
  stripe: x => (Math.abs(x % 16) < 2 ? 0.75 : 0),
  bands: (x, y) => (Math.abs(y % 44) < 11 ? 0.9 : 0),
  dots: (x, y) => { const row = Math.floor(y / 17), u = ((x + 4096 + (row & 1) * 11) % 22) - 11, v = (y - row * 17) - 8.5; return u * u + v * v < 8 ? 0.85 : 0; },
  flowers: (x, y) => { // five petals round an open middle, every other row shifted
    const row = Math.floor(y / 38), u = ((x + 4180 + (row & 1) * 22) % 44) - 22, v = (y - row * 38) - 19, r = Math.hypot(u, v), a = Math.atan2(v, u) + row; return r > 2.2 && r < 5 + 5 * Math.abs(Math.cos(a * 2.5)) ? 0.85 : 0; },
};
function paintBody(person, o) {
  const base = person.body, img = base.map?.image; if (!img?.width) return null;
  const S = SHEETS[LOOKS[person.look].who], c = document.createElement('canvas'), w = c.width = img.width, h = c.height = img.height, k = 1024 / w;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const id = g.getImageData(0, 0, w, h), d = id.data, was = d.slice(), dye = {}, [kind, ink] = o.print || [], print = PRINTS[kind], I = ink && rgb(ink);
  for (const p of ['top', 'legs', 'shoes']) if (o[p]) dye[p] = rgb(o[p]);
  if (o.sleeves) dye.arms = dye.top;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const at = (j * w + i) * 4, x = i * k, y = j * k; let r = was[at], gr = was[at + 1], b = was[at + 2];
    if (r + gr + b < 6) continue;
    const part = S.part(x, y, r, gr, b); if (!part || !dye[part]) continue;
    const side = x < 512 ? x : 1023 - x; if (part === 'arms' && side < 96) continue; // to just above the wrist
    if (part === 'top' && S.logo && x > S.logo[0] && x < S.logo[2] && y > S.logo[1] && y < S.logo[3]) { const q = at + Math.round(142 / k) * w * 4; r = was[q]; gr = was[q + 1]; b = was[q + 2]; } // plain cloth over the print
    // the folds: dark trousers are made light by little of their texture, or it would be all noise
    const mean = S.light[part], l0 = (r * 0.3 + gr * 0.59 + b * 0.11) / mean, l = clamp(1 + (l0 - 1) * (mean < 60 ? 0.35 : mean < 100 ? 0.6 : 1), 0.25, part === 'legs' ? 1.12 : 1.35);
    let C = dye[part], m = 0;
    if (part === 'top' || part === 'arms') {
      const u = x - 512, v = Math.abs(y - S.neck), front = y > S.neck, torso = part === 'top' && Math.abs(u) < 142;
      if (print) m = part === 'arms' ? (kind === 'stripe' ? print(y) : print(x, y)) : print(u, v + (torso ? 0 : 7));
      else if (kind === 'jersey') m = part === 'top' && (!torso || Math.abs(u) > 118 || v > 175 && v < 212) ? 1 : 0; // sleeves, sides and a band across
      else if (kind === 'placket') { // a strip down the front, stitched with diamonds, and the cuffs
        const a = Math.abs(u); if (torso && front && v < 215) m = a < 15 ? (a > 11 || Math.abs((v % 16) - 8) + a < 7 ? 0.95 : 0.12) : 0;
        if (part === 'arms' && side < 116 || S === SHEETS.m && part === 'top' && !torso && y > 712 && y < 745) m = 0.85;
      }
    }
    if (part === 'arms' && side < 100) m = 0;
    for (let q = 0; q < 3; q++) d[at + q] = Math.min(255, (C[q] + (m ? (I[q] - C[q]) * Math.min(1, m) : 0)) * l);
  }
  g.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(c); for (const p of ['colorSpace', 'flipY', 'wrapS', 'wrapT', 'anisotropy', 'channel']) t[p] = base.map[p];
  const m = base.clone(); m.map = t; m.name = 'body-dyed'; return skin(m); // a copy does not keep its own shading
}

// ---------------------------------------------------------------- measures
// The body in its rest pose, in metres (as in src/character.js: +x left, +y up, +z forward), with the bones each of its points hangs on.
function measure({ model }) {
  model.updateMatrixWorld(true);
  let mesh; model.traverse(o => { if (o.isSkinnedMesh && o.material.name.startsWith('body')) mesh = o; });
  const bone = k => mesh.skeleton.bones.findIndex(b => b.name.toLowerCase().replace(/[\s_]/g, '') === 'bip01' + k), at = k => mesh.skeleton.bones[bone(k)].getWorldPosition(V(0, 0, 0));
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes, points = [], joints = [], weights = [], arm = mesh.skeleton.bones.map(b => ARM.test(b.name)), trunk = [];
  for (let i = 0; i < position.count; i++) {
    points.push(mesh.getVertexPosition(i, V(0, 0, 0)).applyMatrix4(mesh.matrixWorld)); let onArm = 0;
    const J = [], W = []; for (let k = 0; k < 4; k++) { const j = skinIndex.getComponent(i, k), w = skinWeight.getComponent(i, k); J.push(j); W.push(w); if (arm[j]) onArm += w; }
    joints.push(J); weights.push(W); trunk.push(onArm < 0.5);
  }
  const g = new THREE.BufferGeometry().setFromPoints(points); g.setIndex(Array.from(mesh.geometry.index.array).filter((_, i, all) => { const k = i - i % 3; return trunk[all[k]] && trunk[all[k + 1]] && trunk[all[k + 2]]; })); // without the arms
  const skin = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  // from metres to the numbers the mesh is stored in: at rest, any one bone tells
  const into = mesh.skeleton.bones[0].matrixWorld.clone().multiply(mesh.skeleton.boneInverses[0]).multiply(mesh.bindMatrix).invert();
  return { points, joints, weights, trunk, skin, bone, at, into, eye: at('leye'), ray: new THREE.Raycaster(V(0, 0, 0), V(0, 0, 1), 0, 1) };
}
// Where a line from `from` towards `dir`, 1 m long, first meets the body, or null.
function meets(m, from, dir) { m.ray.set(from, dir.normalize()); return m.ray.intersectObject(m.skin)[0]?.point || null; }

// Parts are made in metres with a userData.hang(point) => [[bone, weight], ...], or hang on their nearest points of the body.
function hang(g, m, how) {
  g = g.index ? g : g.setIndex([...Array(g.attributes.position.count).keys()]);
  const p = g.attributes.position, J = new Uint16Array(p.count * 4), W = new Float32Array(p.count * 4), v = V(0, 0, 0);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    if (how) how(v).filter(([, w]) => w > 0).slice(0, 4).forEach(([b, w], k) => { J[i * 4 + k] = m.bone(b); W[i * 4 + k] = w; });
    else { let best = 1e9, n = 0; m.points.forEach((q, j) => { if (m.trunk[j]) { const e = q.distanceToSquared(v); if (e < best) { best = e; n = j; } } }); for (let k = 0; k < 4; k++) { J[i * 4 + k] = m.joints[n][k]; W[i * 4 + k] = m.weights[n][k]; } }
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(J, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4)); return g;
}
const on = bone => () => [[bone, 1]];
function dyed(g, hex, shade = null) { // shade(point): lighter or darker
  const c = new THREE.Color(hex), p = g.attributes.position, a = new Float32Array(p.count * 3), v = V(0, 0, 0);
  for (let i = 0; i < p.count; i++) { const k = shade ? shade(v.fromBufferAttribute(p, i)) : 1; a[i * 3] = c.r * k; a[i * 3 + 1] = c.g * k; a[i * 3 + 2] = c.b * k; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
function finish(g, m) { g.applyMatrix4(m.into); for (const p of g.morphAttributes.position || []) p.applyMatrix4(m.into); g.normalizeNormals(); return g; }
// A sheet of cloth through at(i, j), i = 0 .. n - 1 along and j = 0 .. k - 1 down; round: its ends meet.
function sheet(n, k, at, round = false, uvAt = null) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j < k; j++) for (let i = 0; i < n; i++) { pos.push(...at(i, j).toArray()); uv.push(...(uvAt ? uvAt(i, j) : [i / n, j / k])); }
  for (let j = 0; j < k - 1; j++) for (let i = 0; i < (round ? n : n - 1); i++) { const a = j * n + i, b = j * n + (i + 1) % n; idx.push(a, a + n, b, b, a + n, b + n); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

// ---------------------------------------------------------------- the skirt of a panjabi or kameez
// Rings round the body from the waist down, each as wide as the body there and never narrower than the one above. Its halves swing with the legs.
function gown(person, m, o) {
  const male = LOOKS[person.look].who === 'm', hip = m.at('pelvis').y, top = hip + (male ? 0.12 : 0.16), N = 40, K = 14, rings = [], close = [];
  for (let j = 0; j < K; j++) {
    const y = lerp(top, o.gown, j / (K - 1)), near = m.points.filter((p, i) => m.trunk[i] && Math.abs(p.y - y) < 0.045), z0 = 0.0, far = [];
    for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, s = Math.sin(a), c = Math.cos(a); far.push(near.reduce((b, p) => Math.max(b, p.x * s + (p.z - z0) * c), 0.02)); } // how far the body reaches each way
    rings.push(far.map((_, i) => { let r = 1; for (let q = -8; q <= 8; q++) r = Math.min(r, far[(i + q + N) % N] / Math.cos(q / N * Math.PI * 2)); return r + 0.004 + 0.012 * smooth(0, 3, j); }));
    close.push(rings[j]);
    if (j) rings[j] = rings[j].map((r, i) => Math.max(r, rings[j - 1][i] * (y > hip ? 1 : 1.012)));
  }
  const angle = i => i / N * Math.PI * 2, S = person.body.map.flipY ? v => 1 - v : v => v, F = male ? [682, 850] : [628, 768], B = male ? [325, 70] : [270, 20], half = male ? 128 : 120;
  // two sheets, front and back, that meet at the sides: each has its own piece of the texture
  const sheets = [0, 1].map(back => sheet(N / 2 + 1, K, (i, j) => { const q = (i - N / 4 + (back ? N / 2 : 0) + N) % N, a = angle(q), r = rings[j][q] * (1 + 0.012 * Math.sin(q * 1.9) * j / K); return V(Math.sin(a) * r, lerp(top, o.gown, j / (K - 1)), Math.cos(a) * r); }, false,
    (i, j) => { const f = back ? B : F; return [(512 + (i / (N / 2) * 2 - 1) * half * (back ? -1 : 1)) / 1024, S(lerp(f[0], f[1], j / (K - 1)) / 1024)]; }));
  // seated (tuck below): the back follows the thighs closely, instead of hanging under them like a bag
  sheets.forEach((s, back) => {
    const p = s.attributes.position.clone(); if (back) for (let j = 0; j < K; j++) for (let i = 0; i <= N / 2; i++) { const q = (i + N / 4) % N, at = j * (N / 2 + 1) + i, w = Math.min(1, close[j][q] / rings[j][q]); p.setXYZ(at, p.getX(at) * w, p.getY(at), p.getZ(at) * w); }
    s.morphAttributes.position = [p];
  });
  const g = mergeGeometries(sheets.map(s => { // seen from inside too, where a step opens it
    const n = s.attributes.position.count, inside = s.clone(); inside.setIndex([...s.index.array].reverse()); for (let i = 0; i < n * 3; i++) inside.attributes.normal.array[i] *= -1; return mergeGeometries([s, inside]);
  }));
  return hang(g, m, p => {
    const leg = 0.94 * smooth(hip + 0.02, hip - 0.17, p.y), spine = smooth(hip + 0.02, top, p.y), l = smooth(-0.11, 0.11, p.x);
    return [['lthigh', leg * l], ['rthigh', leg * (1 - l)], ['spine', (1 - leg) * spine], ['pelvis', (1 - leg) * (1 - spine)]];
  });
}

// How far a gown is tucked in, for the mesh of one being drawn: by how level its wearer's thighs both are.
export function tuck() {
  const [l, r] = this.userData.thighs.map(b => Math.abs(b.matrixWorld.elements[1]) / Math.hypot(...b.matrixWorld.elements.slice(0, 3))); // a bone's x runs along it
  this.morphTargetInfluences[0] = 1 - smooth(0.35, 0.75, Math.max(l, r));
}

// ---------------------------------------------------------------- worn on top
function crown(m, rx, ry, rz, up, back, low) { // the upper part of an egg on the head
  const g = new THREE.SphereGeometry(1, 24, 9, 0, Math.PI * 2, 0, low); g.scale(rx, ry, rz).translate(0, m.eye.y + up, m.eye.z + back); return g;
}
function cap(m, hex) {
  const f = m.eye.z < 0.05, up = f ? 0.036 : 0.042, back = f ? -0.085 : -0.075, rx = f ? 0.106 : 0.096, rz = f ? 0.136 : 0.122, high = f ? 0.103 : 0.106, y = m.eye.y + up, z = m.eye.z + back;
  const brim = sheet(13, 5, (i, j) => { const a = (i / 12 - 0.5) * 2.1, r = j / 4, s = Math.sin(a), c = Math.cos(a); return V(s * (rx - 0.004 + 0.004 * r), y + 0.004 - 0.012 * r - 0.016 * s * s * r, z + c * rz * 0.98 + r * 0.075 * Math.pow(Math.max(0, c), 0.6)); });
  return [hang(dyed(crown(m, rx, high, rz, up, back, Math.PI / 2), hex), m, on('head')), hang(dyed(brim, hex, () => 0.8), m, on('head')),
    hang(dyed(new THREE.SphereGeometry(0.009, 8, 6).translate(0, y + high, z), hex, () => 0.8), m, on('head'))];
}
function topi(m, hex) { // a round prayer cap: a straight band and a nearly flat top
  const y = m.eye.y + 0.05, z = m.eye.z - 0.076, prof = [[1.0, 0], [1.01, 0.012], [0.97, 0.05], [0.89, 0.068], [0.55, 0.077], [0.01, 0.08]];
  return hang(dyed(sheet(28, prof.length, (i, j) => { const a = i / 28 * Math.PI * 2, [r, h] = prof[prof.length - 1 - j]; return V(Math.sin(a) * 0.09 * r, y + h, z + Math.cos(a) * 0.106 * r); }, true), hex, p => (p.y < y + 0.02 ? 0.88 : 1)), m, on('head'));
}
function glasses(m, hex) {
  const { x, y, z } = m.eye, f = z < 0.05, zf = z + (f ? 0.03 : 0.033), ear = f ? 0.082 : 0.082, parts = [];
  const bar = (a, b, r = 0.0017) => new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 1, r, 5);
  for (const s of [-1, 1]) {
    parts.push(new THREE.TorusGeometry(0.0205, 0.0019, 6, 22).scale(1.12, 0.92, 1).rotateY(s * 0.16).translate(s * (x + 0.003), y - 0.003, zf - 0.002));
    parts.push(bar(V(s * (x + 0.026), y + 0.003, zf - 0.007), V(s * ear, y + 0.004, z - 0.03)), bar(V(s * ear, y + 0.004, z - 0.03), V(s * ear, y - 0.004, z - 0.085)));
  }
  parts.push(bar(V(-0.012, y + 0.002, zf + 0.003), V(0.012, y + 0.002, zf + 0.003)));
  return parts.map(g => hang(dyed(g, hex), m, on('head')));
}
function hijab(m, hex) {
  const E = m.eye, C = V(0, E.y + 0.005, E.z - 0.082), N = 36, K = 12, folds = p => 0.93 + 0.07 * Math.sin(p.y * 95 + p.x * 40 + p.z * 60);
  // the hood: from its edge round the face, back over the head
  const hood = sheet(N, K, (i, j) => {
    const a = i / N * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), edge = V(0.061 * s, E.y - 0.012 + (c > 0 ? 0.066 : 0.1) * c, E.z + (c > 0 ? 0.045 : 0.026) - 0.048 * s * s).sub(C);
    const v = j / (K - 1), d = edge.clone().normalize().multiplyScalar(1 - v).add(V(0, -0.12, -1).multiplyScalar(v * 1.15)).normalize(), r = 1 / Math.hypot(d.x / 0.112, d.y / (d.y > 0 ? 0.137 : 0.17), d.z / (d.z < 0 ? 0.142 : 0.15));
    return d.multiplyScalar(lerp(edge.length(), r, smooth(0, 0.14, v))).add(C);
  }, true);
  // and round the neck, down over the shoulders and the chest. [y, half width, front, back]
  const rows = [[-0.1, 0.098, 0.03, -0.2], [-0.12, 0.108, 0.024, -0.225], [-0.145, 0.117, 0.028, -0.238], [-0.18, 0.128, 0.052, -0.243], [-0.215, 0.143, 0.072, -0.242], [-0.25, 0.157, 0.093, -0.238], [-0.29, 0.167, 0.112, -0.23], [-0.335, 0.172, 0.126, -0.222]];
  const drape = sheet(N, rows.length, (i, j) => {
    const a = i / N * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), [y, w, f, b] = rows[j], mid = (f + b) / 2, fold = 1 + 0.02 * Math.sin(a * 7 + j) * j / 7;
    return V(s * w * fold, E.y + y + 0.15 * s * s * smooth(2, 7, j) + 0.06 * (1 - c) / 2 * (1 - j / 7) + (c > 0 ? 0.02 * Math.sin(a * 2) : 0) * j / 7, E.z + mid + c * (f - mid) * fold);
  }, true);
  return [hang(dyed(hood, hex, folds), m, p => { const n = 0.4 * smooth(E.y - 0.07, E.y - 0.14, p.y); return [['head', 1 - n], ['neck', n]]; }),
    hang(dyed(drape, hex, folds), m, p => { const t = smooth(E.y - 0.12, E.y - 0.23, p.y), h = (1 - t) * smooth(E.y - 0.17, E.y - 0.1, p.y); return [['spine2', t], ['head', h], ['neck', 1 - t - h]]; })];
}
// A ribbon of cloth that lies on the body, over a shoulder: x0 to x1 across, from height yb behind to yf in front. off: how far off the skin
function ribbon(m, x0, x1, yb, yf, off, loose, n = 5, k = 30) {
  const depth = []; // how far it lies out at each point; then evened out, so that the body does not come through between them
  const y0 = m.at('spine2').y - 0.02, z0 = m.at('spine2').z;
  for (let j = 0; j < k; j++) for (let i = 0; i < n; i++) {
    const x = lerp(x0, x1, i / (n - 1)), v = j / (k - 1), over = 0.32, wave = 0.003 * Math.sin(i * 2.6 + j * 0.25);
    let from; const t = v < 0.5 - over / 2 ? 0 : v > 0.5 + over / 2 ? 2 : 1;
    if (t === 1) { const a = (v - 0.5) / over * Math.PI; from = V(x, y0 + Math.cos(a), z0 + Math.sin(a)); } // round the shoulder
    else from = V(x, t ? lerp(y0, yf, (v - 0.5 - over / 2) / (0.5 - over / 2)) : lerp(yb, y0, v / (0.5 - over / 2)), z0 + (t ? 1 : -1));
    const to = V(x, t === 1 ? y0 : from.y, z0), out = from.sub(to).normalize(), hit = meets(m, to.clone().add(out), out.clone().negate());
    const body = hit ? hit.distanceTo(to) : depth[(j - 1) * n + i]?.body ?? 0.1; depth.push({ to, out, body, r: body + off + wave + (t === 1 ? 0 : loose * smooth(y0 - 0.05, m.at('pelvis').y + 0.05, to.y)) });
  }
  return sheet(n, k, (i, j) => {
    let r = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (i + a >= 0 && i + a < n) r = Math.max(r, depth[(j + b) * n + i + a]?.r ?? 0);
    const { to, out } = depth[j * n + i]; return to.clone().addScaledVector(out, r);
  });
}
// The strap of a backpack: from its top over the shoulder, down in front and back under the arm.
function strap(m, s, y) {
  const y0 = m.at('spine2').y - 0.02, z0 = m.at('spine2').z, low = y - 0.1, mid = [], n = 34;
  for (let j = 0; j < n; j++) {
    const v = j / (n - 1), x = s * 0.105; let to, out;
    if (v < 0.45) { const a = (v / 0.45 - 0.5) * Math.PI; to = V(x, y0, z0); out = V(0, Math.cos(a), Math.sin(a)); } // over
    else if (v < 0.62) { to = V(s * lerp(0.105, 0.115, (v - 0.45) / 0.17), lerp(y0, low + 0.05, (v - 0.45) / 0.17), z0); out = V(0, 0, 1); } // down
    else { const k = (v - 0.62) / 0.38, a = lerp(0.72, 2.5, k); to = V(0, low + 0.05 * (1 - k) ** 2, z0); out = V(s * Math.sin(a), 0, Math.cos(a)); } // round the side
    const hit = meets(m, to.clone().add(out), out.clone().negate()); mid.push({ out, p: to.addScaledVector(out, (hit ? hit.distanceTo(to) : 0.14) + 0.011) });
  }
  for (let i = 0; i < 3; i++) mid.map((q, j) => (j && j < n - 1 ? mid[j - 1].p.clone().add(mid[j + 1].p).addScaledVector(q.p, 2).multiplyScalar(0.25) : q.p)).forEach((p, j) => { mid[j].p = p; });
  return sheet(3, n, (i, j) => { const along = mid[Math.min(n - 1, j + 1)].p.clone().sub(mid[Math.max(0, j - 1)].p), across = along.cross(mid[j].out).normalize(); return mid[j].p.clone().addScaledVector(across, (i - 1) * 0.019).addScaledVector(mid[j].out, i === 1 ? 0.003 : 0); });
}
function orna(m, hex) { // over both shoulders, its ends in front, as long as the kameez is loose
  const y = m.at('spine').y, shade = p => 0.94 + 0.06 * Math.sin(p.x * 260);
  return [-1, 1].map(s => hang(dyed(ribbon(m, s * 0.066, s * 0.15, y + 0.02, y - 0.11, 0.013, 0.03, 7, 36), hex, shade), m));
}
function pack(m, hex) {
  const y = m.at('spine2').y - 0.1, back = Math.min(...[0.03, 0.08].flatMap(x => [0, 0.12, -0.1].map(d => meets(m, V(x, y + d, -1), V(0, 0, 1))?.z ?? -0.12)));
  const soft = (w, h, d, x, yy, z) => { const g = new THREE.SphereGeometry(1, 20, 14), p = g.attributes.position, q = v => Math.sign(v) * Math.pow(Math.abs(v), 0.42); for (let i = 0; i < p.count; i++) p.setXYZ(i, q(p.getX(i)) * w / 2 + x, q(p.getY(i)) * h / 2 + yy, q(p.getZ(i)) * d / 2 + z); g.computeVertexNormals(); return g; };
  const parts = [soft(0.27, 0.4, 0.13, 0, y, back - 0.068), soft(0.2, 0.17, 0.05, 0, y - 0.09, back - 0.138)].map((g, i) => hang(dyed(g, hex, () => (i ? 0.82 : 1)), m, on('spine2')));
  for (const s of [-1, 1]) parts.push(hang(dyed(strap(m, s, y), hex, () => 0.72), m));
  return parts;
}
