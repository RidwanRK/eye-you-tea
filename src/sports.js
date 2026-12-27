// Fields and courts after the "Everything in IUT Campus" video: striped goals with nets, the cricket pitch and running
// lanes of the central field, the worn trail across it, the cricket practice net, what stands round the two courts, and
// Impulse Field south of the ponds.
import * as THREE from 'three';
import { cylinder } from './kit.js';
import { flatGeometry, shapeFromRing, stripRing, ccw } from './util.js';
import { brush, bar, sheet, place, facing } from './props.js';
import { flowers } from './garden.js';

const STEEL = 0x4a4d50, WHITE = 0xeeeeea, BLACK = 0x17181a, CEMENT = 0xb9b4a8;
const flat = (batch, mat, ring, h) => batch.add(mat, flatGeometry([shapeFromRing(ccw(ring))], h));
export function trail(batch, mat, pts, w, h, n = 24) { // a soft path along a curve
  const c = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0))).getPoints(n).map(p => [p.x, p.y]); flat(batch, mat, stripRing(c, w / 2), h);
}

export function buildSports(data, batch, col) {
  centralField(data.pitch, batch, col);
  tennis(data.courts.find(c => c.kind === 'tennis'), batch, col);
  basketball(data.courts.find(c => c.kind === 'basket'), batch, col);
  cricketNet(batch, col);
  impulseField(batch, col);
}

// Goal facing +z. striped: black and white posts; otherwise a plain steel frame.
function goal(batch, col, x, y, dir, W, H, D, striped) {
  const b = brush(batch, col, place(x, y, facing(...dir))), t = striped ? 0.11 : 0.06, x1 = W / 2;
  if (striped) {
    const n = Math.round(H / 0.3), m = Math.round(W / 0.32);
    for (const s of [-1, 1]) for (let i = 0; i < n; i++) b.tone(i % 2 ? WHITE : BLACK, t, H / n, t, s * x1, (i + 0.5) * H / n, 0);
    for (let i = 0; i < m; i++) b.tone(i % 2 ? BLACK : WHITE, W / m, t, t, -x1 + (i + 0.5) * W / m, H, 0);
  } else { for (const s of [-1, 1]) b.tone(WHITE, t, H, t, s * x1, H / 2, 0); b.tone(WHITE, W, t, t, 0, H, 0); }
  const top = D * 0.45; // the net: a short roof, a sloping back and two sides
  for (const s of [-1, 1]) { bar(b, STEEL, [s * x1, H, 0], [s * x1, H, -top], 0.035); bar(b, STEEL, [s * x1, H, -top], [s * x1, 0, -D], 0.035); bar(b, STEEL, [s * x1, 0.03, 0], [s * x1, 0.03, -D], 0.035); b.geo('mesh', quad([[s * x1, 0, 0], [s * x1, 0, -D], [s * x1, H, -top], [s * x1, H, 0]])); b.stop(s * x1, 0, s * x1, -D, 0.07); }
  b.geo('mesh', quad([[-x1, H, 0], [x1, H, 0], [x1, H, -top], [-x1, H, -top]])); b.geo('mesh', quad([[-x1, H, -top], [x1, H, -top], [x1, 0, -D], [-x1, 0, -D]])); b.stop(-x1, -D, x1, -D, 0.07);
}
function quad([a, b, c, d]) { // metric UVs along its own two sides
  const L = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), w = L(a, b), h = L(a, d), g = new THREE.BufferGeometry().setFromPoints([a, b, c, a, c, d].map(p => new THREE.Vector3(...p)));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, w, 0, w, h, 0, 0, w, h, 0, h], 2)); g.computeVertexNormals(); return g;
}
function stripedPost(b, x, z, h, t = 0.09) { const n = Math.round(h / 0.27); for (let i = 0; i < n; i++) b.tone(i % 2 ? WHITE : BLACK, t, h / n, t, x, (i + 0.5) * h / n, z); b.post(x, z, 0.1); }
function floodlight(batch, col, x, y, dir) { // tall pole with one lamp turned to the court
  const b = brush(batch, col, place(x, y, facing(...dir))); b.rod(STEEL, 0.06, 6.6, 0, 0, 0); b.tone(0xd9dcda, 0.5, 0.36, 0.12, 0, 6.55, 0.12); b.geo('lamp', new THREE.PlaneGeometry(0.42, 0.28).translate(0, 6.55, 0.185)); b.post(0, 0, 0.12);
}
function bench(batch, col, x, y, dir, L = 1.7) { const b = brush(batch, col, place(x, y, facing(...dir))); b.tone(CEMENT, L, 0.1, 0.45, 0, 0.43, 0); for (const s of [-1, 1]) b.tone(CEMENT, 0.16, 0.38, 0.38, s * L * 0.35, 0.19, 0); b.stop(-L / 2 + 0.2, 0, L / 2 - 0.2, 0, 0.23); for (const s of [-1, 0, 1]) b.seat(s * L * 0.32, 0.48, 0, [0, 1]); }

