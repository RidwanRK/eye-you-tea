// Geometry kit: arched openings, walls with real holes, metric UVs, and a batcher that
// merges everything per material and per 100 m chunk (one draw call per pair).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------------------------------------------------------------- opening outlines
// o = {x, y, w, h, type: 'pointed'|'round'|'rect'|'circle'|'segment'|'quarter'|'bowl', k, rise, r, stem}  (wall-local metres, y up)
export function openingPoints(o, seg = 7) {
  const { x, y, w, h } = o, P = [];
  if (o.type === 'circle') {
    const cx = x + w / 2, cy = y + h / 2, r = w / 2;
    for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; P.push(new THREE.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r)); }
    return P;
  }
  if (o.type === 'rect') return [new THREE.Vector2(x, y), new THREE.Vector2(x + w, y), new THREE.Vector2(x + w, y + h), new THREE.Vector2(x, y + h)];
  if (o.type === 'segment') { // shallow brick arch: straight sides, curved head of height `rise`
    const rise = Math.min(o.rise ?? h * 0.35, h), R = (w * w / 4 + rise * rise) / (2 * rise), a = Math.asin(Math.min(1, w / 2 / R)), cy = y + h - R;
    if (h - rise > 0.02) P.push(new THREE.Vector2(x + w, y));
    for (let i = 0; i <= 10; i++) { const t = a - (i / 10) * 2 * a; P.push(new THREE.Vector2(x + w / 2 + Math.sin(t) * R, cy + Math.cos(t) * R)); }
    if (h - rise > 0.02) P.push(new THREE.Vector2(x, y));
    return P;
  }
  if (o.type === 'quarter') { // half an arch: upright on the right, curving down to the left (flip: the other way round)
    P.push(new THREE.Vector2(x + w, y));
    for (let i = 0; i < 12; i++) { const t = Math.PI / 2 * (1 + i / 12); P.push(new THREE.Vector2(x + w + Math.cos(t) * w, y + Math.sin(t) * h)); }
    P.push(new THREE.Vector2(x, y));
    return o.flip ? P.map(p => new THREE.Vector2(2 * x + w - p.x, p.y)).reverse() : P;
  }
  if (o.type === 'bowl') { // half circle hanging from a flat top (the mosque windows)
    // with a stem it runs on down to the foot of the wall, `stem` metres wide
    const c = x + w / 2, r = o.r || h, s = (o.stem || 0) / 2, turn = s ? Math.acos(s / (w / 2)) : 0;
    const arc = (t0, t1, n) => { for (let i = 0; i <= n; i++) { const t = t0 + (i / n) * (t1 - t0); P.push(new THREE.Vector2(c + Math.cos(t) * w / 2, y + h + Math.sin(t) * r)); } };
    if (!s) arc(Math.PI, Math.PI * 2, 28); else { arc(Math.PI, Math.PI + turn, 13); P.push(new THREE.Vector2(c - s, y), new THREE.Vector2(c + s, y)); arc(Math.PI * 2 - turn, Math.PI * 2, 13); }
    return P;
  }
  if (o.type === 'round') {
    const r = w / 2, ys = y + h - r;
    P.push(new THREE.Vector2(x + w, y));
    for (let i = 0; i <= seg * 2; i++) { const a = (i / (seg * 2)) * Math.PI; P.push(new THREE.Vector2(x + w / 2 + Math.cos(a) * r, ys + Math.sin(a) * r)); }
    P.push(new THREE.Vector2(x, y));
    return P;
  }
  // pointed (two-centred) arch, radius k * w
  const r = (o.k || 0.85) * w, rise = Math.sqrt(r * r - (r - w / 2) ** 2), ys = y + h - rise;
  const a0 = Math.atan2(rise, -(r - w / 2)); // angle of apex seen from the right-hand centre (x + r)
  P.push(new THREE.Vector2(x + w, y));
  // right side: centre at (x + w - r, ys), from angle 0 up to apex
  const cR = x + w - r, aApexR = Math.atan2(rise, w / 2 - (w - r));
  for (let i = 0; i <= seg; i++) { const a = (i / seg) * aApexR; P.push(new THREE.Vector2(cR + Math.cos(a) * r, ys + Math.sin(a) * r)); }
  // left side: centre at (x + r, ys), from apex down to angle PI
  const cL = x + r, aApexL = Math.PI - aApexR;
  for (let i = 1; i <= seg; i++) { const a = aApexL + (i / seg) * (Math.PI - aApexL); P.push(new THREE.Vector2(cL + Math.cos(a) * r, ys + Math.sin(a) * r)); }
  P.push(new THREE.Vector2(x, y));
  if (o.gap) { P[0].y = 0; P.push(new THREE.Vector2(o.gap, y), new THREE.Vector2(o.gap, 0)); } // the right part, from x = gap, runs on down to the ground: a way in
  void a0;
  return P;
}

