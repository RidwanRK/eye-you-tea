// Turns campus.json buildings into IUT's brick architecture (Mehmet Doruk Pamir, 1980s).
// Each kind has its own facade per compass side, worked out from photographs of the real building.
// Facade functions draw in wall-local metres: x along the wall, y up, z = 0 on the outer face.
import * as THREE from 'three';
import { wallGeometry, glassGeometry, archRing, groundSolids, edgeMatrix, box, cylinder } from './kit.js';
import { buildCDS } from './cds.js';
import { PLAZA } from './plaza.js';
import { academic3 } from './north.js';
import { medical } from './medical.js';
import { ccw, shapeFromRing, flatGeometry } from './util.js';
import { paint } from './vehicles.js';

const FH = 3.5, PARAPET = 0.9, T = 0.45;
const PALE_ROOF = { ub: 'flatWall', ab2: 'ramp' }; // newly coated roofs, nearly white from the air
const CLOTH = [0x2f6fb5, 0xc93a3a, 0xe8e6e0, 0x3a8f5a, 0xd9a43a, 0x6a4a8a, 0x7fb4d8, 0x2a2f38, 0xd87a9a, 0xe8e6e0]; // washing in the hall windows

// Facade for each side (n, e, s, w; `all` for the rest).
const SIDES = {
  hall: { s: hallFront, n: eggcrate, all: plainWall },
  link: { n: linkFace, s: linkFace },
  ub: { w: hallFront, e: louvres, all: plainWall },
  academic: { n: eggcrate, s: windowPairs, e: slitEnd, w: slitEnd },
  female_hall: { all: femaleFace },
  gym: { n: lancets, s: lancets, e: lancets, all: plainWall },
  workshop: { all: workshopWall },
  housing: { all: houseWall }, utility: { all: smallWall }, generic: { all: smallWall },
};
// Deep walkways behind tall arches. Per side: n arches (or one per `bay`), their size, and the stretch
// of wall they take, as fractions measured from the west (n, s sides) or from the north (e, w sides).
const LOGGIA = {
  auditorium: {
    depth: 4.2, H: 12.0, w: { n: 8, w: 3.7, h: 10.0 }, s: { n: 5, w: 3.8, h: 10.0, to: 0.73, end: true },
    e: { n: 3, w: 3.9, h: 9.6, from: 0.44, to: 0.81, open: true, steps: true },
    door: { side: 'n', to: 'w' }, // an archway through the closed north wall where the west walkway ends, by the lake
  },
  student: { depth: 3.0, H: 4.9, rings: true, skip: 'w', s: { bay: 3.5, w: 2.7, h: 3.9, open: true, odd: 1 }, e: { bay: 3.5, w: 2.7, h: 3.9, open: true } },
};

// Inner walls of the walkways that furnished rooms stand behind (used by rooms.js), and the openings in them: [x, y, w, h].
export const SHELL = {};
export const TT_OPEN = [[5.6, 0.04, 2.0, 2.56], [7.6, 0, 1.35, 2.6], [8.95, 0.04, 0.95, 2.56], [12.7, 0.55, 2.5, 2.05], [16.5, 0.55, 2.5, 2.05]]; // table tennis room: glass, the door, glass, two windows
export const AUD_DOOR = { w: 2.4, h: 2.5 }, AUD_GATE = { w: 2.0, h: 2.5 }; // auditorium: from its lobby into the hall, and the gate at the north end of the porch

