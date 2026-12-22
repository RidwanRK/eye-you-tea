// Your own player: turns keys and mouse into steps of the shared simulation (sim.js), draws the result
// smoothly between steps, and moves the camera. WASD relative to the camera, Shift to run, Space to jump,
// E for the bike, mouse orbit with pointer lock (drag-to-look fallback), scroll zoom, wall-aware camera.
import * as THREE from 'three';
import { clamp, lerp, angleTo } from '../shared/math.js';
import { settings } from './settings.js';
import { TICK, KEY, step, newPlayer, copyState, nearBike } from '../shared/sim.js';

const HELD = [[KEY.FWD, 'KeyW', 'ArrowUp'], [KEY.BACK, 'KeyS', 'ArrowDown'], [KEY.LEFT, 'KeyA', 'ArrowLeft'], [KEY.RIGHT, 'KeyD', 'ArrowRight'], [KEY.RUN, 'ShiftLeft', 'ShiftRight'], [KEY.JUMP, 'Space', 'Space']];

export class Player {
  constructor(camera, world, character, dom, bike) {
    this.camera = camera; this.world = world; this.col = world.col; this.char = character; this.dom = dom; this.bike = bike;
    this.char.root.rotation.order = 'YXZ';
    this.sim = newPlayer(world); this.prev = copyState(this.sim); this.acc = 0;
    this.press = 0; this.onEvent = null;
    this.riding = false; this.lookIdle = 9; this.eye = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0.2; this.dist = this.zoom = this.camDist = 3.3; // dist: what the wheel asks for, zoom: eased towards it, camDist: after walls
    this.keys = new Set(); this.enabled = false; this.dragLook = false; this.dragging = false;
    addEventListener('keydown', e => { if (this.enabled && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); this.keys.add(e.code); });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('mousemove', e => {
      if (!this.enabled) return;
      if (document.pointerLockElement === dom || (this.dragLook && this.dragging)) this.look(e.movementX, e.movementY);
    });
    dom.addEventListener('mousedown', () => { this.dragging = true; });
    addEventListener('mouseup', () => { this.dragging = false; });
    dom.addEventListener('wheel', e => { if (!this.enabled) return; this.dist = clamp(this.dist * (e.deltaY > 0 ? 1.13 : 1 / 1.13), 1.6, 8); e.preventDefault(); }, { passive: false });
    this.faceSpawn(); this.show(0);
  }
  look(dx, dy) {
    const k = 0.0024 * settings.sens;
    this.lookIdle = 0;
    this.yaw -= dx * k;
    this.pitch = clamp(this.pitch + dy * k * (settings.invertY ? -1 : 1), -0.35, 1.15);
  }
  get nearBike() { return nearBike(this.sim); }
  use() { this.press |= KEY.USE; }
  respawn() { this.press |= KEY.RESPAWN; }
  faceSpawn() { this.yaw = this.sim.heading + Math.PI; this.eye.set(0, 0, 0); this.prev = copyState(this.sim); this.camDist = this.zoom; }

  held() { let k = 0; if (this.enabled) for (const [bit, a, b] of HELD) if (this.keys.has(a) || this.keys.has(b)) k |= bit; return k; }

  update(dt) {
    this.acc = Math.min(this.acc + dt, 0.25);
    while (this.acc >= TICK) {
      this.acc -= TICK;
      const keys = this.held() | this.press; this.press = 0;
      this.prev = copyState(this.sim);
      this.happened(step(this.sim, keys, this.yaw, this.world));
    }
    const h0 = this.heading;
    this.show(dt);
    if (this.riding) {
      // the camera turns with the bike, and drifts back behind it once the mouse is left alone
      this.lookIdle += dt; this.yaw += angleTo(h0, this.heading);
      if (this.lookIdle > 1 && this.bike.v > 0.5) this.yaw += angleTo(this.yaw, this.heading + Math.PI) * (1 - Math.exp(-dt * 1.8));
    }
    this.updateCamera(dt);
  }
  happened(e) {
    if (!e) return;
    if (e === 'respawn') this.faceSpawn();
    if (e === 'on' || e === 'off') { this.eye.set(this.prev.x - this.sim.x, this.prev.y - this.sim.y, 0); this.prev = copyState(this.sim); } // the camera glides over
    this.onEvent?.(e);
  }
  // position between the last two steps
  pose() {
    const p = this.prev, s = this.sim, t = this.acc / TICK;
    return { x: lerp(p.x, s.x, t), y: lerp(p.y, s.y, t), h: lerp(p.h, s.h, t), a: p.heading + angleTo(p.heading, s.heading) * t, v: lerp(p.speed, s.speed, t) };
  }
  // put the student and the bike where the simulation says
  show(dt) {
    const q = this.pose(), s = this.sim, B = this.bike, root = this.char.root;
    this.x = q.x; this.y = q.y; this.h = q.h; this.heading = q.a; this.speed = q.v;
    B.ridden = s.ride; for (const k of ['v', 'steer', 'lean', 'pedalling', 'footDown']) B[k] = s.bike[k];
    if (s.ride) {
      B.x = this.x; B.y = this.y; B.heading = this.heading; B.roll(dt); B.sync();
      root.position.copy(B.group.position); root.rotation.copy(B.group.rotation); this.char.ride(dt, B);
    } else {
      B.x = s.bike.x; B.y = s.bike.y; B.heading = s.bike.heading; B.sync();
      if (this.riding) this.char.standUp();
      root.position.set(this.x, this.h, -this.y); root.rotation.set(0, this.heading, 0); this.char.update(dt, this.speed, this.h > this.col.floor(this.x, this.y, this.h) + 0.05);
    }
    this.riding = s.ride;
  }
  updateCamera(dt) {
    this.eye.multiplyScalar(Math.exp(-dt * 7)); // glide, not jump, when getting on or off
    const hx = this.x + this.eye.x, hy = this.y + this.eye.y, hh = this.h + 1.55;
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const dx = Math.sin(this.yaw) * cp, dz = Math.cos(this.yaw) * cp; // offset in three.js space
    this.zoom = lerp(this.zoom, this.dist + (this.riding ? 0.9 : 0), 1 - Math.exp(-dt * 8)); // a little further back to fit the bike
    const want = this.zoom;
    const cx = hx + dx * want, cy = hy - dz * want, ch = hh + sp * want;
    const clear = this.col.cameraClear(hx, hy, hh, cx, cy, ch);
    const d = Math.max(0.6, clear * want - (clear < 1 ? 0.35 : 0));
    this.camDist = d < this.camDist ? d : lerp(this.camDist, d, 1 - Math.exp(-dt * 4));
    const D = this.camDist;
    this.camera.position.set(hx + dx * D, Math.max(0.35 + this.col.floor(hx + dx * D, hy - dz * D, this.h), hh + sp * D), -(hy) + dz * D);
    this.camera.lookAt(hx, hh - 0.1, -hy);
  }
}
