// Turns campus.json buildings into IUT's brick architecture (Mehmet Doruk Pamir, 1980s).
// Each kind has its own facade per compass side, worked out from photographs of the real building.
// Facade functions draw in wall-local metres: x along the wall, y up, z = 0 on the outer face.
import * as THREE from 'three';
import { wallGeometry, glassGeometry, archRing, groundSolids, edgeMatrix, box, cylinder } from './kit.js';
import { buildCDS } from './cds.js';
import { ccw, shapeFromRing, flatGeometry } from './util.js';

const FH = 3.5, PARAPET = 0.9, T = 0.45;

// Facade for each side (n, e, s, w; `all` for the rest).
const SIDES = {
  hall: { s: hallFront, n: eggcrate, all: plainWall },
  link: { n: linkFace, s: linkFace },
  ub: { w: hallFront, e: louvres, all: plainWall },
  academic: { n: eggcrate, s: windowPairs, e: slitEnd, w: slitEnd },
  admin: { n: pierWall, s: pierWall, all: plainWall },
  female_hall: { all: femaleFace },
  gym: { n: lancets, s: lancets, e: lancets, all: plainWall },
  workshop: { all: workshopWall }, medical: { all: workshopWall },
  housing: { all: houseWall }, utility: { all: smallWall }, generic: { all: smallWall },
};
// Deep walkways behind tall arches. Per side: n arches (or one per `bay`), their size, and the stretch
// of wall they take, as fractions measured from the west (n, s sides) or from the north (e, w sides).
const LOGGIA = {
  auditorium: {
    depth: 4.2, H: 12.0, w: { n: 8, w: 3.7, h: 10.0 }, s: { n: 5, w: 3.8, h: 10.0, to: 0.73, end: true },
    e: { n: 4, w: 3.7, h: 10.0, from: 0.25, to: 0.8, open: true },
  },
  cafeteria: {
    depth: 5.0, H: 11.4, s: { n: 4, w: 5.0, h: 9.8, from: 0.33, beams: true }, e: { n: 5, w: 4.6, h: 9.8, from: 0.12, beams: true },
    w: { n: 4, w: 4.2, h: 9.8, from: 0.2, to: 0.85, open: true },
  },
  student: { depth: 3.0, H: 4.9, rings: true, skip: 'w', s: { bay: 3.5, w: 2.7, h: 3.9, open: true, odd: 1 }, e: { bay: 3.5, w: 2.7, h: 3.9, open: true } },
};

export function buildBuildings(data, batch, col) {
  const occluders = [], ctx = { batch, col };
  for (const b of data.buildings) {
    let poly = ccw(b.poly), block = poly;
    if (b.kind === 'student') { const cds = buildCDS(poly, ctx); occluders.push(...cds.occluders); poly = cds.rest; block = cds.block; } // the shop takes the western part
    if (b.kind === 'arcade') { arcade(poly, ctx); continue; }
    if (b.kind === 'carport') { carport(poly, b.height, ctx); continue; }
    if (b.kind === 'bridge') { batch.add('slab', slabBox(poly, b.height, 0.35)); continue; }
    if (b.kind === 'stub') stub(b, ctx);
    else if (b.kind === 'drum') drum(b, ctx);
    else if (b.kind === 'longshed') longShed(poly, b.height, ctx);
    else if (b.kind === 'mosque') mosque(poly, b.height, ctx);
    else if (LOGGIA[b.kind]) loggia(poly, LOGGIA[b.kind], ctx);
    else walls(poly, b, ctx);
    occluders.push({ poly: block, h: b.height + PARAPET, group: b.group });
  }
  for (const o of data.outside) outsideBlock(o, batch);
  return occluders;
}

