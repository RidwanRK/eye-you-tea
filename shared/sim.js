// @ts-check
// The movement rules: walking, jumping and riding the motorbike, in fixed steps of 1/60 s.
// Fixed steps keep the speed the same on slow and fast computers. No drawing code here.
// Map coordinates: x = metres east, y = metres north, h = height, angles are three.js yaw.
import { clamp, lerp, angleTo } from './math.js';

/** @typedef {import('./collision.js').Collision} Collision */
/** @typedef {{ x: number, y: number, heading: number, v: number, steer: number, lean: number, throttle: number, footDown: number }} BikeState */
/** @typedef {{ x: number, y: number, h: number, vx: number, vy: number, vz: number, heading: number, speed: number, ride: boolean, bike: BikeState }} PlayerState */
/** @typedef {{ col: Collision, spawn: { x: number, y: number, heading: number } }} World spawn.heading is a map angle, as in campus.json */
/** @typedef {'on' | 'off' | 'fast' | 'blocked' | 'respawn' | null} StepEvent */

export const TICK = 1 / 60;
// What a player can ask for in one step. USE and RESPAWN are set for a single step per key press.
export const KEY = { FWD: 1, BACK: 2, LEFT: 4, RIGHT: 8, RUN: 16, JUMP: 32, USE: 64, RESPAWN: 128 };

const WALK = 1.45, RUN = 5.0, GRAV = 9.8, JUMP_V = Math.sqrt(2 * GRAV * 0.5);
export const RAD = 0.33; // a person on foot
// The motorbike: wheelbase, lean on its side stand, cruising and boosted speed (m/s), top speed backwards, how close you
// must be to get on, the sideways grip it has in a turn (m/s²), and how far it can lean (rad).
export const BASE = 1.32, PARK_LEAN = 0.1;
export const CRUISE = 9, SPRINT = 18;
const BACK = -1.5, REACH = 1.9, GRIP = 8, LEAN_MAX = 0.7;
// Its outline, for walls and for other riders: a capsule from REAR behind the middle to NOSE ahead of it, BODY wide.
export const REAR = 0.55, NOSE = 0.78, BODY = 0.34;

/** @param {World} world @returns {PlayerState} */
export function newPlayer(world) {
  /** @type {PlayerState} */
  const s = { x: 0, y: 0, h: 0, vx: 0, vy: 0, vz: 0, heading: 0, speed: 0, ride: false, bike: { x: 0, y: 0, heading: 0, v: 0, steer: 0, lean: 0, throttle: 0, footDown: 0 } };
  toSpawn(s, world); return s;
}
/** @param {PlayerState} s @returns {PlayerState} */
export function copyState(s) { return { ...s, bike: { ...s.bike } }; }

/** @param {PlayerState} s @param {World} world */
function toSpawn(s, { spawn }) {
  const dx = Math.cos(spawn.heading), dy = Math.sin(spawn.heading), a = Math.atan2(dx, -dy);
  Object.assign(s, { x: spawn.x, y: spawn.y, h: 0, vx: 0, vy: 0, vz: 0, heading: a, speed: 0, ride: false });
  // the bike waits a few steps ahead of the main entrance, to the right of the path
  park(s.bike, spawn.x + dx * 2.6 + dy * 1.3, spawn.y + dy * 2.6 - dx * 1.3, a + 0.5);
}
/** @param {BikeState} b @param {number} x @param {number} y @param {number} heading */
function park(b, x, y, heading) { Object.assign(b, { x, y, heading, v: 0, steer: 0.22, lean: -PARK_LEAN, throttle: 0, footDown: 0 }); }
// On the motorbike at a place, standing still (the start of a race, or back at the last gate).
/** @param {PlayerState} s @param {number} x @param {number} y @param {number} heading */
export function mount(s, x, y, heading) {
  Object.assign(s, { ride: true, x, y, h: 0, vx: 0, vy: 0, vz: 0, heading, speed: 0 });
  Object.assign(s.bike, { x, y, heading, v: 0, steer: 0, lean: 0, throttle: 0, footDown: 1 });
}

// forward direction on the map
/** @type {(a: number) => [number, number]} */
const ahead = a => [Math.sin(a), -Math.cos(a)];
/** @type {(s: PlayerState) => boolean} */
export const nearBike = s => !s.ride && s.h < 0.02 && Math.hypot(s.x - s.bike.x, s.y - s.bike.y) < REACH;

