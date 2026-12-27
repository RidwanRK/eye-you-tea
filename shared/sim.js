// @ts-check
// The movement rules: walking, jumping and riding the motorbike, in fixed steps of 1/60 s.
// Fixed steps keep the speed the same on slow and fast computers. No drawing code here.
// Map coordinates: x = metres east, y = metres north, h = height, angles are three.js yaw.
import { clamp, lerp, angleTo } from './math.js';

/** @typedef {import('./collision.js').Collision} Collision */
/** h: height of its middle above the map, pitch: nose up < 0 (three.js rotation.x), both from the ground under its tyres
 * @typedef {{ x: number, y: number, h: number, pitch: number, heading: number, v: number, steer: number, lean: number, throttle: number, footDown: number }} BikeState */
/** @typedef {{ x: number, y: number, h: number, vx: number, vy: number, vz: number, heading: number, speed: number, ride: boolean, bike: BikeState }} PlayerState */
/** @typedef {{ col: Collision, spawn: { x: number, y: number, heading: number } }} World spawn.heading is a map angle, as in campus.json */
/** @typedef {'on' | 'off' | 'fast' | 'blocked' | 'respawn' | 'called' | 'noroom' | null} StepEvent */

export const TICK = 1 / 60;
// What a player can ask for in one step. USE, RESPAWN and CALL are set for a single step per key press.
export const KEY = { FWD: 1, BACK: 2, LEFT: 4, RIGHT: 8, RUN: 16, JUMP: 32, USE: 64, RESPAWN: 128, CALL: 256 };

const WALK = 1.45, RUN = 5.0, GRAV = 9.8, JUMP_V = Math.sqrt(2 * GRAV * 0.5);
export const RAD = 0.33; // a person on foot
// The motorbike: wheelbase, lean on its side stand, cruising and boosted speed (m/s), top speed backwards, how close you
// must be to get on, the sideways grip it has in a turn (m/s²), and how far it can lean (rad).
export const BASE = 1.32, PARK_LEAN = 0.1;
export const CRUISE = 9, SPRINT = 18;
const BACK = -1.5, REACH = 1.9, GRIP = 8, LEAN_MAX = 0.7;
// Its outline, for walls and for other riders: a capsule from REAR behind the middle to NOSE ahead of it, BODY wide.
export const REAR = 0.55, NOSE = 0.78, BODY = 0.34;
// It rides on the ground, up a ramp no steeper than RAMP (1 in 5) and over a lip no higher than KERB; anything higher
// or steeper (a raised lawn's edge, a flight of steps) stops it as a wall does, and it rolls off a step no deeper than
// DROP. Its tyres touch the ground TYRE_R behind and TYRE_F ahead of its middle (motorbike.js: REAR, FRONT), and meet a
// step LEAD before that, at the front of the tyre.
export const KERB = 0.08, RAMP = 0.2, DROP = 0.6;
const TYRE_R = 0.6, TYRE_F = BASE - TYRE_R, LEAD = 0.3;

/** @param {World} world @returns {PlayerState} */
export function newPlayer(world) {
  /** @type {PlayerState} */
  const s = { x: 0, y: 0, h: 0, vx: 0, vy: 0, vz: 0, heading: 0, speed: 0, ride: false, bike: { x: 0, y: 0, h: 0, pitch: 0, heading: 0, v: 0, steer: 0, lean: 0, throttle: 0, footDown: 0 } };
  toSpawn(s, world); return s;
}
/** @param {PlayerState} s @returns {PlayerState} */
export function copyState(s) { return { ...s, bike: { ...s.bike } }; }

