// The campus cats, after the "Everything in IUT Campus" video: asleep on the red mat, loafing on stacked bottles and in the
// low arches, waiting for scraps in the dining hall, or out for a stroll. Where a cat is depends only on the clock, so all
// players see the same cat in the same place. They are drawn from four shapes repeated many times (four draw calls).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ccw, clamp } from './util.js';
import { frame as cdsFrame } from './cds.js';
import { frame } from './plaza.js';
import { CAT_SCRAPS } from './rooms.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), RANGE = 55, SPEED = 0.55;

// ---------------------------------------------------------------- who they are
// coat: main colour, second colour, how much of it in patches (0..1), stripes, white belly and paws; eyes: left, right
const TAN = 0x8f7a5e, WHITE = 0xc4bcae, BLACK = 0x17171a, ORANGE = 0xb9733a, BROWN = 0x54402f, GREY = 0x7d776c;
const GREEN = 0x8fa03a, AMBER = 0xb98a2a, BLUE = 0x7fa6d6;
function cast(data) {
  const by = id => ccw(data.buildings.find(b => b.id === id).poly), kind = k => ccw(data.buildings.find(b => b.kind === k).poly), none = { batch: null, col: null };
  const shop = cdsFrame(kind('student')).at, caf = frame(by('caf'), 39, 39.5, none).at, adm = frame(by('adm'), 48, 18, none).at, S = 0.6, C = 0.912, [cu, cv] = CAT_SCRAPS;
  // stops: [place, height, pose, seconds, way it faces as a map vector]; one stop is a cat that stays where it is; arch: lies in an opening of a wall, within reach from both sides
  return [
    { size: 0.8, coat: [TAN, BROWN, 0, 0.55, 1], eyes: [AMBER, AMBER], stops: [[[134, 15.25], 0.02, 'sit', 14, [0, -1]], [[147, 15.95], 0.02, 'stand', 4], [[158.6, 16.5], 0.02, 'sit', 18, [0.3, -1]], [[149, 16.05], 0.02, 'loaf', 25, [0.2, -1]]] }, // along the edge of the field
    { arch: true, size: 0.75, coat: [0xb9ac94, 0x8a7a62, 0.25, 0.2, 1], eyes: [AMBER, AMBER], stops: [[shop(7.55, 0.24), 0.745, 'loaf', 1, [0.9, -0.35]]] },                // in the low arch of the CDS
    { size: 0.8, coat: [TAN, BROWN, 0, 0.5, 1], eyes: [GREEN, GREEN], stops: [[[203, -9], 0.03, 'sit', 1, [0.8, -0.6]]] },                                       // watching the match
    { size: 0.95, coat: [WHITE, BROWN, 0.32, 0, 0], eyes: [GREEN, GREEN], stops: [[shop(16.5, 21.0), S + 0.02, 'sleep', 1, [1, 0.1]]] },                         // on the red mat
    { size: 0.8, coat: [BLACK, WHITE, 0.3, 0, 1], eyes: [GREEN, GREEN], stops: [[shop(17.7, 21.02), S + 0.02, 'sleep', 1, [0.8, -0.5]]] },
    { size: 0.95, coat: [WHITE, ORANGE, 0.5, 0, 0], eyes: [AMBER, AMBER], stops: [[shop(8.85, 22.36), S + 0.5, 'loaf', 1, [1, -0.1]]] },                         // on the bottles
    { size: 0.8, coat: [0x6f5f49, 0x3a2e22, 0, 0.6, 0], eyes: [AMBER, AMBER], stops: [[shop(10.95, 22.36), S + 0.75, 'sleep', 1, [0.9, -0.3]]] },
    { size: 0.95, coat: [WHITE, BLACK, 0.4, 0, 0], eyes: [GREEN, BLUE], stops: [[shop(13.3, 2.2), S, 'sit', 1, [0.7, -0.7]]] },                                   // one green eye, one blue
    { size: 0.9, coat: [WHITE, ORANGE, 0.55, 0, 0], eyes: [AMBER, AMBER], stops: [[caf(cu - 0.42, cv + 0.02), C, 'eat', 1, [1, 0.05]]] },                        // round the scraps
    { size: 0.62, coat: [WHITE, GREY, 0.5, 0.2, 0], eyes: [GREEN, GREEN], stops: [[caf(cu + 0.4, cv + 0.42), C, 'eat', 1, [-0.6, -0.8]]] },
    { size: 0.6, coat: [WHITE, BROWN, 0.5, 0.2, 0], eyes: [GREEN, GREEN], stops: [[caf(cu + 0.55, cv - 0.5), C, 'sit', 1, [-0.8, 0.5]]] },
    { size: 0.7, coat: [ORANGE, WHITE, 0.25, 0.4, 1], eyes: [AMBER, AMBER], stops: [[caf(8.4, 7), C, 'sit', 9, [1, 0.3]], [caf(8.3, 14.6), C, 'stand', 3], [caf(8.5, 20.9), C, 'sit', 11, [1, -0.2]], [caf(11.6, 21.7), C, 'loaf', 20, [0, -1]], [caf(8.5, 20.9), C, 'stand', 2]] },
    { size: 1, coat: [BLACK, WHITE, 0.32, 0, 1], eyes: [GREEN, GREEN], stops: [[[110.55, 84.5], 0.05, 'loaf', 1, [-1, -0.4]]] },                                 // in the hall corridor
    { size: 0.95, coat: [0x9c8a66, 0x5f4a30, 0, 0.5, 1], eyes: [GREEN, GREEN], stops: [[adm(14.6, 9), 0.31, 'sit', 12, [0.2, 1]], [adm(24, 9.2), 0.31, 'stand', 3], [adm(31.5, 9), 0.31, 'loaf', 22, [0, -1]], [adm(24, 8.6), 0.31, 'sit', 6, [0, -1]]] },
    { size: 0.9, coat: [GREY, 0x3d3a36, 0, 0.6, 1], eyes: [AMBER, AMBER], stops: [[[60, 106.8], 0.03, 'sit', 10, [1, 0]], [[78, 107.65], 0.03, 'stand', 3], [[97, 108.6], 0.03, 'sit', 15, [-1, 0.2]]] }, // garden path between the halls
    { size: 1, coat: [WHITE, GREY, 0.55, 0.1, 0], eyes: [AMBER, AMBER], stops: [[[50.4, -13], 0.04, 'loaf', 24, [0.6, -1]], [[51.6, 1], 0.04, 'stand', 3], [[49.6, 13], 0.04, 'sit', 14, [1, -0.3]], [[51.6, 1], 0.04, 'sit', 7, [-1, 0]]] }, // across the plaza
  ];
}

