// Raised ground, after a video walk past the east lake and the lawns south of the halls in the 2026 monsoon: a paved
// promenade a high step above the lake road along the north and east shores, the palms in brick rings on it; the lawn
// between the cafeteria and the hall road raised behind the same step, with a curved paved apron bulging from its edge
// round the big leaning tree. data.terraces: { ring, h, top }, top being the material of the walking surface.
import { box, edgeMatrix } from './kit.js';
import { ccw, flatGeometry, shapeFromRing, pointInPoly } from './util.js';

export function buildTerraces(data, batch, col) {
  const all = data.terraces.map(t => ({ ...t, ring: ccw(t.ring) }));
  for (const t of all) {
    const r = t.ring;
    batch.add(t.top, flatGeometry([shapeFromRing(r)], t.h));
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.05) continue;
      // no step where the ground outside is as high (another terrace) or is the pond (its wall stands there)
      const mx = (a[0] + b[0]) / 2 + (b[1] - a[1]) / L * 0.2, my = (a[1] + b[1]) / 2 - (b[0] - a[0]) / L * 0.2;
      if (data.water.some(w => pointInPoly(mx, my, w)) || all.some(o => o !== t && o.h >= t.h && pointInPoly(mx, my, o.ring))) continue;
      const m = edgeMatrix(...a, ...b);
      batch.add('brick', box(L + 0.02, t.h, 0.3).translate(L / 2, t.h / 2, -0.15), m);
      batch.add('band', box(L + 0.02, 0.05, 0.26).translate(L / 2, t.h + 0.006, -0.13), m); // bricks on edge along the top
    }
    col.addFlat(r, t.h);
  }
}

// Height of the ground at a point: a terrace's top, else 0.
export const groundAt = (data, x, y) => data.terraces.reduce((h, t) => (t.h > h && pointInPoly(x, y, t.ring) ? t.h : h), 0);

// Height a pond wall must stand on: the highest ground beside it along either face, so that a terrace laid against the
// wall does not bury the foot of its arches.
export function wallBase(data, a, b) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / L, ny = -(b[0] - a[0]) / L;
  let h = 0;
  for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) for (const s of [-0.5, 0.5]) h = Math.max(h, groundAt(data, a[0] + (b[0] - a[0]) * t + nx * s, a[1] + (b[1] - a[1]) * t + ny * s));
  return h;
}
