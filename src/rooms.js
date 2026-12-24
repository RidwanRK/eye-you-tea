// More rooms to walk into, after the "Everything in IUT Campus" video: the table tennis room behind the front walkway of
// the Students' Centre, the dining hall under the library with its serving section, and the auditorium. Same rules as in
// interiors.js: local metres, u from the west wall, v from the south wall, y up; drawn only when you are near.
import * as THREE from 'three';
import { seat } from './props.js';
import { box, cylinder, wallGeometry } from './kit.js';
import { room, finish } from './interiors.js';
import { SHELL, TT_OPEN, AUD_DOOR, AUD_GATE } from './buildings.js';
import { cafeteriaWalls, cafeteriaOpenings } from './plaza.js';
import { boardPicture } from './details-art.js';
import { paint } from './vehicles.js';

const CREAM = 0xe9d394, UP = Math.PI / 2, solid = g => (g.index ? g.toNonIndexed() : g);
// lining on the inside of an outer wall e, with the same openings; it covers the heights y0..y1
function lining(k, e, y0, y1, ops, mat, hex, z = -0.3, t = 0.08) {
  const cut = ops.filter(o => o.y < y1 - 0.01 && o.y + o.h > y0 + 0.01).map(o => { const a = Math.max(o.y, y0), b = Math.min(o.y + o.h, y1); return { ...o, y: a - y0, h: b - a, type: 'rect' }; });
  const g = wallGeometry(e.L, y1 - y0, t, cut, { back: true }).translate(0, y0, z); k.batch.add(mat, hex === undefined ? g : paint(g, hex), e.m.clone());
}
// black steel frame with clear glass, in the space of a wall; bars: how many upright bars between the sides
function glazing(k, e, x, y, w, h, bars = 0, glass = true, z = -0.16) {
  const add = (mat, g) => k.batch.add(mat, g, e.m.clone()); if (glass) add('pane', box(w, h, 0.015).translate(x + w / 2, y + h / 2, z));
  for (const yy of [y + 0.03, y + h - 0.03]) add('dark', box(w, 0.06, 0.08).translate(x + w / 2, yy, z)); for (let i = 0; i <= bars + 1; i++) add('dark', box(0.06, h, 0.08).translate(x + 0.03 + (w - 0.06) * i / (bars + 1), y + h / 2, z));
}
const pic = (k, key, w, h, u, v, y, ry) => k.batch.add('boardIn', boardPicture(key, w, h), k.M(u, v, y, ry));
const rod = (k, hex, r, h, u, v, y, r2 = r, n = 10, open = false) => k.batch.add('paintIn', paint(cylinder(r, h, n, open, r2), hex), k.M(u, v, y));
// a set of boxes [w, h, d, x, y, z, colour] standing at (u, v), turned by ry; x to the right, z towards the back of a seat
const set = (k, u, v, y, ry, list) => { for (const [w, h, d, x, yy, z, hex] of list) k.batch.add('paintIn', paint(box(w, h, d).translate(x, yy, z), hex), k.M(u, v, y, ry)); };
const wallFan = (k, u, v, y, ry) => { const m = () => k.M(u, v, y, ry); k.batch.add('dark', box(0.08, 0.3, 0.12).translate(0, -0.1, 0.08), m()); k.batch.add('dark', new THREE.TorusGeometry(0.24, 0.012, 5, 18).toNonIndexed().translate(0, 0, 0.26), m()); for (let i = 0; i < 3; i++) k.batch.add('metal', box(0.08, 0.2, 0.01).translate(0, 0.11, 0.25).rotateZ(i * 2.094), m()); };

