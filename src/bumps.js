// The speed bumps on the roads, and what they do to a motorbike: each wheel is lifted as it goes over one and springs
// back. Only how it is drawn (motorbike.js): where it goes (shared/sim.js) does not change, so everyone sees the same ride.
import { clamp } from '../shared/math.js';

const TOP = 0.07, SLOPE = 0.2, TYRE = 0.08; // m: how high they are, how far a wheel takes to climb one, how early a tyre meets it
const SPRING = 260, DAMP = 15, KICK = 0.95; // the suspension; the most a bump throws a wheel up, m/s
const FAR = 3; // m in one frame: not ridden there but put there

/** Every bump: the middle line from a to b (map metres), and half its width. @type {{ a: number[], b: number[], half: number }[]} */
export const BUMPS = [];
export const addBump = (a, b, half = 0.2) => { BUMPS.push({ a, b, half }); };

// How high the bumps lift a wheel standing at x, y.
export function bumpAt(x, y, list = BUMPS) {
  let h = 0;
  for (const { a, b, half } of list) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), t = ((x - a[0]) * dx + (y - a[1]) * dy) / L, d = Math.abs((x - a[0]) * dy - (y - a[1]) * dx) / L;
    if (t < 0 || t > L || d >= half + TYRE) continue;
    const u = clamp((half + TYRE - d) / SLOPE, 0, 1); h = Math.max(h, TOP * u * u * (3 - 2 * u));
  }
  return h;
}

// One wheel on its spring. y: how far it is off the road.
export class Wheel {
  constructor() { this.x = this.yy = NaN; this.y = this.v = 0; }
  // On to x, y in dt seconds, in steps short enough to miss no bump. Returns how hard it hits a bump, 0 .. 1, once for each: as it meets it.
  roll(x, y, dt, list = BUMPS) {
    const x0 = this.x, y0 = this.yy, far = Math.hypot(x - x0, y - y0); this.x = x; this.yy = y;
    if (!(far < FAR) || !dt) { this.y = bumpAt(x, y, list); this.v = 0; return 0; }
    const n = Math.max(1, Math.ceil(far / 0.04), Math.ceil(dt * 240)), s = dt / n; let hit = 0, was = bumpAt(x0, y0, list);
    for (let i = 1; i <= n; i++) {
      const h = bumpAt(x0 + (x - x0) * i / n, y0 + (y - y0) * i / n, list), up = clamp((h - was) / s, 0, KICK); if (h > 0 && !was) hit = clamp(far / dt * TOP / SLOPE / KICK, 0, 1); was = h;
      this.v += (-SPRING * this.y - DAMP * this.v) * s; this.y += this.v * s;
      if (this.y < h) { this.y = h; this.v = Math.max(this.v, up); }
    }
    return hit;
  }
}
