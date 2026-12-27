// What the shop in the CDS sells, as small models (the stone flies on the glass bridge too: src/games/views.js): each one mesh in one shared material, standing on y = 0.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { box, cylinder } from './kit.js';
import { paint } from './vehicles.js';

const flat = g => (g.index ? g.toNonIndexed() : g);
const ball = (hex, r, x, y, z, sx = 1, sy = 1, sz = 1) => paint(flat(new THREE.SphereGeometry(r, 14, 10)).scale(sx, sy, sz).translate(x, y, z), hex);
const rod = (hex, r, h, x, y, z, r2 = r, n = 18) => paint(cylinder(r, h, n, false, r2).translate(x, y, z), hex);
const slab = (hex, w, h, d, x, y, z, ry = 0) => paint(box(w, h, d).rotateY(ry).translate(x, y, z), hex);
const dish = () => [rod(0xf1eee4, 0.075, 0.012, 0, 0, 0, 0.125, 28), rod(0xe3dfd2, 0.1, 0.002, 0, 0.012, 0, 0.1, 28)];
// loose grains over a mound, so that it reads as rice
const grains = (hex, r, h, n) => Array.from({ length: n }, (_, i) => { const a = i * 2.4, k = Math.sqrt((i + 0.5) / n) * 0.92; return paint(box(0.009, 0.004, 0.004).rotateY(a * 3).translate(Math.cos(a) * k * r - 0.03, 0.014 + h * Math.sqrt(1 - k * k), Math.sin(a) * k * r), hex); });
const chaap = (x, z, ry) => [ // a flat piece of fried meat with its bone, in dark gravy
  paint(flat(new THREE.SphereGeometry(0.045, 14, 10)).scale(1.1, 0.3, 0.8).rotateY(ry).translate(x, 0.026, z), 0x6e3214),
  paint(cylinder(0.006, 0.05, 8, false).rotateZ(Math.PI / 2).translate(0.09, 0.028, 0).rotateY(ry).translate(x, 0, z), 0xe9dcc0),
  rod(0x8a3a10, 0.055, 0.002, x, 0.014, z)];
const salad = () => [rod(0x8fbf5a, 0.016, 0.005, -0.02, 0.014, 0.085), rod(0x8fbf5a, 0.016, 0.005, 0.012, 0.016, 0.088), rod(0xc9352a, 0.014, 0.006, 0.04, 0.014, 0.078)];
const tea = hex => [rod(0xe8e4da, 0.027, 0.006, 0, 0, 0), rod(hex, 0.027, 0.066, 0, 0.006, 0, 0.034), rod(0xdfe6e4, 0.034, 0.012, 0, 0.072, 0, 0.0355), rod(hex, 0.031, 0.001, 0, 0.084, 0)];
const drumstick = (x, z, ry) => [
  paint(flat(new THREE.SphereGeometry(0.034, 14, 10)).scale(1.35, 0.85, 1).rotateY(ry).translate(x, 0.04, z), 0xb5651d),
  paint(cylinder(0.008, 0.07, 8, false).rotateZ(-Math.PI / 2).translate(0.03, 0.04, 0).rotateY(ry).translate(x, 0, z), 0xecdfc6)];

