// @ts-check
// The movement rules: walking, jumping and riding the motorbike or the bicycle, in fixed steps of 1/60 s.
// Fixed steps keep the speed the same on slow and fast computers. No drawing code here.
// Map coordinates: x = metres east, y = metres north, h = height, angles are three.js yaw.
import { clamp, lerp, angleTo } from './math.js';

/** @typedef {import('./collision.js').Collision} Collision */
/** h: height of its middle above the map, pitch: nose up < 0 (three.js rotation.x), both from the ground under its tyres
 * kind: which of the two it is (RIDES)
 * @typedef {{ kind: 'motorbike' | 'cycle', x: number, y: number, h: number, pitch: number, heading: number, v: number, steer: number, lean: number, throttle: number, footDown: number }} BikeState */
/** Everyone has a motorbike and a bicycle. bike: the one being ridden, else the one ridden last; other: the one left parked.
 * @typedef {{ x: number, y: number, h: number, vx: number, vy: number, vz: number, heading: number, speed: number, ride: boolean, climb: Climb | null, bike: BikeState, other: BikeState }} PlayerState */
/** Where one of them waits; a: which way it points (three.js yaw) @typedef {{ x: number, y: number, a: number }} Place */
/** Getting over a low wall, or up onto it: seconds so far, from where (x, y, h) to where (tx, ty, at the height of the top), the
 * speed kept at the end (over it), and whether it is over. Never changed, only replaced: copies of a state share it.
 * @typedef {{ t: number, x: number, y: number, h: number, tx: number, ty: number, top: number, v: number, over: boolean }} Climb */
/** @typedef {{ col: Collision, spawn: { x: number, y: number, heading: number }, rides?: { motorbike: Place, cycle: Place } }} World spawn.heading is a map angle, as in campus.json; rides: where the two wait, else beside the spawn */
/** @typedef {'on' | 'off' | 'fast' | 'blocked' | 'respawn' | null} StepEvent */

export const TICK = 1 / 60;
// What a player can ask for in one step. USE, RESPAWN and CLIMB are set for a single step per key press.
export const KEY = { FWD: 1, BACK: 2, LEFT: 4, RIGHT: 8, RUN: 16, JUMP: 32, USE: 64, RESPAWN: 128, CLIMB: 256 };

const WALK = 1.45, RUN = 5.0, GRAV = 9.8, JUMP_V = Math.sqrt(2 * GRAV * 0.5);
export const RAD = 0.33; // a person on foot
// The motorbike: wheelbase, lean on its side stand, cruising and boosted speed (m/s); how close you must be to get on.
export const BASE = 1.32, PARK_LEAN = 0.1;
export const CRUISE = 9, SPRINT = 18;
const REACH = 1.9;
// How each of the two rides: wheelbase (m), cruising and boosted speed, how quickly it gets to them, top speed backwards, brakes (m/s²), how it
// slows by itself, the sideways grip it has in a turn (m/s²), and how far it can lean (rad).
export const RIDES = {
  motorbike: { base: BASE, cruise: CRUISE, sprint: SPRINT, up: 0.85, boost: 0.6, back: -1.5, brake: 10, drag: 0.35, hold: 0.6, grip: 8, lean: 0.7 },
  cycle: { base: 1.06, cruise: 6, sprint: 10, up: 0.75, boost: 0.7, back: -1, brake: 7, drag: 0.28, hold: 0.35, grip: 5.5, lean: 0.42 },
};
// Its outline, for walls and for other riders: a capsule from REAR behind the middle to NOSE ahead of it, BODY wide.
export const REAR = 0.55, NOSE = 0.78, BODY = 0.34;
// It rides on the ground, up a ramp no steeper than RAMP (1 in 5) and over a lip no higher than KERB; anything higher
// or steeper (a raised lawn's edge, a flight of steps) stops it as a wall does, and it rolls off a step no deeper than
// DROP. Its tyres touch the ground TYRE_R behind and TYRE_F ahead of its middle (motorbike.js: REAR, FRONT), and meet a
// step LEAD before that, at the front of the tyre.
export const KERB = 0.08, RAMP = 0.2, DROP = 0.6;
// Low walls (Collision tops): climbing (Space twice, so mostly in the middle of a jump) goes up to the top of one and over it, if it is no thicker than THICK and there
// is room to land behind it, else ends up standing on it. LOW, HIGH: how far above the ground one stands on such a top can be; ARM: how far ahead.
const LOW = 0.3, HIGH = 1.6, THICK = 0.95, ARM = 0.75, FALL = 2.2;
const TYRE_R = 0.6, TYRE_F = BASE - TYRE_R, LEAD = 0.3;

