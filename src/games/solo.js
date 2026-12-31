// What the single-player sports games share (src/games/penalties.js, src/games/nets.js, src/games/fishing.js): the student is moved by the
// game instead of the keys, the camera is placed by it and eased, Q leaves, and the balls.
import * as THREE from 'three';
import { copyState } from '../../shared/sim.js';

export const v3 = (x, h, y) => new THREE.Vector3(x, h, -y); // map x, y and a height to three.js
export const G = 9.81;
export const ease = t => t * t * (3 - 2 * t);
export const clamp01 = t => Math.max(0, Math.min(1, t));
export const rand = (a, b) => a + Math.random() * (b - a);
export const gauss = () => { let s = 0; for (let i = 0; i < 4; i++) s += Math.random(); return (s - 2) / 0.577; }; // about N(0, 1)

export class Solo {
  // watching: this is somebody else's game, shown here (src/games/watch.js): no keys, no camera, and it decides nothing
  constructor(s, watching = false) { this.watching = watching; this.T = 0; this.beat = 0; this.s = s; this.g = s.g; this.input = this.input.bind(this); this.cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 60, ready: false }; }
  enter() {
    const P = this.g.player; P.enabled = false; P.keys.clear(); P.char.gaze = null; /* not where the camera was as they came */ this.cam.ready = false; this.g.$('hint').style.opacity = 0; // the keys for walking about do not apply here
    for (const k of ['keydown', 'keyup', 'mousemove', 'mousedown', 'mouseup']) addEventListener(k, this.input);
    this.T = 0; this.emit('in'); this.begin();
  }
  exit() {
    this.emit('out');
    const P = this.g.player; P.enabled = true; this.g.prompt('');
    for (const k of ['keydown', 'keyup', 'mousemove', 'mousedown', 'mouseup']) removeEventListener(k, this.input);
    this.end();
    // the student is the player's again: back to the walking cycle, where the game left them
    P.char.standUp(); P.prev = copyState(P.sim); P.acc = 0; P.yaw = P.sim.heading + Math.PI;
    const c = this.g.camera; c.fov = 60; c.updateProjectionMatrix();
  }
  // Tell those near by what happened, with the numbers they need to show it (EVENTS in src/games/watch.js).
  // The server pays out coins for goals and runs from these too (server/purse.js).
  emit(ev, ...d) { if (this.watching) return; this.beat = 0; this.s.emit(this.key, ev, this.T, d); }
  // the game's clock, which stops while it is paused; they hear from it every second at least
  tell(real) { this.T += real; this.beat += real; if (this.beat >= 1) this.emit('tick', ...this.score()); }
  quit() { this.g.setMode(this.g.freeRoam); }
  // put the player's student here (map x, y, facing `heading`): the rest of the game (network, map) sees it too
  place(x, y, heading, speed = 0, h = 0) {
    const P = this.g.player, s = P.sim;
    Object.assign(s, { climb: null, x, y, h, vx: 0, vy: 0, vz: 0, heading, speed });
    P.x = x; P.y = y; P.h = h; P.heading = heading; P.speed = speed;
    const r = P.char.root; r.position.set(x, h, -y); r.rotation.set(0, heading, 0);
  }
  // the rest of the frame, as in free roam: the map, sounds
  frame(dt) { this.g.hud.update(this.g.player); this.g.audio.update(dt, { ...this.g.audioEnv(), roll: 0, engine: null }); }
  // ease the camera towards where the game wants it
  camera(dt, pos, look, fov = 60, k = 4) {
    const c = this.cam, cam = this.g.camera;
    if (!c.ready) { c.pos.copy(pos); c.look.copy(look); c.fov = fov; c.ready = true; }
    const e = 1 - Math.exp(-dt * k); c.pos.lerp(pos, e); c.look.lerp(look, e); c.fov += (fov - c.fov) * e;
    cam.position.copy(c.pos); cam.lookAt(c.look);
    if (Math.abs(cam.fov - c.fov) > 0.01) { cam.fov = c.fov; cam.updateProjectionMatrix(); }
  }
}

// ---------------------------------------------------------------- balls
function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }

// A football: white with dark panels, as a sphere's texture (longitude across, latitude down).
export function football(useSun) {
  const map = canvas(512, 256, (g, w, h) => {
    g.fillStyle = '#f4f3ef'; g.fillRect(0, 0, w, h);
    // the twelve panels of a football at the corners of an icosahedron, drawn as soft pentagons
    const phi = (1 + Math.sqrt(5)) / 2, vs = [];
    for (const [a, b] of [[1, phi], [-1, phi], [1, -phi], [-1, -phi]]) vs.push([0, a, b], [a, b, 0], [b, 0, a]);
    for (const [x, y, z] of vs) {
      const lon = Math.atan2(x, z), lat = Math.asin(y / Math.hypot(x, y, z)), cx = (lon / (2 * Math.PI) + 0.5) * w, cy = (0.5 - lat / Math.PI) * h, r = 22;
      for (const dx of [-w, 0, w]) {
        g.beginPath();
        for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2 - Math.PI / 2; g.lineTo(cx + dx + Math.cos(a) * r / Math.max(0.35, Math.cos(lat)), cy + Math.sin(a) * r); }
        g.closePath(); g.fillStyle = '#17181c'; g.fill();
      }
    }
    g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 1.5; for (let x = 0; x < w; x += 42) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 20, h); g.stroke(); } // seams
  });
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.45 }); useSun(m);
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.11, 24, 16), m); mesh.castShadow = true; return mesh;
}
// A cricket ball: deep red leather and a raised white seam round its middle.
export function cricketBall(useSun) {
  const map = canvas(256, 128, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h); grad.addColorStop(0, '#7e1410'); grad.addColorStop(0.5, '#9c1c16'); grad.addColorStop(1, '#7a130f');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f2e9dc'; g.fillRect(0, h / 2 - 4, w, 8);
    g.strokeStyle = '#c9b9a4'; g.lineWidth = 1; for (let x = 0; x < w; x += 4) { g.beginPath(); g.moveTo(x, h / 2 - 7); g.lineTo(x + 2, h / 2 - 3); g.moveTo(x, h / 2 + 7); g.lineTo(x + 2, h / 2 + 3); g.stroke(); }
  });
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.38, metalness: 0.05 }); useSun(m);
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.036, 18, 12), m); mesh.castShadow = true; return mesh;
}
// Spin a ball mesh as it rolls or flies: turned about the axis square to its travel.
const _axis = new THREE.Vector3(), _qs = new THREE.Quaternion();
export function spinBall(mesh, vel, r, dt, extra = 0) {
  const sp = Math.hypot(vel.x, vel.z); if (sp < 1e-3 && !extra) return;
  _axis.set(vel.z, 0, -vel.x).normalize(); if (_axis.lengthSq() < 0.5) _axis.set(1, 0, 0);
  mesh.quaternion.premultiply(_qs.setFromAxisAngle(_axis, (sp / r) * dt * 0.6 + extra * dt));
}