const LOOKS = {
  // a pebble, for the glass bridge: a rough lump, each face flat
  stone: () => { const g = new THREE.IcosahedronGeometry(0.036, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)], k = 1 + 0.1 * Math.sin(x * 130 + 1) * Math.cos(z * 110) + 0.07 * Math.sin(y * 150); p.setXYZ(i, x * k * 1.15, y * k * 0.8, z * k); } g.computeVertexNormals(); return [paint(flat(g).translate(0, 0.03, 0), 0x8d8a83)]; },
  milkTea: () => tea(0xb87d4b),
  blackTea: () => tea(0x8f2f0c),
  chaapRice: () => [...dish(), ball(0xf6f2e6, 0.062, -0.03, 0.014, 0, 1, 0.55, 1), ...grains(0xffffff, 0.062, 0.034, 46), ...chaap(0.062, -0.02, 0.5), ...salad()],
  khichuri: () => [...dish(), ball(0xe0a92e, 0.066, -0.03, 0.014, 0, 1, 0.5, 1), ...grains(0xf0c558, 0.066, 0.033, 46), ...chaap(0.064, -0.02, 0.5), ...salad()],
  // DPS: dim, porota, sausage. A fried egg and a sausage rolled up in a porota, the lower half in paper
  roll: () => {
    const R = 0.027, H = 0.165, edge = new THREE.CatmullRomCurve3(Array.from({ length: 12 }, (_, i) => { const k = i / 11, a = 0.4 + k * 2.6; return new THREE.Vector3(Math.cos(a) * R, 0.09 + k * (H - 0.092), Math.sin(a) * R); }));
    return [rod(0xf4f1e8, 0.024, 0.085, 0, 0, 0, 0.0305), rod(0xb3202f, 0.0285, 0.006, 0, 0.05, 0, 0.0288),
      rod(0xdba656, 0.026, H - 0.07, 0, 0.07, 0, R), paint(flat(new THREE.TorusGeometry(R - 0.004, 0.004, 8, 24)).rotateX(Math.PI / 2).translate(0, H, 0), 0xe6b96c), paint(flat(new THREE.TubeGeometry(edge, 24, 0.0032, 6)), 0xe9c07a), // the porota, its rim and its outer edge
      ...Array.from({ length: 12 }, (_, i) => { const a = i * 2.4; return ball(0xb97a34, 0.0085, Math.cos(a) * (R - 0.0082), 0.096 + (i * 5 % 12) * 0.0048, Math.sin(a) * (R - 0.0082)); }), // where the pan browned it
      ball(0xfbf6e4, 0.02, -0.004, H - 0.004, 0.002, 1, 0.5, 1), ball(0xf2b01e, 0.011, -0.011, H + 0.002, 0.004, 1, 0.7, 1), // egg
      rod(0x9c3a20, 0.0105, 0.05, 0.009, H - 0.032, -0.003), ball(0x9c3a20, 0.0105, 0.009, H + 0.018, -0.003, 1, 0.6, 1)]; // sausage
  },
  chicken: () => [...dish(), ...drumstick(-0.03, -0.035, 0.3), ...drumstick(-0.01, 0.035, -0.4), ball(0xc22a1c, 0.022, 0.075, 0.014, 0.0, 1, 0.4, 1)],
  meatBox: () => {
    const w = 0.17, d = 0.12, h = 0.05, card = 0xd8b27a, side = 0xb3202f;
    return [slab(card, w, 0.004, d, 0, 0.002, 0), slab(side, w, h, 0.004, 0, h / 2, d / 2), slab(side, w, h, 0.004, 0, h / 2, -d / 2), slab(side, 0.004, h, d, w / 2, h / 2, 0), slab(side, 0.004, h, d, -w / 2, h / 2, 0),
      slab(0xf0c98a, w - 0.01, 0.03, d - 0.01, 0, 0.019, 0), ...Array.from({ length: 13 }, (_, i) => slab(i % 3 ? 0x7a3a18 : 0x96501f, 0.036, 0.016, 0.024, -0.06 + (i % 5) * 0.03, 0.042 + (i % 2) * 0.006, -0.036 + Math.floor(i / 5) * 0.034, i * 1.3)),
      slab(0xf6efdc, 0.13, 0.004, 0.006, 0, 0.058, 0.012, 0.3), slab(0xf6efdc, 0.13, 0.004, 0.006, 0, 0.058, -0.018, -0.25)];
  },
  pasta: () => [rod(0xf1eee4, 0.055, 0.05, 0, 0, 0, 0.1, 28), rod(0xd9803a, 0.088, 0.006, 0, 0.042, 0, 0.09),
    ...Array.from({ length: 16 }, (_, i) => paint(flat(new THREE.TorusGeometry(0.022 + (i % 3) * 0.008, 0.0042, 5, 14)).rotateX(Math.PI / 2 + Math.sin(i * 2.1) * 0.5).translate(Math.cos(i * 2.4) * 0.042, 0.053 + (i % 4) * 0.004, Math.sin(i * 2.4) * 0.042), i % 4 ? 0xeec46a : 0xe08a3c)),
    ball(0xc23a1e, 0.018, 0.02, 0.064, 0.01, 1, 0.6, 1), ball(0x4f8a34, 0.01, -0.03, 0.066, -0.02, 1, 0.5, 1)],
};
const made = new Map();
export function food(look, material) {
  if (!made.has(look)) made.set(look, mergeGeometries(LOOKS[look]().map(g => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k); return g; })));
  const m = new THREE.Mesh(made.get(look), material); m.castShadow = m.receiveShadow = true; return m;
}