// ---------------------------------------------------------------- shapes
// aFix: a fixed colour and what it is (0 fur, 1 this colour, 2 left eye, 3 right eye); aBelly: 1 where the white shows
function dress(g, fix = [0, 0, 0, 0], belly = () => 0) {
  if (g.index) g = g.toNonIndexed(); g.deleteAttribute('uv'); const n = g.attributes.position.count, p = g.attributes.position, a = new Float32Array(n * 4), b = new Float32Array(n);
  for (let i = 0; i < n; i++) { a.set(fix, i * 4); b[i] = belly(p.getX(i), p.getY(i), p.getZ(i)); }
  g.setAttribute('aFix', new THREE.BufferAttribute(a, 4)); g.setAttribute('aBelly', new THREE.BufferAttribute(b, 1)); return g;
}
function loft(rings, n = 12) { // a skin over oval rings [z, y, rx, ry]
  const pos = [], idx = []; for (const [z, y, rx, ry] of rings) for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; pos.push(Math.sin(a) * rx, y + Math.cos(a) * ry, z); }
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + (i + 1) % n; idx.push(a, a + n, b, b, a + n, b + n); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const ball = (rx, ry, rz, x = 0, y = 0, z = 0, w = 12, h = 9) => new THREE.SphereGeometry(1, w, h).scale(rx, ry, rz).translate(x, y, z);
const TORSO = () => dress(loft([[0, 0, 0.004, 0.004], [0.02, 0, 0.034, 0.04], [0.1, 0, 0.061, 0.073], [0.25, -0.002, 0.071, 0.083], [0.45, -0.005, 0.071, 0.083], [0.65, -0.002, 0.065, 0.077], [0.82, 0.002, 0.057, 0.072], [0.93, 0.005, 0.046, 0.06], [1, 0.008, 0.02, 0.03], [1.02, 0.008, 0.003, 0.003]], 14), undefined, (x, y, z) => clamp((-y - 0.015) / 0.03, 0, 1) * (z > 0.06 ? 1 : 0));
const LIMB = () => dress(loft([[-0.03, 0, 0.3, 0.3], [0, 0, 0.95, 0.95], [0.3, 0, 0.98, 0.98], [0.7, 0, 0.82, 0.82], [1, 0, 0.72, 0.72], [1.04, 0, 0.25, 0.25]], 9), undefined, (x, y, z) => clamp((z - 0.1) * 3, 0, 1));
const BLOB = () => dress(ball(1, 1, 1), undefined, () => 1);
function HEAD() { // looks along +z, centre of the skull at the origin
  const ear = s => new THREE.ConeGeometry(0.024, 0.056, 5, 1).scale(1, 1, 0.5).rotateZ(-s * 0.28).rotateX(-0.08).translate(s * 0.036, 0.062, -0.008);
  const parts = [
    dress(ball(0.055, 0.05, 0.056), undefined, (x, y, z) => clamp((z - 0.012 - Math.max(0, y) * 1.1) / 0.02, 0, 1) * clamp(1.4 - Math.abs(x) * 26, 0, 1)),
    dress(ball(0.027, 0.02, 0.026, 0, -0.018, 0.048), undefined, () => 1), dress(ball(0.007, 0.005, 0.005, 0, -0.008, 0.073, 7, 5), [0.55, 0.26, 0.25, 1]),
  ];
  for (const s of [-1, 1]) {
    parts.push(dress(ear(s)), dress(ear(s).scale(0.62, 0.78, 0.6).translate(s * 0.0135, 0.0125, 0.0085), [0.5, 0.33, 0.3, 1]));
    parts.push(dress(ball(0.0125, 0.0115, 0.007, s * 0.0245, 0.009, 0.0475, 10, 7), [0, 0, 0, s < 0 ? 2 : 3]), dress(ball(0.0042, 0.009, 0.004, s * 0.0262, 0.009, 0.0522, 7, 5), [0.015, 0.015, 0.015, 1]));
    for (const a of [-0.16, 0.02, 0.2]) parts.push(dress(new THREE.BoxGeometry(0.052, 0.0007, 0.0007).translate(0.026, 0, 0).rotateZ(a).rotateY(s > 0 ? 0.25 : Math.PI - 0.25).translate(s * 0.02, -0.018, 0.06), [0.8, 0.78, 0.74, 1]));
  }
  return mergeGeometries(parts);
}
export function furMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
  m.userData.macro = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aFix; attribute float aBelly; attribute vec3 iA, iB, iL, iR; attribute vec4 iP;\nvarying vec4 vFix; varying vec3 vFur, vA, vB, vEye; varying vec4 vP; varying float vBelly;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vFix = aFix; vBelly = aBelly * iP.w; vA = iA; vB = iB; vP = iP; vEye = aFix.w > 2.5 ? iR : iL;
        vFur = position * vec3( length( instanceMatrix[0].xyz ), length( instanceMatrix[1].xyz ), length( instanceMatrix[2].xyz ) );`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec4 vFix; varying vec3 vFur, vA, vB, vEye; varying vec4 vP; varying float vBelly;
        float fh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float fn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(mix(fh(i), fh(i+vec3(1,0,0)), f.x), mix(fh(i+vec3(0,1,0)), fh(i+vec3(1,1,0)), f.x), f.y), mix(mix(fh(i+vec3(0,0,1)), fh(i+vec3(1,0,1)), f.x), mix(fh(i+vec3(0,1,1)), fh(i+vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (vFix.w > 1.5) diffuseColor.rgb = vEye; else if (vFix.w > 0.5) diffuseColor.rgb = vFix.rgb; else {
          vec3 q = vFur + vP.x; vec3 fur = mix(vA, vB, smoothstep(0.0, 0.05, fn(q * 15.0) * 0.8 + fn(q * 36.0) * 0.2 - mix(0.95, 0.12, vP.y)));
          float band = smoothstep(0.1, 0.75, sin(vFur.z * 165.0 + fn(q * 24.0) * 5.0)); fur = mix(fur, vB, band * vP.z * 0.8);
          fur = mix(fur, vec3(0.56, 0.52, 0.46), vBelly * 0.9 * step(0.0001, vP.w)); fur *= 0.86 + 0.28 * fn(vec3(q.xy * 420.0, q.z * 130.0)); diffuseColor.rgb = fur; }`);
  };
  m.onBeforeCompile = s => m.userData.macro(s); return m;
}

