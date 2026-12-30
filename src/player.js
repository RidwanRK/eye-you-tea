// Your own player: turns keys and mouse into steps of the shared simulation (sim.js), draws the result
// smoothly between steps, and moves the camera. WASD relative to the camera, Shift to run, Space to jump, twice to climb,
// E for the motorbike or the bicycle, mouse orbit with pointer lock (drag-to-look fallback), wall-aware camera at a fixed distance.
import * as THREE from 'three';
import { clamp, lerp, angleTo } from '../shared/math.js';
import { settings } from './settings.js';
import { perform, ledge, CLIMB } from './emotes.js';
import { Mount } from './mount.js';
import { HARD } from '../shared/fight.js';
import { TICK, KEY, PARK_LEAN, step, newPlayer, copyState, nearBike, RAD, REAR, NOSE, BODY } from '../shared/sim.js';

const HELD = [[KEY.FWD, 'KeyW', 'ArrowUp'], [KEY.BACK, 'KeyS', 'ArrowDown'], [KEY.LEFT, 'KeyA', 'ArrowLeft'], [KEY.RIGHT, 'KeyD', 'ArrowRight'], [KEY.RUN, 'ShiftLeft', 'ShiftRight'], [KEY.JUMP, 'Space', 'Space']];

const BUSY = KEY.FWD | KEY.BACK | KEY.LEFT | KEY.RIGHT | KEY.RUN | KEY.JUMP | KEY.USE | KEY.CLIMB; // keys that wait while I get on the motorbike or off it
const EYE = 1.55, SEAT_EYE = 1.2, LOW_EYE = 0.95; // m: what the camera turns round, standing, on a seat and on the ground
const CALM = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; // the camera stays level
const DOUBLE = 350; // ms between two presses of Space that count as one double press

export class Player {
  constructor(camera, world, character, dom, bikes) {
    this.camera = camera; this.world = world; this.col = world.col; this.char = character; this.dom = dom; this.bikes = bikes; // bikes: { motorbike, cycle }, as drawn
    this.char.root.rotation.order = 'YXZ';
    this.sim = newPlayer(world); this.prev = copyState(this.sim); this.acc = 0;
    this.onBump = null; this.shake = 0; // (how hard, 0 .. 1): over a speed bump; how much of it the camera feels, m
    this.onCrash = null; this.lost = 0; this.struck = null; // ({ v, id, dx, dy }): a hard collision (src/fights.js); the speed a wall is taking away, m/s; what to tell of after this frame
    this.press = 0; this.tapped = -1e9; this.onEvent = null;
    this.crowd = null; // () -> the other explorers near by, to bump into (main.js)
    this.mask = 0; // keys a mini-game takes away (shared/sim.js KEY bits): on the glass bridge, all but walking
    this.bound = null; // (sim) -> keeps me on a mini-game's floor, after every step
    this.mount = null; this.leant = 0; this.seatOf = null; // getting on or off (src/mount.js); how far the motorbike leant then; whose back I am on
    this.riding = false; this.carried = false; this.grab = null; // grab: takes the mouse instead of the camera (src/emote-wheel.js)
    this.emote = 0; this.low = false; this.eyeH = EYE; // the emote being done, whether it is on the ground; the height the camera looks at
    this.lookIdle = 9; this.eye = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0.2; this.dist = this.zoom = this.camDist = 3.3; // dist: how far back the camera stays, zoom: eased towards it (further on a motorbike), camDist: after walls
    this.keys = new Set(); this.enabled = false; this.dragLook = false; this.dragging = false; this.typing = false; // typing: the chat box is open
    addEventListener('keydown', e => { if (this.typing) return; if (this.enabled && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); this.keys.add(e.code); });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('mousemove', e => {
      if (!this.enabled) return;
      if (this.grab) { this.grab(e.movementX, e.movementY); return; }
      if (document.pointerLockElement === dom || (this.dragLook && this.dragging)) this.look(e.movementX, e.movementY);
    });
    dom.addEventListener('mousedown', () => { this.dragging = true; });
    addEventListener('mouseup', () => { this.dragging = false; });
    this.faceSpawn(); this.show(0);
  }
  look(dx, dy) {
    const k = 0.0024 * settings.sens;
    this.lookIdle = 0;
    this.yaw -= dx * k;
    this.pitch = clamp(this.pitch + dy * k * (settings.invertY ? -1 : 1), -0.35, 1.15);
  }
  // The one I am on, or was on last, and those standing about.
  get bike() { return this.bikes[this.sim.bike.kind]; }
  get parked() { return Object.values(this.bikes).filter(b => !b.ridden); }
  /** the state (shared/sim.js) of the one E would get me on, or null */
  get nearBike() { return nearBike(this.sim); }
  use() { this.press |= KEY.USE; }
  // Space pressed: the second of two quick ones climbs the low wall ahead (the first is a jump, as always).
  space() { const now = performance.now(); if (now - this.tapped < DOUBLE) { this.press |= KEY.CLIMB; this.tapped = -1e9; } else this.tapped = now; }
  respawn() { this.press |= KEY.RESPAWN; }
  faceSpawn() { this.yaw = this.sim.heading + Math.PI; this.eye.set(0, 0, 0); this.prev = copyState(this.sim); this.camDist = this.zoom; }

