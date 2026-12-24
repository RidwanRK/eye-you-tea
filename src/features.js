// Everything that is not a building: boundary wall, gates, the Five Fundamentals Gate, minaret,
// the arched screens and parapets round the ponds, courts, kiosk, kerbs, hedges and lamps.
import * as THREE from 'three';
import { seat } from './props.js';
import { wallGeometry, glassGeometry, openingPoints, metricUV, edgeMatrix, box, cylinder } from './kit.js';
import { ccw, flatGeometry, shapeFromRing, pointInPoly } from './util.js';
import { buildWalks, spikes, latticeArches } from './walks.js';
import { buildYard } from './yard.js';
import { buildNorth } from './north.js';
import { buildSports } from './sports.js';
import { buildBeds } from './garden.js';
import { buildDetails } from './details.js';
import { buildTerraces, wallBase } from './terraces.js';
import { boardPicture } from './details-art.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function buildFeatures(data, batch, col) {
  boundaryWall(data, batch, col);
  mainGate(data.mainGate, batch, col);
  fiveGate(data.gate5, batch, col);
  minaret(data.minaret, batch, col);
  for (const s of data.screens) polyline(s, (m, L, a, b) => { screen(m, L, a, b, batch, col); bank(m, L, a, b, data.water, batch); });
  for (const s of data.parapets) polyline(s, (m, L, a, b) => { parapet(m, L, a, b, wallBase(data, a, b), batch, col); bank(m, L, a, b, data.water, batch); });
  for (const [x, y] of data.cylinders) { // three brick cylinders standing in the water by the mosque
    const m = toM(x, y); batch.add('brick', cylinder(2.75, 5.2, 32).translate(0, -1.2, 0), m);
    batch.add('band', cylinder(2.79, 0.14, 32).translate(0, 3.9, 0), m);
    batch.add('roof', new THREE.CircleGeometry(2.75, 32).rotateX(-Math.PI / 2).translate(0, 3.98, 0), m); col.addCircle(x, y, 2.75);
  }
  portal(data.portal, batch, col);
  batch.add('plaza', flatGeometry([shapeFromRing(ccw(data.plaza))], 0.03));
  plazaGrid(data.plaza, data.buildings.find(b => b.kind === 'mosque').poly, batch);
  courts(data.courts, batch, col);
  kiosk(data.kiosk, batch, col);
  for (const [x, y] of data.globes) globeLamp(x, y, batch, col);
  data.flags.forEach(([x, y], i) => { const m = toM(x, y); batch.add('lines', cylinder(0.05, 8.5, 8), m); batch.add('board', boardPicture(['flagOIC', 'flagBD', 'flagIUT'][i % 3], 1.5, 0.95).translate(0.8, 7.9, 0), m); col.addCircle(x, y, 0.15); });
  for (const line of data.kerbs) polyline(line, (m, L) => put(batch, 'band', m, L + 0.1, 0.13, 0.22, L / 2, 0.065, 0));
  for (const line of data.hedges) polyline(line, (m, L, a, b) => { put(batch, 'hedge', m, L, 0.75, 0.9, L / 2, 0.375, 0); col.addWall(...a, ...b, 0.4); });
  // short white posts along the footpath in front of the gym
  for (const line of data.posts) polyline(line, (m, L, a, b) => { const n = Math.round(L / 2.6); for (let i = 0; i <= n; i++) { const t = i / n, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t; put(batch, 'cream', m, 0.14, 0.9, 0.14, t * L, 0.45, 0); col.addCircle(x, y, 0.1); } });
  buildTerraces(data, batch, col);
  buildWalks(data, batch, col);
  buildYard(data, batch, col);
  buildNorth(data, batch, col);
  buildSports(data, batch, col);
  buildBeds(data, batch, col);
  buildDetails(data, batch, col);
}

const toM = (x, y, rot = 0) => new THREE.Matrix4().makeRotationY(rot).setPosition(x, 0, -y);
const shift = (m, x, y, z, r = 0) => m.clone().multiply(new THREE.Matrix4().makeRotationY(r).setPosition(x, y, z));
const put = (batch, mat, m, w, h, d, x, y, z) => batch.add(mat, box(w, h, d).translate(x, y, z), m);
function polyline(pts, fn) { for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > 0.2) fn(edgeMatrix(...a, ...b), L, a, b); } }
// collision capsule given in a structure's local space (x along, z across)
function wallLocal(col, m, x0, z0, x1, z1, r) {
  const a = new THREE.Vector3(x0, 0, z0).applyMatrix4(m), b = new THREE.Vector3(x1, 0, z1).applyMatrix4(m);
  col.addWall(a.x, -a.z, b.x, -b.z, r);
}