// ---------------------------------------------------------------- postures
// The joints of a full-grown cat in metres: x to its left, y up, z ahead. R rump, C chest, H head, T tail, F and B: front and
// back legs as [hip, foot] for the left side; tilt: the head looks down by this angle; thigh: centre and size.
const POSE = {
  stand: { R: [0, 0.235, -0.17], C: [0, 0.23, 0.15], H: [0, 0.315, 0.225], tilt: 0.05, F: [[0.034, 0.2, 0.12], [0.034, 0.014, 0.13]], B: [[0.036, 0.215, -0.14], [0.038, 0.014, -0.165]], T: [[0, 0.255, -0.17], [0, 0.265, -0.27], [0, 0.235, -0.35], [0, 0.23, -0.43], [0, 0.27, -0.5]], thigh: [[0.032, 0.19, -0.135], [0.03, 0.062, 0.05]] },
  sit: { R: [0, 0.09, -0.115], C: [0, 0.265, 0.035], H: [0, 0.37, 0.075], tilt: 0.04, F: [[0.034, 0.2, 0.055], [0.03, 0.014, 0.1]], B: [[0.05, 0.09, -0.08], [0.062, 0.014, 0.055]], T: [[0, 0.05, -0.16], [0.09, 0.022, -0.19], [0.155, 0.02, -0.11], [0.15, 0.02, 0], [0.1, 0.02, 0.09]], thigh: [[0.05, 0.075, -0.055], [0.036, 0.062, 0.078]] },
  loaf: { R: [0, 0.085, -0.155], C: [0, 0.098, 0.125], H: [0, 0.2, 0.185], tilt: 0.08, F: [[0.034, 0.07, 0.1], [0.028, 0.016, 0.175]], B: [[0.05, 0.075, -0.11], [0.066, 0.014, -0.01]], T: [[0, 0.07, -0.175], [0.09, 0.022, -0.19], [0.14, 0.02, -0.11], [0.15, 0.02, -0.01], [0.13, 0.02, 0.09]], thigh: [[0.05, 0.068, -0.09], [0.034, 0.055, 0.078]] },
  sleep: { R: [0.02, 0.078, -0.145], C: [-0.01, 0.082, 0.115], H: [0.045, 0.064, 0.175], tilt: 0.5, turn: 0.9, F: [[0.03, 0.06, 0.09], [0.05, 0.014, 0.15]], B: [[0.05, 0.07, -0.1], [0.085, 0.014, 0.01]], T: [[0.02, 0.06, -0.165], [0.1, 0.022, -0.17], [0.15, 0.02, -0.08], [0.15, 0.02, 0.03], [0.11, 0.02, 0.12]], thigh: [[0.05, 0.062, -0.08], [0.034, 0.05, 0.075]] },
  eat: { R: [0, 0.205, -0.17], C: [0, 0.135, 0.13], H: [0, 0.075, 0.235], tilt: 0.75, F: [[0.036, 0.12, 0.1], [0.042, 0.014, 0.15]], B: [[0.038, 0.18, -0.14], [0.045, 0.014, -0.12]], T: [[0, 0.215, -0.17], [0, 0.17, -0.27], [0.02, 0.1, -0.34], [0.04, 0.06, -0.42], [0.09, 0.05, -0.48]], thigh: [[0.034, 0.15, -0.125], [0.032, 0.066, 0.055]] },
};
POSE.walk = POSE.stand;
const flat = p => [p.R, p.C, p.H, [p.tilt, p.turn || 0, 0], ...p.F, ...p.B, ...p.T, ...p.thigh], FLAT = Object.fromEntries(Object.entries(POSE).map(([k, p]) => [k, flat(p)]));
const mixed = (a, b, t) => FLAT[a].map((p, i) => p.map((x, j) => x + (FLAT[b][i][j] - x) * t));
const NAMES = ['iA', 'iB', 'iL', 'iR', 'iP'], ease = (v, d) => { const q = clamp(v / d, 0, 1); return q * q * (3 - 2 * q); };

