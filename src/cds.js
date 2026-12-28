// The Central Departmental Shop (CDS): the western part of the Students' Centre, outside and inside.
// Modelled from photographs and a video walk: three pointed arches with the sign above, a raised walkway behind
// them, glass shopfronts, and a long white hall with beams, fans and lime chairs. The West Shop and the kitchen
// serve from the west wall. Three pillars divide the hall from an aisle on the east side, which runs from the
// back gate (facing South Hall) to a second door at the north end of the front walkway.
// Everything is placed in local metres: u from the west wall eastwards, v from the south wall northwards, y up.
import * as THREE from 'three';
import { seat } from './props.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { wallGeometry, archRing, box, cylinder, edgeMatrix } from './kit.js';
import { wall, coping, edge, put } from './buildings.js';
import { ccw, shapeFromRing, flatGeometry } from './util.js';
import { frond } from './vegetation.js';
import { ART, SIZE } from './cds-art.js';
import { boardPicture } from './details-art.js';

const FL = 0.6, H = 4.9, TOP = 5.8, CEIL = 4.6;     // floor level, roof, top of the walls, ceiling
const W = 15.25, D = 23.17, FD = 8.98;              // the whole block, and the width of the front
const T = 0.5, HALL = 11.85, SHOP = 12.1, S0 = 3.2; // facade thickness, hall's east wall, shopfront line, south shopfront
const K = 4.2, V0 = 11, AISLE = 15, N = D - T - 0.04; // shop and kitchen front, its south end, the aisle's east wall, north wall inside
const ENTRY = 7.48, GATE = { u: 13.85, w: 1.45, h: 3 }, SIDE = { u: 14.2, w: 1.06, h: 2.15 }; // front steps, back gate, door from the walkway to the aisle
// washroom passage off the aisle: straight in to the basins at u1, then right (south) from u2 down to v2
const WASH = { v0: 19.9, v1: 21.3, u1: 19.6, u2: 18.2, v2: 17.9 };
const PILLARS = [12.5, 15.9, 19.3], BEAMS = [5.8, 9.15, ...PILLARS];
const SLOTS = [5.3, 7.2, 9.1, 11];                  // the four grilled windows in the north wall
const FANS = [[8, 7.4], [8, 10.8], [8, 14.2], [8, 17.6], [8, 21.2], [3, 7.4], [13.7, 20.8], [13.7, 14.2], [13.7, 4.4], [13.7, 7.4], [5, 1.7]];
const LIME = 0xb4dc12, WHITE = 0xf2f2ee, BLUE = 0x26267c, ORANGE = 0xe8622a, MARBLE = 0x74857a, GREEN = 0x0f6a47, WOOD = 0x7a4425, SLAB = 0xe3e6e0;
const EAST = Math.PI / 2, NORTH = Math.PI, WEST = -EAST; // turns for pictures, which face south otherwise

// The plan is an L; its inner corner is where the front of the CDS meets the rest of the Students' Centre.
export function frame(poly) {
  const n = poly.length, i = poly.findIndex((b, k) => { const a = poly[(k + n - 1) % n], c = poly[(k + 1) % n]; return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) < 0; });
  const O = poly[(i + n - 2) % n], E = poly[(i + n - 1) % n], L = Math.hypot(E[0] - O[0], E[1] - O[1]), ux = (E[0] - O[0]) / L, uy = (E[1] - O[1]) / L;
  const at = (u, v) => [O[0] + ux * u - uy * v, O[1] + uy * u + ux * v];
  // rest: the outline of the other part; block: the same without the washroom, for the camera
  const rest = [at(W, FD), poly[(i + 1) % n], poly[(i + 2) % n], at(W, D)], block = [...rest, at(W, WASH.v1), at(WASH.u1, WASH.v1), at(WASH.u1, WASH.v2), at(WASH.u2, WASH.v2), at(WASH.u2, WASH.v0), at(W, WASH.v0)];
  return { at, m: edgeMatrix(O[0], O[1], E[0], E[1]), rest, block };
}
function tint(g, hex) {
  const c = new THREE.Color(hex), a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) a.set([c.r, c.g, c.b], i);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
function picture(k, w, h) { // one picture from the shared canvas
  const g = new THREE.PlaneGeometry(w, h).toNonIndexed(), uv = g.attributes.uv, [x, y, pw, ph] = ART[k];
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + 1 + uv.getX(i) * (pw - 2)) / SIZE[0], 1 - (y + 1 + (1 - uv.getY(i)) * (ph - 2)) / SIZE[1]);
  return g;
}

// Returns the outline left over for the rest of the Students' Centre, and what blocks the camera.
export function buildCDS(poly, ctx) {
  const { at, m, rest, block } = frame(poly), { batch, col } = ctx, occluders = [];
  const add = (mat, g, u = 0, y = 0, v = 0, ry = 0) => batch.add(mat, g, new THREE.Matrix4().makeRotationY(ry).setPosition(u, y, -v).premultiply(m));
  const line = (u0, v0, u1, v1) => edge(at(u0, v0), at(u1, v1));
  const k = {
    batch, col, at, m, add, line,
    bx: (mat, w, h, d, u, y, v, ry) => add(mat, box(w, h, d), u, y, v, ry),
    pbx: (hex, w, h, d, u, y, v, ry, mat = 'paintIn') => add(mat, tint(box(w, h, d), hex), u, y, v, ry),
    art: (name, w, h, u, y, v, ry) => add('art', picture(name, w, h), u, y, v, ry),
    ground: (mat, u0, v0, u1, v1, y) => add(mat, box(u1 - u0, 0.02, v1 - v0), (u0 + u1) / 2, y - 0.01, (v0 + v1) / 2),
    stop: (u0, v0, u1, v1, r = 0.12, bike = 0) => col.addWall(...at(u0, v0), ...at(u1, v1), r, bike),
    hide: (u0, v0, u1, v1, h = TOP, from = 0) => occluders.push({ poly: [at(u0, v0), at(u1, v1)], h, from, group: 'cds' }),
    // a wall standing on the raised floor, seen from the right-hand side of a -> b
    panel: (mat, u0, v0, u1, v1, ops = [], t = 0.05, back = false) => { const e = line(u0, v0, u1, v1); batch.add(mat, wallGeometry(e.L, CEIL - FL, t, ops, { back }), edgeMatrix(e.ax, e.ay, e.bx, e.by, FL)); },
    // glass in a black frame, in the wall-local space of e
    glazing: (e, x, y, w, h, z, bars = 1) => {
      put(batch, 'pane', e.m, w, h, 0.02, x + w / 2, y + h / 2, z);
      for (const yy of [y + 0.03, y + h - 0.03]) put(batch, 'metal', e.m, w, 0.06, 0.07, x + w / 2, yy, z);
      for (let i = 0; i <= bars + 1; i++) put(batch, 'metal', e.m, 0.06, h, 0.07, x + 0.03 + (w - 0.06) * i / (bars + 1), y + h / 2, z);
    },
    skirt: (u0, v0, u1, v1) => k.pbx(MARBLE, Math.abs(u1 - u0) || 0.03, 0.18, Math.abs(v1 - v0) || 0.03, (u0 + u1) / 2, FL + 0.09, (v0 + v1) / 2),
  };
  // a glass door standing open, at right angles to its wall
  k.leaf = (u0, v0, u1, v1) => { const e = line(u0, v0, u1, v1); k.glazing(e, 0, FL + 0.02, e.L, 2.3, 0, 0); put(batch, 'lines', e.m, 0.03, 0.5, 0.12, e.L - 0.12, FL + 1.1, 0); k.stop(u0, v0, u1, v1, 0.04); };

  outside(k, ctx); floors(k); shopfronts(k); hall(k); westSide(k); aisle(k); washroom(k); furniture(k); walkway(k);
  occluders.push({ room: [at(0, 0), at(W, 0), at(W, D), at(0, D)], top: 4.05 }, { room: block.slice(4), top: FL + 2.6 });
  return { rest, block, occluders };
}