/** @param {World} world @returns {PlayerState} */
export function newPlayer(world) {
  /** @type {(kind: BikeState['kind']) => BikeState} */
  const fresh = kind => ({ kind, x: 0, y: 0, h: 0, pitch: 0, heading: 0, v: 0, steer: 0, lean: 0, throttle: 0, footDown: 0 });
  /** @type {PlayerState} */
  const s = { x: 0, y: 0, h: 0, vx: 0, vy: 0, vz: 0, heading: 0, speed: 0, ride: false, climb: null, bike: fresh('motorbike'), other: fresh('cycle') };
  toSpawn(s, world); return s;
}
/** @param {PlayerState} s @returns {PlayerState} */
export function copyState(s) { return { ...s, bike: { ...s.bike }, other: { ...s.other } }; }

/** @param {PlayerState} s @param {World} world */
function toSpawn(s, { spawn, col, rides }) {
  const dx = Math.cos(spawn.heading), dy = Math.sin(spawn.heading), a = Math.atan2(dx, -dy);
  Object.assign(s, { x: spawn.x, y: spawn.y, h: 0, vx: 0, vy: 0, vz: 0, heading: a, speed: 0, ride: false, climb: null });
  // the two wait side by side where the campus says, else a few steps ahead, to the right of the path
  /** @type {(k: number) => Place} */
  const beside = k => ({ x: spawn.x + dx * 2.6 + dy * k, y: spawn.y + dy * 2.6 - dx * k, a: a + 0.5 });
  if (s.bike.kind !== 'motorbike') swap(s);
  for (const [b, at] of /** @type {[BikeState, Place][]} */ ([[s.bike, rides?.motorbike ?? beside(1.3)], [s.other, rides?.cycle ?? beside(2.9)]])) { park(b, at.x, at.y, at.a); b.h = 0; settle(b, col); }
}
/** @param {PlayerState} s */
function swap(s) { [s.bike, s.other] = [s.other, s.bike]; }
/** @param {BikeState} b @param {number} x @param {number} y @param {number} heading */
function park(b, x, y, heading) { Object.assign(b, { x, y, heading, v: 0, steer: 0.22, lean: -PARK_LEAN, throttle: 0, footDown: 0 }); }
// Off the motorbike or bicycle at once, whatever its speed, and it is left parked where it is: for a game that moves you elsewhere
// (the glass bridge calling your match), which then puts you where it wants.
/** @param {PlayerState} s */
export function dismount(s) { if (!s.ride) return; const b = s.bike; s.ride = false; park(b, b.x, b.y, b.heading); }
// The one ridden last left parked at a place, on the ground there, wherever it was before (its rider gets off first); next to
// the other one if that stands there already.
/** @param {PlayerState} s @param {{ x: number, y: number, a: number }} at a: heading @param {Collision} col */
export function leaveBike(s, at, col) {
  dismount(s); const o = s.other, [dx, dy] = ahead(at.a), near = (/** @type {number} */ k) => Math.hypot(at.x - dy * k - o.x, at.y + dx * k - o.y) < 1.4;
  const k = [0, 1.6, -1.6, 3.2, -3.2].find(k => !near(k) && (!k || !col.blocked(at.x - dy * k, at.y + dx * k, 0.9, 0))) ?? 0;
  park(s.bike, at.x - dy * k, at.y + dx * k, at.a); s.bike.h = 0; settle(s.bike, col);
}
// On the motorbike at a place, standing still, on the ground there.
/** @param {PlayerState} s @param {number} x @param {number} y @param {number} heading @param {Collision} [col] */
export function mount(s, x, y, heading, col) {
  Object.assign(s.bike, { x, y, h: 0, pitch: 0, heading, v: 0, steer: 0, lean: 0, throttle: 0, footDown: 1 });
  if (col) settle(s.bike, col);
  Object.assign(s, { ride: true, climb: null, x, y, h: s.bike.h, vx: 0, vy: 0, vz: 0, heading, speed: 0 });
}

// forward direction on the map
/** @type {(a: number) => [number, number]} */
const ahead = a => [Math.sin(a), -Math.cos(a)];
// The one of the two close enough to get on, the nearer if both are; null if neither, or not standing (in mid-jump).
// Close enough: also within a step of the ground it stands on.
/** @param {PlayerState} s @returns {BikeState | null} */
export function nearBike(s) {
  if (s.ride || s.climb || s.vz !== 0) return null;
  let best = null, least = REACH;
  for (const b of [s.bike, s.other]) { const d = Math.hypot(s.x - b.x, s.y - b.y); if (d < least && Math.abs(s.h - b.h) < 0.4) { best = b; least = d; } }
  return best;
}

