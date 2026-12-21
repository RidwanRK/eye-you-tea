// Flowers, clipped bushes and small trees after the "Everything in IUT Campus" video. Everything that is repeated is
// drawn as one mesh many times over (one draw call each).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { cylinder, box } from './kit.js';
import { paint } from './vehicles.js';
import { BUSH, tree, clump, limb } from './trees.js';
import { bed } from './walks.js';
import { brush, place } from './props.js';
import { rng, flatGeometry, shapeFromRing, stripRing } from './util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = Math.PI / 2;

// A low green bed with blossoms on it: `per` flowers to the square metre. bare: only the blossoms, over a hedge that is there.
export function flowers(batch, col, a, b, w, h, hexes, per = 14, bare = false) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), r = rng(Math.round(Math.abs(a[0] * 31 + a[1] * 17)) + 1), m = place(a[0], a[1], Math.atan2(b[1] - a[1], b[0] - a[0]));
  if (!bare) bed({ pts: [a, b], w, h, mat: 'hedge' }, batch, col);
  const list = hexes.map(() => []);
  for (let i = 0, n = Math.round(L * w * per); i < n; i++) {
    const z = (r() - 0.5) * w * 1.04, edge = Math.abs(z) / (w / 2), y = edge > 0.94 ? h * (0.35 + r() * 0.5) : h * (1 - 0.22 * edge ** 4) + 0.02, s = 0.032 + r() * 0.024;
    list[Math.floor(r() * hexes.length)].push(new THREE.OctahedronGeometry(s).scale(1, 0.6, 1).rotateY(r() * 6).translate(r() * L, y, z));
  }
  list.forEach((g, i) => { if (g.length) batch.add('blossom', paint(mergeGeometries(g), hexes[i]), m); });
}