function boundaryWall(data, batch, col) {
  const ring = ccw(data.boundary);
  for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length];
    const L = Math.hypot(bx - ax, by - ay); if (L < 0.5) continue;
    const dx = (bx - ax) / L, dy = (by - ay) / L;
    // leave a gap where a gate stands in this stretch of wall
    let pieces = [[0, L]];
    for (const g of [data.mainGate, data.oldGate]) {
      const s = (g.x - ax) * dx + (g.y - ay) * dy, off = Math.abs((g.x - ax) * dy - (g.y - ay) * dx);
      if (off < 1 && s > 0 && s < L) pieces = [[0, Math.max(0, s - g.half)], [Math.min(L, s + g.half), L]];
    }
    for (const [s0, s1] of pieces) {
      const l = s1 - s0; if (l < 0.5) continue;
      const x0 = ax + dx * s0, y0 = ay + dy * s0, x1 = ax + dx * s1, y1 = ay + dy * s1, m = edgeMatrix(x0, y0, x1, y1);
      batch.add('brick', wallGeometry(l, 2.6, 0.3, [], { back: true }).translate(0, -0.2, 0), m);
      put(batch, 'band', m, l, 0.1, 0.42, l / 2, 2.45, -0.15);
      for (let p = 0; p <= l; p += 4) put(batch, 'band', m, 0.5, 2.6, 0.5, Math.min(p, l - 0.25), 1.3, -0.15);
      col.addWall(x0, y0, x1, y1, 0.3);
    }
  }
}

const bars = (w, h) => {
  const parts = [];
  for (let x = -w / 2; x <= w / 2; x += 0.24) parts.push(box(0.045, h, 0.045).translate(x, h / 2 + 0.1, 0));
  for (const y of [0.2, h / 2, h]) parts.push(box(w, 0.08, 0.08).translate(0, y, 0));
  return mergeGeometries(parts);
};

// A band that follows a pointed arch, from outline (w0, h0) in to (w1, h1), `d` deep behind z = 0.
function archBand(w0, h0, w1, h1, d, k = 0.8) {
  const out = openingPoints({ x: -w0 / 2, y: 0, w: w0, h: h0, type: 'pointed', k }, 12), inn = openingPoints({ x: -w1 / 2, y: 0, w: w1, h: h1, type: 'pointed', k }, 12).reverse();
  return metricUV(new THREE.ExtrudeGeometry(new THREE.Shape([...out, ...inn]), { depth: d, bevelEnabled: false }).translate(0, 0, -d));
}
// "IUT" in raised letters, 1.75 m wide, centred on x = 0 with its foot at y = 0.
function letters(batch, m) {
  const h = 0.95, b = (w, hh, x, y) => put(batch, 'cream', m, w, hh, 0.08, x, y, 0.05);
  b(0.13, h, -0.72, h / 2); b(0.3, 0.05, -0.72, 0.03); b(0.3, 0.05, -0.72, h - 0.03);                              // I
  b(0.13, h - 0.2, -0.3, h / 2 + 0.1); b(0.07, h - 0.2, 0.17, h / 2 + 0.1); b(0.42, 0.13, -0.07, 0.14); b(0.28, 0.05, -0.3, h - 0.03); b(0.24, 0.05, 0.17, h - 0.03); // U
  b(0.13, h, 0.72, h / 2); b(0.66, 0.08, 0.72, h - 0.04); b(0.05, 0.2, 0.42, h - 0.12); b(0.05, 0.2, 1.02, h - 0.12); b(0.28, 0.05, 0.72, 0.03); // T
}

