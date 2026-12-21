// 2D collision world (the campus is flat): capsules (walls) and circles (trunks, posts),
// in a uniform grid. Plus camera occlusion against building footprints with heights.
import { clamp } from './util.js';

export class Collision {
  constructor(cell = 8) { this.cell = cell; this.grid = new Map(); this.occ = []; this.stamp = 0; }
  _cells(minx, miny, maxx, maxy, fn) {
    const c = this.cell;
    for (let i = Math.floor(minx / c); i <= Math.floor(maxx / c); i++)
      for (let j = Math.floor(miny / c); j <= Math.floor(maxy / c); j++) fn(i * 100003 + j);
  }
  _put(item, minx, miny, maxx, maxy) {
    this._cells(minx, miny, maxx, maxy, k => { let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(item); });
  }
  addWall(ax, ay, bx, by, r) {
    const it = { w: 1, ax, ay, bx, by, r, s: 0 };
    this._put(it, Math.min(ax, bx) - r, Math.min(ay, by) - r, Math.max(ax, bx) + r, Math.max(ay, by) + r);
  }
  addCircle(x, y, r) { const it = { w: 0, x, y, r, s: 0 }; this._put(it, x - r, y - r, x + r, y + r); }
  addOccluders(list) {
    for (const o of list) {
      let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
      for (const [x, y] of o.poly) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); }
      this.occ.push({ ...o, minx, miny, maxx, maxy });
    }
  }
  near(x, y, r, fn) {
    const st = ++this.stamp;
    this._cells(x - r, y - r, x + r, y + r, k => { const a = this.grid.get(k); if (a) for (const it of a) if (it.s !== st) { it.s = st; fn(it); } });
  }
  // Push a circle of radius rad out of everything it overlaps.
  resolve(x, y, rad) {
    for (let iter = 0; iter < 4; iter++) {
      let moved = false;
      this.near(x, y, rad + 2, it => {
        let cx, cy;
        if (it.w) {
          const dx = it.bx - it.ax, dy = it.by - it.ay, L = dx * dx + dy * dy || 1;
          const t = clamp(((x - it.ax) * dx + (y - it.ay) * dy) / L, 0, 1);
          cx = it.ax + dx * t; cy = it.ay + dy * t;
        } else { cx = it.x; cy = it.y; }
        let ex = x - cx, ey = y - cy; const d = Math.hypot(ex, ey), min = rad + it.r;
        if (d < min) {
          if (d < 1e-5) { ex = 1; ey = 0; } else { ex /= d; ey /= d; }
          x = cx + ex * min; y = cy + ey * min; moved = true;
        }
      });
      if (!moved) break;
    }
    return [x, y];
  }
  blocked(x, y, rad) { let hit = false; this.near(x, y, rad + 2, it => {
    const cx = it.w ? null : it.x;
    if (it.w) { const dx = it.bx - it.ax, dy = it.by - it.ay, L = dx * dx + dy * dy || 1, t = clamp(((x - it.ax) * dx + (y - it.ay) * dy) / L, 0, 1);
      if (Math.hypot(x - (it.ax + dx * t), y - (it.ay + dy * t)) < rad + it.r) hit = true; }
    else if (Math.hypot(x - cx, y - it.y) < rad + it.r) hit = true; }); return hit; }

  // Fraction (0..1) of the way from head to camera that is clear of buildings.
  cameraClear(hx, hy, hh, cx, cy, ch, skip = null) {
    let best = 1;
    const minx = Math.min(hx, cx), maxx = Math.max(hx, cx), miny = Math.min(hy, cy), maxy = Math.max(hy, cy);
    for (const o of this.occ) {
      if ((skip && o.group === skip) || o.maxx < minx || o.minx > maxx || o.maxy < miny || o.miny > maxy) continue;
      const p = o.poly;
      for (let i = 0; i < p.length; i++) {
        const [ax, ay] = p[i], [bx, by] = p[(i + 1) % p.length];
        const t = segT(hx, hy, cx, cy, ax, ay, bx, by);
        if (t !== null && t < best) {
          const h = hh + (ch - hh) * t;
          if (h < o.h) best = t;
        }
      }
    }
    return best;
  }
}

function segT(px, py, qx, qy, ax, ay, bx, by) {
  const rx = qx - px, ry = qy - py, sx = bx - ax, sy = by - ay;
  const den = rx * sy - ry * sx; if (Math.abs(den) < 1e-9) return null;
  const t = ((ax - px) * sy - (ay - py) * sx) / den, u = ((ax - px) * ry - (ay - py) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}
