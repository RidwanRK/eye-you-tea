// Fish in the ponds, after the "Everything in IUT Campus" video: dark backs near the surface of the green water. They keep to
// themselves until you stop at the pond wall; then they crowd in below you, expecting bread. Now and then one jumps.
import * as THREE from 'three';
import { ccw, clamp, pointInPoly, rng } from './util.js';

const LEVEL = -0.32, PER = 30, NEAR = 65, RINGS = 48, DEEP = new THREE.Color(0x4a4d1b), DARK = new THREE.Color(0x14180f);

export function shape(tall) { // seen from above: a slim body with side fins and a tail; nose towards +z, one unit long
  const out = [[0.5, 0], [0.44, 0.055], [0.3, 0.1], [0.1, 0.115], [-0.12, 0.085], [-0.3, 0.035], [-0.36, 0.022]], pos = [], tri = (a, b, c) => pos.push(...a, ...b, ...c), h = z => tall * (1 - Math.abs(z) * 1.3);
  for (let i = 0; i < out.length - 1; i++) for (const s of [-1, 1]) {
    const [z0, x0] = out[i], [z1, x1] = out[i + 1], A = [0, h(z0), z0], B = [0, h(z1), z1], C = [s * x1, 0, z1], D = [s * x0, 0, z0];
    if (s > 0) { tri(A, D, C); tri(A, C, B); } else { tri(A, C, D); tri(A, B, C); }
  }
  for (const s of [-1, 1]) for (const q of [[[s * 0.1, 0, 0.2], [s * 0.21, 0, 0.08], [s * 0.1, 0, 0.1]], [[0, 0, -0.34], [s * 0.1, 0, -0.5], [0, 0, -0.44]]]) s > 0 ? tri(q[0], q[1], q[2]) : tri(q[0], q[2], q[1]);
  for (let i = 0; i < pos.length; i += 9) { // every face looks up
    const ux = pos[i + 3] - pos[i], uz = pos[i + 5] - pos[i + 2], vx = pos[i + 6] - pos[i], vz = pos[i + 8] - pos[i + 2]; if (uz * vx - ux * vz < 0) for (let j = 0; j < 3; j++) [pos[i + 3 + j], pos[i + 6 + j]] = [pos[i + 6 + j], pos[i + 3 + j]];
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}
function leaper() { // a whole fish for the jumps: silver belly, dark back, upright tail
  const body = new THREE.SphereGeometry(0.5, 14, 10).scale(0.2, 0.32, 0.86).toNonIndexed().attributes.position.array, fins = [[0, 0, -0.4], [0, 0.17, -0.58], [0, 0, -0.5], [0, 0, -0.4], [0, 0, -0.5], [0, -0.17, -0.58], [0, 0.14, 0.1], [0, 0.25, -0.02], [0, 0.13, -0.16]].flat(), pos = [...body, ...fins], c = [];
  for (let i = 0; i < pos.length; i += 3) { const k = clamp(pos[i + 1] * 5 + 0.45, 0, 1); c.push(0.55 - k * 0.47, 0.56 - k * 0.46, 0.5 - k * 0.43); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); return g;
}
export function fishMaterials() {
  const fish = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, transparent: true, opacity: 0.78, depthWrite: false });
  fish.userData.macro = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float iSwim;').replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.x += sin( iSwim - position.z * 6.0 ) * 0.055 * ( 1.0 - smoothstep( -0.5, 0.35, position.z ) );'); };
  fish.onBeforeCompile = s => fish.userData.macro(s);
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  for (const [r, w, a] of [[56, 5, 0.9], [44, 4, 0.5], [30, 3, 0.35]]) { g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = w; g.beginPath(); g.arc(64, 64, r, 0, 7); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return { fish, leaper: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.2, side: THREE.DoubleSide }), ripple: new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }) };
}

