// Details added from the "Everything in IUT Campus" video: the bank machines under the administrative building, building
// names, road signs, bins and banners, the Pocket Gate with the footbridge and bus station outside it, small things on the
// mosque, cafeteria, workshops and South Hall, and the towers of the neighbourhood.
import * as THREE from 'three';
import { box, cylinder, metricUV } from './kit.js';
import { ccw, flatGeometry, shapeFromRing } from './util.js';
import { edge, bin, outsideBlock } from './buildings.js';
import { frame, SCREEN_U } from './plaza.js';
import { speedBump } from './walks.js';
import { paint } from './vehicles.js';
import { brush, bar, place, facing, signpost, speedSign, plinth, cone, chair } from './props.js';
import { trail } from './sports.js';

const STEEL = 0xa9aeb1, GREY = 0x8d9092, UP = Math.PI / 2;

export function buildDetails(data, batch, col) {
  const poly = id => ccw(data.buildings.find(b => b.id === id).poly), ctx = { batch, col };
  underAdmin(poly('adm'), ctx); southHall(poly('lk_sh1'), ctx); studentsWalk(ctx); workshops(poly, ctx);
  mosqueBits(poly('mos'), data.minaret, ctx); waterline(poly('caf'), ctx); staffSign(data.staffPark, ctx);
  gatePlates(data.gate5, ctx); pocketGate(data.oldGate, ctx); footbridge(data.footbridge, ctx); skyline(data, ctx);
  street(data, ctx);
}

// ---------------------------------------------------------------- signs, bins, bumps, banners
function street(data, { batch, col }) {
  plinth(batch, col, 17.2, 56.9, [0.05, -1], 'acad1'); plinth(batch, col, 13.4, 106.6, [0.05, -1], 'acad2'); plinth(batch, col, 116.9, 62.9, [0.06, -1], 'south', 2.5, 0.72);
  signpost(batch, col, 143.6, -105.0, [['MOSQUE', 40, -32], ['AUDITORIUM', -5, -60], ['CDS', 130, 10]]);
  signpost(batch, col, -26.4, 97.6, [['ACADEMIC BUILDING-3', -40, 128], ['ACADEMIC BUILDING-2', 10, 106], ['WORKSHOPS', -80, 97]]);
  signpost(batch, col, 113.4, 50.6, [['SOUTH HALL', 113, 72], ['LIBRARY', 52, 36], ['CDS', 136, 44]]);
  signpost(batch, col, -24.2, 72.4, [['ACADEMIC BUILDING-1', 10, 56], ['WORKSHOPS', -70, 75]]);
  speedSign(batch, col, -28.9, 104.9, [1, -0.5]); speedSign(batch, col, -24.6, 78.2, [1, -0.3]); speedSign(batch, col, 128.6, -88.9, [0.75, -0.65]);
  for (const [a, b] of [[[58.2, 47.7], [57.7, 56.1]], [[74.2, 48.9], [73.7, 57.3]], [[114.9, 13.6], [122.0, 14]]]) speedBump({ a, b }, batch);
  for (const [x, y, dx, dy] of [[17.8, -20, -1, 0], [56.2, -4.9, 0, -1], [10.9, 106.7, 0, -1], [21, 107.7, 0, -1], [29.8, 108.7, 0, -1], [-27.9, 106.2, 1, 0], [-27.4, 97.7, 1, 0], [-24.4, 55.2, 1, 0], [109.6, 62.4, 0, -1], [114.6, 62.9, 0, -1], [126.4, 64.9, 0, -1], [-43.9, 120.6, 0, -1], [49.4, 39.4, -1, 0], [2.2, 33.6, 0, 1], [148.6, 47.7, 0, 1], [160.4, 61.9, 0, -1], [205.4, 64.6, 0, -1], [127.4, -60, -1, 0], [128.4, -9, -1, 0]])
    bin(batch, col, place(x, y, facing(dx, dy)), 0, 0);
  // banners hung from the lamp posts along the hall road and the way to the CDS
  for (const [x, y, rot = 0] of data.lamps.filter(([x, y]) => (y > 50 && y < 68 && x > 0 && x < 215) || (x > 121 && x < 126.5 && y < 40 && y > -70))) {
    const b = brush(batch, col, place(x, y, rot)); b.put('metal', 0.95, 0.03, 0.03, -0.5, 5.35, 0); b.pic('banner', 0.8, 0.95, -0.52, 4.85, 0);
  }
  { // round traffic mirror and the low curved wall at the bend of the main road
    const b = brush(batch, col, place(141.6, -103.9, facing(-0.4, 0.9))); b.rod(GREY, 0.04, 2.5, 0, 0, 0); b.dye(0xd8b3a8, cylinder(0.42, 0.06, 20, false).rotateX(UP).translate(0, 2.35, 0)); b.geo('mirror', new THREE.SphereGeometry(0.9, 18, 6, 0, Math.PI * 2, 0, 0.44).rotateX(UP).translate(0, 2.35, -0.72)); b.post(0, 0, 0.1);
    const pts = [[146.8, -109.6], [148.2, -108.2], [150.4, -107.4], [153, -107.2]]; for (let i = 0; i < 3; i++) wallTo(batch, col, pts[i], pts[i + 1], 0.45 + i * 0.12, 0.57 + i * 0.12);
  }
}
// low brick wall from a to b, its top running from h0 to h1
function wallTo(batch, col, a, z, h0, h1, t = 0.3) {
  const L = Math.hypot(z[0] - a[0], z[1] - a[1]) + 0.08, b = brush(batch, col, place(a[0], a[1], Math.atan2(z[1] - a[1], z[0] - a[0]))), s = new THREE.Shape([[0, 0], [L, 0], [L, h1], [0, h0]].map(p => new THREE.Vector2(...p)));
  b.geo('brick', metricUV(new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false }).translate(0, 0, -t / 2))); b.geo('band', box(Math.hypot(L, h1 - h0), 0.08, t + 0.08).rotateZ(Math.atan2(h1 - h0, L)).translate(L / 2, (h0 + h1) / 2 + 0.03, 0)); b.stop(0, 0, L, 0, t / 2 + 0.02);
}