function outside(k, ctx) {
  const { batch, at, line, stop, hide } = k;
  const arch = (x, w, open) => (open ? [{ x, y: 0, w, h: 4.2, type: 'pointed', k: 0.8, glass: false }]
    : [{ x, y: 1.54, w, h: 2.66, type: 'pointed', k: 0.8, glass: false, sill: true }, { x: x + 0.02, y: 0.74, w: w - 0.04, h: 0.33, type: 'segment', rise: 0.33, glass: false }]);
  const front = [0, 1, 2].flatMap(i => arch(ENTRY + (i - 2) * 2.99 - 1.25, 2.5, i === 2)), south = [0, 1, 2, 3, 4].flatMap(i => arch((i + 0.5) * W / 5 - 1.25, 2.5, false));
  const west = [...arch(D - 2.75, 2, false), ...[12.6, 14.6, 16.6].map(v => ({ x: D - v - 0.5, y: 2.3, w: 1, h: 0.9, type: 'rect', dim: true }))];
  const north = [{ x: W - GATE.u - GATE.w / 2, y: FL, w: GATE.w, h: GATE.h, type: 'rect', glass: false }, ...SLOTS.map(u => ({ x: W - u - 0.5, y: 1.75, w: 1, h: 1.5, type: 'rect', glass: false }))];
  const byHand = { batch, col: { addWall() {} } }; // the gate starts at floor level, so its solid parts are listed below
  for (const [e, ops, c] of [[line(W, 0, W, FD), front, ctx], [line(0, 0, W, 0), south, ctx], [line(0, D, 0, 0), west, ctx], [line(W, D, 0, D), north, byHand]]) {
    wall(c, e, TOP, ops, { t: T, back: true }); coping(batch, e, TOP, T);
    for (const o of ops) if (o.type !== 'rect') batch.add('band', archRing(o), e.m);
  }
  const g0 = GATE.u - GATE.w / 2, g1 = GATE.u + GATE.w / 2;
  stop(0, D - T / 2, g0 - T / 2, D - T / 2, T / 2); stop(g1 + T / 2, D - T / 2, W, D - T / 2, T / 2);
  for (const u of SLOTS) { k.bx('glass', 1, 1.5, 0.03, u, 2.5, D - 0.3); k.art('grille', 1, 1.5, u, 2.5, D - 0.36); }
  batch.add('roof', flatGeometry([shapeFromRing([at(0, 0), at(W, 0), at(W, D), at(0, D)])], H + 0.01));
  k.bx('ceil', W - 0.4, 0.12, D - 0.4, W / 2, CEIL + 0.06, D / 2);
  for (const d of [0.03, 0.045, 0.06]) k.art('name', 2.6, 0.8, W + d, 5.16, 4.52, EAST); // the sign stands a little proud of the brick
  k.add('boardLit', boardPicture('cds', 2.5), GATE.u, 4.62, D + 0.06, NORTH); // the lit sign over the back gate
  // the camera may look through the arches, not through walls
  hide(W, 0, W, 6.2, 1.54); hide(W, 0, W, FD, TOP, 3.9); hide(0, 0, W, 0, 1.54); hide(0, 0, W, 0, TOP, 3.9);
  hide(0, S0, 0, D); hide(0, D, g0, D); hide(g1, D, W, D); hide(g0, D, g1, D, TOP, 3.6);
}

function floors({ bx, ground, stop, col, at }) {
  ground('pavers', 0.2, 0.2, 14.05, S0, FL); ground('pavers', SHOP - 0.3, S0, 14.05, 9.1, FL); ground('pavers', 14.05, 0.2, W - 0.1, 6.24, FL); ground('pavers', 14.05, 8.72, W - 0.4, 9.1, FL);
  ground('terrazzo', 0.4, S0 + 0.1, SHOP - 0.1, 9.1, FL + 0.006); ground('terrazzo', 0.4, 9.1, AISLE + 0.05, D - 0.4, FL + 0.006); ground('terrazzo', AISLE + 0.05, WASH.v0 - 0.05, WASH.u1 + 0.05, WASH.v1 + 0.05, FL + 0.006); ground('terrazzo', WASH.u2 - 0.05, WASH.v2 - 0.05, WASH.u1 + 0.05, WASH.v0 - 0.05, FL + 0.006);
  for (let i = 0; i < 4; i++) bx('band', 0.3, 0.15 * (i + 1), 2.6, W - 0.15 - i * 0.3, 0.075 * (i + 1), ENTRY); // front steps, inside the arch
  // back steps: four treads up to a cement doorstep, between low brick walls
  for (let i = 0; i < 4; i++) bx('band', 2.2, 0.12 * (i + 1), 0.3, GATE.u, 0.06 * (i + 1), D + 1.05 - i * 0.3);
  ground('concrete', GATE.u - GATE.w / 2, D - 0.4, GATE.u + GATE.w / 2, D + 0.02, FL + 0.008);
  for (const s of [-1, 1]) { const u = GATE.u + s * 1.27; bx('brick', 0.34, FL + 0.04, 1.3, u, (FL + 0.04) / 2, D + 0.65); bx('band', 0.4, 0.08, 1.36, u, FL + 0.08, D + 0.67); stop(u, D, u, D + 1.13, 0.17); }
  // what feet stand on: level floors, and slopes along the edges of the steps
  const level = (u0, u1, v0, v1) => col.addFloor(...at(u0, (v0 + v1) / 2), ...at(u1, (v0 + v1) / 2), (v1 - v0) / 2, FL);
  level(0, 14.36, 0, D); level(14.35, W, 0, 6.2); level(14.35, W, 8.72, D); level(W - 0.05, WASH.u1, WASH.v0 - 0.1, WASH.v1 + 0.1); level(WASH.u2 - 0.1, WASH.u1, WASH.v2 - 0.1, WASH.v0);
  col.addFloor(...at(W + 0.3, ENTRY), ...at(14.35, ENTRY), 1.35, 0, FL); col.addFloor(...at(GATE.u, D + 1.5), ...at(GATE.u, D - 0.02), 1.15, 0, FL);
  stop(W + 0.2, 6.1, W + 0.2, 8.9, 0.1, 1); stop(GATE.u - 1.3, D + 1.45, GATE.u + 1.3, D + 1.45, 0.1, 1); // no bicycles on the steps
}