  held() { let k = 0; if (this.enabled && !this.typing) for (const [bit, a, b] of HELD) if (this.keys.has(a) || this.keys.has(b)) k |= bit; return k; }

  update(dt) {
    this.acc = Math.min(this.acc + dt, 0.25);
    while (this.acc >= TICK) {
      this.acc -= TICK;
      const keys = (this.held() | this.press) & ~this.mask & ~(this.mount?.busy ? BUSY : 0); this.press = 0;
      const { ride, bike: { v } } = this.prev = copyState(this.sim);
      this.happened(step(this.sim, keys, this.yaw, this.world));
      this.stopped(ride && this.sim.ride ? Math.abs(v) - Math.abs(this.sim.bike.v) : 0);
      if (this.crowd) this.makeRoom(this.crowd());
      this.bound?.(this.sim);
    }
    const h0 = this.heading;
    this.show(dt);
    if (this.riding) this.turnWith(h0, this.bike.v, dt);
    this.updateCamera(dt);
    if (this.struck) { const c = this.struck; this.struck = null; this.onCrash?.(c); }
  }
  // How much slower the motorbike is than a step ago: far more than its brakes can do is a wall, and it may take a few steps.
  stopped(by) {
    if (by > 1.5) { this.lost += by; return; }
    if (this.lost >= HARD) this.struck ??= { v: this.lost };
    this.lost = 0;
  }
  // the camera turns with the bike, and drifts back behind it once the mouse is left alone
  turnWith(h0, v, dt) {
    this.lookIdle += dt; this.yaw += angleTo(h0, this.heading);
    if (this.lookIdle > 1 && v > 0.5) this.yaw += angleTo(this.yaw, this.heading + Math.PI) * (1 - Math.exp(-dt * 1.8));
  }

  // On the back of someone else's motorbike B, as it is drawn this frame, instead of update() (src/modes/pillion.js).
  carry(B, dt) {
    const h0 = this.carried ? this.heading : B.heading;
    if (!this.carried) { this.carried = true; this.eye.set(this.x - B.x, this.y - B.y, 0); this.mount = Mount.start(this.char, B, { x: this.x, y: this.y, h: this.h, a: this.heading }, true, true); }
    this.seatOf = B;
    this.moveTo(B.x, B.y, B.h, B.heading, Math.abs(B.v));
    if (!this.mounting(dt, true)) { this.char.root.position.copy(B.group.position); this.char.root.rotation.copy(B.group.rotation); this.char.pillion(dt, B); }
    this.felt(B); this.turnWith(h0, B.v, dt); this.updateCamera(dt);
  }
  // On a seat (Collision.seats) with my feet at height h, instead of update() (src/modes/sitting.js).
  sitOn(seat, h, dt) {
    if (this.x !== seat.x || this.y !== seat.y) this.eye.set(this.x - seat.x, this.y - seat.y, 0);
    this.mount = null;
    this.moveTo(seat.x, seat.y, h, seat.a, 0); this.seated = true;
    this.char.root.position.set(seat.x, h, -seat.y); this.char.root.rotation.set(0, seat.a, 0);
    this.char.update(dt, 0, false); perform(this.char, dt, this.emote, seat.top - h);
    this.updateCamera(dt);
  }
  // Walking up to a cat and petting it, instead of update() (src/modes/petting.js); line: the cat's back, for the hand.
  pet(x, y, h, heading, speed, line, dt) {
    this.mount = null;
    this.moveTo(x, y, h, heading, speed);
    this.char.root.position.set(x, h, -y); this.char.root.rotation.set(0, heading, 0);
    this.char.update(dt, speed, false); perform(this.char, dt, this.emote, null, line);
    this.updateCamera(dt);
  }
  // And off either, on foot at a place.
  setDown(x, y, h) {
    this.mount = this.carried && this.seatOf ? Mount.start(this.char, this.seatOf, { x, y, h, a: this.sim.heading }, false, true) : null;
    this.carried = this.seated = false; this.eye.set(this.x - x, this.y - y, 0); this.press = 0;
    this.moveTo(x, y, h, this.sim.heading, 0);
    if (!this.mount) this.char.standUp();
    this.show(0);
  }
  // Getting on (or off), if I am: poses me, and returns whether it did.
  mounting(dt, on) {
    if (this.mount && (this.mount.on !== on || !this.mount.step(dt, on ? null : { x: this.x, y: this.y, h: this.h }, this.held() & BUSY ? 1.25 : 1))) { this.mount = null; if (!on) this.char.standUp(); }
    return !!this.mount;
  }
  moveTo(x, y, h, heading, speed) {
    Object.assign(this.sim, { climb: null, x, y, h, vx: 0, vy: 0, vz: 0, heading, speed }); this.prev = copyState(this.sim); this.acc = 0;
    this.x = x; this.y = y; this.h = h; this.heading = heading; this.speed = speed;
  }
  happened(e) {
    if (!e) return;
    if (e === 'respawn') { this.faceSpawn(); this.mount = null; }
    if (e === 'on') this.mount = Mount.start(this.char, this.bike, { x: this.prev.x, y: this.prev.y, h: this.prev.h, a: this.prev.heading }, true);
    if (e === 'off') { this.leant = this.bike.lean; this.mount = Mount.start(this.char, this.bike, { x: this.sim.x, y: this.sim.y, h: this.sim.h, a: this.sim.heading }, false); }
    if (e === 'on' || e === 'off') { this.eye.set(this.prev.x - this.sim.x, this.prev.y - this.sim.y, 0); this.prev = copyState(this.sim); } // the camera glides over
    this.onEvent?.(e);
  }
  // position between the last two steps
  pose() {
    const p = this.prev, s = this.sim, t = this.acc / TICK;
    return { x: lerp(p.x, s.x, t), y: lerp(p.y, s.y, t), h: lerp(p.h, s.h, t), a: p.heading + angleTo(p.heading, s.heading) * t, v: lerp(p.speed, s.speed, t) };
  }