// ---------------------------------------------------------------- under the administrative building
// Along the east face of its west block: a door, a desk, the snack machine and the AB Bank booth beside the north arch.
export const ADMIN_FLOOR = 0.3;
function underAdmin(poly, ctx) {
  const { batch, col } = ctx, f = frame(poly, 48, 18, ctx), F = ADMIN_FLOOR, b = brush(batch, col, f.side(12, 0, 12, 18).m.clone().multiply(new THREE.Matrix4().makeTranslation(0, F, 0))); // x runs north, z out from the wall
  { const x0 = 14.2, x1 = 16.9, c = (x0 + x1) / 2, D = 1.55, H = 2.2; // the booth
    b.tone(0xb21c28, 0.1, H, D, x0, H / 2, D / 2); b.tone(0xc9ced2, 0.1, H, D, x1, H / 2, D / 2); b.tone(0xb21c28, x1 - x0, H, 0.08, c, H / 2, D - 0.45); b.tone(0xc9ced2, 0.09, H, 0.5, c, H / 2, D - 0.22);
    for (const s of [-1, 1]) b.pic('abatm', 1.0, 1.92, c + s * 0.66, 1.05, D - 0.4, 0, 'boardLit');
    b.pic('abside', 1.45, 2.14, x1 + 0.06, 1.08, D / 2, UP); b.tone(0xb21c28, x1 - x0 + 0.24, 0.72, D + 0.2, c, H + 0.37, D / 2 + 0.05); b.pic('abhead', x1 - x0 + 0.2, 0.7, c, H + 0.37, D + 0.16, 0, 'boardLit'); b.pic('abhead', D + 0.16, 0.7, x1 + 0.13, H + 0.37, D / 2 + 0.05, UP, 'boardLit');
    b.tone(0x7c4a42, x1 - x0, 0.015, 0.9, c, 0.01, D + 0.3); b.stop(x0, D / 2, x1, D / 2, D / 2 - 0.1); b.stop(x0, D - 0.15, x1, D - 0.15, 0.15); }
  b.tone(0xdfe3e6, 1.36, 1.92, 0.82, 12.5, 0.96, 0.43); b.pic('snack', 1.34, 1.88, 12.5, 0.96, 0.85, 0, 'boardLit'); b.stop(12.1, 0.42, 12.9, 0.42, 0.44);
  // desk, stool, chairs, fire extinguisher, notice, meter, the door to the offices
  b.tone(0x6f4a2a, 1.1, 0.05, 0.6, 10.9, 0.75, 0.4); for (const s of [-1, 1]) for (const t of [0.16, 0.64]) b.tone(0x5a3a20, 0.06, 0.74, 0.06, 10.9 + s * 0.48, 0.37, t); b.tone(0x8a5a30, 0.4, 0.3, 0.3, 10.7, 0.92, 0.3); b.stop(10.5, 0.4, 11.3, 0.4, 0.33);
  b.tone(0xc02028, 0.36, 0.05, 0.36, 11.4, 0.46, 1.15); for (const s of [-0.13, 0.13]) for (const t of [-0.13, 0.13]) b.tone(0xc02028, 0.05, 0.46, 0.05, 11.4 + s, 0.23, 1.15 + t); b.post(11.4, 1.15, 0.2); b.seat(11.4, 0.485, 1.15, [0, -1]);
  chair(b, 10.2, 1.2, 2.6, 0x2a5f96); chair(b, 9.3, 0.5, 0.2, 0x33383b); b.post(10.2, 1.2, 0.25); b.post(9.3, 0.5, 0.25);
  b.rod(0xb8231c, 0.08, 0.52, 8.6, 0.55, 0.12, 10); b.pic('notice', 0.42, 0.53, 9.6, 1.75, 0.015); b.tone(0xdfe3da, 0.2, 0.26, 0.08, 11.6, 2.1, 0.04);
  b.tone(0x6b3f1c, 1.0, 2.1, 0.05, 7.4, 1.05, 0.03); b.tone(0x4a2a12, 1.14, 0.08, 0.08, 7.4, 2.14, 0.03); for (const s of [-1, 1]) b.tone(0x4a2a12, 0.08, 2.16, 0.08, 7.4 + s * 0.54, 1.08, 0.03); b.pic('door', 0.42, 0.15, 7.4, 1.78, 0.062);
  // globe lamps on the brick piers and along the wall
  const step = (44.8 - 12) / 6, ball = (u, v) => { const [x, y] = f.at(u, v); batch.add('lamp', new THREE.SphereGeometry(0.115, 10, 7).translate(x, 2.85, -y)); };
  for (let i = 1; i < 6; i++) { const u = 12 + i * step; if (u > 33 && u < 41) continue; for (const v of [5.6, 12.4]) for (const s of [-0.52, 0.52]) ball(u + s, v); } for (const v of [5.4, 10.6]) ball(12.2, v);
  // steel handrails at the north steps, a planter with red flowers outside
  const [hx, hy] = f.at(17.7, 18.4), dir = f.side(12, 0, 12, 18), r = brush(batch, col, place(hx, hy, Math.atan2(dir.by - dir.ay, dir.bx - dir.ax)));
  bar(r, STEEL, [0, 0.9, 0], [-1.3, 0.9 + F, 0], 0.045, 'steel'); for (const [x, h] of [[0, 0], [-1.3, F]]) bar(r, STEEL, [x, h, 0], [x, h + 0.9, 0], 0.045, 'steel'); r.stop(0, 0, -1.3, 0, 0.05);
}