// Wire fence on steel posts; holes are [from, to] along it in metres.
function fence(batch, col, a, z, H, holes = [], mat = 'chain') {
  const L = Math.hypot(z[0] - a[0], z[1] - a[1]), b = brush(batch, col, place(a[0], a[1], Math.atan2(z[1] - a[1], z[0] - a[0]))), n = Math.round(L / 3.1); let x = 0;
  for (let i = 0; i <= n; i++) b.geo('pole', cylinder(0.045, H, 6).translate(i * L / n, 0, 0)); b.put('pole', L, 0.045, 0.045, L / 2, H, 0);
  for (const h of [...holes, [L, L]]) { if (h[0] - x > 0.1) { sheet(b, mat, x, 0, h[0], 0, 0.02, H); b.stop(x, 0, h[0], 0, 0.08); } x = h[1]; }
}

// ---------------------------------------------------------------- central field
function centralField(p, batch, col) {
  const ux = Math.cos(p.rot), uy = Math.sin(p.rot); // the long way of the pitch, northwards
  for (const s of [-1, 1]) goal(batch, col, p.x + s * ux * p.w / 2, p.y + s * uy * p.w / 2, [-s * ux, -s * uy], 7.32, 2.44, 2.1, true);
  const b = brush(batch, col, place(p.x, p.y, p.rot)), y = 0.046, line = (x0, z0, x1, z1, w = 0.06) => b.put('lines', Math.abs(x1 - x0) + w, 0.004, Math.abs(z1 - z0) + w, (x0 + x1) / 2, y, (z0 + z1) / 2);
  // red clay pitch, creases and stumps
  b.tone(0x9a5f46, 20.1, 0.012, 1.9, 0, 0.036, 0);
  for (const s of [-1, 1]) {
    const e = s * 10.06; line(e, -1.32, e, 1.32); line(e - s * 1.22, -2.1, e - s * 1.22, 2.1); for (const z of [-1.32, 1.32]) line(e - s * 1.22, z, e + s * 1.3, z);
    for (const z of [-0.11, 0, 0.11]) b.rod(0xb98a4e, 0.019, 0.71, e, 0, z, 6); b.tone(0xb98a4e, 0.03, 0.02, 0.25, e, 0.72, 0);
  }
  // running lanes painted as five ovals round the pitch
  for (let i = 0; i < 5; i++) { const r = 23.4 + i * 1.1, X = 21; for (const s of [-1, 1]) { line(-X, s * r, X, s * r, 0.05); b.geo('lines', new THREE.RingGeometry(r - 0.025, r + 0.025, 40, 1, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).rotateY(s > 0 ? 0 : Math.PI).translate(s * X, y + 0.001, 0)); } }
  trail(batch, 'courtDirt', [[160.8, 15.1], [164.5, 9.5], [173, 1.5], [190, -7], [208, -13.8], [224.6, -19.6]], 0.75, 0.052, 40);
}

