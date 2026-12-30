// @ts-check
// Drawing other players at an even pace from states that arrive unevenly (src/net-server.js, and the watchers of
// scripts/bots.js, which score it). No three.js and no browser in here.
//
// Every state carries the time it was true on the server's clock (shared/protocol.js), and players are drawn a little
// in the past, between the two states either side of the time being drawn. How far in the past follows the
// connection: for every state that arrives we note how far behind the server's clock we must have been drawing for it
// to have been there in time (`need`), and draw `pct` of them in time, between MIN_DELAY and MAX_DELAY: at once when the
// connection gets worse, by FALL ms a second when it gets better. The time drawn moves at 0.9 to 1.05 times the real
// pace until it is at that delay (others are then drawn up to 10% slower or 5% faster, which nobody notices), so a
// change of delay is never a jump, nor a change of pace anyone can see.
// When the next state is late anyway, a player is carried on along their last movement for up to AHEAD ms, then held;
// when it comes, the difference fades out over about EASE ms instead of being a jump.
import { angleTo } from './math.js';

/** @typedef {import('./protocol.js').WireState} WireState */
/** @typedef {{ t: number, s: WireState }} Sample a state, and when it was true (server time, ms) */
/** @typedef {{ buf: Sample[], ex: number, ey: number }} Track one player's states, and the correction being faded out */

export const SEND_MS = 100;  // a moving player says where they are this often (src/net-server.js)
const GAP = 250;             // states further apart than this: the player stood still until SEND_MS before the newer
const KEEP = 24;             // states kept per player
const AHEAD = 120;           // ms a player is carried on past their newest state (the default)
const EASE = 200;            // ms over which a correction fades
const TELEPORT = 6;          // m: a correction bigger than this is a jump (respawn, a mini-game's warp), shown at once
const FASTEST = 25;          // m/s: two states further apart than this allows are a jump, not a movement
const MIN_DELAY = 50, MAX_DELAY = 500, MARGIN = 15, WINDOW = 4000, AIM_EVERY = 250, FALL = 40;
const PACE = 1000, SLOWER = 0.1, FASTER = 0.05, NEAR_ENOUGH = 4; // ms behind or ahead per 1% of pace; ms left as they are

const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => Math.min(hi, Math.max(lo, v));

export class Smoother {
  /** @param {{ pct?: number, ahead?: number }} [o] pct: the share of states to be drawn on time (the rest are carried
   * over), ahead: ms a player is carried on past their newest state */
  constructor({ pct = 0.97, ahead = AHEAD } = {}) {
    this.pct = pct; this.ahead = ahead;
    this.delay = 150;      // ms behind the server's clock being aimed at
    this.play = NaN;       // the time being drawn, on the server's clock
    this.last = NaN;       // when it was last moved on, on this computer's clock
    /** @type {number[]} */
    this.needs = [];       // pairs: when a state arrived (server time), and its need
    this.nextAim = 0;
  }
  /** a new track for a player @returns {Track} */
  static track() { return { buf: [], ex: 0, ey: 0 }; }

  // A state of one player arrives: true at t, on the server's clock now. False when it was already known (the server
  // sends a player now and then without news, to say they are still near).
  /** @param {Track} p @param {number} t @param {WireState} s @param {number} serverNow */
  add(p, t, s, serverNow) {
    const b = p.buf, last = b[b.length - 1];
    if (last && t <= last.t) return false;
    const drawn = this.play === this.play && last && this.play > last.t ? this.at(b, this.play) : null; // being carried on
    if (last && t - last.t > GAP) b.push({ t: t - SEND_MS, s: last.s }); // stood still until just before this
    const prev = b[b.length - 1];
    if (prev) { this.needs.push(serverNow, serverNow - prev.t); if (this.needs.length > 8000) this.needs.splice(0, 2000); }
    b.push({ t, s }); if (b.length > KEEP) b.splice(0, b.length - KEEP);
    if (drawn) { // where they were being drawn is where they are seen from, and the difference fades
      const now = this.at(b, this.play), dx = drawn.x - now.x, dy = drawn.y - now.y;
      if (Math.hypot(p.ex + dx, p.ey + dy) < TELEPORT) { p.ex += dx; p.ey += dy; } else p.ex = p.ey = 0;
    }
    return true;
  }

