// Small shared helpers. Map coordinates: x = metres east, y = metres north.
// Three.js world: (x, height, -y).
import * as THREE from 'three';
import { clamp, lerp, pointInPoly } from '../shared/math.js';
export { clamp, lerp, pointInPoly };

export const smooth = t => t * t * (3 - 2 * t);
export const v3 = (x, y, h = 0) => new THREE.Vector3(x, h, -y);

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = Math.imul(s ^ (s >>> 15), 1 | s), s = (s + Math.imul(s ^ (s >>> 7), 61 | s)) ^ s, ((s ^ (s >>> 14)) >>> 0) / 4294967296));
}

export function polyArea(p) {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length]; a += x1 * y2 - x2 * y1; }
  return a / 2;
}
export const ccw = p => (polyArea(p) < 0 ? p.slice().reverse() : p);

export function distToSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / L, 0, 1);
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function distToPoly(x, y, p) {
  if (pointInPoly(x, y, p)) return 0;
  let d = Infinity;
  for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; d = Math.min(d, distToSeg(x, y, a[0], a[1], b[0], b[1])); }
  return d;
}

export function centroid(p) {
  let x = 0, y = 0;
  for (const q of p) { x += q[0]; y += q[1]; }
  return [x / p.length, y / p.length];
}

// Inset a convex CCW polygon: per-edge distances (0 keeps the edge).
export function insetConvex(p, d) {
  const n = p.length, lines = [];
  for (let i = 0; i < n; i++) {
    const [ax, ay] = p[i], [bx, by] = p[(i + 1) % n];
    const L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / L, uy = (by - ay) / L;
    const nx = -uy, ny = ux; // inward normal for CCW
    const k = d[i] || 0;
    lines.push([ax + nx * k, ay + ny * k, ux, uy]);
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = lines[(i + n - 1) % n], b = lines[i];
    const den = a[2] * b[3] - a[3] * b[2];
    if (Math.abs(den) < 1e-6) { out.push([b[0], b[1]]); continue; }
    const t = ((b[0] - a[0]) * b[3] - (b[1] - a[1]) * b[2]) / den;
    out.push([a[0] + a[2] * t, a[1] + a[3] * t]);
  }
  return out;
}

export function shapeFromRing(ring, holes = []) {
  const s = new THREE.Shape(ring.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes) s.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  return s;
}

// Outline of a strip along a line of points, from `a` metres on its left to `b` metres on its right, corners mitred.
export function stripRing(pts, a, b = a) {
  const n = pts.length, dir = i => { const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], L = Math.hypot(x1 - x0, y1 - y0); return [(x1 - x0) / L, (y1 - y0) / L]; };
  const off = d => pts.map(([x, y], i) => {
    const [ux, uy] = dir(Math.max(0, i - 1)), [vx, vy] = dir(Math.min(n - 2, i)), mx = -uy - vy, my = ux + vx, k = d * 2 / (mx * mx + my * my);
    return [x + mx * k, y + my * k];
  });
  return [...off(a), ...off(-b).reverse()];
}

// Flat ground geometry from map rings, lying at height h, UVs in metres.
export function flatGeometry(shapes, h = 0) {
  const g = new THREE.ShapeGeometry(shapes, 1);
  g.rotateX(-Math.PI / 2);
  g.translate(0, h, 0);
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i), -pos.getZ(i));
  return g;
}

export const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));
export const isTouchOnly = () => matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