/** @param {PlayerState} s @param {World} world */
function toSpawn(s, { spawn, col }) {
  const dx = Math.cos(spawn.heading), dy = Math.sin(spawn.heading), a = Math.atan2(dx, -dy);
  Object.assign(s, { x: spawn.x, y: spawn.y, h: 0, vx: 0, vy: 0, vz: 0, heading: a, speed: 0, ride: false });
  // the bike waits a few steps ahead of the main entrance, to the right of the path
  park(s.bike, spawn.x + dx * 2.6 + dy * 1.3, spawn.y + dy * 2.6 - dx * 1.3, a + 0.5);
  s.bike.h = 0; settle(s.bike, col);
}
/** @param {BikeState} b @param {number} x @param {number} y @param {number} heading */
function park(b, x, y, heading) { Object.assign(b, { x, y, heading, v: 0, steer: 0.22, lean: -PARK_LEAN, throttle: 0, footDown: 0 }); }
// Off the motorbike at once, whatever its speed, and it is left parked where it is: for a game that moves you elsewhere
// (the glass bridge calling your match), which then puts you where it wants.
/** @param {PlayerState} s */
export function dismount(s) { if (!s.ride) return; const b = s.bike; s.ride = false; park(b, b.x, b.y, b.heading); }
// The motorbike left parked at a place, on the ground there, wherever it was before (its rider gets off first).
/** @param {PlayerState} s @param {{ x: number, y: number, a: number }} at a: heading @param {Collision} col */
export function leaveBike(s, at, col) { dismount(s); park(s.bike, at.x, at.y, at.a); s.bike.h = 0; settle(s.bike, col); }
// On the motorbike at a place, standing still, on the ground there.
/** @param {PlayerState} s @param {number} x @param {number} y @param {number} heading @param {Collision} [col] */
export function mount(s, x, y, heading, col) {
  Object.assign(s.bike, { x, y, h: 0, pitch: 0, heading, v: 0, steer: 0, lean: 0, throttle: 0, footDown: 1 });
  if (col) settle(s.bike, col);
  Object.assign(s, { ride: true, x, y, h: s.bike.h, vx: 0, vy: 0, vz: 0, heading, speed: 0 });
}

// forward direction on the map
/** @type {(a: number) => [number, number]} */
const ahead = a => [Math.sin(a), -Math.cos(a)];
// Close enough to get on: standing (not in mid-jump), within a step of the ground the bike stands on.
/** @type {(s: PlayerState) => boolean} */
export const nearBike = s => !s.ride && s.vz === 0 && Math.abs(s.h - s.bike.h) < 0.4 && Math.hypot(s.x - s.bike.x, s.y - s.bike.y) < REACH;

// One step. Returns what happened, if anything.
/** @param {PlayerState} s changed in place @param {number} keys KEY bits @param {number} yaw the camera's turn (walking is relative to it) @param {World} world @returns {StepEvent} */
export function step(s, keys, yaw, world) {
  /** @type {StepEvent} */
  let event = null;
  if (keys & KEY.RESPAWN) { toSpawn(s, world); return 'respawn'; }
  if (keys & KEY.USE) event = useBike(s, world.col);
  if (keys & KEY.CALL) event = callBike(s, world.col) ?? event;
  const f = (keys & KEY.FWD ? 1 : 0) - (keys & KEY.BACK ? 1 : 0), r = (keys & KEY.RIGHT ? 1 : 0) - (keys & KEY.LEFT ? 1 : 0), fast = !!(keys & KEY.RUN);
  if (s.ride) ride(s, f, -r, fast, world.col); else walk(s, f, r, yaw, fast, !!(keys & KEY.JUMP), world.col);
  return event;
}

// E: get on when close enough, get off when riding.
/** @param {PlayerState} s @param {Collision} col @returns {StepEvent} */
function useBike(s, col) {
  const b = s.bike;
  if (!s.ride) {
    if (!nearBike(s)) return null;
    Object.assign(s, { ride: true, x: b.x, y: b.y, h: b.h, vx: 0, vy: 0, vz: 0, heading: b.heading, speed: 0 });
    Object.assign(b, { v: 0, footDown: 1, steer: 0 });
    return 'on';
  }
  if (Math.abs(b.v) > 3) return 'fast';
  const spot = stepOff(b, col);
  if (!spot) return 'blocked';
  Object.assign(s, { ride: false, x: spot[0], y: spot[1], heading: b.heading, speed: 0, vx: 0, vy: 0 });
  park(b, b.x, b.y, b.heading);
  return 'off';
}