// A course of bricks standing round the head of an arch, slightly proud of the wall.
export function archRing(o, band = 0.23, z = 0.025) {
  const all = openingPoints(o), P = all.length > 11 ? all.slice(1, -1) : all, n = P.length, pos = [], uv = []; // without the straight sides
  const out = P.map((p, i) => { // a step outwards, square to the curve
    const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], L = Math.hypot(b.x - a.x, b.y - a.y);
    return new THREE.Vector2(p.x + ((b.y - a.y) / L) * band, p.y - ((b.x - a.x) / L) * band);
  });
  let s = 0;
  for (let i = 0; i < n - 1; i++) {
    const a = P[i], b = out[i], c = out[i + 1], d = P[i + 1], e = s + c.distanceTo(b);
    pos.push(a.x, a.y, z, b.x, b.y, z, c.x, c.y, z, a.x, a.y, z, c.x, c.y, z, d.x, d.y, z); uv.push(s, 0, s, band, e, band, s, 0, e, band, e, 0);
    pos.push(b.x, b.y, z, b.x, b.y, 0, c.x, c.y, 0, b.x, b.y, z, c.x, c.y, 0, c.x, c.y, z); uv.push(s, 0, s, z, e, z, s, 0, e, z, e, 0);
    s = e;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}

// ---------------------------------------------------------------- metric UVs
export function metricUV(g, s = 1) {
  const p = g.attributes.position, n = g.attributes.normal;
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(p.count * 2), 2));
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ay >= ax && ay >= az) uv.setXY(i, p.getX(i) * s, p.getZ(i) * s);
    else if (ax >= az) uv.setXY(i, p.getZ(i) * s, p.getY(i) * s);
    else uv.setXY(i, p.getX(i) * s, p.getY(i) * s);
  }
  return g;
}

export function box(w, h, d) { return metricUV(new THREE.BoxGeometry(w, h, d).toNonIndexed()); }

export function cylinder(r, h, n = 24, open = true, r2 = r, from = 0, arc = Math.PI * 2) {
  const g = new THREE.CylinderGeometry(r2, r, h, n, 1, open, from, arc).toNonIndexed();
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * arc * r, uv.getY(i) * h);
  g.translate(0, h / 2, 0);
  return g;
}

// Faces turned inside out, to be seen from within (the underside of the Medical Centre's canopy).
// g: non-indexed.
export function inward(g) {
  const p = g.attributes.position.array, n = g.attributes.normal.array, uv = g.attributes.uv.array;
  for (let t = 0; t < p.length; t += 9) for (let j = 0; j < 3; j++) { [p[t + 3 + j], p[t + 6 + j]] = [p[t + 6 + j], p[t + 3 + j]]; [n[t + 3 + j], n[t + 6 + j]] = [n[t + 6 + j], n[t + 3 + j]]; }
  for (let t = 0; t < uv.length; t += 6) for (let j = 0; j < 2; j++) [uv[t + 2 + j], uv[t + 4 + j]] = [uv[t + 4 + j], uv[t + 2 + j]];
  for (let j = 0; j < n.length; j++) n[j] = -n[j]; return g;
}

// ---------------------------------------------------------------- walls
// A wall in local space: x along [0, len], y up [0, h], occupying z in [-t, 0] (z+ = outside).
export function wallGeometry(len, h, t, openings = [], { back = false } = {}) {
  const shape = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(len, 0), new THREE.Vector2(len, h), new THREE.Vector2(0, h)]);
  for (const o of openings) shape.holes.push(new THREE.Path(openingPoints(o)));
  let g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, curveSegments: 6 });
  g.translate(0, 0, -t);
  if (g.index) g = g.toNonIndexed();
  if (!back) g = dropFacing(g, 0, 0, -1);
  fixSideUV(g);
  return g;
}

export function glassGeometry(openings, z) {
  if (!openings.length) return null;
  const shapes = openings.map(o => new THREE.Shape(openingPoints(o)));
  const g = new THREE.ShapeGeometry(shapes, 4).toNonIndexed();
  g.translate(0, 0, z);
  return g;
}

// Remove triangles whose face normal points along (nx, ny, nz): e.g. the hidden back of a wall.
function dropFacing(g, nx, ny, nz) {
  const p = g.attributes.position.array, uv = g.attributes.uv.array, nrm = g.attributes.normal.array;
  const keepP = [], keepU = [], keepN = [];
  for (let i = 0; i < p.length; i += 9) {
    const vi = i / 3;
    const fx = nrm[i], fy = nrm[i + 1], fz = nrm[i + 2];
    if (fx * nx + fy * ny + fz * nz > 0.95) continue;
    keepP.push(...p.slice(i, i + 9)); keepN.push(...nrm.slice(i, i + 9)); keepU.push(...uv.slice(vi * 2, vi * 2 + 6));
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(keepP, 3));
  o.setAttribute('normal', new THREE.Float32BufferAttribute(keepN, 3));
  o.setAttribute('uv', new THREE.Float32BufferAttribute(keepU, 2));
  return o;
}