// Main gate, after photographs. A square brick gatehouse under flared concrete eaves, with a stepped
// concrete arch in each side. The road runs through the street and campus arches; the side arches are
// walled up to canopy height with two arched windows. Thin canopies on round columns wrap both flanks and
// carry the name boards towards the street. Local x runs along the boundary (north), +z is the street.
function mainGate(g, batch, col) {
  const o = toM(g.x, g.y, g.rot), W = 11.4, H = 9.6, zf = -2.9, zc = zf - W / 2, m = shift(o, 0, 0, zc);
  const A = [[8.6, 8.45], [7.6, 7.93], [6.6, 7.42], [5.6, 6.9]], K = 0.8; // outline of each step of the arch
  for (let f = 0; f < 4; f++) {
    const r = f * Math.PI / 2, e = m.clone().multiply(new THREE.Matrix4().makeRotationY(r)).multiply(new THREE.Matrix4().makeTranslation(0, 0, W / 2)); // face plane, +z outwards
    batch.add('brick', wallGeometry(W, H, 0.8, [{ x: (W - A[0][0]) / 2, y: 0, w: A[0][0], h: A[0][1], type: 'pointed', k: K, glass: false }], { back: true }), shift(e, -W / 2, 0, 0));
    for (let i = 0; i < 3; i++) batch.add('render', archBand(...A[i], ...A[i + 1], 0.95 - i * 0.2, K), shift(e, 0, 0, 0.12 - i * 0.2));
    put(batch, 'band', e, W + 0.1, 0.12, 0.12, 0, H - 0.62, 0.04); // dentil course under the eaves
    for (let x = -W / 2 + 0.15; x < W / 2; x += 0.3) put(batch, 'brick', e, 0.14, 0.16, 0.12, x, H - 0.78, 0.05);
    if (f % 2) { // side arch: low wall with two arched windows
      const ops = [-1.35, 1.35].map(x => ({ x: 2.8 + x - 0.6, y: 0.95, w: 1.2, h: 2.0, type: 'pointed', k: 0.8, dim: true }));
      batch.add('brick', wallGeometry(5.6, 3.7, 0.3, ops, { back: true }), shift(e, -2.8, 0, -0.35)); batch.add('glassDim', glassGeometry(ops, -0.15), shift(e, -2.8, 0, -0.35));
      for (const p of ops) batch.add('lines', archBand(1.42, 2.12, 1.2, 2.0, 0.1), shift(e, p.x + 0.6 - 2.8, 0.94, -0.3));
      // "IUT" near the street corner, high on both side faces
      letters(batch, shift(e, (f === 1 ? -1 : 1) * (W / 2 - 1.55), 7.55, 0));
      wallLocal(col, e, -W / 2 + 0.4, -0.4, W / 2 - 0.4, -0.4, 0.42);
    } else for (const s of [-1, 1]) wallLocal(col, e, s * 3.45, -0.35, s * (W / 2 - 0.4), -0.35, 0.55);
  }
  // emblems either side of the street arch: the crest on the left, the round one of the OIC on the right
  for (const d of [0.03, 0.055, 0.08]) { batch.add('board', boardPicture('crest', 0.92), shift(o, -4.5, 7.5, zf + d)); batch.add('board', boardPicture('globe', 1.0), shift(o, 4.5, 7.5, zf + d)); }
  // flared eaves: an upturned pyramid, flat on top
  const flare = new THREE.CylinderGeometry((W / 2 + 1.95) * Math.SQRT2, (W / 2 + 0.06) * Math.SQRT2, 1.6, 4, 1).rotateY(Math.PI / 4).toNonIndexed(); flare.computeVertexNormals();
  batch.add('render', metricUV(flare).translate(0, H + 0.8, 0), m); put(batch, 'render', m, W + 4.0, 0.12, W + 4.0, 0, H + 1.63, 0);
  put(batch, 'slab', m, W - 1.7, 0.2, W - 1.7, 0, H - 0.6, 0);
  for (const x of [-3.3, 3.3]) for (const z of [-1.9, 1.9]) { batch.add('render', cylinder(0.24, H - 0.7, 18).translate(x, 0, z), m); wallLocal(col, m, x, z, x, z + 0.01, 0.26); }
  // canopies
  const yc = 3.55, out = 12.6, post = (x, z) => { batch.add('render', cylinder(0.19, yc, 14).translate(x, 0, z), o); wallLocal(col, o, x, z, x, z + 0.01, 0.2); };
  const zb = zc - W / 2; // back (campus) face
  for (const s of [-1, 1]) {
    const roof = (x0, x1, z0, z1) => put(batch, 'render', o, x1 - x0, 0.26, z1 - z0, s * (x0 + x1) / 2, yc + 0.13, (z0 + z1) / 2);
    roof(W / 2 + 0.02, out, zb - 2.4, -0.35); roof(4.5, W / 2 + 0.02, zf + 0.14, -0.35); roof(4.5, W / 2 + 0.02, zb - 2.4, zb - 0.14);
    for (const x of [5.0, 7.4, 9.8, 12.2]) { post(s * x, -0.75); post(s * x, zb - 2.0); }
    for (const z of [-5.2, -8.6, -12]) post(s * 9.3, z);
    // name board standing on the street edge of the canopy
    const L = 8.0, xm = s * (4.55 + L / 2);
    put(batch, 'dark', o, L + 0.08, 1.52, 0.14, xm, yc + 1.02, -0.5);
    batch.add(s < 0 ? 'sign' : 'board', s < 0 ? new THREE.PlaneGeometry(L, 1.45) : boardPicture('gate2', L, 1.45), shift(o, xm, yc + 1.02, -0.42)); // English and Bengali, then Arabic and French
    // street wall below it: panels between piers, sloped brick base, and a return to the gatehouse
    const x0 = 4.75, len = out + 0.6 - x0, wm = shift(o, s > 0 ? x0 : -x0 - len, 0, 0);
    batch.add('brick', wallGeometry(len, 2.35, 0.35, [], { back: true }).translate(0, -0.2, 0), wm); put(batch, 'band', wm, len + 0.06, 0.12, 0.5, len / 2, 2.2, -0.17); put(batch, 'band', wm, len, 0.5, 0.02, len / 2, 0.25, 0.005);
    for (const x of [0.25, len / 2, len - 0.25]) put(batch, 'band', wm, 0.5, 2.36, 0.41, x, 1.12, -0.175);
    wallLocal(col, wm, 0, -0.17, len, -0.17, 0.25);
    put(batch, 'brick', o, 0.35, 2.15, -zf, s * (x0 + 0.17), 1.07, zf / 2); wallLocal(col, o, s * (x0 + 0.17), zf, s * (x0 + 0.17), 0, 0.2);
    put(batch, 'hedge', o, 0.7, 0.7, -zf - 0.3, s * (x0 - 0.4), 0.35, zf / 2);
    for (let i = 0; i < 5; i++) batch.add('hedge', new THREE.SphereGeometry(0.55 + (i % 3) * 0.08, 10, 8).translate(s * (5.6 + i * 1.7), 0.5, zb - 3.4 - (i % 2) * 0.5), o);
  }
  // low steel gate across the road (the campus ends here)
  batch.add('metal', bars(5.5, 1.5), shift(o, 0, 0, zf - 0.45)); wallLocal(col, o, -3, zf - 0.45, 3, zf - 0.45, 0.35);
}

