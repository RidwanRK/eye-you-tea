// The three buildings round the mosque plaza that you can walk right up to: the administrative building, the
// cafeteria with the library above it, and Masjid-e-Zainab. Modelled from recent drone videos and photographs.
// Each is laid out on its footprint in metres: u from the west wall eastwards, v from the south wall northwards,
// y up. Walls run with their outside on the right-hand side.
import * as THREE from 'three';
import { seat } from './props.js';
import { wallGeometry, archRing, cylinder, openingPoints, metricUV } from './kit.js';
import { wall, coping, edge, put } from './buildings.js';
import { shapeFromRing, flatGeometry } from './util.js';
import { ADMIN_FLOOR } from './details.js';

// poly = [SW, SE, NE, NW]; the real footprints are not quite square, so points are blended between the corners
export function frame([sw, se, ne, nw], W, D, { batch, col }) {
  const at = (u, v) => { const s = u / W, t = v / D, k = i => (sw[i] * (1 - s) + se[i] * s) * (1 - t) + (nw[i] * (1 - s) + ne[i] * s) * t; return [k(0), k(1)]; };
  const ring = (u0, u1, v0, v1) => [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
  return {
    at, ring, side: (u0, v0, u1, v1) => edge(at(u0, v0), at(u1, v1)),
    flat: (mat, y, ...r) => batch.add(mat, flatGeometry([shapeFromRing(ring(...r))], y)),
    slab: (mat, y0, y1, ...r) => batch.add(mat, new THREE.ExtrudeGeometry(shapeFromRing(ring(...r)), { depth: y1 - y0, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y0, 0)),
    level: (h, u0, u1, v0, v1) => col.addFloor(...at(u0, (v0 + v1) / 2), ...at(u1, (v0 + v1) / 2), (v1 - v0) / 2, h),
    stop: (u0, v0, u1, v1, r = 0.12, bike = 0, top = null) => col.addWall(...at(u0, v0), ...at(u1, v1), r, bike, top),
  };
}
const move = (m, x, y, z, r = 0) => m.clone().multiply(new THREE.Matrix4().makeRotationY(r).setPosition(x, y, z));

// ---------------------------------------------------------------- cafeteria and library
// The library door: in the stair tower's west wall, reached through the foot of the bridge arch (v along the cafeteria).
export const DOOR = { v0: 29.2, v1: 30.9, h: 2.45 };
// The dining hall's outer walls, and their tall windows in two tiers; towards the plaza two of them are doors that stand open.
export const ST = { v0: 22.65, v1: 25.15 }; // the steps from the road, along the east wall
export const cafeteriaWalls = f => ({ s: f.side(6, 5, 34, 5), e: f.side(34, 5, 34, 25.6), w: f.side(6, 23.2, 6, 5) });
// The east wall has a wide gate as well, reached from the road by the steps beside the pond.
export const GATE = { v0: 16.35, v1: 18.45 };
export const SCREEN_U = 12.75; // where the arched screen between plaza and pond (data.screens) meets the south wall
export function cafeteriaOpenings(L, wall) {
  const o = [], FL = 0.9, plaza = wall === 'w'; let i = 0;
  for (let x = 2.2; x < L - 1.6; x += 4.1, i++) { const open = plaza && (i === 1 || i === 2); o.push({ x: x - 0.8, y: open ? FL : FL + 0.05, w: 1.6, h: open ? 2.55 : 2.5, type: 'rect', dim: true, open, walk: open, glass: !open }, { x: x - 0.8, y: FL + 2.8, w: 1.6, h: 1.3, type: 'rect' }); }
  if (wall === 'e') { const x = GATE.v0 - 5, w = GATE.v1 - GATE.v0; o.push({ x, y: FL, w, h: 2.55, type: 'rect', dim: true, open: true, walk: true, glass: false }, { x, y: FL + 2.8, w, h: 1.3, type: 'rect' }); }
  return o;
}
// Tall pointed arches towards the plaza and the water, the library's balcony and glass in their upper half, a raised
// walkway behind them with steps on the plaza side, an open terrace cut out of the corner over the pond, and a
// taller block at the north-west corner.
function cafeteria(poly, ctx) {
  const { batch, col } = ctx, W = 39, D = 39.5, H = 11.4, top = 12.3, FL = 0.9, F1 = 5.55, T = 0.75, TOWER = 15.6;
  const f = frame(poly, W, D, ctx), { at, side, flat, slab, level, stop, ring } = f;

  // one stretch of arches; x0..x1 along wall e, `open` = you can walk in from the plaza
  const arches = (e, x0, x1, n, w, open, extra = [], gap = 0) => { // gap: the last arch is open to the ground from there on
    const p = (x1 - x0) / n, ops = [...extra];
    for (let i = 0; i < n; i++) {
      const x = x0 + (i + 0.5) * p, y = open ? 0 : FL + 1;
      const way = i === n - 1 ? gap : 0; ops.push({ x: x - w / 2, y, w, h: 9.4 - y, type: 'pointed', k: 0.95, glass: false, sill: !open, gap: way || undefined });
      if (!open) ops.push({ x: x - w / 2 + 0.15, y: FL + 0.12, w: way ? way - x + w / 2 - 0.5 : w - 0.3, h: 0.55, type: 'segment', rise: way ? 0.4 : 0.5, glass: false });
      put(batch, 'brick', e.m, w + 0.3, 1.6, 0.4, x, F1 + 0.525, -0.55);                 // balcony front, down over the edge of the floor
      const bow = new THREE.Shape(); bow.absarc(0, -w, Math.hypot(w, w / 2 + 0.2), Math.PI / 2 - 0.5, Math.PI / 2 + 0.5); bow.absarc(0, -w - 0.3, Math.hypot(w, w / 2 + 0.2), Math.PI / 2 + 0.5, Math.PI / 2 - 0.5, true);
      batch.add('brick', new THREE.ExtrudeGeometry(bow, { depth: 0.3, bevelEnabled: false }), move(e.m, x, 7.35, -0.75)); // thin curved beam above it
      put(batch, 'glass', e.m, w + 0.3, 3.0, 0.05, x, 8.3, -0.95);
      if (i) batch.add('brick', wallGeometry(4.2, F1, 0.4, [{ x: 0.2, y: 0, w: 3.8, h: 5.0, type: 'pointed', k: 0.9, glass: false }], { back: true }), move(e.m, x0 + i * p + 0.2, 0, -T, Math.PI / 2)); // cross wall behind the pier
    }
    wall(ctx, e, top, ops, { t: T, back: true }); coping(batch, e, top, T);
  };

  // ---- outside
  // the half arch faces the plaza; then plain wall as far as the arched screen from the pond, where the arches begin
  arches(side(0, 0, 32.5, 0), SCREEN_U, 32.3, 4, 4.2, false, [{ x: 1.05, y: 0, w: 4.6, h: 4.6, type: 'quarter', glass: false }]);
  // over the terrace two big quarter arches meet at the inner corner and swing down to the outer ones
  for (const [e, x, w, flip] of [[side(32.5, 0, 32.5, 5.5), 0.5, 4.5, false], [side(32.5, 5.5, 39, 5.5), 0.5, 5.4, true]]) { wall(ctx, e, top, [{ x, y: 0, w, h: 5.3, type: 'quarter', flip, glass: false }], { t: 0.5, back: true }); coping(batch, e, top, 0.5); }
  for (const e of [side(32.5, 0, 39, 0), side(39, 0, 39, 5.5)]) { wall(ctx, e, FL + 1, [{ x: 0.7, y: FL + 0.12, w: e.L - 1.4, h: 0.55, type: 'segment', rise: 0.5, glass: false }], { t: 0.4, back: true, low: FL + 1.11 }); coping(batch, e, FL + 1, 0.4); } // terrace parapet
  arches(side(39, 5.5, 39, D), 0.4, 20, 4, 4.2, false, [], ST.v0 - 5.5);
  { // north: a long strip of fins under the roof, two small boxes, a tall narrow window in the corner block
    const e = side(39, D, 9.5, D); wall(ctx, e, top, [{ x: 1.4, y: 7.7, w: 20, h: 1.7, type: 'rect', dim: true }], { t: 0.6, glassZ: -0.35 }); coping(batch, e, top, 0.6);
    for (let x = 1.4; x < 21.5; x += 0.72) put(batch, 'brick', e.m, 0.2, 1.7, 0.7, x, 8.55, 0.02);
    put(batch, 'brick', e.m, 2.4, 1.6, 0.9, 24.2, 8.7, 0.4); put(batch, 'brick', e.m, 2.8, 1.1, 0.9, 24.6, 5.0, 0.4);
    const t = side(9.5, D, 0, D); wall(ctx, t, TOWER, [{ x: 1.6, y: 5.6, w: 0.9, h: 4.2, type: 'rect', dim: true }]); coping(batch, t, TOWER); put(batch, 'brick', t.m, 3.4, 2.1, 1.0, t.L - 1.2, 14.1, 0.45);
  }
  { const t = side(0, D, 0, 28), s = t.L / (D - 28); wall(ctx, t, TOWER, [{ x: (D - DOOR.v1) * s, y: 0, w: (DOOR.v1 - DOOR.v0) * s, h: DOOR.h, type: 'rect', glass: false }], { back: true }); coping(batch, t, TOWER); put(batch, 'brick', t.m, 3.2, 2.1, 1.0, 1.1, 14.1, 0.45); }
  arches(side(0, 28, 0, 0), 5, 26.6, 4, 4.5, true, [0, 1, 2, 3, 4].map(i => ({ x: 1.1 + i * 0.7, y: 7.5, w: 0.36, h: 1.3, type: 'rect', dim: true })));
  for (const e of [side(0, 28, 9.5, 28), side(9.5, 28, 9.5, D)]) { batch.add('brick', wallGeometry(e.L, TOWER - H, 0.4, []), move(e.m, 0, H, 0)); coping(batch, e, TOWER, 0.4); }
  { const e = side(0, 28, 9.5, 28); put(batch, 'brick', e.m, 7.4, 2.0, 1.3, 5.6, 13.4, 0.6); }

  // ---- behind the arches
  for (const [k, e] of Object.entries(cafeteriaWalls(f))) wall(ctx, e, H, cafeteriaOpenings(e.L, k), { t: 0.3, glassZ: -0.12 });
  for (const e of [side(34, 25.6, 39, 25.6), side(0, 23.2, 6, 23.2)]) wall(ctx, e, H, [], { t: 0.3 });
  const walkways = [[3.9, 32.5, 0.6, 5], [32.4, 38.7, 0.3, 5.6], [34, 38.4, 5.4, 25.6], [3.9, 6, 4.9, 23.2]];
  for (const r of walkways) { slab('pavers', 0, FL, ...r); level(FL, ...r); }
  level(FL, 32, 38.9, 0.1, 5.7); level(FL, 33.9, 38.9, 5, 25.7); // reach under the walls, so doorways have no gap
  for (let i = 0; i < 4; i++) slab('band', FL * i / 5, FL * (i + 1) / 5, 2.1 + i * 0.36, 3.95, 0.6, 23.2); // five steps up from the plaza
  { const [a, b] = [at(2.1, 11.9), at(3.9, 11.9)]; col.addFloor(...a, ...b, 11.3, 0, FL); }
  flat('pavers', 0.04, -0.6, 2.2, 0.6, 23.2);
  { // steps up from the road through the last arch, between low brick cheeks
    const { v0, v1 } = ST, n = 4, run = 0.34, u1 = 39 + n * run, mid = (v0 + v1) / 2, half = (v1 - v0) / 2; slab('pavers', 0, FL, 38.2, 39.02, v0, v1); level(FL, 38.2, 39.02, v0 - 0.1, v1 + 0.1);
    for (let i = 0; i < n; i++) slab('band', 0, FL * (n - i) / (n + 1), 39 + i * run, 39 + (i + 1) * run, v0, v1);
    { const [a, b] = [at(u1 + 0.05, mid), at(39, mid)]; col.addFloor(...a, ...b, half, 0, FL); } stop(u1 + 0.1, v0, u1 + 0.1, v1, 0.1, 1);
    for (const [a, b] of [[v0 - 0.3, v0], [v1, v1 + 0.3]]) { slab('brick', 0, FL * 0.72, 39, u1 + 0.06, a, b); slab('band', FL * 0.72, FL * 0.72 + 0.08, 38.98, u1 + 0.1, a - 0.03, b + 0.03); stop(39.1, (a + b) / 2, u1, (a + b) / 2, 0.16, 0, FL * 0.72 + 0.08); }
  }
  stop(2.4, 0.55, 5.8, 0.55); stop(2.0, 0.6, 2.0, 23.2, 0.1, 1); // the platform seen through the half arch; no bicycles on the steps
  // the walkway along the south wall is shut at its west end, in line with the dining hall's west wall, up to the floor above
  const shut = side(6, 0.4, 6, 5.15); wall(ctx, shut, F1 - 0.2, [], { t: 0.3, back: true });
  for (const r of [[0.7, 32.4, 0.7, 5], [33.9, 38.4, 5.6, 25.6], [0.7, 6, 5, 23.2]]) { slab('slab', F1 - 0.2, F1, ...r); flat('slab', H - 0.3, ...r); }
  const roofLine = [at(0, 0), at(32.5, 0), at(32.5, 5.5), at(39, 5.5), at(39, D), at(0, D)];
  batch.add('roof', flatGeometry([shapeFromRing(roofLine)], H)); flat('roof', 14.8, 0, 9.5, 28, D);

  return [
    // the dining hall's walls (its doors are left open) and what lies north of it
    ...[[[6, 5], [34, 5]], [[34, 5], [34, GATE.v0]], [[34, GATE.v1], [34, 25.6]], [[34, 25.6], [39, 25.6]], [[39, 25.6], [39, D]], [[39, D], [0, D]], [[0, D], [0, 23.2]], [[0, 23.2], [6, 23.2]], [[6, 23.2], [6, 17.75]], [[6, 16.1], [6, 13.7]], [[6, 12.1], [6, 5]]].map(([a, b]) => ({ poly: [at(...a), at(...b)], h: top })), { poly: roofLine, h: top, from: F1 }, { poly: [at(5.7, 0), at(SCREEN_U, 0)], h: F1 }, { poly: [at(6, 0.4), at(6, 5.15)], h: F1 }, { poly: ring(0, 9.5, 28, D), h: TOWER, from: 11 },
    { room: ring(0, 32.5, 0, 5), top: F1 - 0.25 }, { room: ring(34, 39, 5.5, 25.6), top: F1 - 0.25 }, { room: ring(0, 6, 5, 23.2), top: F1 - 0.25 },
  ];
}

// ---------------------------------------------------------------- administrative building
// Three storeys over an open ground floor you can walk through, between low arches on both long sides: brick piers standing proud, panels with a deep
// column of windows on one side and a narrow slot on the other. A taller block closes the west end.
function admin(poly, ctx) {
  const { batch } = ctx, W = 48, D = 18, top = 11.4, BLOCK = 14.8, U = 12, E = 44.8, CEIL = 3.45;
  const { at, side, flat, slab, stop, ring } = frame(poly, W, D, ctx);

  const front = (e, x0, x1) => { // e starts at x = 0; the bays lie between x0 and x1, the rest is plain brick
    const n = Math.round((x1 - x0) / 5.5), p = (x1 - x0) / n, ops = [], y0 = 3.95, y1 = top - 1.75;
    for (let i = 0; i < n; i++) {
      const x = x0 + i * p, cx = x + p / 2;
      ops.push({ x: x + 0.5, y: 0, w: p - 1.0, h: 3.1, type: 'segment', rise: 0.75, glass: false });
      ops.push({ x: x + 0.62, y: y0, w: 1.3, h: y1 - y0, type: 'rect', dim: true }, { x: x + p - 1.12, y: y0, w: 0.5, h: y1 - y0, type: 'rect', dim: true });
      for (const y of [5.35, 7.15, 8.95]) { put(batch, 'brick', e.m, 1.3, 0.4, 0.42, x + 1.27, y, -0.42); put(batch, 'brick', e.m, 0.5, 0.3, 0.3, x + p - 0.87, y, -0.45); }
      if (i % 2) put(batch, 'lines', e.m, 0.85, 0.6, 0.35, cx + 0.3, 5.0 + (i % 3) * 1.5, 0.2); // air conditioner
    }
    for (let i = 0; i <= n; i++) put(batch, 'brick', e.m, 0.95, top - 1.5, 0.55, x0 + i * p, (top - 1.5) / 2, 0.26);
    put(batch, 'brick', e.m, x1 - x0 + 0.95, 1.5, 0.6, (x0 + x1) / 2, top - 0.75, 0.28); put(batch, 'band', e.m, x1 - x0 + 1, 0.12, 0.66, (x0 + x1) / 2, top + 0.05, 0.28);
    wall(ctx, e, top, ops, { t: 0.7, glassZ: -0.62 }); coping(batch, e, top, 0.7);
  };
  front(side(U, 0, W, 0), 0.5, E - U); front(side(W, D, U, D), W - E, W - U - 0.5);
  { const e = side(W, 0, W, D); wall(ctx, e, top, []); coping(batch, e, top); }
  // the open ground floor: a row of brick piers down the middle, a ceiling, and one closed core with the stairs
  const C0 = 34, C1 = 40, V0 = 6, V1 = 12, step = (E - U) / 6;
  for (let i = 1; i < 6; i++) for (const v of [5.6, 12.4]) {
    const u = U + i * step, [x, y] = at(u, v); if (u > C0 - 1 && u < C1 + 1) continue;
    batch.add('brick', new THREE.BoxGeometry(0.75, CEIL, 0.75).toNonIndexed(), new THREE.Matrix4().makeRotationY(0.05).setPosition(x, CEIL / 2, -y)); ctx.col.addCircle(x, y, 0.45);
  }
  const core = [side(C0, V0, C1, V0), side(C1, V0, C1, V1), side(C1, V1, C0, V1), side(C0, V1, C0, V0)];
  core.forEach((e, i) => wall(ctx, e, CEIL, i % 2 ? [] : [{ x: e.L / 2 - 0.9, y: 0.08, w: 1.8, h: 2.4, type: 'rect', dim: true }], { t: 0.25, glassZ: -0.1 }));
  { const e = side(E, D, E, 0); wall(ctx, e, CEIL, [], { t: 0.25 }); }
  slab('ceil', CEIL, CEIL + 0.2, U, E, 0.4, D - 0.4); slab('pavers', 0, ADMIN_FLOOR, U, E, 0.36, D - 0.36); slab('band', 0, ADMIN_FLOOR / 2, U, E, 0.04, D - 0.04); // two shallow steps up from both sides
  { const [a, b] = [at((U + E) / 2, 0), at((U + E) / 2, 0.55)], [c, d] = [at((U + E) / 2, D), at((U + E) / 2, D - 0.55)], h = (E - U) / 2; ctx.col.addFloor(...a, ...b, h, 0, ADMIN_FLOOR); ctx.col.addFloor(...c, ...d, h, 0, ADMIN_FLOOR); ctx.col.addFloor(...b, ...d, h, ADMIN_FLOOR); }

  // west block: small framed windows either side of a tall dark slot with the side entrance, boxes hung from the top
  const small = (e, list) => { for (const [x, y] of list) for (const s of [-1, 1]) put(batch, 'brick', e.m, 0.22, 1.5, 0.35, x + s * 0.5, y + 0.6, 0.14); return list.map(([x, y]) => ({ x: x - 0.4, y, w: 0.8, h: 1.2, type: 'rect', dim: true })); };
  const w = side(0, D, 0, 0), k = w.L / 18, rows = [1.5, 4.9, 8.3];
  wall(ctx, w, BLOCK, [...small(w, rows.flatMap(y => [3.4, 5.5, 12.2, 14.2].map(x => [x * k, y]))), { x: 8.2 * k, y: 0.06, w: 1.3, h: 9.9, type: 'rect', dim: true }], { t: 0.6, glassZ: -0.5 });
  for (const y of [3.3, 6.7]) put(batch, 'brick', w.m, 1.3, 0.9, 0.3, 8.2 * k + 0.65, y, -0.3);
  put(batch, 'brick', w.m, 5.2, 2.3, 1.1, w.L - 2.1, 12.6, 0.5);
  const s = side(0, 0, U, 0); wall(ctx, s, BLOCK, small(s, [[8.2, 4.9], [8.2, 8.3]])); put(batch, 'brick', s.m, 5.0, 2.3, 1.1, 2.0, 12.6, 0.5); put(batch, 'brick', s.m, 1.4, 5.2, 0.5, 5.6, 7.2, 0.2);
  const n = side(U, D, 0, D); wall(ctx, n, BLOCK, [{ x: 7.0, y: 2.2, w: 1.2, h: 8.6, type: 'rect', dim: true }], { t: 0.6, glassZ: -0.5 }); put(batch, 'brick', n.m, 6.2, 2.5, 1.2, n.L - 2.7, 13.2, 0.55); put(batch, 'brick', n.m, 1.6, 1.5, 0.8, 3.4, 7.8, 0.35);
  const up = side(U, 0, U, D); batch.add('brick', wallGeometry(up.L, BLOCK - 10.5, 0.4, [{ x: 6, y: 1.6, w: 1.2, h: 1.4, type: 'rect', glass: false }]), move(up.m, 0, 10.5, 0)); put(batch, 'glassDim', up.m, 1.2, 1.4, 0.05, 6.6, 12.8, -0.3);
  for (const e of [w, s, n, up]) coping(batch, e, BLOCK);
  // its east wall, seen from under the building
  { const e = side(U, 0, U, D); batch.add('brick', wallGeometry(e.L, CEIL, 0.2, []), e.m); stop(U, 0, U, D, 0.12); }
  flat('roof', 10.5, U, W, 0, D); flat('roof', 14, 0, U, 0, D);

  return [
    { poly: ring(E, W, 0, D), h: top }, { poly: ring(C0, C1, V0, V1), h: CEIL }, { poly: ring(0, W, 0, D), h: top, from: CEIL }, { poly: ring(0, U, 0, D), h: BLOCK },
    { room: ring(U, E, 0, D), top: CEIL - 0.1 },
  ];
}

// The high bridge from the administrative building to the library, with one pointed arch over the way to the plaza.
function bridge(poly, { batch, col }) {
  // poly = [SW, SE, NE, NW], drawn a little into the walls at both ends
  const [sw, se, ne, nw] = poly, out = (a, b, d) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [b[0] + (b[0] - a[0]) / L * d, b[1] + (b[1] - a[1]) / L * d]; };
  const a = out(se, sw, 0.5), b = out(sw, se, 0.8), e = edge(a, b), t = Math.hypot(nw[0] - sw[0], nw[1] - sw[1]), H = 8.7, w = 5.4, x = (e.L - w) / 2;
  // three slices, standing a little in the ground: the middle one has a passage through its foot on the library side
  const G = 0.3, arch = { x, y: 0, w, h: 7.0 + G, type: 'pointed', k: 0.9, glass: false }, side = (t - (DOOR.v1 - DOOR.v0)) / 2;
  batch.add('brick', wallGeometry(e.L, H + G, side, [arch], { back: true }), move(e.m, 0, -G, 0)); batch.add('brick', wallGeometry(e.L, H + G, side, [arch], { back: true }), move(e.m, 0, -G, side - t));
  const V = (a, b) => new THREE.Vector2(a, b), mid = new THREE.Shape([V(0, 0), ...openingPoints(arch).reverse().slice(0, -1), V(x + w, DOOR.h + G), V(e.L, DOOR.h + G), V(e.L, H + G), V(0, H + G)]);
  batch.add('brick', metricUV(new THREE.ExtrudeGeometry(mid, { depth: t - 2 * side, bevelEnabled: false }).translate(0, -G, side - t)), e.m); batch.add('pavers', new THREE.PlaneGeometry(e.L - x - w + 0.3, t - 2 * side).rotateX(-Math.PI / 2).translate((e.L + x + w + 0.3) / 2, 0.05, -t / 2), e.m);
  for (const z of [-side + 0.02, side - t - 0.02]) put(batch, 'woodDark', e.m, 0.12, DOOR.h, 0.1, x + w - 0.02, DOOR.h / 2, z); put(batch, 'woodDark', e.m, 0.12, 0.12, t - 2 * side + 0.14, x + w - 0.02, DOOR.h + 0.02, -t / 2); // frame
  put(batch, 'band', e.m, e.L, 0.14, t + 0.12, e.L / 2, H + 0.06, -t / 2);
  const p = (s, d) => { const q = new THREE.Vector3(s, 0, d).applyMatrix4(e.m); return [q.x, -q.z]; };
  col.addWall(...p(x - 0.12, -0.1), ...p(x - 0.12, -t + 0.1), 0.12);
  for (const [d0, d1] of [[-0.1, 0.12 - side], [side - t - 0.12, 0.1 - t]]) { col.addWall(...p(x + w + 0.12, d0), ...p(x + w + 0.12, d1), 0.12); }
  for (const d of [0.1 - side, side - t - 0.1]) col.addWall(...p(x + w + 0.1, d), ...p(e.L, d), 0.1);
  for (const d of [-0.1, -t + 0.1]) { col.addWall(...p(0, d), ...p(x, d), 0.1); col.addWall(...p(x + w, d), ...p(e.L, d), 0.1); }
  void ne;
  return [{ poly: [a, b, out(nw, ne, 0.8), out(ne, nw, 0.5)], h: H, from: 6.4 }];
}

// ---------------------------------------------------------------- mosque
// A plain brick cube. North, east and south: a half circle hanging from a flat lintel, with a stepped grille deep
// inside, that runs down into a niche: a round window on the south, the arched wooden doors on the north and east. West is the qibla wall: blank, with a
// small rounded mihrab under its own dome. A low cap of a dome sits on the roof.
function mosque(poly, ctx) {
  const { batch, col } = ctx, H = 12, top = H + 0.9, R = 6.2, D = 1.9, yT = top - 2.0, STEM = 3.2;
  for (const e of [0, 1, 2, 3].map(i => edge(poly[i], poly[(i + 1) % 4]))) {
    const c = e.L / 2, m = e.m;
    if (e.side === 'w') {
      wall(ctx, e, top, []); coping(batch, e, top);
      const r = 1.6, h = 4.4; batch.add('brick', cylinder(r, h - r, 24, true, r, -Math.PI / 2, Math.PI), move(m, c, 0, -0.3)); batch.add('dome', new THREE.SphereGeometry(r, 24, 10, 0, Math.PI, 0, Math.PI / 2), move(m, c, h - r, -0.3)); // domed top, outer half only
      const q = new THREE.Vector3(c, 0, -0.3).applyMatrix4(m); col.addCircle(q.x, -q.z, r); continue;
    }
    const niche = true, door = e.side !== 's', ops = [{ x: c - R, y: niche ? 0.12 : yT - R, w: R * 2, h: niche ? yT - 0.12 : R, r: R, stem: niche ? STEM : 0, type: 'bowl', glass: false }];
    if (!door) wall(ctx, e, top, ops, { t: D, glassZ: -0.5 });
    else { // you can walk through this niche into the prayer hall: thin stops along the front, the cheeks and the door jambs
      batch.add('brick', wallGeometry(e.L, top, D, ops), m);
      const seg = (x0, z0, x1, z1, r) => { const p = (x, z) => { const q = new THREE.Vector3(x, 0, z).applyMatrix4(m); return [q.x, -q.z]; }; col.addWall(...p(x0, z0), ...p(x1, z1), r); };
      for (const s of [-1, 1]) { seg(c + s * 1.85, -0.2, s < 0 ? 0 : e.L, -0.2, 0.2); seg(c + s * 1.72, -0.2, c + s * 1.72, -D, 0.1); seg(c + s * 1.12, -D - 0.1, c + s * 1.7, -D - 0.1, 0.1); }
    }
    coping(batch, e, top);
    put(batch, 'brick', m, R * 2 + 0.6, R + 0.6, 0.2, c, yT - R / 2, -D - 0.1);
    if (niche) {
      if (door) batch.add('brick', wallGeometry(STEM + 0.4, yT - R + 0.6, 0.25, [{ x: STEM / 2 + 0.2 - 0.95, y: 0, w: 1.9, h: 2.9, type: 'round', glass: false }], { back: true }), move(m, c - STEM / 2 - 0.2, 0, -D));
      else put(batch, 'brick', m, STEM + 0.4, yT - R + 0.4, 0.2, c, (yT - R) / 2, -D - 0.1);
      put(batch, 'concrete', m, STEM, 0.16, D - 0.2, c, 0.1, -D / 2);
      if (door) mosqueDoor(m, c, D, STEM, ctx);
      else { batch.add('glassDim', new THREE.CircleGeometry(0.75, 32), move(m, c, 2.45, -D + 0.03)); batch.add('band', new THREE.RingGeometry(0.75, 0.95, 32), move(m, c, 2.45, -D + 0.035)); }
    }
    put(batch, 'dark', m, R * 2 - 1, 0.5, 0.1, c, yT - 0.45, -D + 0.02); // shadow gap under the lintel
    [[9.3, 0.9], [6.9, 1.4], [4.1, 1.2], [1.5, 1.4]].reduce((y, [w, h]) => {
      const n = Math.round(w / 0.42), rows = Math.round(h / 0.42), cy = y - h / 2;
      put(batch, 'glassDim', m, w, h, 0.06, c, cy, -D + 0.05);
      for (let j = 0; j <= n; j++) put(batch, 'metal', m, 0.05, h, 0.06, c - w / 2 + (j / n) * w, cy, -D + 0.11);
      for (let j = 0; j <= rows; j++) put(batch, 'metal', m, w, 0.05, 0.06, c, y - (j / rows) * h, -D + 0.11);
      return y - h;
    }, yT - 0.7);
  }
  batch.add('roof', flatGeometry([shapeFromRing(poly)], H));
  const mid = i => poly.reduce((s, p) => s + p[i], 0) / 4, m = new THREE.Matrix4().makeTranslation(mid(0), H, -mid(1)), r = 5.3;
  batch.add('band', cylinder(r + 0.15, 0.4, 40), m); batch.add('dome', new THREE.SphereGeometry(r, 40, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.36, 1).translate(0, 0.35, 0), m);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.6; batch.add('dark', cylinder(0.3, 0.45, 10, false), m.clone().multiply(new THREE.Matrix4().makeTranslation(Math.cos(a) * (r - 0.5), 0.35, Math.sin(a) * (r - 0.5)))); } // small vents round the rim
  return [{ poly, h: top }];
}