// ---------------------------------------------------------------- table tennis room
// White tiles below and yellow paint above, heavy beams on pilasters, large windows to the walkway, three blue tables.
export function tableTennis(col, M) {
  const q = SHELL.stu_s, X0 = 4.85, W = q.L - X0 - 0.68, D = 10.2, dx = (q.bx - q.ax) / q.L, dy = (q.by - q.ay) / q.L, p = (x, d) => [q.ax + dx * x - q.nx * d, q.ay + dy * x - q.ny * d];
  const k = room([p(X0, 0.3), p(X0 + W, 0.3), p(X0 + W, 0.3 + D), p(X0, 0.3 + D)], W, D, col), { bx, pb, skin, level, stop, batch } = k, FL = 0.06, C = 4.4, MID = 2.75;
  bx('hallFloor', W / 2, D / 2 - 0.15, 0, W, FL, D + 0.3); level(FL, 0, W, -0.35, D); stop(2.7, -0.45, 4.15, -0.45, 0.1, 1); // no bicycles through the door
  const ops = TT_OPEN.map(([x, y, w, h]) => ({ x, y, w, h })); lining(k, q, 0, MID, ops, 'tileWall'); lining(k, q, MID, C, [], 'paintIn', CREAM);
  for (const [a, b] of [[[0, 0], [0, D]], [[0, D], [W, D]], [[W, D], [W, 0]]]) { skin(...a, ...b, FL, MID, [], 'tileWall'); const L = Math.hypot(b[0] - a[0], b[1] - a[1]), al = a[1] === b[1]; pb(CREAM, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, MID, al ? L : 0.12, C - MID, al ? 0.12 : L); }
  bx('ceil', W / 2, D / 2, C, W + 0.2, 0.1, D + 0.3);
  // glazing towards the walkway; the door is a glass leaf standing open
  TT_OPEN.forEach(([x, y, w, h], i) => glazing(k, q, x, y, w, h, i === 0 ? 1 : i > 2 ? 1 : 0, i !== 1));
  { const x = TT_OPEN[1][0] - X0, m = () => k.M(x + 0.06, 0.45, FL + 1.25); batch.add('pane', box(0.015, 2.4, 0.86), m()); for (const s of [-1, 1]) { batch.add('dark', box(0.05, 2.45, 0.06).translate(0, 0, s * 0.42), m()); batch.add('dark', box(0.05, 0.07, 0.86).translate(0, s * 1.2, 0), m()); } stop(x + 0.04, 0.1, x + 0.04, 0.85, 0.05); }
  batch.add('board', boardPicture('ttcourt', 0.52, 0.6).translate(TT_OPEN[2][0] + 0.48, 1.75, -0.14), q.m.clone());
  for (const [u, v] of [[0, 0], [W, 0], [0, D], [W, D]]) { bx('tileWall', u, v, FL, 0.2, MID - FL, 0.2); pb(CREAM, u, v, MID, 0.2, C - MID, 0.2); } // close the corners
  // beams with pilasters
  for (const u of [W / 3, 2 * W / 3]) { pb(0xf1e8cc, u, D / 2, C - 0.55, 0.4, 0.55, D); for (const v of [0.02, D - 0.12]) { bx('tileWall', u, v, FL, 0.5, MID - FL, 0.26); pb(0xf1e8cc, u, v, MID, 0.5, C - MID - 0.5, 0.26); stop(u - 0.12, v, u + 0.12, v, 0.14); } }
  // black steel door with white panels in the west wall, and a wooden one in the north wall
  { const v = 5.6; bx('dark', 0.09, v, FL, 0.08, 2.4, 1.3); for (const s of [-0.31, 0.31]) for (const y of [0.15, 1.3]) pb(0xd9d8d2, 0.14, v + s, FL + y, 0.03, 0.95, 0.48); pb(0xa33a2a, 0.15, v, FL + 1.14, 0.03, 0.08, 1.2); }
  pb(0x5a2f1c, 11.6, D - 0.09, FL, 1.0, 2.15, 0.06); pb(0x3a1c10, 11.6, D - 0.08, FL + 2.15, 1.14, 0.08, 0.08);
  // rolled blue mat and a bench along the north wall
  batch.add('paintIn', paint(cylinder(0.24, 3.0, 14, false).rotateZ(UP).translate(1.5, 0.24, 0), 0x2d5f93), k.M(6.6, D - 0.5, FL)); stop(5.3, D - 0.5, 7.9, D - 0.5, 0.25);
  pb(0x7a4a26, 2.4, D - 0.45, FL + 0.42, 2.4, 0.05, 0.36); for (const s of [-1, 1]) pb(0x2a2c2f, 2.4 + s, D - 0.45, FL, 0.05, 0.42, 0.32); stop(1.4, D - 0.45, 3.4, D - 0.45, 0.2); for (const s of [-0.85, -0.28, 0.28, 0.85]) seat(col, k.M(2.4 + s, D - 0.45, FL), 0, 0.47, 0, [0, 1]);
  for (const [u, v, a, s] of [[2.7, 4.3, 0.04, 1], [7.35, 5.7, -0.03, 2], [12.0, 4.2, 0.02, 3]]) ttTable(k, u, v, FL, a, s);
  for (const u of [1.6, 7.35, 12.9]) for (const v of [2.8, 7.4]) { bx('tube', u, v, C - 0.07, 0.08, 0.05, 1.25); k.fans.push(k.M(u + 0.9, v, C - 0.6)); }
  pic(k, 'notice', 0.42, 0.53, 9.4, D - 0.075, FL + 1.75, 0);
  col.addOccluders([{ poly: [p(X0, 0), p(X0, 0.3 + D), p(X0 + W, 0.3 + D), p(X0 + W, 0)], h: 5.4 }, { poly: [p(0, 0.15), p(TT_OPEN[1][0], 0.15)], h: 5.4 }, { poly: [p(TT_OPEN[2][0], 0.15), p(q.L, 0.15)], h: 5.4 }, { room: k.ring(0, W, 0, D), top: C - 0.55 }].flatMap(o => (o.poly?.length === 4 ? [0, 1, 2].map(i => ({ poly: [o.poly[i], o.poly[i + 1]], h: o.h })) : [o])));
  return finish(k, M, W / 2, D / 2, 65);
}
function ttTable(k, u, v, FL, a, seed) { // 2.74 x 1.525 m, long side along v
  const NAVY = 0x1b2a55, RED = 0xb4453a, WHITE = 0xeef0ee, list = [[1.525, 0.035, 2.74, 0, 0.745, 0, NAVY], [1.5, 0.05, 2.7, 0, 0.705, 0, 0x14161c]];
  for (const s of [-1, 1]) { list.push([0.02, 0.003, 2.74, s * 0.752, 0.765, 0, WHITE], [1.525, 0.003, 0.02, 0, 0.765, s * 1.36, WHITE]); for (const z of [0.35, 1.12]) { for (const x of [-0.6, 0.6]) list.push([0.045, 0.62, 0.045, x, 0.37, s * z, RED], [0.05, 0.09, 0.07, x, 0.045, s * z, 0x1b1c1e]); list.push([1.2, 0.04, 0.04, 0, 0.62, s * z, RED], [1.2, 0.035, 0.035, 0, 0.22, s * z, RED]); } for (const x of [-0.6, 0.6]) list.push([0.035, 0.035, 0.77, x, 0.22, s * 0.735, RED]); }
  list.push([0.006, 0.003, 2.74, 0, 0.7652, 0, WHITE], [1.83, 0.02, 0.012, 0, 0.91, 0, WHITE]); for (const s of [-1, 1]) list.push([0.03, 0.18, 0.03, s * 0.9, 0.84, 0, 0x202226]);
  // a bat or two and a ball, left on the table
  list.push([0.03, 0.02, 0.1, 0.3, 0.775, 0.93 * (seed % 2 ? 1 : -1), 0xa9763e]); set(k, u, v, FL, a, list);
  k.batch.add('mesh', new THREE.PlaneGeometry(1.8, 0.14).toNonIndexed().translate(0, 0.835, 0), k.M(u, v, FL, a)); rod(k, seed % 2 ? 0xb32a24 : 0x17181a, 0.08, 0.016, u + 0.3, v + 0.8 * (seed % 2 ? -1 : 1), FL + 0.766, 0.08, 14); k.batch.add('paintIn', paint(solid(new THREE.SphereGeometry(0.02, 8, 6)).translate(-0.35, 0.785, 0.5), 0xf08a2a), k.M(u, v, FL, a));
  for (const s of [-1, 1]) k.stop(u + s * 0.36, v - 0.98, u + s * 0.36, v + 0.98, 0.4);
}