// ---------------------------------------------------------------- helpers
export function edge(a, b, i = 0) {
  const [ax, ay] = a, [bx, by] = b, L = Math.hypot(bx - ax, by - ay), nx = (by - ay) / L, ny = -(bx - ax) / L; // outward normal
  return { ax, ay, bx, by, L, i, nx, ny, side: Math.abs(nx) > Math.abs(ny) ? (nx > 0 ? 'e' : 'w') : (ny > 0 ? 'n' : 's'), m: edgeMatrix(ax, ay, bx, by) };
}
const edges = poly => poly.map((p, i) => edge(p, poly[(i + 1) % poly.length], i)).filter(e => e.L >= 0.3);
const spread = (L, bay, margin = 0) => { const n = Math.max(1, Math.round((L - 2 * margin) / bay)), p = (L - 2 * margin) / n; return Array.from({ length: n }, (_, i) => margin + (i + 0.5) * p); };
export const put = (batch, mat, m, w, h, d, x, y, z) => batch.add(mat, box(w, h, d).translate(x, y, z), m);
const slabBox = (poly, y, t) => new THREE.ExtrudeGeometry(shapeFromRing(poly), { depth: t, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y - t, 0);
const shift = (m, x, y, z, r = 0) => m.clone().multiply(new THREE.Matrix4().makeRotationY(r).setPosition(x, y, z));

function solid(col, e, s0, s1, t) {
  const dx = -e.ny, dy = e.nx, off = -t / 2;
  col.addWall(e.ax + dx * s0 + e.nx * off, e.ay + dy * s0 + e.ny * off, e.ax + dx * s1 + e.nx * off, e.ay + dy * s1 + e.ny * off, t / 2);
}
// A brick wall with openings; those not marked glass:false get glass set back inside (dim = unlit).
export function wall({ batch, col }, e, top, ops = [], { t = T, glassZ = -0.3, back = false } = {}) {
  batch.add('brick', wallGeometry(e.L, top, t, ops, { back }), e.m);
  for (const dim of [true, false]) { const g = ops.filter(o => o.glass !== false && !!o.dim === dim); if (g.length) batch.add(dim ? 'glassDim' : 'glass', glassGeometry(g, glassZ), e.m); }
  for (const [a, b] of groundSolids(e.L, ops)) solid(col, e, a, b, t);
}
export const coping = (batch, e, top, t = T) => put(batch, 'band', e.m, e.L + 0.04, 0.12, t + 0.06, e.L / 2, top + 0.05, -t / 2 + 0.02);

function walls(poly, b, ctx) {
  const top = b.height + PARAPET, S = SIDES[b.kind] || SIDES.generic;
  for (const e of edges(poly)) { const f = S[e.side] || S.all; if (!f) continue; f(ctx, e, top, b); coping(ctx.batch, e, top); }
  ctx.batch.add('roof', flatGeometry([shapeFromRing(poly)], b.height));
  if (b.kind === 'link') ctx.batch.add('slab', flatGeometry([shapeFromRing(poly)], FH - 0.4));
}

// ---------------------------------------------------------------- facades
function plainWall(ctx, e, top) { wall(ctx, e, top); }

// Halls, front: columns of pointed windows standing proud of a wall with round windows between them.
function hallFront(ctx, e, top, b) {
  if (e.L < 10) return plainWall(ctx, e, top);
  const { batch } = ctx, D = 0.38, n = Math.round((e.L - 3) / 5.1), p = (e.L - 3) / n, W = p * 0.55, holes = [];
  for (let i = 0; i < n; i++) {
    const cx = 1.5 + (i + 0.27) * p, ox = 1.5 + (i + 0.78) * p, ops = [];
    for (let f = 0; f < b.floors; f++) {
      const y = f * FH;
      ops.push({ x: W / 2 - 0.98, y: y + 0.95, w: 1.96, h: 1.95, type: 'pointed', k: 0.72 });
      holes.push({ x: ox - 0.56, y: y + 1.15, w: 1.12, h: 1.12, type: 'circle', dim: true });
      if (f === b.floors - 1) holes.push({ x: ox - 0.6, y: y + 2.75, w: 1.2, h: 0.6, type: 'rect', dim: true });
    }
    const m = shift(e.m, cx - W / 2, 0, D);
    batch.add('brick', wallGeometry(W, top, D, ops), m); batch.add('glassDim', glassGeometry(ops, -D + 0.03), m);
    put(batch, 'band', m, W, 0.12, D, W / 2, top + 0.05, -D / 2);
    for (let f = 0; f < b.floors; f++) put(batch, 'band', m, 2.2, 0.1, 0.1, W / 2, f * FH + 0.9, 0.03);
  }
  wall(ctx, e, top, holes);
}

// Halls and academic buildings, garden side: a deep brick grid that shades the windows.
function grid(ctx, e, top, floors, { cell, depth, end, rows = 2, fin = 0.26, group = 1 }) {
  if (e.L < end * 2 + cell * 3) return plainWall(ctx, e, top);
  const { batch, col } = ctx, m = e.m, x0 = end, W = e.L - 2 * end, n = Math.round(W / cell), p = W / n;
  for (const x of [end / 2, e.L - end / 2]) put(batch, 'brick', m, end, top, depth, x, top / 2, -depth / 2);
  batch.add('glassDim', new THREE.PlaneGeometry(W, top).translate(x0 + W / 2, top / 2, -depth + 0.02), m);
  for (let i = 1; i < n; i++) { const big = i % group === 0, d = big ? depth : depth * 0.8; put(batch, 'brick', m, big && group > 1 ? fin * 1.6 : fin, top - 0.9, d, x0 + i * p, (top - 0.9) / 2, d / 2 - depth); }
  for (let f = 0; f <= floors; f++) {
    const last = f === floors, h = last ? PARAPET + 0.45 : f ? 0.5 : 0.7, d = depth - 0.03;
    put(batch, 'brick', m, W, h, d, x0 + W / 2, last ? top - h / 2 : f ? f * FH : h / 2, d / 2 - depth);
    if (last) break;
    put(batch, 'brick', m, W, 0.75, 0.2, x0 + W / 2, f * FH + 0.6, -depth + 0.12);
    for (let r = 1; r < rows; r++) put(batch, 'brick', m, W, 0.24, depth * 0.76, x0 + W / 2, f * FH + 0.25 + (r / rows) * (FH - 0.25), depth * 0.38 - depth);
  }
  solid(col, e, 0, e.L, depth);
}
function eggcrate(ctx, e, top, b) { const hall = b.kind === 'hall'; grid(ctx, e, top, b.floors, { cell: hall ? 1.32 : 1.5, depth: 0.95, end: hall ? 0.7 : 1.6 }); }
function windowPairs(ctx, e, top, b) { grid(ctx, e, top, b.floors, { cell: 1.45, depth: 0.8, end: 1.0, fin: 0.3, group: 2 }); }
function louvres(ctx, e, top, b) { grid(ctx, e, top, b.floors, { cell: 2.6, depth: 1.5, end: 1.2, rows: 1, fin: 0.4 }); }

// Academic building ends: blank brick with one tall open slot, floor slabs showing.
function slitEnd(ctx, e, top, b) {
  if (e.L < 9) return plainWall(ctx, e, top);
  const x = e.L * 0.47, ops = [];
  for (let f = 0; f < b.floors; f++) ops.push({ x: x - 0.95, y: f * FH + (f ? 0.35 : 0.1), w: 1.9, h: f ? 2.75 : 3.0, type: 'rect', dim: true });
  wall(ctx, e, top, ops, { t: 0.7, glassZ: -0.65 });
  for (let f = 1; f < b.floors; f++) put(ctx.batch, 'concrete', e.m, 1.88, 0.16, 0.5, x, f * FH + 0.44, -0.3);
}

// Between two hall towers: a set-back wall, open at the ground, with an arched opening on top.
function linkFace(ctx, e, top, b) {
  const w = Math.min(3.2, e.L - 1), x = (e.L - w) / 2, ops = [{ x, y: 0, w, h: 2.9, type: 'rect', glass: false }];
  for (let f = 1; f < b.floors - 1; f++) ops.push({ x, y: f * FH + 0.6, w, h: 2.2, type: 'rect', dim: true });
  ops.push({ x, y: (b.floors - 1) * FH + 0.6, w, h: 2.6, type: 'pointed', k: 0.75, dim: true });
  wall(ctx, e, top, ops, { back: true });
}

// Administrative building: brick piers with tall window slots over a row of low arches.
function pierWall(ctx, e, top) {
  if (e.L < 8) return plainWall(ctx, e, top);
  const ops = [];
  for (const x of spread(e.L, 3.9, 1.6)) {
    ops.push({ x: x - 1.45, y: 0.1, w: 2.9, h: 2.7, type: 'segment', rise: 0.5, dim: true });
    for (const s of [-1, 1]) ops.push({ x: x + s * 0.62 - 0.42, y: 3.7, w: 0.84, h: top - 5.4, type: 'rect' });
  }
  wall(ctx, e, top, ops, { t: 0.7, glassZ: -0.6 });
  for (let y = 5.6; y < top - 2; y += 2.2) put(ctx.batch, 'brick', e.m, e.L - 2, 0.35, 0.12, e.L / 2, y, -0.52);
}

// Female halls: columns of round windows alternating with columns of small rectangular ones.
function femaleFace(ctx, e, top, b) {
  const ops = [];
  if (e.L > 4) spread(e.L, 2.5, 1.2).forEach((x, i) => { for (let f = 0; f < b.floors; f++)
    ops.push(i % 2 ? { x: x - 0.5, y: f * FH + 0.95, w: 1.0, h: 1.6, type: 'rect' } : { x: x - 0.55, y: f * FH + 1.15, w: 1.1, h: 1.1, type: 'circle', dim: true }); });
  wall(ctx, e, top, ops);
}

// Gymnasium: tall blind pointed arches with a pair of small windows low in each.
function lancets(ctx, e, top) {
  const D = 0.85, xs = spread(e.L, 4.1, 1.2), m = e.m;
  wall(ctx, e, top, xs.map(x => ({ x: x - 1.35, y: 0.06, w: 2.7, h: top * 0.76, type: 'pointed', k: 0.95, glass: false })), { t: D });
  put(ctx.batch, 'brick', m, e.L - 0.2, top - 0.1, 0.1, e.L / 2, top / 2 - 0.05, -D - 0.04);
  for (const x of xs) for (const y of [2.5, 3.6]) { put(ctx.batch, 'glassDim', m, 1.5, 0.75, 0.05, x, y, -D + 0.03); put(ctx.batch, 'band', m, 1.7, 0.12, 0.16, x, y - 0.45, -D + 0.08); }
}

// Workshops: low brick piers under a deep lintel, strip windows, a few wide doors.
function workshopWall(ctx, e, top) {
  if (e.L < 6) return plainWall(ctx, e, top);
  const xs = spread(e.L, 4.0), p = e.L / xs.length;
  wall(ctx, e, top, xs.map((x, i) => (e.L > 18 && i % 5 === 2 ? { x: x - 1.3, y: 0.1, w: 2.6, h: 2.9, type: 'rect', dim: true } : { x: x - 1.35, y: 2.35, w: 2.7, h: 0.7, type: 'rect', dim: true })));
  for (let i = 0; i <= xs.length; i++) put(ctx.batch, 'brick', e.m, 0.6, top - 1, 0.36, Math.min(e.L - 0.3, Math.max(0.3, i * p)), (top - 1) / 2, 0.17);
  put(ctx.batch, 'brick', e.m, e.L, 1.0, 0.38, e.L / 2, top - 0.5, 0.18); put(ctx.batch, 'band', e.m, e.L, 0.12, 0.42, e.L / 2, top + 0.05, 0.2);
}
function houseWall(ctx, e, top, b) {
  const ops = []; if (e.L > 3) for (const x of spread(e.L, 3.2, 0.8)) for (let f = 0; f < b.floors; f++) ops.push({ x: x - 0.6, y: f * FH + 1, w: 1.2, h: 1.4, type: 'rect' });
  wall(ctx, e, top, ops);
}
function smallWall(ctx, e, top) {
  wall(ctx, e, top, e.L > 4 ? spread(e.L, 4, 0.8).map((x, i) => (i === 1 && e.L > 10 ? { x: x - 0.6, y: 0.1, w: 1.2, h: 2.2, type: 'rect', dim: true } : { x: x - 0.6, y: 1.1, w: 1.2, h: 1.2, type: 'rect' })) : []);
}

// ---------------------------------------------------------------- towers
// Hall stair towers: a stub off the front wall ending in a half round, round windows on its flanks.
function stub(b, ctx) {
  const { batch, col } = ctx, s = b.stub, H = b.height, r = s.w / 2, hand = s.dx * s.oy - s.dy * s.ox;
  const at = (u, v) => [s.x + s.dx * u + s.ox * v, s.y + s.dy * u + s.oy * v];
  for (const k of [-1, 1]) { // each flank runs so that outside is on its right-hand side
    const A = at(k * r, -0.3), Z = at(k * r, s.len), e = k * hand > 0 ? edge(A, Z) : edge(Z, A), ops = [];
    for (let f = 1; f * FH + 2.6 < H; f++) ops.push({ x: e.L / 2 - 0.55, y: f * FH + 1.1, w: 1.1, h: 1.1, type: 'circle', dim: true });
    wall(ctx, e, H, ops, { t: 0.4 }); put(batch, 'band', e.m, e.L, 0.14, 0.45, e.L / 2, H + 0.05, -0.2);
  }
  const c = at(0, s.len), m = new THREE.Matrix4().makeTranslation(c[0], 0, -c[1]);
  // only the outer half of the round end; the angle is measured the way CylinderGeometry does, from +z towards +x
  const a = Math.atan2(s.ox, -s.oy), half = (R, h) => { const g = new THREE.CylinderGeometry(R, R, h, 20, 1, true, a - Math.PI / 2, Math.PI).toNonIndexed(), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.PI * R, uv.getY(i) * h); return g.translate(0, h / 2, 0); };
  batch.add('brick', half(r, H), m); batch.add('band', half(r + 0.03, 0.14).translate(0, H - 0.02, 0), m);
  batch.add('roof', flatGeometry([shapeFromRing(ccw(b.poly))], H - 0.02));
  col.addCircle(c[0], c[1], r);
}
function drum(b, { batch, col }) {
  const { cx, cy, r } = b.circle, H = b.height, m = new THREE.Matrix4().makeTranslation(cx, 0, -cy);
  batch.add('brick', cylinder(r, H, 28), m);
  batch.add('roof', new THREE.CircleGeometry(r, 28).rotateX(-Math.PI / 2).translate(0, H, 0), m);
  batch.add('band', cylinder(r + 0.03, 0.14, 28).translate(0, H - 0.05, 0), m);
  col.addCircle(cx, cy, r);
}