  // Once a frame: moves the time drawn on, fades the corrections, and returns the time to draw.
  /** @param {number} now this computer's clock (ms) @param {number} serverNow @param {Iterable<Track>} tracks */
  frame(now, serverNow, tracks) {
    if (now >= this.nextAim) this.aim(serverNow, now);
    const target = serverNow - this.delay, dt = now - this.last;
    if (!(dt >= 0 && dt < 1000) || !(Math.abs(target - this.play) < 1000)) this.play = target; // the first frame, or back from a hidden tab
    else { const off = target - this.play; this.play += dt * (Math.abs(off) < NEAR_ENOUGH ? 1 : 1 + clamp(off / PACE, -SLOWER, FASTER)); }
    const fade = dt >= 0 && dt < 1000 ? Math.exp(-dt / EASE) : 0;
    this.last = now;
    for (const p of tracks) if (p.ex || p.ey) { p.ex *= fade; p.ey *= fade; if (Math.abs(p.ex) + Math.abs(p.ey) < 1e-4) p.ex = p.ey = 0; }
    return this.play;
  }

  // The delay to aim at: enough for `pct` of the states that arrived in the last WINDOW ms.
  /** @param {number} serverNow @param {number} now */
  aim(serverNow, now) {
    this.nextAim = now + AIM_EVERY;
    const n = this.needs; let i = 0;
    while (i < n.length && n[i] < serverNow - WINDOW) i += 2;
    if (i) n.splice(0, i);
    if (n.length < 40) return; // too few to judge by: keep the delay as it is
    const v = []; for (let k = 1; k < n.length; k += 2) v.push(n[k]);
    v.sort((a, b) => a - b);
    const want = clamp(v[Math.floor((v.length - 1) * this.pct)] + MARGIN, MIN_DELAY, MAX_DELAY);
    this.delay = want > this.delay ? want : Math.max(want, this.delay - FALL * AIM_EVERY / 1000);
  }

  // Where a player is to be drawn at time rt, with the correction being faded out.
  /** @param {Track} p @param {number} rt @returns {WireState | null} */
  draw(p, rt) {
    if (!p.buf.length) return null;
    const s = this.at(p.buf, rt); s.x += p.ex; s.y += p.ey; return s;
  }

  // Between the two states either side of rt; past the newest, carried on for up to AHEAD ms. Always a new object.
  /** @param {Sample[]} b not empty @param {number} rt @returns {WireState} */
  at(b, rt) {
    const n = b.length - 1, B = b[n];
    if (rt >= B.t) {
      const A = b[n - 1], dt = A ? B.t - A.t : 0;
      if (!A || dt <= 0 || dt > GAP || jump(A, B)) return { ...B.s };
      const k = Math.min(rt - B.t, this.ahead) / dt;
      return { ...B.s, x: B.s.x + (B.s.x - A.s.x) * k, y: B.s.y + (B.s.y - A.s.y) * k };
    }
    let i = n; while (i > 0 && b[i - 1].t > rt) i--;
    if (i === 0) return { ...b[0].s };
    const A = b[i - 1], C = b[i], k = (rt - A.t) / (C.t - A.t);
    if (jump(A, C)) return { ...(k < 0.5 ? A.s : C.s) }; // not slid through the walls in between
    const a = A.s, c = C.s, l = (/** @type {number} */ u, /** @type {number} */ w) => u + (w - u) * k;
    return { x: l(a.x, c.x), y: l(a.y, c.y), h: l(a.h, c.h), a: a.a + angleTo(a.a, c.a) * k, v: l(a.v, c.v), ride: k < 0.5 ? a.ride : c.ride, cycle: k < 0.5 ? a.cycle : c.cycle, solo: k < 0.5 ? a.solo : c.solo, sit: k < 0.5 ? a.sit : c.sit, emote: k < 0.5 ? a.emote : c.emote, food: k < 0.5 ? a.food : c.food, arm: k < 0.5 ? a.arm : c.arm, down: k < 0.5 ? a.down : c.down, life: c.life, steer: l(a.steer, c.steer), lean: l(a.lean, c.lean), thr: l(a.thr, c.thr), foot: l(a.foot, c.foot), shirt: c.shirt };
  }
}

/** @param {Sample} A @param {Sample} B */
const jump = (A, B) => Math.hypot(B.s.x - A.s.x, B.s.y - A.s.y) > FASTEST * (B.t - A.t) / 1000 + 1;