export class Fish {
  constructor(data, M, still) {
    this.still = still; this.group = new THREE.Group(); this.clock = 0; const r = this.r = rng(913);
    this.ponds = data.water.map(w => {
      const ring = ccw(w), xs = ring.map(p => p[0]), ys = ring.map(p => p[1]), box = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], fish = [];
      while (fish.length < PER) {
        const x = box[0] + r() * (box[1] - box[0]), y = box[2] + r() * (box[3] - box[2]); if (!this.free(ring, x, y, 1)) continue;
        fish.push({ x, y, a: r() * 6.28, v: 0.3, len: fish.length % 4 === 0 ? 0.65 + r() * 0.4 : 0.28 + r() * 0.18, deep: r(), want: r(), swim: r() * 6, id: r(), bend: 0, t: r() * 4 }); // every fourth one is big
      }
      return { ring, box, fish };
    });
    const total = PER * this.ponds.length, g = shape(0.1); g.setAttribute('iSwim', this.swim = new THREE.InstancedBufferAttribute(new Float32Array(total), 1));
    const mesh = (geo, mat, n, order) => { const o = new THREE.InstancedMesh(geo, mat, n); o.setColorAt(0, DARK); o.frustumCulled = false; o.count = 0; o.visible = false; o.renderOrder = order; o.userData.noAO = true; this.group.add(o); return o; };
    this.fish = mesh(g, M.fish, total, 1); this.fish.receiveShadow = true; this.rings = mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), M.ripple, RINGS, 2); this.live = [];
    this.jumper = new THREE.Mesh(leaper(), M.leaper); this.jumper.castShadow = true; this.jumper.visible = false; this.group.add(this.jumper); this.jump = null; this.wait = 6;
    this.m = new THREE.Matrix4(); this.c = new THREE.Color(); this.s = new THREE.Vector3();
  }
  free(ring, x, y, d) { return [[0, 0], [d, 0], [-d, 0], [0, d], [0, -d]].every(([a, b]) => pointInPoly(x + a, y + b, ring)); }
  ring(x, y, size, life = 1.6, bright = 0.3) { if (this.live.length < RINGS) this.live.push({ x, y, size, life, t: 0, bright }); }
  // The spot in the water in front of someone standing at the edge, or null.
  meal(ring, p) {
    if (pointInPoly(p.x, p.y, ring)) return null; let best = null, bd = 4.5;
    ring.forEach(([ax, ay], i) => {
      const [bx, by] = ring[(i + 1) % ring.length], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy); if (L < 0.5) return;
      const t = clamp(((p.x - ax) * dx + (p.y - ay) * dy) / (L * L), 0, 1), x = ax + dx * t, y = ay + dy * t, d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = [x - dy / L * 1.9, y + dx / L * 1.9]; }
    });
    return best && pointInPoly(...best, ring) ? best : null;
  }
  update(dt, cam, player, playing) {
    let k = 0; const r = this.r, step = this.still ? 0 : dt;
    for (const { ring, box, fish } of this.ponds) {
      const far = Math.hypot(Math.max(box[0] - cam.x, 0, cam.x - box[1]), Math.max(box[2] + cam.z, 0, -cam.z - box[3])); if (far > NEAR || cam.y > 60) continue;
      const food = playing && player.speed < 2.2 ? this.meal(ring, player) : null;
      for (const f of fish) {
        this.swimOn(f, ring, food, step, far); if (f.deep > 0.93) continue;
        this.m.makeRotationY(f.a).scale(this.s.set(f.len, f.len * 0.5, f.len)).setPosition(f.x, LEVEL + 0.008 + (1 - f.deep) * 0.004 + f.id * 0.003, -f.y);
        this.fish.setMatrixAt(k, this.m); this.fish.setColorAt(k, this.c.copy(DARK).lerp(DEEP, f.deep)); this.swim.array[k] = f.swim; k++;
      }
      if (!this.jump && far < 30 && (this.wait -= step) < 0) {
        this.wait = 7 + r() * 14; const f = fish[Math.floor(r() * PER)]; if (this.free(ring, f.x, f.y, 2)) { this.jump = { x: f.x, y: f.y, a: f.a, t: 0, len: 0.38 + r() * 0.25 }; this.ring(f.x, f.y, 1.3, 1.6, 0.55); }
      }
    }
    this.clock += step; this.show(this.fish, k); if (k) this.swim.needsUpdate = true; this.leap(step);
    this.live = this.live.filter(o => (o.t += step) < o.life);
    this.live.forEach((o, i) => { const u = o.t / o.life, s = o.size * (0.25 + 1.5 * Math.sqrt(u)); this.m.makeScale(s, 1, s).setPosition(o.x, LEVEL + 0.022, -o.y); this.rings.setMatrixAt(i, this.m); this.rings.setColorAt(i, this.c.setScalar(o.bright * (1 - u) ** 1.5)); });
    this.show(this.rings, this.live.length);
  }
  swimOn(f, ring, food, step, far) {
    const r = this.r; f.t -= step;
    if (f.t < 0) { f.t = 1.5 + r() * 4; f.bend = (r() - 0.5) * 0.9; f.want = r() < 0.3 ? 0.1 : 0.55 + r() * 0.45; if (f.want < 0.2 && !food && r() < 0.5 && far < 25) this.ring(f.x, f.y, 0.5 + f.len, 1.8, 0.2); }
    let speed = 0.18 + f.id * 0.3, rate = f.bend, want = f.want; const d = food ? Math.hypot(food[0] - f.x, food[1] - f.y) : Infinity;
    if (d < 24) { // come for bread: circle close under the wall, at the surface
      const w = f.id * 6.28 + this.clock * (0.5 + f.id * 0.7), R = 0.25 + f.id * 1.25, a = Math.atan2(food[0] + Math.cos(w) * R - f.x, -(food[1] + Math.sin(w * 1.3) * R - f.y)) - f.a;
      rate = clamp(Math.atan2(Math.sin(a), Math.cos(a)) * 3.2, -3.4, 3.4); speed = clamp(d * 0.45, 0.55, 1.9); want = d < 3 ? 0 : 0.35; if (d < 2.2 && r() < step * 0.32) this.ring(f.x, f.y, 0.35 + r() * 0.6, 1.1, 0.42);
    }
    const look = 0.7 + f.v * 0.8, wet = a => pointInPoly(f.x + Math.sin(a) * look, f.y - Math.cos(a) * look, ring); if (!wet(f.a)) { rate = wet(f.a + 0.9) ? 2.6 : -2.6; speed *= 0.6; } // turn away from the wall
    f.a += rate * step; f.v += (speed - f.v) * (1 - Math.exp(-step * 1.6)); f.deep += (want - f.deep) * (1 - Math.exp(-step * 0.9)); f.swim += step * (3 + f.v * 9);
    const nx = f.x + Math.sin(f.a) * f.v * step, ny = f.y - Math.cos(f.a) * f.v * step; if (pointInPoly(nx, ny, ring)) { f.x = nx; f.y = ny; } else f.a += step * 3;
  }
  leap(step) {
    const J = this.jump, o = this.jumper; o.visible = !!J; if (!J) return; J.t += step; const u = J.t / 0.72, d = u * 0.95, x = J.x + Math.sin(J.a) * d, y = J.y - Math.cos(J.a) * d;
    if (u >= 1) { this.ring(x, y, 1.9, 2.1, 0.7); this.ring(x, y, 0.9, 1.2, 0.7); this.jump = null; o.visible = false; return; }
    o.position.set(x, LEVEL - 0.05 + Math.sin(u * Math.PI) * 0.62, -y); o.rotation.set(-Math.cos(u * Math.PI) * 1.05, J.a, Math.sin(u * 9) * 0.25, 'YXZ'); o.scale.setScalar(J.len);
  }
  show(o, n) { o.count = n; o.visible = n > 0; if (n) { o.instanceMatrix.needsUpdate = true; o.instanceColor.needsUpdate = true; } }
}