// One step. Returns what happened, if anything.
/** @param {PlayerState} s changed in place @param {number} keys KEY bits @param {number} yaw the camera's turn (walking is relative to it) @param {World} world @returns {StepEvent} */
export function step(s, keys, yaw, world) {
  /** @type {StepEvent} */
  let event = null;
  if (keys & KEY.RESPAWN) { toSpawn(s, world); return 'respawn'; }
  if (s.climb) { climbOn(s, s.climb); return null; }
  if (keys & KEY.USE) event = useBike(s, world.col);
  const f = (keys & KEY.FWD ? 1 : 0) - (keys & KEY.BACK ? 1 : 0), r = (keys & KEY.RIGHT ? 1 : 0) - (keys & KEY.LEFT ? 1 : 0), fast = !!(keys & KEY.RUN);
  if (s.ride) ride(s, f, -r, fast, world.col); else walk(s, f, r, yaw, fast, !!(keys & KEY.JUMP), !!(keys & KEY.CLIMB), world.col);
  return event;
}

// E: get on when close enough, get off when riding.
/** @param {PlayerState} s @param {Collision} col @returns {StepEvent} */
function useBike(s, col) {
  if (!s.ride) {
    const b = nearBike(s); if (!b) return null;
    if (b !== s.bike) swap(s);
    Object.assign(s, { ride: true, x: b.x, y: b.y, h: b.h, vx: 0, vy: 0, vz: 0, heading: b.heading, speed: 0 });
    Object.assign(b, { v: 0, footDown: 1, steer: 0 });
    return 'on';
  }
  const b = s.bike;
  if (Math.abs(b.v) > 3) return 'fast';
  const spot = stepOff(b, col);
  if (!spot) return 'blocked';
  Object.assign(s, { ride: false, x: spot[0], y: spot[1], heading: b.heading, speed: 0, vx: 0, vy: 0 });
  park(b, b.x, b.y, b.heading);
  return 'off';
}

// Where someone getting off a motorbike stands: to its left, else the right, else behind, wherever there is room (a
// passenger tries the right first); null if nowhere is.
/** @param {{ x: number, y: number, h: number, heading: number }} b @param {Collision} col @param {boolean} [passenger] @returns {[number, number] | null} */
export function stepOff(b, col, passenger = false) {
  const [dx, dy] = ahead(b.heading), left = [-dy, dx, 0.7], right = [dy, -dx, 0.7];
  const spot = [...(passenger ? [right, left] : [left, right]), [-dx, -dy, 1.5]]
    .find(([ax, ay, d]) => !col.blocked(b.x + ax * d, b.y + ay * d, RAD, b.h) && [0.35, 0.7].every(k => !col.blocked(b.x + ax * d * k, b.y + ay * d * k, 0.2, b.h)));
  return spot ? [b.x + spot[0] * spot[2], b.y + spot[1] * spot[2]] : null;
}

/** @type {(k: number) => number} */
const EASE = k => 1 - Math.exp(-TICK * k);
const E_GROUND = EASE(10), E_RUN = EASE(5.5), E_AIR = EASE(2.5), E_SPEED = EASE(12), E_TURN = EASE(10);

/** @type {(s: PlayerState, col: Collision) => boolean} */
const onGround = (s, col) => s.h <= col.floor(s.x, s.y, s.h) + 1e-4;