// Five Fundamentals Gate, after photographs: five equal brick slabs across the walkway, almost as wide as
// they are tall, each cut by the same broad pointed arch with a raised brick ring. Short beams tie them
// together a third of the way up, at the outer ends and at the arch. The ends stand in the ponds.
function fiveGate(g, batch, col) {
  const m = toM(g.x, g.y, g.rot + Math.PI / 2), W = 13.4, H = 12.2, t = 0.85, step = 1.95, w = 7.7, h = 10.35, sink = 1.3, K = 0.95;
  for (let i = 0; i < 5; i++) {
    const z = (i - 2) * step, f = shift(m, 0, 0, z + t / 2);
    batch.add('brick', wallGeometry(W, H + sink, t, [{ x: (W - w) / 2, y: 0, w, h: h + sink, type: 'pointed', k: K, glass: false }], { back: true }), shift(f, -W / 2, -sink, 0));
    // two courses of brick on edge round the arch, on the front and back of the group
    if (i === 0 || i === 4) for (const [a, b, d] of [[0.82, 0.46, 0.04], [0.42, 0.0, 0.07]]) {
      const ring = archBand(w + a, h + a * 0.62, w + b, h + b * 0.62, 0.1, K);
      batch.add('band', ring, i === 4 ? shift(f, 0, 0, d) : shift(m, 0, 0, z - t / 2 - d, Math.PI));
    }
    if (i < 4) for (const s of [-1, 1]) for (const x of [W / 2 - 0.4, w / 2 + 0.4]) put(batch, 'brick', m, 0.62, 0.45, step - t, s * x, 4.05, z + step / 2);
  }
  for (const s of [-1, 1]) wallLocal(col, m, s * (w / 2 + 0.45), -2 * step, s * (w / 2 + 0.45), 2 * step, 0.42);
}