// ---------------------------------------------------------------- South Hall gate, Students' Centre walkway
function southHall([a, b0], { batch, col }) { // the passage between the first two blocks
  const e = edge(...[a, b0].sort((p, q) => p[0] - q[0])), b = brush(batch, col, e.m), c = e.L / 2;
  b.pic('passage', 2.6, 0.68, c, 3.3, 0.07); b.tone(0xd6ebe1, 2.6, 0.68, 0.05, c, 3.3, 0.03);
  const x = c - 2.28; b.tone(0x1c8a3c, 1.14, 1.9, 0.78, x, 0.97, 0.45); b.pic('drinks', 1.12, 1.86, x, 0.97, 0.85, 0, 'boardLit'); b.stop(x - 0.2, 0.45, x + 0.2, 0.45, 0.45);
  trail(batch, 'courtDirt', [[112.9, 70.6], [115.2, 67.4], [119.4, 64.6], [121.6, 63.9]], 0.6, 0.03, 12);
}
function studentsWalk({ batch, col }) { // front walkway beside the CDS: Pubali Bank's machine and a carrom table
  const a = 0.0593, wall = x => 32.76 + (x - 161) * a + 3.0; // the inner wall
  { const x = 164.9, b = brush(batch, col, place(x, wall(x) - 0.5, a)); b.tone(0x0b3b26, 1.25, 2.3, 0.85, 0, 1.15, 0); b.pic('pubatm', 0.96, 1.9, 0, 0.98, 0.435, 0, 'boardLit'); b.tone(0x06331f, 1.32, 0.42, 0.92, 0, 2.4, 0); b.pic('pubhead', 1.28, 0.38, 0, 2.4, 0.47, 0, 'boardLit'); b.pic('pubside', 0.74, 1.08, -0.632, 1.25, 0, -UP, 'boardLit'); b.stop(-0.25, 0, 0.25, 0, 0.45); }
  { const x = 156.3, b = brush(batch, col, place(x, wall(x) - 0.72, a)); b.tone(0xc9a062, 0.8, 0.05, 0.8, 0, 0.82, 0); for (const s of [-1, 1]) { b.tone(0x7a4a22, 0.9, 0.08, 0.06, 0, 0.85, s * 0.42); b.tone(0x7a4a22, 0.06, 0.08, 0.9, s * 0.42, 0.85, 0); for (const t of [-1, 1]) b.tone(0x2a1c14, 0.07, 0.8, 0.07, s * 0.34, 0.4, t * 0.34); }
    for (const s of [-1, 1]) bar(b, 0x2a1c14, [-0.34, 0.12, s * 0.34], [0.34, 0.72, s * 0.34], 0.045); [[0.05, 0.1, 0xe0b02a], [-0.12, 0.02, 0x1d1d1f], [0.16, -0.14, 0xe0b02a], [-0.05, -0.2, 0xb5282c]].forEach(([px, pz, h]) => b.rod(h, 0.026, 0.014, px, 0.846, pz, 8, 0.026, false)); b.stop(-0.1, 0, 0.1, 0, 0.45); }
}