// ---------------------------------------------------------------- auditorium, cafeteria, students' centre
function loggia(poly, S, ctx) {
  const { batch } = ctx, H = S.H, tall = H > 6, top = H + PARAPET, T2 = 0.75, all = edges(poly), n = poly.length;
  const inner = inset(poly, all.map(e => (S[e.side] ? S.depth : 0)));
  for (const e of all) {
    if (S.skip === e.side) continue; // shared with the CDS, which builds it
    const A = S[e.side];
    if (!A || e.L < 5) { // closed sides: narrow slots high up, or small windows
      wall(ctx, e, top, e.L > 8 ? spread(e.L, 5, 2).map(x => (tall ? { x: x - 0.3, y: 5.2, w: 0.6, h: H - 7, type: 'rect' } : { x: x - 0.7, y: 1.6, w: 1.4, h: 1.2, type: 'rect' })) : [], { t: 0.6, back: true });
      coping(batch, e, top, 0.6); continue;
    }
    // the outline runs counter-clockwise, so north and east walls are drawn against the reading direction
    const f0 = A.from ?? 0.02, f1 = A.to ?? 0.98, flip = e.side === 'n' || e.side === 'e', x0 = (flip ? 1 - f1 : f0) * e.L, W = (f1 - f0) * e.L;
    const k = A.n || Math.max(1, Math.round(W / A.bay)), p = W / k, w = Math.min(A.w, p - 0.7), ops = [];
    for (let i = 0; i < k; i++) {
      const x = x0 + (i + 0.5) * p, sill = A.open && (tall || i % 2 === (A.odd || 0)) ? 0 : 1.12;
      ops.push({ x: x - w / 2, y: sill, w, h: A.h - sill, type: 'pointed', k: tall ? 0.95 : 0.8, glass: false });
      if (sill) ops.push({ x: x - w / 2 + 0.15, y: 0.4, w: w - 0.3, h: 0.45, type: 'segment', rise: 0.45, glass: false });
      if (A.beams) { // library floor: balcony front, a thin beam across the arch head, glass behind
        put(batch, 'brick', e.m, w + 0.2, 1.35, 0.4, x, 6.1, -0.55); put(batch, 'brick', e.m, w + 0.2, 0.32, 0.3, x, 7.6, -0.5);
        put(batch, 'glass', e.m, w + 0.2, 2.8, 0.05, x, 8.1, -0.85);
      }
    }
    if (A.end) { // solid end of the auditorium front: a row of small fins, a tall slot, a projecting box
      const x = e.L * 0.84;
      ops.push({ x: x + 2.1, y: 0.6, w: 0.9, h: H - 1.6, type: 'rect', dim: true });
      put(batch, 'glassDim', e.m, 4.2, 1.5, 0.04, x - 0.4, 4.4, 0.02);
      for (let i = 0; i < 8; i++) put(batch, 'brick', e.m, 0.22, 1.5, 0.45, x - 2.5 + i * 0.6, 4.4, 0.2);
      put(batch, 'brick', e.m, 4.6, 2.0, 0.8, x - 0.4, H - 1.6, 0.35);
    }
    wall(ctx, e, top, ops, { t: T2, back: true }); coping(batch, e, top, T2);
    if (S.rings) for (const o of ops) batch.add('band', archRing(o), e.m);
    // cross walls behind the piers, each cut by an arch so the walkway runs through
    if (tall) for (let i = 1; i < k; i++) {
      const D = S.depth - T2;
      batch.add('brick', wallGeometry(D, H - 0.3, 0.4, [{ x: 0.25, y: 0, w: D - 0.5, h: 5.4, type: 'pointed', k: 0.9, glass: false }], { back: true }), shift(e.m, x0 + i * p + 0.2, 0, -T2, Math.PI / 2));
    }
    // the building itself, behind the walkway
    const q = edge(inner[e.i], inner[(e.i + 1) % n]), win = [];
    for (const x of spread(q.L, 4.2, 1.2)) {
      win.push({ x: x - 0.75, y: 0.1, w: 1.5, h: 2.5, type: 'rect', dim: true });
      if (tall) win.push({ x: x - 0.75, y: 3.4, w: 1.5, h: 1.7, type: 'rect' }, { x: x - 0.75, y: 6.8, w: 1.5, h: 2.4, type: 'rect' });
    }
    wall(ctx, q, H, win, { t: 0.3, glassZ: -0.12 });
  }
  const walkway = shapeFromRing(poly, [ccw(inner)]);
  batch.add('pavers', flatGeometry([walkway], 0.04)); batch.add('slab', flatGeometry([walkway], H - 0.3)); batch.add('roof', flatGeometry([shapeFromRing(poly)], H + 0.01));
}
// Move each wall line inwards by its own distance and intersect neighbours (works for L-shaped plans too).
function inset(poly, d) {
  const n = poly.length, ln = poly.map(([ax, ay], i) => { const [bx, by] = poly[(i + 1) % n], L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / L, uy = (by - ay) / L; return [ax - uy * d[i], ay + ux * d[i], ux, uy]; });
  return ln.map((b, i) => { const a = ln[(i + n - 1) % n], t = ((b[0] - a[0]) * b[3] - (b[1] - a[1]) * b[2]) / (a[2] * b[3] - a[3] * b[2]); return [a[0] + a[2] * t, a[1] + a[3] * t]; });
}

