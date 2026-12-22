// Makes a race track from a rough route: data/tracks/<id>.json gives id, name, laps and route (a closed list of
// [x, y] map points in the direction of the race, the first one where the start line goes). This fills in the rest of
// the same file: the centre line (path), the gates, the start grid and the start arch (shared/race.js).
//   npm run make:track                 every track in data/tracks
//   npm run make:track -- ring-road    one of them
// The route's corners are rounded, then the line is moved to the middle of the paved road, judged by probing sideways
// for the edge of the paving (data/campus.json) or a wall (data/collision.json). To draw a route, ride it in the game
// with EYT.track.record() and EYT.track.stop() in the browser's console: it prints the points.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Collision } from '../shared/collision.js';
import { pointInPoly } from '../shared/math.js';
import { side } from '../shared/race.js';

const dir = fileURLToPath(new URL('../data/tracks/', import.meta.url));
const read = f => JSON.parse(readFileSync(fileURLToPath(new URL(f, import.meta.url)), 'utf8'));
const col = Collision.fromJSON(read('../data/collision.json')), campus = read('../data/campus.json');

const CORNER = 11, STEP = 2, GATE_EVERY = 40, GATE_HALF = 9, SLOTS = 12, ROOM = 2.2;
const paved = (x, y) => campus.paved.some(p => pointInPoly(x, y, p.outer) && !p.holes.some(h => pointInPoly(x, y, h)))
  && !campus.terraces.some(t => pointInPoly(x, y, t.ring)); // a raised promenade is not road
const open = (x, y, r = 0.5) => !col.blocked(x, y, r);
const r2 = v => Math.round(v * 100) / 100;
const at = (P, i) => P[((i % P.length) + P.length) % P.length];
const unit = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
const heading = ([dx, dy]) => Math.atan2(dx, -dy); // as in shared/sim.js

// Each corner of the closed route becomes an arc of radius up to CORNER metres.
function fillet(route) {
  const out = [];
  route.forEach((p, i) => {
    const a = at(route, i - 1), b = at(route, i + 1);
    const u = unit(a[0] - p[0], a[1] - p[1]), w = unit(b[0] - p[0], b[1] - p[1]);
    const th = Math.acos(Math.max(-1, Math.min(1, u[0] * w[0] + u[1] * w[1])));
    if (th > Math.PI - 0.05) { out.push(p); return; } // straight on
    const t = Math.min(CORNER / Math.tan(th / 2), 0.45 * Math.hypot(a[0] - p[0], a[1] - p[1]), 0.45 * Math.hypot(b[0] - p[0], b[1] - p[1]));
    const R = t * Math.tan(th / 2), bis = unit(u[0] + w[0], u[1] + w[1]), h = R / Math.sin(th / 2);
    const c = [p[0] + bis[0] * h, p[1] + bis[1] * h], s = [p[0] + u[0] * t, p[1] + u[1] * t], e = [p[0] + w[0] * t, p[1] + w[1] * t];
    let a0 = Math.atan2(s[1] - c[1], s[0] - c[0]), a1 = Math.atan2(e[1] - c[1], e[0] - c[0]), sweep = a1 - a0;
    while (sweep > Math.PI) sweep -= 2 * Math.PI; while (sweep < -Math.PI) sweep += 2 * Math.PI;
    const n = Math.max(2, Math.ceil((Math.abs(sweep) * R) / STEP));
    for (let k = 0; k <= n; k++) { const q = a0 + (sweep * k) / n; out.push([c[0] + Math.cos(q) * R, c[1] + Math.sin(q) * R]); }
  });
  return out;
}
// Points every STEP metres along the closed line.
function resample(P) {
  const out = []; let carry = 0;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = at(P, i + 1), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let d = carry;
    for (; d < L; d += STEP) out.push([a[0] + ((b[0] - a[0]) * d) / L, a[1] + ((b[1] - a[1]) * d) / L]);
    carry = d - L;
  }
  return out;
}
// How far the road reaches to each side of point i: to the edge of the paving, or a wall.
function reach(P, i, max = 14, paving = true) {
  const p = P[i], [dx, dy] = unit(at(P, i + 1)[0] - at(P, i - 1)[0], at(P, i + 1)[1] - at(P, i - 1)[1]), left = [-dy, dx];
  const probe = s => { let d = 0.5; for (; d <= max; d += 0.5) { const x = p[0] + left[0] * d * s, y = p[1] + left[1] * d * s; if ((paving && !paved(x, y)) || !open(x, y, 0.3)) break; } return d - 0.5; };
  return { left: probe(1), right: probe(-1), dir: [dx, dy], normal: left };
}
// Room around a point: how far to the nearest wall, trunk or post (up to 5 m).
function clearance(x, y) { for (let r = 0.5; r <= 5; r += 0.5) if (col.blocked(x, y, r)) return r - 0.5; return 5; }
// Moved, a little at a time, to where there is most room: away from trees and walls, and from the edges of the paving.
// Each point looks up to 3 m to either side for the spot whose nearest obstacle or edge is furthest, preferring to stay.
function centre(P) {
  for (let pass = 0; pass < 8; pass++) {
    P = P.map((p, i) => {
      const { normal } = reach(P, i);
      let best = 0, score = -Infinity;
      for (let o = -3; o <= 3; o += 0.25) {
        const x = p[0] + normal[0] * o, y = p[1] + normal[1] * o;
        if (!paved(x, y)) continue;
        const q = [...P]; q[i] = [x, y];
        const { left, right } = reach(q, i), sc = Math.min(clearance(x, y), left + 0.5, right + 0.5) - Math.abs(o) * 0.05;
        if (sc > score) { score = sc; best = o; }
      }
      return [p[0] + normal[0] * best * 0.5, p[1] + normal[1] * best * 0.5];
    });
    P = P.map((_, i) => { let x = 0, y = 0; for (let k = -2; k <= 2; k++) { x += at(P, i + k)[0]; y += at(P, i + k)[1]; } return [x / 5, y / 5]; }); // lightly: more cuts the bends
    P = resample(P.map(([x, y]) => col.resolve(x, y, ROOM, true))); // and never closer than ROOM to a wall or a trunk
  }
  return P;
}