export function buildBuildings(data, batch, col) {
  const occluders = [], ctx = { batch, col };
  for (const b of data.buildings) {
    let poly = ccw(b.poly), block = poly;
    if (b.kind === 'student') { const cds = buildCDS(poly, ctx); occluders.push(...cds.occluders); poly = cds.rest; block = cds.block; } // the shop takes the western part
    if (b.kind === 'arcade') { arcade(poly, ctx, b.lattice); continue; }
    if (b.kind === 'carport') continue; // see yard.js
    if (PLAZA[b.kind]) { occluders.push(...PLAZA[b.kind](poly, ctx).map(o => ({ ...o, group: b.group }))); continue; }
    if (b.kind === 'longshed') { occluders.push(...academic3(poly, ctx).map(o => ({ ...o, group: b.group }))); continue; }
    if (b.kind === 'medical') { occluders.push(...medical(poly, ctx).map(o => ({ ...o, group: b.group }))); continue; }
    if (b.kind === 'stub') stub(b, ctx);
    else if (b.kind === 'drum') drum(b, ctx);
    else if (b.kind === 'longshed') longShed(poly, b.height, ctx);
    else if (LOGGIA[b.kind]) loggia(poly, LOGGIA[b.kind], ctx);
    else walls(poly, b, ctx);
    occluders.push({ poly: block, h: b.height + PARAPET, group: b.group });
  }
  for (const o of data.outside) if (!o.flats) outsideBlock(o, batch); // the flats by the north wall are in north.js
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

function solid(col, e, s0, s1, t, top = null) {
  const dx = -e.ny, dy = e.nx, off = -t / 2;
  col.addWall(e.ax + dx * s0 + e.nx * off, e.ay + dy * s0 + e.ny * off, e.ax + dx * s1 + e.nx * off, e.ay + dy * s1 + e.ny * off, t / 2, 0, top);
}
// A brick wall with openings; those not marked glass:false get glass set back inside (dim = unlit). low: how high it is, for
// a wall one can climb onto; an opening marked sill can be climbed into, onto the wall below it.
export function wall({ batch, col }, e, top, ops = [], { t = T, glassZ = -0.3, back = false, low = null } = {}) {
  batch.add('brick', wallGeometry(e.L, top, t, ops, { back }), e.m);
  for (const dim of [true, false]) { const g = ops.filter(o => o.glass !== false && !!o.dim === dim); if (g.length) batch.add(dim ? 'glassDim' : 'glass', glassGeometry(g, glassZ), e.m); }
  const sills = ops.filter(o => o.sill), r = t / 2;
  for (const [a, b] of groundSolids(e.L, ops)) {
    let s = a; // the ends of these are round, and reach r further: the piers are kept clear of the sills
    for (const o of sills) {
      const x0 = Math.max(a, o.x), x1 = Math.min(b, o.x + o.w); if (x1 - x0 < 2 * r) continue;
      const p0 = s > a ? s + r : s, p1 = x0 - r, m = (s + x0) / 2; p1 > p0 ? solid(col, e, p0, p1, t, low) : solid(col, e, m, m + 0.01, t, low);
      solid(col, e, x0, x1 < b ? x1 : x1 - r, t, o.y); s = x1;
    }
    if (s === a) solid(col, e, a, b, t, low); else if (b - s > 0.05) solid(col, e, Math.min(s + r, b - 0.01), b, t, low);
  }
}
export const coping = (batch, e, top, t = T) => put(batch, 'band', e.m, e.L + 0.04, 0.12, t + 0.06, e.L / 2, top + 0.05, -t / 2 + 0.02);

function walls(poly, b, ctx) {
  const top = b.height + PARAPET, S = SIDES[b.kind] || SIDES.generic;
  const es = edges(poly);
  es.forEach((e, i) => {
    const prev = es[(i + es.length - 1) % es.length], next = es[(i + 1) % es.length];
    const core = b.kind === 'academic' && e.side === 's' && prev.ay < e.ay - 3 && next.by < e.by - 3; // the notch in the front, beside the east cylinder
    const f = core ? stairCore : S[e.side] || S.all; if (!f) return; f(ctx, e, top, b); coping(ctx.batch, e, top);
  });
  ctx.batch.add(PALE_ROOF[b.id] || 'roof', flatGeometry([shapeFromRing(poly)], b.height));
  if (b.kind === 'link') { ctx.batch.add('slab', flatGeometry([shapeFromRing(poly)], FH - 0.4)); ctx.batch.add('pavers', flatGeometry([shapeFromRing(poly)], 0.04)); }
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
    for (let f = 0; f < b.floors; f++) {
      put(batch, 'band', m, 2.2, 0.1, 0.1, W / 2, f * FH + 0.9, 0.03);
      if (b.kind !== 'hall') continue; // washing hung inside the arch, in about half of them
      const q = Math.abs(Math.round(e.ax * 3 + e.ay * 7 + i * 13 + f * 29)); if (f === 0 || q % 9 > 4) continue;
      for (let k = 0; k < 2 + q % 2; k++) { const w = 0.3 + ((q * 7 + k * 5) % 4) * 0.08, h = 0.42 + ((q * 3 + k * 11) % 4) * 0.1; batch.add('paint', paint(new THREE.PlaneGeometry(w, h).toNonIndexed().translate(W / 2 - 0.62 + k * 0.52, f * FH + 1.78 - h / 2, -0.2), CLOTH[(q + k * 3) % CLOTH.length]), m); }
    }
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
function eggcrate(ctx, e, top, b) { const hall = b.kind === 'hall'; grid(ctx, e, top, b.floors, { cell: hall ? 1.32 : 1.5, depth: 0.95, end: hall ? 0.7 : 1.6 }); if (!hall) coolers(ctx, e, b); }
function windowPairs(ctx, e, top, b) { grid(ctx, e, top, b.floors, { cell: 1.45, depth: 0.8, end: 1.0, fin: 0.3, group: 2 }); coolers(ctx, e, b); }
function coolers({ batch }, e, b) { // white air conditioners standing in about a sixth of the cells
  for (let f = 0; f < b.floors; f++) for (let x = 2.4, i = 0; x < e.L - 2.4; x += 1.47, i++) {
    if ((i * 7 + f * 5 + (i * f) % 4) % 6) continue;
    put(batch, 'cream', e.m, 0.85, 0.6, 0.34, x, f * FH + 1.35, 0.16); put(batch, 'dark', e.m, 0.42, 0.42, 0.01, x - 0.12, f * FH + 1.35, 0.335);
  }
}
function louvres(ctx, e, top, b) { grid(ctx, e, top, b.floors, { cell: 2.6, depth: 1.5, end: 1.2, rows: 1, fin: 0.4 }); }

// Academic building ends: blank brick with one tall open slot, floor slabs showing.
function slitEnd(ctx, e, top, b) {
  if (e.L < 9) return plainWall(ctx, e, top);
  const x = e.L * 0.47, ops = [];
  for (let f = 0; f < b.floors; f++) ops.push({ x: x - 0.95, y: f * FH + (f ? 0.35 : 0.1), w: 1.9, h: f ? 2.75 : 3.0, type: 'rect', dim: true });
  wall(ctx, e, top, ops, { t: 0.7, glassZ: -0.65 });
  for (let f = 1; f < b.floors; f++) put(ctx.batch, 'concrete', e.m, 1.88, 0.16, 0.5, x, f * FH + 0.44, -0.3);
}

// Academic buildings, the notch in the front beside the east cylinder: the open stair core. On every floor above the
// ground a wide opening over a brick parapet with a white edge and rail, the landing behind it; at the foot the glass
// entrance doors with a notice board beside them.
function stairCore(ctx, e, top, b) {
  const { batch } = ctx, m = e.m, x0 = 1.0, x1 = e.L - 1.0, w = x1 - x0, xc = (x0 + x1) / 2, D = 2.2, n = b.floors;
  const door = { x: e.L * 0.62 - 0.95, y: 0.15, w: 1.9, h: 2.6, type: 'rect', dim: true }, ops = [door];
  for (let f = 1; f < n; f++) ops.push({ x: x0, y: f * FH + 1.0, w, h: FH - 1.4, type: 'rect', glass: false });
  wall(ctx, e, top, ops);
  // the landings: floors, back wall with a door on each, side cheeks
  const hi = n * FH, lo = FH;
  put(batch, 'brick', m, w + 0.4, hi - lo, 0.2, xc, (lo + hi) / 2, -D - 0.1);
  for (const x of [x0 - 0.1, x1 + 0.1]) put(batch, 'brick', m, 0.2, hi - lo, D - T, x, (lo + hi) / 2, -(T + D) / 2);
  for (let f = 1; f <= n; f++) put(batch, 'soffit', m, w, 0.2, D - T, xc, f * FH - 0.12, -(T + D) / 2);
  for (let f = 1; f < n; f++) {
    const y = f * FH;
    put(batch, 'dark', m, 1.1, 2.2, 0.04, xc + w * 0.22, y + 1.1, -D + 0.02);
    put(batch, 'plainWhite', m, w + 0.1, 0.1, T + 0.12, xc, y + 1.05, -T / 2 + 0.06); // painted edge on the parapet
    put(batch, 'plainWhite', m, w, 0.05, 0.05, xc, y + 1.9, -0.25);                   // rail
    for (const x of spread(w, 1.3)) put(batch, 'plainWhite', m, 0.04, 0.85, 0.04, x0 + x, y + 1.5, -0.25);
  }
  // entrance: a white frame round the doors, a canopy over them, the notice board
  const dc = door.x + door.w / 2;
  for (const s of [-1, 1]) put(batch, 'plainWhite', m, 0.12, door.h + 0.12, 0.1, dc + s * (door.w / 2 + 0.06), door.y + door.h / 2, 0.03);
  put(batch, 'plainWhite', m, door.w + 0.24, 0.12, 0.1, dc, door.y + door.h + 0.06, 0.03);
  put(batch, 'concrete', m, door.w + 1.0, 0.15, 1.0, dc, door.y + door.h + 0.35, 0.5);
  put(batch, 'plainWhite', m, 1.1, 0.8, 0.04, door.x - 1.0, 1.55, 0.02);
}

// Between two hall towers: a set-back wall, open at the ground, with an arched opening on top.
function linkFace(ctx, e, top, b) {
  const w = Math.min(3.2, e.L - 1), x = (e.L - w) / 2, ops = [{ x, y: 0, w, h: 2.9, type: 'rect', glass: false }];
  for (let f = 1; f < b.floors - 1; f++) ops.push({ x, y: f * FH + 0.6, w, h: 2.2, type: 'rect', dim: true });
  ops.push({ x, y: (b.floors - 1) * FH + 0.6, w, h: 2.6, type: 'pointed', k: 0.75, dim: true });
  wall(ctx, e, top, ops, { back: true });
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

// Workshops: brick piers under a deep lintel, two strips of windows high up with a brick ledge between them, and a few
// wide doors. The short ends are blank. LAB_DOOR: the door of the middle workshop that leads into the mechanical laboratory.
export const LAB_DOOR = 17;
function workshopWall(ctx, e, top, b) {
  if (e.L < 18) return plainWall(ctx, e, top);
  const xs = spread(e.L, 4.0), p = e.L / xs.length, lab = b.id === 'b511464671' && e.side === 's', ops = [];
  xs.forEach((x, i) => {
    const door = i % 5 === 2, open = lab && i === LAB_DOOR;
    if (door) ops.push({ x: x - 1.45, y: open ? 0 : 0.1, w: 2.9, h: 3.15, type: 'rect', dim: true, glass: !open });
    else ops.push({ x: x - 1.45, y: 2.35, w: 2.9, h: 0.72, type: 'rect' });
    ops.push({ x: x - 1.45, y: 3.45, w: 2.9, h: 0.72, type: 'rect' });
  });
  wall(ctx, e, top, ops);
  for (let i = 0; i <= xs.length; i++) put(ctx.batch, 'brick', e.m, 0.6, top - 1, 0.4, Math.min(e.L - 0.3, Math.max(0.3, i * p)), (top - 1) / 2, 0.19);
  for (const x of xs) put(ctx.batch, 'brick', e.m, p - 0.5, 0.3, 0.3, x, 3.26, 0.12);
  put(ctx.batch, 'brick', e.m, e.L, 1.0, 0.42, e.L / 2, top - 0.5, 0.2); put(ctx.batch, 'band', e.m, e.L, 0.12, 0.46, e.L / 2, top + 0.05, 0.22);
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
  if (/^[ns]h/.test(b.id)) { const g = half(r + 0.015, 5.2), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 5 + b.id.charCodeAt(2) * 0.3, 1 - uv.getY(i) / 5.2); batch.add('stain', g.translate(0, H - 5.5, 0), m); } // rain-washed salts below the rim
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

// ---------------------------------------------------------------- auditorium, students' centre
function loggia(poly, S, ctx) {
  const { batch } = ctx, H = S.H, tall = H > 6, top = H + PARAPET, T2 = 0.75, all = edges(poly), n = poly.length;
  const inner = inset(poly, all.map(e => (S[e.side] ? S.depth : 0)));
  for (const e of all) {
    if (S.skip === e.side) continue; // shared with the CDS, which builds it
    const A = S[e.side];
    if (!A || e.L < 5) { // closed sides: narrow slots high up, or small windows
      const ops = e.L > 8 ? spread(e.L, 5, 2).map(x => (tall ? { x: x - 0.3, y: 5.2, w: 0.6, h: H - 7, type: 'rect' } : { x: x - 0.7, y: 1.6, w: 1.4, h: 1.2, type: 'rect' })) : [];
      const to = S.door?.side === e.side && all.find(o => o.side === S.door.to);
      if (to) { // the archway into the end of that walkway: between the outer wall of its side and the building behind it
        const w = S.depth - T2 - 0.6, atEnd = Math.hypot(to.ax - e.bx, to.ay - e.by) < 0.01;
        ops.push({ x: atEnd ? e.L - T2 - 0.3 - w : T2 + 0.3, y: 0, w, h: 3.6, type: 'pointed', k: 0.8, glass: false });
      }
      wall(ctx, e, top, ops, { t: 0.6, back: true });
      coping(batch, e, top, 0.6); continue;
    }
    // the outline runs counter-clockwise, so north and east walls are drawn against the reading direction
    const f0 = A.from ?? 0.02, f1 = A.to ?? 0.98, flip = e.side === 'n' || e.side === 'e', x0 = (flip ? 1 - f1 : f0) * e.L, W = (f1 - f0) * e.L;
    const k = A.n || Math.max(1, Math.round(W / A.bay)), p = W / k, w = Math.min(A.w, p - 0.7), ops = [];
    for (let i = 0; i < k; i++) {
      const x = x0 + (i + 0.5) * p, sill = A.open && (tall || i % 2 === (A.odd || 0)) ? 0 : 1.12;
      ops.push({ x: x - w / 2, y: sill, w, h: A.h - sill, type: 'pointed', k: tall ? 0.95 : 0.8, glass: false, sill: sill > 0 });
      if (sill) ops.push({ x: x - w / 2 + 0.15, y: 0.4, w: w - 0.3, h: 0.45, type: 'segment', rise: 0.45, glass: false });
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
    if (A.steps) entrance(ctx, e, x0, W, S.depth, top);
    // the building itself, behind the walkway
    const q = edge(inner[e.i], inner[(e.i + 1) % n]), win = [], front = !tall && e.side === 's'; SHELL[tall ? `aud_${e.side}` : `stu_${e.side}`] = q;
    if (A.steps) { q.lobby = { m: e.m.clone(), x: x0 + W + 0.15, depth: S.depth }; q.door = q.lobby.x + 1.7 - S.depth; win.push({ x: q.door - AUD_DOOR.w / 2, y: 0.75, w: AUD_DOOR.w, h: AUD_DOOR.h, type: 'rect', glass: false, walk: true }); }
    else if (front) win.push({ x: 1.9, y: 0.1, w: 1.5, h: 2.5, type: 'rect', dim: true }, ...TT_OPEN.map(([x, y, w, h]) => ({ x, y, w, h, type: 'rect', glass: false })));
    else for (const x of spread(q.L, 4.2, 1.2)) {
      win.push({ x: x - 0.75, y: 0.1, w: 1.5, h: 2.5, type: 'rect', dim: true });
      if (tall) win.push({ x: x - 0.75, y: 3.4, w: 1.5, h: 1.7, type: 'rect' }, { x: x - 0.75, y: 6.8, w: 1.5, h: 2.4, type: 'rect' });
    }
    wall(front ? { batch, col: { addWall() {} } } : ctx, q, H, win, { t: 0.3, glassZ: -0.12 });
    if (front) for (const [a, b] of [[0, TT_OPEN[1][0] - 0.12], [TT_OPEN[2][0] + 0.12, q.L]]) solid(ctx.col, q, a, b, 0.3); // only the door lets you through
  }
  const walkway = shapeFromRing(poly, [ccw(inner)]);
  batch.add('pavers', flatGeometry([walkway], 0.04)); batch.add('slab', flatGeometry([walkway], H - 0.3)); batch.add('roof', flatGeometry([shapeFromRing(poly)], H + 0.01));
}
// Auditorium entrance on the plaza: five steps up between the piers, a painting on the south end of the wall and
// brick boxes hanging high on both sides of the arches.
function entrance({ batch, col }, e, x0, W, depth, top) {
  const N = 5, rise = 0.15, tread = 0.32, p = (x, z) => { const v = new THREE.Vector3(x, 0, z).applyMatrix4(e.m); return [v.x, -v.z]; }, mid = x0 + W / 2;
  for (let i = 0; i < N; i++) { const z = -0.1 - i * tread; put(batch, i === N - 1 ? 'pavers' : 'band', e.m, W, rise, depth + z, mid, rise * (i + 0.5), (z - depth) / 2); }
  const z1 = -0.1 - (N - 1) * tread, H = N * rise;
  col.addFloor(...p(mid, 0), ...p(mid, z1), W / 2, 0, H); col.addFloor(...p(mid, z1), ...p(mid, -depth), W / 2, H);
  col.addWall(...p(x0, 0.1), ...p(x0 + W, 0.1), 0.1, 1); // no bicycles on the steps
  put(batch, 'brick', e.m, 0.3, top - 1.2, depth - 0.8, x0, (top - 1.2) / 2, -(depth + 0.7) / 2); col.addWall(...p(x0, -0.8), ...p(x0, -depth), 0.15);
  { // the north end holds the gate; rooms.js furnishes the lobby behind it
    const L = depth - 0.75, a = (L - AUD_GATE.w) / 2, x = x0 + W; batch.add('brick', wallGeometry(L, top - 1.2, 0.3, [{ x: a, y: H, w: AUD_GATE.w, h: AUD_GATE.h, type: 'rect', glass: false }], { back: true }), shift(e.m, x + 0.15, 0, -0.75, Math.PI / 2));
    col.addWall(...p(x, -0.8), ...p(x, -0.6 - a), 0.15); col.addWall(...p(x, -0.9 - a - AUD_GATE.w), ...p(x, -depth), 0.15);
  }
  batch.add('mural', new THREE.PlaneGeometry(4.6, 4.6).translate(3.7, 2.75, 0.02), e.m);
  put(batch, 'brick', e.m, 4.4, 1.7, 1.1, 5.2, top - 2.4, 0.5); put(batch, 'brick', e.m, 10, 0.9, 0.9, x0 + W + 7.2, top - 1.7, 0.4);
  put(batch, 'metal', e.m, 1.5, 0.78, 0.03, x0 + W + 1.3, 2.1, 0.015); batch.add('audSign', new THREE.PlaneGeometry(1.44, 0.72).translate(x0 + W + 1.3, 2.1, 0.036), e.m);
  for (const x of [x0 + 5.0, x0 + 9.9, x0 + W + 9]) bin(batch, col, e.m, x, 0.5);
}
export function bin(batch, col, m, x, z) { // green wheeled bin
  put(batch, 'bin', m, 0.5, 0.85, 0.52, x, 0.5, z); put(batch, 'bin', m, 0.58, 0.07, 0.62, x, 0.96, z);
  const v = new THREE.Vector3(x, 0, z).applyMatrix4(m); col.addCircle(v.x, -v.z, 0.32);
}
// Move each wall line inwards by its own distance and intersect neighbours (works for L-shaped plans too).
function inset(poly, d) {
  const n = poly.length, ln = poly.map(([ax, ay], i) => { const [bx, by] = poly[(i + 1) % n], L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / L, uy = (by - ay) / L; return [ax - uy * d[i], ay + ux * d[i], ux, uy]; });
  return ln.map((b, i) => { const a = ln[(i + n - 1) % n], t = ((b[0] - a[0]) * b[3] - (b[1] - a[1]) * b[2]) / (a[2] * b[3] - a[3] * b[2]); return [a[0] + a[2] * t, a[1] + a[3] * t]; });
}

// ---------------------------------------------------------------- low structures
// Covered corridors between the academic buildings and the halls: arches on both sides, flat roof.
function arcade(poly, ctx, lattice) {
  const { batch } = ctx, H = 3.7, s = shapeFromRing(poly);
  for (const e of edges(poly)) {
    if (e.L < 6) continue; // ends stay open
    if (lattice === e.side) { // windows with steel lattice instead of open arches
      const ops = spread(e.L, 2.7, 0.5).map(x => ({ x: x - 0.95, y: 0.75, w: 1.9, h: 1.95, type: 'segment', rise: 0.6, glass: false }));
      wall(ctx, e, H, ops, { back: true }); batch.add('lattice', glassGeometry(ops, -T / 2), e.m); coping(batch, e, H); continue;
    }
    wall(ctx, e, H, spread(e.L, 3.0, 0.4).map(x => ({ x: x - 1.12, y: 0, w: 2.24, h: 3.0, type: 'pointed', k: 0.6, glass: false })), { back: true }); coping(batch, e, H);
  }
  batch.add('slab', flatGeometry([s], H - 0.25)); batch.add('roof', flatGeometry([s], H - 0.02)); batch.add('pavers', flatGeometry([s], 0.04));
}
// Towers still waiting for plaster: concrete floors and columns filled with raw brick, dark holes for windows.
const RAW = new Set(['o511435007', 'o1055725776']);
function rawTower(poly, H, batch) {
  for (const e of edges(poly)) {
    put(batch, 'brick', e.m, e.L, H, 0.3, e.L / 2, H / 2, -0.15); const n = Math.max(1, Math.round(e.L / 3.4)), p = e.L / n;
    for (let y = 0; y < H - 1; y += 3.2) { put(batch, 'concrete', e.m, e.L + 0.1, 0.4, 0.4, e.L / 2, y + 3.0, -0.12); for (let i = 0; i < n; i++) put(batch, 'glassDim', e.m, 1.35, 1.6, 0.05, (i + 0.5) * p, y + 1.65, 0.01); }
    for (let i = 0; i <= n; i++) put(batch, 'concrete', e.m, 0.38, H + 1.2, 0.4, Math.min(e.L - 0.19, Math.max(0.19, i * p)), (H + 1.2) / 2, -0.1);
  }
  batch.add('roof', flatGeometry([shapeFromRing(poly)], H));
}
// Plastered blocks of flats for the town outside the campus, one with only its concrete frame up so far.
export function outsideBlock(o, batch) {
  const poly = ccw(o.poly), H = Math.max(1, Math.round(o.height / 3.2)) * 3.2;
  if (o.frame) { // floors and columns, no walls yet
    for (let y = 3.2; y <= H + 0.1; y += 3.2) batch.add('concrete', slabBox(poly, y, 0.25));
    for (const e of edges(poly)) { const n = Math.max(1, Math.round(e.L / 4.5)); for (let i = 0; i < n; i++) put(batch, 'concrete', e.m, 0.4, H + 1.4, 0.4, 0.2 + i * e.L / n, (H + 1.4) / 2, -0.3); }
    return;
  }
  if (RAW.has(o.id)) return rawTower(poly, H, batch);
  const tints = [[0.86, 0.82, 0.74], [0.8, 0.82, 0.84], [0.92, 0.88, 0.8], [0.74, 0.7, 0.66], [0.84, 0.76, 0.68]], tint = o.tint || tints[Math.abs(hashStr(o.id)) % tints.length];
  for (const e of edges(poly)) { // whole windows only: fit the tiles to the wall
    const n = Math.max(1, Math.round(e.L / 3.2)), g = new THREE.PlaneGeometry(e.L, H).translate(e.L / 2, H / 2, 0).toNonIndexed(), uv = g.attributes.uv, c = new Float32Array(uv.count * 3);
    for (let i = 0; i < uv.count; i++) { uv.setXY(i, uv.getX(i) * n * 3.2, uv.getY(i) * H); c.set(tint, i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); batch.add('city', g, e.m); put(batch, 'concrete', e.m, e.L, 0.8, 0.15, e.L / 2, H + 0.4, -0.08);
  }
  batch.add('roof', flatGeometry([shapeFromRing(poly)], H));
}
const hashStr = s => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return h; };