// Brick outside, tiled inside, with large windows and the front door.
function shopfronts(k) {
  const { batch, stop, hide, art } = k, x = SHOP - 0.12, DOOR0 = S0 + 3.8, DOOR1 = S0 + 5.5;
  // the tiles stop short of the outer corner, where the two brick faces meet
  const build = (u0, v0, u1, v1, ops, iu, iv) => {
    const e = k.line(u0, v0, u1, v1), cut = iv ? 0.15 : 0;
    k.panel('brick', u0, v0, u1, v1, ops, 0.14); k.panel('tileWall', u1 + iu - cut, v1 + iv, u0 + iu, v0 + iv + (iu ? 0.15 : 0), ops.map(o => ({ ...o, x: e.L - o.x - o.w - cut })), 0.12);
    for (const o of ops) if (!o.door) k.glazing(e, o.x, FL + o.y, o.w, o.h, -0.1);
    return e;
  };
  build(0.4, S0, SHOP, S0, [1.2, 5, 8.6].map(x => ({ x, y: 0.4, w: 2.4, h: 2.1, type: 'rect' })), 0, 0.25);
  const e = build(SHOP, S0, SHOP, 9.1, [{ x: 0.55, y: 0.4, w: 1.75, h: 2.1, type: 'rect' }, { x: 3.3, y: 0, w: 2.2, h: 2.4, type: 'rect', door: true }], -0.25, 0);
  k.glazing(e, 3.3, FL, 0.5, 2.4, -0.1, 0); put(batch, 'metal', e.m, 1.7, 0.07, 0.08, 4.65, FL + 2.36, -0.1);
  for (const v of [DOOR0 + 0.04, DOOR1 - 0.04]) k.leaf(HALL, v, HALL - 0.82, v);
  stop(0.4, S0 + 0.12, x, S0 + 0.12, 0.13); stop(x, S0 + 0.12, x, DOOR0 - 0.12, 0.13); stop(x, DOOR1 + 0.13, x, 9.1, 0.13);
  hide(0.4, S0 + 0.12, x, S0 + 0.12); hide(x, S0, x, DOOR0); hide(x, DOOR1, x, 9.1); hide(x, DOOR0, x, DOOR1, TOP, FL + 2.4);
  // boards, the notice, opening hours, stickers on the glass
  put(batch, 'dark', e.m, 0.46, 0.68, 0.03, 0.27, FL + 1.72, 0.015); put(batch, 'dark', e.m, 0.4, 0.6, 0.03, 2.55, FL + 1.72, 0.015);
  art('smoke', 0.44, 0.66, SHOP + 0.035, FL + 1.72, S0 + 0.27, EAST); art('tidy', 0.38, 0.58, SHOP + 0.035, FL + 1.72, S0 + 2.55, EAST);
  art('notice', 0.4, 0.55, SHOP + 0.012, FL + 1.78, S0 + 3.03, EAST); art('hours', 0.4, 0.26, SHOP + 0.012, FL + 1.3, S0 + 3.03, EAST);
  for (const v of [0.99, 1.86]) art('caution', 0.2, 0.2, SHOP - 0.08, FL + 1.35, S0 + v, EAST);
  for (const u of [2.2, 3.4, 6, 7.2, 9.6, 10.8]) art('caution', 0.2, 0.2, u, FL + 1.35, S0 + 0.08);
}