// ---------------------------------------------------------------- workshops and the staff car park
function workshops(poly, { batch, col }) {
  const N = poly('b511464670'), M = poly('b511464671'), n = brush(batch, col, edge(N[1], N[2]).m), m = brush(batch, col, edge(M[1], M[2]).m), s = brush(batch, col, edge(N[0], N[1]).m), W = edge(N[0], N[1]).L;
  n.tone(0x9aa09c, 2.7, 0.76, 0.03, 4.6, 2.7, 0.02); n.pic('nws', 2.64, 0.72, 4.6, 2.7, 0.045);
  m.pic('assembly', 1.05, 0.9, 10.7, 1.75, 0.045); m.tone(0xe8ece9, 1.11, 0.96, 0.03, 10.7, 1.75, 0.02);
  { const b = brush(batch, col, place(-32.4, 104.9, facing(0.85, -0.5))); for (const x of [-0.56, 0.56]) b.rod(STEEL, 0.035, 2.3, x, 0, 0, 6); b.pic('labs', 1.3, 2.05, 0, 1.25, 0.05); b.pic('labs', 1.3, 2.05, 0, 1.25, -0.05, Math.PI); b.stop(-0.55, 0, 0.55, 0, 0.08); }
  // green doors with brick ramps on the south side of the North Workshop, like those of the Middle Workshop
  const count = Math.round(W / 4), p = W / count;
  for (let i = 2; i < count; i += 5) { const x = (i + 0.5) * p; for (const q of [-1, 1]) { s.put('greenDoor', 1.42, 2.95, 0.06, x + q * 0.72, 1.6, -0.24); s.put('dark', 0.03, 2.95, 0.02, x + q * 1.4, 1.6, -0.2); } s.put('greenDoor', 2.8, 0.07, 0.09, x, 1.6, -0.22); s.geo('ramp', new THREE.PlaneGeometry(3.2, 1.7).rotateX(-UP).translate(x, 0.045, 0.75)); }
}
function staffSign({ row: [a, b0], depth }, { batch, col }) { // on the fascia towards Academic Building-1's back wall and towards the road
  const r = Math.atan2(b0[1] - a[1], b0[0] - a[0]), b = brush(batch, col, place((a[0] + b0[0]) / 2, (a[1] + b0[1]) / 2, r)); for (const s of [0, 1]) b.pic('parking', 2.75, 0.65, 0, 3.02, (s ? -1 : 1) * (depth / 2 + 0.05), s * Math.PI);
}