// Minaret: a round brick shaft under a cube with a half-round opening in each face.
function minaret(mn, batch, col) {
  const m = toM(mn.x, mn.y, -0.14), H = mn.h, L = 4.9;
  batch.add('brick', cylinder(1.5, H, 32), m);
  for (let i = 0; i < 4; i++)
    batch.add('brick', wallGeometry(L, L, 0.4, [{ x: 0.95, y: 1.5, w: 3.0, h: 2.5, type: 'bowl', glass: false }], { back: true }), m.clone().multiply(new THREE.Matrix4().makeRotationY(i * Math.PI / 2)).multiply(new THREE.Matrix4().makeTranslation(-L / 2, H, L / 2)));
  put(batch, 'concrete', m, L - 0.1, 0.25, L - 0.1, 0, H + 0.12, 0); put(batch, 'brick', m, L - 0.1, 0.3, L - 0.1, 0, H + L - 0.2, 0);
  for (const s of [-1, 1]) batch.add('metal', cylinder(0.12, 0.5, 12, false, 0.28).rotateX(s * Math.PI / 2).translate(0, H + 2.9, s * 0.8), m); // loudspeakers
  col.addCircle(mn.x, mn.y, 1.6);
}

// Screen between plaza and pond: wide shallow arches over a parapet pierced by low ones.
function screen(m, L, a, b, batch, col) {
  const H = 4.1, t = 0.45, n = Math.max(1, Math.round(L / 5.6)), p = L / n, w = p - 0.85, ops = [];
  for (let i = 0; i < n; i++) { const x = (i + 0.5) * p - w / 2; ops.push({ x, y: 1.35, w, h: 2.2, type: 'segment', rise: 0.8, glass: false }, { x: x + 0.1, y: 0.3, w: w - 0.2, h: 0.55, type: 'segment', rise: 0.55, glass: false }); }
  batch.add('brick', wallGeometry(L, H, t, ops, { back: true }).translate(0, 0, t / 2), m); put(batch, 'band', m, L, 0.1, t + 0.08, L / 2, H + 0.04, 0);
  latticeArches(batch, m, ops.filter((_, i) => i % 2), t / 2); spikes(batch, m, L, 1.35);
  col.addWall(...a, ...b, 0.3);
}
// Roadside pond wall: waist-high brick piers with a shallow arch between each pair. Beside a raised walk it stands on a
// solid brick plinth as high as the walk (base), so its arches start above the paving and not in it.
function parapet(m0, L, a, b, base, batch, col) {
  const H = 1.0, t = 0.38, n = Math.max(1, Math.round(L / 5.0)), p = L / n, w = p - 0.7, ops = [], m = shift(m0, 0, base, 0);
  for (let i = 0; i < n; i++) ops.push({ x: (i + 0.5) * p - w / 2, y: 0.06, w, h: 0.68, type: 'segment', rise: 0.66, glass: false });
  batch.add('brick', wallGeometry(L, H, t, ops, { back: true }).translate(0, 0, t / 2), m); put(batch, 'band', m, L + 0.1, 0.1, t + 0.06, L / 2, H + 0.04, 0);
  if (base > 0) put(batch, 'brick', m0, L, base, t + 0.06, L / 2, base / 2, 0);
  for (let i = 0; i <= n; i++) put(batch, 'brick', m0, 0.62, H + 0.02 + base, t + 0.16, i * p, (H + 0.02 + base) / 2, 0);
  latticeArches(batch, m, ops, t / 2); spikes(batch, m, L, H + 0.08);
  col.addWall(...a, ...b, 0.3);
}
// Sloping brick bank from the foot of a pond wall down into the water.
function bank(m, L, a, b, ponds, batch) {
  const nx = (b[1] - a[1]) / L, ny = -(b[0] - a[0]) / L, wet = s => ponds.some(w => pointInPoly((a[0] + b[0]) / 2 + nx * s * 1.6, (a[1] + b[1]) / 2 + ny * s * 1.6, w));
  const s = wet(1) ? 1 : wet(-1) ? -1 : 0; if (!s) return;
  batch.add('brick', box(L, 0.1, 1.5).rotateX(s * 0.42).translate(L / 2, -0.24, s * 0.86), m);
}
// Portal where the causeway from the south road reaches the mosque: as wide as the causeway, the pond walls and the
// screen running into its piers.
function portal(p, batch, col) {
  const m = toM(p.x, p.y, p.rot), W = 7.6, D = 4.6, H = 7.4, w = 4.0, A = 6.0; // A: the arch's height
  for (const z of [D / 2, -D / 2 + 0.6]) batch.add('brick', wallGeometry(W, H, 0.6, [{ x: (W - w) / 2, y: 0, w, h: A, type: 'pointed', k: 0.95, glass: false }], { back: true }), shift(m, -W / 2, 0, z));
  const r = (W - w) / 4 - 0.05, c = (W + w) / 4 + 0.05; // each pier, from the passage's side walls out to the end
  for (const s of [-1, 1]) {
    put(batch, 'brick', m, 0.6, H - 0.05, D - 0.1, s * (W / 2 - 0.31), H / 2, 0); put(batch, 'brick', m, 0.3, A + 0.2, D - 1.1, s * (w / 2 + 0.2), (A + 0.2) / 2, 0);
    wallLocal(col, m, s * c, -D / 2 + r, s * c, D / 2 - r, r);
  }
  put(batch, 'roof', m, W - 0.2, 0.3, D - 0.2, 0, H - 0.3, 0); put(batch, 'slab', m, w + 0.4, 0.2, D - 1.1, 0, A + 0.2, 0);
}