function hall(k) {
  const { batch, panel, skirt, stop, bx, pbx, art } = k, B = T + 0.04; // tiles stand just clear of the brick
  panel('tileWall', B, S0 + 0.2, B, V0 + 0.1); skirt(B + 0.01, S0 + 0.25, B + 0.01, V0); skirt(T, S0 + 0.26, HALL, S0 + 0.26);
  panel('tileWall', K - 0.1, N, AISLE + 0.05, N, [...SLOTS.map(u => ({ x: u - 0.48 - K + 0.1, y: 1.17, w: 0.96, h: 1.46, type: 'rect' })), { x: GATE.u - GATE.w / 2 - K + 0.12, y: 0, w: GATE.w - 0.04, h: GATE.h - 0.02, type: 'rect' }], 0.2); // thick enough to line the window openings
  skirt(K, N - 0.01, GATE.u - GATE.w / 2 - 0.08, N - 0.01); skirt(GATE.u + GATE.w / 2 + 0.08, N - 0.01, AISLE, N - 0.01);
  // beams across the hall, and one along the row of pillars
  for (const v of BEAMS) {
    const u0 = v > V0 ? K : T;
    pbx(0xf0e8cf, HALL - u0, 0.5, 0.35, (HALL + u0) / 2, CEIL - 0.25, v);
    if (u0 === T) { bx('tileWall', 0.2, CEIL - FL, 0.42, T + 0.1, (CEIL + FL) / 2, v); pbx(MARBLE, 0.24, 0.18, 0.46, T + 0.1, FL + 0.09, v); stop(T + 0.1, v - 0.12, T + 0.1, v + 0.12, 0.1); }
    for (const u of u0 === T ? [3, 8] : [8]) for (const s of [-1, 1]) bx('tube', 1.2, 0.05, 0.05, u, CEIL - 0.12, v + s * 0.2);
  }
  pbx(0xf0e8cf, 0.4, 0.5, N - 9.1, HALL + 0.05, CEIL - 0.252, (N + 9.1) / 2);
  for (const v of PILLARS) { bx('tileWall', 1, CEIL - FL, 0.5, 11.85, (CEIL + FL) / 2, v); pbx(MARBLE, 1.04, 0.18, 0.54, 11.85, FL + 0.09, v); stop(11.6, v, 12.1, v, 0.26); }
  bx('tileWall', 0.7, CEIL - FL, 0.36, 12, (CEIL + FL) / 2, 9.24); pbx(MARBLE, 0.74, 0.18, 0.4, 12, FL + 0.09, 9.25); // half pillar where the shopfront ends
  pbx(0xffffff, 0.42, 0.09, 0.02, 11.75, FL + 1.35, PILLARS[2] + 0.26); // switches
  bx('lines', 6.2, 0.004, 0.08, 8.7, FL + 0.009, 6.6); // the white line across the floor
  // a cable tray hung from the ceiling: across the aisle, then south along the pillars
  const tray = CEIL - 0.62, zinc = 0xa9adaa; pbx(zinc, AISLE - 12.45, 0.05, 0.1, (AISLE + 12.45) / 2, tray, 15.9); pbx(zinc, 0.1, 0.05, 6.4, 12.45, tray, 12.7); pbx(zinc, 11.35 - K, 0.05, 0.1, (11.35 + K) / 2, tray, 15.66);
  for (const [u, v] of [[14.6, 15.9], [13.3, 15.9], [12.45, 14.2], [12.45, 11.4], [12.45, 9.8], [9.6, 15.66], [7.4, 15.66], [5.2, 15.66]]) bx('metal', 0.012, 0.6, 0.012, u, CEIL - 0.3, v);
  // television, staff sign, clock, round no-smoking signs under the beams
  pbx(0x0b0c0e, 0.06, 0.74, 1.24, B + 0.04, FL + 2.05, 7.4); art('screen', 1.18, 0.68, B + 0.075, FL + 2.05, 7.4, EAST); art('staff', 0.6, 0.2, B + 0.015, FL + 1.95, 4.2, EAST);
  art('clock', 0.34, 0.34, K + 0.45, FL + 3.1, N - 0.03);
  for (const [u, v] of [[6.6, 15.6], [9, 15.6], [7.4, 5.5]]) { bx('metal', 0.01, 0.3, 0.01, u, CEIL - 0.6, v); art('ring', 0.36, 0.36, u, CEIL - 0.92, v); }
  // back gate: wooden frame and two tall doors, standing open
  const e = k.line(W, D, 0, D), x0 = W - GATE.u - GATE.w / 2, wood = (w, h, x, y) => k.batch.add('paintIn', tint(box(w, h, 0.12).translate(x, y, -0.36), WOOD), e.m);
  wood(0.07, GATE.h, x0 + 0.035, FL + GATE.h / 2); wood(0.07, GATE.h, x0 + GATE.w - 0.035, FL + GATE.h / 2); wood(GATE.w, 0.07, x0 + GATE.w / 2, FL + GATE.h - 0.035);
  for (const s of [-1, 1]) {
    const u = GATE.u + s * (GATE.w / 2 - 0.02); pbx(0x8f5a2c, 0.045, GATE.h - 0.1, 0.68, u, FL + GATE.h / 2 - 0.03, N - 0.32); stop(u, N, u, N - 0.6, 0.04);
    for (const f of [-1, 1]) { k.add('steel', new THREE.SphereGeometry(0.035, 10, 8).toNonIndexed(), u + f * 0.06, FL + 1.02, N - 0.58); bx('steel', 0.02, 0.2, 0.02, u + f * 0.04, FL + 1.3, N - 0.58); }
  }
}

