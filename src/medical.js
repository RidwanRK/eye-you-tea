// The Medical Centre in the north-west corner of the campus, with the laundry in its left (south) end behind a door of its
// own. The front follows a photograph taken from the brick road (bay widths, heights and the depth of the forecourt worked
// out from its perspective); the inside of the laundry follows a 2025 student film. The look of the laundry's door is a guess.
import * as THREE from 'three';
import { box, cylinder, metricUV } from './kit.js';
import { edge, put, wall, coping } from './buildings.js';
import { ccw, flatGeometry, shapeFromRing } from './util.js';
import { paint } from './vehicles.js';
import { Bike } from './bike.js';

const rect = (x, y, w, h) => ({ x, y, w, h, type: 'rect' });

// Drawing in the space of a front wall: x along it from the left, y up, z outwards.
function face(e, { batch, col }) {
  const at = (x, z) => [e.ax + (e.bx - e.ax) * x / e.L + e.nx * z, e.ay + (e.by - e.ay) * x / e.L + e.ny * z];
  const slab = (mat, x0, x1, y0, y1, z0, z1) => put(batch, mat, e.m, x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const tone = (hex, x0, x1, y0, y1, z0, z1, mat = 'paint') => batch.add(mat, paint(box(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), hex), e.m);
  return {
    at, slab, tone, ring: pts => pts.map(p => at(...p)),
    picture: (mat, w, h, x, y, z) => batch.add(mat, new THREE.PlaneGeometry(w, h).translate(x, y, z), e.m),
    grille: (w, h, x, y, z) => batch.add('foldGate', metricUV(new THREE.PlaneGeometry(w, h).toNonIndexed().translate(x, y, z)), e.m),
    stop: (x0, z0, x1, z1, r = 0.12, bike = 0) => col.addWall(...at(x0, z0), ...at(x1, z1), r, bike), m: () => e.m.clone(),
  };
}

// ---------------------------------------------------------------- the common wall
// Brick piers under a deep parapet. Between them, set back: a low wall, a wide window, a brick ledge and a strip window.
const PIER = 0.5, BACK = -0.45, SILL = 1.4, HEAD = 2.65, LEDGE = 2.9, STRIP = 3.55;
function bays(f, x0, n, p, top, door = -1) {
  const x1 = x0 + n * p, k = PIER / 2;
  for (let i = 0; i <= n; i++) { const c = Math.min(x1 - k, x0 + i * p); f.slab('brick', c - k, c + k, 0, STRIP, BACK - 0.3, 0); }
  f.slab('brick', x0 - k, x1, STRIP, top, BACK, 0); f.slab('concrete', x0, x1, STRIP - 0.03, STRIP, BACK - 0.3, -0.02); // pale underside
  for (let i = 0; i < n; i++) {
    if (i === door) continue;
    const a = x0 + i * p + k, b = Math.min(x1 - PIER, x0 + (i + 1) * p - k);
    f.slab('brick', a, b, 0, SILL - 0.08, BACK - 0.25, BACK); f.slab('band', a, b, SILL - 0.08, SILL, BACK - 0.25, BACK + 0.09);
    f.slab('brick', a, b, HEAD, LEDGE, BACK - 0.25, -0.07);
    for (const [y0, y1] of [[SILL, HEAD], [LEDGE, STRIP - 0.03]]) {
      f.slab('glass', a, b, y0, y1, BACK - 0.1, BACK - 0.08);
      for (const t of [0, 0.25, 0.5, 0.75, 1]) { const x = a + 0.03 + (b - a - 0.06) * t, w = t === 0.5 ? 0.04 : 0.025; f.slab('metal', x - w, x + w, y0, y1, BACK - 0.08, BACK - 0.04); }
      for (const y of [y0 + 0.025, y1 - 0.025]) f.slab('metal', a, b, y - 0.025, y + 0.025, BACK - 0.08, BACK - 0.04);
    }
  }
}
// a room open to the front at [d0, d1]: painted walls, tiled floor, white ceiling
function room(f, { x0, x1, z0, z1, floor, ceil, wallHex }) {
  f.tone(wallHex, x0 - 0.1, x0, floor, ceil, z0, z1, 'paintIn'); f.tone(wallHex, x1, x1 + 0.1, floor, ceil, z0, z1, 'paintIn'); f.tone(wallHex, x0, x1, floor, ceil, z0 - 0.1, z0, 'paintIn');
  f.slab('ceil', x0 - 0.1, x1 + 0.1, ceil, ceil + 0.1, z0 - 0.1, z1); f.slab('terrazzo', x0, x1, floor - 0.1, floor, z0, z1);
  f.stop(x0 - 0.1, z0, x0 - 0.1, z1); f.stop(x1 + 0.1, z0, x1 + 0.1, z1); f.stop(x0, z0 - 0.1, x1, z0 - 0.1);
}

// ---------------------------------------------------------------- Medical Centre
const LD0 = 1.15, LD1 = 2.2; // the laundry's door, in the recess at the left end
export function medical(poly, ctx) {
  const { batch, col } = ctx, [sw, se, ne, nw] = southWestFirst(poly), e = edge(se, ne), f = face(e, ctx), L = e.L, D = Math.hypot(se[0] - sw[0], se[1] - sw[1]);
  const { slab, tone, at, stop, picture, grille, ring } = f, TOP = 4.4, HIGH = 4.95, S = 5.35, N = 12, P = (L - S) / N;

  // ---- the raised south end: a blank wall set back under a strip window, with the small name plate
  slab('brick', 0, 0.9, 0, HIGH, -1.0, 0); slab('brick', S - 0.25, S + 0.25, 0, HIGH, -1.0, 0); slab('brick', 0.9, S - 0.25, 3.7, HIGH, -0.5, 0);
  slab('brick', 0.9, LD0, 0, 2.95, -1.2, -0.85); slab('brick', LD1, S - 0.25, 0, 2.95, -1.2, -0.85); slab('brick', LD0, LD1, 2.28, 2.95, -1.2, -0.85); slab('glassDim', 0.9, S - 0.25, 2.95, 3.7, -1.05, -1.0); slab('concrete', 0.9, S - 0.25, 3.67, 3.7, -1.0, -0.02);
  for (const x of [1.9, 2.95, 4.0]) slab('metal', x - 0.03, x + 0.03, 2.95, 3.67, -1.0, -0.96);
  slab('brick', LD1 + 0.1, S - 0.25, 0, 0.45, -0.3, -0.05); slab('band', LD1 + 0.1, S - 0.25, 0.45, 0.53, -0.32, -0.03);
  slab('greenDoor', 2.5, 3.56, 2.29, 2.51, -0.85, -0.83); picture('medPlate', 1.04, 0.2, 3.03, 2.4, -0.825);
  // behind it the higher roof runs on a little further north
  for (const [x0, x1, z0, z1] of [[0, S + 2.3, -1.5, -1.2], [S + 2, S + 2.3, -D, -1.5], [0, S + 2.3, -D, -D + 0.3], [0, 0.3, -D, -1]]) slab('brick', x0, x1, 3.5, HIGH, z0, z1);
  slab('roof', 0.1, S + 2.2, HIGH - 0.5, HIGH - 0.4, -D + 0.1, -0.1);
  for (const [x0, x1, z0, z1] of [[-0.02, S + 0.27, -0.3, 0.03], [0, S + 2.32, -1.5, -1.18]]) slab('band', x0, x1, HIGH, HIGH + 0.1, z0, z1);
  batch.add('paint', paint(cylinder(0.42, 1.25, 18, false).translate(1.1, HIGH - 0.4, -2.6), 0x4a2a20), e.m); // rusty drum on the roof

  // ---- the long part, and the other three sides
  bays(f, S, N, P, TOP, 1); slab('band', S + 0.27, L, TOP, TOP + 0.1, -0.45, 0.03);
  const s = edge(sw, se), n = edge(ne, nw), w = edge(nw, sw); // seen from outside, the west side starts at the north end
  wall(ctx, s, 4.9, []); wall(ctx, n, TOP, []); coping(batch, n, TOP);
  const back = Array.from({ length: 13 }, (_, i) => [rect((i + 0.5) * L / 13 - 1.2, 2.9, 2.4, 0.65), rect((i + 0.5) * L / 13 - 1.2, 1.4, 2.4, 1.2)]).flat(); wall(ctx, w, TOP, back); coping(batch, w, TOP);
  for (const o of back) for (const t of [0.33, 0.67]) put(batch, 'metal', w.m, 0.05, o.h, 0.04, o.x + o.w * t, o.y + o.h / 2, -0.27);
  slab('roof', S + 2, L - 0.1, 3.85, 3.95, -D + 0.1, -0.1);

  // ---- entrance: four tiled steps between brick cheeks, and a folding steel gate standing half open
  const d0 = S + P + PIER / 2, d1 = S + 2 * P - PIER / 2, mid = (d0 + d1) / 2, FL = 0.6, IN = -4.2, open = [mid - 0.5, mid + 0.65];
  for (let i = 0; i < 4; i++) { slab('stepTile', d0, d1, 0, FL - i * 0.15, i ? 0.05 + i * 0.3 : -0.6, 0.35 + i * 0.3); slab('acadTrim', d0, d1, FL - i * 0.15 - 0.025, FL - i * 0.15 - 0.012, 0.3, 0.354 + i * 0.3); }
  for (const x of [d0 - 0.45, d1]) { slab('brick', x, x + 0.45, 0, 0.8, 0, 1.2); slab('band', x - 0.02, x + 0.47, 0.8, 0.87, -0.02, 1.23); stop(x + 0.22, 0.1, x + 0.22, 1.0, 0.24); }
  for (const [a, b] of [[d0, open[0]], [open[1], d1]]) { grille(b - a, 2.3, (a + b) / 2, FL + 1.15, -0.12); slab('metal', (a === d0 ? b : a) - 0.03, (a === d0 ? b : a) + 0.03, FL, FL + 2.3, -0.15, -0.09); stop(a, -0.12, b, -0.12, 0.06); }
  grille(d1 - d0, 0.58, mid, 3.22, -0.12); slab('metal', d0, d1, 2.88, 2.95, -0.16, -0.08);
  for (const [x, y, h] of [[d0 + 0.2, 2.0, 0.28], [d0 + 0.75, 1.9, 0.38], [d1 - 0.62, 1.95, 0.28], [d1 - 0.35, 1.93, 0.3]]) slab('plainWhite', x - 0.1, x + 0.1, y - h / 2, y + h / 2, -0.11, -0.105); // notices
  room(f, { x0: d0 - 0.2, x1: d1 + 0.2, z0: IN, z1: BACK - 0.3, floor: FL, ceil: 3.45, wallHex: 0xb9d3c0 });
  tone(0xe9ebe6, mid - 1.0, mid - 0.05, FL, FL + 2.1, IN, IN + 0.05, 'paintIn'); tone(0x8d9a92, mid - 0.2, mid - 0.13, FL + 1.0, FL + 1.12, IN, IN + 0.09, 'paintIn'); // inner door
  for (const [x, c] of [[mid + 0.35, 0xf4f2ea], [mid + 0.75, 0xf4f2ea], [mid + 1.15, 0xe8d9a0]]) tone(c, x - 0.13, x + 0.13, FL + 1.35, FL + 1.75, IN, IN + 0.015, 'paintIn');
  tone(0x3f6f5a, d0 - 0.15, d0 + 0.27, FL + 0.4, FL + 0.46, IN + 0.6, IN + 2.6, 'paintIn'); for (const z of [IN + 0.7, IN + 2.45]) tone(0x4a4f50, d0 - 0.12, d0 + 0.22, FL, FL + 0.4, z, z + 0.05, 'paintIn'); stop(d0 + 0.05, IN + 0.7, d0 + 0.05, IN + 2.5, 0.2); // bench
  slab('tube', mid - 0.6, mid + 0.6, 3.38, 3.43, -2.3, -2.25);
  slab('greenDoor', mid - 1.47, mid + 1.47, 3.56, 4.3, 0, 0.05); picture('medSign', 2.9, 0.7, mid, 3.93, 0.056);
  slab('cream', mid - 1.8, mid - 1.55, 4.0, 4.2, 0.05, 0.17); slab('dark', mid - 1.78, mid - 1.57, 4.02, 4.18, 0.17, 0.175); // floodlight
  col.addFloor(...at(mid, 1.3), ...at(mid, 0.35), (d1 - d0) / 2, 0, FL); col.addFloor(...at(mid, 0.36), ...at(mid, IN), (d1 - d0) / 2 + 0.2, FL);
  stop(d0, 1.3, d1, 1.3, 0.1, 1); stop(0.1, -0.15, LD0 - 0.15, -0.15, 0.15); stop(LD1 + 0.15, -0.15, d0 - 0.15, -0.15, 0.15); stop(d1 + 0.15, -0.15, L - 0.15, -0.15, 0.15);

  // ---- fittings along the front: air conditioner, green conduit, white downpipes
  const pier = i => S + i * P;
  slab('cream', pier(4) - 1.15, pier(4) - 0.4, LEDGE, LEDGE + 0.45, -0.5, 0.02); slab('dark', pier(4) - 1.1, pier(4) - 0.45, LEDGE + 0.06, LEDGE + 0.39, 0.02, 0.025);
  slab('greenDoor', pier(3) - 0.2, pier(4) + 0.02, 2.83, 2.88, 0, 0.05); slab('greenDoor', pier(4) - 0.03, pier(4) + 0.02, 0, 2.88, 0, 0.05); slab('dark', pier(3) - 0.2, pier(3) - 0.18, 2.85, 4.4, 0, 0.02);
  for (const i of [3, 5, 8, 11]) batch.add('plainWhite', cylinder(0.045, 2.6, 8).translate(pier(i) - 0.32, 0, -0.35), e.m);

  const L0 = laundry(f, ctx, d0 - 0.35);

  // ---- outside: planting bed with its soil, pots, two bicycles, a drain in the road
  batch.add('soil', flatGeometry([shapeFromRing(ring([[-0.6, 0.35], [5.3, 0.35], [5.3, 3.7], [-0.6, 3.7]]))], 0.03));
  slab('acadFloor', S + 2.0, S + 3.3, 0, 0.06, 0.3, 1.0);
  for (const [x, z, r] of [[S + 2.3, 0.65, 0.17], [S + 2.95, 0.7, 0.15]]) { batch.add('paint', paint(cylinder(r * 0.75, 0.28, 14, false, r), 0x9a4a30).translate(x, 0.06, z), e.m); for (let i = 0; i < 7; i++) batch.add('bananaLeaf', new THREE.PlaneGeometry(0.1, 0.5).translate(0, 0.25, 0).rotateX(0.5 + (i % 3) * 0.2).rotateY(i * 0.9).translate(x, 0.33, z), e.m); col.addCircle(...at(x, z), r); }
  bicycle(at(pier(2) + 1.9, 0.75), Math.atan2(e.by - e.ay, e.bx - e.ax) + Math.PI / 2, 0x5a1f24, batch); stop(pier(2) + 1.1, 0.75, pier(2) + 2.7, 0.75, 0.15);
  bicycle(at(pier(3) + 1.9, 1.0), Math.atan2(e.by - e.ay, e.bx - e.ax) - 0.25, 0x20262c, batch); stop(pier(3) + 2.05, 0.4, pier(3) + 1.8, 1.7, 0.15);
  slab('dark', 8.2, 9.8, 0.02, 0.035, 9.0, 9.5); for (let x = 8.28; x < 9.8; x += 0.13) slab('metal', x, x + 0.05, 0.035, 0.05, 9.0, 9.5);

  return [{ poly: ring([[LD1, 0], [LD1, L0.z1], [L0.x1, L0.z1], [L0.x1, L0.z0], [L0.x0, L0.z0], [L0.x0, L0.z1], [LD0, L0.z1], [LD0, 0], [0, 0], [0, -D], [L, -D], [L, 0], [d1 + 0.2, 0], [d1 + 0.2, IN], [d0 - 0.2, IN], [d0 - 0.2, 0]]), h: TOP + 0.1 }, { room: ring([[d0 - 0.3, 0], [d1 + 0.3, 0], [d1 + 0.3, IN], [d0 - 0.3, IN]]), top: 3.4 }, { room: ring([[L0.x0, 0], [L0.x1, 0], [L0.x1, L0.z0], [L0.x0, L0.z0]]), top: L0.ceil - 0.05 }];
}
// The corners in the order south-west, south-east, north-east, north-west.
function southWestFirst(poly) {
  const p = ccw(poly), i = p.reduce((b, q, k) => (q[0] + q[1] < p[b][0] + p[b][1] ? k : b), 0); return [0, 1, 2, 3].map(k => p[(i + k) % 4]);
}
// A parked bicycle, frozen into the campus: the model of the one you can ride.
function bicycle([x, y], heading, hex, batch) {
  const names = ['paint', 'chrome', 'rubber', 'leather', 'red', 'lens'], b = new Bike(Object.fromEntries(names.map(k => [k, { key: k }])));
  Object.assign(b, { x, y, heading, steer: 0.35 }); b.sync(); b.group.updateMatrixWorld(true);
  b.group.traverse(o => {
    if (!o.isMesh) return;
    const k = o.material.key, g = o.geometry.clone(), mat = { chrome: 'steel', rubber: 'tyre' }[k] || 'paint';
    batch.add(mat, mat === 'paint' ? paint(g, { paint: hex, leather: 0x2a1a14, red: 0xb3261e, lens: 0xf4f1e2 }[k]) : g, o.matrixWorld);
  });
}

// ---------------------------------------------------------------- laundry
const CLOTH = [0x2b3553, 0x8c2f38, 0xe6e2d8, 0x4f6f8f, 0xb9b3a6, 0x23262b, 0x6d4a72, 0xc9a24a, 0x3f7f86, 0xd9c4bc, 0x7a2230, 0x98a7b5];
// Behind the recess at the left end: cupboards and open shelves of finished washing along the back wall, a cream cabinet and
// the big blue drying machine on the right, sorted heaps on a checked cloth in the middle.
function laundry(f, { batch, col }, x1) {
  const { slab, tone, at, stop, picture } = f, R = { x0: 0.42, x1, z0: -6.7, z1: -1.2, floor: 0.15, ceil: 3.4, wallHex: 0xdcd6a8 }, FL = R.floor, zb = R.z0, mid = (LD0 + LD1) / 2; room(f, R);
  const inside = (hex, ...b) => tone(hex, ...b, 'paintIn'), ball = (g, hex) => batch.add('paintIn', paint(g.index ? g.toNonIndexed() : g, hex), f.m());
  for (const [a, b, y0, y1] of [[R.x0, LD0, FL, R.ceil], [LD1, R.x1, FL, R.ceil], [LD0, LD1, 2.28, R.ceil]]) inside(R.wallHex, a, b, y0, y1, R.z1 - 0.06, R.z1);
  // the way in: concrete path through the planting bed, step, steel leaf standing open, the name over the door
  slab('concrete', LD0 - 0.1, LD1 + 0.1, 0, 0.045, -0.02, 4.3); slab('concrete', LD0 - 0.1, LD1 + 0.1, 0, FL, -1.25, 0.32);
  for (const x of [LD0, LD1 - 0.07]) slab('dark', x, x + 0.07, FL, 2.28, -1.22, -0.83); slab('dark', LD0, LD1, 2.21, 2.28, -1.22, -0.83); slab('greenDoor', LD0 + 0.07, LD0 + 0.12, FL + 0.02, 2.2, -2.14, -1.22); stop(LD0 + 0.04, -1.25, LD0 + 0.04, -2.05, 0.05);
  slab('greenDoor', mid - 0.6, mid + 0.6, 2.38, 2.7, -0.85, -0.83); picture('laundrySign', 1.17, 0.29, mid, 2.54, -0.824);
  for (const x of [LD0 - 0.12, LD1 + 0.12]) stop(x, -0.25, x, R.z1 - 0.1, 0.1); stop(R.x0, R.z1 + 0.05, LD0 - 0.12, R.z1 + 0.05, 0.1); stop(LD1 + 0.12, R.z1 + 0.05, R.x1, R.z1 + 0.05, 0.1); stop(LD0, 0.3, LD1, 0.3, 0.1, 1);
  const cx = (R.x0 + R.x1) / 2; col.addFloor(...at(mid, 0.32), ...at(mid, R.z1 - 0.05), (LD1 - LD0) / 2 + 0.05, FL); col.addFloor(...at(cx, R.z1), ...at(cx, zb), (R.x1 - R.x0) / 2, FL);

  let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pile = (x, y, z, n, w = 0.32, d = 0.26) => { for (let i = 0; i < n; i++) { const h = 0.035 + rnd() * 0.025, q = (rnd() - 0.5) * 0.05; inside(CLOTH[Math.floor(rnd() * CLOTH.length)], x - w / 2 + q, x + w / 2 + q, y, y + h - 0.004, z - d / 2 - q, z + d / 2 - q); y += h; } };
  const bundle = (x, y, z, r, hex, tie = 0xd9d6cc) => { ball(new THREE.SphereGeometry(r, 14, 10).scale(1, 0.8, 0.95).translate(x, y + r * 0.76, z), hex); ball(new THREE.ConeGeometry(r * 0.3, r * 0.5, 7).rotateX(Math.PI).translate(x, y + r * 1.62, z), tie); };
  // back wall: cupboard with shelves, a tall old wardrobe, a longer cupboard with shelves
  const cupboard = (x0, x1, open) => {
    const w = x1 - x0, n = Math.round(w / 0.8); inside(0x35231a, x0, x1, FL + 0.9, FL + 0.95, zb, zb + 0.64); inside(0x2a1a13, x0, x1, FL, FL + 0.9, zb, zb + 0.05);
    for (let i = 0; i < n; i++) { const a = x0 + i * w / n, b = a + w / n; inside(0x35231a, a, a + 0.03, FL, FL + 0.9, zb, zb + 0.62); if (i === open) { inside(0x35231a, a, b, FL + 0.42, FL + 0.45, zb, zb + 0.6); pile(a + w / n / 2, FL + 0.45, zb + 0.35, 3); pile(a + w / n / 2, FL + 0.02, zb + 0.35, 4); } else { inside(0x3d291d, a + 0.03, b, FL + 0.04, FL + 0.88, zb + 0.05, zb + 0.61); inside(0xe4e2d6, a + 0.2, a + 0.36, FL + 0.72, FL + 0.79, zb + 0.61, zb + 0.615); } } inside(0x35231a, x1 - 0.03, x1, FL, FL + 0.9, zb, zb + 0.62);
    const m = Math.round(w / 0.62); for (let i = 0; i <= m; i++) inside(0xa67c45, x0 + i * (w - 0.04) / m, x0 + i * (w - 0.04) / m + 0.04, FL + 0.95, FL + 2.4, zb, zb + 0.34); for (const y of [1.42, 1.9, 2.37]) inside(0xa67c45, x0, x1, FL + y, FL + y + 0.03, zb, zb + 0.34);
    for (let i = 0; i < m; i++) { const x = x0 + (i + 0.5) * w / m; for (const y of [1.45, 1.93]) if (rnd() > 0.1) pile(x, FL + y, zb + 0.17, 3 + Math.floor(rnd() * 5), 0.4); if (rnd() > 0.35) pile(x, FL + 2.4, zb + 0.17, 2 + Math.floor(rnd() * 4), 0.4); pile(x - 0.02, FL + 0.95, zb + 0.47, 2 + Math.floor(rnd() * 5), 0.4); }
  };
  const a1 = R.x0 + 2.1, b0 = a1 + 1.15, b1 = R.x1 - 1.0; cupboard(R.x0 + 0.05, a1, 9); cupboard(b0, b1, 0);
  inside(0x5b4426, a1 + 0.1, b0 - 0.1, FL, FL + 2.05, zb, zb + 0.5); inside(0x2f2214, (a1 + b0) / 2 - 0.01, (a1 + b0) / 2 + 0.01, FL + 0.05, FL + 2.0, zb + 0.5, zb + 0.505); for (const [x, y, h] of [[-0.25, 1.6, 0xd9d2c2], [0.2, 1.45, 0xb5403a], [0.24, 1.75, 0xe2dccb], [-0.2, 1.2, 0xc9c2b0]]) inside(h, (a1 + b0) / 2 + x - 0.08, (a1 + b0) / 2 + x + 0.08, FL + y - 0.09, FL + y + 0.09, zb + 0.505, zb + 0.51);
  inside(0xdfe6ea, a1 + 0.12, a1 + 0.42, FL + 1.35, FL + 1.75, zb + 0.51, zb + 0.56); // cloth bag on a hook
  bundle(a1 - 0.35, FL + 0.95, zb + 0.42, 0.27, 0xc96f76); bundle(b0 + 0.35, FL + 0.95, zb + 0.42, 0.3, 0xdcd3c4, 0x7f93b4); bundle(b0 + 1.9, FL + 0.95, zb + 0.46, 0.17, 0x7650a0, 0x7650a0); stop(R.x0, zb + 0.33, b1 - 0.1, zb + 0.33, 0.33);
  // right-hand wall: cream cabinet under a patterned cloth, meters, the drying machine
  const X = R.x1, c0 = zb + 0.5, c1 = zb + 2.15; inside(0xe0d7b4, X - 0.55, X - 0.02, FL + 0.18, FL + 0.92, c0, c1); for (const z of [c0 + 0.03, c1 - 0.07]) for (const x of [X - 0.53, X - 0.08]) inside(0xb7ab84, x, x + 0.04, FL, FL + 0.18, z, z + 0.04); inside(0xc9bf98, X - 0.555, X - 0.55, FL + 0.22, FL + 0.7, (c0 + c1) / 2 - 0.01, (c0 + c1) / 2 + 0.01);
  inside(0xa8483a, X - 0.57, X, FL + 0.92, FL + 0.94, c0 - 0.03, c1 + 0.03); for (let i = 0; i < 9; i++) for (let j = 0; j < 2; j++) inside((i + j) % 2 ? 0xa8483a : 0xd9c49a, X - 0.575, X - 0.565, FL + 0.68 + j * 0.12, FL + 0.8 + j * 0.12, c0 + i * (c1 - c0) / 9, c0 + (i + 1) * (c1 - c0) / 9); for (let i = 0; i < 4; i++) pile(X - 0.3, FL + 0.94, c0 + 0.22 + i * 0.4, 4 + Math.floor(rnd() * 4), 0.36, 0.32);
  for (const z of [c1 - 0.5, c1 - 0.28]) { inside(0xe8e9e6, X - 0.09, X, FL + 1.95, FL + 2.2, z - 0.08, z + 0.08); inside(0x24282b, X - 0.095, X - 0.09, FL + 2.08, FL + 2.17, z - 0.05, z + 0.05); } inside(0xd8c65a, X - 0.07, X, FL + 1.5, FL + 1.68, c1 - 0.05, c1 + 0.2);
  const q0 = c1 + 0.2, q1 = q0 + 1.35, qm = (q0 + q1) / 2, xf = X - 1.15, teal = 0x2b8a99, disc = (r, h, hex, x) => ball(cylinder(r, h, 26, false).rotateZ(Math.PI / 2).translate(x, FL + 1.3, qm), hex);
  inside(teal, xf, X - 0.05, FL, FL + 1.95, q0, q1); inside(0x267a88, xf - 0.02, X - 0.05, FL + 1.95, FL + 2.25, q0 - 0.02, q1 + 0.02); inside(0x1a1d1f, xf - 0.03, xf - 0.02, FL + 2.0, FL + 2.2, q1 - 0.45, q1 - 0.1); inside(0x246f7c, xf - 0.02, xf, FL + 0.2, FL + 0.5, q0 + 0.35, q1 - 0.35); inside(0x1b1f21, xf - 0.03, xf - 0.02, FL + 0.32, FL + 0.38, qm - 0.12, qm + 0.12); inside(0xd9d6c8, xf - 0.03, xf, FL + 1.27, FL + 1.33, q0 + 0.06, q0 + 0.24);
  disc(0.5, 0.05, 0x3a9cab, xf); disc(0.36, 0.05, 0x2f91a0, xf - 0.04); disc(0.25, 0.02, 0x15191b, xf - 0.085); stop(X - 0.55, q0 + 0.45, X - 0.55, q1 - 0.45, 0.6); stop(X - 0.28, c0, X - 0.28, c1, 0.3);
  // sorted heaps on the checked cloth
  const k0 = 3.9, k1 = X - 1.5, z2 = zb + 1.35, z3 = zb + 3.75, u = 0.2;
  for (let i = 0; k0 + i * u < k1 - 0.01; i++) for (let j = 0; z2 + j * u < z3 - 0.01; j++) inside((i + j) % 2 ? 0xd8cfc0 : 0x9a3a44, k0 + i * u, k0 + (i + 1) * u, FL, FL + 0.008, z2 + j * u, z2 + (j + 1) * u);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) if (rnd() > 0.1) pile(k0 + 0.25 + i * (k1 - k0 - 0.4) / 5, FL + 0.01, z2 + 0.25 + j * 0.47, 2 + Math.floor(rnd() * 7), 0.34, 0.3);
  bundle(k1 - 0.2, FL, z2 + 0.15, 0.32, 0xcfe0c8, 0x9a7fb8); bundle(k1 + 0.05, FL, z2 + 1.0, 0.3, 0x5d7f9c); bundle(k1 - 0.05, FL, z3 - 0.4, 0.31, 0xe2d6dc, 0xe9e6e0); stop(k0 + 0.4, z2 + 0.4, k1, z2 + 0.4, 0.4); stop(k0 + 0.4, z3 - 0.5, k1, z3 - 0.5, 0.4);
  // grey travelling bag, an orange chair, a fan on its stand
  ball(cylinder(0.24, 0.75, 14, false).rotateZ(Math.PI / 2).scale(1, 0.9, 0.8).translate(3.4 + 0.1, FL + 0.23, zb + 1.35), 0x4a545c); for (const x of [2.95, 3.3]) inside(0x1c2024, x, x + 0.04, FL, FL + 0.46, zb + 1.14, zb + 1.56);
  for (const [w0, w1, y0, y1, d0, d1] of [[5.6, 6.05, 0.42, 0.47, -2.15, -1.7], [5.6, 6.05, 0.47, 0.9, -1.74, -1.68]]) inside(0xd8702a, w0, w1, FL + y0, FL + y1, d0, d1); for (const x of [5.62, 6.0]) for (const z of [-2.12, -1.74]) inside(0x3a3d40, x, x + 0.03, FL, FL + 0.42, z, z + 0.03); stop(5.75, -1.9, 5.9, -1.9, 0.25);
  { const x = 0.85, z = zb + 1.2; ball(cylinder(0.2, 0.05, 16, false).translate(x, FL, z), 0x25282b); ball(cylinder(0.02, 1.15, 8).translate(x, FL, z), 0x3a3d40); ball(new THREE.TorusGeometry(0.24, 0.012, 5, 20).rotateY(0.9).translate(x + 0.08, FL + 1.2, z + 0.06), 0x3a3d40); for (let i = 0; i < 3; i++) ball(box(0.1, 0.2, 0.01).translate(0, 0.11, 0).rotateZ(i * 2.094).rotateY(0.9).translate(x + 0.08, FL + 1.2, z + 0.06), 0x202326); stop(x, z, x + 0.01, z, 0.2); }
  for (const x of [2.6, 6.2]) slab('tube', x - 0.6, x + 0.6, R.ceil - 0.08, R.ceil - 0.03, -3.9, -3.85);
  return R;
}