const turn0 = (p, was) => Math.atan2(Math.sin(p.a - was.a), Math.cos(p.a - was.a));

export class Cats {
  constructor(data, M, still) {
    this.still = still; this.group = new THREE.Group(); this.list = cast(data).map((c, i) => this.plan(c, i)); const n = this.list.length;
    const make = (g, per) => {
      for (const k of NAMES) { const size = k === 'iP' ? 4 : 3; g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * per * size), size)); }
      const o = new THREE.InstancedMesh(g, M.fur, n * per); o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; o.count = 0; this.group.add(o); return o;
    };
    this.torso = make(TORSO(), 1); this.head = make(HEAD(), 1); this.limb = make(LIMB(), 13); this.blob = make(BLOB(), 6);
    this.m = new THREE.Matrix4(); this.w = new THREE.Matrix4();
  }
  // The round a cat makes: stay, walk, stay, ... as pieces with their length in seconds.
  plan(c, i) {
    const col = h => new THREE.Color(h).toArray(), dir = (dx, dy) => Math.atan2(dx, -dy), n = c.stops.length, parts = []; let total = 0;
    c.stops.forEach(([p, h, pose, wait, face], k) => {
      const [q, h1] = c.stops[(k + 1) % n], d = [q[0] - p[0], q[1] - p[1]], L = Math.hypot(...d), way = L ? dir(...d) : 0;
      parts.push({ pose, from: p, to: p, h0: h, h1: h, dur: wait, a: face ? dir(...face) : null, way });
      if (n > 1) parts.push({ pose: 'walk', from: p, to: q, h0: h, h1, dur: L / (SPEED * (0.55 + 0.45 * c.size)), a: way });
    });
    parts.forEach((p, k) => { if (p.a === null) p.a = parts[(k + parts.length - 1) % parts.length].a ?? p.way; p.t0 = total; total += p.dur; });
    return { ...c, parts, total, seed: i * 7.31 + 1.7, A: col(c.coat[0]), B: col(c.coat[1]), L: col(c.eyes[0]), R: col(c.eyes[1]), look: 0, nod: 0, at: null, purr: 0, calm: 0 }; // at: where it is now, or null far away; purr: seconds left (stroked), calm: that eased, 0..1
  }
  update(dt, cam, player) {
    const now = this.still ? 0 : Date.now() / 1000, k = { torso: 0, head: 0, limb: 0, blob: 0 };
    this.purring = 0; // how loud the purring is where I stand, 0..1
    for (const c of this.list) {
      c.purr = Math.max(0, c.purr - dt); c.calm += ((c.purr > 0 ? 1 : 0) - c.calm) * (1 - Math.exp(-dt * 3)); c.at = null;
      const t = (now + c.seed * 11) % c.total, n = c.parts.length; let i = 0; while (i < n - 1 && t >= c.parts[i + 1].t0) i++;
      const p = c.parts[i], was = c.parts[(i + n - 1) % n], s = t - p.t0, f = p.dur ? s / p.dur : 0, x = p.from[0] + (p.to[0] - p.from[0]) * f, y = p.from[1] + (p.to[1] - p.from[1]) * f;
      if (Math.hypot(x - cam.x, y + cam.z) > RANGE || cam.y > 30) continue;
      const h = p.h0 + (p.h1 - p.h0) * f; const a = was.a + turn0(p, was) * ease(s, 0.7), pose = mixed(was.pose, p.pose, n > 1 ? ease(s, 0.8) : 1); c.at = { x, y, h, a, pose, kind: p.pose };
      this.purring = Math.max(this.purring, c.calm * clamp(1 - (Math.hypot(x - player.x, y - player.y, h - player.h) - 1.2) / 5, 0, 1));
      const walk = p.pose === 'walk' ? ease(s, 0.4) * ease(p.dur - s, 0.4) : 0;
      this.draw(c, k, { x, y, h, a, pose, walk, kind: p.pose, now, dt }, player);
    }
    for (const name of Object.keys(k)) { const o = this[name]; o.count = k[name]; o.visible = k[name] > 0; if (!k[name]) continue; o.instanceMatrix.needsUpdate = true; for (const a of NAMES) o.geometry.attributes[a].needsUpdate = true; }
  }
  // Someone standing at x, y, h and facing `heading` pets the cat in front of them, which purrs: where their hand goes, as
  // three points of its fur (top of the head, shoulders, hips) in their own space (x left, y up, z ahead), or null.
  stroked(x, y, h, heading) {
    const sin = Math.sin(heading), cos = Math.cos(heading); let best = null, d = 1.5;
    for (const c of this.list) {
      const q = c.at; if (!q || q.kind === 'walk' || Math.abs(q.h - h) > 1.3) continue;
      const k = Math.hypot(q.x - x, q.y - y); if (k < d && (q.x - x) * sin - (q.y - y) * cos > 0) { d = k; best = c; }
    }
    if (!best) return null;
    best.purr = 2.5;
    const q = best.at, [R, C, H] = q.pose, s = Math.sin(q.a), c = Math.cos(q.a), ty = R[1] - C[1], tz = R[2] - C[2], L = Math.hypot(ty, tz), ny = -tz / L * 0.08, nz = ty / L * 0.08; // n: out of its back
    return [[H[0], H[1] + 0.05, H[2] - 0.01], [C[0], C[1] + ny, C[2] + nz], [C[0] + (R[0] - C[0]) * 0.8, C[1] + ty * 0.8 + ny, C[2] + tz * 0.8 + nz]].map(([px, py, pz]) => {
      const dx = q.x + best.size * (px * c + pz * s) - x, dy = q.y + best.size * (px * s - pz * c) - y;
      return [dx * cos + dy * sin, q.h + best.size * py - h, dx * sin - dy * cos];
    });
  }
  put(name, k, c, belly = c.coat[4], stripes = c.coat[3], shut = false) { // one more copy of a shape, with this cat's colours
    const o = this[name], i = k[name]++, g = o.geometry.attributes; o.setMatrixAt(i, this.m);
    g.iA.array.set(c.A, i * 3); g.iB.array.set(c.B, i * 3); g.iL.array.set(shut ? c.A : c.L, i * 3); g.iR.array.set(shut ? c.A : c.R, i * 3); g.iP.array.set([c.seed, c.coat[2], stripes, belly], i * 4);
  }
  draw(c, k, q, player) {
    const W = this.w.makeRotationY(q.a).scale(V(c.size, c.size, c.size)).setPosition(q.x, q.h, -q.y), asleep = q.kind === 'sleep', breath = Math.sin(q.now * (asleep ? 1.5 : 2.4) + c.seed), v = p => V(...p);
    const span = (name, a, b, r, belly, up = V(0, 1, 0), stripes) => { // a shape laid from joint a to joint b, r wide
      const Z = b.clone().sub(a), X = V(0, 0, 0).crossVectors(up, Z).normalize(), Y = V(0, 0, 0).crossVectors(Z, X).normalize(); this.m.makeBasis(X.multiplyScalar(r), Y.multiplyScalar(r), Z).setPosition(a).premultiply(W); this.put(name, k, c, belly, stripes);
    };
    const [R, C, H, [tilt, turn], fh, ff, bh, bf, ...rest] = q.pose, T = rest.slice(0, 5).map(v), [hc, hs] = rest.slice(5), pace = q.walk, stride = 0.24, beat = pace ? q.now * SPEED * (0.55 + 0.45 * c.size) / (stride * c.size) : 0, bob = pace * Math.sin(beat * 12.566) * 0.004;
    const rump = v(R).add(V(0, bob, 0)), chest = v(C).add(V(0, -bob, 0)), head = v(H).add(V(0, bob, 0)); span('torso', rump, chest, 1 + breath * (0.012 + 0.014 * c.calm), undefined, C[1] - R[1] > 0.1 ? V(0, 0.6, -0.8) : V(0, 1, 0));
    // the head: turns to you when you come close
    let look = Math.sin(q.now * 0.31 + c.seed) * Math.sin(q.now * 0.13 + c.seed * 2) * 0.7 * (1 - pace), nod = 0; const dx = player.x - q.x, dy = player.y - q.y, d = Math.hypot(dx, dy);
    if (d < 5 && !pace) { const a = Math.atan2(dx, -dy) - q.a, w = Math.atan2(Math.sin(a), Math.cos(a)); if (Math.abs(w) < 2) { look = clamp(w, -1.25, 1.25); nod = -clamp(Math.atan2(1.3 + player.h - q.h, Math.max(0.5, d)), 0, 0.75); } }
    nod -= 0.12 * c.calm; // chin up
    if (asleep || q.kind === 'eat') { look = 0; nod = asleep ? 0 : Math.sin(q.now * 5 + c.seed) * 0.09; }
    look *= 1 - 0.75 * c.calm; // still under the hand
    const e = 1 - Math.exp(-q.dt * 5); c.look += (look - c.look) * e; c.nod += (nod - c.nod) * e;
    span('limb', chest.clone().add(V(0, 0.012, -0.035)), head.clone().add(V(0, -0.012, -0.012)), 0.046, 0);
    this.m.makeRotationFromEuler(new THREE.Euler(tilt + c.nod, c.look + turn, turn * 0.35, 'YXZ')).setPosition(head).premultiply(W); this.put('head', k, c, c.coat[4], c.coat[3], asleep || c.calm > 0.5);
    // legs: two bones each, the foot follows the step
    const leg = (hip, foot, s, back, phase) => {
      const h = v(hip), f = v(foot); h.x *= s; f.x *= s;
      if (pace) { const u = (beat + phase) % 1, on = 0.62; f.z += pace * stride * (u < on ? 0.5 - u / on : -0.5 + (u - on) / (1 - on)) * 0.9; if (u >= on) f.y += pace * Math.sin((u - on) / (1 - on) * Math.PI) * 0.032; }
      const up = f.clone().add(V(0, 0.008, 0)), mid = h.clone().lerp(up, 0.5), D = h.distanceTo(up), bone = 0.108, bend = Math.sqrt(Math.max(0.0004, bone * bone - D * D / 4)); mid.z += (back ? 1 : -1) * Math.min(bend, 0.05) * (back ? 0.75 : 0.6); mid.y = Math.max(0.02, mid.y);
      span('limb', h, mid, back ? 0.024 : 0.021, 0, V(0, 0, 1)); span('limb', mid, up, 0.0165, c.coat[4], V(0, 0, 1)); this.m.makeScale(0.0185, 0.014, 0.027).setPosition(f.x, f.y, f.z + 0.01).premultiply(W); this.put('blob', k, c);
    };
    for (const s of [-1, 1]) { leg(fh, ff, s, false, s < 0 ? 0.25 : 0.75); leg(bh, bf, s, true, s < 0 ? 0 : 0.5); this.m.makeScale(...hs).setPosition(hc[0] * s, hc[1], hc[2]).premultiply(W); this.put('blob', k, c, 0); }
    // tail: sways a little, more at the tip
    T.forEach((p, i) => { const s = i * i * 0.0055 * (asleep ? 0.1 : 1); p.x += Math.sin(q.now * 1.7 + c.seed - i * 0.5) * s; if (q.kind === 'walk' || q.kind === 'stand') p.y += Math.sin(q.now * 1.1 + c.seed - i * 0.4) * s * 0.6; });
    for (let i = 0; i < 4; i++) span('limb', T[i], T[i + 1], 0.0165 - i * 0.0016, 0);
  }
}