// ---------------------------------------------------------------- mosque, cafeteria, the five-pillar gate
function mosqueBits(poly, minaret, { batch, col }) {
  poly.forEach((p, i) => {
    const e = edge(p, poly[(i + 1) % 4]), b = brush(batch, col, e.m);
    if (e.side === 'w') for (const x of [3.1, 4.8, 8.8, 17.6, 21.2]) { b.tone(0xe9e9e4, 0.88, 0.64, 0.34, x, 4.3, 0.32); b.geo('dark', new THREE.CircleGeometry(0.23, 14).translate(x - 0.12, 4.3, 0.495)); b.put('metal', 0.7, 0.04, 0.3, x, 3.95, 0.16); }
    if (e.side === 'n' || e.side === 'e') for (const s of [-1, 1]) { b.dye(0xe4e2da, cylinder(0.05, 0.34, 12, true, 0.17).rotateX(UP).translate(e.L / 2 + s * 7.6, 3.7, 0.06)); b.geo('dark', new THREE.CircleGeometry(0.05, 8).translate(e.L / 2 + s * 7.6, 3.7, 0.1)); }
  });
  const d = brush(batch, col, place(minaret.x, minaret.y, facing(0.6, -0.8))); // door in the round shaft, towards the gate
  d.put('dark', 0.98, 2.15, 0.16, 0, 1.07, 1.46); d.put('metal', 0.84, 1.98, 0.05, 0, 1.0, 1.55); for (let i = -3; i <= 3; i++) d.put('dark', 0.025, 0.7, 0.03, i * 0.11, 1.5, 1.585); d.put('steel', 0.05, 0.14, 0.04, 0.32, 1.0, 1.59);
}
function waterline(poly, ctx) { // white salts along the foot of the walls that stand in the pond
  const f = frame(poly, 39, 39.5, ctx);
  for (const [e, x0, x1, z] of [[f.side(0, 0, 32.5, 0), SCREEN_U + 0.3, 32.5, 0.03], [f.side(32.5, 0, 39, 0), 0, 6.5, 0.03], [f.side(39, 0, 39, 5.5), 0, 5.5, 0.03], [f.side(39, 5.5, 39, 39.5), 0, 16.8, 0.03]]) stain(ctx.batch, e.m, x0, Math.min(x1, e.L), 0.0, 0.95, z, 5);
}
export function stain(batch, m, x0, x1, y0, y1, z, tile) { const g = new THREE.PlaneGeometry(x1 - x0, y1 - y0).toNonIndexed(), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (x1 - x0) / tile + x0 / tile); batch.add('stain', g.translate((x0 + x1) / 2, (y0 + y1) / 2, z), m); }
function gatePlates(g, { batch, col }) { // small green and white plaques on the first slab, either side of the arch
  const b = brush(batch, col, place(g.x, g.y, g.rot + UP)), z = 2 * 1.95 + 0.425 + 0.03; for (const s of [-1, 1]) b.pic('gatePlaque', 0.3, 0.5, s * 5.3, 1.6, z + 0.01);
}