// ---------------------------------------------------------------- dining hall
// Cream walls with tall dark windows in two tiers, square columns under a boarded ceiling, green tables with green shell
// seats on blue or orange beams. North of it, through a wide opening, the serving section: steel counter, pots, tray rack.
export function diningHall(poly, col, M) {
  const W = 39, D = 39.5, k = room(poly, W, D, col), { bx, pb, slab, skin, level, stop, batch } = k, FL = 0.9, F = FL + 0.012, C = 5.3, U0 = 6.42, U1 = 33.6, V0 = 5.42, V1 = 23.1, S0 = 17.2, S1 = 30.2, walls = cafeteriaWalls(k);
  slab('hallFloor', FL - 0.1, F, 6, 34, 5, V1 + 0.1); slab('hallFloor', FL - 0.1, F, S0, U1, V1 + 0.1, S1); slab('plank', C, C + 0.1, 6.05, 33.95, 5.05, V1 + 0.1); slab('plank', C, C + 0.1, S0, U1, V1 + 0.1, S1);
  level(FL, 5.9, 34.05, 4.95, V1 + 0.2); level(FL, S0, U1, V1, S1);
  for (const [n, e] of Object.entries(walls)) {
    const ops = cafeteriaOpenings(e.L, n); lining(k, e, FL, C, ops, 'paintIn', CREAM);
    for (const o of ops) { if (!o.open) { glazing(k, e, o.x, o.y, o.w, o.h, 1, false, -0.2); continue; } // the doors: two glass leaves folded back into the hall
      for (const s of [-1, 1]) { const x = o.x + (s < 0 ? 0.04 : o.w - 0.04), at = g => batch.add('dark', g, e.m.clone()); const lw = o.w / 2 - 0.06, zm = -0.41 - lw / 2; batch.add('pane', box(0.012, 2.4, lw).translate(x, FL + 1.24, zm), e.m.clone()); for (const z of [-0.43, -0.4 - lw]) at(box(0.05, 2.46, 0.05).translate(x, FL + 1.24, z)); for (const y of [0.05, 1.05, 2.44]) at(box(0.05, 0.06, lw).translate(x, FL + y, zm)); const p = z => { const w = new THREE.Vector3(x, 0, z).applyMatrix4(e.m); return [w.x, -w.z]; }; col.addWall(...p(-0.4), ...p(-0.36 - lw), 0.04); } }
  }
  col.storey(-1, 3.5); // the library is upstairs
  // north side: a wall with the wide opening, and the serving section behind it
  const O0 = 21.6, O1 = 32.2, LINT = 3.5; const cream = (u0, v0, u1, v1, doors = []) => { const L = Math.hypot(u1 - u0, v1 - v0), al = v0 === v1; let s = 0; for (const [a, b, h] of [...doors, [L, L, 0]]) { const mid = (s + a) / 2, w = a - s; if (w > 0.02) { pb(CREAM, al ? u0 + mid : u0, al ? v0 : v0 + mid, FL, al ? w + 0.3 : 0.14, C - FL, al ? 0.14 : w + 0.3); stop(al ? u0 + s : u0, al ? v0 : v0 + s, al ? u0 + a : u0, al ? v0 : v0 + a, 0.09); } if (h) pb(CREAM, al ? u0 + (a + b) / 2 : u0, al ? v0 : v0 + (a + b) / 2, FL + h, al ? b - a : 0.14, C - FL - h, al ? 0.14 : b - a); s = b; } };
  cream(U0 - 0.1, V1, U1 + 0.1, V1, [[O0 - U0 + 0.1, O1 - U0 + 0.1, LINT]]); cream(S0, V1, S0, S1); cream(S0, S1, U1, S1); cream(U1, V1, U1, S1);
  for (const u of [O0 + 0.05, O1 - 0.05]) { bx('tileWall', u, V1, FL, 0.75, C - FL, 0.75); stop(u, V1, u + 0.01, V1, 0.42); }
  // columns, in line with those of the library above
  for (const u of [13, 20, 27]) for (const v of [12.5, 20]) { pb(CREAM, u, v, FL, 0.85, C - FL, 0.85); pb(0xa79f8c, u, v, FL, 0.9, 0.14, 0.9); stop(u, v, u + 0.01, v, 0.55); }
  pic(k, 'exit', 0.4, 0.17, 13, 12.06, FL + 2.3, Math.PI); pb(0x1f7a58, 20, 12.05, FL + 2.1, 0.42, 0.2, 0.03);
  // tables with four seats each
  const GREEN = 0x6f9e1f, SEAT = 0x5c8a1c, shell = (x, z, s) => { const o = [[0.42, 0.035, 0.36, x, 0.45, z, SEAT], [0.42, 0.05, 0.05, x, 0.47, z - s * 0.17, SEAT]]; for (const [y, dz, h] of [[0.53, 0.19, 0.13], [0.65, 0.22, 0.13], [0.77, 0.235, 0.12]]) o.push([0.44 - (y > 0.7 ? 0.04 : 0), h, 0.03, x, y, z + s * dz, SEAT]); for (const q of [-1, 1]) o.push([0.03, 0.09, 0.32, x + q * 0.205, 0.49, z, SEAT]); return o; };
  for (let r = 0; r < 4; r++) for (let i = 0; i < 7; i++) {
    const u = 10.9 + i * 3.3, v = [7.45, 10.3, 14.85, 17.6][r], B = (i * 3 + r) % 5 === 1 ? 0xd06a24 : 0x2f6fb0, l = [[1.55, 0.04, 0.76, 0, 0.75, 0, GREEN], [1.5, 0.05, 0.05, 0, 0.7, 0, B]];
    for (const s of [-1, 1]) { l.push([1.5, 0.06, 0.07, 0, 0.4, s * 0.76, B], [0.06, 0.05, 1.5, s * 0.52, 0.36, 0, B], [0.06, 0.38, 0.06, s * 0.52, 0.56, 0, B]); for (const t of [-1, 1]) { l.push([0.07, 0.4, 0.07, s * 0.6, 0.2, t * 0.76, B]); l.push(...shell(s * 0.38, t * 0.76, t)); seat(col, k.M(u, v, F), s * 0.38, 0.468, t * 0.76, [0, -t]); } }
    set(k, u, v, F, 0, l); stop(u - 0.4, v, u + 0.4, v, 0.36); for (const s of [-1, 1]) stop(u - 0.52, v + s * 0.8, u + 0.52, v + s * 0.8, 0.2);
    if ((i * 5 + r * 3) % 4 === 0) { rod(k, 0xc9cdcf, 0.12, 0.02, u - 0.35, v + 0.16, F + 0.77, 0.14, 16); rod(k, 0xe3b83c, 0.06, 0.02, u - 0.35, v + 0.16, F + 0.785, 0.07, 10); rod(k, 0xd9e2e4, 0.03, 0.11, u - 0.1, v + 0.2, F + 0.77, 0.036, 10); }
  }
  // scraps by the first tables, for the cats (see cats.js)
  for (const [du, dv, h] of [[0, 0, 0x7a3318], [0.16, -0.1, 0xc8662a], [-0.2, 0.12, 0x6b2c14], [0.32, 0.1, 0x7a3318], [0.05, 0.24, 0xd8a24a]]) pb(h, CAT_SCRAPS[0] + du, CAT_SCRAPS[1] + dv, F, 0.05, 0.015, 0.03, du * 9);
  // lights, fans, loudspeakers, a television
  for (let i = 0; i < 4; i++) for (const v of [8.9, 16.2, 21.6]) bx('tube', 9.6 + i * 7, v, C - 0.05, 1.3, 0.05, 0.16);
  for (const u of [9.5, 16.5, 23.5, 30.5]) for (const v of [8.6, 16.3]) k.fans.push(k.M(u, v, C - 1.0)); for (const u of [9.5, 16.5, 23.5, 30.5]) for (const v of [8.6, 16.3]) rod(k, 0xe8e6da, 0.012, 0.8, u, v, C - 0.8, 0.012, 5);
  for (const u of [11.2, 17.9]) { bx('dark', u, V1 - 0.18, FL + 2.75, 0.3, 0.2, 0.2); wallFan(k, u + 1.6, V1 - 0.08, FL + 2.6, 0); } wallFan(k, 9.2, V1 - 0.08, FL + 2.6, 0);

  // ---- serving section: counter along the north wall, rail for the queue, rack of trays, pots
  const cv = 28.4, c0 = 19.4, c1 = 31.8, cm = (c0 + c1) / 2, ST = 0x8f9699; pb(0x5d6468, cm, cv, FL, c1 - c0, 0.86, 0.8); pb(0xaab1b4, cm, cv, FL + 0.86, c1 - c0 + 0.08, 0.05, 0.9); pb(0xaab1b4, cm, cv - 0.62, FL + 0.78, c1 - c0, 0.03, 0.3); for (let u = c0; u <= c1; u += 1.55) pb(0x3f4548, u, cv - 0.405, FL + 0.02, 0.02, 0.82, 0.01); stop(c0, cv, c1, cv, 0.5);
  for (const [u, r, h] of [[20.4, 0.34, 0.34], [21.35, 0.3, 0.3], [22.4, 0.42, 0.22], [24.6, 0.36, 0.2], [26.2, 0.3, 0.28], [27.6, 0.38, 0.2]]) { rod(k, ST, r, h, u, cv + 0.12, FL + 0.91, r, 20); rod(k, 0xc3c9cb, r + 0.02, 0.03, u, cv + 0.12, FL + 0.91 + h, r * 0.9, 20); rod(k, 0x4a4f52, 0.03, 0.05, u, cv + 0.12, FL + 0.94 + h, 0.03, 8); }
  for (const u of [29.2, 30.1, 31.0]) { pb(0xc3c9cb, u, cv, FL + 0.91, 0.7, 0.05, 0.55); pb([0xe6d9a8, 0xa8521e, 0x6f8f2f][Math.round(u - 29.2)], u, cv, FL + 0.95, 0.6, 0.015, 0.45); }
  { const v = 26.9, u0 = 20.6, u1 = 30.4; for (const y of [0.5, 0.95]) bx('steel', (u0 + u1) / 2, v, FL + y, u1 - u0, 0.05, 0.05); for (let i = 0; i <= 5; i++) bx('steel', u0 + (u1 - u0) * i / 5, v, FL, 0.05, 0.97, 0.05); stop(u0, v, u1, v, 0.05); }
  { const u = 22.5, v = 24.4; for (const a of [-0.55, 0.55]) for (const b of [-0.3, 0.3]) bx('metal', u + a, v + b, FL, 0.04, 2.05, 0.04); for (let j = 0; j < 9; j++) { bx('metal', u, v, FL + 0.15 + j * 0.23, 1.14, 0.015, 0.02); for (const b of [-0.3, 0.3]) bx('metal', u, v + b, FL + 0.15 + j * 0.23, 1.14, 0.02, 0.02); for (let i = 0; i < 3; i++) if ((i + j * 2) % 4) pb(ST, u - 0.36 + i * 0.36, v, FL + 0.17 + j * 0.23, 0.3, 0.03 + ((i + j) % 3) * 0.025, 0.5); } stop(u - 0.35, v, u + 0.35, v, 0.32); }
  slab('tileWall', FL, FL + 1.75, S0 + 0.07, U1 - 0.07, S1 - 0.16, S1 - 0.07); pb(0xd9c08c, (S0 + U1) / 2, S1 - 0.13, FL + 1.75, U1 - S0 - 0.2, 0.05, 0.1);
  pic(k, 'serving', 1.2, 0.42, 21.4, S1 - 0.075, FL + 2.3, 0); pic(k, 'clock', 0.42, 0.42, 24.2, S1 - 0.075, FL + 3.1, 0); bx('dark', 25.6, S1 - 0.35, FL + 2.55, 0.75, 0.5, 0.4); wallFan(k, 27.4, S1 - 0.08, FL + 2.5, 0); wallFan(k, 23.2, S1 - 0.08, FL + 2.5, 0);
  for (const u of [21.4, 26.6, 30.6]) { bx('tube', u, S1 - 0.12, FL + 2.72, 1.2, 0.05, 0.05); bx('tube', u, 26.2, C - 0.05, 1.3, 0.05, 0.16); } for (const u of [22.6, 28.6]) k.fans.push(k.M(u, 25.6, C - 1.0));

  col.storey(); const at = k.at; col.addOccluders([...[13, 20, 27].flatMap(u => [12.5, 20].map(v => ({ poly: k.ring(u - 0.42, u + 0.42, v - 0.42, v + 0.42), h: C }))), { poly: [at(6, V1), at(O0, V1)], h: C }, { poly: [at(O1, V1), at(34, V1)], h: C }, { poly: [at(S0, V1), at(S0, S1), at(U1, S1), at(U1, V1)].slice(0, 2), h: C }, { poly: [at(S0, S1), at(U1, S1)], h: C }, { poly: [at(U1, S1), at(U1, V1)], h: C }, { room: k.ring(5.9, 34.05, 4.95, V1), top: C - 0.12 }, { room: k.ring(S0, U1, V1, S1), top: C - 0.12 }]);
  return finish(k, M, 20, 16, 48);
}
export const CAT_SCRAPS = [9.05, 11.9]; // where the leftovers lie on the dining hall floor