/** @param {PlayerState} s @param {number} f @param {number} r @param {number} yaw @param {boolean} running @param {boolean} jump @param {boolean} climb @param {Collision} col */
function walk(s, f, r, yaw, running, jump, climb, col) {
  // camera forward on the map (map y = north = -z)
  const fx = -Math.sin(yaw), fy = Math.cos(yaw);
  let mx = fx * f + fy * r, my = fy * f - fx * r;
  const ml = Math.hypot(mx, my), target = ml > 0 ? (running ? RUN : WALK) : 0;
  if (ml > 0) { mx /= ml; my /= ml; }
  const grounded = onGround(s, col);
  if (climb && (s.climb = lowWall(s, ml > 0 ? mx : Math.sin(s.heading), ml > 0 ? my : -Math.cos(s.heading), col))) return;
  const e = !grounded ? E_AIR : target === RUN ? E_RUN : E_GROUND; // a run builds up, a stop is quick
  s.vx = lerp(s.vx, mx * target, e); s.vy = lerp(s.vy, my * target, e);
  const [wx, wy] = keepOut(s.other, ...keepOut(s.bike, s.x + s.vx * TICK, s.y + s.vy * TICK)); let [nx, ny] = col.resolve(wx, wy, RAD, false, s.h);
  // coming down beside the low wall one stood on: out of its way in a few steps, not in one
  const off = Math.hypot(nx - wx, ny - wy); if (!grounded && off > ASIDE) { nx = wx + ((nx - wx) / off) * ASIDE; ny = wy + ((ny - wy) / off) * ASIDE; }
  s.speed = lerp(s.speed, Math.hypot(nx - s.x, ny - s.y) / TICK, E_SPEED);
  s.x = nx; s.y = ny;
  if (ml > 0) s.heading += angleTo(s.heading, Math.atan2(mx, -my)) * E_TURN;
  const floor = col.floor(nx, ny, s.h);
  if (grounded && !jump && s.h - floor < EDGE) { s.h = floor; s.vz = 0; return; } // feet stay on the ground up and down steps
  if (grounded) s.vz = jump ? JUMP_V : 0; // or off the edge of a low wall
  s.vz -= GRAV * TICK; s.h = Math.max(floor, s.h + s.vz * TICK);
  if (s.h === floor && s.vz < 0) s.vz = 0;
}
const ASIDE = 0.1, EDGE = 0.4; // m: a push in one step; a drop that is a fall and not a step down

// The low wall right ahead (dx, dy) and how to get over it or onto it; null if there is none, or no room for either.
/** @param {PlayerState} s @param {number} dx @param {number} dy @param {Collision} col @returns {Climb | null} */
function lowWall(s, dx, dy, col) {
  const from = col.floor(s.x, s.y, s.h); if (s.h - from > 0.6) return null; // falling from somewhere, not jumping
  const D = 0.05, at = (/** @type {number} */ d) => { const t = col.topAt(s.x + dx * d, s.y + dy * d, from + HIGH); return t !== null && t > from + LOW ? t : null; };
  let d0 = 0, top = null; for (; d0 <= ARM && (top = at(d0)) === null; d0 += D);
  if (top === null) return null;
  let d1 = d0; while (d1 - d0 <= THICK && at(d1) === top) d1 += D;
  const free = (/** @type {number} */ d, /** @type {number} */ h, /** @type {number} */ r) => !col.blocked(s.x + dx * d, s.y + dy * d, r, h);
  const way = (/** @type {number} */ to) => { for (let d = 0; d < to; d += 0.1) if (!free(d, top, 0.25)) return false; return true; };
  /** @type {(d: number, over: boolean) => Climb} */
  const go = (d, over) => ({ t: 0, x: s.x, y: s.y, h: s.h, tx: s.x + dx * d, ty: s.y + dy * d, top, v: over ? Math.max(1.2, Math.min(RUN, s.vx * dx + s.vy * dy)) : 0, over });
  if (d1 - d0 <= THICK) {
    const d = d1 + RAD + 0.05, h = col.floor(s.x + dx * d, s.y + dy * d, top - LOW);
    if (h <= top && top - h <= FALL && free(d, h, RAD) && free(d + 0.25, h, RAD) && way(d)) return go(d, true);
  }
  // onto it: as near its middle as there is room
  for (const k of [Math.min(0.45, (d1 - d0) / 2), 0.3, 0.2, 0.12]) { const d = d0 + k; if (at(d) === top && free(d, top, RAD) && way(d)) return go(d, false); }
  return null;
}
// How long the two parts take: up, as long as the wall is high; then across.
/** @param {Climb} c @returns {[number, number]} */
const climbTimes = c => [0.24 + 0.24 * (c.top - c.h), Math.max(c.over ? 0.3 : 0.38, Math.hypot(c.tx - c.x, c.ty - c.y) / Math.max(3, c.v))];
/** @param {PlayerState} s @param {Climb} was */
function climbOn(s, was) {
  const c = { ...was, t: was.t + TICK }, [up, across] = climbTimes(c), smooth = (/** @type {number} */ u) => u * u * (3 - 2 * u);
  const u = clamp(c.t / up, 0, 1), a = clamp((c.t - up) / across, 0, 1), k = c.over ? a : smooth(a), L = Math.hypot(c.tx - c.x, c.ty - c.y) || 1, dx = (c.tx - c.x) / L, dy = (c.ty - c.y) / L;
  s.x = lerp(c.x, c.tx, k); s.y = lerp(c.y, c.ty, k); s.h = lerp(c.h, c.top, smooth(u)) + (c.over ? 0.1 * Math.sin(a * Math.PI) : 0);
  s.heading += angleTo(s.heading, Math.atan2(dx, -dy)) * E_TURN; s.speed = lerp(s.speed, 0, E_SPEED); s.vx = s.vy = s.vz = 0; s.climb = c;
  if (a < 1) return;
  Object.assign(s, { climb: null, x: c.tx, y: c.ty, h: c.top, vx: dx * c.v, vy: dy * c.v });
}
// Someone on foot cannot walk through their parked bikes, nor ride one through the other.
/** @param {BikeState} b @param {number} x @param {number} y @returns {[number, number]} */
function keepOut(b, x, y) {
  const [dx, dy] = ahead(b.heading), t = clamp((x - b.x) * dx + (y - b.y) * dy, -REAR - 0.2, NOSE + 0.15);
  const cx = b.x + dx * t, cy = b.y + dy * t, ex = x - cx, ey = y - cy, d = Math.hypot(ex, ey), min = RAD + 0.2;
  return d >= min || d < 1e-5 ? [x, y] : [cx + (ex / d) * min, cy + (ey / d) * min];
}

