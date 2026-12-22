// @ts-check
// Race tracks and how far round one a rider has got. The race server (server/match.js) decides laps with this; the game
// only shows them. Tracks are data (data/tracks/*.json, made by scripts/make-track.js), so a new route needs no code.
//
// A track is a closed centre line (path) with gates across it. Gate 0 is the start and finish line. A gate counts when
// a rider's move from one step to the next crosses it forwards, and only the next one in order counts, so a short cut
// gains nothing: the gate missed still has to be ridden through. The race server moves the riders itself, so nobody
// can jump past a gate either.
import { angleTo } from './math.js';

/** @typedef {[number, number]} Point */
/** A line across the road: a on the rider's left, b on the right; x, y, heading: its middle and the way through it.
 * @typedef {{ a: Point, b: Point, x: number, y: number, heading: number }} Gate */
/** A place on the start grid; heading as in shared/sim.js. @typedef {{ x: number, y: number, heading: number }} Slot */
/** @typedef {{ id: string, name: string, laps: number, route: Point[], path: Point[], gates: Gate[], grid: Slot[], arch: { x: number, y: number, heading: number, half: number }, length: number }} Track */

/** Which side of a gate a point is on: > 0 before it, < 0 after. @param {Gate} g @param {number} x @param {number} y */
export const side = (g, x, y) => (g.b[0] - g.a[0]) * (y - g.a[1]) - (g.b[1] - g.a[1]) * (x - g.a[0]);

/** Did a move from x0, y0 to x1, y1 cross the gate forwards? @param {Gate} g @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 */
export function crosses(g, x0, y0, x1, y1) {
  const s0 = side(g, x0, y0), s1 = side(g, x1, y1);
  if (!(s0 > 0 && s1 <= 0)) return false;
  // and between the gate's ends: the move's line has a and b on opposite sides
  const m = (/** @type {number} */ px, /** @type {number} */ py) => (x1 - x0) * (py - y0) - (y1 - y0) * (px - x0);
  return m(g.a[0], g.a[1]) * m(g.b[0], g.b[1]) <= 0;
}

// One rider's way round: laps done, the next gate, and the step each lap ended on.
export class Progress {
  /** @param {Track} track @param {number} start the step the race started on */
  constructor(track, start) {
    this.track = track; this.lap = 0; this.next = 0; this.started = false; this.start = start;
    /** @type {number[]} */ this.laps = []; // the step each lap ended on
    this.finished = false; this.lastGate = -1;
  }
  get done() { return this.finished; }
  /** The move a rider made in the step numbered `stepNo`. Returns 'lap', 'finish', 'gate' or null.
   * @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 @param {number} stepNo */
  move(x0, y0, x1, y1, stepNo) {
    if (this.finished) return null;
    const gates = this.track.gates, g = gates[this.next];
    if (!crosses(g, x0, y0, x1, y1)) return null;
    this.lastGate = this.next;
    this.next = (this.next + 1) % gates.length;
    if (this.lastGate !== 0) return 'gate';
    if (!this.started) { this.started = true; return 'gate'; } // over the start line, off the grid
    this.lap++; this.laps.push(stepNo);
    if (this.lap >= this.track.laps) { this.finished = true; return 'finish'; }
    return 'lap';
  }
  // How far round, for the order of riders: laps and gates passed, and how near the next gate is.
  /** @param {number} x @param {number} y */
  score(x, y) {
    const gates = this.track.gates, n = gates.length, g = gates[this.next], p = gates[(this.next + n - 1) % n];
    const gap = Math.hypot(g.x - p.x, g.y - p.y) || 1, near = Math.max(0, Math.min(1, 1 - Math.hypot(g.x - x, g.y - y) / gap));
    const passed = this.lap * n + (this.started ? (this.next === 0 ? n : this.next) : 0);
    return this.finished ? 1e6 - this.laps[this.laps.length - 1] : passed + near;
  }
  // Times in steps: each lap, and the whole race.
  lapSteps() { return this.laps.map((t, i) => t - (i ? this.laps[i - 1] : this.start)); }
}

// The nearest point of the path to x, y, looked for near a guess (the path is long; riders move little each frame).
/** @param {Track} track @param {number} x @param {number} y @param {number} [guess] @param {number} [span] @returns {number} */
export function nearestOnPath(track, x, y, guess = -1, span = 30) {
  const P = track.path, n = P.length;
  let best = 0, bd = Infinity;
  const look = (/** @type {number} */ i) => { const [px, py] = P[(i + n) % n], d = (px - x) ** 2 + (py - y) ** 2; if (d < bd) { bd = d; best = (i + n) % n; } };
  if (guess < 0) for (let i = 0; i < n; i++) look(i); else for (let i = guess - span; i <= guess + span; i++) look(i);
  return best;
}
// The way the path goes at point i, as a heading (shared/sim.js: heading 0 faces south, a quarter turn east).
/** @param {Track} track @param {number} i */
export function pathHeading(track, i) {
  const P = track.path, n = P.length, [ax, ay] = P[(i - 1 + n) % n], [bx, by] = P[(i + 1) % n];
  return Math.atan2(bx - ax, -(by - ay));
}
// Riding the wrong way: facing more than 110° from the way the path goes.
/** @param {Track} track @param {number} i @param {number} heading */
export const wrongWay = (track, i, heading) => Math.abs(angleTo(pathHeading(track, i), heading)) > 1.9;