// One step. Returns what happened, if anything.
/** @param {PlayerState} s changed in place @param {number} keys KEY bits @param {number} yaw the camera's turn (walking is relative to it) @param {World} world @returns {StepEvent} */
export function step(s, keys, yaw, world) {
  /** @type {StepEvent} */
  let event = null;
  if (keys & KEY.RESPAWN) { toSpawn(s, world); return 'respawn'; }
  if (keys & KEY.USE) event = useBike(s, world.col);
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
    Object.assign(s, { ride: true, x: b.x, y: b.y, h: 0, vx: 0, vy: 0, vz: 0, heading: b.heading, speed: 0 });
    Object.assign(b, { v: 0, footDown: 1, steer: 0 });
    return 'on';
  }
  if (Math.abs(b.v) > 3) return 'fast';
  // step off to the left, else the right, else behind: wherever there is room
  const [dx, dy] = ahead(b.heading);
  const spot = [[-dy, dx, 0.7], [dy, -dx, 0.7], [-dx, -dy, 1.5]]
    .find(([ax, ay, d]) => !col.blocked(b.x + ax * d, b.y + ay * d, RAD) && [0.35, 0.7].every(k => !col.blocked(b.x + ax * d * k, b.y + ay * d * k, 0.2)));
  if (!spot) return 'blocked';
  Object.assign(s, { ride: false, x: b.x + spot[0] * spot[2], y: b.y + spot[1] * spot[2], heading: b.heading, speed: 0, vx: 0, vy: 0 });
  park(b, b.x, b.y, b.heading);
  return 'off';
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
  const rate = (b.v * Math.tan(b.steer)) / BASE;
  b.heading += rate * dt;
  const [dx, dy] = ahead(b.heading), wx = b.x + dx * b.v * dt, wy = b.y + dy * b.v * dt;
  const [nx, ny] = clear(wx, wy, dx, dy, col);
  const along = ((nx - b.x) * dx + (ny - b.y) * dy) / dt;
  if (Math.hypot(nx - wx, ny - wy) > 1e-4 && Math.abs(along) < Math.abs(b.v)) b.v = Math.sign(b.v) * Math.max(0, along * Math.sign(b.v));
  b.x = nx; b.y = ny;
  b.throttle = lerp(b.throttle, go > 0 && b.v >= 0 ? (sprint ? 1 : 0.55) : 0, E_THROTTLE);
  b.footDown = lerp(b.footDown, Math.abs(b.v) < 0.5 && go <= 0 ? 1 : 0, E_FOOT);
  b.lean = lerp(b.lean, -clamp(Math.atan((b.v * rate) / 9.8), -LEAN_MAX, LEAN_MAX) - b.footDown * 0.13, E_LEAN);
  s.x = b.x; s.y = b.y; s.h = 0; s.heading = b.heading; s.speed = Math.abs(b.v);
}
// Where a motorbike centred at x, y and pointing along dx, dy can be: the rider and the front wheel kept out of walls.
/** @param {number} x @param {number} y @param {number} dx @param {number} dy @param {Collision} col @returns {[number, number]} */
function clear(x, y, dx, dy, col) {
  let [nx, ny] = col.resolve(x, y, 0.38, true);
  const [fx, fy] = col.resolve(nx + dx * NOSE, ny + dy * NOSE, 0.24, true);
  [nx, ny] = col.resolve(fx - dx * NOSE, fy - dy * NOSE, 0.38, true);
  return [nx, ny];
}

// Riders bump each other: each motorbike is a capsule (REAR to NOSE along its heading, BODY wide). Two that overlap are
// pushed apart, half each, and whoever was riding into the other loses the part of their speed that went into it.
// Run after every rider has taken their step, always in the same order (the race server sorts them by id).
/** @param {PlayerState[]} riders changed in place @param {Collision} col */
export function collidePlayers(riders, col) {
  for (let i = 0; i < riders.length; i++) for (let j = i + 1; j < riders.length; j++) {
    const A = riders[i], B = riders[j];
    if (!A.ride || !B.ride || Math.abs(A.x - B.x) > 3 || Math.abs(A.y - B.y) > 3) continue;
    const [p, q] = closest(A.bike, B.bike), d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d >= BODY * 2) continue;
    // apart along the line between the closest points; if those meet, between the middles; if those meet too, east
    const [nx, ny] = d > 1e-6 ? [q[0] - p[0], q[1] - p[1]] : Math.hypot(B.x - A.x, B.y - A.y) > 1e-6 ? [B.x - A.x, B.y - A.y] : [1, 0];
    const n = Math.hypot(nx, ny), ux = nx / n, uy = ny / n, push = (BODY * 2 - d) / 2;
    for (const [r, k] of /** @type {[PlayerState, number][]} */ ([[A, -1], [B, 1]])) {
      const b = r.bike, [hx, hy] = ahead(b.heading), into = (hx * ux + hy * uy) * -k * Math.sign(b.v); // > 0: riding at the other
      if (into > 0) b.v *= 1 - 0.6 * Math.min(1, into);
      [b.x, b.y] = clear(b.x + ux * push * k, b.y + uy * push * k, hx, hy, col);
      r.x = b.x; r.y = b.y; r.speed = Math.abs(b.v);
    }
  }
}
// The closest points of two motorbikes' centre lines.
/** @param {BikeState} a @param {BikeState} b @returns {[[number, number], [number, number]]} */
function closest(a, b) {
  const [ax, ay] = ahead(a.heading), [bx, by] = ahead(b.heading), L = REAR + NOSE;
  const p0 = [a.x - ax * REAR, a.y - ay * REAR], q0 = [b.x - bx * REAR, b.y - by * REAR];
  const u = [ax * L, ay * L], v = [bx * L, by * L], w = [p0[0] - q0[0], p0[1] - q0[1]];
  const A = L * L, B = u[0] * v[0] + u[1] * v[1], C = L * L, D = u[0] * w[0] + u[1] * w[1], E = v[0] * w[0] + v[1] * w[1], den = A * C - B * B;
  let s = den > 1e-9 ? clamp((B * E - C * D) / den, 0, 1) : 0, t = (B * s + E) / C;
  if (t < 0) { t = 0; s = clamp(-D / A, 0, 1); } else if (t > 1) { t = 1; s = clamp((B - D) / A, 0, 1); }
  return [[p0[0] + u[0] * s, p0[1] + u[1] * s], [q0[0] + v[0] * t, q0[1] + v[1] * t]];
}
