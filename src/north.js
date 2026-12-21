// The north edge of the campus: Academic Building-3 with its veranda, the strip of ground between it and the North
// Workshop, and the blocks of flats behind the boundary wall. After two photographs taken from Academic Building-2;
// footprints checked against satellite imagery.
import * as THREE from 'three';
import { paint } from './vehicles.js';
import { wallGeometry, glassGeometry, box, cylinder, edgeMatrix, metricUV } from './kit.js';
import { edge, put } from './buildings.js';
import { ccw, flatGeometry, shapeFromRing } from './util.js';
import { boardPicture } from './details-art.js';
import { brush, bar } from './props.js';

const quad = (a, b, c, d) => { // a, b, c, d anticlockwise seen from the front
  const g = new THREE.BufferGeometry().setFromPoints([a, b, c, a, c, d].map(p => new THREE.Vector3(...p))); g.computeVertexNormals(); return metricUV(g);
};
// a flat plate standing across the building at u, outline given as [v, height]
const plate = (pts, u, t) => metricUV(new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([v, y]) => new THREE.Vector2(v, y))), { depth: t, bevelEnabled: false }).rotateY(Math.PI / 2).translate(u, 0, 0).toNonIndexed());

// ---------------------------------------------------------------- Academic Building-3
// One storey under two red metal roofs: a canopy over the veranda along the south front, a strip of cream wall above
// it, then the main roof falling gently to the north. u runs along the front from the west end, v northwards from the
// edge of the canopy, so in wall-local terms x = u and z = -v.
const FL = 0.5, VD = 2.6, EDGE = [3.15, 4.25], BACK = 4.6, TOP = 5.95, FALL = 0.08;
const roofY = v => TOP - FALL * (v - VD + 0.45);