  // Out of the way of other explorers. They move on their own computers, so only I can give way: I am pushed clear of
  // each, a person a circle and a motorbike a capsule, and lose the speed that
  // went into them.
  makeRoom(list) {
    if (this.sim.climb) return;
    const s = this.sim, me = shape(s.x, s.y, s.heading, s.ride);
    for (const q of list) {
      if (Math.abs(q.x - s.x) > 4 || Math.abs(q.y - s.y) > 4) continue;
      const o = shape(q.x, q.y, q.a, q.ride), [p, c] = closest(me, o), d = Math.hypot(p[0] - c[0], p[1] - c[1]), min = me.r + o.r;
      if (d >= min) continue;
      const ux = d > 1e-6 ? (p[0] - c[0]) / d : 1, uy = d > 1e-6 ? (p[1] - c[1]) / d : 0, push = min - d;
      const [mx, my] = speedOf(s.ride, s.heading, s.bike.v, s.vx, s.vy), [ox, oy] = speedOf(true, q.a, q.v, 0, 0), v = (ox - mx) * ux + (oy - my) * uy; // how fast we come together
      if ((s.ride || q.ride) && v >= HARD) this.struck ??= { v, id: q.id, dx: ux, dy: uy };
      let [nx, ny] = this.col.resolve(s.x + ux * push, s.y + uy * push, s.ride ? 0.38 : RAD, s.ride, s.h);
      if (s.ride) {
        const into = -(Math.sin(s.bike.heading) * ux - Math.cos(s.bike.heading) * uy) * Math.sign(s.bike.v);
        if (into > 0) s.bike.v *= 1 - 0.6 * Math.min(1, into);
        s.bike.x = nx; s.bike.y = ny;
      } else { const into = -(s.vx * ux + s.vy * uy); if (into > 0) { s.vx += ux * into; s.vy += uy * into; } }
      s.x = nx; s.y = ny; me.ax += nx - me.x; me.ay += ny - me.y; me.bx += nx - me.x; me.by += ny - me.y; me.x = nx; me.y = ny;
    }
  }

