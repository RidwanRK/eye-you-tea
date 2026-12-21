// Parked vehicles seen on the walk: saloon cars, a big black four-wheel drive, vans, the white IUT minibuses, the large
// green and white IUT bus, an open jeep and the green three-wheelers of the highway. Local x is forwards, y up.
import * as THREE from 'three';
import { box, cylinder, metricUV } from './kit.js';

export const paint = (g, hex) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
// a side view pulled out across the width, with softened edges
function hull(pts, w, bevel = 0.06) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), { depth: w - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2 });
  return metricUV(g.translate(0, 0, -w / 2 + bevel));
}
const SEDAN = { L: 4.5, w: 1.72, body: [[-2.25, 0.32], [2.22, 0.3], [2.25, 0.62], [2.1, 0.76], [1.05, 0.95], [-1.45, 1.0], [-2.15, 0.94], [-2.27, 0.7]], cab: [[-1.75, 0.93], [-1.0, 1.42], [0.25, 1.45], [1.2, 0.9]], roof: [[-1.05, 1.38], [0.3, 1.4], [0.22, 1.48], [-0.95, 1.46]], r: 0.31, axles: [-1.35, 1.38], posts: [-0.35] };
const SUV = { L: 4.9, w: 1.9, body: [[-2.4, 0.42], [2.35, 0.4], [2.42, 0.95], [2.2, 1.12], [1.15, 1.2], [-2.4, 1.24], [-2.46, 0.8]], cab: [[-2.36, 1.18], [-2.1, 1.78], [0.35, 1.8], [1.3, 1.14]], roof: [[-2.2, 1.72], [0.4, 1.75], [0.3, 1.86], [-2.05, 1.84]], r: 0.39, axles: [-1.45, 1.5], posts: [-1.35, -0.25] };
// side: outline; glass: from x, to x, from y, to y of the window strip; front: foot and head of the windscreen
const BOXY = {
  van: { L: 4.8, w: 1.75, side: [[-2.4, 0.35], [2.3, 0.35], [2.4, 0.85], [2.25, 1.1], [1.55, 1.95], [1.2, 2.08], [-2.3, 2.08], [-2.4, 1.9]], glass: [-2.2, 1.45, 1.2, 1.85], n: 4, front: [[2.2, 1.14], [1.6, 1.9]], rear: [-2.41, 1.25, 1.85], r: 0.33, axles: [-1.45, 1.55] },
  minibus: { L: 7.0, w: 2.1, side: [[-3.5, 0.4], [3.4, 0.4], [3.5, 0.9], [3.42, 1.35], [3.1, 2.5], [2.8, 2.65], [-3.35, 2.65], [-3.5, 2.45]], glass: [-3.3, 2.9, 1.35, 2.2], n: 6, front: [[3.45, 1.4], [3.14, 2.42]], rear: [-3.51, 1.4, 2.2], r: 0.4, axles: [-2.1, 2.2] },
  bus: { L: 11.4, w: 2.5, side: [[-5.7, 0.4], [5.6, 0.4], [5.7, 1.2], [5.5, 3.0], [5.2, 3.2], [-5.5, 3.2], [-5.7, 3.0]], glass: [-5.4, 5.1, 1.65, 2.75], n: 8, front: [[5.72, 1.3], [5.53, 2.85]], rear: [-5.71, 1.8, 2.7], r: 0.5, axles: [-3.4, 3.6] },
};

