// Things along the walks, after a video tour filmed in January 2026: the flagpoles and map board on the main road,
// round brick planters, flower beds, the red spikes and steel lattice of the pond walls, and the gate of the halls.
import * as THREE from 'three';
import { wallGeometry, glassGeometry, archRing, edgeMatrix, box, cylinder, metricUV } from './kit.js';
import { groundAt } from './terraces.js';

const toM = (x, y, rot = 0) => new THREE.Matrix4().makeRotationY(rot).setPosition(x, 0, -y);
const shift = (m, x, y, z, r = 0) => m.clone().multiply(new THREE.Matrix4().makeRotationY(r).setPosition(x, y, z));
const put = (batch, mat, m, w, h, d, x, y, z) => batch.add(mat, box(w, h, d).translate(x, y, z), m);
const at = (m, x, z) => { const p = new THREE.Vector3(x, 0, z).applyMatrix4(m); return [p.x, -p.z]; };
// a flat picture filling w x h metres, facing +z
const picture = (batch, mat, m, w, h, x, y, z) => batch.add(mat, new THREE.PlaneGeometry(w, h).translate(x, y, z), m);

export function buildWalks(data, batch, col) {
  for (const [x, y] of data.flagpoles) {
    const m = toM(x, y);
    batch.add('pole', cylinder(0.075, 9.6, 8, true, 0.045), m); batch.add('concrete', cylinder(0.2, 0.12, 10, false), m); col.addCircle(x, y, 0.12);
  }
  for (const b of [...data.beds, ...data.gateBeds]) bed(b, batch, col);
  for (const [x, y, r] of data.planters) planter(x, y, r, groundAt(data, x, y), batch, col); // round the palms, and the trees in front of the halls
  for (const b of data.bumps) speedBump(b, batch);
  mapBoard(data.mapBoard, batch, col);
  hallGate(data.hallGate, batch, col);
  for (const [a, b] of data.lakeSigns) { // notice on the pond wall, over the middle arch
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), m = edgeMatrix(...a, ...b);
    put(batch, 'metal', m, 1.36, 0.7, 0.03, L / 2, 0.93, 0.215); picture(batch, 'lakeSign', m, 1.3, 0.64, L / 2, 0.93, 0.235);
  }
}

export function bed({ pts: [a, b], w, h, mat }, batch, col) {
  const flowers = ['marigold', 'redflower', 'redleaf'].includes(mat) ? mat : null; if (flowers && mat !== 'redleaf') mat = 'hedge';
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), m = edgeMatrix(...a, ...b), r = Math.min(w, h) * 0.32;
  // clipped plants: straight sides with rounded shoulders
  const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h - r); s.absarc(w / 2 - r, h - r, r, 0, Math.PI / 2); s.absarc(-w / 2 + r, h - r, r, Math.PI / 2, Math.PI);
  batch.add(mat, metricUV(new THREE.ExtrudeGeometry(s, { depth: L, bevelEnabled: false, curveSegments: 4 }).rotateY(Math.PI / 2)), m);
  if (h > 0.3) col.addWall(...a, ...b, w / 2);
  if (flowers) for (let i = 0, n = Math.round(L * w * 55); i < n; i++) { // blossoms scattered over the green
    const q = k => (Math.sin(i * k + a[0] * 7) * 43758.5) % 1, x = Math.abs(q(12.99)) * L, z = q(78.23) * w * 0.5, f = new THREE.OctahedronGeometry(0.05 + Math.abs(q(3.7)) * 0.05).toNonIndexed(); f.scale(1, 0.6, 1);
    batch.add(flowers, f.translate(x, h * (0.98 - 0.35 * (2 * z / w) ** 4) + 0.02, z), m);
  }
}

function planter(x, y, r, base, batch, col) {
  const m = new THREE.Matrix4().makeTranslation(x, base, -y), h = 0.52, t = 0.24;
  batch.add('brick', cylinder(r, h, 24), m);
  batch.add('band', new THREE.RingGeometry(r - t, r + 0.03, 24).rotateX(-Math.PI / 2).translate(0, h, 0), m);
  batch.add('band', cylinder(r + 0.03, 0.09, 24).translate(0, h - 0.09, 0), m);
  batch.add('soil', new THREE.CircleGeometry(r - t + 0.02, 20).rotateX(-Math.PI / 2).translate(0, h - 0.07, 0), m);
  col.addCircle(x, y, r);
}

export function speedBump({ a, b }, batch) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), m = edgeMatrix(...a, ...b), n = Math.round(L / 0.55);
  for (let i = 0; i < n; i++) put(batch, i % 2 ? 'dark' : 'yellow', m, L / n, 0.05, 0.4, (i + 0.5) * L / n, 0.045, 0);
}

function mapBoard({ x, y, rot }, batch, col) { // faces the road
  const m = toM(x, y, rot + Math.PI);
  put(batch, 'brick', m, 3.6, 2.3, 0.35, 0, 1.15, 0); put(batch, 'band', m, 3.7, 0.1, 0.45, 0, 2.33, 0);
  put(batch, 'greenDoor', m, 2.74, 1.7, 0.05, 0, 1.28, 0.19); picture(batch, 'map', m, 2.62, 1.58, 0, 1.28, 0.222);
  col.addWall(...at(m, -1.7, 0), ...at(m, 1.7, 0), 0.25);
}

