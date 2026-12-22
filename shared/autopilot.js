// @ts-check
// A rider that follows a track's centre line, by the same keys a player presses: it steers for a point ahead on the
// path, and brakes early enough for the next bend. It proves a track can be ridden (tests/tracks.test.js), and the race
// bots (scripts/bots.js --race) ride with it.
import { KEY, CRUISE, SPRINT } from './sim.js';
import { angleTo } from './math.js';

/** @typedef {import('./race.js').Track} Track */
/** @typedef {import('./sim.js').PlayerState} PlayerState */

const GRIP = 5.5, BRAKE = 7; // m/s² it allows itself in a bend, and when slowing for one: less than the motorbike can

export class Autopilot {
  /** @param {Track} track @param {number} [care] 0..1, how much below the limit it rides: bots differ a little */
  constructor(track, care = 0) {
    const P = track.path, n = P.length;
    this.P = P; this.i = -1; this.care = care;
    // the length of each step along the path, and the speed each point can be taken at
    /** @type {number[]} */ this.step = P.map(([x, y], i) => Math.hypot(P[(i + 1) % n][0] - x, P[(i + 1) % n][1] - y));
    this.limit = P.map((_, i) => {
      const a = P[(i - 3 + n) % n], b = P[i], c = P[(i + 3) % n];
      const t = Math.abs(angleTo(Math.atan2(b[1] - a[1], b[0] - a[0]), Math.atan2(c[1] - b[1], c[0] - b[0])));
      const r = t > 1e-3 ? (Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(c[0] - b[0], c[1] - b[1])) / 2 / t : 1e3;
      return Math.min(SPRINT, Math.sqrt(GRIP * (1 - care * 0.3) * r));
    });
  }

  /** The keys for this step. @param {PlayerState} s @returns {number} */
  keys(s) {
    const P = this.P, n = P.length;
    // where on the path: near the last place, or anywhere the first time
    let best = 0, bd = Infinity;
    const from = this.i < 0 ? 0 : this.i - 10, to = this.i < 0 ? n : this.i + 40;
    for (let k = from; k < to; k++) { const j = (k + n) % n, d = (P[j][0] - s.x) ** 2 + (P[j][1] - s.y) ** 2; if (d < bd) { bd = d; best = j; } }
    this.i = best;
    const v = s.bike.v;
    // steer for a point ahead, further the faster
    let ahead = 5 + Math.abs(v) * 0.55, j = best;
    while (ahead > 0) { ahead -= this.step[j]; j = (j + 1) % n; }
    const want = Math.atan2(P[j][0] - s.x, -(P[j][1] - s.y)), turn = angleTo(s.bike.heading, want);
    let keys = turn > 0.025 ? KEY.LEFT : turn < -0.025 ? KEY.RIGHT : 0;
    // the fastest it may go here and still slow down in time for what comes
    let allowed = SPRINT, dist = 0;
    for (let k = 0, m = best; k < 200 && dist < 70; k++, m = (m + 1) % n) { allowed = Math.min(allowed, Math.sqrt(this.limit[m] ** 2 + 2 * BRAKE * dist)); dist += this.step[m]; }
    if (Math.abs(turn) > 0.6) allowed = Math.min(allowed, 5); // well off the line: slow down to find it again
    if (v < allowed - 0.4) keys |= KEY.FWD | (allowed > CRUISE + 0.5 ? KEY.RUN : 0);
    else if (v > allowed + 0.8) keys |= KEY.BACK;
    else if (allowed <= CRUISE + 0.5) keys |= KEY.FWD;
    return keys;
  }
}
