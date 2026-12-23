// Royal palms with white-painted trunks and broadleaf trees, drawn as instanced meshes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TREES, BUSH, MAST } from './trees.js';
import { rng } from './util.js';

export function frond(L, w, droop, S = 8) {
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

// Coconut palm: a thin trunk that leans and curves, white at the foot, with long hanging fronds.
function coconutGeometries() {
  const H = 9.6, lean = 1.9, curve = new THREE.CatmullRomCurve3([[0, 0], [0.12, 1.4], [0.6, 4], [1.25, 7], [lean, H]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
  const trunk = new THREE.TubeGeometry(curve, 12, 0.15, 9), uv = trunk.attributes.uv; // the tube's texture runs along it: turn it upright
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i));
  const fronds = [], r = rng(11);
  for (let i = 0; i < 20; i++) {
    const tier = i % 4, f = frond(4.1 + r() * 0.8, 1.9, [0.45, 0.8, 1.0, 0.7][tier]);
    f.rotateZ(THREE.MathUtils.degToRad([55, 28, 2, -38][tier]) + (r() - 0.5) * 0.25); f.rotateY((i / 20) * Math.PI * 2 * 1.618 + r() * 0.3); f.translate(lean, H, 0); fronds.push(f);
  }
  return { trunk, crown: mergeGeometries(fronds) };
}

// Every tree is drawn at every quality level: trunks are solid, and all players must share one campus.
export function buildVegetation(data, M, col) {
  const group = new THREE.Group();
  const { trees, shrubs, masts } = data, palms = data.palms.filter(p => p[2] >= 0.85), nuts = data.palms.filter(p => p[2] < 0.85); // the small ones are the coconut palms between the halls
  const pg = palmGeometries();
  const mk = (g, mat, n) => { const m = new THREE.InstancedMesh(g, mat, n); m.castShadow = true; m.receiveShadow = true; group.add(m); return m; };
  const iT = mk(pg.trunk, M.trunk, palms.length), iS = mk(pg.shaft, M.crown, palms.length), iC = mk(pg.crown, M.frond, palms.length);
  iC.userData.noAO = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  palms.forEach(([x, y, k], i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (i * 2.399) % 6.283);
    s.set(k, 0.9 + 0.2 * k, k); p.set(x, 0, -y);
    m.compose(p, q, s); iT.setMatrixAt(i, m); iS.setMatrixAt(i, m); iC.setMatrixAt(i, m);
    col.addCircle(x, y, 0.3 * k);
  });
  const cg = coconutGeometries(), cT = mk(cg.trunk, M.trunk, nuts.length), cC = mk(cg.crown, M.frond, nuts.length); cC.userData.noAO = true;
  nuts.forEach(([x, y, k], i) => {
    const h = 0.8 + (k - 0.6) * 1.6; q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (i * 2.399) % 6.283);
    m.compose(p.set(x, 0, -y), q, s.set(1, h, 1)); cT.setMatrixAt(i, m); cC.setMatrixAt(i, m); col.addCircle(x, y, 0.22);
  });
  // broadleaf trees: [x, y, scale, kind], see TREES; every tree has its own turn, height and shade of green
  const cv = new THREE.Color(), green = (mesh, i, n, k = 1) => mesh.setColorAt(i, cv.setHSL(0.2 + ((n * 0.13) % 0.075), 0.3 + ((n * 0.41) % 0.2), 0.36 + ((n * 0.29) % 0.14)).multiplyScalar(0.72 * k));
  TREES().forEach((g, kind) => {
    const list = trees.filter(t => t[3] === kind); if (!list.length) return;
    const iW = mk(g.wood, M.bark, list.length), iL = mk(g.canopy, M.foliage, list.length); iL.userData.noAO = true;
    list.forEach(([x, y, k], i) => {
      const n = Math.abs(Math.round(x * 7 + y * 13)); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (n * 1.731) % 6.283);
      m.compose(p.set(x, 0, -y), q, s.set(k, k * (0.9 + 0.25 * ((n * 0.37) % 1)), k)); iW.setMatrixAt(i, m); iL.setMatrixAt(i, m); green(iL, i, n); col.addCircle(x, y, [0.32, 0.3, 0.36, 0.24, 0.5, 0.4][kind] * k);
    });
  });
  const iB = mk(BUSH(), M.foliage, shrubs.length), iM = mk(MAST(), M.foliage, masts.length); iB.userData.noAO = iM.userData.noAO = true;
  shrubs.forEach(([x, y, r, h = 1], i) => { m.makeRotationY(i * 1.9).scale(s.set(r * 1.7, r * 1.7 * h, r * 1.7)).setPosition(x, 0, -y); iB.setMatrixAt(i, m); green(iB, i, i * 3 + 1); col.addCircle(x, y, r * 0.7); });
  masts.forEach(([x, y, k], i) => { m.makeRotationY(i * 2.1).scale(s.set(k, k, k)).setPosition(x, 0, -y); iM.setMatrixAt(i, m); green(iM, i, i + 2, 0.8); col.addCircle(x, y, 0.45); });
  palms.forEach((_, i) => { cv.setRGB(0.9 + ((i * 0.31) % 0.2), 0.95 + ((i * 0.17) % 0.1), 0.85 + ((i * 0.23) % 0.2)); iC.setColorAt(i, cv); });
  return group;
}