// ---------------------------------------------------------------- pond walls
// Red steel rail with a spike every 40 cm, standing on a wall at height y.
export function spikes(batch, m, L, y, z = 0) {
  put(batch, 'redsteel', m, L, 0.03, 0.03, L / 2, y + 0.17, z);
  const n = Math.round(L / 0.4);
  for (let i = 0; i <= n; i++) put(batch, 'redsteel', m, 0.028, i % 4 ? 0.34 : 0.46, 0.028, i * L / n, y + (i % 4 ? 0.17 : 0.23), z);
}
// Steel lattice across the low arches, and a ring of bricks round each arch on both faces.
export function latticeArches(batch, m, ops, half) {
  batch.add('lattice', glassGeometry(ops, 0), m);
  for (const o of ops) { batch.add('band', archRing(o, 0.2, half + 0.02), m); batch.add('band', archRing({ ...o, x: -o.x - o.w }, 0.2, half + 0.02), shift(m, 0, 0, 0, Math.PI)); }
}

// ---------------------------------------------------------------- hall gate
// A brick portal with a low arch where the garden path passes the covered corridor between the halls. Local +z looks
// west, towards people arriving. Steel leaves stand open, the guard's booth is on their right and the sign on their left.
function hallGate(g, batch, col) {
  const m = toM(g.x, g.y, g.rot - Math.PI / 2), W = 6.1, H = 5.3, D = g.depth, w = 4.5, t = 0.45;
  for (const z of [D / 2, -D / 2 + t]) batch.add('brick', wallGeometry(W, H, t, [{ x: (W - w) / 2, y: 0, w, h: 4.15, type: 'segment', rise: 0.8, glass: false }], { back: true }), shift(m, -W / 2, 0, z));
  put(batch, 'ceil', m, w + 0.2, 0.2, D - 2 * t, 0, 4.25, 0);
  put(batch, 'band', m, W + 0.08, 0.12, D + 0.1, 0, H + 0.05, 0); put(batch, 'roof', m, W - 0.3, 0.02, D - 0.3, 0, H + 0.12, 0);
  for (const s of [-1, 1]) {
    // doorways on both sides lead on into the corridor
    put(batch, 'brick', m, (W - w) / 2, H - 2.5, D - 2 * t, s * (W + w) / 4, (H + 2.5) / 2, 0);
    for (const z of [D / 2 - t / 2, -D / 2 + t / 2]) col.addWall(...at(m, s * (w / 2 + 0.22), z), ...at(m, s * (W / 2 - 0.22), z), 0.22);
    // a leaf hinged at the outer edge, opened back against the corridor
    const leaf = shift(m, s * w / 2, 0, D / 2 + 0.05, s > 0 ? -1.15 : Math.PI + 1.15), LW = 2.1, LH = 2.7;
    for (let i = 0; i <= 14; i++) put(batch, 'metal', leaf, 0.03, LH + 0.12, 0.03, 0.05 + i * (LW - 0.1) / 14, LH / 2 + 0.1, 0);
    for (const y of [0.15, 0.75, 1.4, 2.05, LH]) put(batch, 'metal', leaf, LW, 0.05, 0.05, LW / 2, y, 0);
    for (const x of [0.02, LW - 0.02]) put(batch, 'metal', leaf, 0.07, LH + 0.1, 0.07, x, LH / 2 + 0.05, 0);
    col.addWall(...at(leaf, 0, 0), ...at(leaf, LW, 0), 0.06);
  }
  { // guard's booth
    const b = toM(...g.booth, g.rot - Math.PI / 2);
    put(batch, 'booth', b, 2.3, 0.95, 1.9, 0, 0.475, 0); put(batch, 'glass', b, 2.1, 1.1, 1.7, 0, 1.5, 0); put(batch, 'booth', b, 2.5, 0.45, 2.1, 0, 2.27, 0); put(batch, 'roof', b, 2.4, 0.03, 2.0, 0, 2.51, 0);
    for (const x of [-1.08, 1.08]) for (const z of [-0.88, 0.88]) put(batch, 'booth', b, 0.14, 1.2, 0.14, x, 1.5, z);
    col.addWall(...at(b, -0.4, 0), ...at(b, 0.4, 0), 0.95);
  }
  { // sign on a brick wall
    const s = toM(...g.sign, g.rot - Math.PI / 2 - 0.35);
    put(batch, 'brick', s, 3.3, 1.35, 0.4, 0, 0.67, 0); put(batch, 'band', s, 3.45, 0.12, 0.55, 0, 1.4, 0); picture(batch, 'hallSign', s, 2.9, 0.82, 0, 0.82, 0.21);
    put(batch, 'redleaf', s, 3.4, 0.28, 0.6, 0, 0.14, 0.55); col.addWall(...at(s, -1.5, 0), ...at(s, 1.5, 0), 0.3);
  }
}
