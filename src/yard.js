// The working side of the campus and what lies round it, after the January 2026 video tour: car sheds with the IUT buses
// and staff cars, signs and the solar park at the workshops, the building site of the new hall, the garden at the main
// gate, the fence of the courts, and the National University beyond the north wall.
import * as THREE from 'three';
import { box, cylinder, edgeMatrix, metricUV } from './kit.js';
import { flatGeometry, shapeFromRing, ccw } from './util.js';
import { addBump } from './bumps.js';
import { vehicle, paint } from './vehicles.js';

const toM = (x, y, rot = 0) => new THREE.Matrix4().makeRotationY(rot).setPosition(x, 0, -y);
const put = (batch, mat, m, w, h, d, x, y, z) => batch.add(mat, box(w, h, d).translate(x, y, z), m);
const tone = (batch, hex, m, w, h, d, x, y, z) => batch.add('paint', paint(box(w, h, d).translate(x, y, z), hex), m);
const at = (m, x, z) => { const p = new THREE.Vector3(x, 0, z).applyMatrix4(m); return [p.x, -p.z]; };
const picture = (batch, mat, m, w, h, x, y, z) => batch.add(mat, new THREE.PlaneGeometry(w, h).translate(x, y, z), m);
const span = (a, b) => [Math.hypot(b[0] - a[0], b[1] - a[1]), Math.atan2(b[1] - a[1], b[0] - a[0])];
const mid = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const WHITE = 0xeceeed, CARS = [0xeceeed, 0xf2f2f0, 0xb9bdc0, 0x16181a, 0xe9ebec, 0x8d9296, 0x202327, 0xdfe2e3, 0x7a1f22, 0x2b3950], UP = Math.PI / 2;

export function buildYard(data, batch, col) {
  for (const p of data.litter) batch.add('litter', flatGeometry([shapeFromRing(ccw(p))], 0.012));
  busShed(data.buildings.find(b => b.kind === 'carport').poly, batch, col);
  staffPark(data.staffPark, batch, col);
  workshops(data.buildings.find(b => b.id === 'b511464671').poly, batch, col);
  site(data.site, batch, col);
  gateGarden(batch, col);
  courtFence(data.courts.find(c => c.kind === 'basket').slab, batch, col);
  nationalUniversity(batch);
  highway(data.roads, batch, col);
  // the big bus by the sub-station, and cars under the trees on the west side
  vehicle(batch, col, 'bus', -66.5, 41.2, 0.064 + Math.PI, 0xf0f2f0);
  for (const [x, y, a, k, c] of [[-127.5, 41, 1.5, 'sedan', 0x16181a], [-128, 34.5, 1.7, 'sedan', WHITE], [-128.5, 9, 1.6, 'suv', 0x202327], [-129.3, -12, 1.45, 'sedan', 0xb9bdc0], [-137, 30, 0.4, 'van', WHITE]]) vehicle(batch, col, k, x, y, a, c);
  blueFence([[-163, 66], [-163.5, 20], [-166, -20]], batch, col);
}

