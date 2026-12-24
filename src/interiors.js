// Rooms you can walk into, modelled from the January 2026 video tour: the prayer hall of the mosque, the library above
// the cafeteria with its staircase, and the mechanical laboratory in the middle workshop. Each room is its own group and
// is only drawn when you are near. Local metres as in plaza.js: u from the west wall, v from the south wall, y up.
import * as THREE from 'three';
import { seat } from './props.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Batch, box, cylinder, archRing, glassGeometry, edgeMatrix } from './kit.js';
import { frame, DOOR } from './plaza.js';
import { ccw } from './util.js';
import { paint, vehicle } from './vehicles.js';
import { tableTennis, diningHall, auditoriumHall } from './rooms.js';

const WHITE = 0xf2f1ec, BEIGE = 0xd9cba0, BLUE = 0x1f3f9c, OAK = 0xc08a45;

// A room to furnish: boxes and pictures placed by (u, v), turned by ry; walls that stop you; fans.
export function room(poly, W, D, col) {
  const batch = new Batch(1000), f = frame(ccw(poly), W, D, { batch, col }), a = f.at(0, 0), b = f.at(W, 0), turn = Math.atan2(b[1] - a[1], b[0] - a[0]), fans = [];
  const M = (u, v, y = 0, ry = 0) => { const [x, n] = f.at(u, v); return new THREE.Matrix4().makeRotationY(turn + ry).setPosition(x, y, -n); };
  const k = {
    ...f, batch, col, M, fans, turn, level: (h, ...r) => col.addFlat(f.ring(...r), h),
    bx: (mat, u, v, y, w, h, d, ry = 0) => batch.add(mat, box(w, h, d).translate(0, h / 2, 0), M(u, v, y, ry)),              // standing on y; w along u, d along v
    pb: (hex, u, v, y, w, h, d, ry = 0) => batch.add('paintIn', paint(box(w, h, d).translate(0, h / 2, 0), hex), M(u, v, y, ry)),
    art: (mat, u, v, y, w, h, ry) => batch.add(mat, new THREE.PlaneGeometry(w, h), M(u, v, y, ry)),                            // centre at y; ry 0 faces south, PI/2 faces east
    // white walls along (u0,v0)-(u1,v1) with doorways [from, to, height] measured along it
    skin: (u0, v0, u1, v1, y0, y1, doors = [], mat = 'ceil') => {
      const L = Math.hypot(u1 - u0, v1 - v0), q = s => [u0 + (u1 - u0) * s / L, v0 + (v1 - v0) * s / L]; let s = 0;
      const piece = (s0, s1, ya, yb) => { if (s1 - s0 < 0.02 || yb - ya < 0.02) return; const [ax, ay] = f.at(...q(s0)), [bx, by] = f.at(...q(s1)), l = Math.hypot(bx - ax, by - ay); batch.add(mat, box(l + 0.1, yb - ya, 0.12).translate(l / 2, (ya + yb) / 2, 0), edgeMatrix(ax, ay, bx, by)); };
      for (const [d0, d1, h] of [...doors, [L, L, 0]]) { piece(s, d0, y0, y1); if (d0 - s > 0.02) f.stop(...q(s), ...q(d0), 0.08); if (h) piece(d0, d1, y0 + h, y1); s = d1; }
    },
  };
  return k;
}
export function finish(k, M, u, v, reach) {
  const group = k.batch.build(M, { shadows: false }), [x, y] = k.at(u, v); let spin = null;
  if (k.fans.length) {
    const parts = [cylinder(0.02, 0.5, 6).translate(0, 0.05, 0), cylinder(0.11, 0.12, 12, false).translate(0, -0.06, 0)];
    for (let i = 0; i < 3; i++) parts.push(box(0.62, 0.012, 0.14).rotateX(0.16).translate(0.44, 0, 0).rotateY(i * Math.PI * 2 / 3));
    const mesh = new THREE.InstancedMesh(mergeGeometries(parts), M.ceil, k.fans.length), m = new THREE.Matrix4(), r = new THREE.Matrix4(); let a = 0;
    spin = dt => { a = (a - dt * 8) % (Math.PI * 2); k.fans.forEach((p, i) => mesh.setMatrixAt(i, m.copy(p).multiply(r.makeRotationY(a + i)))); mesh.instanceMatrix.needsUpdate = true; };
    spin(0); mesh.frustumCulled = false; group.add(mesh);
  }
  group.visible = false; return { group, x, y, reach, spin };
}