export function academic3(poly, { batch, col }) {
  const [sw, se, ne, nw] = poly, e = edge(sw, se), m = e.m, W = e.L;
  const at = (u, v) => [e.ax + (e.bx - e.ax) * u / W - e.nx * v, e.ay + (e.by - e.ay) * u / W - e.ny * v];
  const depth = p => -((p[0] - e.ax) * e.nx + (p[1] - e.ay) * e.ny), DW = depth(nw), DE = depth(ne); // it is wider at the west end
  const deep = u => DW + (DE - DW) * u / W;
  const add = (mat, g) => batch.add(mat, g, m), slab = (mat, u0, u1, v0, v1, y0, y1) => put(batch, mat, m, u1 - u0, y1 - y0, v1 - v0, (u0 + u1) / 2, (y0 + y1) / 2, -(v0 + v1) / 2);

  // ---- walls. Doors stand in pairs, one from each of two neighbouring rooms; [u, dark]
  const doors = [[W - 1.7], [W - 6.9], [W - 12.2, 1], [W - 15.2]];
  for (let c = W - 20.6; c > 2; c -= 8.6) { doors.push([c + 0.85]); if (c > 3) doors.push([c - 0.85]); }
  const front = edge(at(0, VD), at(W, VD)), ops = doors.map(([u]) => ({ x: u - 0.5, y: FL, w: 1.0, h: 2.15, type: 'rect' }));
  batch.add('acadWall', wallGeometry(W, 5.4, 0.25, ops), front.m);
  for (const [u, dark] of doors) {
    put(batch, dark ? 'dark' : 'acadDoor', front.m, 0.98, 2.13, 0.05, u, FL + 1.07, -0.13);
    if (!dark) { put(batch, 'woodDark', front.m, 0.7, 0.04, 0.02, u, FL + 1.0, -0.1); put(batch, 'steel', front.m, 0.03, 0.16, 0.05, u + 0.38, FL + 1.02, -0.09); }
    for (const s of [-1, 1]) put(batch, 'acadTrim', front.m, 0.07, 2.2, 0.05, u + s * 0.53, FL + 1.1, 0.02); put(batch, 'acadTrim', front.m, 1.13, 0.07, 0.05, u, FL + 2.2, 0.02);
  }
  for (const u of [W - 5.7, W - 10.3]) put(batch, 'concrete', front.m, 1.05, 2.2, 0.02, u, FL + 1.12, 0.005); // old openings closed with bare cement
  put(batch, 'steel', front.m, W - 1, 0.03, 0.03, W / 2, FL + 2.52, 0.015); // cable duct over the doors
  for (const u of [W - 12.9, W - 38, W - 64]) { put(batch, 'dark', front.m, 0.28, 0.2, 0.1, u, FL + 2.45, 0.12); put(batch, 'metal', front.m, 0.05, 0.05, 0.12, u, FL + 2.45, 0.04); }
  { // north side: a row of windows
    const b = edge(at(W, DE), at(0, DW)), n = Math.round(b.L / 4.3), wins = Array.from({ length: n }, (_, i) => ({ x: (i + 0.5) * b.L / n - 0.8, y: FL + 1.05, w: 1.6, h: 1.25, type: 'rect' }));
    batch.add('acadWall', wallGeometry(b.L, roofY(DW) - 0.04, 0.25, wins), b.m); batch.add('glass', glassGeometry(wins, -0.14), b.m);
    for (const w of wins) { put(batch, 'steel', b.m, 0.05, 1.25, 0.04, w.x + 0.8, w.y + 0.62, -0.11); put(batch, 'acadTrim', b.m, 1.8, 0.06, 0.16, w.x + 0.8, w.y - 0.03, 0.04); }
    put(batch, 'crimson', b.m, b.L + 0.9, 0.24, 0.05, b.L / 2, roofY(DE + 0.45) - 0.1, 0.47);
  }
  for (const [u, D] of [[0, DW], [W - 0.25, DE]]) add('acadWall', plate([[VD, 0], [D, 0], [D, roofY(D) - 0.04], [VD, roofY(VD) - 0.04]], u, 0.25));

  // ---- roofs
  const o = 0.45, v0 = VD - o, dw = deep(-o) + o, de = deep(W + o) + o;
  add('crimson', quad([-o, TOP, -v0], [W + o, TOP, -v0], [W + o, roofY(de), -de], [-o, roofY(dw), -dw]));
  add('soffit', quad([-o, roofY(dw) - 0.05, -dw], [W + o, roofY(de) - 0.05, -de], [W + o, TOP - 0.05, -v0], [-o, TOP - 0.05, -v0]));
  slab('crimson', -o, W + o, v0 - 0.05, v0, BACK + 0.62, TOP + 0.03); slab('acadFloor', -o, W + o, v0 - 0.07, v0 + 0.24, TOP + 0.02, TOP + 0.05); // pale strip along the edge
  for (const [u, d] of [[-o - 0.04, dw], [W + o, de]]) add('crimson', plate([[v0, BACK + 0.62], [d, roofY(d) - 0.5], [d, roofY(d) + 0.03], [v0, TOP + 0.03]], u, 0.04));
  // canopy, with its deep fascia turned round both ends and a flat ceiling
  add('crimson', quad([-0.1, EDGE[1], 0.12], [W + 0.1, EDGE[1], 0.12], [W + 0.1, BACK, -VD], [-0.1, BACK, -VD]));
  slab('crimson', -0.1, W + 0.1, -0.12, -0.07, ...EDGE); add('flashing', cylinder(0.05, W + 0.24, 8).rotateZ(-Math.PI / 2).translate(-0.12, EDGE[1], 0.1));
  for (const u of [-0.14, W + 0.1]) add('crimson', plate([[-0.12, EDGE[0]], [VD, EDGE[0]], [VD, BACK], [-0.12, EDGE[1]]], u, 0.04));
  slab('soffit', 0, W, -0.06, VD, EDGE[0] + 0.06, EDGE[0] + 0.1);
  const bays = Math.round(W / 3.7);
  for (let i = 0; i <= bays; i++) {
    const u = 0.12 + i * (W - 0.24) / bays; slab('metal', u - 0.045, u + 0.045, 0.06, 0.15, FL, EDGE[0] + 0.08); slab('metal', u - 0.03, u + 0.03, 0, VD, EDGE[0], EDGE[0] + 0.06);
    col.addCircle(...at(u, 0.1), 0.09);
  }

  // ---- veranda, steps round the east corner, two ramps
  const S = W - 12.4, A = { foot: W - 14.2, top: W - 19.8, end: W - 24, v0: -1.5, v1: 0 }, B = { foot: W - 15.6, top: W - 21.2, end: W - 24, v0: -3.6, v1: -2.1 };
  slab('concrete', 0, W, 0, VD, 0, FL - 0.05); slab('acadFloor', 0, W, -0.03, VD, FL - 0.05, FL);
  for (const i of [1, 2]) slab('plainWhite', S, W + i * 0.36, -i * 0.36, VD, 0, FL * (3 - i) / 3); // white tiles
  slab('plainWhite', S, W + 0.02, -0.05, 0.3, FL - 0.17, FL + 0.004);
  const q = brush(batch, col, m);
  { // a red-tiled ramp up to the east end, with steel rails on both sides
    const u0 = W + 0.02, u1 = W + 4.2, s = new THREE.Shape([[u0, 0], [u1, 0], [u1, 0.03], [u0, FL]].map(p => new THREE.Vector2(...p))); batch.add('paint', paint(metricUV(new THREE.ExtrudeGeometry(s, { depth: 1.3, bevelEnabled: false }).translate(0, 0, -VD)), 0x7a2a26), m);
    col.addFloor(...at(u1, VD - 0.65), ...at(u0, VD - 0.65), 0.65, 0, FL);
    for (const v of [VD - 1.3, VD - 0.02]) { const y = u => FL * (u1 - u) / (u1 - u0); for (const h of [0.5, 0.92]) bar(q, 0, [W + 0.3, y(W + 0.3) + h, -v], [u1 - 0.3, y(u1 - 0.3) + h, -v], 0.045, 'steel'); for (const u of [W + 0.3, W + 2.1, u1 - 0.3]) bar(q, 0, [u, y(u), -v], [u, y(u) + 0.92, -v], 0.045, 'steel'); col.addWall(...at(W + 0.3, v), ...at(u1 - 0.3, v), 0.06); }
  }
  // small plates over the doors, a fire extinguisher, notices
  for (const [u, dark] of doors) if (!dark) batch.add('board', boardPicture('door', 0.46, 0.16).translate(u, FL + 2.36, 0.035), front.m);
  { const f = brush(batch, col, front.m); f.rod(0xb8231c, 0.085, 0.5, W - 4.1, FL + 0.75, 0.12, 10); f.rod(0x222222, 0.03, 0.1, W - 4.1, FL + 1.25, 0.12, 6); f.pic('notice', 0.4, 0.5, W - 8.4, FL + 1.55, 0.012); f.pic('notice', 0.4, 0.5, W - 23.6, FL + 1.55, 0.012); }
  for (const r of [A, B]) {
    const s = new THREE.Shape([[r.end, 0], [r.foot, 0], [r.foot, 0.03], [r.top, FL - 0.01], [r.end, FL - 0.01]].map(p => new THREE.Vector2(...p)));
    add('ramp', metricUV(new THREE.ExtrudeGeometry(s, { depth: r.v1 - r.v0, bevelEnabled: false }).translate(0, 0, -r.v1).toNonIndexed()));
    const c = (r.v0 + r.v1) / 2, h = (r.v1 - r.v0) / 2; col.addFloor(...at(r.foot, c), ...at(r.top, c), h, 0, FL); col.addFloor(...at(r.end, c), ...at(r.top, c), h, FL);
  }
  slab('ramp', A.end, A.end + 1.8, B.v1, A.v0, 0, FL - 0.01); col.addFloor(...at(A.end, -1.8), ...at(A.end + 1.8, -1.8), 0.31, FL);
  // rail by the head of the ramps
  for (const u of [W - 18.6, W - 16.4]) slab('steel', u - 0.025, u + 0.025, 0.25, 0.3, FL, FL + 0.9); for (const y of [0.45, 0.9]) slab('steel', W - 18.6, W - 16.4, 0.25, 0.3, FL + y - 0.04, FL + y); col.addWall(...at(W - 18.6, 0.27), ...at(W - 16.4, 0.27), 0.06);

  const mid = VD / 2; col.addFloor(...at(-0.05, mid), ...at(W, mid), VD / 2 + 0.03, FL);
  const rise = (u0, u1, run) => col.addFloor(...at((u0 + u1) / 2, -run), ...at((u0 + u1) / 2, -0.03), (u1 - u0) / 2, 0, FL);
  rise(S, W + 0.36, 0.72); rise(0, A.end, 0.3); rise(A.foot, S, 0.3); // elsewhere it is one high step up
  col.addFloor(...at(W + 0.72, mid - 0.2), ...at(W, mid - 0.2), VD / 2 + 0.2, 0, FL); col.addFloor(...at(-0.3, mid), ...at(-0.03, mid), VD / 2, 0, FL);
  for (const [a, b] of [[at(0, VD), at(W, VD)], [at(W, VD), at(W, DE)], [at(W, DE), at(0, DW)], [at(0, DW), at(0, VD)]]) { const f = edge(a, b), k = 0.13; col.addWall(a[0] - f.nx * k, a[1] - f.ny * k, b[0] - f.nx * k, b[1] - f.ny * k, k); }
  // bicycles stay off the veranda
  const line = [[-0.1, VD], [-0.1, -0.1], [A.end, -0.1], [A.end, B.v0], [B.foot, B.v0], [A.foot, A.v0], [A.foot, -0.1], [S, -0.72], [W + 0.72, -0.72], [W + 0.72, VD]].map(p => at(...p));
  for (let i = 0; i < line.length - 1; i++) col.addWall(...line[i], ...line[i + 1], 0.1, 1);
  return [{ poly: [at(0, VD), at(W, VD), at(W, DE), at(0, DW)], h: TOP }, { poly: [at(-0.1, -0.1), at(W + 0.1, -0.1)], h: EDGE[1], from: EDGE[0] }, { room: [at(0, 0), at(W, 0), at(W, VD), at(0, VD)], top: EDGE[0] - 0.05 }];
}