// Reveal faces inside openings: project UVs so bricks run the right way.
function fixSideUV(g) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const nz = Math.abs(n.getZ(i));
    if (nz > 0.9) { uv.setXY(i, p.getX(i), p.getY(i)); continue; }
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
    if (ay > ax) uv.setXY(i, p.getX(i), p.getZ(i)); else uv.setXY(i, p.getZ(i), p.getY(i));
  }
}

// Solid stretches of a wall at ground level (for collisions): openings starting at the ground, or marked `walk`, are walk-through.
export function groundSolids(len, openings) {
  const gaps = openings.filter(o => (o.y <= 0.05 || o.walk || o.gap) && o.type !== 'circle').map(o => [(o.gap ?? o.x) + 0.05, o.x + o.w - 0.05]).sort((a, b) => a[0] - b[0]);
  const out = []; let x = 0;
  for (const [a, b] of gaps) { if (a > x + 0.01) out.push([x, a]); x = Math.max(x, b); }
  if (x < len - 0.01) out.push([x, len]);
  return out;
}

// Matrix that places wall-local space on a footprint edge A->B (map coords, CCW polygon: outside is to the right).
export function edgeMatrix(ax, ay, bx, by, base = 0) {
  const L = Math.hypot(bx - ax, by - ay), dx = (bx - ax) / L, dy = (by - ay) / L;
  const X = new THREE.Vector3(dx, 0, -dy), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(dy, 0, dx);
  return new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(ax, base, -ay);
}

// ---------------------------------------------------------------- batching
// Ground, paint, signs and small things that throw no shadow worth drawing.
const FLAT = new Set(['lines', 'herring', 'pane', 'tube', 'terrazzo', 'litter', 'chain', 'chainEnd', 'chainSide', 'grass', 'field', 'ground', 'asphalt', 'pavers', 'path', 'earth', 'court', 'courtRed', 'courtSlab', 'plaza', 'board', 'boardIn', 'boardLit', 'stain', 'blossom', 'courtDirt', 'oldSlab', 'pondFloor', 'soil',
  'marigold', 'redflower', 'map', 'mural', 'lamp', 'led', 'glow', 'glass', 'glassDim', 'nuFacade', 'hallSign', 'mosqueSign', 'audSign', 'lakeSign', 'parkSign', 'middleSign', 'solarSign', 'busSign', 'sign', 'acad3Sign', 'acadFloor', 'acadTrim', 'acadDoor', 'flashing', 'soffit', 'ramp', 'apron', 'medSign', 'medPlate', 'laundrySign']);
// Things there are only a few of: grouped over a wider area, so that they cost fewer draw calls.
const WIDE = new Set(['board', 'oicFlags', 'boardLit', 'stain', 'blossom', 'courtDirt', 'courtSlab', 'plaza', 'greenDoor', 'redleaf', 'marigold', 'redflower', 'bin', 'mirror', 'redroof', 'steel', 'pole', 'chain', 'chainEnd', 'chainSide', 'mesh', 'lattice', 'soil', 'cream', 'sheet', 'binBlue']);
export class Batch {
  constructor(chunk = 100) { this.chunk = chunk; this.parts = new Map(); }
  add(mat, geom, matrix) {
    if (!geom) return;
    let g = geom.index ? geom.toNonIndexed() : geom;
    if (matrix) g.applyMatrix4(matrix);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) metricUV(g);
    g.computeBoundingBox();
    const c = g.boundingBox.getCenter(new THREE.Vector3());
    const size = WIDE.has(mat) ? this.chunk * 3 : this.chunk, key = `${mat}|${Math.floor(c.x / size)}|${Math.floor(c.z / size)}`;
    if (!this.parts.has(key)) this.parts.set(key, []);
    this.parts.get(key).push(g);
  }
  build(materials, { shadows = true } = {}) {
    const group = new THREE.Group();
    for (const [key, list] of this.parts) {
      const mat = key.split('|')[0];
      const g = mergeGeometries(list, false);
      if (!g) continue;
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, materials[mat]); m.name = mat;
      m.castShadow = shadows && !FLAT.has(mat);
      m.userData.noAO = mat === 'pane' || mat === 'chain' || mat === 'chainEnd' || mat === 'chainSide' || mat === 'stain'; // clear glass, wire
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      group.add(m);
    }
    this.parts.clear();
    return group;
  }
}