export function vehicle(batch, col, kind, x, y, a, color = 0xe9ebec) {
  const m = new THREE.Matrix4().makeRotationY(a).setPosition(x, 0, -y);
  const add = (mat, g, px = 0, py = 0, pz = 0) => batch.add(mat, g.translate(px, py, pz), m);
  const pb = (hex, w, h, d, px, py, pz) => add('car', paint(box(w, h, d), hex), px, py, pz);
  const wheels = (axles, r, w) => {
    for (const ax of axles) for (const s of [-1, 1]) {
      add('tyre', cylinder(r, 0.22, 16, false).rotateX(Math.PI / 2), ax, r, s * (w / 2 - 0.12) - 0.11);
      add('steel', cylinder(r * 0.58, 0.02, 12, false).rotateX(s * Math.PI / 2), ax, r, s * w / 2);
    }
  };
  const at = (px, pz) => { const p = new THREE.Vector3(px, 0, pz).applyMatrix4(m); return [p.x, -p.z]; };
  const solid = (L, w) => col.addWall(...at(-L / 2 + w / 2, 0), ...at(L / 2 - w / 2, 0), w / 2);
  const c = kind === 'suv' ? SUV : kind === 'sedan' ? SEDAN : null, b = BOXY[kind];
  if (c) {
    const top = c.roof[0][1], f = c.body[1][0], back = c.body.at(-1)[0];
    add('car', paint(hull(c.body, c.w, 0.1), color)); add('carGlass', hull(c.cab, c.w * 0.86, 0.08)); add('car', paint(hull(c.roof, c.w * 0.8, 0.03), color));
    for (const p of c.posts) for (const s of [-1, 1]) pb(color, 0.09, 0.46, 0.03, p, top - 0.22, s * c.w * 0.42);
    for (const s of [-1, 1]) {
      pb(0xf4f3ea, 0.05, 0.14, 0.36, f + 0.02, c.r * 2 + 0.02, s * c.w * 0.36); pb(0xa31a17, 0.05, 0.16, 0.3, back, c.r * 2 + 0.16, s * c.w * 0.38);
      pb(color, 0.14, 0.1, 0.16, 0.85, top - 0.38, s * (c.w / 2 + 0.06));
    }
    pb(0x17191b, 0.04, 0.16, c.w * 0.5, f + 0.02, c.r + 0.2, 0); pb(0xeeeeee, 0.03, 0.11, 0.42, back - 0.03, 0.62, 0);
    wheels(c.axles, c.r, c.w); solid(c.L, c.w);
  } else if (b) {
    const [g0, g1, y0, y1] = b.glass, p = (g1 - g0) / b.n, [[fx, fy], [tx, ty]] = b.front, fl = Math.hypot(tx - fx, ty - fy), [rx, r0, r1] = b.rear;
    add('car', paint(hull(b.side, b.w, 0.09), color));
    for (const s of [-1, 1]) for (let i = 0; i < b.n; i++) add('carGlass', box(p - 0.1, y1 - y0, 0.03), g0 + (i + 0.5) * p, (y0 + y1) / 2, s * (b.w / 2 + 0.005));
    add('carGlass', box(0.03, fl, b.w - 0.28).rotateZ(Math.atan2(fx - tx, ty - fy)), (fx + tx) / 2 + 0.03, (fy + ty) / 2, 0);
    add('carGlass', box(0.03, r1 - r0, b.w - 0.4), rx, (r0 + r1) / 2, 0);
    for (const s of [-1, 1]) { pb(0xf4f3ea, 0.05, 0.2, 0.34, b.L / 2 - 0.02, 0.78, s * b.w * 0.36); pb(0xa31a17, 0.05, 0.34, 0.14, -b.L / 2 - 0.01, 1.05, s * b.w * 0.43); }
    pb(0x17191b, 0.05, 0.2, b.w * 0.5, b.L / 2 - 0.01, 0.62, 0); wheels(b.axles, b.r, b.w); solid(b.L, b.w);
    for (const s of [-1, 1]) {
      if (kind === 'bus') { pb(0x1d6b46, b.L - 0.3, 0.72, 0.02, -0.05, 0.84, s * (b.w / 2 + 0.004)); add('busSign', new THREE.PlaneGeometry(6.4, 0.38).rotateY(s < 0 ? Math.PI : 0), -0.8, 1.4, s * (b.w / 2 + 0.02)); }
      else pb(0xc9ccce, b.L * 0.8, 0.04, 0.02, 0, 1.08, s * (b.w / 2 + 0.003));
    }
  } else if (kind === 'jeep') { // open, with a cloth top
    add('car', paint(hull([[-1.7, 0.45], [1.75, 0.45], [1.78, 1.02], [0.55, 1.08], [0.45, 0.8], [-0.1, 0.8], [-0.2, 1.1], [-1.7, 1.1]], 1.6, 0.05), color));
    pb(color, 2.3, 0.07, 1.55, -0.55, 1.86, 0); for (const px of [-1.6, 0.5]) for (const s of [-1, 1]) pb(color, 0.07, 0.8, 0.07, px, 1.46, s * 0.72);
    wheels([-1.1, 1.15], 0.37, 1.7); solid(3.5, 1.6);
  } else if (kind === 'cng') { // three-wheeler
    add('car', paint(hull([[-1.25, 0.35], [0.9, 0.35], [1.25, 0.6], [1.15, 0.95], [-1.25, 0.95]], 1.25, 0.05), color));
    add('car', paint(hull([[-1.25, 1.55], [0.6, 1.6], [0.7, 1.7], [-1.2, 1.75]], 1.3, 0.04), 0x151515));
    pb(0x151515, 0.05, 0.62, 1.2, -1.2, 1.25, 0); add('carGlass', box(0.03, 0.66, 1.1).rotateZ(0.35), 0.92, 1.28, 0);
    for (const px of [-0.35, 0.55]) for (const s of [-1, 1]) pb(color, 0.05, 0.66, 0.05, px, 1.27, s * 0.58);
    wheels([-0.85], 0.24, 1.25); add('tyre', cylinder(0.24, 0.12, 14, false).rotateX(Math.PI / 2), 1.0, 0.24, -0.06); solid(2.6, 1.2);
  }
}