const E_STEER = EASE(6), E_THROTTLE = EASE(7), E_FOOT = EASE(8), E_LEAN = EASE(7);
// go: -1..1 (brake/back .. throttle), turn: -1..1 (right .. left), sprint: boost (Shift)
/** @param {PlayerState} s @param {number} go @param {number} turn @param {boolean} sprint @param {Collision} col */
function ride(s, go, turn, sprint, col) {
  const b = s.bike, R = RIDES[b.kind], dt = TICK;
  if (go > 0) b.v = b.v < 0 ? Math.min(0, b.v + 8 * dt) : lerp(b.v, sprint ? R.sprint : R.cruise, EASE(sprint ? R.boost : R.up));
  else if (go < 0) b.v = b.v > 0 ? Math.max(0, b.v - R.brake * dt) : Math.max(R.back, b.v - 1.5 * dt);
  else { b.v *= Math.exp(-dt * R.drag); b.v -= Math.sign(b.v) * Math.min(Math.abs(b.v), R.hold * dt); } // the engine holds a motorbike back
  // the faster you go, the less the bars turn: sideways acceleration stays within the tyres' grip
  const max = Math.min(0.62, Math.atan((R.base * R.grip) / Math.max(0.01, b.v * b.v)));
  b.steer = lerp(b.steer, turn * max, E_STEER);
  const rate = (b.v * Math.tan(b.steer)) / R.base, was = b.heading;
  b.heading += rate * dt;
  const [dx, dy] = ahead(b.heading), wx = b.x + dx * b.v * dt, wy = b.y + dy * b.v * dt;
  let [px, py] = keepOut(s.other, wx, wy); { const fx = px + dx * NOSE, fy = py + dy * NOSE, q = keepOut(s.other, fx, fy); px += q[0] - fx; py += q[1] - fy; }
  const [nx, ny] = keepToGround(b, was, clear(px, py, dx, dy, b.h, col), col);
  const along = ((nx - b.x) * dx + (ny - b.y) * dy) / dt;
  if (Math.hypot(nx - wx, ny - wy) > 1e-4 && Math.abs(along) < Math.abs(b.v)) b.v = Math.sign(b.v) * Math.max(0, along * Math.sign(b.v));
  b.x = nx; b.y = ny; settle(b, col);
  b.throttle = lerp(b.throttle, go > 0 && b.v >= 0 ? (sprint ? 1 : 0.55) : 0, E_THROTTLE);
  b.footDown = lerp(b.footDown, Math.abs(b.v) < 0.5 && go <= 0 ? 1 : 0, E_FOOT);
  b.lean = lerp(b.lean, -clamp(Math.atan((b.v * rate) / 9.8), -R.lean, R.lean) - b.footDown * 0.13, E_LEAN);
  s.x = b.x; s.y = b.y; s.h = b.h; s.heading = b.heading; s.speed = Math.abs(b.v);
}
// Where a motorbike centred at x, y and pointing along dx, dy can be: the rider and the front wheel kept out of walls.
/** @param {number} x @param {number} y @param {number} dx @param {number} dy @param {number} h @param {Collision} col @returns {[number, number]} */
function clear(x, y, dx, dy, h, col) {
  let [nx, ny] = col.resolve(x, y, 0.38, true, h);
  const [fx, fy] = col.resolve(nx + dx * NOSE, ny + dy * NOSE, 0.24, true, h);
  [nx, ny] = col.resolve(fx - dx * NOSE, fy - dy * NOSE, 0.38, true, h);
  return [nx, ny];
}

