// @ts-check
// 2D collision world: capsules (walls) and circles (trunks, posts), in a uniform grid. The campus is flat
// apart from a few raised floors and the steps up to them. Plus camera occlusion against walls with heights.
import { clamp, pointInPoly } from './math.js';

/** @typedef {import('./math.js').Point} Point */
/** A wall: a capsule from a to b of radius r. bike: stops bicycles only. lo, hi: the heights of feet it stops. s: search stamp.
 * top: how high its top is above the map, where it is low enough to climb onto (sim.js); null: it cannot be stood on.
 * @typedef {{ w: 1, ax: number, ay: number, bx: number, by: number, r: number, bike: number, lo: number, hi: number, top: number | null, s: number }} Wall */
/** @typedef {{ w: 0, x: number, y: number, r: number, lo: number, hi: number, top: number | null, s: number, bike?: undefined }} Circle */
/** @typedef {Wall | Circle} Item */
/** A strip of raised ground: [ax, ay, bx, by, half width, height at a, height at b] @typedef {number[]} Floor */
/** @typedef {{ ring: Point[], h: number, x0: number, x1: number, y0: number, y1: number }} Flat */
/** @typedef {{ poly: Point[], h: number, from?: number, group?: unknown }} Occluder */
/** @typedef {{ room: Point[], top: number }} Ceiling */
/** @typedef {Occluder & { minx: number, miny: number, maxx: number, maxy: number }} Box */
/** Somewhere to sit: the middle of it, how high its top is above the map, and which way it faces (three.js yaw)
 * @typedef {{ x: number, y: number, top: number, a: number }} Seat */
/** What stops people, as a file (data/collision.json): no camera occluders. Heights of ±Infinity are written as null.
 * A wall or circle with a top has it as one number more.
 * @typedef {{ cell: number, walls: (number | null)[][], circles: (number | null)[][], floors: number[][], flats: { ring: Point[], h: number }[], seats?: number[][] }} CollisionData */

const STEP = 0.95;
const REST = 0.03; // feet this little under a top are on it: heights are rounded on their way between computers
/** @type {[number, number]} */
const GROUND = [0, 0];
const num = (/** @type {number | null} */ v, /** @type {number} */ inf) => (v === null ? inf : v);
const out = (/** @type {number} */ v) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);