  // put the student and the bike where the simulation says
  show(dt) {
    const q = this.pose(), s = this.sim, B = this.bike, root = this.char.root;
    this.x = q.x; this.y = q.y; this.h = q.h; this.heading = q.a; this.speed = q.v;
    const O = this.bikes[s.other.kind], o = s.other; O.ridden = false; O.fold = O.sag = undefined; // the other one, where it was left
    for (const k of ['x', 'y', 'h', 'pitch', 'heading', 'v', 'steer', 'lean', 'throttle', 'footDown']) O[k] = o[k];
    O.sync();
    B.ridden = s.ride; for (const k of ['v', 'steer', 'lean', 'throttle', 'footDown', 'pitch']) B[k] = s.bike[k];
    if (s.ride) {
      B.x = this.x; B.y = this.y; B.h = this.h; B.heading = this.heading; B.roll(dt); B.fold = B.sag = undefined; if (this.mount?.on) this.mount.tilt(-PARK_LEAN, B.lean); B.sync(); this.felt(B);
      if (!this.mounting(dt, true)) { root.position.copy(B.group.position); root.rotation.copy(B.group.rotation); this.char.ride(dt, B); }
    } else {
      B.x = s.bike.x; B.y = s.bike.y; B.h = s.bike.h; B.heading = s.bike.heading;
      B.fold = B.sag = undefined; if (this.mount && !this.mount.on && !this.mount.back) this.mount.tilt(s.bike.lean, this.leant);
      B.sync(); this.mounting(dt, false);
      if (this.riding && !this.mount) this.char.standUp();
      if (!this.mount) {
        root.position.set(this.x, this.h, -this.y); root.rotation.set(0, this.heading, 0);
        this.char.gaze = [angleTo(this.heading, this.yaw + Math.PI) * 0.8, (this.pitch - 0.2) * 0.6]; // towards what the camera shows
        this.char.update(dt, this.speed, this.h > this.col.floor(this.x, this.y, this.h) + 0.05);
        if (s.climb) perform(this.char, dt, CLIMB, null, ledge(this.col, this.x, this.y, this.h, this.heading)); else perform(this.char, dt, this.emote);
      }
    }
    this.riding = s.ride;
  }
  // What the motorbike I am on makes of the road.
  felt(B) { this.shake = CALM ? 0 : B.lift * 0.5; if (B.hit > 0.15) this.onBump?.(B.hit); B.hit = 0; }
  updateCamera(dt) {
    if (!this.riding && !this.carried) this.shake = 0;
    this.eye.multiplyScalar(Math.exp(-dt * (this.mount ? 5 : 7))); // glide, not jump, when getting on or off
    const hx = this.x + this.eye.x, hy = this.y + this.eye.y, hh = this.h + this.shake + (this.eyeH = lerp(this.eyeH, this.seated ? SEAT_EYE : this.low ? LOW_EYE : EYE, 1 - Math.exp(-dt * 6)));
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const dx = Math.sin(this.yaw) * cp, dz = Math.cos(this.yaw) * cp; // offset in three.js space
    this.zoom = lerp(this.zoom, this.dist + (this.riding || this.carried ? 0.9 : 0), 1 - Math.exp(-dt * 8)); // a little further back to fit the bike
    const want = this.zoom;
    const cx = hx + dx * want, cy = hy - dz * want, ch = hh + sp * want;
    const clear = this.col.cameraClear(hx, hy, hh, cx, cy, ch);
    const d = Math.max(0.6, clear * want - (clear < 1 ? 0.35 : 0));
    this.camDist = d < this.camDist ? d : lerp(this.camDist, d, 1 - Math.exp(-dt * 4));
    const D = this.camDist;
    this.camera.position.set(hx + dx * D, Math.max(0.35 + this.col.ground(hx + dx * D, hy - dz * D, this.h)[0], hh + sp * D), -(hy) + dz * D);
    this.camera.lookAt(hx, hh - 0.1, -hy);
  }
}

// A person (a point) or a motorbike (its centre line, REAR behind to NOSE ahead), with how far round it is solid.
function shape(x, y, heading, ride) {
  if (!ride) return { x, y, ax: x, ay: y, bx: x, by: y, r: RAD };
  const fx = Math.sin(heading), fy = -Math.cos(heading);
  return { x, y, ax: x - fx * REAR, ay: y - fy * REAR, bx: x + fx * NOSE, by: y + fy * NOSE, r: BODY };
}
const speedOf = (ride, a, v, vx, vy) => (ride ? [Math.sin(a) * v, -Math.cos(a) * v] : [vx, vy]);
// The closest points of two segments (either may be a point).
function closest(m, o) {
  const ux = m.bx - m.ax, uy = m.by - m.ay, vx = o.bx - o.ax, vy = o.by - o.ay, wx = m.ax - o.ax, wy = m.ay - o.ay;
  const A = ux * ux + uy * uy, B = ux * vx + uy * vy, C = vx * vx + vy * vy, D = ux * wx + uy * wy, E = vx * wx + vy * wy, den = A * C - B * B;
  let s = A > 1e-9 && den > 1e-9 ? clamp((B * E - C * D) / den, 0, 1) : 0, t = C > 1e-9 ? (B * s + E) / C : 0;
  if (t < 0) { t = 0; s = A > 1e-9 ? clamp(-D / A, 0, 1) : 0; } else if (t > 1) { t = 1; s = A > 1e-9 ? clamp((B - D) / A, 0, 1) : 0; }
  return [[m.ax + ux * s, m.ay + uy * s], [o.ax + vx * t, o.ay + vy * t]];
}