// ---------------------------------------------------------------- planting plan (map metres)
// bushes: x, y, width, height, kind. Kinds: ball (clipped), ixora (red flowers), croton (yellow), purple, pale
const BUSHES = [
  // field side of the main road, from the bend to the gate
  [163.4, -90.9, 1.5, 1.6, 'ixora'], [170.6, -90.4, 1.2, 1.2, 'ball'], [179.6, -89.9, 1.3, 1.35, 'ball'], [181.6, -89.8, 0.9, 0.8, 'croton'], [188.2, -89.5, 2.1, 1.9, 'ixora'], [196.8, -89.0, 1.0, 0.75, 'pale'], [198.2, -88.9, 1.0, 0.75, 'pale'], [205.6, -88.5, 1.3, 1.35, 'ball'], [213.6, -88.0, 2.0, 1.8, 'ixora'], [222.8, -87.3, 1.0, 0.85, 'croton'], [224.2, -87.2, 1.0, 0.75, 'pale'], [231.6, -86.8, 1.9, 1.7, 'ixora'],
  // between the flagpoles and the wall
  [156.6, -107.4, 1.5, 1.5, 'ixora'], [190, -105.2, 1.6, 1.6, 'ixora'], [214.6, -102.6, 1.5, 1.5, 'ixora'], [229, -101.2, 1.3, 1.3, 'ixora'],
  // the bend, the gate, the plaza side
  [146.2, -106.6, 1.1, 1.1, 'ball'], [145, -107.7, 0.8, 0.9, 'croton'], [262.6, -72.4, 1.3, 1.3, 'ixora'], [128.6, -20, 1.2, 1.1, 'ixora'], [128.2, 1.5, 1.2, 1.1, 'ixora'],
  // north front of the administrative building
  [20.4, 36.4, 1.6, 1.2, 'ixora'], [22.6, 36.7, 1.6, 1.2, 'ixora'], [24.8, 36.9, 1.6, 1.1, 'ixora'], [30.6, 37.2, 1.3, 0.9, 'croton'], [32.4, 37.3, 1.3, 1.0, 'ixora'],
  // academic buildings and the lane to Academic Building-3
  [7.4, 106.3, 1.9, 1.9, 'ixora'], [12.4, 56.4, 1.1, 1.0, 'ball'], [8.6, 56.2, 1.0, 0.9, 'croton'],
  [-34.6, 104.6, 1.0, 0.7, 'ball'], [-34.4, 118.6, 1.3, 1.1, 'croton'], [-39.4, 123.0, 1.4, 1.1, 'croton'], [-43.6, 122.6, 1.5, 1.4, 'purple'], [-47.8, 122.2, 1.4, 1.3, 'ball'], [-57.4, 121.2, 1.5, 1.2, 'croton'], [-74.6, 120.4, 1.4, 1.1, 'croton'], [-80.6, 119.9, 1.3, 1.1, 'purple'], [-87, 119.3, 1.4, 1.1, 'croton'], [-95.4, 118.5, 1.3, 1.1, 'ball'], [-105.2, 117.6, 1.4, 1.1, 'croton'],
  // hall garden and South Hall lawn
  [70.4, 116.2, 0.7, 0.9, 'ball'], [78.0, 116.6, 0.7, 0.9, 'ball'], [122.8, 119.2, 0.7, 0.9, 'ball'], [130.4, 119.6, 0.7, 0.9, 'ball'], [88.6, 112.0, 0.9, 0.8, 'croton'], [121, 114.0, 0.9, 0.8, 'croton'], [150.4, 116.4, 0.9, 0.8, 'croton'], [176.8, 116.4, 0.9, 0.8, 'croton'], [96, 102.6, 0.9, 0.8, 'croton'], [138, 104.8, 0.9, 0.8, 'croton'],
  [115.4, 66.4, 1.3, 1.2, 'ixora'], [118.8, 65.4, 1.0, 1.0, 'ball'],
  // potted plants at the nursery (they stand in pots, see below)
];
const TINT = { ball: [0.27, 0.42, 0.3], ixora: [0.27, 0.4, 0.27], croton: [0.145, 0.75, 0.55], purple: [0.93, 0.3, 0.16], pale: [0.24, 0.16, 0.72], pot: [0.25, 0.42, 0.36] };
const LAYERED = [[166.8, -90.6, 1], [175.4, -90.1, 0.9], [201.6, -88.8, 1.05], [218.4, -87.6, 0.95], [228, -87.0, 0.85]];
const CONIFERS = [[40.4, 58.6, 1.05], [45.2, 57.9, 0.9], [-12.6, 61.2, 1.0], [42.4, 107.6, 1.0], [42.9, 114.2, 0.85], [27.8, 38.2, 0.7]];
const FANS = [[64.6, 115.2], [66.2, 114.2], [68.0, 113.9], [117.4, 116.8], [160.6, 118.6]];
const BLOOM = [[139.6, -104.2, 1, 0x8a3fa8], [265.6, -77.8, 1.25, 0xe0c020]]; // purple crape myrtle at the bend, yellow by the gate
const JACK = [[-33.43, 70.33], [-23.86, 69.82], [-24.94, 82.76], [57.06, 87.03], [43.37, 90.38], [87.67, 98.63], [169.84, 100.06], [26, 85.8]]; // trees that carry fruit on the trunk
const NURSERY = { x: 137.4, y: -115.2, a: 0.11 };