// ---------------------------------------------------------------- the courts
function tennis({ slab: [nw, ne, se, sw] }, batch, col) {
  const H = 3; fence(batch, col, nw, ne, H, [], 'chainEnd'); fence(batch, col, ne, se, H); fence(batch, col, sw, se, H); fence(batch, col, sw, nw, H, [[1.2, 3.4]]); // the way in is from the footpath
  // (the north side has its own material: it stands behind the cricket net's camera, which leaves it out: src/games/nets.js)
  for (const y of [11, -1, -11]) bench(batch, col, 243.3 + (y < 0 ? 1.2 : 0), y, [-1, 0]); for (const y of [8, -6]) bench(batch, col, 227.4, y, [1, 0]);
}
function basketball({ c, l, rot }, batch, col) {
  for (const [x, y, d] of [[239.0, -25, [1, 0]], [240.0, -47, [1, 0]], [258.6, -25, [-1, 0]], [259.6, -46, [-1, 0]]]) floodlight(batch, col, x, y, d);
  for (const y of [-29, -41]) bench(batch, col, 239.9 + (y < -35 ? 0.5 : 0), y, [1, 0]);
  const ux = Math.sin(rot), uy = -Math.cos(rot); // local +z of the court, southwards
  for (const s of [-1, 1]) goal(batch, col, c[0] + s * ux * (l / 2 + 0.12), c[1] + s * uy * (l / 2 + 0.12), [-s * ux, -s * uy], 3, 2, 1.0, false);
  { // umpire's chair: a seat on top of a ladder
    const b = brush(batch, col, place(243.2, -50.2, facing(0.5, 1))); for (const s of [-0.3, 0.3]) { bar(b, STEEL, [s, 0, 0.45], [s, 1.75, 0.12], 0.045); bar(b, STEEL, [s, 0, -0.45], [s, 1.75, -0.25], 0.045); bar(b, STEEL, [s, 1.75, -0.25], [s, 2.35, -0.3], 0.04); }
    for (const y of [0.4, 0.8, 1.2]) bar(b, STEEL, [-0.3, y, 0.38 - y * 0.18], [0.3, y, 0.38 - y * 0.18], 0.035); b.tone(0x2c3032, 0.62, 0.05, 0.45, 0, 1.76, -0.06); b.tone(0x2c3032, 0.62, 0.35, 0.04, 0, 2.2, -0.29); b.post(0, 0, 0.42);
  }
}
// Practice cage over a cement strip, with a second strip in the open beside it.
function cricketNet(batch, col) {
  const b = brush(batch, col, place(232.6, 28.6, 0.054)), W = 3.9, L = 15.4, H = 3.1, n = 5; // x across, z along (southwards)
  for (let i = 0; i <= n; i++) { const z = -L / 2 + i * L / n; for (const s of [-1, 1]) { b.rod(0x5a5e61, 0.04, H, s * W / 2, 0, z, 6); b.tone(CEMENT, 0.28, 0.12, 0.28, s * W / 2, 0.06, z); } b.tone(0x5a5e61, W, 0.06, 0.06, 0, H, z); }
  for (const s of [-1, 1]) { b.tone(0x5a5e61, 0.06, 0.06, L, s * W / 2, H, 0); sheet(b, 'chainSide', s * W / 2, -L / 2, s * W / 2, L / 2, 0.02, H); b.stop(s * W / 2, -L / 2, s * W / 2, L / 2, 0.08); }
  sheet(b, 'chainEnd', -W / 2, L / 2, W / 2, L / 2, 0.02, H); b.stop(-W / 2, L / 2, W / 2, L / 2, 0.08); // the end net (faded while batting: src/games/nets.js)
  b.put('ramp', 1.9, 0.05, 13.4, 0, 0.025, -1.2); b.put('netTarget', 1.1, 0.7, 0.08, 1.2, 0.35, L / 2 - 0.4); // bat-width target against the end net
  const o = brush(batch, col, place(227.6, 42.6, 0.054)); o.put('ramp', 1.9, 0.05, 10, 0, 0.025, 0);
  flat(batch, 'courtDirt', [[236.4, 21.6], [240.2, 23.4], [241, 28.2], [239.2, 33.2], [236.8, 32.4], [235.9, 27]], 0.03);
}

