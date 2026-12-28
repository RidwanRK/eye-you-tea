// Small things that stand about the campus and the helpers to place them. Positions are map metres (x east, y north);
// `dir` is the way something faces, as a map vector. Local axes: x along it, y up, +z the way it faces.
import * as THREE from 'three';
import { box, cylinder, metricUV } from './kit.js';
import { paint } from './vehicles.js';
import { boardPicture } from './details-art.js';

export const facing = (dx, dy) => Math.atan2(dx, -dy);
export const place = (x, y, a = 0, h = 0) => new THREE.Matrix4().makeRotationY(a).setPosition(x, h, -y);
export const mapped = (m, x, z) => { const p = new THREE.Vector3(x, 0, z).applyMatrix4(m); return [p.x, -p.z]; };
// Somewhere to sit (Collision.addSeat): its top in the middle at x, y, z in the space of m, facing [x, z] there.
export function seat(col, m, x, y, z, [fx, fz]) {
  const p = new THREE.Vector3(x, y, z).applyMatrix4(m), f = new THREE.Vector3(fx, 0, fz).transformDirection(m);
  col.addSeat(p.x, -p.z, p.y, Math.atan2(f.x, f.z));
}
// a brush for one place: solid boxes and rods in any colour, shared materials, pictures, and what blocks the way
export function brush(batch, col, m) {
  const b = {
    m, at: (x, z) => mapped(m, x, z),
    put: (mat, w, h, d, x, y, z) => batch.add(mat, box(w, h, d).translate(x, y, z), m),           // centred
    tone: (hex, w, h, d, x, y, z) => batch.add('paint', paint(box(w, h, d).translate(x, y, z), hex), m),
    rod: (hex, r, h, x, y, z, n = 8, r2 = r, open = true) => batch.add('paint', paint(cylinder(r, h, n, open, r2).translate(x, y, z), hex), m), // standing on y
    geo: (mat, g) => batch.add(mat, g, m), dye: (hex, g) => batch.add('paint', paint(g.index ? g.toNonIndexed() : g, hex), m),
    pic: (key, w, h, x, y, z, turn = 0, mat = 'board') => batch.add(mat, boardPicture(key, w, h).rotateY(turn).translate(x, y, z), m),
    seat: (x, y, z, dir) => seat(col, m, x, y, z, dir),
    stop: (x0, z0, x1, z1, r = 0.1, bike = 0, top = null) => col.addWall(...b.at(x0, z0), ...b.at(x1, z1), r, bike, top), post: (x, z, r) => col.addCircle(...b.at(x, z), r),
  };
  return b;
}
// a straight bar between two points in local space
export function bar(b, hex, p, q, t = 0.05, mat) {
  const a = new THREE.Vector3(...p), d = new THREE.Vector3(...q).sub(a), L = d.length(), g = box(t, L, t).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(L))).translate((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2);
  mat ? b.geo(mat, g) : b.dye(hex, g);
}
// wire or netting: a flat sheet standing on y0
export const sheet = (b, mat, x0, z0, x1, z1, y0, y1) => { const L = Math.hypot(x1 - x0, z1 - z0); b.geo(mat, metricUV(new THREE.PlaneGeometry(L, y1 - y0).toNonIndexed()).rotateY(-Math.atan2(z1 - z0, x1 - x0)).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)); };

// White arrows on a pole. arms: [words, x, y of the place it points to]
export function signpost(batch, col, x, y, arms) {
  const b = brush(batch, col, place(x, y)); b.rod(0x8f979a, 0.045, 2.75, 0, 0, 0); batch.add('steel', new THREE.SphereGeometry(0.075, 8, 6).translate(0, 2.78, 0), place(x, y)); b.post(0, 0, 0.1);
  arms.forEach(([s, tx, ty], i) => { const c = brush(batch, col, place(x, y, Math.atan2(ty - y, tx - x))), h = 2.5 - i * 0.32; c.pic(`>${s}`, 1.32, 0.24, 0.55, h, 0.055); c.pic(`<${s}`, 1.32, 0.24, 0.55, h, -0.055, Math.PI); c.tone(0xe2e4e1, 1.05, 0.21, 0.04, 0.5, h, 0); });
}
export function speedSign(batch, col, x, y, dir) {
  const b = brush(batch, col, place(x, y, facing(...dir))); b.rod(0xb4552c, 0.03, 1.5, 0, 0, 0); b.tone(0xe6e8e6, 0.56, 0.76, 0.03, 0, 1.5, 0.05); b.pic('speed', 0.55, 0.75, 0, 1.5, 0.07); b.post(0, 0, 0.1);
}
// Name of a building on a low brick wall
export function plinth(batch, col, x, y, dir, key, w = 2.3, h = 0.78) {
  const b = brush(batch, col, place(x, y, facing(...dir))); b.put('brick', w + 0.7, h + 0.5, 0.4, 0, (h + 0.5) / 2, 0); b.put('band', w + 0.82, 0.1, 0.52, 0, h + 0.53, 0); b.pic(key, w, h, 0, h / 2 + 0.26, 0.21); b.stop(-w / 2, 0, w / 2, 0, 0.3, 0, h + 0.58);
}
export function cone(batch, col, x, y) { const b = brush(batch, col, place(x, y, x)); b.tone(0xc8252a, 0.42, 0.05, 0.42, 0, 0.03, 0); b.rod(0xd62a2e, 0.15, 0.72, 0, 0.05, 0, 10, 0.03); b.rod(0xf0f0ec, 0.108, 0.13, 0, 0.32, 0, 10, 0.088); b.post(0, 0, 0.16); }
export function chair(b, x, z, ry, hex, legs = 0x9aa0a3) { const g = (w, h, d, px, py, pz, c = hex) => b.dye(c, box(w, h, d).translate(px, py, pz).rotateY(ry).translate(x, 0, z)); g(0.42, 0.05, 0.42, 0, 0.45, 0); g(0.42, 0.4, 0.05, 0, 0.72, -0.2); for (const s of [-0.18, 0.18]) for (const t of [-0.18, 0.18]) g(0.03, 0.44, 0.03, s, 0.22, t, legs); b.seat(x, 0.475, z, [Math.sin(ry), Math.cos(ry)]); }