// The west wall: West Shop, a door, and the kitchen's serving counter, all opening on to the hall.
function westSide({ panel, stop, hide, skirt, bx, pbx, art, add }) {
  const shop = 13.2, door = 17, food = 19.4; // middles of the three openings
  panel('tileWall', T, V0, K, V0, [], 0.15, true);
  panel('tileWall', K, V0, K, N, [{ x: shop - 1.5 - V0, y: 0, w: 3, h: 2.7, type: 'rect' }, { x: door - 0.47 - V0, y: 0, w: 0.94, h: 2.15, type: 'rect' }, { x: food - 1.2 - V0, y: 1.1, w: 2.4, h: 1.35, type: 'rect' }], 0.3, true);
  stop(T, V0 + 0.1, K, V0 + 0.1, 0.1); stop(K - 0.08, V0 + 0.1, K - 0.08, N, 0.1); stop(K + 0.03, shop - 1.4, K + 0.03, shop + 1.4, 0.24); stop(K + 0.08, food - 1.1, K + 0.08, food + 1.1, 0.24);
  hide(T, V0, K, V0); hide(K, V0, K, D);
  skirt(T, V0 - 0.01, K, V0 - 0.01); for (const [a, b] of [[V0, shop - 1.5], [shop + 1.5, door - 0.52], [door + 0.52, N]]) skirt(K + 0.01, a, K + 0.01, b);
  // West Shop: counter with a glass display, till, stocked shelves behind
  pbx(0xb3202f, 0.5, 0.95, 2.98, K - 0.03, FL + 0.475, shop); pbx(0xe9e7e0, 0.62, 0.05, 2.98, K - 0.01, FL + 0.975, shop);
  bx('pane', 0.4, 0.5, 1.7, K - 0.1, FL + 1.25, shop - 0.55); bx('metal', 0.44, 0.03, 1.74, K - 0.1, FL + 1.51, shop - 0.55); art('shelf', 1.6, 0.42, K - 0.2, FL + 1.23, shop - 0.55, EAST); pbx(0x2b2d30, 0.3, 0.28, 0.4, K - 0.12, FL + 1.14, shop + 0.95);
  bx('tileWall', 0.1, CEIL - FL, 5, 1.9, (CEIL + FL) / 2, V0 + 2.6); bx('tileWall', 2.3, CEIL - FL, 0.1, 3, (CEIL + FL) / 2, 16); art('shelf', 4.4, 2.2, 1.97, FL + 1.2, shop, EAST); art('menu', 1.8, 0.36, 1.97, FL + 2.5, shop, EAST); bx('tube', 0.08, 0.05, 3, 3, CEIL - 0.05, shop);
  const y = FL + 2.55, v = V0 + 0.35, u = K + 0.33; pbx(GREEN, 0.66, 0.24, 0.03, u, y, v); art('west', 0.66, 0.22, u, y, v - 0.02); art('west', 0.66, 0.22, u, y, v + 0.02, NORTH);
  // ice cream freezer, electric panel, a paper notice, the wooden door
  pbx(0xb81f28, 0.62, 0.78, 1.2, K + 0.34, FL + 0.42, 15.4); pbx(0xe8ecee, 0.66, 0.08, 1.24, K + 0.34, FL + 0.85, 15.4); art('ice', 1.16, 0.58, K + 0.655, FL + 0.43, 15.4, EAST); stop(K + 0.32, 15.1, K + 0.32, 15.7, 0.34);
  pbx(0x8c979c, 0.1, 0.95, 0.42, K + 0.05, FL + 1.75, 15.5); pbx(0xe5e6f2, 0.01, 0.5, 0.42, K + 0.01, FL + 2.75, 16.15);
  pbx(WOOD, 0.05, 2.1, 0.86, K - 0.12, FL + 1.05, door); for (const s of [-1, 1]) pbx(0x4a2616, 0.12, 2.18, 0.06, K - 0.03, FL + 1.09, door + s * 0.47); pbx(0x4a2616, 0.12, 0.06, 1, K - 0.03, FL + 2.16, door); add('steel', new THREE.SphereGeometry(0.035, 10, 8).toNonIndexed(), K - 0.07, FL + 1.02, door - 0.34);
  // kitchen: marble sill, rolled-up shutter, plates, pots on a black rack
  pbx(SLAB, 0.62, 0.05, 2.5, K + 0.01, FL + 1.1, food); pbx(0x8fa596, 0.03, 0.14, 2.5, K + 0.325, FL + 1.06, food); pbx(0xd9c999, 0.16, 0.16, 2.38, K - 0.12, FL + 2.38, food);
  pbx(0xb4b9ba, 0.1, CEIL - FL, 4.6, 2.2, (CEIL + FL) / 2, 20.4); bx('tileWall', 1.9, CEIL - FL, 0.05, 3.1, (CEIL + FL) / 2, N + 0.01); bx('tileWall', 2, CEIL - FL, 0.1, 3.1, (CEIL + FL) / 2, 18); bx('tube', 0.08, 0.05, 2, 3.1, CEIL - 0.05, food);
  for (const h of [1.35, 1.8, 2.25]) pbx(0x15171a, 0.42, 0.04, 1.7, 2.5, FL + h, food - 0.2); for (const s of [-1.05, 0.65]) pbx(0x15171a, 0.42, 2.25, 0.04, 2.5, FL + 1.12, food + s);
  [[-0.75, 1.37, 0.16, 0], [-0.3, 1.37, 0.2, 0], [0.25, 1.37, 0.15, 0xb3202f], [-0.6, 1.82, 0.19, 0xb3202f], [0, 1.82, 0.16, 0], [0.4, 1.82, 0.12, 0x2f7f4a]].forEach(([d, h, r, c]) => { const g = cylinder(r, 0.2, 16, false); c ? add('paintIn', tint(g, c), 2.52, FL + h, food + d) : add('steel', g, 2.52, FL + h, food + d); });
  for (const d of [0.35, 0.68, 0.95]) add('paintIn', tint(cylinder(0.1, 0.09, 14, false, 0.13), 0xf4f2ea), K - 0.05, FL + 1.125, food + d);
  // the old white freezer in the corner, with a broom leaning on it
  pbx(0xe4e2dc, 0.62, 0.8, 0.6, K + 0.36, FL + 0.44, N - 0.36); pbx(0xb9a79a, 0.66, 0.05, 0.64, K + 0.36, FL + 0.86, N - 0.36); pbx(0x23262a, 0.4, 0.2, 0.02, K + 0.36, FL + 0.18, N - 0.67); stop(K + 0.3, N - 0.36, K + 0.42, N - 0.36, 0.33);
  add('metal', cylinder(0.014, 1.45, 6).rotateX(-0.3), K + 0.5, FL + 0.03, N - 1.12); pbx(0x141210, 0.4, 0.06, 0.12, K + 0.5, FL + 0.03, N - 1.14);
}