// White lines painted on the plaza: rows of separate squares with a gap between them. Where a wall or a pond comes in the
// way the square is cut to follow it. A small drain cover lies in every fourth square.
function clip(ring, [px, py, nx, ny]) { // the part of a ring on the side of the line that (nx, ny) points to
  const out = [], d = p => (p[0] - px) * nx + (p[1] - py) * ny;
  ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length], a = d(p), b = d(q); if (a >= 0) out.push(p); if (a * b < 0) { const t = a / (a - b); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } });
  return out;
}
const ringArea = r => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
const sideLines = (ring, off) => ring.map(([x, y], i) => { const [u, v] = ring[(i + 1) % ring.length], L = Math.hypot(u - x, v - y), nx = (v - y) / L, ny = -(u - x) / L; return [x + nx * off, y + ny * off, nx, ny]; }); // lines moved outwards from an anticlockwise ring
function plazaGrid(poly, mosque, batch) {
  const S = 4.65, G = 0.42, w = 0.05, a = 0.054, ca = Math.cos(a), sa = Math.sin(a), ox = Math.min(...poly.map(p => p[0])), oy = Math.min(...poly.map(p => p[1])), parts = [], drains = [];
  const at = (u, v) => [ox + u * ca - v * sa, oy + u * sa + v * ca], walls = sideLines(ccw(mosque), 0.55), ring = ccw(poly), edge = sideLines(ring, -0.6); // the plaza's own edge, moved in
  const line = (p, q) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L > 0.05) parts.push(new THREE.PlaneGeometry(L + w, w).rotateX(-Math.PI / 2).rotateY(Math.atan2(q[1] - p[1], q[0] - p[0])).translate((p[0] + q[0]) / 2, 0.047, -(p[1] + q[1]) / 2)); };
  for (let i = -3; i < 24; i++) for (let k = -3; k < 24; k++) {
    const u0 = i * S + G, u1 = (i + 1) * S - G, v0 = k * S + G, v1 = (k + 1) * S - G, full = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(q => at(...q)), mid = at((u0 + u1) / 2, (v0 + v1) / 2);
    let box = full;
    // cut at every edge of the plaza that passes through this square
    ring.forEach((p, n) => { const q = ring[(n + 1) % ring.length], [ex, ey, nx, ny] = edge[n], L = Math.hypot(q[0] - p[0], q[1] - p[1]), s = ((mid[0] - p[0]) * (q[0] - p[0]) + (mid[1] - p[1]) * (q[1] - p[1])) / L, d = (mid[0] - ex) * nx + (mid[1] - ey) * ny; if (s > -1.5 && s < L + 1.5 && d > -3 && d < 3) box = clip(box, [ex, ey, -nx, -ny]); });
    if (box.length < 3 || !box.every(q => pointInPoly(...q.map((c, j) => c * 0.96 + mid[j] * 0.04), poly) || pointInPoly(...q, poly))) continue;
    // the mosque takes a bite: keep the largest piece that lies outside one of its walls
    if (!box.every(q => walls.some(([x, y, nx, ny]) => (q[0] - x) * nx + (q[1] - y) * ny > 0)) || pointInPoly(...mid, mosque)) box = walls.map(l => clip(box, l)).reduce((m, r) => (r.length > 2 && ringArea(r) > ringArea(m) ? r : m), []);
    if (box.length < 3 || ringArea(box) < 1.6) continue;
    box.forEach((p, n) => line(p, box[(n + 1) % box.length]));
    if (i % 2 === 0 && k % 2 === 0 && box === full) drains.push(new THREE.PlaneGeometry(0.42, 0.42).rotateX(-Math.PI / 2).rotateY(a).translate(mid[0], 0.046, -mid[1]));
  }
  if (parts.length) batch.add('lines', mergeGeometries(parts)); if (drains.length) batch.add('dark', mergeGeometries(drains));
}