// ---------------------------------------------------------------- Impulse Field
function impulseField(batch, col) {
  { // small court closed in with green cloth and netting, on bare ground
    const x0 = 65.2, x1 = 83, y0 = -111.4, y1 = -91, H = 3.2, G = 0x1b8f5a; flat(batch, 'courtDirt', [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], 0.04);
    for (const [a, z, holes] of [[[x0, y0], [x1, y0], []], [[x1, y0], [x1, y1], []], [[x0, y1], [x1, y1], [[1.6, 4.4]]], [[x0, y0], [x0, y1], []]]) {
      const L = Math.hypot(z[0] - a[0], z[1] - a[1]), b = brush(batch, col, place(a[0], a[1], Math.atan2(z[1] - a[1], z[0] - a[0]))), n = Math.round(L / 3); let s = 0;
      for (let i = 0; i <= n; i++) b.rod(0x8a7a55, 0.045, H, i * L / n, 0, 0, 6);
      for (const h of [...holes, [L, L]]) { const w = h[0] - s; if (w > 0.1) { b.tone(G, w, 1.05, 0.03, s + w / 2, 0.55, 0); sheet(b, 'chain', s, 0, h[0], 0, 1.05, H); b.stop(s, 0, h[0], 0, 0.08); } s = h[1]; } b.tone(G, L, 0.05, 0.05, L / 2, H, 0);
    }
    for (const s of [-1, 1]) goal(batch, col, 74.1, -101.2 + s * 9.3, [0, -s], 2.6, 1.7, 0.7, true);
  }
  { // volleyball: a net between two striped posts
    const b = brush(batch, col, place(95.6, -99.2, -0.05)); for (const s of [-1, 1]) stripedPost(b, s * 4.9, 0, 2.6); sheet(b, 'chain', -4.85, 0, 4.85, 0, 1.45, 2.45); b.put('lines', 9.7, 0.06, 0.02, 0, 2.45, 0); b.put('lines', 9.7, 0.04, 0.02, 0, 1.45, 0); b.stop(-4.9, 0, 4.9, 0, 0.06);
    const line = (x0, z0, x1, z1) => b.put('lines', Math.abs(x1 - x0) + 0.05, 0.004, Math.abs(z1 - z0) + 0.05, (x0 + x1) / 2, 0.04, (z0 + z1) / 2); line(-4.5, -9, -4.5, 9); line(4.5, -9, 4.5, 9); line(-4.5, -9, 4.5, -9); line(-4.5, 9, 4.5, 9);
  }
  { const b = brush(batch, col, place(27, -91.2)); for (const x of [-22, -12, 12]) for (const z of [0, 2.4]) if (x !== 12 || z) stripedPost(b, x, z, 2.3); } // posts of courts without their nets
  goal(batch, col, 56.4, -105.2, [-1, 0.02], 5, 2.1, 1.3, true); goal(batch, col, -1.4, -104.6, [1, -0.02], 5, 2.1, 1.3, true);
  // rows of flowers at the end towards the main road
  for (const [x, y0, y1, hex] of [[109.2, -112.6, -95.6, [0xa8241f, 0x7a1f22]], [113.6, -111.2, -97.4, [0xb8322a, 0x8c2420]], [118.4, -109.6, -98.8, [0xd9a01c, 0xe0b62e]], [123, -108.4, -101, [0xd9a01c, 0xc98a12]]]) flowers(batch, col, [x, y0], [x + 0.6, y1], 1.0, 0.34, hex, 40);
}