// ---------------------------------------------------------------- Pocket Gate
// A brick ramp swings up from the hall road to a sliding steel gate, between a low curved wall and steel railings.
function pocketGate(g, { batch, col }) {
  const H = 0.42, A = [229.4, 63.4], B = [237.6, 64.3], C = [240.7, 64.5], half = 2.7;
  const len = Math.hypot(B[0] - A[0], B[1] - A[1]), b = brush(batch, col, place(A[0], A[1], Math.atan2(B[1] - A[1], B[0] - A[0]))), s = new THREE.Shape([[0, 0], [len + 3.0, 0], [len + 3.0, H], [len, H], [0, 0.03]].map(p => new THREE.Vector2(...p)));
  b.geo('pavers', metricUV(new THREE.ExtrudeGeometry(s, { depth: half * 2, bevelEnabled: false }).translate(0, 0, -half))); col.addFloor(...A, ...B, half, 0, H); col.addFloor(...B, C[0] + 0.4, C[1], half, H);
  const south = [[227.8, 59.6], [229.4, 60.6], [231.4, 60.95], [234.2, 61.15], [237.2, 61.45], [240.1, 61.7]]; for (let i = 0; i < 5; i++) wallTo(batch, col, south[i], south[i + 1], 0.32 + i * 0.1, 0.42 + i * 0.1);
  batch.add('grass', flatGeometry([shapeFromRing(ccw([[227.9, 59.4], ...south.slice(1), [240.4, 61.6], [241, 59.6], [234, 59.1], [228.2, 58.8]]))], 0.035));
  // railings: two posts and three rails, rising with the ramp
  for (const z of [-half + 0.06, half - 0.12]) { const y = x => H * Math.min(1, x / len), x0 = z < 0 ? 3.2 : 5.4, x1 = len + 2.4; for (let x = x0; x <= x1 + 0.01; x += (x1 - x0) / 4) bar(b, 0, [x, y(x), z], [x, y(x) + 0.95, z], 0.045, 'steel'); for (const h of [0.35, 0.65, 0.95]) { bar(b, 0, [x0, y(x0) + h, z], [len, H + h, z], 0.045, 'steel'); bar(b, 0, [len, H + h, z], [x1, H + h, z], 0.045, 'steel'); } b.stop(x0, z, x1, z, 0.07); }
  for (const [x, y] of [[230.6, 67.0], [231.9, 67.1], [232.3, 66.5]]) cone(batch, col, x, y);
  // sliding gate: two barred leaves on a rail, not quite closed; the campus ends here
  const o = brush(batch, col, place(g.x, g.y, g.rot)), w = 2.95;
  for (const k of [-1, 1]) { o.put('brick', 1.1, 3.4, 1.1, k * (g.half - 0.5), 1.7, 0); o.put('band', 1.34, 0.16, 1.34, k * (g.half - 0.5), 3.45, 0); o.put('band', 1.1, 0.14, 1.1, k * (g.half - 0.5), 3.6, 0);
    const c = k * (w / 2 + 0.22), z = k * 0.09; for (let i = 0; i <= 15; i++) o.tone(0x3a2f2b, 0.07, 2.5, 0.05, c - w / 2 + 0.05 + i * (w - 0.1) / 15, H + 1.33, z); for (const y of [0.12, 1.45, 2.58]) o.tone(0x3a2f2b, w, 0.09, 0.08, c, H + y, z); for (const q of [-1, 1]) o.tone(0x3a2f2b, 0.1, 2.56, 0.09, c + q * w / 2, H + 1.33, z); }
  o.tone(0x4a4442, g.half * 2 - 1.8, 0.09, 0.1, 0, H + 2.78, 0); o.put('steel', g.half * 2 - 2, 0.03, 0.06, 0, H + 0.03, 0); o.stop(-g.half, 0, g.half, 0, 0.35);
  { const q = brush(batch, col, place(239.4, 66.0)); q.m.setPosition(239.4, H, -66.0); chair(q, 0, 0, 2.2, 0xe6e6e0, 0xe6e6e0); q.post(0, 0, 0.25); } { const q = brush(batch, col, place(239.6, 60.3, 0.3)); q.put('brick', 1.5, 0.5, 0.8, 0, 0.25, 0); q.put('brick', 0.9, 0.3, 0.7, 0.2, 0.64, 0); q.stop(-0.4, 0, 0.4, 0, 0.4); }
}