// The aisle between the pillars and the east wall: a shuttered counter, a door, a second counter, and at the far
// end the black door to the front walkway.
function aisle(k) {
  const { batch, panel, stop, hide, skirt, bx, pbx, art, add } = k, hatches = [[16.2, 18.6, 1.55], [9.85, 11.85, 1.9]], door = 13.7;
  panel('tileWall', AISLE, N, AISLE, 9.25, [{ x: N - WASH.v1, y: 0, w: WASH.v1 - WASH.v0, h: 2.4, type: 'rect' }, { x: N - door - 0.47, y: 0, w: 0.94, h: 2.15, type: 'rect' }, ...hatches.map(([a, b, h]) => ({ x: N - b, y: 1.1, w: b - a, h, type: 'rect' }))], 0.35);
  for (const [a, b, h] of hatches) {
    const n = 3, w = (b - a) / n; for (let i = 0; i < n; i++) art('shutter', w, h, AISLE + 0.33, FL + 1.1 + h / 2, a + (i + 0.5) * w, WEST);
    pbx(SLAB, 0.62, 0.05, b - a + 0.12, AISLE + 0.03, FL + 1.1, (a + b) / 2); pbx(0x8fa596, 0.03, 0.14, b - a + 0.12, AISLE - 0.285, FL + 1.06, (a + b) / 2); stop(AISLE - 0.02, a + 0.15, AISLE - 0.02, b - 0.15, 0.25);
  }
  pbx(WOOD, 0.05, 2.1, 0.86, AISLE + 0.12, FL + 1.05, door); for (const s of [-1, 1]) pbx(0x4a2616, 0.12, 2.18, 0.06, AISLE + 0.03, FL + 1.09, door + s * 0.47); pbx(0x4a2616, 0.12, 0.06, 1, AISLE + 0.03, FL + 2.16, door);
  add('steel', new THREE.SphereGeometry(0.035, 10, 8).toNonIndexed(), AISLE + 0.07, FL + 1.02, door + 0.34); art('east', 0.51, 0.17, AISLE - 0.015, FL + 1.95, 12.75, WEST); art('wash', 0.92, 0.34, AISLE - 0.015, FL + 2.64, (WASH.v0 + WASH.v1) / 2, WEST);
  stop(AISLE + 0.12, 9.2, AISLE + 0.12, WASH.v0 - 0.13, 0.12); stop(AISLE + 0.12, WASH.v1 + 0.13, AISLE + 0.12, N, 0.12);
  for (const [a, b] of [[9.25, door - 0.52], [door + 0.52, WASH.v0], [WASH.v1, N]]) skirt(AISLE - 0.01, a, AISLE - 0.01, b);
  bx('brick', 0.15, CEIL, 3.2, W + 0.22, CEIL / 2, 10.65); stop(W + 0.2, 9.2, W + 0.2, 12.1, 0.1); // back of this wall, seen from the arcade next door
  for (const v of [21.9, 18.3, 15.2, 12.2, 10.2]) bx('tube', 1.2, 0.05, 0.05, 13.7, CEIL - 0.04, v);
  // south end: brick towards the walkway, tiles towards the aisle
  const s0 = SIDE.u - SIDE.w / 2, s1 = SIDE.u + SIDE.w / 2, op = { y: 0, w: SIDE.w, h: SIDE.h, type: 'rect' };
  panel('brick', SHOP - 0.02, 9, W - 0.2, 9, [{ ...op, x: s0 - SHOP + 0.02 }], 0.13); panel('tileWall', AISLE + 0.05, 9.25, HALL, 9.25, [{ ...op, x: AISLE + 0.05 - s1 }], 0.12);
  stop(SHOP - 0.1, 9.13, s0 - 0.13, 9.13, 0.13); stop(s1 + 0.13, 9.13, W, 9.13, 0.13); hide(SHOP, 9.1, s0, 9.1); hide(s1, 9.1, W, 9.1); hide(s0, 9.1, s1, 9.1, TOP, FL + SIDE.h); skirt(12.35, 9.26, s0 - 0.06, 9.26);
  for (const u of [s0 + 0.025, s1 - 0.025]) { bx('metal', 0.05, SIDE.h, 0.27, u, FL + SIDE.h / 2, 9.125); bx('dark', 0.04, SIDE.h - 0.06, 0.5, u, FL + SIDE.h / 2 - 0.02, 9.52); for (const y of [0.25, 1.05, 1.95]) bx('metal', 0.055, 0.06, 0.5, u, FL + y, 9.52); stop(u, 9.25, u, 9.73, 0.04); }
  bx('metal', SIDE.w, 0.05, 0.27, SIDE.u, FL + SIDE.h - 0.025, 9.125);
  add('dark', new THREE.CircleGeometry(0.18, 24), 13.6, FL + 3.35, 9.265, NORTH); add('dark', new THREE.CircleGeometry(0.18, 24), 13.6, FL + 3.35, 8.985); // exhaust hole
  // steel chairs with dark pads and a folded table, moved aside so the door can be used
  for (const [u, v, ry] of [[12.75, 10.35, 0.2], [13.2, 10.9, 2.9], [12.7, 11.15, -1.3]]) {
    const place = new THREE.Matrix4().makeRotationY(ry).setPosition(u, FL, -v).premultiply(k.m), part = (mat, w, h, d, x, y, z) => batch.add(mat, mat === 'steel' ? box(w, h, d).translate(x, y, z) : tint(box(w, h, d).translate(x, y, z), 0x2e1a17), place);
    part('paintIn', 0.4, 0.05, 0.4, 0, 0.46, 0); part('paintIn', 0.24, 0.42, 0.03, 0, 0.76, 0.2); for (const x of [-0.19, 0.19]) { part('steel', 0.025, 0.46, 0.025, x, 0.23, -0.18); part('steel', 0.025, 1.05, 0.025, x, 0.525, 0.2); part('steel', 0.02, 0.02, 0.38, x, 0.2, 0); } part('steel', 0.4, 0.025, 0.025, 0, 1.04, 0.2); part('steel', 0.4, 0.02, 0.02, 0, 0.2, -0.18); seat(k.col, place, 0, 0.485, 0, [0, -1]);
  }
  stop(12.75, 10.4, 12.95, 11, 0.36);
  bx('dark', 1.05, 0.72, 0.06, 12.95, FL + 0.72, 9.5); for (const x of [-0.35, 0.35]) { bx('metal', 0.04, 0.72, 0.04, 12.95 + x, FL + 0.36, 9.58); bx('metal', 0.04, 0.04, 0.4, 12.95 + x, FL + 0.02, 9.58); } stop(12.5, 9.5, 13.35, 9.5, 0.12);
}