export class Collision {
  constructor(cell = 8) {
    this.cell = cell; this.stamp = 0; this.lo = -Infinity; this.hi = Infinity;
    /** @type {Map<number, Item[]>} */
    this.grid = new Map();
    /** those of them with a top, in the same grid @type {Map<number, Item[]>} */
    this.tops = new Map();
    /** every wall and circle, in the order they were added (toJSON) @type {Item[]} */
    this.items = [];
    /** @type {Box[]} */
    this.occ = [];
    /** @type {Floor[]} */
    this.floors = [];
    /** @type {Flat[]} */
    this.flats = [];
    /** @type {Ceiling[]} */
    this.rooms = [];
    /** @type {Seat[]} */
    this.seats = [];
  }
  // What is added next only stops people whose feet are between these heights (rooms above one another); no arguments: everybody.
  storey(lo = -Infinity, hi = Infinity) { this.lo = lo; this.hi = hi; }
  /** @param {number} minx @param {number} miny @param {number} maxx @param {number} maxy @param {(key: number) => void} fn */
  _cells(minx, miny, maxx, maxy, fn) {
    const c = this.cell;
    for (let i = Math.floor(minx / c); i <= Math.floor(maxx / c); i++)
      for (let j = Math.floor(miny / c); j <= Math.floor(maxy / c); j++) fn(i * 100003 + j);
  }
  /** @param {Item} item @param {number} minx @param {number} miny @param {number} maxx @param {number} maxy */
  _put(item, minx, miny, maxx, maxy) {
    this.items.push(item);
    this._cells(minx, miny, maxx, maxy, k => { let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(item); });
    if (item.top !== null) this._cells(minx, miny, maxx, maxy, k => { let a = this.tops.get(k); if (!a) this.tops.set(k, a = []); a.push(item); });
  }
  // bike: stops bicycles only (put across the foot of steps). top: how high its top is, if one can climb onto it: it then
  // stops nobody whose feet are up there, and carries them.
  /** @param {number} ax @param {number} ay @param {number} bx @param {number} by @param {number} r @param {number} [bike] @param {number | null} [top] */
  addWall(ax, ay, bx, by, r, bike = 0, top = null) {
    /** @type {Wall} */
    const it = { w: 1, ax, ay, bx, by, r, bike, lo: this.lo, hi: top === null ? this.hi : top - REST, top, s: 0 };
    this._put(it, Math.min(ax, bx) - r, Math.min(ay, by) - r, Math.max(ax, bx) + r, Math.max(ay, by) + r);
  }
  // Raised ground: a strip from a to b, `half` metres to each side, rising from h0 to h1 (equal for a level floor).
  /** @param {number} ax @param {number} ay @param {number} bx @param {number} by @param {number} half @param {number} h0 @param {number} [h1] */
  addFloor(ax, ay, bx, by, half, h0, h1 = h0) { this.floors.push([ax, ay, bx, by, half, h0, h1].map(v => Math.round(v * 1e4) / 1e4)); }
  // Level floor with exactly this outline (upper storeys, where a gap at a wall would let you fall through).
  /** @param {Point[]} ring @param {number} h */
  addFlat(ring, h) { const xs = ring.map(p => p[0]), ys = ring.map(p => p[1]); this.flats.push({ ring, h, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }); }
  /** @param {number} x @param {number} y @param {number} top @param {number} a */
  addSeat(x, y, top, a) { const r = (/** @type {number} */ v) => Math.round(v * 1000) / 1000; this.seats.push({ x: r(x), y: r(y), top: r(top), a: r(a) }); }
  // The seat someone sitting at x, y with their feet at height h is on, or null.
  /** @param {number} x @param {number} y @param {number} h @returns {Seat | null} */
  seatAt(x, y, h) { return this.seats.find(s => Math.abs(s.x - x) < 0.15 && Math.abs(s.y - y) < 0.15 && s.top - h > 0.2 && s.top - h < 0.8) || null; }
  // Take away a floor added with addFlat (a glass panel that broke): the same ring, not just the same points.
  /** @param {Point[]} ring */
  removeFlat(ring) { const i = this.flats.findIndex(f => f.ring === ring); if (i >= 0) this.flats.splice(i, 1); }
  // height of the ground under a point, for someone whose feet are at height `at`: floors more than a big step above
  // them are a ceiling, not ground (the library lies over the cafeteria)
  // Low walls count for those whose feet are up on them already; everyone else has to climb (sim.js).
  /** @param {number} x @param {number} y @param {number} [at] @returns {number} */
  floor(x, y, at = Infinity) { const h = this.ground(x, y, at)[0], top = at === Infinity ? null : this.topAt(x, y, at + REST); return top !== null && top > h ? top : h; }
  // The highest top of a low wall over this point that is no higher than `most`, or null.
  /** @param {number} x @param {number} y @param {number} [most] @returns {number | null} */
  topAt(x, y, most = Infinity) {
    /** @type {number | null} */
    let top = null; const list = this.tops.get(Math.floor(x / this.cell) * 100003 + Math.floor(y / this.cell));
    if (list) for (const it of list) if (it.top !== null && it.top <= most && (top === null || it.top > top) && apart(it, x, y) < it.r) top = it.top;
    return top;
  }
  // The ground itself, without low walls, and how steep it is: [height, rise per metre]. The slope is 0 on level floors and a strip's own
  // on one that rises (a ramp, or a flight of steps, which are ramps here too). The array is reused by the next call.
  /** @param {number} x @param {number} y @param {number} [at] @returns {[number, number]} */
  ground(x, y, at = Infinity) {
    let h = 0, s = 0; const most = at + STEP;
    for (const f of this.flats) if (f.h > h && f.h <= most && x >= f.x0 && x <= f.x1 && y >= f.y0 && y <= f.y1 && pointInPoly(x, y, f.ring)) { h = f.h; s = 0; }
    for (const [ax, ay, bx, by, half, h0, h1] of this.floors) {
      const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = ((x - ax) * dx + (y - ay) * dy) / L;
      if (t >= 0 && t <= 1 && Math.abs((x - ax) * dy - (y - ay) * dx) <= half * Math.sqrt(L)) { const g = h0 + (h1 - h0) * t; if (g > h && g <= most) { h = g; s = Math.abs(h1 - h0) / Math.sqrt(L); } }
    }
    GROUND[0] = h; GROUND[1] = s; return GROUND;
  }
  /** @param {number} x @param {number} y @param {number} r @param {number | null} [top] as for addWall */
  addCircle(x, y, r, top = null) {
    /** @type {Circle} */
    const it = { w: 0, x, y, r, lo: this.lo, hi: top === null ? this.hi : top - REST, top, s: 0 };
    this._put(it, x - r, y - r, x + r, y + r);
  }
  // What the camera cannot see through: { poly, h, from } (two points make a single wall; `from` = open below that
  // height), or { room, top } for a ceiling the camera has to stay under.
  /** @param {(Occluder | Ceiling)[]} list */
  addOccluders(list) {
    for (const o of list) {
      if ('room' in o) { this.rooms.push(o); continue; }
      let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
      for (const [x, y] of o.poly) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); }
      this.occ.push({ ...o, minx, miny, maxx, maxy });
    }
  }
  /** @param {number} x @param {number} y @param {number} r @param {(it: Item) => void} fn */
  near(x, y, r, fn) {
    const st = ++this.stamp;
    this._cells(x - r, y - r, x + r, y + r, k => { const a = this.grid.get(k); if (a) for (const it of a) if (it.s !== st) { it.s = st; fn(it); } });
  }
  // Push a circle of radius rad out of everything it overlaps.
  /** @param {number} x @param {number} y @param {number} rad @param {boolean} [bike] @param {number} [h] @returns {[number, number]} */
  resolve(x, y, rad, bike = false, h = 0) {
    for (let iter = 0; iter < 4; iter++) {
      let moved = false;
      this.near(x, y, rad + 2, it => {
        if ((it.bike && !bike) || h < it.lo || h > it.hi) return;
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
  /** @param {number} x @param {number} y @param {number} rad @param {number} [h] @returns {boolean} */
  blocked(x, y, rad, h = 0) { let hit = false; this.near(x, y, rad + 2, it => {
    if (it.bike || h < it.lo || h > it.hi) return;
    if (it.w) { const dx = it.bx - it.ax, dy = it.by - it.ay, L = dx * dx + dy * dy || 1, t = clamp(((x - it.ax) * dx + (y - it.ay) * dy) / L, 0, 1);
      if (Math.hypot(x - (it.ax + dx * t), y - (it.ay + dy * t)) < rad + it.r) hit = true; }
    else if (Math.hypot(x - it.x, y - it.y) < rad + it.r) hit = true; }); return hit; }

  // Fraction (0..1) of the way from head to camera that is clear of buildings.
  /** @param {number} hx @param {number} hy @param {number} hh @param {number} cx @param {number} cy @param {number} ch @param {unknown} [skip] a group to see through @returns {number} */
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
          if (h < o.h && h >= (o.from ?? 0)) best = t;
        }
      }
    }
    for (const { room, top } of this.rooms) {
      if (hh >= top || ch <= top || !pointInPoly(hx, hy, room)) continue;
      const t = (top - hh) / (ch - hh); if (t < best && pointInPoly(hx + (cx - hx) * t, hy + (cy - hy) * t, room)) best = t;
    }
    return best;
  }

  // What stops people, for the game server, which cannot build the campus itself (scripts/export-collision.js).
  /** @returns {CollisionData} */
  toJSON() {
    const walls = [], circles = [];
    for (const it of this.items) {
      if (it.w) walls.push([it.ax, it.ay, it.bx, it.by, it.r, it.bike, it.lo, it.hi, ...(it.top === null ? [] : [it.top])].map(out));
      else circles.push([it.x, it.y, it.r, it.lo, it.hi, ...(it.top === null ? [] : [it.top])].map(out));
    }
    return { cell: this.cell, walls, circles, floors: this.floors.map(f => [...f]), flats: this.flats.map(({ ring, h }) => ({ ring, h })), seats: this.seats.map(s => [s.x, s.y, s.top, s.a]) };
  }
  /** @param {CollisionData} d @returns {Collision} */
  static fromJSON(d) {
    const c = new Collision(d.cell);
    for (const [ax, ay, bx, by, r, bike, lo, hi, top = null] of d.walls) { c.storey(num(lo, -Infinity), num(hi, Infinity)); c.addWall(num(ax, 0), num(ay, 0), num(bx, 0), num(by, 0), num(r, 0), num(bike, 0), top); }
    for (const [x, y, r, lo, hi, top = null] of d.circles) { c.storey(num(lo, -Infinity), num(hi, Infinity)); c.addCircle(num(x, 0), num(y, 0), num(r, 0), top); }
    c.storey();
    for (const f of d.floors) c.floors.push([...f]);
    for (const { ring, h } of d.flats) c.addFlat(ring, h);
    for (const [x, y, top, a] of d.seats || []) c.addSeat(x, y, top, a);
    return c;
  }
}

// How far a point is from the middle of a wall or circle.
/** @param {Item} it @param {number} x @param {number} y @returns {number} */
function apart(it, x, y) {
  if (!it.w) return Math.hypot(x - it.x, y - it.y);
  const dx = it.bx - it.ax, dy = it.by - it.ay, t = clamp(((x - it.ax) * dx + (y - it.ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(x - (it.ax + dx * t), y - (it.ay + dy * t));
}
/** @param {number} px @param {number} py @param {number} qx @param {number} qy @param {number} ax @param {number} ay @param {number} bx @param {number} by @returns {number | null} */
function segT(px, py, qx, qy, ax, ay, bx, by) {
  const rx = qx - px, ry = qy - py, sx = bx - ax, sy = by - ay;
  const den = rx * sy - ry * sx; if (Math.abs(den) < 1e-9) return null;
  const t = ((ax - px) * sy - (ay - py) * sx) / den, u = ((ax - px) * ry - (ay - py) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}