// The two courts by the highway wall, after photographs and satellite images: green paint straight on old
// concrete slabs (tennis, north; basketball, south, with three filled red circles).
function courts(list, batch, col) {
  for (const c of list) {
    const basket = c.kind === 'basket', slab = ccw(c.slab), m = toM(c.c[0], c.c[1], c.rot), w = c.w, l = c.l, W = 0.03, y = 0.056;
    batch.add(basket ? 'courtSlab' : 'oldSlab', flatGeometry([shapeFromRing(slab)], 0.03));
    const flat = (mat, x0, z0, x1, z1, h) => batch.add(mat, new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, h, (z0 + z1) / 2), m);
    const ring = (mat, r0, r1, z, h, from = 0, len = Math.PI * 2) => batch.add(mat, new THREE.RingGeometry(r0, r1, 40, 1, from, len).rotateX(-Math.PI / 2).translate(0, h, z), m);
    const hl = (x0, x1, z) => flat('lines', x0, z - W, x1, z + W, y), vl = (x, z0, z1) => flat('lines', x - W, z0, x + W, z1, y);
    flat('court', -w / 2 - 0.08, -l / 2 - 0.08, w / 2 + 0.08, l / 2 + 0.08, 0.042);
    for (const s of [-1, 1]) { hl(-w / 2, w / 2, s * l / 2); vl(s * w / 2, -l / 2, l / 2); }
    if (!basket) polyline([c.slab[1], c.slab[2]], (k, L) => put(batch, 'cream', k, L, 0.16, 0.14, L / 2, 0.08, 0)); // pale kerb on the highway side
    if (basket) basketball(m, w, l, { hl, vl, ring, y, W }, batch, col); else tennis(m, l, { hl, vl }, batch, col);
  }
}
// Tennis: the net is 1.07 m high at the posts and dips to 0.91 m at the strap in the middle.
function tennis(m, l, { hl, vl }, batch, col) {
  const P = 6.4, top = x => 0.914 + 0.156 * Math.abs(x) / P;
  for (const s of [-1, 1]) {
    vl(s * 4.115, -l / 2, l / 2); hl(-4.115, 4.115, s * 6.4);
    batch.add('dark', cylinder(0.045, 1.12, 12), shift(m, s * P, 0, 0));
    const net = new THREE.Shape([[0, 0.06], [s * P, 0.06], [s * P, top(P)], [0, top(0)]].map(p => new THREE.Vector2(...p)));
    batch.add('mesh', new THREE.ShapeGeometry(net), m);
    const tape = Math.atan2(top(P) - top(0), P); batch.add('lines', box(P, 0.07, 0.03).rotateZ(s * tape).translate(s * P / 2, (top(0) + top(P)) / 2, 0), m);
  }
  vl(0, -6.4, 6.4); put(batch, 'lines', m, 0.05, 0.9, 0.035, 0, 0.45, 0);
  wallLocal(col, m, -P, 0, P, 0, 0.08);
}
function basketball(m, w, l, { hl, vl, ring, y, W }, batch, col) {
  const key = 5.8, rim = 1.575, R = 6.25;
  hl(-w / 2, w / 2, 0);
  for (const z of [0, key - l / 2, l / 2 - key]) { ring('courtRed', 0, 1.8, z, 0.049); ring('lines', 1.8 - W, 1.8 + W, z, y); }
  for (const s of [-1, 1]) {
    const e = s * l / 2, vs = (x, len) => vl(x, Math.min(e, e - s * len), Math.max(e, e - s * len)), o = shift(m, 0, 0, e, s > 0 ? 0 : Math.PI); // o: +z away from the court
    for (const x of [-2.45, 2.45]) vs(x, key);
    hl(-2.45, 2.45, e - s * key);
    for (const x of [-R, R]) vs(x, rim);
    ring('lines', R - W, R + W, e - s * rim, y, s > 0 ? 0 : Math.PI, Math.PI); // three-point line
    // hoop: post behind the baseline, two arms, a board that is white in front and black behind
    batch.add('dark', cylinder(0.09, 3.75, 12).translate(0, 0, 0.7), o); batch.add('dark', cylinder(0.22, 0.1, 14).translate(0, 0.03, 0.7), o);
    for (const h of [3.15, 3.65]) put(batch, 'dark', o, 0.07, 0.07, 1.9, 0, h, -0.25);
    put(batch, 'dark', o, 1.86, 1.11, 0.05, 0, 3.42, -1.18); put(batch, 'lines', o, 1.78, 1.03, 0.02, 0, 3.42, -1.212);
    for (const x of [-0.3, 0.3]) put(batch, 'dark', o, 0.04, 0.45, 0.01, x, 3.3, -1.226);
    for (const h of [3.08, 3.52]) put(batch, 'dark', o, 0.64, 0.04, 0.01, 0, h, -1.226);
    batch.add('redroof', new THREE.TorusGeometry(0.23, 0.015, 8, 24).rotateX(Math.PI / 2).translate(0, 3.05, -rim), o); put(batch, 'redroof', o, 0.12, 0.05, 0.14, 0, 3.05, -1.28);
    batch.add('mesh', metricUV(new THREE.CylinderGeometry(0.225, 0.14, 0.42, 16, 1, true)).translate(0, 2.83, -rim), o);
    wallLocal(col, o, 0, 0.7, 0, 0.71, 0.14);
    // low white bench on the highway side
    put(batch, 'cream', m, 0.45, 0.1, 1.7, 9.3, 0.42, s * 7.2); for (const z of [-0.6, 0.6]) put(batch, 'cream', m, 0.38, 0.38, 0.16, 9.3, 0.19, s * 7.2 + z);
    wallLocal(col, m, 9.3, s * 7.2 - 0.7, 9.3, s * 7.2 + 0.7, 0.24); for (const z of [-0.55, 0, 0.55]) seat(col, m, 9.3, 0.47, s * 7.2 + z, [-1, 0]);
  }
}

