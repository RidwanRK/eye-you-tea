// Your own player: turns keys and mouse into steps of the shared simulation (sim.js), draws the result
// smoothly between steps, and moves the camera. WASD relative to the camera, Shift to run, Space to jump,
// E for the motorbike, mouse orbit with pointer lock (drag-to-look fallback), scroll zoom, wall-aware camera.
// In a race (src/racing.js) the server moves you: your steps follow its clock, a little ahead of it, and each step's
// keys go to it (net-race.js). When it says where you really are, that is taken as true, and the steps it has not seen
// yet are run again on top (reconcile); any difference is eased out on screen rather than jumped.
import * as THREE from 'three';
import { clamp, lerp, angleTo } from '../shared/math.js';
import { settings } from './settings.js';
import { TICK, KEY, step, newPlayer, copyState, nearBike, mount, RAD, REAR, NOSE, BODY } from '../shared/sim.js';

const HELD = [[KEY.FWD, 'KeyW', 'ArrowUp'], [KEY.BACK, 'KeyS', 'ArrowDown'], [KEY.LEFT, 'KeyA', 'ArrowLeft'], [KEY.RIGHT, 'KeyD', 'ArrowRight'], [KEY.RUN, 'ShiftLeft', 'ShiftRight'], [KEY.JUMP, 'Space', 'Space']];

