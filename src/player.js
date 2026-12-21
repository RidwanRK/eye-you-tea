// Third-person controller: WASD relative to the camera, Shift to run, Space to jump,
// mouse orbit with pointer lock (drag-to-look fallback), scroll zoom, wall-aware camera.
// On the bike, W/S pedal and brake, A/D steer, and the camera swings in behind.
import * as THREE from 'three';
import { clamp, lerp } from './util.js';
import { settings } from './settings.js';

const WALK = 1.45, RUN = 5.0, RAD = 0.33, GRAV = 9.8, JUMP_V = Math.sqrt(2 * GRAV * 0.5);

// shortest signed turn from angle a to angle b
const angleTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export class Player {
  constructor(camera, col, character, dom, bike) {
    this.camera = camera; this.col = col; this.char = character; this.dom = dom;
    this.bike = bike; this.riding = false; this.lookIdle = 9; this.eye = new THREE.Vector3(); this.char.root.rotation.order = 'YXZ';
    this.x = 0; this.y = 0; this.h = 0; this.vy = 0; this.heading = 0; this.speed = 0;
    this.yaw = 0; this.pitch = 0.32; this.dist = 4.6; this.camDist = 4.6;
    this.keys = new Set(); this.enabled = false; this.dragLook = false; this.dragging = false;
    this.vel = new THREE.Vector2();
    addEventListener('keydown', e => { if (this.enabled && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); this.keys.add(e.code); });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('mousemove', e => {
      if (!this.enabled) return;
      if (document.pointerLockElement === dom || (this.dragLook && this.dragging)) this.look(e.movementX, e.movementY);
    });
    dom.addEventListener('mousedown', () => { this.dragging = true; });
    addEventListener('mouseup', () => { this.dragging = false; });
    dom.addEventListener('wheel', e => { if (!this.enabled) return; this.dist = clamp(this.dist + Math.sign(e.deltaY) * 0.5, 2, 8); e.preventDefault(); }, { passive: false });
  }
  look(dx, dy) {
    const k = 0.0024 * settings.sens;
    this.lookIdle = 0;
    this.yaw -= dx * k;
    this.pitch = clamp(this.pitch + dy * k * (settings.invertY ? -1 : 1), -0.35, 1.15);
  }
  place(x, y, heading) {
    if (this.riding) { this.riding = false; this.bike.park(this.bike.x, this.bike.y, this.bike.heading); this.char.standUp(); }
    this.eye.set(0, 0, 0);
    this.x = x; this.y = y; this.h = 0; this.vy = 0; this.heading = heading; this.yaw = heading + Math.PI; this.speed = 0; this.vel.set(0, 0);
  }
  get nearBike() { return !this.riding && this.h < 0.02 && Math.hypot(this.x - this.bike.x, this.y - this.bike.y) < 1.7; }
  // E: get on when close enough, get off when riding. Returns what happened.
  toggleBike() {
    if (this.riding) {
      if (Math.abs(this.bike.v) > 3) return 'fast';
      return this.getOff() ? 'off' : 'blocked';
    }
    if (!this.nearBike) return null;
    const b = this.bike;
    this.eye.set(this.x - b.x, this.y - b.y, 0);
    this.riding = b.ridden = true; b.v = 0; b.footDown = 1; b.steer = 0;
    this.x = b.x; this.y = b.y; this.h = 0; this.vy = 0; this.vel.set(0, 0);
    return 'on';
  }
  getOff() {
    const b = this.bike, [dx, dy] = b.dir();
    // step off to the left, else the right, else behind: wherever there is room
    const spot = [[-dy, dx, 0.62], [dy, -dx, 0.62], [-dx, -dy, 1.25]]
      .find(([ax, ay, d]) => !this.col.blocked(b.x + ax * d, b.y + ay * d, RAD) && [0.35, 0.7].every(k => !this.col.blocked(b.x + ax * d * k, b.y + ay * d * k, 0.2)));
    if (!spot) return false;
    const ox = spot[0] * spot[2], oy = spot[1] * spot[2];
    this.eye.set(-ox, -oy, 0); this.x = b.x + ox; this.y = b.y + oy; this.heading = b.heading; this.speed = 0; this.vel.set(0, 0);
    this.riding = false; b.park(b.x, b.y, b.heading); this.char.standUp();
    return true;
  }
  rideUpdate(dt, go, turn, sprint) {
    const b = this.bike, h0 = b.heading;
    b.drive(dt, go, turn, sprint, this.col);
    this.x = b.x; this.y = b.y; this.h = 0; this.heading = b.heading; this.speed = Math.abs(b.v);
    // the camera turns with the bike, and drifts back behind it once the mouse is left alone
    this.lookIdle += dt; this.yaw += b.heading - h0;
    if (this.lookIdle > 1 && b.v > 0.5) this.yaw += angleTo(this.yaw, b.heading + Math.PI) * (1 - Math.exp(-dt * 1.8));
    this.char.root.position.copy(b.group.position); this.char.root.rotation.copy(b.group.rotation);
    this.char.ride(dt, b);
    this.updateCamera(dt);
  }
  update(dt) {
    const k = this.keys;
    let f = 0, r = 0;
    if (this.enabled) {
      if (k.has('KeyW') || k.has('ArrowUp')) f += 1;
      if (k.has('KeyS') || k.has('ArrowDown')) f -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) r += 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) r -= 1;
    }
    const running = k.has('ShiftLeft') || k.has('ShiftRight');
    if (this.riding) return this.rideUpdate(dt, f, -r, running);
    // camera forward on the map (map y = north = -z)
    const fx = -Math.sin(this.yaw), fy = Math.cos(this.yaw);
    const rx = fy, ry = -fx;
    let mx = fx * f + rx * r, my = fy * f + ry * r;
    const ml = Math.hypot(mx, my);
    const target = ml > 0 ? (running ? RUN : WALK) : 0;
    if (ml > 0) { mx /= ml; my /= ml; }
    const grounded = this.h <= 0.0001;
    const accel = grounded ? 10 : 2.5;
    this.vel.x = lerp(this.vel.x, mx * target, 1 - Math.exp(-accel * dt));
    this.vel.y = lerp(this.vel.y, my * target, 1 - Math.exp(-accel * dt));
    let nx = this.x + this.vel.x * dt, ny = this.y + this.vel.y * dt;
    [nx, ny] = this.col.resolve(...this.bike.keepOut(nx, ny, RAD), RAD);
    const moved = Math.hypot(nx - this.x, ny - this.y);
    this.speed = lerp(this.speed, dt > 0 ? moved / dt : 0, 1 - Math.exp(-dt * 12));
    this.x = nx; this.y = ny;
    if (ml > 0) {
      const want = Math.atan2(mx, -my); // three.js yaw for a model facing +z
      this.heading += angleTo(this.heading, want) * (1 - Math.exp(-dt * 10));
    }
    // jump
    if (this.enabled && grounded && k.has('Space')) this.vy = JUMP_V;
    this.vy -= GRAV * dt; this.h = Math.max(0, this.h + this.vy * dt);
    if (this.h === 0 && this.vy < 0) this.vy = 0;

    const root = this.char.root;
    root.position.set(this.x, this.h, -this.y);
    root.rotation.set(0, this.heading, 0);
    this.char.update(dt, this.speed, this.h > 0.02);
    this.updateCamera(dt);
  }
  updateCamera(dt) {
    this.eye.multiplyScalar(Math.exp(-dt * 7)); // glide, not jump, when getting on or off
    const hx = this.x + this.eye.x, hy = this.y + this.eye.y, hh = this.h + 1.55;
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const dx = Math.sin(this.yaw) * cp, dz = Math.cos(this.yaw) * cp; // offset in three.js space
    const want = this.dist;
    const cx = hx + dx * want, cy = hy - dz * want, ch = hh + sp * want;
    const clear = this.col.cameraClear(hx, hy, hh, cx, cy, ch);
    const d = Math.max(0.6, clear * want - (clear < 1 ? 0.35 : 0));
    this.camDist = d < this.camDist ? d : lerp(this.camDist, d, 1 - Math.exp(-dt * 4));
    const D = this.camDist;
    this.camera.position.set(hx + dx * D, Math.max(0.35, hh + sp * D), -(hy) + dz * D);
    this.camera.lookAt(hx, hh + 0.1, -hy);
  }
}