// Washrooms: a passage with a red carpet leads to two basins and a mirror. It turns right there: the female
// washroom is straight ahead at the end, the male one beside the basins, on the same wall.
function washroom({ panel, stop, skirt, bx, pbx, art, add }) {
  const { v0, v1, u1, u2, v2 } = WASH, u0 = AISLE + 0.3, c = (v0 + v1) / 2;
  panel('tileWall', u2, v0, u0, v0); panel('tileWall', u0, v1, u1, v1); panel('tileWall', u2, v2, u2, v0); panel('tileWall', u1, v2, u2, v2); panel('tileWall', u1, v1, u1, v2);
  bx('ceil', u1 - u0 + 0.1, 0.1, v1 - v0, (u0 + u1) / 2, FL + 2.75, c); bx('ceil', u1 - u2 + 0.1, 0.1, v0 - v2 + 0.05, (u1 + u2) / 2, FL + 2.75, (v0 + v2) / 2 - 0.025);
  stop(u0, v1 + 0.1, u1, v1 + 0.1, 0.1); stop(u0, v0 - 0.1, u2 - 0.1, v0 - 0.1, 0.1); stop(u2 - 0.1, v0 - 0.1, u2 - 0.1, v2 - 0.1, 0.1); stop(u2, v2 - 0.1, u1, v2 - 0.1, 0.1); stop(u1 + 0.1, v2, u1 + 0.1, v1, 0.1); stop(u1 - 0.22, v0 + 0.2, u1 - 0.22, v1 - 0.2, 0.25);
  skirt(u0, v0 + 0.01, u2, v0 + 0.01); skirt(u0, v1 - 0.01, u1, v1 - 0.01); skirt(u2 + 0.01, v2, u2 + 0.01, v0);
  const du = (u1 + u2) / 2, dv = 18.85; // middles of the two doors, both closed
  skirt(u2, v2 + 0.01, du - 0.47, v2 + 0.01); skirt(du + 0.47, v2 + 0.01, u1, v2 + 0.01); skirt(u1 - 0.01, v2, u1 - 0.01, dv - 0.47); skirt(u1 - 0.01, dv + 0.47, u1 - 0.01, v1);
  pbx(WOOD, 0.8, 2.05, 0.04, du, FL + 1.025, v2 + 0.02); pbx(WOOD, 0.04, 2.05, 0.8, u1 - 0.02, FL + 1.025, dv);
  for (const s of [-1, 1]) { pbx(0x4a2616, 0.06, 2.12, 0.08, du + s * 0.43, FL + 1.06, v2 + 0.04); pbx(0x4a2616, 0.08, 2.12, 0.06, u1 - 0.04, FL + 1.06, dv + s * 0.43); }
  pbx(0x4a2616, 0.92, 0.06, 0.08, du, FL + 2.1, v2 + 0.04); pbx(0x4a2616, 0.08, 0.06, 0.92, u1 - 0.04, FL + 2.1, dv);
  const knob = (u, v) => add('steel', new THREE.SphereGeometry(0.035, 10, 8).toNonIndexed(), u, FL + 1.02, v); knob(du - 0.32, v2 + 0.07); knob(u1 - 0.07, dv + 0.32);
  art('female', 0.46, 0.3, du, FL + 2.38, v2 + 0.015, NORTH); art('male', 0.46, 0.3, u1 - 0.015, FL + 2.38, dv, WEST); bx('tube', 0.05, 0.05, 0.9, du, FL + 2.68, dv);
  pbx(0xb0121c, 3.7, 0.014, 0.92, u0 + 1.95, FL + 0.013, c);
  pbx(0xdfe5e6, 0.03, 0.68, 1.22, u1 - 0.02, FL + 1.62, c); pbx(0x9fb1b6, 0.03, 0.62, 1.16, u1 - 0.03, FL + 1.62, c); bx('tube', 0.05, 0.05, 1, u1 - 0.05, FL + 2.18, c);
  for (const s of [-0.33, 0.33]) {
    add('paintIn', tint(cylinder(0.08, 0.7, 14, false, 0.07), 0xf3f1ee), u1 - 0.2, FL, c + s); pbx(0xf7f6f3, 0.4, 0.15, 0.5, u1 - 0.22, FL + 0.77, c + s); pbx(0xc9cdcc, 0.27, 0.01, 0.38, u1 - 0.24, FL + 0.848, c + s);
    bx('steel', 0.03, 0.12, 0.03, u1 - 0.07, FL + 0.9, c + s); bx('steel', 0.12, 0.025, 0.025, u1 - 0.12, FL + 0.95, c + s);
  }
  // glass door, open against the side wall
  bx('pane', 0.86, 2.3, 0.02, u0 + 0.5, FL + 1.17, v0 + 0.09); bx('steel', 0.025, 0.4, 0.025, u0 + 0.84, FL + 1.05, v0 + 0.14); stop(u0 + 0.1, v0 + 0.08, u0 + 0.9, v0 + 0.08, 0.03);
}

function furniture(k) {
  const { batch, m, add, bx, pbx, stop, col, at } = k;
  const chair = (u, v, ry) => { // ry = 0 faces north
    const place = new THREE.Matrix4().makeRotationY(ry).setPosition(u, FL, -v).premultiply(m), part = (w, h, d, x, y, z) => batch.add('paintIn', tint(box(w, h, d).translate(x, y, z), LIME), place);
    part(0.43, 0.035, 0.42, 0, 0.45, 0); for (const x of [-0.19, 0.19]) { part(0.035, 0.45, 0.04, x, 0.225, -0.18); part(0.035, 0.5, 0.04, x, 0.25, 0.2); }
    batch.add('art', picture('chair', 0.44, 0.44).rotateX(0.16).translate(0, 0.67, 0.24), place); seat(col, place, 0, 0.468, 0, [0, -1]);
  };
  // one solid shape per table with its chairs, so nobody gets caught between chair legs
  const table = (u, v, L, hex, sides, dishes) => {
    pbx(hex, L, 0.035, 0.8, u, FL + 0.745, v);
    for (const s of [-1, 1]) { const x = u + s * (L / 2 - 0.3); bx('steel', 0.06, 0.72, 0.06, x, FL + 0.37, v); bx('metal', 0.06, 0.04, 0.66, x, FL + 0.03, v); }
    const n = Math.floor(L / 0.7);
    for (let i = 0; i < n; i++) {
      const x = u + (i - (n - 1) / 2) * (L / n), j = Math.sin(u * 7 + v * 3 + i * 5) * 0.16, out = 0.56 + Math.abs(j) * 0.4; // not all pushed in neatly
      if (sides.includes('s')) chair(x, v - out, j); if (sides.includes('n')) chair(x, v + out, Math.PI - j);
    }
    for (let i = 0; i < dishes; i++) add('paintIn', tint(cylinder(0.09, 0.02, 14, false, 0.12), i % 3 === 1 ? 0xe9b36a : 0xf4efe2), u + (i - (dishes - 1) / 2) * 0.32, FL + 0.764, v + (i % 2 ? 0.17 : -0.15));
    stop(u - L / 2 + 0.35, v, u + L / 2 - 0.35, v, 0.72);
  };
  table(6.4, 5.7, 1.7, WHITE, 'ns', 4); table(2.9, 5.2, 1.7, WHITE, 'ns', 5); table(6.3, 8.9, 2.1, BLUE, 'ns', 3); table(2.4, 9.35, 1.8, BLUE, 's', 2);
  table(9.2, 18.3, 1.7, WHITE, 'ns', 5); table(8.7, 14.2, 1.7, WHITE, 'ns', 2); chair(K + 0.45, 21.15, NORTH); stop(K + 0.4, 21.15, K + 0.5, 21.15, 0.24); table(5.6, 1.35, 1.6, WHITE, 'ns', 1);
  for (const [u, v] of [[6.9, 8.85], [8.65, 18.5]]) add('paintIn', tint(cylinder(0.075, 0.24, 12, false, 0.09), 0xe77f95), u, FL + 0.764, v); for (const u of [6.05, 6.3]) pbx(0xc8242e, 0.2, 0.05, 0.13, u, FL + 0.79, 5.95, 0.4); // jugs, two packets
  for (const u of [1.5, 3.25]) { // orange benches against the shop's side wall
    pbx(ORANGE, 1.65, 0.42, 0.55, u, FL + 0.24, 10.58); pbx(ORANGE, 1.65, 1.15, 0.14, u, FL + 0.6, 10.9); for (const s of [-0.41, 0.41]) pbx(0xd4531f, 0.78, 0.08, 0.5, u + s, FL + 0.48, 10.56); for (const s of [-0.41, 0.41]) seat(col, m, u + s, FL + 0.52, -10.5, [0, 1]);
  }
  stop(0.85, 10.65, 3.95, 10.65, 0.33);
  // packs of water and soft drinks stacked along the north wall
  const pack = (u, y, hex, cap) => { for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) { const x = u - 0.2 + i * 0.08, v = N - 0.4 + j * 0.085; add('paintIn', tint(cylinder(0.036, 0.175, 6, true, 0.034), hex), x, FL + y, v); add('paintIn', tint(cylinder(0.034, 0.045, 6, true, 0.012), hex), x, FL + y + 0.175, v); add('paintIn', tint(cylinder(0.015, 0.025, 6, false), cap), x, FL + y + 0.22, v); } };
  const WATER = 0xb9d3dd, COLA = 0x2a1512; [[8.35, 1], [8.87, 2], [9.39, 3], [9.91, 3], [10.43, 3], [10.95, 3]].forEach(([u, n], k) => { for (let i = 0; i < n; i++) k === 3 && i === 2 ? pack(u, i * 0.25, 0x2f8a3a, 0x1f6a2a) : k > 2 && i < 2 ? pack(u, i * 0.25, COLA, 0xb3202a) : pack(u, i * 0.25, WATER, 0x2450b0); }); stop(8.3, N - 0.28, 11, N - 0.28, 0.24);
  // potted palms by the west wall, a spiky plant inside the front door
  for (const [u, v, n, L, w, lift, seed] of [[1.5, 7.6, 11, 0.95, 0.5, 1.3, 1], [2.35, 7.45, 9, 0.75, 0.42, 1.15, 2], [10.95, 5.4, 15, 0.9, 0.22, 1.35, 3]]) {
    add('paintIn', tint(cylinder(0.17, 0.3, 16, false, 0.22), 0x6f3a2a), u, FL, v); add('dark', new THREE.CircleGeometry(0.2, 16).rotateX(-Math.PI / 2), u, FL + 0.305, v);
    for (let i = 0; i < n; i++) add('frond', frond(L * (0.75 + 0.25 * Math.sin(i * 3.7 + seed) ** 2), w, 0.55, 5).rotateZ(lift - (i % 3) * 0.22).rotateY(i * 2.399 + seed), u, FL + 0.3, v);
    col.addCircle(...at(u, v), 0.25);
  }
}