export class Player {
  constructor(camera, world, character, dom, bike) {
    this.camera = camera; this.world = world; this.col = world.col; this.char = character; this.dom = dom; this.bike = bike;
    this.char.root.rotation.order = 'YXZ';
    this.sim = newPlayer(world); this.prev = copyState(this.sim); this.acc = 0;
    this.press = 0; this.onEvent = null;
    this.race = null; this.err = { x: 0, y: 0 }; // race: set while racing (startRace); err: a correction still being eased out
    this.crowd = null; // () -> the other explorers near by, to bump into (main.js); not while racing
    this.riding = false; this.lookIdle = 9; this.eye = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0.2; this.dist = this.zoom = this.camDist = 3.3; // dist: what the wheel asks for, zoom: eased towards it, camDist: after walls
    this.keys = new Set(); this.enabled = false; this.dragLook = false; this.dragging = false; this.typing = false; // typing: the chat box is open
    addEventListener('keydown', e => { if (this.typing) return; if (this.enabled && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); this.keys.add(e.code); });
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

  held() { let k = 0; if (this.enabled && !this.typing) for (const [bit, a, b] of HELD) if (this.keys.has(a) || this.keys.has(b)) k |= bit; return k; }

  update(dt) {
    if (this.race) this.raceSteps();
    else {
      this.acc = Math.min(this.acc + dt, 0.25);
      while (this.acc >= TICK) {
        this.acc -= TICK;
        const keys = this.held() | this.press; this.press = 0;
        this.prev = copyState(this.sim);
        this.happened(step(this.sim, keys, this.yaw, this.world));
        if (this.crowd) this.makeRoom(this.crowd());
      }
    }
    const fade = Math.exp(-dt * 8); this.err.x *= fade; this.err.y *= fade;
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
  // position between the last two steps, less any correction still being eased out
  pose() {
    const p = this.prev, s = this.sim, t = this.acc / TICK;
    return { x: lerp(p.x, s.x, t) + this.err.x, y: lerp(p.y, s.y, t) + this.err.y, h: lerp(p.h, s.h, t), a: p.heading + angleTo(p.heading, s.heading) * t, v: lerp(p.speed, s.speed, t) };
  }

  // Out of the way of other explorers. They move on their own computers, so only I can give way: I am pushed clear of
  // each, a person a circle and a motorbike a capsule, as riders in a race (shared/sim.js collidePlayers), and lose the
  // speed that went into them.
  makeRoom(list) {
    const s = this.sim, me = shape(s.x, s.y, s.heading, s.ride);
    for (const q of list) {
      if (Math.abs(q.x - s.x) > 4 || Math.abs(q.y - s.y) > 4) continue;
      const o = shape(q.x, q.y, q.a, q.ride), [p, c] = closest(me, o), d = Math.hypot(p[0] - c[0], p[1] - c[1]), min = me.r + o.r;
      if (d >= min) continue;
      const ux = d > 1e-6 ? (p[0] - c[0]) / d : 1, uy = d > 1e-6 ? (p[1] - c[1]) / d : 0, push = min - d;
      let [nx, ny] = this.col.resolve(s.x + ux * push, s.y + uy * push, s.ride ? 0.38 : RAD, s.ride, s.h);
      if (s.ride) {
        const into = -(Math.sin(s.bike.heading) * ux - Math.cos(s.bike.heading) * uy) * Math.sign(s.bike.v);
        if (into > 0) s.bike.v *= 1 - 0.6 * Math.min(1, into);
        s.bike.x = nx; s.bike.y = ny;
      } else { const into = -(s.vx * ux + s.vy * uy); if (into > 0) { s.vx += ux * into; s.vy += uy * into; } }
      s.x = nx; s.y = ny; me.ax += nx - me.x; me.ay += ny - me.y; me.bx += nx - me.x; me.by += ny - me.y; me.x = nx; me.y = ny;
    }
  }

  // ---------------------------------------------------------------- racing
  // On the grid: on the motorbike at the slot, still until GO. link: net-race.js; go: GO on the server's clock.
  startRace(link, track, slot, go) {
    const g = track.grid[slot];
    mount(this.sim, g.x, g.y, g.heading);
    this.race = { link, track, slot, go, count: 0, sent: 0, lastSent: 0, keys: [], lastGate: -1 };
    this.err.x = this.err.y = 0; this.acc = 0; this.faceSpawn();
  }
  stopRace() { this.race = null; this.acc = 0; this.prev = copyState(this.sim); }
  // Keys for every step the server's clock has reached, plus enough to cover the way to it, then sent on.
  raceSteps() {
    // ahead of the server by the way there and a batch of keys (sent 3 steps at a time), so they arrive before it needs them
    const R = this.race, ahead = Math.min(250, R.link.rtt / 2 + 90), t = R.link.serverNow() + ahead - R.go, due = Math.floor(t / (TICK * 1000));
    if (due - R.count > 30) R.count = due; // far behind (the tab was hidden): the next correction puts it right
    while (R.count < due) {
      const keys = (this.held() & ~(KEY.USE | KEY.JUMP)) | (this.press & KEY.RESPAWN); this.press = 0;
      R.keys[R.count] = keys;
      this.prev = copyState(this.sim); this.raceStep(keys);
      R.count++;
    }
    this.acc = due >= 0 ? (t / 1000) % TICK : 0;
    if (R.count - R.sent >= 3 || (R.count > R.sent && performance.now() - R.lastSent > 50)) {
      R.link.sendKeys(R.sent, R.keys.slice(R.sent, R.count)); R.sent = R.count; R.lastSent = performance.now();
    }
  }
  // One step as the race server takes it: back to the last gate (or the grid) on R, else the movement rules.
  raceStep(keys) {
    const R = this.race;
    if (keys & KEY.RESPAWN) { const at = R.lastGate >= 0 ? R.track.gates[R.lastGate] : R.track.grid[R.slot]; mount(this.sim, at.x, at.y, at.heading); return; }
    step(this.sim, keys, 0, this.world);
  }
  // The server's word on where I am after the input numbered `ack`: taken as true, then the later inputs again.
  reconcile(b, ack) {
    const R = this.race; if (!R) return;
    const was = this.pose(), s = this.sim;
    Object.assign(s, { ride: true, x: b.x, y: b.y, h: 0, vx: 0, vy: 0, vz: 0, heading: b.heading, speed: Math.abs(b.v) });
    Object.assign(s.bike, { x: b.x, y: b.y, heading: b.heading, v: b.v, steer: b.steer, lean: b.lean, throttle: b.throttle, footDown: b.footDown });
    this.prev = copyState(s);
    for (let n = Math.max(0, ack + 1); n < R.count; n++) { this.prev = copyState(s); this.raceStep(R.keys[n] ?? 0); }
    for (let n = R.trimmed ?? 0; n <= ack - 600; n++) delete R.keys[n]; // ten seconds back is plenty
    R.trimmed = Math.max(R.trimmed ?? 0, ack - 600);
    const now = this.pose(); this.err.x += was.x - now.x; this.err.y += was.y - now.y;
    if (Math.hypot(this.err.x, this.err.y) > 6) this.err.x = this.err.y = 0; // a big jump (back to a gate): no easing
  }
  // put the student and the bike where the simulation says
  show(dt) {
    const q = this.pose(), s = this.sim, B = this.bike, root = this.char.root;
    this.x = q.x; this.y = q.y; this.h = q.h; this.heading = q.a; this.speed = q.v;
    B.ridden = s.ride; for (const k of ['v', 'steer', 'lean', 'throttle', 'footDown']) B[k] = s.bike[k];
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

// A person (a point) or a motorbike (its centre line, REAR behind to NOSE ahead), with how far round it is solid.
function shape(x, y, heading, ride) {
  if (!ride) return { x, y, ax: x, ay: y, bx: x, by: y, r: RAD };
  const fx = Math.sin(heading), fy = -Math.cos(heading);
  return { x, y, ax: x - fx * REAR, ay: y - fy * REAR, bx: x + fx * NOSE, by: y + fy * NOSE, r: BODY };
}
// The closest points of two segments (either may be a point).
function closest(m, o) {
  const ux = m.bx - m.ax, uy = m.by - m.ay, vx = o.bx - o.ax, vy = o.by - o.ay, wx = m.ax - o.ax, wy = m.ay - o.ay;
  const A = ux * ux + uy * uy, B = ux * vx + uy * vy, C = vx * vx + vy * vy, D = ux * wx + uy * wy, E = vx * wx + vy * wy, den = A * C - B * B;
  let s = A > 1e-9 && den > 1e-9 ? clamp((B * E - C * D) / den, 0, 1) : 0, t = C > 1e-9 ? (B * s + E) / C : 0;
  if (t < 0) { t = 0; s = A > 1e-9 ? clamp(-D / A, 0, 1) : 0; } else if (t > 1) { t = 1; s = A > 1e-9 ? clamp((B - D) / A, 0, 1) : 0; }
  return [[m.ax + ux * s, m.ay + uy * s], [o.ax + vx * t, o.ay + vy * t]];
}