// The ground under a motorbike at x, y, its tyres on it: [height of its middle, pitch]. at: about how high it is (floors
// far above that are a ceiling, as for feet).
/** @param {Collision} col @param {number} x @param {number} y @param {number} heading @param {number} at @returns {[number, number]} */
export function bikeGround(col, x, y, heading, at) {
  const [dx, dy] = ahead(heading), r = col.ground(x - dx * TYRE_R, y - dy * TYRE_R, at)[0], f = col.ground(x + dx * TYRE_F, y + dy * TYRE_F, at)[0];
  return [r + ((f - r) * TYRE_R) / BASE, Math.atan2(r - f, BASE)];
}
/** @param {BikeState} b @param {Collision} col */
function settle(b, col) { [b.h, b.pitch] = bikeGround(col, b.x, b.y, b.heading, b.h); }

// Steps stop a motorbike as walls do. Going from where it is (heading `was` before this step's turn) towards `to`: it
// gets there if both tyres can roll onto the ground there, else it slides along the edge it met, else it stays, and
// does not even turn if turning put a tyre over the edge. Each tyre is felt for where it meets a step (behind the back
// one, ahead of the front one) and where it stands, so that riding along an edge, a corner cannot slip in between.
const FEEL = [-(TYRE_R + LEAD), -TYRE_R, TYRE_F, TYRE_F + LEAD], FROM = FEEL.map(() => [0, 0]), TO = FEEL.map(() => [0, 0]);
/** @param {BikeState} b @param {number} was @param {[number, number]} to @param {Collision} col @returns {[number, number]} */
function keepToGround(b, was, to, col) {
  const [ox, oy] = ahead(was), [dx, dy] = ahead(b.heading), at = b.h;
  feel(col, b.x, b.y, ox, oy, at, FROM);
  let [x, y] = to; const k = stuck(FROM, feel(col, x, y, dx, dy, at, TO));
  if (k < 0) return to;
  const n = uphill(col, x + dx * FEEL[k], y + dy * FEEL[k], at);
  if (n) { // take away the part of the move across the edge
    const mx = x - b.x, my = y - b.y, d = mx * n[0] + my * n[1];
    [x, y] = clear(b.x + mx - d * n[0], b.y + my - d * n[1], dx, dy, at, col);
    if (stuck(FROM, feel(col, x, y, dx, dy, at, TO)) < 0) return [x, y];
  }
  if (stuck(FROM, feel(col, b.x, b.y, dx, dy, at, TO)) < 0) return [b.x, b.y];
  b.heading = was; return [b.x, b.y];
}
// The ground at each point a motorbike at x, y pointing along dx, dy is felt at: [height, slope] for each of FEEL.
/** @param {Collision} col @param {number} x @param {number} y @param {number} dx @param {number} dy @param {number} at @param {number[][]} out */
function feel(col, x, y, dx, dy, at, out) {
  FEEL.forEach((k, i) => { const g = col.ground(x + dx * k, y + dy * k, at); out[i][0] = g[0]; out[i][1] = g[1]; });
  return out;
}
// The first point (an index into FEEL) that cannot roll from ground `a` to ground `b`, or -1 if none.
/** @param {number[][]} a @param {number[][]} b @returns {number} */
function stuck(a, b) {
  return b.findIndex(([h, slope], i) => { const rise = h - a[i][0]; return rise > KERB || rise < -DROP || (rise > 1e-4 && slope > RAMP); });
}
// Which way the ground round a point rises (a unit vector on the map), from eight points half a metre round it; null
// where it is level.
/** @param {Collision} col @param {number} x @param {number} y @param {number} at @returns {[number, number] | null} */
function uphill(col, x, y, at) {
  const c = col.ground(x, y, at)[0]; let gx = 0, gy = 0;
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, ux = Math.cos(a), uy = Math.sin(a), g = col.ground(x + ux * 0.5, y + uy * 0.5, at)[0] - c; gx += ux * g; gy += uy * g; }
  const L = Math.hypot(gx, gy);
  return L > 1e-3 ? [gx / L, gy / L] : null;
}