// ---------------------------------------------------------------- mosque
// A plain brick cube. South and east: a half circle hanging from a flat lintel, with a stepped grille
// deep inside. West is the qibla wall, left blank. A low dome sits on the roof.
function mosque(poly, H, ctx) {
  const { batch } = ctx, top = H + PARAPET, R = 6.1, D = 1.9, yT = top - 1.5;
  for (const e of edges(poly)) {
    const bowl = e.side === 's' || e.side === 'e', ops = [], c = e.L / 2;
    if (bowl) ops.push({ x: c - R, y: yT - R, w: R * 2, h: R, type: 'bowl', glass: false });
    if (e.side !== 'w') for (const x of [c - 4, c, c + 4]) ops.push({ x: x - 0.95, y: 0.1, w: 1.9, h: 2.7, type: 'rect', dim: true });
    wall(ctx, e, top, ops, { t: bowl ? D : T, glassZ: -0.4 }); coping(batch, e, top);
    if (!bowl) continue;
    put(batch, 'brick', e.m, R * 2 + 0.6, R + 0.6, 0.2, c, yT - R / 2, -D - 0.1);
    [7.6, 6.2, 4.6, 3.0, 1.4].forEach((w, i) => {
      const y = yT - 0.5 - i, k = Math.round(w / 0.5);
      put(batch, 'glassDim', e.m, w, 1.0, 0.06, c, y, -D + 0.04);
      for (let j = 0; j <= k; j++) put(batch, 'metal', e.m, 0.05, 1.0, 0.06, c - w / 2 + (j / k) * w, y, -D + 0.1);
      for (const s of [-0.5, 0]) put(batch, 'metal', e.m, w, 0.05, 0.06, c, y + s, -D + 0.1);
    });
  }
  batch.add('roof', flatGeometry([shapeFromRing(poly)], H));
  const m = new THREE.Matrix4().makeTranslation(poly.reduce((s, p) => s + p[0], 0) / 4, H, -poly.reduce((s, p) => s + p[1], 0) / 4);
  batch.add('brick', cylinder(5.7, 0.9, 40), m);
  batch.add('dome', new THREE.SphereGeometry(5.6, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.55, 1).translate(0, 0.9, 0), m);
}