// ---------------------------------------------------------------- between the workshop and the building
export function buildNorth(data, batch, col) {
  const poly = id => ccw(data.buildings.find(b => b.id === id).poly), ws = poly('b511464670');
  for (const id of ['b511464670', 'b511464671', 'b511464672']) roofVents(poly(id), batch);
  prayerRoom(ws, batch, col);
  for (const [x, y, k] of data.bananas) banana(x, y, k, batch, col);
  // name board by the steps
  const { x, y, rot } = data.acad3Sign, m = new THREE.Matrix4().makeRotationY(rot).setPosition(x, 0, -y);
  put(batch, 'plainWhite', m, 1.9, 1.05, 0.05, 0, 1.15, 0); batch.add('acad3Sign', new THREE.PlaneGeometry(1.84, 0.99).translate(0, 1.15, 0.03), m);
  for (const s of [-0.85, 0.85]) put(batch, 'metal', m, 0.06, 1.6, 0.06, s, 0.8, -0.05); const p = new THREE.Vector3(-0.85, 0, 0).applyMatrix4(m), q = new THREE.Vector3(0.85, 0, 0).applyMatrix4(m); col.addWall(p.x, -p.z, q.x, -q.z, 0.08);
  for (const o of data.outside) if (o.flats) flats(o, batch);
}
// A line of raised concrete hoods along the middle of the workshop roofs lets light and air in.
function roofVents([sw, se, ne, nw], batch) {
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], a = mid(sw, nw), b = mid(se, ne), L = Math.hypot(b[0] - a[0], b[1] - a[1]), m = edgeMatrix(...a, ...b), n = Math.floor((L - 5) / 2.9);
  for (let i = 0; i < n; i++) { if (i % 9 === 8) continue; const x = 2.5 + (i + 0.5) * (L - 5) / n; put(batch, 'dark', m, 1.3, 0.35, 1.1, x, 4.52, 0); put(batch, 'agedRoof', m, 1.7, 0.16, 1.5, x, 4.78, 0); }
}
// The Female Prayer Room against the east end of the North Workshop: cream walls between brick piers under a sloping red
// tin roof, a green sign on two sides.
function prayerRoom([, se, ne], batch, col) {
  const m = edgeMatrix(...se, ...ne), L = Math.hypot(ne[0] - se[0], ne[1] - se[1]), x1 = L - 0.2, x0 = x1 - 5.4, D = 4.3, H = 2.55, H0 = 3.05, c = (x0 + x1) / 2; // x northwards, z eastwards
  const at = (x, z) => { const p = new THREE.Vector3(x, 0, z).applyMatrix4(m); return [p.x, -p.z]; }, side = (x, t) => batch.add('acadWall', plate([[0, 0], [D, 0], [D, H], [0, H0]].map(([z, y]) => [-z, y]), x, t), m);
  side(x0, 0.2); side(x1 - 0.2, 0.2); put(batch, 'acadWall', m, x1 - x0, H, 0.2, c, H / 2, D - 0.1); put(batch, 'dark', m, x1 - x0 + 0.02, 0.22, 0.22, c, 0.11, D - 0.1);
  for (const x of [x0 + 0.15, x0 + 1.75, x1 - 0.15]) put(batch, 'brick', m, 0.36, H + 0.05, 0.36, x, (H + 0.05) / 2, D - 0.08); for (const z of [0.2, 2.2]) put(batch, 'brick', m, 0.36, H0 - z * 0.1, 0.34, x0 + 0.08, (H0 - z * 0.1) / 2, z);
  batch.add('crimson', box(x1 - x0 + 0.7, 0.05, D + 0.75).rotateX(Math.atan2(H0 - H, D)).translate(c, (H0 + H) / 2 + 0.14, D / 2 + 0.2), m); put(batch, 'woodDark', m, x1 - x0 + 0.6, 0.12, 0.08, c, H + 0.02, D + 0.4);
  // the way in, on the south side near the workshop
  put(batch, 'dark', m, 0.05, 2.0, 0.95, x0 - 0.01, 1.05, 1.25); put(batch, 'woodDark', m, 0.07, 2.08, 0.07, x0 - 0.02, 1.05, 0.75); put(batch, 'woodDark', m, 0.07, 2.08, 0.07, x0 - 0.02, 1.05, 1.75);
  batch.add('board', boardPicture('prayer', 1.5).rotateY(-Math.PI / 2).translate(x0 - 0.04, 2.36, 1.3), m); batch.add('board', boardPicture('prayer', 1.7).translate((x0 + 1.75 + x1) / 2, 1.75, D + 0.02), m);
  for (const [a, b] of [[[x0 + 0.1, 0], [x0 + 0.1, D - 0.1]], [[x0 + 0.1, D - 0.1], [x1 - 0.1, D - 0.1]], [[x1 - 0.1, D - 0.1], [x1 - 0.1, 0]]]) col.addWall(...at(...a), ...at(...b), 0.18);
}
// Banana plant: a few soft stems and wide arching leaves.
function banana(x, y, k, batch, col) {
  const spin = x * 3.7 + y, m = new THREE.Matrix4().makeRotationY(spin).scale(new THREE.Vector3(k, k, k)).setPosition(x, 0, -y);
  for (const [sx, sz, h, n] of [[0, 0, 2.5, 8], [0.55, 0.3, 1.7, 6]]) {
    batch.add('bananaStem', cylinder(0.13, h, 8, true, 0.07).translate(sx, 0, sz), m);
    for (let i = 0; i < n; i++) batch.add('bananaLeaf', leaf(2.2 + (i * 0.37) % 0.6, 0.62, 0.5 + (i * 0.53) % 0.75).rotateY(i * 2.399 + sx).translate(sx, h - 0.1, sz), m);
  }
  if (col) col.addCircle(x, y, 0.3 * k);
}
function leaf(L, w, up) { // grows out along +x, up at first and then over, a shallow V in section
  const S = 7, P = []; for (let j = 0; j <= S; j++) { const t = j / S, a = up * 1.25 - t * 1.7, q = P[j - 1], s = L / S, c = q ? [q[0] + Math.cos(a) * s, q[1] + Math.sin(a) * s] : [0, 0], b = w / 2 * Math.sin(Math.PI * Math.min(1, 0.06 + t * 0.94)) ** 0.6; P.push([...c, b]); }
  const pos = []; for (let j = 0; j < S; j++) { const [a, b] = [P[j], P[j + 1]]; for (const s of [-1, 1]) { const A = [a[0], a[1], 0], B = [b[0], b[1], 0], C = [b[0], b[1] + b[2] * 0.3, s * b[2]], D = [a[0], a[1] + a[2] * 0.3, s * a[2]]; pos.push(...(s > 0 ? [A, D, C, A, C, B] : [A, B, C, A, C, D]).flat()); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return metricUV(g);
}

// ---------------------------------------------------------------- flats behind the wall
// White plastered blocks of six floors, stepped in plan: wide and narrow windows, deep balconies in the recesses, stair
// heads and black water tanks on the roof. `old`: bare weathered cement.
function flats(o, batch) {
  const poly = ccw(o.poly), F = 3.2, H = o.floors * F, wallMat = o.old ? 'render' : 'flatWall', shape = shapeFromRing(poly);
  batch.add('agedRoof', flatGeometry([shape], H));
  poly.forEach((p, i) => {
    const e = edge(p, poly[(i + 1) % poly.length]), n = Math.max(1, Math.round(e.L / 2.9)), s = e.L / n, m = e.m;
    put(batch, wallMat, m, e.L, H + 0.9, 0.2, e.L / 2, (H + 0.9) / 2, -0.1);
    if (e.side === 'n') return; // never seen from the campus
    for (let k = 0; k < n; k++) for (let f = 0; f < o.floors; f++) {
      const x = (k + 0.5) * s, y = f * F, kind = e.L < 2.4 ? 1 : (k * 2 + i + Math.floor(e.L)) % 3, pane = (w, h, yy, z = 0.012) => put(batch, 'glassDim', m, w, h, 0.02, x, y + yy, z);
      if (e.L < 1.2) continue;
      if (kind === 0) { pane(1.35, 1.35, 1.65); put(batch, 'steel', m, 0.05, 1.35, 0.03, x, y + 1.65, 0.02); put(batch, wallMat, m, 1.6, 0.07, 0.35, x, y + 2.42, 0.17); }
      else if (kind === 1) { pane(0.55, 0.8, 1.95); put(batch, wallMat, m, 0.75, 0.06, 0.28, x, y + 2.42, 0.14); }
      else { // balcony: a dark opening behind a low wall and rail
        const w = Math.min(2.3, s - 0.5); pane(w, 2.1, 1.5); put(batch, wallMat, m, w + 0.2, 0.12, 0.75, x, y + 0.42, 0.36); put(batch, 'metal', m, w + 0.1, 0.04, 0.04, x, y + 1.35, 0.7);
        for (const q of [-1, 0, 1]) put(batch, 'metal', m, 0.04, 0.9, 0.04, x + q * w / 2, y + 0.92, 0.7); put(batch, 'metal', m, w + 0.1, 0.03, 0.03, x, y + 0.92, 0.7);
      }
    }
  });
  for (const [x, y, w, d] of o.heads) { // stair heads with a pair of tanks
    const m = new THREE.Matrix4().makeRotationY(o.rot).setPosition(x, H, -y); put(batch, wallMat, m, w, 3.0, d, 0, 1.5, 0); put(batch, 'agedRoof', m, w + 0.3, 0.14, d + 0.3, 0, 3.05, 0);
    for (const s of [-1, 1]) batch.add('dark', cylinder(0.68, 1.5, 14, false).translate(s * w * 0.24, 3.12, 0), m);
  }
}