export function buildInteriors(data, col, M) {
  const by = id => data.buildings.find(b => b.id === id).poly;
  return [prayerHall(by('mos'), col, M), library(by('caf'), col, M), laboratory(by('b511464671'), col, M),
    tableTennis(col, M), diningHall(by('caf'), col, M), auditoriumHall(by('aud'), col, M)];
}

// ---------------------------------------------------------------- mosque
// Low white ceilings round a tall space, green carpet with a row of niches for every line of prayer, a glass wall across
// the west part with bronze lettering high above it, round windows with red bars, and book racks round the columns.
function prayerHall(poly, col, M) {
  const W = 25.7, D = 26.2, k = room(poly, W, D, col), { bx, pb, art, skin, level, stop, batch } = k, U0 = 0.7, U1 = 23.4, V0 = 2.3, V1 = 23.9, C = 4.2, TOP = 9.4, FLOOR = 0.16, G = 7.6, X = 14.6, A = 6.2, B = 20, cu = W / 2, cv = D / 2;
  bx('terrazzo', (U0 + U1) / 2, (V0 + V1) / 2, 0.01, U1 - U0 + 0.3, FLOOR - 0.01, V1 - V0 + 0.3);
  bx('carpet', (9 + U1) / 2, (V0 + V1) / 2, FLOOR, U1 - 9.3, 0.012, V1 - V0 - 0.3); bx('carpet', (U0 + G) / 2, (V0 + V1) / 2, FLOOR, G - U0 - 0.5, 0.012, V1 - V0 - 0.3);
  level(FLOOR, U0 - 0.2, U1 + 0.2, V0 - 0.2, V1 + 0.2); level(FLOOR, cu - 1.6, cu + 1.6, V1, D); level(FLOOR, U1, W, cv - 1.6, cv + 1.6); // the two entrance niches
  stop(cu - 1.5, D + 0.1, cu + 1.5, D + 0.1, 0.1, 1); stop(W + 0.1, cv - 1.5, W + 0.1, cv + 1.5, 0.1, 1); // bicycles stay outside
  // walls and ceilings
  skin(U0, V0, U1, V0, FLOOR, C); skin(U0, V0, U0, V1, FLOOR, C); skin(U0, V1, U1, V1, FLOOR, C, [[cu - U0 - 0.95, cu - U0 + 0.95, 2.9]]); skin(U1, V0, U1, V1, FLOOR, C, [[cv - V0 - 0.95, cv - V0 + 0.95, 2.9]]);
  const slab = (u0, u1, v0, v1, y) => bx('ceil', (u0 + u1) / 2, (v0 + v1) / 2, y, u1 - u0, 0.3, v1 - v0);
  slab(U0, G, V0, V1, C); slab(X, U1, V0, V1, C); slab(G, X, V0, A, C); slab(G, X, B, V1, C); slab(G, X, A, B, TOP);
  for (const [u0, v0, u1, v1] of [[G, A, X, A], [G, B, X, B], [G, A, G, B], [X, A, X, B]]) { const alongU = v0 === v1; bx('ceil', (u0 + u1) / 2, (v0 + v1) / 2, C, alongU ? u1 - u0 : 0.2, TOP - C, alongU ? 0.2 : v1 - v0); }
  art('allah', G + 0.13, cv, 5.95, 3.0, 2.6, Math.PI / 2);
  // glass wall: dark frames, a doorway in the middle
  const bars = []; for (let v = V0 + 0.2; v < V1; v += 1.31) bars.push(v);
  for (const v of bars) bx('dark', G, v, FLOOR, 0.07, C - FLOOR, 0.07);
  for (const y of [0.2, 2.75, C - 0.12]) for (const [v0, v1] of [[V0, cv - 0.8], [cv + 0.8, V1]]) bx('dark', G, (v0 + v1) / 2, y, 0.06, 0.07, v1 - v0); bx('dark', G, cv, 2.75, 0.06, 0.07, 1.6);
  for (const [v0, v1] of [[V0, cv - 0.8], [cv + 0.8, V1]]) { batch.add('pane', new THREE.PlaneGeometry(v1 - v0, C - 0.3).rotateY(Math.PI / 2), k.M(G, (v0 + v1) / 2, C / 2 + 0.1)); stop(G, v0, G, v1, 0.08); }
  // columns with book racks
  for (const u of [G + 0.4, X]) for (const v of [A, B]) {
    bx('ceil', u, v, FLOOR, 0.95, C - FLOOR, 0.95); stop(u, v, u + 0.01, v, u === X ? 0.85 : 0.55);
    if (u === X) { bx('woodIn', u, v, 1.05, 1.55, 0.12, 1.55); bx('woodIn', u, v, 2.05, 1.6, 0.35, 1.6); for (let s = 0; s < 4; s++) { const g = new THREE.PlaneGeometry(1.4, 0.88); batch.add('books', g.translate(0, 0, 0.72), k.M(u, v, 1.6, s * Math.PI / 2)); } }
  }
  // round windows with red bars, low shelves along the walls
  for (const u of [4, 18.8]) for (const [v, ry] of [[V0 + 0.07, Math.PI], [V1 - 0.07, 0]]) {
    batch.add('glow', new THREE.CircleGeometry(0.85, 28), k.M(u, v, 2.3, ry)); batch.add('paintIn', paint(new THREE.RingGeometry(0.85, 0.98, 28).translate(0, 0, 0.01), 0xa8432f), k.M(u, v, 2.3, ry));
    for (let i = -2; i <= 2; i++) { const h = 2 * Math.sqrt(0.72 - (i * 0.3) ** 2); batch.add('paintIn', paint(box(0.06, h, 0.04).translate(i * 0.3, 0, 0.03), 0xa12f22), k.M(u, v, 2.3, ry)); }
  }
  for (const [v, ry] of [[V0 + 0.25, Math.PI], [V1 - 0.25, 0]]) { bx('woodIn', 21.4, v, FLOOR, 3.2, 1.15, 0.36); art('books', 21.4, v + (ry ? 0.19 : -0.19), 0.72, 3.0, 0.9, ry); stop(19.9, v, 22.9, v, 0.2); }
  // the niche on the qibla side, with daylight in it, and a small pulpit
  { const o = { x: -0.9, y: 0, w: 1.8, h: 2.9, type: 'pointed', k: 0.8 }, m = k.M(U0 + 0.08, cv, FLOOR, Math.PI / 2); batch.add('glow', glassGeometry([o], 0), m); batch.add('paintIn', paint(archRing(o, 0.25, 0.03), OAK), k.M(U0 + 0.08, cv, FLOOR, Math.PI / 2)); }
  for (let i = 0; i < 3; i++) bx('woodIn', U0 + 0.7, cv + 2.1 + i * 0.3, FLOOR, 0.9, 0.3 * (i + 1), 0.3); stop(U0 + 0.4, cv + 2.4, U0 + 0.9, cv + 2.4, 0.45);
  // lights, clocks, fans
  for (const u of [4.2, 18.5, 21.6]) for (const v of [5, 9, 13.1, 17.2, 21.2]) batch.add('dark', cylinder(0.12, 0.42, 12, false), k.M(u, v, C - 0.42));
  for (const [y, v] of [[3.2, cv - 2.6], [5.0, cv + 4.6]]) { bx('dark', G + 0.1, v, y, 0.06, 0.24, 0.8); batch.add('led', new THREE.PlaneGeometry(0.62, 0.12).rotateY(Math.PI / 2), k.M(G + 0.14, v, y + 0.12)); }
  for (const v of [9, 13.1, 17.2]) { bx('ceil', (G + X) / 2, v, 4.9, X - G, 0.06, 0.06); for (const u of [9.6, 12.6]) k.fans.push(k.M(u, v, 4.45)); }
  for (const u of [3, 16.8, 20.2]) for (const v of [7, 11, 15.2, 19.2]) k.fans.push(k.M(u, v, C - 0.55));
  { const m = k.M((G + X) / 2, cv, 6.4); batch.add('metal', cylinder(0.015, TOP - 6.4, 6), m); for (const [r, y, n] of [[0.75, 0, 14], [0.5, 0.28, 9], [0.25, 0.52, 5]]) for (let i = 0; i < n; i++) { const a = i / n * 6.283; batch.add('lamp', new THREE.SphereGeometry(0.07, 7, 5).translate(Math.cos(a) * r, y, Math.sin(a) * r), k.M((G + X) / 2, cv, 6.4)); } }
  col.addOccluders([{ poly: k.ring(U0 - 0.1, U1 + 0.1, V0 - 0.1, V1 + 0.1), h: 11 }, { room: k.ring(U0, U1, V0, V1), top: C - 0.15 }]);
  return finish(k, M, W / 2, D / 2, 42);
}

