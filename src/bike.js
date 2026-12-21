// The campus bicycle: a city bike made in code, and how it rolls, steers, leans and parks.
// Bike space matches the student's: origin on the ground between the wheels, +x = left, +z = forward.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp } from './util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const WHEEL = 0.34, BASE = 1.06, GEAR = 2.6, CRANK = 0.165;
const REAR = V(0, WHEEL, -0.5), FRONT = V(0, WHEEL, 0.56), BB = V(0, 0.285, -0.07);
const HEAD0 = V(0, 0.64, 0.415), HEAD1 = V(0, 0.83, 0.345), SEAT = V(0, 0.8, -0.265);
const GRIP_IN = V(0.215, 1.035, 0.262), GRIP_OUT = V(0.325, 1.03, 0.222);
const CRUISE = 5.5, SPRINT = 9, BACK = -1.0, PARK_LEAN = 0.1;

const flat = g => (g.index ? g.toNonIndexed() : g);
function tube(a, b, r, r2 = r, n = 10) {
  const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r2, r, d.length(), n);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  return flat(g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2));
}
const boxAt = (w, h, d, p) => flat(new THREE.BoxGeometry(w, h, d).translate(p.x, p.y, p.z));
const curve = (pts, r, n = 24) => flat(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, r, 8));
const flip = p => V(-p.x, p.y, p.z);
// ring (or arc) around a hub, in the plane of the wheel
const ring = (R, r, arc = Math.PI * 2, from = 0, seg = 48) => flat(new THREE.TorusGeometry(R, r, 8, seg, arc).rotateZ(from).rotateY(-Math.PI / 2));

export class Bike {
  constructor(mats) {
    const std = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    this.mats = mats || { paint: std(0x0f5f73, 0.32, 0.25), chrome: std(0xc9ced2, 0.25, 0.9), rubber: std(0x17181a, 0.85), leather: std(0x5a3420, 0.6), red: std(0xb3261e, 0.35), lens: std(0xf4f1e2, 0.2) };
    this.group = new THREE.Group(); this.group.rotation.order = 'YXZ'; this.group.name = 'bike';
    this.x = 0; this.y = 0; this.heading = 0; this.v = 0; this.steer = 0; this.lean = -PARK_LEAN;
    this.crank = 0.9; this.spin = 0; this.pedalling = 0; this.footDown = 0; this.ridden = false;
    this.seat = V(0, 0.955, -0.25); // where the rider's hips go
    this.build();
    this.sync();
  }
  add(parent, parts, matrix) {
    for (const [mat, list] of Object.entries(parts)) {
      const g = mergeGeometries(list); if (matrix) g.applyMatrix4(matrix);
      const m = new THREE.Mesh(g, this.mats[mat]); m.castShadow = m.receiveShadow = true; parent.add(m);
    }
  }
  build() {
    const G = this.group;
    // ---- frame, saddle, rear rack
    const paint = [tube(HEAD0, HEAD1, 0.021), tube(HEAD0.clone().lerp(HEAD1, 0.2), BB, 0.018), tube(HEAD0.clone().lerp(HEAD1, 0.8), BB.clone().lerp(SEAT, 0.86), 0.016), tube(BB, SEAT, 0.017)];
    const chrome = [tube(SEAT, V(0, 0.862, -0.295), 0.012), tube(V(-0.045, BB.y, BB.z), V(0.045, BB.y, BB.z), 0.023)];
    for (const s of [1, -1]) {
      const hub = V(s * 0.055, REAR.y, REAR.z);
      paint.push(tube(V(s * 0.022, BB.y, BB.z - 0.02), hub, 0.009), tube(V(s * 0.016, SEAT.y - 0.05, SEAT.z + 0.01), hub, 0.008));
      chrome.push(tube(hub, V(s * 0.06, 0.74, -0.6), 0.005), tube(V(s * 0.06, 0.74, -0.36), V(s * 0.06, 0.74, -0.8), 0.006));
      chrome.push(flat(new THREE.TorusGeometry(0.022, 0.004, 6, 14).rotateY(Math.PI / 2).translate(s * 0.045, 0.868, -0.37))); // saddle springs
    }
    for (const z of [-0.38, -0.48, -0.58, -0.68, -0.79]) chrome.push(tube(V(-0.06, 0.74, z), V(0.06, 0.74, z), 0.005));
    paint.push(ring(WHEEL + 0.03, 0.017, 2.9, 0.35).scale(1.5, 1, 1).translate(REAR.x, REAR.y, -REAR.z).rotateY(Math.PI)); // rear mudguard
    paint.push(boxAt(0.012, 0.075, 0.36, V(-0.062, 0.318, -0.27))); // chain guard
    // saddle: wide at the back, narrow nose
    const sad = new THREE.SphereGeometry(1, 20, 12).scale(0.088, 0.03, 0.15), p = sad.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = clamp((p.getZ(i) + 0.15) / 0.3, 0, 1); p.setX(i, p.getX(i) * lerp(1.1, 0.34, k * k * (3 - 2 * k))); p.setZ(i, p.getZ(i) * (k > 0.5 ? 0.8 : 0.95)); }
    sad.computeVertexNormals(); sad.translate(0, 0.876, -0.29);
    this.add(G, { paint, chrome, leather: [flat(sad)], red: [boxAt(0.05, 0.035, 0.02, V(0, 0.727, -0.803))] });