// ---------------------------------------------------------------- low structures
// Covered corridors between the academic buildings and the halls: arches on both sides, flat roof.
function arcade(poly, ctx) {
  const { batch } = ctx, H = 3.7, s = shapeFromRing(poly);
  for (const e of edges(poly)) {
    if (e.L < 6) continue; // ends stay open
    wall(ctx, e, H, spread(e.L, 3.0, 0.4).map(x => ({ x: x - 1.12, y: 0, w: 2.24, h: 3.0, type: 'pointed', k: 0.6, glass: false })), { back: true }); coping(batch, e, H);
  }
  batch.add('slab', flatGeometry([s], H - 0.25)); batch.add('roof', flatGeometry([s], H - 0.02)); batch.add('pavers', flatGeometry([s], 0.04));
}
// Car shed west of the administrative building: red sheet roof on steel posts.
function carport(poly, H, { batch, col }) {
  batch.add('redroof', slabBox(poly, H, 0.12));
  for (const e of edges(poly)) if (e.L > 18) for (let k = 0; k <= 5; k++) {
    const t = 0.03 + k * 0.188, x = e.ax + (e.bx - e.ax) * t - e.nx * 0.4, y = e.ay + (e.by - e.ay) * t - e.ny * 0.4;
    batch.add('metal', cylinder(0.07, H, 8), new THREE.Matrix4().makeTranslation(x, 0, -y)); col.addCircle(x, y, 0.12);
  }
}
// Academic Building-3: long, one storey, under a red metal gable.
function longShed(poly, H, ctx) {
  const all = edges(poly), first = all.find(e => e.L > 20).i;
  for (const e of all) wall(ctx, e, H, e.L > 20 ? spread(e.L, 4.2, 1).map((x, i) => (i % 4 === 1 ? { x: x - 0.65, y: 0.1, w: 1.3, h: 2.3, type: 'rect', dim: true } : { x: x - 0.95, y: 1.1, w: 1.9, h: 1.3, type: 'rect' })) : []);
  const [a, b, c, d] = [0, 1, 2, 3].map(k => { const [x, y] = poly[(first + k) % 4]; return new THREE.Vector3(x, H, -y); }), o = 0.7;
  const u = b.clone().sub(a).normalize(), v = d.clone().sub(a).normalize();
  a.addScaledVector(u, -o).addScaledVector(v, -o); b.addScaledVector(u, o).addScaledVector(v, -o); c.addScaledVector(u, o).addScaledVector(v, o); d.addScaledVector(u, -o).addScaledVector(v, o);
  const r0 = a.clone().add(d).multiplyScalar(0.5), r1 = b.clone().add(c).multiplyScalar(0.5); r0.y += 1.9; r1.y += 1.9;
  const g = new THREE.BufferGeometry().setFromPoints([a, b, r1, a, r1, r0, c, d, r0, c, r0, r1, d, a, r0, b, c, r1, b, a, d, b, d, c]); g.computeVertexNormals();
  ctx.batch.add('redroof', g);
}

// Simple plastered blocks for the neighbourhood outside the campus.
function outsideBlock(o, batch) {
  const poly = ccw(o.poly);
  const g = new THREE.ExtrudeGeometry(shapeFromRing(poly), { depth: o.height, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  const tints = [[0.86, 0.82, 0.74], [0.78, 0.8, 0.82], [0.9, 0.86, 0.78], [0.74, 0.7, 0.66], [0.84, 0.78, 0.7]];
  const tint = tints[Math.abs(hashStr(o.id)) % tints.length];
  const cols = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < cols.length; i += 3) cols.set(tint, i);
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  batch.add('plaster', g);
}
const hashStr = s => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return h; };