// ---------------------------------------------------------------- library
// In through the foot of the bridge arch, up two flights of stairs between red brick walls, then a wide room under a
// boarded ceiling: wooden columns with wall lamps, beige tables, blue chairs, and rows of book stacks.
function library(poly, col, M) {
  const W = 39, D = 39.5, k = room(poly, W, D, col), { bx, pb, art, skin, slab, level, stop, batch, col: c, at } = k, FL = 0.06, MIDL = 2.8, F = 5.55, C = 9.2, S0 = 27, N0 = 31.6, N1 = 36.8, L0 = 28.2, L1 = 30; // hall S0..N0, flights N0..N1, library door L0..L1
  // ---- staircase: hall at the level of the plaza, west flight up to the landing, east flight back up to the library door
  slab('terrazzo', 0, FL, 0, 6.35, S0, N0); level(FL, 0, 6.35, S0, N0 + 0.3); stop(-1.9, DOOR.v0, -1.9, DOOR.v1, 0.1, 1); // no bicycles
  const flight = (u0, u1, va, vb, h0, h1) => {
    const n = 15, d = (vb - va) / n, u = (u0 + u1) / 2; c.addFloor(...at(u, va), ...at(u, vb), (u1 - u0) / 2 + 0.4, h0, h1); // a little wide: the walls keep you on it
    for (let i = 0; i < n; i++) { const h = (h1 - h0) / n; bx('terrazzo', u, va + (i + 0.5) * d, h0 + i * h - 0.25, u1 - u0, h + 0.25, Math.abs(d) + 0.02); }
  };
  flight(0.6, 3.6, N0, N1, FL, MIDL); flight(6.4, 9.35, N1, N0, MIDL, F);
  slab('terrazzo', MIDL - 0.25, MIDL, 0.5, 9.45, N1, 39.2); level(MIDL, 0.6, 9.3, N1 - 0.2, 39.2); slab('terrazzo', F - 0.25, F, 6.35, 9.6, S0, N0); level(F, 6.4, 9.75, S0 + 0.1, N0 + 0.2);
  skin(0.55, S0, 0.55, 39.1, 0, C, [[DOOR.v0 - S0, DOOR.v1 - S0, DOOR.h]], 'brickIn'); skin(0.55, 39.1, 9.4, 39.1, 0, C, [], 'brickIn'); skin(0.55, S0, 9.4, S0, 0, C, [], 'brickIn');
  skin(9.4, S0, 9.4, 39.1, 0, C, [[L0 - S0, L1 - S0, F + 2.5]], 'brickIn');
  slab('brickIn', 0, C, 3.6, 6.4, N0, N1); stop(5, N0 + 1.4, 5, N1 - 1.4, 1.4); // solid core between the flights
  skin(6.35, S0, 6.35, N0, 0, F, [], 'brickIn'); // under the upper landing, which looks down into the hall over a railing
  { const L = N0 - S0, m = () => k.M(6.35, (S0 + N0) / 2, F); batch.add('woodIn', box(0.1, 0.09, L).translate(0, 1.0, 0), m()); for (let z = -L / 2 + 0.1; z < L / 2; z += 0.22) batch.add('dark', box(0.03, 0.96, 0.03).translate(0, 0.48, z), m()); }
  for (const [u, y0, y1] of [[3.5, FL, MIDL], [6.5, F, MIDL]]) { const L = Math.hypot(N1 - N0, y1 - y0); batch.add('woodIn', box(0.08, 0.1, L).rotateX(Math.atan2(y1 - y0, N1 - N0)), k.M(u, (N0 + N1) / 2, (y0 + y1) / 2 + 0.95)); }
  slab('ceil', C, C + 0.2, 0.4, 9.6, S0 - 0.1, 39.3); for (const [u, v] of [[2.2, 29], [5, 29], [2, 35], [5, 38], [7.8, 34], [7.8, 29]]) bx('tube', u, v, C - 0.08, 0.14, 0.06, 1.2);
  art('libSign', 9.3, (L0 + L1) / 2, F + 2.75, 1.7, 0.4, -Math.PI / 2); // over the door, seen from the landing
  // ---- reading room, above the dining hall
  c.storey(3.5);
  level(F, 6.15, 33.8, 5.1, 23.5); level(F, 9.45, 38.8, 23.4, 39.2);
  for (const [mat, y] of [['terrazzo', F - 0.12], ['plank', C]]) { slab(mat, y, y + 0.12, 6.15, 33.85, 5.1, 23.5); slab(mat, y, y + 0.12, 9.45, 33.85, 23.5, 25.8); slab(mat, y, y + 0.12, 9.45, 38.8, 25.8, 39.2); }
  skin(6.25, 5.2, 33.75, 5.2, F, C); skin(33.75, 5.2, 33.75, 25.8, F, C); skin(33.75, 25.8, 38.15, 25.8, F, C); skin(38.15, 25.8, 38.15, 38.85, F, C); skin(9.55, 38.85, 38.15, 38.85, F, C); skin(6.25, 5.2, 6.25, 23.5, F, C); skin(6.25, 23.5, 9.5, 23.5, F, C);
  skin(9.6, 23.5, 9.6, 38.9, F, C, [[L0 - 23.5, L1 - 23.5, 2.5]]);
  // high dark windows on the outer walls, bright ones towards the pond
  for (let u = 9; u < 33; u += 3.9) art('glow', u, 5.28, 7.6, 1.5, 1.7, Math.PI); for (let v = 8; v < 25; v += 3.9) { art('glow', 33.67, v, 7.6, 1.5, 1.7, -Math.PI / 2); art('glow', 6.33, v, 7.6, 1.5, 1.7, Math.PI / 2); }
  for (let u = 12; u < 38; u += 3.6) art('glassDim', u, 38.77, 8.5, 1.3, 0.8, 0);
  // columns: oak boards, a lamp, a clock, computers on a round shelf at some of them
  const cols = [[13, 12.5], [20, 12.5], [27, 12.5], [13, 20], [20, 20], [27, 20], [20, 27.5], [27, 27.5], [34, 29.5]];
  cols.forEach(([u, v], i) => {
    bx('woodIn', u, v, F, 0.95, C - F, 0.95); const pc = i % 2 === 0; stop(u, v, u + 0.01, v, pc ? 1.25 : 0.62);
    for (let s = 0; s < 4; s++) { const m = () => k.M(u, v, F, s * Math.PI / 2); if (s % 2) { batch.add('lamp', new THREE.SphereGeometry(0.09, 10, 8).translate(0, 2.8, 0.58), m()); batch.add('dark', box(0.1, 0.26, 0.08).translate(0, 2.62, 0.52), m()); } else { batch.add('dark', cylinder(0.18, 0.04, 20, false).rotateX(Math.PI / 2).translate(0, 2.35, 0.47), m()); batch.add('paintIn', paint(cylinder(0.155, 0.045, 20, false).rotateX(Math.PI / 2).translate(0, 2.35, 0.47), 0xf4f4f0), m()); } batch.add('paintIn', paint(box(0.5, 0.16, 0.02).translate(0, 1.72, 0.49), 0x1d7a4c), m());
      if (pc) { batch.add('paintIn', paint(box(0.52, 0.34, 0.04).translate(0, 1.08, 0.72), 0x17181a), m()); batch.add('screenIn', new THREE.PlaneGeometry(0.46, 0.28).translate(0, 1.09, 0.745), m()); batch.add('paintIn', paint(box(0.12, 0.16, 0.1).translate(0, 0.83, 0.72), 0x17181a), m()); batch.add('paintIn', paint(box(0.42, 0.025, 0.15).translate(0, 0.79, 0.98), 0x202225), m()); } }
    if (pc) batch.add('woodIn', cylinder(1.18, 0.05, 28, false), k.M(u, v, F + 0.72));
  });
  const chair = (u, v, ry, hex = BLUE) => { const p = (w, h, d, x, y, z, q = hex) => batch.add('paintIn', paint(box(w, h, d).translate(x, y, z), q), k.M(u, v, F, ry)); p(0.44, 0.07, 0.44, 0, 0.46, 0); p(0.42, 0.45, 0.06, 0, 0.78, 0.22); for (const x of [-0.19, 0.19]) for (const z of [-0.19, 0.19]) p(0.025, 0.46, 0.025, x, 0.23, z, 0x1d1f22); seat(c, k.M(u, v, F, ry), 0, 0.495, 0, [0, -1]); };
  // long beige tables, four chairs each; two round tables
  for (const [u, v] of [[16.5, 9.8], [23.5, 9.8], [30.3, 12.4], [16.5, 16.2], [23.5, 16.2], [30.3, 17.5], [16.5, 23.4], [23.5, 23.8], [30.6, 23.2], [13.2, 27.6], [36, 31.4]]) {
    pb(BEIGE, u, v, F + 0.7, 2.4, 0.05, 1.3); for (const s of [-1, 1]) pb(BEIGE, u + s * 1.15, v, F, 0.05, 0.7, 1.2); pb(BEIGE, u, v, F + 0.15, 2.3, 0.55, 0.04); stop(u - 0.75, v, u + 0.75, v, 0.62);
    for (const s of [-1, 1]) for (const x of [-0.6, 0.6]) chair(u + x, v + s * 0.95, s > 0 ? Math.PI : 0, (u + v + x) % 3 < 0.6 ? 0xc9cf7e : BLUE);
  }
  for (const [u, v] of [[9.3, 9.4], [9.3, 19.6]]) { batch.add('woodIn', cylinder(0.95, 0.05, 28, false), k.M(u, v, F + 0.72)); bx('woodIn', u, v, F, 0.5, 0.72, 0.5); stop(u, v, u + 0.01, v, 0.9); for (let i = 0; i < 5; i++) { const a = i * 1.257; chair(u + Math.cos(a) * 1.3, v + Math.sin(a) * 1.3, a + Math.PI / 2); } }
  // easy chairs round a low table, and the magazine stand
  for (const [u, v, ry] of [[24.2, 28.6, 0], [23.1, 30.4, -Math.PI / 2], [25.3, 30.4, Math.PI / 2]]) {
    const p = (hex, w, h, d, x, y, z) => batch.add('paintIn', paint(box(w, h, d).translate(x, y, z), hex), k.M(u, v, F, ry));
    p(0x8d7a5e, 0.62, 0.16, 0.6, 0, 0.42, 0); p(0x8d7a5e, 0.62, 0.5, 0.14, 0, 0.72, 0.3); for (const s of [-1, 1]) { p(OAK, 0.08, 0.06, 0.75, s * 0.38, 0.64, 0); for (const z of [-0.32, 0.32]) p(OAK, 0.07, 0.62, 0.07, s * 0.38, 0.31, z); } stop(u, v, u + 0.01, v, 0.42); seat(c, k.M(u, v, F, ry), 0, 0.5, -0.03, [0, -1]);
  }
  bx('woodIn', 24.2, 30.4, F, 0.8, 0.42, 0.6); { const m = k.M(30, 28.4, F, 0.5); batch.add('paintIn', paint(box(1.3, 1.35, 0.5).translate(0, 0.68, 0), BEIGE), m); batch.add('magazines', new THREE.PlaneGeometry(1.2, 1.2).rotateX(-0.25).translate(0, 0.85, 0.42), k.M(30, 28.4, F, 0.5)); stop(30, 28.4, 30.01, 28.4, 0.7); }
  // book stacks: along the north side and by the south windows
  const stack = (u, v, L) => {
    pb(BEIGE, u, v, F, 0.5, 0.12, L); pb(BEIGE, u, v, F + 2.1, 0.5, 0.05, L); pb(0x6b5f45, u, v, F + 0.12, 0.06, 1.98, L - 0.06); for (const s of [-1, 1]) pb(BEIGE, u, v + s * L / 2, F, 0.54, 2.15, 0.06);
    for (const s of [-1, 1]) { const g = new THREE.PlaneGeometry(L - 0.1, 1.98), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * L / 2 + ((u * 0.37 + s) % 1)); batch.add('books', g.translate(0, 1.11, 0.2), k.M(u, v, F, s * Math.PI / 2)); for (let y = 0.52; y < 2; y += 0.4) pb(BEIGE, u + s * 0.13, v, F + y, 0.22, 0.03, L); }
    stop(u, v - L / 2 + 0.25, u, v + L / 2 - 0.25, 0.27);
  };
  for (let u = 12.4; u < 37.3; u += 1.75) stack(u, 35.8, 4.6); for (let u = 10.2; u < 33; u += 1.9) stack(u, 6.85, 2.6);
  for (let u = 9; u < 33; u += 4) for (let v = 8.5; v < 25; v += 3.6) bx('tube', u, v, C - 0.05, 0.3, 0.05, 1.2); for (let u = 12; u < 38; u += 4) for (const v of [27.5, 31.2, 35]) bx('tube', u, v, C - 0.05, 0.3, 0.05, 1.2);
  for (const [u, v] of [[11, 10.5], [16.5, 12.5], [23.5, 12.5], [30.3, 9.8], [11, 17], [16.5, 19], [23.5, 19], [30.3, 20], [16.5, 26], [23.5, 26], [30.3, 26], [16, 31], [22, 32.4], [28, 32], [35, 31]]) k.fans.push(k.M(u, v, C - 0.55));
  c.storey(); const wallTo = (a, b) => ({ poly: [at(...a), at(...b)], h: 12.3 });
  c.addOccluders([wallTo([9.5, 23.4], [9.5, 39.2]), wallTo([6.2, 23.5], [9.5, 23.5]), wallTo([0.5, S0], [9.5, S0]), { poly: [at(6.35, S0), at(6.35, N0)], h: F }, { poly: k.ring(3.6, 6.4, N0, N1), h: 12.3 },
    ...[[6.2, 33.8, 5.1, 25.9], [9.6, 38.7, 23.4, 39.2], [0.5, 9.5, S0, 39.2]].map(r => ({ room: k.ring(...r), top: C - 0.15 }))]);
  return finish(k, M, W / 2, D / 2, 40);
}