export function buildBeds(data, batch, col) {
  const PINK = [0xd46ab0, 0xc258a0, 0xe7b9d4], WHITE = [0xeeece6, 0xe6d2de, 0xd48ab8], GOLD = [0xe0a01a, 0xd98a12, 0xe8b838];
  // flagpole road: white and pink over the long hedge, marigolds nearer the gate
  flowers(batch, col, [152.44, -102.65], [184.39, -100.85], 0.9, 0.95, WHITE, 55, true);
  flowers(batch, col, [199.4, -99.95], [212.8, -99.2], 0.85, 0.55, GOLD, 75); flowers(batch, col, [226.8, -98.4], [231, -98.15], 0.8, 0.5, GOLD, 75); flowers(batch, col, [236.4, -97.9], [248, -97.2], 0.85, 0.5, GOLD, 75);
  // pink at the bend, on the hedge beside the pavement
  flowers(batch, col, [143, -105.4], [128.6, -95.2], 1.3, 0.8, PINK, 55, true);
  // dark red edging on the field side
  for (const [a, b] of [[[164.6, -91.6], [186.4, -90.3]], [[199.6, -89.6], [221.4, -88.2]]]) bed({ pts: [a, b], w: 0.45, h: 0.4, mat: 'redleaf' }, batch, col);
  // hall garden: purple ovals and a pink bed at the foot of the first tower
  for (const [x, y] of [[71.2, 116.2], [77.8, 116.6], [123.2, 119.2], [130, 119.6]]) { const s = new THREE.Shape(); s.absellipse(0, 0, 2.1, 0.85, 0, Math.PI * 2); batch.add('redleaf', new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: false, curveSegments: 14 }).rotateX(-UP), place(x, y, 0.05)); }
  flowers(batch, col, [63.6, 117.6], [68.4, 117.9], 1.7, 0.55, PINK, 50);
  // long hedge between the field and the footpath, open where the trail comes through
  for (const [a, b] of [[[222.95, 18.4], [224.25, -17.4]], [[226.4, -20.25], [234.75, -20.25]], [[234.95, -20.7], [238.25, -86.6]]]) bed({ pts: [a, b], w: 0.8, h: 0.95, mat: 'hedge' }, batch, col);
  // hedges along the kerb by the workshops
  for (const [a, b] of [[[-25.4, 79], [-25.9, 86.6]], [[-26.1, 88.6], [-26.7, 96]], [[-35.2, 105.4], [-30.6, 105.7]]]) bed({ pts: [a, b], w: 0.85, h: 0.6, mat: 'hedge' }, batch, col);
  // gate garden: a kite of bare earth paths with one across the middle
  const kite = [[242.6, -56.4], [252.4, -55.6], [251.4, -63.6], [247.8, -72], [244.8, -80.4], [242.4, -80.6], [242.6, -56.4]];
  for (const pts of [kite, [[242.5, -66.6], [250.4, -66.2]]]) for (let i = 0; i < pts.length - 1; i++) batch.add('courtDirt', flatGeometry([shapeFromRing(stripRing([pts[i], pts[i + 1]], 0.24))], 0.03));
  nursery(batch, col);
}
function nursery(batch, col) { // rows of clay pots in front of the south wall
  const b = brush(batch, col, place(NURSERY.x, NURSERY.y, NURSERY.a)); potPlan().forEach(([x, z, r], i) => { b.rod(i === 8 ? 0x2f66a8 : 0x8a4630, r * 0.72, r * 1.35, x, 0, z, 10, r); b.dye(0x3a2c20, new THREE.CircleGeometry(r * 0.9, 10).rotateX(-UP).translate(x, r * 1.3, z)); if (i % 3 === 0) b.post(x, z, r); });
  // a papaya: bare stem, a crown of long-stalked leaves
  b.rod(0x9a8f70, 0.07, 1.9, -6.4, 0, 0.6, 8, 0.05); b.post(-6.4, 0.6, 0.12); for (let i = 0; i < 9; i++) { const a = i * 2.399, l = 0.8 + (i % 3) * 0.15, s = new THREE.Shape(); for (let k = 0; k <= 14; k++) { const t = k / 14 * 5.4 + 0.45, q = k % 2 ? 0.17 : 0.42; s[k ? 'lineTo' : 'moveTo'](Math.cos(t) * q, Math.sin(t) * q); } b.geo('bananaLeaf', new THREE.ShapeGeometry(s).rotateX(-UP + 0.25).translate(0, 0, l).rotateY(a).translate(-6.4, 1.95 + (i % 3) * 0.12, 0.6)); b.dye(0x8a9a5a, box(0.025, 0.025, l).rotateX(-0.12).translate(0, 0, l / 2).rotateY(a).translate(-6.4, 1.93 + (i % 3) * 0.1, 0.6)); }
}
const potPlan = () => { const r = rng(77), o = []; for (let i = 0; i < 24; i++) o.push([-4.6 + (i % 12) * 0.82 + (r() - 0.5) * 0.3, i < 12 ? -0.5 + (r() - 0.5) * 0.4 : 0.55 + (r() - 0.5) * 0.5, 0.15 + r() * 0.09]); return o; };