// Round-headed doorway with two panelled wooden leaves standing open, a marble step, two white stools and the sign.
function mosqueDoor(m, c, D, stem, { batch, col }) {
  const w = 1.9, h = 2.75, o = { x: -w / 2, y: 0.15, w, h, type: 'round' }, f = move(m, c, 0, -D + 0.02);
  batch.add('band', archRing(o, 0.2, 0.05), f); put(batch, 'cream', f, stem, 0.15, D, 0, 0.085, D / 2 - 0.05);
  for (const s of [-1, 1]) { // each leaf is half of the arch, hinged at the jamb
    const leaf = move(f, s * w / 2, 0.15, 0.06, s * 2.27), lw = w / 2, shape = new THREE.Shape(), r = lw;
    shape.moveTo(0, 0); shape.lineTo(-s * lw, 0); shape.lineTo(-s * lw, h); for (let i = 1; i <= 8; i++) { const a = i / 8 * Math.PI / 2; shape.lineTo(-s * (lw - Math.sin(a) * r), h - r + Math.cos(a) * r); } shape.closePath();
    batch.add('wood', new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: false }), leaf);
    for (const y of [0.4, 1.0, 1.6]) for (const z of [-0.01, 0.07]) put(batch, 'woodDark', leaf, lw * 0.62, 0.36, 0.03, -s * lw / 2, y, z);
    // stools on the plaza
    put(batch, 'cream', m, 0.75, 0.06, 0.4, c + s * 2.6, 0.48, 0.6); for (const a of [-0.3, 0.3]) for (const b of [-0.14, 0.14]) put(batch, 'woodDark', m, 0.05, 0.45, 0.05, c + s * 2.6 + a, 0.225, 0.6 + b);
    const q = new THREE.Vector3(c + s * 2.6, 0, 0.6).applyMatrix4(m); col.addCircle(q.x, -q.z, 0.35); seat(col, m, c + s * 2.6, 0.51, 0.6, [0, 1]);
  }
  put(batch, 'metal', m, 1.62, 0.84, 0.03, c + 3.2, 2.5, 0.015); batch.add('mosqueSign', new THREE.PlaneGeometry(1.56, 0.78), move(m, c + 3.2, 2.5, 0.036));
}

export const PLAZA = { cafeteria, admin, bridge, mosque };