// ---------------------------------------------------------------- mechanical laboratory
// The east end of the middle workshop: heavy white beams, strips of windows on both sides, a black four-wheel drive, an
// open white jeep, a yellow lift, and engines on blue stands.
function laboratory(poly, col, M) {
  const W = 80.6, D = 12.4, k = room(poly, W, D, col), { bx, pb, art, skin, batch, stop } = k, U0 = 56, U1 = 80.1, V0 = 0.52, V1 = 11.85, C = 4.25, blue = 0x2f6fae;
  pb(0x9a9a94, (U0 + U1) / 2, (V0 + V1) / 2, 0.02, U1 - U0, 0.03, V1 - V0); bx('ceil', (U0 + U1) / 2, (V0 + V1) / 2, C, U1 - U0, 0.1, V1 - V0); pb(0x8f8f8a, 70.5, 0.25, 0.02, 2.9, 0.03, 0.6);
  skin(U0, V0, U1, V0, 0.02, C, [[70.5 - U0 - 1.45, 70.5 - U0 + 1.45, 3.15]]); skin(U0, V0, U0, V1, 0.02, C); skin(U0, V1, U1, V1, 0.02, C); skin(U1, V0, U1, V1, 0.02, C);
  for (let u = U0 + 2; u < U1; u += 4) { bx('ceil', u, (V0 + V1) / 2, C - 0.55, 0.38, 0.55, V1 - V0); for (const v of [3.2, 6.2, 9.2]) bx('tube', u + 2, v, C - 0.1, 1.2, 0.05, 0.12); k.fans.push(k.M(u + 1, 4.7, C - 0.75), k.M(u + 1, 8, C - 0.75)); }
  for (let u = U0 + 2; u < U1 - 1; u += 4) for (const y of [2.72, 3.8]) { art('glow', u, V1 - 0.07, y, 2.9, 0.68, 0); if (Math.abs(u - 70.5) > 2.9) art('glow', u, V0 + 0.07, y, 2.9, 0.68, Math.PI); }
  for (const v of [2.2, 5.4]) pb(0xd0a21c, (U0 + U1) / 2, v, 0.05, U1 - U0 - 1, 0.006, 0.09); for (const u of [69, 72, 76]) pb(0xd0a21c, u, 8.4, 0.05, 0.09, 0.006, 5.8);
  vehicle(batch, col, 'suv', ...k.at(73.9, 8.7), k.turn + Math.PI / 2, 0x15171a); vehicle(batch, col, 'jeep', ...k.at(77.9, 6.2), k.turn + 2.6, 0xf0efe9);
  // two-post lift
  for (const u of [65.2, 68.2]) { pb(0xd9a417, u, 9, 0.05, 0.3, 3.4, 0.36); pb(0xd9a417, u, 9, 0.05, 0.5, 0.05, 0.9); pb(0x2a2c2f, u + (u < 66 ? 0.6 : -0.6), 9, 0.35, 1.0, 0.09, 0.12); stop(u, 9, u + 0.01, 9, 0.35); } pb(0xd9a417, 66.7, 9, 3.4, 3.3, 0.16, 0.3);
  // engines and gearboxes on stands
  [[58.5, 3.6, 0], [61.2, 4.0, 1], [64, 3.3, 2], [66.6, 3.9, 0], [59.2, 8.2, 1], [62.2, 8.6, 2]].forEach(([u, v, t]) => {
    pb(blue, u, v, 0.74, 1.5, 0.06, 0.75); for (const x of [-0.7, 0.7]) for (const z of [-0.32, 0.32]) pb(blue, u + x, v + z, 0.05, 0.05, 0.7, 0.05); pb(blue, u, v, 0.25, 1.4, 0.04, 0.04); stop(u - 0.4, v, u + 0.4, v, 0.42);
    pb(0x4a4d50, u - 0.1, v, 0.8, 0.62, 0.42, 0.42); pb(0x8c9094, u - 0.1, v, 1.22, 0.5, 0.1, 0.2); batch.add('dark', cylinder(0.17, 0.08, 14, false).rotateZ(Math.PI / 2), k.M(u + 0.3, v, 1.0)); if (t) pb(t === 1 ? 0xa33024 : 0x2d7a50, u + 0.48, v, 0.8, 0.3, 0.24, 0.3); batch.add('steel', cylinder(0.05, 0.5, 8), k.M(u - 0.3, v + 0.1, 1.2));
  });
  // poster boards on stands, benches and cupboards along the back, a fire extinguisher by the door
  for (const [u, v, hex, ry] of [[63.4, 6.0, 0xe9e2c4, 0.3], [67.6, 6.4, 0xe4e8ea, -0.25], [57.6, 6.0, 0xe9e2c4, 0.6]]) { const m = () => k.M(u, v, 0, ry); batch.add('paintIn', paint(box(1.0, 1.3, 0.04).translate(0, 1.45, 0), hex), m()); batch.add('magazines', new THREE.PlaneGeometry(0.85, 1.1).rotateY(Math.PI).translate(0, 1.45, -0.03), m()); batch.add('magazines', new THREE.PlaneGeometry(0.85, 1.1).translate(0, 1.45, 0.03), m()); for (const s of [-0.45, 0.45]) batch.add('woodIn', box(0.05, 2.1, 0.05).translate(s, 1.05, 0), m()); stop(u - 0.3, v, u + 0.3, v, 0.12); }
  for (const [u, w, h, hex] of [[57.8, 2.4, 1.9, 0x9aa3a6], [60.8, 2.8, 0.85, 0xcdbb8a], [70.4, 1.2, 1.3, 0xb3241f], [78.6, 2.2, 1.9, 0x7f8a8e]]) { pb(hex, u, V1 - 0.42, 0.05, w, h, 0.6); stop(u - w / 2 + 0.3, V1 - 0.42, u + w / 2 - 0.3, V1 - 0.42, 0.34); } pb(BEIGE, 67.2, 1.15, 0.05, 1.6, 0.95, 0.65); stop(66.8, 1.15, 67.6, 1.15, 0.36);
  batch.add('paintIn', paint(cylinder(0.08, 0.5, 12, false), 0xb8231c), k.M(68.6, 0.75, 0.6));
  col.addOccluders([{ poly: [k.at(U0, 0), k.at(U0, D)], h: 5.2 }, { room: k.ring(U0, U1, V0, V1), top: C - 0.6 }]);
  return finish(k, M, 68, 6, 45);
}