// ---------------------------------------------------------------- shapes
function conifer() { // a tall pine with flat, drooping whorls
  const wood = tint(limb(V(0, 0, 0), V(0, 11.4, 0), 0.16, 0.03, 7), 0.12, 0.09, 0.07), cards = [], r = rng(5);
  for (let i = 0; i < 17; i++) { const t = i / 16, y = 1.7 + t * 9.7, R = (1 - t) ** 0.8 * 2.3 + 0.25, n = 6; for (let k = 0; k < n; k++) { const a = (k + (i % 2) / 2) / n * 6.283 + r() * 0.2; for (const roll of [0.5, -0.5]) cards.push(new THREE.PlaneGeometry(R * 1.15, 0.85).rotateX(-UP + roll).rotateZ(-0.24).translate(R * 0.52, 0, 0).rotateY(a).translate(0, y, 0)); } }
  return { wood, leaf: soften(mergeGeometries(cards.map(g => g.toNonIndexed())), 0.62) };
}
function layered() { // storeys of flat foliage on a thin straight stem
  const wood = [limb(V(0, 0, 0), V(0, 4.3, 0), 0.06, 0.025, 6)], leaf = [], r = rng(9), heart = V(0, 2.4, 0);
  for (const [y, d, n, R] of [[1.35, 1.05, 6, 0.62], [2.15, 0.85, 5, 0.55], [2.9, 0.62, 5, 0.46], [3.55, 0.4, 4, 0.36], [4.15, 0.1, 2, 0.32]]) for (let i = 0; i < n; i++) { const a = i / n * 6.283 + r(), c = V(Math.cos(a) * d, y, Math.sin(a) * d); wood.push(limb(V(0, y - 0.12, 0), c, 0.022, 0.008, 4)); leaf.push(...clump(c, R, 0.22, 7, r, heart)); }
  return { wood: tint(mergeGeometries(wood), 0.2, 0.16, 0.12), leaf: mergeGeometries(leaf) };
}
function fanPalm() { // a tuft of round pleated leaves
  const o = []; for (let i = 0; i < 9; i++) { const a = i * 2.399, R = 0.5 + (i % 3) * 0.08, l = 0.35 + (i % 4) * 0.12, s = new THREE.Shape(); s.moveTo(0, 0); for (let k = 0; k <= 26; k++) { const t = -0.75 + k / 26 * 4.64, q = k % 2 ? R : R * 0.74; s.lineTo(Math.cos(t) * q, Math.sin(t) * q); } s.closePath(); o.push(new THREE.ShapeGeometry(s).toNonIndexed().rotateX(-0.75 + (i % 3) * 0.3).translate(0, l, l * 0.8).rotateY(a), box(0.02, 0.02, l * 1.25).rotateX(-0.9).translate(0, l * 0.5, l * 0.4).rotateY(a)); } return mergeGeometries(o);
}
const tint = (g, r, gg, b) => { const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.set([r, gg, b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
const soften = (g, k) => { const p = g.attributes.position, m = g.attributes.normal, q = V(0, 0, 0); for (let i = 0; i < p.count; i++) { q.set(p.getX(i), 0.9, p.getZ(i)).normalize(); m.setXYZ(i, q.x, q.y, q.z); } return tint(g, k, k, k); }; // lit as one soft body
const BLOSSOMS = n => { const o = []; for (let i = 0; i < n; i++) { const a = i * 2.399, h = 1 - 1.55 * (i + 0.5) / n, s = Math.sqrt(1 - h * h); o.push(new THREE.OctahedronGeometry(0.052).scale(1, 0.7, 1).translate(Math.cos(a) * s * 0.52, 0.5 + h * 0.5, Math.sin(a) * s * 0.52)); } return tint(mergeGeometries(o), 1, 1, 1); };
const FRUIT = () => { const o = []; for (let i = 0; i < 7; i++) { const a = i * 2.2, y = 0.75 + (i * 0.61) % 1.9; o.push(new THREE.SphereGeometry(0.105, 8, 6).toNonIndexed().scale(1, 1.7, 1).translate(Math.cos(a) * 0.3, y, Math.sin(a) * 0.3)); } return mergeGeometries(o); };

export function buildGarden(data, M, col) {
  const group = new THREE.Group(), m = new THREE.Matrix4(), c = new THREE.Color();
  const many = (g, mat, list, set, noAO = false, shadow = true) => { const o = new THREE.InstancedMesh(g, M[mat], list.length); o.castShadow = shadow; o.receiveShadow = true; o.userData.noAO = noAO; list.forEach((p, i) => set(o, p, i)); group.add(o); return o; };
  const at = (x, y, sx, sy = sx, a = 0, h = 0) => m.makeRotationY(a).scale(V(sx, sy, sx)).setPosition(x, h, -y);
  const nm = place(NURSERY.x, NURSERY.y, NURSERY.a), pots = potPlan().map(([x, z, r], i) => { const p = V(x, 0, z).applyMatrix4(nm); return [p.x, -p.z, 0.45 + r * 1.6, 0.45 + (i * 0.37) % 0.5, i % 5 === 1 ? 'croton' : i % 7 === 3 ? 'pale' : 'pot', r * 1.25]; });
  many(BUSH(), 'foliage', [...BUSHES, ...pots], (o, [x, y, w, h, kind, up = 0], i) => { o.setMatrixAt(i, at(x, y, w * 0.8, h * 0.95, i * 1.9, up)); const [H, S, L] = TINT[kind]; o.setColorAt(i, c.setHSL(H + ((i * 0.13) % 0.03), S, L + ((i * 0.29) % 0.06))); if (!up) col.addCircle(x, y, w * 0.4); }, true);
  const ixora = BUSHES.filter(b => b[4] === 'ixora'), bloom = [];
  for (const [x, y, w, h] of ixora) bloom.push([x, y, w * 0.98, h * 1.02, 0, 0xc83a22]); BLOOM.forEach(([x, y, k, hex], i) => { const ca = Math.cos(i * 1.7), sa = Math.sin(i * 1.7); for (const [px, h, pz, s] of [[0, 2.7, 0, 1.35], [0.65, 2.25, 0.45, 1.15], [-0.6, 2.3, -0.35, 1.15], [0.1, 2.15, -0.75, 1.05], [-0.3, 2.1, 0.7, 1.0]]) bloom.push([x + (px * ca + pz * sa) * k, y - (pz * ca - px * sa) * k, s * k, s * k * 0.9, (h - s * 0.45) * k, hex]); }); // on the clumps of the small trees
  many(BLOSSOMS(34), 'blossom', bloom, (o, [x, y, w, h, up, hex], i) => { o.setMatrixAt(i, at(x, y, w, h, i * 1.3, up)); o.setColorAt(i, c.set(hex)); }, false, false);
  const pine = conifer(), lay = layered(), small = tree(61, { fork: 1.25, r0: 0.09, lean: 0.12, white: 0, cards: 9, clumps: [[0, 2.7, 0, 0.8], [0.65, 2.25, 0.45, 0.7], [-0.6, 2.3, -0.35, 0.7], [0.1, 2.15, -0.75, 0.62], [-0.3, 2.1, 0.7, 0.6]] });
  const stand = (list, wood, leaf, green, r) => { many(wood, 'bark', list, (o, [x, y, k], i) => { o.setMatrixAt(i, at(x, y, k, k, i * 1.7)); col.addCircle(x, y, r); }); many(leaf, 'foliage', list, (o, [x, y, k], i) => { o.setMatrixAt(i, at(x, y, k, k, i * 1.7)); o.setColorAt(i, c.setHSL(...green)); }, true); };
  stand(CONIFERS, pine.wood, pine.leaf, [0.29, 0.42, 0.2], 0.25); stand(LAYERED, lay.wood, lay.leaf, [0.26, 0.42, 0.3], 0.12); stand(BLOOM, small.wood, small.canopy, [0.27, 0.42, 0.28], 0.15);
  many(fanPalm(), 'bananaLeaf', FANS, (o, [x, y], i) => o.setMatrixAt(i, at(x, y, 1.05, 1.05, i * 2.1)), false, false);
  many(FRUIT(), 'jackfruit', JACK, (o, [x, y], i) => o.setMatrixAt(i, at(x, y, 1, 1, i * 1.1)), false, false);
  return group;
}