// H: the motorbike comes to whoever is standing, wherever it was, and is parked within reach: on their right and facing
// their way if there is room, else the nearest way round that fits. It stays where it was if nothing does.
/** @param {PlayerState} s @param {Collision} col @returns {StepEvent} */
function callBike(s, col) {
  if (s.ride || !onGround(s, col)) return null;
  for (const turn of [0, 1, -1, 2, -2, 3, -3, 4]) for (const d of [0.95, 1.45]) for (const side of [2, -2, 1, -1, 3, -3, 0, 4]) {
    const heading = s.heading + turn * Math.PI / 4, [ux, uy] = ahead(s.heading - side * Math.PI / 4), x = s.x + ux * d, y = s.y + uy * d;
    if (!fits(s, x, y, heading, col)) continue;
    park(s.bike, x, y, heading); s.bike.h = s.h; settle(s.bike, col);
    return 'called';
  }
  return 'noroom';
}
// Whether a motorbike can be parked at x, y for someone standing at s: clear of them and of walls, none of those in
// between, and with both tyres on even ground about as high as theirs.
/** @param {PlayerState} s @param {number} x @param {number} y @param {number} heading @param {Collision} col */
function fits(s, x, y, heading, col) {
  const [dx, dy] = ahead(heading), [kx, ky] = keepOut({ ...s.bike, x, y, heading }, s.x, s.y), [cx, cy] = clear(x, y, dx, dy, s.h, col);
  if (Math.hypot(kx - s.x, ky - s.y) > 1e-6 || Math.hypot(cx - x, cy - y) > 1e-6 || col.blocked(x - dx * REAR, y - dy * REAR, 0.24, s.h)) return false;
  if ([0.25, 0.5, 0.75].some(k => col.blocked(s.x + (x - s.x) * k, s.y + (y - s.y) * k, 0.2, s.h))) return false;
  const [h, pitch] = bikeGround(col, x, y, heading, s.h), rise = -Math.tan(pitch);
  return Math.abs(h - s.h) < 0.35 && Math.abs(rise) <= RAMP && FEEL.every(k => Math.abs(col.floor(x + dx * k, y + dy * k, s.h) - h - rise * k) <= KERB);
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

/** @param {PlayerState} s @param {number} f @param {number} r @param {number} yaw @param {boolean} running @param {boolean} jump @param {Collision} col */
function walk(s, f, r, yaw, running, jump, col) {
  // camera forward on the map (map y = north = -z)
  const fx = -Math.sin(yaw), fy = Math.cos(yaw);
  let mx = fx * f + fy * r, my = fy * f - fx * r;
  const ml = Math.hypot(mx, my), target = ml > 0 ? (running ? RUN : WALK) : 0;
  if (ml > 0) { mx /= ml; my /= ml; }
  const grounded = onGround(s, col), e = !grounded ? E_AIR : target === RUN ? E_RUN : E_GROUND; // a run builds up, a stop is quick
  s.vx = lerp(s.vx, mx * target, e); s.vy = lerp(s.vy, my * target, e);
  const [nx, ny] = col.resolve(...keepOut(s.bike, s.x + s.vx * TICK, s.y + s.vy * TICK), RAD, false, s.h);
  s.speed = lerp(s.speed, Math.hypot(nx - s.x, ny - s.y) / TICK, E_SPEED);
  s.x = nx; s.y = ny;
  if (ml > 0) s.heading += angleTo(s.heading, Math.atan2(mx, -my)) * E_TURN;
  const floor = col.floor(nx, ny, s.h);
  if (grounded && !jump) { s.h = floor; s.vz = 0; return; } // feet stay on the ground up and down steps
  if (grounded) s.vz = JUMP_V;
  s.vz -= GRAV * TICK; s.h = Math.max(floor, s.h + s.vz * TICK);
  if (s.h === floor && s.vz < 0) s.vz = 0;
}
// Someone on foot cannot walk through their parked bike.
/** @param {BikeState} b @param {number} x @param {number} y @returns {[number, number]} */
function keepOut(b, x, y) {
  const [dx, dy] = ahead(b.heading), t = clamp((x - b.x) * dx + (y - b.y) * dy, -REAR - 0.2, NOSE + 0.15);
  const cx = b.x + dx * t, cy = b.y + dy * t, ex = x - cx, ey = y - cy, d = Math.hypot(ex, ey), min = RAD + 0.2;
  return d >= min || d < 1e-5 ? [x, y] : [cx + (ex / d) * min, cy + (ey / d) * min];
}

const E_CRUISE = EASE(0.85), E_SPRINT = EASE(0.6), E_STEER = EASE(6), E_THROTTLE = EASE(7), E_FOOT = EASE(8), E_LEAN = EASE(7);
// go: -1..1 (brake/back .. throttle), turn: -1..1 (right .. left), sprint: boost (Shift)
/** @param {PlayerState} s @param {number} go @param {number} turn @param {boolean} sprint @param {Collision} col */
function ride(s, go, turn, sprint, col) {
  const b = s.bike, dt = TICK;
  if (go > 0) b.v = b.v < 0 ? Math.min(0, b.v + 8 * dt) : lerp(b.v, sprint ? SPRINT : CRUISE, sprint ? E_SPRINT : E_CRUISE);
  else if (go < 0) b.v = b.v > 0 ? Math.max(0, b.v - 10 * dt) : Math.max(BACK, b.v - 1.5 * dt);
  else { b.v *= Math.exp(-dt * 0.35); b.v -= Math.sign(b.v) * Math.min(Math.abs(b.v), 0.6 * dt); } // the engine holds it back
  // the faster you go, the less the bars turn: sideways acceleration stays within the tyres' grip
  const max = Math.min(0.62, Math.atan((BASE * GRIP) / Math.max(0.01, b.v * b.v)));
  b.steer = lerp(b.steer, turn * max, E_STEER);
  const rate = (b.v * Math.tan(b.steer)) / BASE, was = b.heading;
  b.heading += rate * dt;
  const [dx, dy] = ahead(b.heading), wx = b.x + dx * b.v * dt, wy = b.y + dy * b.v * dt;
  const [nx, ny] = keepToGround(b, was, clear(wx, wy, dx, dy, b.h, col), col);
  const along = ((nx - b.x) * dx + (ny - b.y) * dy) / dt;
  if (Math.hypot(nx - wx, ny - wy) > 1e-4 && Math.abs(along) < Math.abs(b.v)) b.v = Math.sign(b.v) * Math.max(0, along * Math.sign(b.v));
  b.x = nx; b.y = ny; settle(b, col);
  b.throttle = lerp(b.throttle, go > 0 && b.v >= 0 ? (sprint ? 1 : 0.55) : 0, E_THROTTLE);
  b.footDown = lerp(b.footDown, Math.abs(b.v) < 0.5 && go <= 0 ? 1 : 0, E_FOOT);
  b.lean = lerp(b.lean, -clamp(Math.atan((b.v * rate) / 9.8), -LEAN_MAX, LEAN_MAX) - b.footDown * 0.13, E_LEAN);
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
  const [dx, dy] = ahead(heading), r = col.floor(x - dx * TYRE_R, y - dy * TYRE_R, at), f = col.floor(x + dx * TYRE_F, y + dy * TYRE_F, at);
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
  const c = col.floor(x, y, at); let gx = 0, gy = 0;
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, ux = Math.cos(a), uy = Math.sin(a), g = col.floor(x + ux * 0.5, y + uy * 0.5, at) - c; gx += ux * g; gy += uy * g; }
  const L = Math.hypot(gx, gy);
  return L > 1e-3 ? [gx / L, gy / L] : null;
}