// ---------------------------------------------------------------- footbridge and bus station on the highway
function footbridge(f, { batch, col }) {
  const D = 5.7, L = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]), b = brush(batch, col, place(f.a[0], f.a[1], Math.atan2(f.b[1] - f.a[1], f.b[0] - f.a[0]))), CON = 0x9b978e, DARK = 0x3a3533;
  b.put('concrete', L, 0.5, 3.4, L / 2, D - 0.25, 0); for (const z of [-1.65, 1.65]) { b.tone(GREY, L, 0.05, 0.05, L / 2, D + 1.05, z); b.tone(GREY, L, 0.05, 0.05, L / 2, D + 2.6, z); for (let x = 0; x <= L + 0.1; x += L / 14) { b.tone(GREY, 0.07, 2.6, 0.07, x, D + 1.3, z); if (x < L - 1) bar(b, GREY, [x, D, z], [x + L / 14, D + 1.05, z], 0.04); } }
  b.tone(DARK, L + 0.8, 0.08, 1.3, L / 2, D + 3.0, 0); for (const s of [-1, 1]) b.dye(DARK, box(L + 0.8, 0.06, 1.5).rotateX(s * 0.42).translate(L / 2, D + 2.76, s * 1.28));
  for (const x of [0.6, 12.5, 20, L - 0.6]) b.put('concrete', 0.9, D - 0.5, 2, x, (D - 0.5) / 2, 0);
  const tower = (x, y, w, h) => { const t = brush(batch, col, place(x, y, 0.13)); t.put('concrete', w, h, w, 0, h / 2, 0); t.put('concrete', w + 0.7, 0.25, w + 0.7, 0, h + 0.12, 0); t.put('dark', 0.7, 0.6, 0.02, 0, h - 0.9, w / 2 + 0.01); t.tone(0xe4e2dc, w * 0.6, 1.5, 0.02, 0, 2.6, w / 2 + 0.01); };
  tower(231.9, 118.6, 1.5, 9); tower(247.4, 119.6, 2.5, 12.6); tower(268, 119.6, 1.9, 9);
  // stairs down under curved roofs: green on the campus side, red to the bus station, green across the road
  const stairs = (p, q, h1, hex) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]), t = brush(batch, col, place(p[0], p[1], Math.atan2(q[1] - p[1], q[0] - p[0]))), a = Math.atan2(h1 - D, l), S = Math.hypot(l, D - h1), at = (w, h, d, y, z, tilt, c, mat) => { const g = box(w, h, d).rotateX(tilt).translate(0, y, z).rotateZ(a).translate(l / 2, (D + h1) / 2, 0); mat ? t.geo(mat, g) : t.dye(c, g); };
    at(S, 0.3, 1.7, -0.15, 0, 0, 0, 'concrete'); at(S + 0.6, 0.05, 0.9, 2.75, 0, 0, hex); for (const s of [-1, 1]) { at(S + 0.6, 0.05, 0.75, 2.56, s * 0.76, s * 0.55, hex); at(S + 0.6, 0.05, 0.5, 2.2, s * 1.12, s * 1.15, hex); at(S, 0.05, 0.05, 1.0, s * 0.82, 0, GREY); for (let i = 0; i <= 6; i++) { const x = i * l / 6, y = D + (h1 - D) * i / 6; bar(t, GREY, [x, y, s * 0.82], [x, y + 2.35, s * 0.95], 0.05); } } };
  stairs([232.0, 113.6], [234.6, 99], 0.1, 0x1f9a72); stairs([247.6, 113.8], [250.3, 100.4], 1.1, 0xb23434); stairs([268.6, 114.6], [270.6, 101], 0.1, 0x1f9a72);
  // the station: a long concrete canopy over a platform between the two carriageways
  for (const [p, q] of [[[260.4, 47], [254.3, 74.6]], [[254.3, 74.6], [250.4, 99.6]]]) {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]), t = brush(batch, col, place(p[0], p[1], Math.atan2(q[1] - p[1], q[0] - p[0]))); t.put('concrete', l + 0.4, 1.0, 4.4, l / 2, 0.5, 0); t.put('concrete', l + 1.2, 0.35, 6, l / 2, 5.0, 0); t.put('concrete', l + 1.2, 0.5, 0.2, l / 2, 4.95, 3); t.put('concrete', l + 1.2, 0.5, 0.2, l / 2, 4.95, -3);
    for (let x = 1; x < l; x += 5.2) for (const z of [-1.7, 1.7]) t.put('concrete', 0.42, 4, 0.42, x, 3, z); for (const z of [-2.1, 2.1]) t.tone(GREY, l, 0.05, 0.05, l / 2, 1.95, z);
  }
  { const t = brush(batch, col, place(251.6, 91.5, Math.atan2(25, -3.9))); t.put('brick', 9, 3.4, 3.8, 0, 2.7, 0); for (const x of [-3, 0, 3]) for (const s of [-1, 1]) t.put('dark', 1.5, 1.4, 0.04, x, 2.8, s * 1.91); }
}