// Round brick kiosk with a wide metal umbrella roof, in the garden between the halls.
function kiosk(k, batch, col) {
  const m = toM(k.x, k.y);
  batch.add('concrete', cylinder(3.6, 0.16, 32, false), m); batch.add('concrete', cylinder(3.1, 0.3, 32, false), m);
  batch.add('brick', cylinder(2.15, 1.45, 12).translate(0, 0.3, 0), m); batch.add('dark', cylinder(2.22, 0.12, 12, false).translate(0, 1.7, 0), m);
  batch.add('redroof', cylinder(2.05, 1.0, 12).translate(0, 1.8, 0), m); batch.add('dark', cylinder(2.2, 0.6, 12).translate(0, 2.75, 0), m);
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; put(batch, 'brick', m, 0.42, 2.6, 0.42, Math.cos(a) * 2.1, 1.6, Math.sin(a) * 2.1); }
  batch.add('sheet', cylinder(4.5, 0.75, 32, true, 0.3).translate(0, 3.0, 0), m);
  col.addCircle(k.x, k.y, 2.4);
}

// Plaza lamp: a tall black post with one glass globe on top and four on curved arms.
function globeLamp(x, y, batch, col) {
  const m = toM(x, y), ball = (px, py, pz) => batch.add('lamp', new THREE.SphereGeometry(0.21, 14, 10).translate(px, py, pz), m);
  batch.add('dark', cylinder(0.09, 4.9, 10), m); batch.add('dark', cylinder(0.17, 0.5, 10, false), m); ball(0, 5.1, 0);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + 0.4, d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), at = (r, h) => d.clone().multiplyScalar(r).setY(h);
    batch.add('dark', new THREE.TubeGeometry(new THREE.CatmullRomCurve3([at(0.05, 4.2), at(0.3, 4.62), at(0.62, 4.6), at(0.72, 4.4)]), 10, 0.028, 6), m); ball(d.x * 0.72, 4.18, d.z * 0.72);
  }
  col.addCircle(x, y, 0.22);
}

// Street lamps (instanced): pole + arm in one mesh, lamp heads in another. The arm reaches over the road.
export function buildLamps(data, M, col) {
  const pole = cylinder(0.07, 6.2, 8, false);
  const arm = box(1.1, 0.07, 0.07); arm.translate(0.5, 6.05, 0);
  const base = cylinder(0.16, 0.5, 8, false);
  const g = mergeGeometries([pole, arm, base]);
  const head = box(0.55, 0.16, 0.3); head.translate(1.0, 5.95, 0);
  const n = data.lamps.length;
  const a = new THREE.InstancedMesh(g, M.metal, n), b = new THREE.InstancedMesh(head, M.lamp, n);
  const m = new THREE.Matrix4();
  data.lamps.forEach(([x, y, rot = 0], i) => {
    m.makeRotationY(rot).setPosition(x, 0, -y);
    a.setMatrixAt(i, m); b.setMatrixAt(i, m);
    col.addCircle(x, y, 0.15);
  });
  a.castShadow = true; a.receiveShadow = true; b.castShadow = true;
  const grp = new THREE.Group(); grp.add(a, b);
  return grp;
}