    // ---- wheels
    const wheel = () => {
      const g = new THREE.Group(), spokes = [ring(WHEEL - 0.036, 0.008), tube(V(-0.05, 0, 0), V(0.05, 0, 0), 0.016)];
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2, b = a + (i % 4 < 2 ? 0.5 : -0.5), s = i % 2 ? 0.03 : -0.03;
        spokes.push(tube(V(s, Math.sin(b) * 0.018, Math.cos(b) * 0.018), V(0, Math.sin(a) * (WHEEL - 0.04), Math.cos(a) * (WHEEL - 0.04)), 0.0014, 0.0014, 4));
      }
      this.add(g, { rubber: [ring(WHEEL - 0.019, 0.019)], chrome: spokes });
      return g;
    };
    this.rear = wheel(); this.rear.position.copy(REAR); G.add(this.rear);

    // ---- everything that turns with the handlebars, built in bike space around the steering axis
    this.pivot = new THREE.Group(); this.pivot.position.copy(HEAD0);
    this.pivot.rotation.x = -Math.atan2(HEAD0.z - HEAD1.z, HEAD1.y - HEAD0.y); this.pivot.updateMatrix(); G.add(this.pivot);
    this.bars = new THREE.Group(); this.pivot.add(this.bars);
    this.toBars = this.pivot.matrix.clone().invert();
    const top = V(0, 1.0, 0.283);
    const bar = curve([flip(GRIP_OUT), flip(GRIP_IN), V(-0.1, 1.025, 0.295), V(0, 1.0, 0.3), V(0.1, 1.025, 0.295), GRIP_IN, GRIP_OUT], 0.0115, 40);
    const forkP = [tube(HEAD0, V(0, 0.61, 0.426), 0.024)], forkC = [bar, tube(HEAD1, top, 0.013), tube(top, V(0, 1.0, 0.302), 0.016)];
    const rub = [], lens = [flat(new THREE.SphereGeometry(0.03, 14, 10).scale(1, 1, 0.45).translate(0, 0.9, 0.405))];
    for (const s of [1, -1]) {
      const m = q => V(q.x * s, q.y, q.z);
      forkP.push(tube(V(s * 0.02, 0.712, 0.4), V(s * 0.05, 0.69, 0.41), 0.012), curve([V(s * 0.05, 0.69, 0.41), V(s * 0.052, 0.52, 0.47), V(s * 0.055, 0.4, 0.52), V(s * 0.055, FRONT.y, FRONT.z)], 0.0095, 12));
      rub.push(tube(m(GRIP_IN), m(GRIP_OUT), 0.0165, 0.0165, 14));
      forkC.push(tube(m(GRIP_IN).add(V(0, -0.012, 0.012)), m(GRIP_OUT).add(V(-s * 0.03, -0.022, 0.05)), 0.0045)); // brake lever
    }
    forkP.push(ring(WHEEL + 0.03, 0.017, 2.2, 0.75).scale(1.5, 1, 1).translate(0, FRONT.y, FRONT.z));
    forkC.push(tube(V(0, 0.9, 0.345), V(0, 0.9, 0.4), 0.026, 0.032, 16), tube(V(0, 0.88, 0.32), V(0, 0.9, 0.36), 0.008));
    forkC.push(flat(new THREE.SphereGeometry(0.022, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0.13, 1.036, 0.29))); // bell
    this.add(this.bars, { paint: forkP, chrome: forkC, rubber: rub, lens }, this.toBars);
    this.front = wheel(); this.front.position.copy(FRONT).applyMatrix4(this.toBars);
    const upright = new THREE.Group(); upright.position.copy(this.front.position); upright.rotation.x = -this.pivot.rotation.x;
    this.front.position.set(0, 0, 0); upright.add(this.front); this.bars.add(upright);

    // ---- cranks and pedals
    this.cranks = new THREE.Group(); this.cranks.position.copy(BB); G.add(this.cranks);
    const arms = [ring(0.088, 0.005, Math.PI * 2, 0, 36).translate(-0.05, 0, 0)];
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; arms.push(tube(V(-0.05, 0, 0), V(-0.05, Math.sin(a) * 0.086, Math.cos(a) * 0.086), 0.005, 0.005, 6)); }
    for (const s of [1, -1]) arms.push(tube(V(s * 0.05, 0, 0), V(s * 0.078, -s * CRANK, 0), 0.0105, 0.008), tube(V(s * 0.07, -s * CRANK, 0), V(s * 0.17, -s * CRANK, 0), 0.006));
    this.add(this.cranks, { chrome: arms });
    this.pedals = [1, -1].map(s => {
      const g = new THREE.Group(); g.position.set(s * 0.13, -s * CRANK, 0);
      this.add(g, { rubber: [boxAt(0.085, 0.02, 0.026, V(0, 0, 0.034)), boxAt(0.085, 0.02, 0.026, V(0, 0, -0.034))], chrome: [boxAt(0.006, 0.012, 0.09, V(0.043, 0, 0)), boxAt(0.006, 0.012, 0.09, V(-0.043, 0, 0))] });
      this.cranks.add(g); return g;
    });

    // ---- kickstand on the left; its foot meets the ground at the parked lean
    this.stand = new THREE.Group(); this.stand.position.set(0.045, 0.27, -0.16); G.add(this.stand);
    const foot = V(0.15, (0.195 * Math.tan(PARK_LEAN)) - 0.27 + 0.007, 0);
    this.add(this.stand, { chrome: [tube(V(0, 0, 0), foot, 0.007), tube(foot, foot.clone().add(V(0.03, 0.003, 0.01)), 0.007)] });
  }

  park(x, y, heading) {
    Object.assign(this, { x, y, heading, v: 0, steer: 0.22, lean: -PARK_LEAN, pedalling: 0, footDown: 0, ridden: false });
    this.sync();
  }
  // forward direction on the map (map y = north = -z)
  dir() { return [Math.sin(this.heading), -Math.cos(this.heading)]; }

  // go: -1..1 (brake/back .. pedal), turn: -1..1 (right .. left)
  drive(dt, go, turn, sprint, col) {
    const ease = k => 1 - Math.exp(-dt * k);
    if (go > 0) this.v = this.v < 0 ? Math.min(0, this.v + 6 * dt) : lerp(this.v, sprint ? SPRINT : CRUISE, ease(sprint ? 0.9 : 0.75));
    else if (go < 0) this.v = this.v > 0 ? Math.max(0, this.v - 7 * dt) : Math.max(BACK, this.v - 1.5 * dt);
    else { this.v *= Math.exp(-dt * 0.28); this.v -= Math.sign(this.v) * Math.min(Math.abs(this.v), 0.35 * dt); }
    // the faster you go, the less the bars turn: sideways acceleration stays rideable
    const max = Math.min(0.62, Math.atan((BASE * 5.5) / Math.max(0.01, this.v * this.v)));
    this.steer = lerp(this.steer, turn * max, ease(6));
    const rate = (this.v * Math.tan(this.steer)) / BASE;
    this.heading += rate * dt;
    const [dx, dy] = this.dir(), wx = this.x + dx * this.v * dt, wy = this.y + dy * this.v * dt;
    // keep both the rider and the front wheel out of walls
    let [nx, ny] = col.resolve(wx, wy, 0.36);
    const [fx, fy] = col.resolve(nx + dx * 0.68, ny + dy * 0.68, 0.22);
    [nx, ny] = col.resolve(fx - dx * 0.68, fy - dy * 0.68, 0.36);
    const along = dt > 0 ? ((nx - this.x) * dx + (ny - this.y) * dy) / dt : this.v;
    if (Math.hypot(nx - wx, ny - wy) > 1e-4 && Math.abs(along) < Math.abs(this.v)) this.v = Math.sign(this.v) * Math.max(0, along * Math.sign(this.v));
    this.x = nx; this.y = ny;

    this.pedalling = lerp(this.pedalling, go > 0 && this.v > 0 ? 1 : 0, ease(7));
    this.footDown = lerp(this.footDown, Math.abs(this.v) < 0.5 && go <= 0 ? 1 : 0, ease(8));
    this.lean = lerp(this.lean, -clamp(Math.atan((this.v * rate) / 9.8), -0.42, 0.42) - this.footDown * 0.13, ease(7));
    this.roll(dt);
    this.sync();
  }
  roll(dt) {
    this.spin += (this.v * dt) / WHEEL;
    this.crank += ((Math.max(0, this.v) * dt) / WHEEL / GEAR) * this.pedalling;
  }
  sync() {
    this.group.position.set(this.x, 0, -this.y);
    this.group.rotation.set(0, this.heading, this.lean);
    this.bars.rotation.y = this.steer;
    this.front.rotation.x = this.rear.rotation.x = this.spin;
    this.cranks.rotation.x = this.crank;
    for (const p of this.pedals) p.rotation.x = -this.crank;
    this.stand.rotation.set(this.ridden ? 1.5 : 0, 0, this.ridden ? -0.53 : 0); // folded back while riding
  }
  // Top of a pedal in bike space; sign +1 = left.
  pedal(sign, out) {
    return out.set(sign * 0.13, -sign * CRANK, 0).applyAxisAngle(V(1, 0, 0), this.crank).add(BB).add(V(0, 0.012, 0));
  }
  // Middle of a grip, and the way a hand on it points: `along` the fingers, `palm` into the bar.
  grip(sign, at, along, palm) {
    const m = new THREE.Matrix4().makeRotationY(this.steer).premultiply(this.pivot.matrix).multiply(this.toBars);
    const a = V(GRIP_IN.x * sign, GRIP_IN.y, GRIP_IN.z).applyMatrix4(m), b = V(GRIP_OUT.x * sign, GRIP_OUT.y, GRIP_OUT.z).applyMatrix4(m);
    at.lerpVectors(a, b, 0.6);
    const axis = b.sub(a).normalize().multiplyScalar(sign); // points to the rider's left
    const fwd = V(0, 0, 1).addScaledVector(axis, -axis.z).normalize(), down = new THREE.Vector3().crossVectors(axis, fwd);
    if (down.y > 0) down.negate();
    along.copy(fwd).multiplyScalar(Math.cos(0.5)).addScaledVector(down, Math.sin(0.5));
    palm.copy(down).multiplyScalar(Math.cos(0.5)).addScaledVector(fwd, -Math.sin(0.5));
  }
  // Push someone on foot out of the parked bike.
  keepOut(x, y, rad) {
    const [dx, dy] = this.dir(), t = clamp((x - this.x) * dx + (y - this.y) * dy, -0.7, 0.75);
    const cx = this.x + dx * t, cy = this.y + dy * t, ex = x - cx, ey = y - cy, d = Math.hypot(ex, ey), min = rad + 0.12;
    return d >= min || d < 1e-5 ? [x, y] : [cx + (ex / d) * min, cy + (ey / d) * min];
  }
}