export function makeTrack(src) {
  let P = centre(resample(fillet(src.route)));
  // start the path where the route starts
  const [sx, sy] = src.route[0];
  let first = 0; P.forEach(([x, y], i) => { if (Math.hypot(x - sx, y - sy) < Math.hypot(P[first][0] - sx, P[first][1] - sy)) first = i; });
  P = [...P.slice(first), ...P.slice(0, first)];
  const cum = [0]; for (let i = 1; i <= P.length; i++) cum.push(cum[i - 1] + Math.hypot(at(P, i)[0] - P[i - 1][0], at(P, i)[1] - P[i - 1][1]));
  const length = cum[P.length];
  // a point at distance d along the path (negative: before the start), with the way it goes there
  const along = d => {
    d = ((d % length) + length) % length;
    let i = 0; while (cum[i + 1] < d) i++;
    const a = P[i], b = at(P, i + 1), t = (d - cum[i]) / (cum[i + 1] - cum[i]), r = reach(P, i, GATE_HALF, false);
    return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, ...r };
  };
  const n = Math.max(8, Math.round(length / GATE_EVERY));
  const gates = Array.from({ length: n }, (_, k) => {
    const g = along((k * length) / n), hl = Math.max(3, g.left), hr = Math.max(3, g.right);
    let a = [g.x + g.normal[0] * hl, g.y + g.normal[1] * hl], b = [g.x - g.normal[0] * hr, g.y - g.normal[1] * hr];
    const gate = { a, b, x: g.x, y: g.y, heading: heading(g.dir) };
    if (side(gate, g.x - g.dir[0] * 2, g.y - g.dir[1] * 2) < 0) [gate.a, gate.b] = [b, a];
    return { a: gate.a.map(r2), b: gate.b.map(r2), x: r2(g.x), y: r2(g.y), heading: r2(gate.heading) };
  });
  // two staggered columns behind the start line
  const grid = Array.from({ length: SLOTS }, (_, k) => {
    const row = Math.floor(k / 2), right = k % 2, g = along(-(5 + row * 3.4 + right * 1.7)), off = right ? -1.8 : 1.8;
    return { x: r2(g.x + g.normal[0] * off), y: r2(g.y + g.normal[1] * off), heading: r2(heading(g.dir)) };
  });
  const s = along(0);
  const arch = { x: r2(s.x), y: r2(s.y), heading: r2(heading(s.dir)), half: r2(Math.min(7, Math.max(3.5, Math.min(s.left, s.right) + 0.8))) };
  return { id: src.id, name: src.name, laps: src.laps, route: src.route, length: Math.round(length), arch, grid, gates, path: P.map(p => p.map(r2)) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ids = process.argv.slice(2), files = readdirSync(dir).filter(f => f.endsWith('.json') && (!ids.length || ids.includes(f.slice(0, -5))));
  for (const f of files) {
    const t = makeTrack(JSON.parse(readFileSync(dir + f, 'utf8')));
    const bad = t.grid.filter(g => !open(g.x, g.y, 0.8));
    writeFileSync(dir + f, JSON.stringify(t, null, 1).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1, $2]') + '\n');
    console.log(`${t.id}: ${t.length} m a lap, ${t.gates.length} gates, ${t.path.length} points${bad.length ? `; ${bad.length} grid places blocked!` : ''}`);
  }
}