// ---------------------------------------------------------------- the neighbourhood
function skyline(data, { batch, col }) {
  { // tall white tower north of the halls: floors of dark ribbon windows between plain end walls
    const b = brush(batch, col, place(116, 236, 0.09)), W = 38, H = 50, D = 15; b.put('plainWhite', W, H, D, 0, H / 2, 0); b.put('plainWhite', 9, 5, 8, -6, H + 2.5, 0);
    for (let f = 1; f < 14; f++) for (const s of [-1, 1]) b.put('glassDim', W - 7, 1.35, 0.1, 1.5, f * 3.5 + 1.6, s * (D / 2 + 0.02)); for (const s of [-1, 1]) b.put('glassDim', 0.1, H - 6, 2, s * (W / 2 + 0.02), H / 2 + 1, 0);
  }
  // long blocks just beyond the wall behind North Hall, and brown ones further off
  const long = (x, y, w, d, h, tint, a = 0.066) => outsideBlock({ id: `n${x}`, tint, height: h, poly: [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([u, v]) => [x + u * Math.cos(a) - v * Math.sin(a), y + u * Math.sin(a) + v * Math.cos(a)]) }, batch);
  long(76, 183, 62, 13, 12.8, [0.95, 0.97, 1.0]); long(146, 190, 58, 13, 12.8, [0.95, 0.97, 1.0]); long(40, 214, 52, 14, 9.6, [0.72, 0.58, 0.48]); long(176, 214, 40, 16, 16, [0.78, 0.66, 0.56]);
  { // low building with a green tin roof behind Academic Building-2
    const b = brush(batch, col, place(1.2, 141.6, 0.055)); b.put('flatWall', 9, 2.9, 4.2, 0, 1.45, 0); b.dye(0x2a9a6a, box(9.8, 0.07, 2.7).rotateX(0.2).translate(0, 3.12, 1.25)); b.dye(0x2a9a6a, box(9.8, 0.07, 2.7).rotateX(-0.2).translate(0, 3.12, -1.25)); for (let i = 0; i <= 16; i++) for (const s of [-1, 1]) b.dye(0x238058, box(0.05, 0.06, 2.7).rotateX(s * 0.2).translate(-4.8 + i * 0.6, 3.16, s * 1.25));
    for (const s of [-1, 1]) b.dye(0xc3c6c8, new THREE.ExtrudeGeometry(new THREE.Shape([[-2.1, 2.85], [2.1, 2.85], [0, 3.3]].map(p => new THREE.Vector2(...p))), { depth: 0.1, bevelEnabled: false }).rotateY(UP).translate(s * 4.4 - 0.05, 0, 0)); for (const x of [-2.8, 2.6]) b.put('glassDim', 1.2, 1.0, 0.05, x, 1.6, 2.11); b.put('greenDoor', 0.95, 2.05, 0.06, 0, 1.03, 2.11); b.stop(-2.5, 0, 2.5, 0, 2.1); b.stop(-4.2, -1.7, 4.2, -1.7, 0.4); b.stop(-4.2, 1.7, 4.2, 1.7, 0.4);
  }
}
void paint;