// ---------------------------------------------------------------- car sheds
// A flat roof on steel posts with a ribbed fascia all round. Local x runs along it, z across.
function shed(batch, col, m, L, D, { H = 3.1, fascia, under, white }) {
  put(batch, under, m, L, 0.05, D, 0, H, 0); put(batch, fascia, m, L + 0.1, 0.06, D + 0.1, 0, H + 0.62, 0);
  for (const s of [-1, 1]) { put(batch, fascia, m, L + 0.1, 0.66, 0.05, 0, H + 0.32, s * D / 2); put(batch, fascia, m, 0.05, 0.66, D, s * L / 2, H + 0.32, 0); }
  const n = Math.round(L / 4.6), w = D / 6;
  for (let i = 0; i <= n; i++) {
    const x = -L / 2 + 0.25 + i * (L - 0.5) / n;
    put(batch, 'metal', m, 0.07, 0.07, D, x, H - 0.05, 0); put(batch, 'metal', m, 0.05, 0.05, D, x, H - 0.42, 0); // truss
    for (let k = 0; k < 6; k++) batch.add('metal', box(0.03, 0.03, Math.hypot(w, 0.36)).rotateX((k % 2 ? 1 : -1) * Math.atan2(0.36, w)).translate(x, H - 0.24, -D / 2 + (k + 0.5) * w), m);
    for (const s of [-1, 1]) {
      const z = s * (D / 2 - 0.25); batch.add('pole', cylinder(0.075, H, 8).translate(x, 0, z), m); col.addCircle(...at(m, x, z), 0.13);
      if (white) batch.add('lines', cylinder(0.082, 1.0, 8).translate(x, 0, z), m);
    }
  }
  for (const s of [-0.5, 0, 0.5]) put(batch, 'metal', m, L, 0.05, 0.05, 0, H - 0.06, s * (D - 0.6));
}
function busShed(poly, batch, col) {
  const [sw, se, ne, nw] = ccw(poly), [L] = span(sw, se), D = 4.9;
  batch.add('pavers', flatGeometry([shapeFromRing([mid(sw, se, -0.12), se, ne, mid(nw, ne, -0.09)])], 0.03));
  const row = t => { const a = mid(sw, nw, t), b = mid(se, ne, t), r = span(a, b)[1]; return [toM((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, r), r]; };
  const opt = { fascia: 'redRib', under: 'yellowRib', white: true }, [south, a0] = row(0.19), [north, a1] = row(0.81);
  shed(batch, col, south, L, D, opt); shed(batch, col, north, L, D, opt);
  const park = (m, a, list) => { for (const [k, x, turn, c] of list) vehicle(batch, col, k, ...at(m, x, 0), a + turn, c); };
  park(south, a0, [['minibus', -9.3, Math.PI, 0xf1f1ec], ['suv', -3.4, UP, 0x202327], ['sedan', -0.8, UP, WHITE], ['sedan', 1.7, UP, 0xb9bdc0], ['van', 4.4, UP, WHITE], ['van', 7.0, UP, WHITE], ['sedan', 9.7, UP, 0x16181a]]);
  park(north, a1, [['minibus', -9.0, 0, 0xf1f1ec], ['van', -3.3, UP, 0xf1f1ec], ['van', -0.8, UP, WHITE], ['sedan', 1.7, -UP, 0xb9bdc0], ['minibus', 7.2, 0, 0xe9e6da]]);
  // green name board across the lane at the west end
  const g = south.clone().multiply(new THREE.Matrix4().makeRotationY(-UP).setPosition(-L / 2 - 0.1, 0, -D / 2 - 1.7));
  put(batch, 'metal', g, 4.4, 0.85, 0.06, 0, 3.5, 0); picture(batch, 'parkSign', g, 4.3, 0.76, 0, 3.5, 0.035);
}
function staffPark({ row: [a, b], depth }, batch, col) { // one covered row beside Academic Building-1
  const [L, r] = span(a, b), m = toM((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, r);
  shed(batch, col, m, L, depth, { H: 2.7, fascia: 'rustRib', under: 'sheet', white: false });
  for (let i = 0; i < Math.floor((L - 1) / 2.75); i++) {
    const q = (i * 7) % 11; if (q === 3) continue; // an empty place here and there
    vehicle(batch, col, q % 4 === 1 ? 'suv' : 'sedan', ...at(m, -L / 2 + 1.7 + i * 2.75, 0), r + UP * (q % 5 ? 1 : -1), CARS[(i * 3) % CARS.length]);
  }
}

// ---------------------------------------------------------------- workshops
function workshops(poly, batch, col) {
  const [sw, se, ne] = ccw(poly), S = edgeMatrix(...sw, ...se), E = edgeMatrix(...se, ...ne); // S: x from the west end, +z outwards (south)
  put(batch, 'metal', E, 3.5, 0.62, 0.04, 6.2, 2.75, 0.03); picture(batch, 'middleSign', E, 3.4, 0.54, 6.2, 2.75, 0.055);
  for (const x of [2.6, 4.2, 9.4]) batch.add('hedge', new THREE.SphereGeometry(0.42, 9, 7).scale(0.8, 1.2, 0.8).translate(x, 0.45, 0.9), E);
  for (let i = 0; i < 3; i++) { const x = 6.4 + i * 0.6; tone(batch, 0xb9695a, E, 0.5, 0.06, 0.45, x, 0.45, 0.8); tone(batch, 0xb9695a, E, 0.5, 0.42, 0.05, x, 0.7, 0.58); tone(batch, 0x555555, E, 0.06, 0.45, 0.06, x, 0.22, 0.75); }
  // ramps up to the green doors, with striped plates at the road
  for (const x of [10.1, 30.2, 50.4, 70.5]) {
    batch.add('pavers', new THREE.PlaneGeometry(3.4, 3.6).rotateX(-UP).translate(x, 0.035, 1.8), S);
    for (let i = 0; i < 6; i++) tone(batch, i % 2 ? 0xe9e2c8 : 0xc79b2a, S, 0.55, 0.05, 0.9, x - 1.4 + i * 0.56, 0.05, 4.0);
    addBump(at(S, x - 1.67, 4.0), at(S, x + 1.67, 4.0), 0.45);
    for (const s of [-1, 1]) {
      const d = x + s * 1.42; put(batch, 'greenDoor', S, 0.06, 3.0, 1.45, d, 1.55, 0.75); for (const y of [0.5, 1.5, 2.5]) put(batch, 'greenDoor', S, 0.1, 0.08, 1.4, d, y, 0.75);
      col.addWall(...at(S, d, 0.05), ...at(S, d, 1.4), 0.07);
    }
  }
  // MPE solar park: panels on blue stands, a small water tank, orange railings
  const panel = (x, z, w, d, h) => {
    batch.add('solar', metricUV(new THREE.BoxGeometry(w, 0.05, d).toNonIndexed()).rotateX(0.42).translate(x, h, z), S);
    for (const a of [-1, 1]) for (const b of [-1, 1]) { const top = h - b * 0.2 * d; tone(batch, 0x2a5f8f, S, 0.06, top, 0.06, x + a * (w / 2 - 0.3), top / 2, z + b * (d / 2 - 0.25)); }
  };
  panel(37.0, 1.9, 4.2, 2.1, 1.25); panel(41.6, 1.9, 4.2, 2.1, 1.25); panel(45.6, 1.4, 2.0, 1.0, 1.3);
  put(batch, 'brick', S, 1.9, 0.5, 1.0, 45.6, 0.25, 2.6); tone(batch, 0x2f9bc4, S, 1.7, 0.04, 0.85, 45.6, 0.51, 2.6);
  put(batch, 'metal', S, 2.8, 0.44, 0.04, 40, 2.05, 0.4); picture(batch, 'solarSign', S, 2.7, 0.38, 40, 2.05, 0.425);
  for (const [x0, x1] of [[33.5, 48.2], [13, 27.8]]) {
    const n = Math.round((x1 - x0) / 1.9); for (let i = 0; i <= n; i++) tone(batch, 0xc4502a, S, 0.05, 1.0, 0.05, x0 + (x1 - x0) * i / n, 0.5, 3.5);
    for (const y of [0.35, 0.98]) tone(batch, 0xc4502a, S, x1 - x0, 0.045, 0.045, (x0 + x1) / 2, y, 3.5); col.addWall(...at(S, x0, 3.5), ...at(S, x1, 3.5), 0.08);
  }
  // a curved mirror trough beside it, and air conditioners standing by the wall
  batch.add('mirror', new THREE.CylinderGeometry(0.85, 0.85, 3.4, 14, 1, true, 0, Math.PI).rotateZ(UP).rotateX(-0.9).translate(25, 1.05, 1.9), S); for (const s of [-1.5, 1.5]) tone(batch, 0x2a5f8f, S, 0.07, 1.0, 0.07, 25 + s, 0.5, 1.9);
  for (const x of [54, 24, 62]) { put(batch, 'cream', S, 0.85, 0.62, 0.3, x, 0.5, 0.62); batch.add('dark', new THREE.CircleGeometry(0.22, 16).translate(x - 0.12, 0.5, 0.775), S); }
}

// ---------------------------------------------------------------- the new hall's building site
function site(ring, batch, col) {
  batch.add('earth', flatGeometry([shapeFromRing(ccw(ring))], 0.018));
  const m = toM(-141, 98, 0.12), blue = 0x24477f, rust = 0xa85a24, steel = 0x3a4046;
  // hydraulic pile driver: long black beams, a blue frame, stacked steel weights and a crane arm
  for (const z of [-2.6, 2.6]) put(batch, 'dark', m, 17, 0.55, 0.9, 0, 0.35, z);
  for (const x of [-6, 0, 6]) tone(batch, steel, m, 1.0, 0.35, 6.6, x, 0.8, 0);
  tone(batch, blue, m, 13, 0.7, 4.6, 0, 1.35, 0); tone(batch, blue, m, 2.4, 2.4, 2.4, -7.2, 2.5, 1.2); batch.add('carGlass', box(0.05, 1.2, 1.7).translate(-8.43, 2.9, 1.2), m);
  for (let i = 0; i < 6; i++) for (const z of [-1.35, 1.35]) for (let k = 0; k < (i < 5 ? 2 : 1); k++) tone(batch, k ? 0xb4652a : rust, m, 1.55, 1.25, 2.3, -3.6 + i * 1.62, 2.35 + k * 1.3, z);
  for (const x of [-4.6, -2.4]) for (const z of [-0.7, 0.7]) tone(batch, 0xc98a2b, m, 0.34, 7.2, 0.34, x, 5.2, z);
  tone(batch, 0x2f6f86, m, 5.5, 0.08, 4.4, 2.2, 4.95, 0); for (const x of [-6.2, 6.2]) for (const z of [-2.4, 2.4]) batch.add('steel', cylinder(0.16, 2.6, 10).translate(x, 0.4, z), m);
  batch.add('paint', paint(box(17, 0.62, 0.5).rotateZ(-0.66).translate(-13.6, 8.2, 1.2), blue), m); put(batch, 'metal', m, 0.04, 6.5, 0.04, -20.2, 10.1, 1.2);
  col.addWall(...at(m, -6, 0), ...at(m, 6, 0), 3.0);
  // yellow container, brick stacks, rubble, a red sheet over cement
  const c = toM(-131.5, 122.5, 0.1); tone(batch, 0xd49a1c, c, 6.1, 2.5, 2.4, 0, 1.3, 0); for (let i = 0; i < 20; i++) tone(batch, 0xb9851a, c, 0.08, 2.3, 0.04, -2.85 + i * 0.3, 1.3, 1.22);
  col.addWall(...at(c, -1.9, 0), ...at(c, 1.9, 0), 1.25);
  for (const [x, y, r] of [[-127.5, 84.5, 0.3], [-129.8, 87, 1.2], [-150, 118, 0.7]]) { const b = toM(x, y, r); put(batch, 'brick', b, 2.6, 1.15, 1.3, 0, 0.57, 0); col.addWall(...at(b, -0.6, 0), ...at(b, 0.6, 0), 0.7, 0, 1.145); }
  [[-136, 82.5, 1.9, 0x8b857b], [-146, 84, 2.4, 0x9a948a], [-133, 116, 2.2, 0x8a4a38], [-158, 108, 2.6, 0x8b857b]].forEach(([x, y, r, hex], i) => heap(batch, col, x, y, r, r * 0.55, hex, i));
  heap(batch, col, -138.5, 87.5, 1.5, 1.7, 0xc0241f, 9);
  // the old whitewashed store by the end of the middle workshop, with a tin roof
  const r = toM(-114.85, 82, 0.055 + UP); batch.add('render', box(5.6, 2.3, 2.3).translate(0, 1.15, 0), r); batch.add('sheet', box(6.2, 0.06, 2.9).rotateX(0.1).translate(0, 2.5, 0), r);
  tone(batch, 0x7c2f2a, r, 0.8, 0.8, 0.05, 0.6, 1.4, -1.17); put(batch, 'dark', r, 1.0, 1.9, 0.05, -1.7, 0.95, -1.17); col.addWall(...at(r, -1.7, 0), ...at(r, 1.7, 0), 1.2);
}
function heap(batch, col, x, y, r, h, hex, seed) { // an uneven cone
  const g = new THREE.ConeGeometry(r, h, 11, 3).toNonIndexed(), p = g.attributes.position;
  for (let k = 0; k < p.count; k++) { const n = 1 + Math.sin(p.getX(k) * 9 + p.getZ(k) * 7 + seed) * 0.16; p.setXYZ(k, p.getX(k) * n, p.getY(k) * n, p.getZ(k) * (2 - n)); }
  g.computeVertexNormals(); batch.add('paint', paint(g.translate(0, h / 2, 0), hex), toM(x, y)); col.addCircle(x, y, r * 0.8);
}
function blueFence(pts, batch, col) { // tin sheets, and the white site office behind the trees
  for (let i = 0; i < pts.length - 1; i++) { const [a, b] = [pts[i], pts[i + 1]], [L] = span(a, b); put(batch, 'blueRib', edgeMatrix(...a, ...b), L, 1.9, 0.05, L / 2, 0.95, 0); col.addWall(...a, ...b, 0.12); }
  const o = toM(-157, 44, 0.1); tone(batch, 0xe8ecef, o, 5.4, 2.4, 2.6, 0, 1.25, 0); tone(batch, 0x2b62a8, o, 5.8, 0.12, 3.0, 0, 2.52, 0);
  for (const x of [-1.5, 1.4]) put(batch, 'glass', o, 1.1, 0.8, 0.05, x, 1.5, 1.31); put(batch, 'glassDim', o, 0.85, 1.95, 0.05, 0, 1.0, 1.31); col.addWall(...at(o, -1.5, 0), ...at(o, 1.5, 0), 1.3);
}

// ---------------------------------------------------------------- main gate garden and court fence
function gateGarden(batch, col) { // red and white posts with a white rope along the path from the gate
  const line = [[258.8, -65.2], [254.6, -68.2], [249.8, -73.9], [246.0, -82.4], [244.2, -87.6]], tops = [];
  for (let i = 0; i < line.length - 1; i++) { const n = Math.max(1, Math.round(span(line[i], line[i + 1])[0] / 2.6)); for (let k = 0; k < n; k++) tops.push(mid(line[i], line[i + 1], k / n)); }
  tops.push(line.at(-1));
  tops.forEach(([x, y], i) => {
    const m = toM(x, y); for (let k = 0; k < 4; k++) batch.add('paint', paint(cylinder(0.055, 0.24, 10, k < 3).translate(0, k * 0.24, 0), k % 2 ? 0xb8251f : 0xf1efe8), m);
    col.addCircle(x, y, 0.08); if (!i) return;
    const [L] = span(tops[i - 1], [x, y]), e = edgeMatrix(...tops[i - 1], x, y); for (const [s, h] of [[0.25, -1], [0.75, 1]]) batch.add('lines', box(L / 2, 0.018, 0.018).rotateZ(h * 0.07).translate(L * s, 0.76, 0), e);
  });
}
function courtFence([, , se, sw], batch, col) { // wire on steel posts along the south side; the west side lies open to the field
  const H = 4.2, off = 1.0;
  const run = (a, b, holes = []) => {
    const [L] = span(a, b), m = edgeMatrix(...a, ...b), n = Math.round(L / 3.2); let x = 0;
    for (let i = 0; i <= n; i++) batch.add('pole', cylinder(0.05, H, 8).translate(i * L / n, 0, 0), m);
    for (const h of [...holes, [L, L]]) {
      const w = h[0] - x; if (w > 0.1) { batch.add('chain', metricUV(new THREE.PlaneGeometry(w, H).toNonIndexed().translate(x + w / 2, H / 2, 0)), m); col.addWall(...at(m, x, 0), ...at(m, h[0], 0), 0.08); }
      x = h[1];
    }
    for (const y of [H, 0.1]) put(batch, 'pole', m, L, 0.05, 0.05, L / 2, y, 0);
  };
  run([sw[0] - off, sw[1] - off], [se[0], se[1] - off]);
}

// ---------------------------------------------------------------- outside the walls
// The National University: a long white block of ten floors with red panels and an open staircase in the middle.
function nationalUniversity(batch) {
  const m = toM(-124, 172, 0.115), H = 34;
  for (const [x, w] of [[-19, 30], [17.5, 28]]) {
    put(batch, 'plainWhite', m, w, H, 13, x, H / 2, 0); put(batch, 'glassDim', m, w - 1, 2.6, 13.1, x, 1.7, 0);
    for (const s of [-1, 1]) { const g = new THREE.PlaneGeometry(w - 0.8, H - 3.4), uv = g.attributes.uv, n = Math.round(w / 3.4); for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * n, uv.getY(i) * 9); batch.add('nuFacade', g.rotateY(s < 0 ? Math.PI : 0).translate(x, H / 2 + 1.3, s * 6.53), m); }
  }
  put(batch, 'plainWhite', m, 7.5, H + 2, 10, -0.3, H / 2 + 1, -0.5);
  for (let f = 1; f < 10; f++) for (const s of [-1, 1]) put(batch, 'dark', m, 5.4, 1.5, 0.1, -0.3, f * 3.6 + 1.6, s * 5 - 0.5);
}
// A few vehicles and power poles along the highway, seen through the gate.
function highway(roads, batch, col) {
  const pts = roads[0].pts, i0 = pts.findIndex((p, i) => pts[i + 1] && p[1] < -54.8 && pts[i + 1][1] > -54.8), a = pts[i0], [, r] = span(a, pts[i0 + 1]), ux = Math.cos(r), uy = Math.sin(r);
  const on = (s, o) => [a[0] + ux * s + uy * o, a[1] + uy * s - ux * o]; // s along the road northwards, o to the east
  for (const [k, s, o, c] of [['cng', 9, 1.6, 0x1f6b3d], ['cng', 24, -1.0, 0x1f6b3d], ['sedan', -16, 1.4, WHITE], ['bus', 62, 1.2, 0xe8e6da]]) vehicle(batch, col, k, ...on(s, o), r, c);
  for (const [k, s, o, c] of [['bus', -4, 18.5, 0xf0eee4], ['van', 14, 19, WHITE], ['cng', 28, 18, 0x1f6b3d], ['sedan', 44, 19, 0x8d9296]]) vehicle(batch, col, k, ...on(s, o), r + Math.PI, c);
  for (let i = -2; i < 4; i++) { // concrete power poles with three wires
    const [x, y] = on(i * 34 + 6, 25), m = toM(x, y, r), sag = t => 9 - 3.2 * t * (1 - t);
    put(batch, 'concrete', m, 0.26, 9.5, 0.26, 0, 4.75, 0); put(batch, 'dark', m, 0.1, 0.1, 2.2, 0, 8.9, 0);
    for (const z of [-0.95, 0, 0.95]) for (let k = 0; k < 4; k++) { const h0 = sag(k / 4), h1 = sag((k + 1) / 4); batch.add('dark', box(8.55, 0.025, 0.025).rotateZ(Math.atan2(h1 - h0, 8.5)).translate((k + 0.5) * 8.5, (h0 + h1) / 2, z), m); }
  }
}
