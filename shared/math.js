// @ts-check
// Plain number helpers with no dependencies.

/** @typedef {[number, number]} Point a point on the map: [metres east, metres north] */

/** @type {(v: number, a: number, b: number) => number} */
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** @type {(a: number, b: number, t: number) => number} */
export const lerp = (a, b, t) => a + (b - a) * t;
/** shortest signed turn from angle a to angle b @type {(a: number, b: number) => number} */
export const angleTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
/** @param {number} x @param {number} y @param {Point[]} p a closed ring of points */
export function pointInPoly(x, y, p) {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
