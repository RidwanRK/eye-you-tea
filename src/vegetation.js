// Royal palms with white-painted trunks and broadleaf trees, drawn as instanced meshes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './util.js';

function frond(L, w, droop, S = 8) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= S; j++) {
    const t = j / S, d = t * L, y = -droop * d * d / L;
    for (const side of [-1, 1]) { pos.push(d, y + Math.abs(side) * 0.0, side * w / 2 * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, t * 1.1 + 0.05)))); uv.push(side < 0 ? 0 : 1, t); }
  }
  for (let j = 0; j < S; j++) { const a = j * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  // bias normals upward so the crown lights like foliage, not like flat cards
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) { n.setY(i, Math.abs(n.getY(i)) + 0.6); } n.needsUpdate = true;
  g.normalizeNormals?.();
  return g.toNonIndexed();
}

function palmGeometries() {
  const H = 10.6;
  const trunk = new THREE.CylinderGeometry(0.15, 0.22, H, 12, 8, true);
  const p = trunk.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = (p.getY(i) + H / 2) / H, k = 1 + 0.16 * Math.sin(Math.PI * Math.min(1, t * 1.6));
    p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k);
  }
  trunk.translate(0, H / 2, 0); trunk.computeVertexNormals();
  const shaft = new THREE.CylinderGeometry(0.16, 0.2, 1.8, 12, 1, true); shaft.translate(0, H + 0.9, 0);
  const fronds = [];
  const r = rng(3);
  for (let i = 0; i < 21; i++) {
    const tier = i % 3;
    const f = frond(3.8 + r() * 0.9, 2.5, tier === 0 ? 0.25 : tier === 1 ? 0.55 : 0.9);
    f.rotateZ(THREE.MathUtils.degToRad(tier === 0 ? 48 : tier === 1 ? 20 : -6) + (r() - 0.5) * 0.2);
    f.rotateY((i / 21) * Math.PI * 2 + r() * 0.3);
    f.translate(0, H + 1.7, 0);
    fronds.push(f);
  }
  return { trunk, shaft, crown: mergeGeometries(fronds) };
}

function treeGeometries() {
  const trunk = new THREE.CylinderGeometry(0.13, 0.26, 4.2, 9, 3, true); trunk.translate(0, 2.1, 0);
  const b1 = new THREE.CylinderGeometry(0.05, 0.1, 1.6, 6, 1, true); b1.rotateZ(0.55); b1.translate(-0.4, 4.5, 0);
  const b2 = new THREE.CylinderGeometry(0.05, 0.1, 1.5, 6, 1, true); b2.rotateX(-0.55); b2.translate(0, 4.4, 0.4);
  const wood = mergeGeometries([trunk.toNonIndexed(), b1.toNonIndexed(), b2.toNonIndexed()]);
  const cards = [];
  const r = rng(9);
  for (let i = 0; i < 18; i++) {
    const c = new THREE.PlaneGeometry(4.8, 4.8);
    const dir = new THREE.Vector3(r() - 0.5, (r() - 0.45) * 0.9, r() - 0.5).normalize();
    const pos = dir.clone().multiplyScalar(1.7).add(new THREE.Vector3(0, 5.9, 0));
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    c.applyQuaternion(q); c.rotateY(0); c.translate(pos.x, pos.y, pos.z);
    // normals point away from the canopy centre for soft, rounded lighting
    const pp = c.attributes.position, nn = c.attributes.normal;
    for (let k = 0; k < pp.count; k++) { const v = new THREE.Vector3(pp.getX(k), pp.getY(k) - 5.9, pp.getZ(k)).normalize(); nn.setXYZ(k, v.x, v.y, v.z); }
    cards.push(c.toNonIndexed());
  }
  return { wood, canopy: mergeGeometries(cards) };
}

export function buildVegetation(data, M, col, density = 1) {
  const group = new THREE.Group();
  const take = (list) => list.filter((_, i) => ((i * 0.618034) % 1) < density);
  const palms = take(data.palms), trees = take(data.trees);
  const pg = palmGeometries(), tg = treeGeometries();
  const mk = (g, mat, n) => { const m = new THREE.InstancedMesh(g, mat, n); m.castShadow = true; m.receiveShadow = true; group.add(m); return m; };
  const iT = mk(pg.trunk, M.trunk, palms.length), iS = mk(pg.shaft, M.crown, palms.length), iC = mk(pg.crown, M.frond, palms.length);
  iC.userData.noAO = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  // scale below 0.85 = the short coconut palms between the halls
  palms.forEach(([x, y, k], i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (i * 2.399) % 6.283);
    s.set(k, k < 0.85 ? k * 0.75 : 0.9 + 0.2 * k, k); p.set(x, 0, -y);
    m.compose(p, q, s); iT.setMatrixAt(i, m); iS.setMatrixAt(i, m); iC.setMatrixAt(i, m);
    col.addCircle(x, y, 0.3 * k);
  });
  const iW = mk(tg.wood, M.bark, trees.length), iL = mk(tg.canopy, M.leaves, trees.length);
  iL.userData.noAO = true;
  trees.forEach(([x, y, k, kind], i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (i * 1.731) % 6.283);
    const sc = kind === 1 ? k * 0.8 : k;
    s.set(sc, sc * (0.9 + 0.25 * ((i * 0.37) % 1)), sc); p.set(x, 0, -y);
    m.compose(p, q, s); iW.setMatrixAt(i, m); iL.setMatrixAt(i, m);
    col.addCircle(x, y, 0.35 * sc);
  });
  // gentle colour variation per tree
  const cv = new THREE.Color();
  trees.forEach((_, i) => { cv.setHSL(0.24 + ((i * 0.13) % 0.08), 0.35, 0.42 + ((i * 0.29) % 0.16)); iL.setColorAt(i, cv.multiplyScalar(2.1)); });
  palms.forEach((_, i) => { cv.setRGB(0.9 + ((i * 0.31) % 0.2), 0.95 + ((i * 0.17) % 0.1), 0.85 + ((i * 0.23) % 0.2)); iC.setColorAt(i, cv); });
  return group;
}