// ---------------------------------------------------------------- auditorium
// In from the plaza: up the steps between the arches, through the gate in the north end of the porch, and left out of a small
// lobby. The stage is at the north end: wooden front, red carpet, black curtains, a white
// screen on either side. Blue armchairs with white covers in front, then rows of chairs, then wooden chairs in close rows
// back to the south wall. That wall, after a photograph taken from the stage: dark wooden slats, white columns, and in the
// middle the projection room looking over the hall through a band of windows; a tall dark door at each end. A white
// ceiling with long lines of light across it, air conditioners on the side walls.
export function auditoriumHall(poly, col, M) {
  const W = 40, D = 38.8, k = room(poly, W, D, col), { bx, pb, slab, skin, level, stop, batch, at } = k, FL = 0.75, F = FL + 0.012, C = 10.2, U0 = 4.95, U1 = 35.35, V0 = 4.95, V1 = 37.9, P0 = 12, P1 = 28, VF = 29.4, VW = 31, TOP = FL + 1.0, q = SHELL.aud_e;
  const WALL = 0xe3d7a6, WOOD = 0x3b2a20, INK = 0x15171b, NIGHT = 0x27313b;
  const plate = (hex, u0, u1, v0, v1, y0, y1) => pb(hex, (u0 + u1) / 2, (v0 + v1) / 2, y0, u1 - u0, y1 - y0, v1 - v0);
  plate(0xa99c84, U0 - 0.2, 35.5, V0 - 0.2, V1 + 0.1, FL - 0.1, F); level(FL, U0 - 0.2, 36.25, V0 - 0.2, V1 + 0.2); plate(0xeeeeea, U0 - 0.2, 36, V0 - 0.2, V1 + 0.2, C, C + 0.1);
  // side walls: dark boards between pairs of cream pilasters, a band of dark cloth high up; cream below
  const door = { x: q.door - AUD_DOOR.w / 2, y: FL, w: AUD_DOOR.w, h: AUD_DOOR.h }; lining(k, q, FL, C, [door], 'plank', undefined, -0.3, 0.1);
  skin(U0, V0, U0, V1, FL, C, [], 'plank'); skin(U0 - 0.1, V0, 36, V0, FL, C, [], 'dark'); skin(U0, V1, 36, V1, FL, C, [], 'plank');
  for (const [u, s] of [[U0 + 0.12, 1], [U1 - 0.02, -1]]) for (let v = 7.4; v < 30; v += 4.6) {
    for (const d of [-0.5, 0.5]) pb(WALL, u, v + d, FL, 0.22, C - FL, 0.42); pb(NIGHT, u - s * 0.04, v + 2.3, FL + 3.6, 0.06, 3.6, 2.9); if (s > 0) pb(WALL, u - s * 0.02, v + 2.3, FL, 0.1, 1.1, 3.4);
  }
  // from the lobby: an open wooden frame; opposite, a pair of doors that stays shut
  { const m = q.m, add = (hex, w, h, d, x, y, z) => batch.add('paintIn', paint(box(w, h, d).translate(x, y, z), hex), m.clone()), x0 = door.x, x1 = door.x + door.w; for (const x of [x0 + 0.04, x1 - 0.04]) add(0x4a2c18, 0.08, door.h, 0.5, x, FL + door.h / 2, -0.2); add(0x4a2c18, door.w, 0.08, 0.5, (x0 + x1) / 2, FL + door.h - 0.04, -0.2);
    batch.add('boardIn', boardPicture('exit', 0.6, 0.25).rotateY(Math.PI).translate((x0 + x1) / 2, FL + door.h + 0.25, -0.42), m.clone()); }
  for (const [u, v, ry] of [[U0 + 0.07, 26.6, UP]]) { pb(0x3a2214, u, v, FL, 0.1, 2.5, 2.3); for (const s of [-0.55, 0.55]) pb(0x5a3820, u + (ry > 0 ? 0.03 : -0.03), v + s, FL + 0.02, 0.1, 2.36, 1.04); pic(k, 'exit', 0.6, 0.25, u + (ry > 0 ? 0.07 : -0.07), v, FL + 2.78, ry); }

  lobby(k, q, FL, col);

  // ---- stage
  plate(0x9c1f38, P0, P1, VF, V1, TOP - 0.04, TOP + 0.012); slab('woodIn', FL, TOP - 0.03, P0, P1, VF, VF + 0.1); plate(0x6a4424, P0 - 0.03, P1 + 0.03, VF - 0.03, VF + 0.12, TOP - 0.05, TOP + 0.015); level(TOP, P0 - 0.05, P1 + 0.05, VF, V1);
  stop(P0, VF - 0.02, P1, VF - 0.02, 0.05); // the edge of the stage: up by the steps, not through it
  plate(INK, P0, P1, V1 - 0.35, V1 - 0.28, TOP, 8.2); for (let u = P0 + 0.2; u < P1; u += 0.4) pb(0x0e1013, u, V1 - 0.4, TOP, 0.18, 6.4, 0.06); stop(P0, V1 - 0.4, P1, V1 - 0.4, 0.1);
  for (const [u, s] of [[P0, 1], [P1, -1]]) { plate(INK, u - 0.06, u + 0.06, VW, V1, TOP, 8.2); for (const v of [32.6, 34.6]) plate(INK, Math.min(u, u + s * 1.5), Math.max(u, u + s * 1.5), v, v + 0.06, TOP, 7.6); stop(u, VW + 0.1, u, V1, 0.1); }
  for (const [a, b] of [[U0 - 0.1, P0], [P1, 36]]) { plate(WALL, a, b, VW, VW + 0.16, FL, C); stop(a, VW + 0.08, b, VW + 0.08, 0.1); } plate(NIGHT, P0, P1, VW, VW + 0.16, 7.6, C); // the wall round the stage
  { // wooden lattice under the stage ceiling, with its lights
    for (let v = 31.6; v < 37; v += 0.62) pb(0x5b4128, 20, v, 7.2, P1 - P0, 0.12, 0.05); for (let u = P0 + 0.4; u < P1; u += 0.8) pb(0x5b4128, u, 34.3, 7.2, 0.05, 0.12, 5.6); for (const u of [14, 18, 22, 26]) bx('tube', u, 31.5, 7.45, 1.5, 0.06, 0.12);
    for (const u of [14.5, 17, 23, 25.5]) { rod(k, 0x1b1c1f, 0.1, 0.24, u, 32, 6.92, 0.13); batch.add('glow', solid(new THREE.CircleGeometry(0.09, 12)).rotateX(UP), k.M(u, 32, 6.91)); } }
  // screen at the back, emblems, lectern, a table with chairs, loudspeakers
  pb(0xe9ebea, 20, V1 - 0.5, TOP + 1.9, 5.2, 3.2, 0.04); pb(INK, 20, V1 - 0.52, TOP + 5.08, 5.4, 0.12, 0.1); pic(k, 'crest', 0.95, 1.47, 16.2, V1 - 0.52, TOP + 3.6, 0); pic(k, 'globe', 1.3, 1.3, 23.8, V1 - 0.52, TOP + 3.6, 0);
  set(k, 16.4, 31.3, TOP + 0.012, 0, [[0.7, 1.08, 0.45, 0, 0.54, 0, 0x8a5a2c], [0.78, 0.05, 0.55, 0, 1.12, 0.02, 0x6f4520], [0.8, 0.08, 0.6, 0, 0.04, 0, 0x6f4520], [0.015, 0.28, 0.015, 0.12, 1.28, -0.02, 0x1c1d1f]]); pic(k, 'crest', 0.32, 0.5, 16.4, 31.065, TOP + 0.68, 0); stop(16.2, 31.3, 16.6, 31.3, 0.3);
  set(k, 21.5, 33.4, TOP + 0.012, 0, [[2.6, 0.05, 0.75, 0, 0.75, 0, 0x7a4d28], [2.5, 0.68, 0.04, 0, 0.4, 0.3, 0x6a4022]]); stop(20.5, 33.4, 22.5, 33.4, 0.38); for (const u of [20.6, 21.5, 22.4]) armchair(k, u, 34.4, TOP + 0.012, Math.PI);
  for (const u of [P0 - 0.9, P1 + 0.9]) { bx('dark', u + (u < 20 ? -2.3 : 2.3), VW - 0.45, FL, 0.7, 1.5, 0.6); stop(u + (u < 20 ? -2.3 : 2.3), VW - 0.45, u + (u < 20 ? -2.29 : 2.31), VW - 0.45, 0.4); }
  // steps at both ends of the stage, along the wall, with a wooden rail
  for (const s of [-1, 1]) { const e = s < 0 ? P0 : P1, n = 5, run = 0.42, foot = e + s * n * run; for (let i = 0; i < n; i++) { const a = e + s * i * run, b = e + s * (i + 1) * run; slab('woodIn', FL, TOP - (i + 1) * (TOP - FL) / (n + 1), Math.min(a, b), Math.max(a, b), VF + 0.12, VW - 0.02); }
    col.addFloor(...at(foot + s * 0.1, 30.2), ...at(e, 30.2), 0.8, FL, TOP); stop(foot, VF + 0.06, e, VF + 0.06, 0.06);
    batch.add('woodIn', box(0.07, 0.08, Math.hypot(n * run + 0.3, 1)).rotateX(Math.atan2(1, n * run + 0.3)).rotateY(s * UP), k.M((e + foot) / 2, VW - 0.1, (FL + TOP) / 2 + 0.95)); }
  // white screens on the walls beside the stage, clocks
  for (const [u, c] of [[8.1, 11.0], [31.9, 29.0]]) { pb(0x1c1e21, u, VW - 0.03, FL + 3.1, 4.3, 3.0, 0.05); pb(0xf0f2f2, u, VW - 0.06, FL + 3.2, 4.1, 2.8, 0.05); pic(k, 'clock', 0.55, 0.55, c, VW - 0.02, FL + 3.4, 0); }

  // ---- seats
  for (const [a, b] of [[8.4, 18.4], [21.6, 31.6]]) {
    const m = (a + b) / 2, w = b - a; for (const [r, v] of [27.1, 25.9].entries()) { const n = 11; for (let i = 0; i < n; i++) armchair(k, a + (i + 0.5) * w / n, v, F, 0, r); stop(a + 0.2, v, b - 0.2, v, 0.45); }
    for (const v of [24.5, 23.3, 22.1]) { const n = 15; for (let i = 0; i < n; i++) stackChair(k, a + (i + 0.5) * w / n, v, F, true); stop(a + 0.1, v, b - 0.1, v, 0.36); }
    for (let v = 20.8; v > 6.6; v -= 0.9) { const n = 18; for (let i = 0; i < n; i++) woodChair(k, a + (i + 0.5) * w / n, v, F); stop(a + 0.1, v, b - 0.1, v, 0.3); }
    void m;
  }
  for (const v of [20.8, 19.9]) { for (const u of [7.35, 7.9]) stackChair(k, u, v, F, false); stop(7.15, v, 8.4, v, 0.3); } // a few black chairs brought in beside the west block
  // red runner down the middle, from the back of the hall to the stage
  plate(0xa81f34, 19.2, 20.8, 6, VF - 0.6, F, F + 0.008); for (const u of [19.28, 20.72]) plate(0xc9a45a, u - 0.06, u + 0.06, 6, VF - 0.6, F + 0.004, F + 0.012);

  // ---- the back (south) wall: dark slats, white columns, the projection room's windows, a door at each end
  {
    const BW = V0 + 0.06, SLAT = 0x5a3220, LIGHT = 0x9a6439, GLASS = 0x7d8584, COL = 0xebe7dc, Y0 = FL + 2.2, Y1 = FL + 3.7;
    const cols = [12.3, 15.25, 16.4, 23.9, 25.05, 28.0], doors = [[6.4, 7.95], [31.2, 32.45]], DH = FL + 5.3; // DH: top of the dark glass over the doors
    for (const u of cols) { pb(COL, u, BW + 0.15, FL, 0.5, C - FL, 0.3); stop(u - 0.2, BW + 0.2, u + 0.2, BW + 0.2, 0.12); }
    // the projection room: wooden front, windows between the columns with light wooden frames, a beam over them
    plate(LIGHT, 12.55, 27.75, BW, BW + 0.04, FL, Y0);
    for (const [a, b] of [[12.55, 15.0], [15.5, 16.15], [16.65, 23.65], [24.15, 24.8], [25.3, 27.75]]) {
      plate(GLASS, a, b, BW, BW + 0.02, Y0, Y1); bx('pane', (a + b) / 2, BW + 0.08, Y0, b - a, Y1 - Y0, 0.015);
      const n = Math.max(1, Math.round((b - a) / 1.75)); for (let i = 0; i <= n; i++) pb(LIGHT, a + (b - a) * i / n, BW + 0.06, Y0, 0.07, Y1 - Y0, 0.06);
      pb(LIGHT, (a + b) / 2, BW + 0.06, Y0 - 0.06, b - a, 0.08, 0.1);
    }
    pb(LIGHT, 20.15, BW + 0.08, Y1, 15.2, 0.22, 0.16);
    // the doors: two dark leaves in a white frame, a white transom, dark glass above it
    for (const [a, b] of doors) {
      const m = (a + b) / 2, w = b - a; pb(0x1d1916, m, BW + 0.02, FL, w, 2.5, 0.04); pb(0x0f0d0c, m, BW + 0.045, FL + 0.05, 0.02, 2.4, 0.01); pb(0x161b1f, m, BW + 0.02, FL + 2.62, w, DH - FL - 2.62, 0.04);
      for (const u of [a - 0.05, b + 0.05]) pb(COL, u, BW + 0.05, FL, 0.1, DH - FL + 0.1, 0.1); pb(COL, m, BW + 0.05, FL + 2.5, w + 0.2, 0.12, 0.1); pb(COL, m, BW + 0.05, DH, w + 0.2, 0.1, 0.1);
    }
    // slats over the rest of the wall: up from the floor, or from the beam over the windows, or from over a door
    for (let u = U0 + 0.15; u < U1 - 0.05; u += 0.3) {
      if (cols.some(c => Math.abs(u - c) < 0.3)) continue;
      const y = doors.some(([a, b]) => u > a - 0.15 && u < b + 0.15) ? DH + 0.1 : u > 12.5 && u < 27.8 ? Y1 + 0.22 : FL;
      pb(SLAT, u, BW + 0.02, y, 0.22, C - y, 0.04);
    }
  }
  // air conditioners on the side walls, under the band of cloth
  for (const v of [9.7, 18.9]) { pb(0xf2f2ef, U0 + 0.27, v, FL + 3.0, 0.24, 0.32, 1.0); pb(0xf2f2ef, U1 - 0.17, v, FL + 3.0, 0.24, 0.32, 1.0); }
  // ---- ceiling: white boards sloping a little, a line of light along each step, right across the hall
  for (let v = 6.4; v < 30.5; v += 2.4) { batch.add('ceil', box(30.6, 0.06, 2.3).rotateX(0.3), k.M(20.2, v, C - 0.55)); for (let u = 5.75; u < 35; u += 1.3) bx('tube', u, v + 1.12, C - 0.86, 1.2, 0.05, 0.1); }

  // what the camera cannot pass: the four walls, with the entrance left open, and the ceilings
  const along = x => { const p = new THREE.Vector3(x, 0, -0.2).applyMatrix4(q.m); return [p.x, -p.z]; };
  col.addOccluders([[at(4.4, 4.4), at(4.4, 38.6)], [at(4.4, 4.4), at(36, 4.4)], [along(0), along(door.x)], [along(door.x + door.w), along(q.L)], [at(U0, VW), at(P0, VW)], [at(P1, VW), at(36, VW)]].map(p => ({ poly: p, h: 12 })).concat([{ poly: [at(P0, V1 - 0.4), at(P1, V1 - 0.4)], h: 12 }, { room: k.ring(U0 - 0.2, 36.1, V0 - 0.2, V1), top: C - 1 }]));
  return finish(k, M, 21, 18, 52);
}
// The lobby, in the space of the plaza front: x northwards, z towards the plaza.
function lobby(k, q, FL, col) {
  const { m, x: X, depth } = q.lobby, X1 = X + 4.4, Z0 = -depth + 0.02, Z1 = -0.77, H = FL + 3.7, g0 = -0.75 - (depth - 0.75 - AUD_GATE.w) / 2, g1 = g0 - AUD_GATE.w, d0 = q.door + depth - AUD_DOOR.w / 2, d1 = d0 + AUD_DOOR.w;
  const WALL = 0xe3d7a6, TIMBER = 0x4a2c18, LEAF = 0x6b3f22, p = (x, z) => { const v = new THREE.Vector3(x, 0, z).applyMatrix4(m); return [v.x, -v.z]; };
  const b = (hex, x0, x1, y0, y1, z0, z1, mat = 'paintIn') => { const g = box(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); k.batch.add(mat, mat === 'paintIn' ? paint(g, hex) : g, m.clone()); };
  const sign = (key, w, h, x, y, z, turn) => k.batch.add('boardIn', boardPicture(key, w, h).rotateY(turn).translate(x, y, z), m.clone()), stop = (x0, z0, x1, z1, r) => col.addWall(...p(x0, z0), ...p(x1, z1), r);
  b(0xa99c84, X, X1, FL - 0.1, FL + 0.012, Z0 - 0.02, Z1 + 0.02); b(0xa99c84, X - 0.3, X, FL - 0.1, FL + 0.012, g1, g0); b(0xa99c84, d0, d1, FL - 0.1, FL + 0.011, Z0 - 0.6, Z0); // with a sill in each doorway
  b(0, X, X1, H, H + 0.1, Z0, Z1, 'ceil'); const mid = (Z0 + Z1) / 2; col.addFloor(...p(X - 0.5, mid), ...p(X1, mid), (Z1 - Z0) / 2 + 0.1, FL);
  // cream walls: round the gate, along the plaza side, at the far end, and round the way into the hall
  for (const [z0, z1, y0, y1] of [[g0, Z1, FL, H], [Z0, g1, FL, H], [g1, g0, FL + AUD_GATE.h, H]]) b(WALL, X, X + 0.05, y0, y1, z0, z1);
  for (const [x0, x1, y0, y1] of [[X, d0, FL, H], [d1 - 0.07, X1, FL, H], [d0, d1, FL + AUD_DOOR.h - 0.04, H]]) b(WALL, x0, x1, y0, y1, Z0 - 0.02, Z0 + 0.04);
  b(WALL, X, X1, FL, H, Z1 - 0.04, Z1 + 0.02); b(WALL, X1 - 0.06, X1 + 0.04, FL, H, Z0, Z1); stop(X, Z1, X1, Z1, 0.08); stop(X1, Z0, X1, Z1, 0.08);
  for (const [x0, x1, z0, z1] of [[X + 0.05, X1 - 0.06, Z1 - 0.06, Z1 - 0.04], [X1 - 0.08, X1 - 0.06, Z0, Z1], [d1 + 0.08, X1 - 0.06, Z0 + 0.04, Z0 + 0.06]]) b(TIMBER, x0, x1, FL, FL + 0.95, z0, z1); // wooden dado
  // the gate: dark frame, two panelled leaves standing open into the lobby
  for (const z of [g0 - 0.04, g1 + 0.04]) b(TIMBER, X - 0.34, X + 0.08, FL, FL + AUD_GATE.h, z - 0.04, z + 0.04); b(TIMBER, X - 0.34, X + 0.08, FL + AUD_GATE.h - 0.08, FL + AUD_GATE.h, g1, g0);
  for (const [z, s] of [[g0 - 0.1, -1], [g1 + 0.1, 1]]) {
    const w = AUD_GATE.w / 2 - 0.09, a = X + 0.08; b(LEAF, a, a + w, FL + 0.02, FL + AUD_GATE.h - 0.1, z - 0.025, z + 0.025); for (const [y0, y1] of [[0.18, 0.95], [1.2, 2.2]]) for (const e of [-1, 1]) b(TIMBER, a + 0.14, a + w - 0.14, FL + y0, FL + y1, z + e * 0.027 - 0.006, z + e * 0.027 + 0.006);
    b(0xb9a04a, a + w - 0.1, a + w - 0.06, FL + 0.95, FL + 1.25, z + s * 0.04 - 0.03, z + s * 0.04 + 0.03); stop(a, z, a + w, z, 0.04);
  }
  sign('exit', 0.6, 0.25, X + 0.06, FL + AUD_GATE.h + 0.3, (g0 + g1) / 2, UP); sign('notice', 0.5, 0.63, X1 - 0.07, FL + 1.7, mid - 0.7, -UP); sign('crest', 0.5, 0.78, X1 - 0.07, FL + 2.1, mid + 0.5, -UP);
  for (const x of [X + 1.4, X + 3.2]) b(0, x - 0.6, x + 0.6, H - 0.07, H - 0.02, mid - 0.04, mid + 0.04, 'tube');
  b(0x7a4a26, X + 2.2, X1 - 0.4, FL + 0.42, FL + 0.47, Z1 - 0.5, Z1 - 0.1); for (const x of [X + 2.35, X1 - 0.6]) b(0x2a2c2f, x, x + 0.05, FL, FL + 0.42, Z1 - 0.46, Z1 - 0.14); stop(X + 2.4, Z1 - 0.3, X1 - 0.6, Z1 - 0.3, 0.2); for (const s of [-0.55, 0, 0.55]) seat(col, m, (X + 1.8 + X1) / 2 + s, FL + 0.47, Z1 - 0.3, [0, -1]); // bench
  col.addOccluders([{ poly: [p(X - 0.15, -0.8), p(X - 0.15, g0)], h: 12 }, { poly: [p(X - 0.15, g1), p(X - 0.15, -depth)], h: 12 }, { poly: [p(X1, Z0), p(X1, Z1)], h: 12 }, { poly: [p(X, Z1), p(X1, Z1)], h: 12 }, { room: [p(X, Z0), p(X1, Z0), p(X1, Z1), p(X, Z1)], top: H - 0.1 }]);
}
function armchair(k, u, v, y, ry, row = 0) { // blue, or cream wood in the second row, with a white cloth over the back; faces north
  const C = row ? 0xc8b27a : 0x223f86, B = 0x1f3a7c, W = 0xe9ebec; set(k, u, v, y, ry, [[0.52, 0.16, 0.5, 0, 0.38, 0, B], [0.52, 0.5, 0.12, 0, 0.72, 0.27, B], [0.5, 0.3, 0.15, 0, 0.84, 0.27, W], ...[-0.31, 0.31].flatMap(x => [[0.08, 0.5, 0.58, x, 0.36, 0.02, C]])]); seat(k.col, k.M(u, v, y, ry), 0, 0.46, 0, [0, -1]);
}
function woodChair(k, u, v, y) { set(k, u, v, y, 0, [[0.44, 0.04, 0.42, 0, 0.45, 0, 0x8a5631], [0.42, 0.36, 0.035, 0, 0.75, 0.2, 0x7a4728], ...[-0.2, 0.2].map(x => [0.035, 0.45, 0.4, x, 0.22, 0, 0x5a351f])]); seat(k.col, k.M(u, v, y), 0, 0.47, 0, [0, -1]); } // faces north
function stackChair(k, u, v, y, cover) { set(k, u, v, y, 0, [[0.42, 0.05, 0.4, 0, 0.45, 0, 0x1c1e22], [0.4, 0.36, 0.04, 0, 0.74, 0.2, 0x1c1e22], ...(cover ? [[0.42, 0.22, 0.06, 0, 0.84, 0.2, 0xe6e8e8]] : []), ...[-0.18, 0.18].map(x => [0.025, 0.45, 0.4, x, 0.22, 0, 0x3a3d41])]); seat(k.col, k.M(u, v, y), 0, 0.475, 0, [0, -1]); }
