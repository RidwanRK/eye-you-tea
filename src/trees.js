// Tree models: a bark trunk with real branches, each carrying clumps of leaf cards. The shapes follow the trees of the
// campus: broad mahogany and jackfruit along the roads, low mangoes, slim forest trees in the grove, the flat wide
// rain trees at the main gate and the leaning ones opposite South Hall. Most trunks by the roads are painted white at the foot.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './util.js';

const UP = new THREE.Vector3(0, 1, 0), V = (x, y, z) => new THREE.Vector3(x, y, z);

// a tapering limb from a to b
export function limb(a, b, r0, r1, n = 6) {
  const d = b.clone().sub(a), L = d.length(), g = new THREE.CylinderGeometry(r1, r0, L, n, 1, true);
  return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.divideScalar(L))).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2).toNonIndexed();
}
// leaf cards over a flattened ball, lit as a soft clump inside a larger crown
export function clump(c, R, flat, n, r, heart) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = i * 2.399 + r(), h = 1 - 2 * (i + 0.5) / n, s = Math.sqrt(1 - h * h), d = V(Math.cos(a) * s, h, Math.sin(a) * s), size = R * (1.25 + r() * 0.45);
    const g = new THREE.PlaneGeometry(size, size).rotateZ(r() * 6.28), face = d.clone().add(V(r() - 0.5, r() * 0.9, r() - 0.5)).normalize();
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), face)).translate(c.x + d.x * R * 0.55, c.y + d.y * R * 0.55 * flat, c.z + d.z * R * 0.55);
    const p = g.attributes.position, m = g.attributes.normal, col = new Float32Array(p.count * 3), q = V(0, 0, 0);
    for (let k = 0; k < p.count; k++) {
      q.fromBufferAttribute(p, k).sub(c).normalize().multiplyScalar(0.7).add(V(p.getX(k) - heart.x, p.getY(k) - heart.y, p.getZ(k) - heart.z).normalize().multiplyScalar(0.6)); q.y += 0.25; q.normalize(); m.setXYZ(k, q.x, q.y, q.z);
      const shade = 0.62 + 0.38 * THREE.MathUtils.clamp((p.getY(k) - c.y) / R * 0.6 + 0.6, 0, 1); col.fill(shade, k * 3, k * 3 + 3); // darker underneath
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); out.push(g.toNonIndexed());
  }
  return out;
}
// trunk to the fork, then a branch to every clump; `white`: painted foot
export function tree(seed, { fork, r0, lean = 0, clumps, cards = 9, flat = 0.8, white = 1.25 }) {
  const r = rng(seed), top = V(lean, fork, lean * 0.4), wood = [], leaves = [], heart = V(0, 0, 0); clumps.forEach(c => heart.add(V(c[0], c[1] * 0.92, c[2]))); heart.divideScalar(clumps.length);
  const mid = V(lean * 0.35 + (r() - 0.5) * 0.15, fork * 0.5, (r() - 0.5) * 0.15), foot = V(0, 0, 0), at = foot.clone().lerp(mid, white / (fork * 0.5));
  const paint = (g, w) => { const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.set(w ? [0.8, 0.79, 0.76] : [0.085, 0.064, 0.05], i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
  if (white) wood.push(paint(limb(foot, at, r0 * 1.35, r0 * 1.02, 9), 1), paint(limb(at.clone().lerp(foot, 0.03), mid, r0 * 0.96, r0 * 0.88, 9))); else wood.push(paint(limb(foot, mid, r0 * 1.3, r0 * 0.88, 9)));
  wood.push(paint(limb(mid.clone().lerp(foot, 0.04), top, r0 * 0.88, r0 * 0.72, 9)));
  for (const [x, y, z, R] of clumps) {
    const c = V(x, y, z), knee = top.clone().lerp(c, 0.5); knee.y += (y - fork) * 0.12; knee.x += (r() - 0.5) * 0.3;
    wood.push(paint(limb(top, knee, r0 * 0.46, r0 * 0.3)), paint(limb(knee, c, r0 * 0.3, r0 * 0.1, 5))); leaves.push(...clump(c, R, flat, cards, r, heart));
  }
  return { wood: mergeGeometries(wood), canopy: mergeGeometries(leaves) };
}
// a ring of n clumps at height y and distance d, plus the ones in `more`
const ring = (seed, n, y, d, R, more = []) => { const r = rng(seed), o = [...more]; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + r() * 0.7, k = 0.8 + r() * 0.4; o.push([Math.cos(a) * d * k, y + (r() - 0.5) * 1.3, Math.sin(a) * d * k, R * (0.85 + r() * 0.3)]); } return o; };

export const TREES = () => [
  tree(1, { fork: 3.1, r0: 0.24, lean: 0.2, clumps: ring(1, 5, 5.4, 2.0, 1.6, [[0.2, 7.6, 0.1, 1.8], [-0.7, 6.6, 0.9, 1.6], [1.0, 6.9, -0.8, 1.5]]) }),                      // broad
  tree(2, { fork: 3.4, r0: 0.21, lean: -0.35, clumps: ring(5, 5, 5.9, 1.7, 1.5, [[-0.5, 8.2, 0.2, 1.6], [0.7, 7.3, 0.7, 1.5]]) }),                                              // broad, leaning
  tree(3, { fork: 2.0, r0: 0.27, clumps: ring(9, 6, 3.7, 1.9, 1.55, [[0, 5.6, 0, 1.9], [0.8, 4.9, -0.8, 1.5], [-0.8, 4.8, 0.7, 1.5]]), cards: 10 }),                            // mango: low and dense
  tree(4, { fork: 6.2, r0: 0.17, lean: 0.35, clumps: ring(13, 4, 8.4, 1.25, 1.3, [[0.35, 10.6, 0.2, 1.35], [0.1, 9.4, -0.5, 1.4], [0.9, 7.0, 0.5, 1.0]]), cards: 8, white: 0 }), // slim, in the grove
  tree(5, { fork: 3.6, r0: 0.36, lean: 0.3, clumps: ring(17, 8, 7.6, 4.3, 1.9, ring(23, 4, 8.4, 1.9, 2.0, [[0.2, 8.9, 0, 2.0]])), cards: 7, flat: 0.45, white: 0 }),            // rain tree: a flat umbrella
  // leaning rain tree, as on the lawn opposite South Hall: the trunk well over to one side, a wide low crown of small
  // clumps (fine leaves) carried out over the lean
  tree(41, { fork: 2.8, r0: 0.3, lean: 1.5, clumps: ring(43, 8, 4.9, 2.7, 1.65, ring(47, 5, 5.8, 1.4, 1.7, [[0, 6.4, 0, 1.8]])).map(([x, y, z, R]) => [x + 1.6, y, z + 0.5, R]), cards: 13, flat: 0.55 }),
];
// round bush standing on the ground, one metre across and one high
export const BUSH = () => mergeGeometries(clump(V(0, 0.46, 0), 0.62, 0.95, 16, rng(31), V(0, 0.2, 0)));
// tall narrow mast tree, 8 m: drooping leaves from top to bottom
export const MAST = () => { const r = rng(37), o = []; for (let i = 0; i < 9; i++) { const t = i / 8; o.push(...clump(V((r() - 0.5) * 0.2, 1.1 + t * 6.5, (r() - 0.5) * 0.2), 1.05 - t * 0.6, 1.6, 10, r, V(0, 3.5, 0))); } return mergeGeometries(o); };

// Sprigs of pointed leaves on an uneven clump, light enough to be tinted for each tree.
export function foliageTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), r = rng(41);
  for (let i = 0; i < 92; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 205 * (0.75 + 0.25 * Math.sin(a * 3 + 1)), x = 256 + Math.cos(a) * d, y = 256 + Math.sin(a) * d, dir = r() * 6.283, l = 48 + i * 0.35;
    for (let k = 0; k < 9; k++) {
      g.save(); g.translate(x, y); g.rotate(dir + (k - 4) * 0.42 + (r() - 0.5) * 0.3); g.fillStyle = `hsl(${76 + r() * 30},${36 + r() * 14}%,${l * (0.62 + r() * 0.36)}%)`;
      const L = 30 + r() * 20, w = 6 + r() * 3.5; g.beginPath(); g.moveTo(4, 0); g.quadraticCurveTo(L * 0.45, -w, L, 0); g.quadraticCurveTo(L * 0.45, w, 4, 0); g.fill(); g.restore();
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