// Steel seats under the window, and the bins in front.
function walkway({ add, bx, pbx, art, stop, col, at, m }) {
  for (let i = 0; i < 3; i++) { const v = 4.75 + i * 0.58; pbx(0xb4b8ba, 0.45, 0.03, 0.54, SHOP + 0.42, FL + 0.43, v, 0, 'paint'); add('paint', tint(box(0.03, 0.46, 0.54), 0xb4b8ba).rotateZ(0.2), SHOP + 0.16, FL + 0.67, v); seat(col, m, SHOP + 0.42, FL + 0.445, -v, [1, 0]); }
  bx('steel', 0.06, 0.06, 1.8, SHOP + 0.4, FL + 0.38, 5.33); for (const v of [4.6, 6.05]) { bx('steel', 0.5, 0.05, 0.05, SHOP + 0.4, FL + 0.03, v); bx('steel', 0.05, 0.38, 0.05, SHOP + 0.4, FL + 0.2, v); }
  stop(SHOP + 0.35, 4.75, SHOP + 0.35, 5.9, 0.3);
  for (const u0 of [1.5, 4.6, 7.7]) { // black steel benches along the south walkway, backs to the field
    for (let i = 0; i < 3; i++) { const u = u0 + i * 0.58; pbx(0x2b2e31, 0.54, 0.03, 0.46, u, FL + 0.43, 1.02, 0, 'paint'); add('paint', tint(box(0.54, 0.46, 0.03), 0x2b2e31).rotateX(0.2), u, FL + 0.67, 0.76); seat(col, m, u, FL + 0.445, -1.02, [0, -1]); }
    bx('steel', 1.8, 0.05, 0.05, u0 + 0.58, FL + 0.38, 1); for (const e of [-0.35, 1.5]) { bx('steel', 0.05, 0.05, 0.5, u0 + e, FL + 0.03, 1); bx('steel', 0.05, 0.38, 0.05, u0 + e, FL + 0.2, 1); } stop(u0 - 0.1, 0.95, u0 + 1.25, 0.95, 0.28);
  }
  for (const [u, v, hex, hood] of [[W + 0.5, -0.45, 0x0f6f62], [W + 0.6, 1.55, 0x0f6f62], [W + 0.5, 5.95, 0x1c5fb8, 1], [W + 0.95, 8.62, 0x2c7431, 1]]) {
    const g = tint(box(0.5, 0.82, 0.5), hex), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) { p.setX(i, p.getX(i) * 0.78); p.setZ(i, p.getZ(i) * 0.78); }
    add('paint', g, u, 0.41, v); pbx(hex, 0.57, 0.06, 0.57, u, 0.84, v, 0, 'paint'); col.addCircle(...at(u, v), 0.27);
    if (hood) { pbx(hex, 0.46, 0.2, 0.46, u, 0.96, v, 0, 'paint'); pbx(0x14181a, 0.02, 0.12, 0.32, u + 0.23, 0.96, v, 0, 'paint'); } else art('bin', 0.2, 0.2, u + 0.255, 0.55, v, EAST);
  }
}

// Ceiling fans: one mesh drawn many times, turning while someone is near enough to notice.
export function buildFans(data, M, still) {
  const { at, m } = frame(ccw(data.buildings.find(b => b.kind === 'student').poly)), parts = [cylinder(0.02, 0.55, 6).translate(0, 0.05, 0), cylinder(0.11, 0.13, 14, false).translate(0, -0.06, 0)];
  for (let i = 0; i < 3; i++) parts.push(box(0.56, 0.012, 0.13).rotateX(0.16).translate(0.4, 0, 0).rotateY(i * Math.PI * 2 / 3));
  const mesh = new THREE.InstancedMesh(mergeGeometries(parts), M.ceil, FANS.length), q = new THREE.Matrix4(), [x0, y0] = at(8, 11); let a = 0;
  const pose = () => { FANS.forEach(([u, v], i) => mesh.setMatrixAt(i, q.makeRotationY(a + i * 1.3).setPosition(u, CEIL - 0.6, -v).premultiply(m))); mesh.instanceMatrix.needsUpdate = true; };
  pose(); mesh.receiveShadow = true;
  mesh.userData.turn = (dt, x, y) => { if (still || Math.hypot(x - x0, y - y0) > 45) return; a = (a - dt * 9) % (Math.PI * 2); pose(); };
  return mesh;
}
