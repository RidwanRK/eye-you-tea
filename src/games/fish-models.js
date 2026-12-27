// The fish one can catch (shared/fish.js), made in code: a body lofted through the outline of its kind, a skin drawn on a
// canvas (scales, gill cover, eye, markings), fins with rays, and a tail that beats. One unit long, nose towards +z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAIL = 0.8; // where along it (0 the nose, 1 the end) the body ends and the tail fin begins
// top, bottom, wide: [along, half height or width] from the nose to the tail; fins: [from, to, heights along it], as far
// back as they lean (rake); tail: 'fork' (how deep) or 'round'; skin: back, side and belly colours
const LOOKS = {
  Puti: { top: [[0, 0.005], [0.08, 0.06], [0.2, 0.12], [0.34, 0.158], [0.5, 0.13], [0.68, 0.065], [0.8, 0.045]], bottom: [[0, 0.01], [0.08, 0.05], [0.2, 0.1], [0.36, 0.135], [0.5, 0.115], [0.68, 0.055], [0.8, 0.04]], wide: 0.06,
    dorsal: [0.34, 0.5, [0.03, 0.13, 0.08, 0.04]], anal: [0.56, 0.66, [0.02, 0.07, 0.03]], fork: 0.6, skin: ['#6f7a68', '#cfd6cf', '#f2f3ec'], fin: '#c9b98a', scales: 22, mark: 'spot' },
  Tilapia: { top: [[0, 0.01], [0.07, 0.07], [0.18, 0.15], [0.34, 0.195], [0.5, 0.17], [0.68, 0.085], [0.8, 0.06]], bottom: [[0, 0.015], [0.08, 0.07], [0.2, 0.125], [0.38, 0.15], [0.52, 0.13], [0.68, 0.07], [0.8, 0.055]], wide: 0.075,
    dorsal: [0.22, 0.68, [0.05, 0.075, 0.08, 0.085, 0.1, 0.13, 0.04]], anal: [0.54, 0.68, [0.04, 0.09, 0.03]], fork: 0.05, skin: ['#3f4438', '#8b8f7c', '#d8d5c0'], fin: '#6e6a5c', scales: 24, mark: 'bars' },
  Mrigel: { top: [[0, 0.015], [0.06, 0.045], [0.18, 0.085], [0.36, 0.115], [0.52, 0.1], [0.7, 0.06], [0.8, 0.045]], bottom: [[0, 0.02], [0.06, 0.04], [0.2, 0.07], [0.38, 0.085], [0.54, 0.075], [0.7, 0.045], [0.8, 0.04]], wide: 0.062,
    dorsal: [0.33, 0.5, [0.05, 0.12, 0.08, 0.05]], anal: [0.62, 0.7, [0.03, 0.075, 0.03]], fork: 0.8, skin: ['#5a6157', '#b9bdb0', '#efeee4'], fin: '#c08a5c', scales: 34 },
  Rui: { top: [[0, 0.01], [0.06, 0.05], [0.18, 0.1], [0.34, 0.135], [0.52, 0.115], [0.7, 0.065], [0.8, 0.05]], bottom: [[0, 0.015], [0.06, 0.045], [0.2, 0.085], [0.38, 0.105], [0.54, 0.09], [0.7, 0.05], [0.8, 0.045]], wide: 0.072,
    dorsal: [0.32, 0.51, [0.05, 0.13, 0.09, 0.055]], anal: [0.62, 0.7, [0.03, 0.085, 0.035]], fork: 0.75, skin: ['#4a4a3c', '#b79a78', '#f0e6d2'], fin: '#b4553a', scales: 32, mark: 'red' },
  Shol: { top: [[0, 0.012], [0.05, 0.035], [0.14, 0.055], [0.3, 0.072], [0.5, 0.07], [0.7, 0.05], [0.8, 0.04]], bottom: [[0, 0.02], [0.06, 0.04], [0.16, 0.056], [0.32, 0.068], [0.5, 0.062], [0.7, 0.045], [0.8, 0.036]], wide: 0.064,
    dorsal: [0.3, 0.78, [0.03, 0.055, 0.06, 0.06, 0.06, 0.06, 0.03]], anal: [0.46, 0.77, [0.025, 0.045, 0.045, 0.045, 0.025]], fork: 0, skin: ['#2a2a20', '#5c5a43', '#cfc6a4'], fin: '#3c3a2c', scales: 44, mark: 'blotch' },
  Katla: { top: [[0, 0.03], [0.06, 0.085], [0.17, 0.145], [0.32, 0.185], [0.5, 0.15], [0.69, 0.08], [0.8, 0.055]], bottom: [[0, 0.03], [0.06, 0.07], [0.2, 0.12], [0.36, 0.145], [0.52, 0.12], [0.69, 0.06], [0.8, 0.05]], wide: 0.098,
    dorsal: [0.33, 0.54, [0.06, 0.15, 0.11, 0.06]], anal: [0.62, 0.7, [0.035, 0.09, 0.035]], fork: 0.7, skin: ['#3b4042', '#9aa09b', '#ece9dd'], fin: '#4a4a48', scales: 26 },
  Boal: { top: [[0, 0.015], [0.05, 0.035], [0.14, 0.06], [0.26, 0.085], [0.42, 0.075], [0.65, 0.05], [0.8, 0.025]], bottom: [[0, 0.025], [0.05, 0.045], [0.15, 0.08], [0.28, 0.1], [0.4, 0.07], [0.65, 0.045], [0.8, 0.022]], wide: 0.068,
    dorsal: [0.27, 0.31, [0.02, 0.075, 0.02]], anal: [0.4, 0.79, [0.04, 0.065, 0.06, 0.055, 0.045, 0.02]], fork: 0.7, skin: ['#4c5350', '#a8aea6', '#efefe8'], fin: '#7c7f76', scales: 0, mark: 'cat' },
  Chitol: { top: [[0, 0.012], [0.05, 0.035], [0.14, 0.07], [0.24, 0.155], [0.36, 0.18], [0.55, 0.12], [0.72, 0.055], [0.8, 0.03]], bottom: [[0, 0.02], [0.06, 0.05], [0.16, 0.09], [0.28, 0.12], [0.42, 0.105], [0.6, 0.065], [0.8, 0.02]], wide: 0.042,
    dorsal: [0.47, 0.5, [0.02, 0.07, 0.02]], anal: [0.32, 0.8, [0.03, 0.075, 0.09, 0.09, 0.085, 0.075, 0.05]], fork: 0, small: 0.5, skin: ['#565a55', '#c3c8c6', '#eef0ee'], fin: '#8b8f8a', scales: 60, mark: 'eyes' },
};

function curve(keys, t) { // smooth through [at, value]
  let i = 0; while (i < keys.length - 2 && keys[i + 1][0] < t) i++;
  const a = keys[Math.max(0, i - 1)], b = keys[i], c = keys[i + 1], d = keys[Math.min(keys.length - 1, i + 2)], h = c[0] - b[0], u = Math.max(0, Math.min(1, (t - b[0]) / h));
  const m0 = (c[1] - a[1]) / (c[0] - a[0]) * h, m1 = (d[1] - b[1]) / (d[0] - b[0]) * h, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * b[1] + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * c[1] + (u3 - u2) * m1;
}

function body(k) {
  const N = 44, R = 24, pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const t = (i / N) ** 1.25 * (TAIL + 0.01), top = curve(k.top, Math.min(t, TAIL)), low = curve(k.bottom, Math.min(t, TAIL));
    const w = k.wide * Math.sqrt(Math.min(1, t / 0.16)) * (1 - 0.86 * Math.max(0, (t - 0.32) / 0.48) ** 1.5) * (i ? 1 : 0.25);
    for (let j = 0; j <= R; j++) {
      const a = (j / R) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
      pos.push(Math.sign(s) * Math.abs(s) ** 0.85 * w, c > 0 ? c * top : c * low, 0.5 - t); uv.push(t / TAIL, Math.abs(j / R * 2 - 1)); // 1, the top of the canvas: the back
      if (i < N && j < R) { const p = i * (R + 1) + j, q = p + R + 1; idx.push(p, p + 1, q, p + 1, q + 1, q); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// a fin: a sheet from the points of its root to those of its edge
function sheet(root, edge) {
  const n = root.length, pos = [...root.flat(), ...edge.flat()], uv = [], idx = [];
  for (const v of [0, 1]) for (let i = 0; i < n; i++) uv.push(i / (n - 1), v);
  for (let i = 0; i < n - 1; i++) idx.push(i, i + 1, n + i, i + 1, n + i + 1, n + i);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function fins(k) {
  const out = [];
  for (const [name, up] of [['dorsal', 1], ['anal', -1]]) {
    const [t0, t1, hs] = k[name], n = 14, line = up > 0 ? k.top : k.bottom, root = [], edge = [], H = hs.map((h, i) => [i / (hs.length - 1), h]);
    for (let i = 0; i <= n; i++) { const u = i / n, t = t0 + (t1 - t0) * u, y = curve(line, t), h = curve(H, u); root.push([0, up * (y - 0.012), 0.5 - t]); edge.push([0, up * (y + h), 0.5 - t - h * 0.55]); }
    out.push(sheet(root, edge));
  }
  { const n = 16, root = [], edge = [], h0 = curve(k.top, TAIL), h1 = curve(k.bottom, TAIL), S = k.small || 1; // the tail
    for (let i = 0; i <= n; i++) {
      const s = 1 - 2 * i / n, a = Math.abs(s), out2 = k.fork > 0.02 ? 0.2 * (1 - k.fork * 0.62 * (1 - a) ** 0.9) - 0.012 * a : 0.2 * Math.sqrt(1 - 0.72 * a * a);
      root.push([0, s > 0 ? s * h0 : s * h1, 0.5 - TAIL + 0.012]); edge.push([0, s * (k.fork > 0.02 ? 0.075 + 0.085 * k.fork + h0 : h0 + 0.045) * (S === 1 ? 1 : 0.8), 0.5 - TAIL - out2 * S]);
    }
    out.push(sheet(root, edge)); }
  for (const s of [-1, 1]) for (const [t, y, len, drop, spread] of [[0.235, -0.35, 0.115, 0.06, 0.055], [k === LOOKS.Shol ? 0.36 : 0.43, -0.88, 0.085, 0.045, 0.02]]) { // the pairs: breast and belly
    const low = curve(k.bottom, t), w = k.wide * (y < -0.6 ? 0.35 : 0.9), root = [], edge = [];
    for (let i = 0; i <= 6; i++) { const u = i / 6; root.push([s * w, y * low + 0.012 - u * 0.02, 0.5 - t - u * 0.018]); edge.push([s * (w + spread), y * low - drop * (0.2 + u), 0.5 - t - len * (1 - 0.45 * u * u)]); }
    out.push(sheet(root, edge));
  }
  if (k.mark === 'cat') for (const s of [-1, 1]) for (const [x, y, len] of [[0.03, 0.0, 0.3], [0.018, -0.03, 0.12]]) { // whiskers
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(s * x, y, 0.47), new THREE.Vector3(s * (x + 0.05), y - 0.005, 0.46 - len * 0.3), new THREE.Vector3(s * (x + 0.075), y - 0.04, 0.46 - len)]);
    out.push(new THREE.TubeGeometry(c, 10, 0.0022, 5));
  }
  for (const g of out) for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
  return mergeGeometries(out);
}

const mixHex = (a, b, t) => { const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), x = p(a), y = p(b); return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join()})`; };
function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
// along the canvas: from the nose to the tail; down it: from the back to the belly
function skin(k) {
  const W = 1024, H = 384, [back, side, belly] = k.skin, head = 0.27;
  return canvas(W, H, g => {
    const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, back); gr.addColorStop(0.2, mixHex(back, side, 0.35)); gr.addColorStop(0.45, side); gr.addColorStop(0.72, mixHex(side, belly, 0.7)); gr.addColorStop(1, belly);
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    if (k.scales) { // rows of overlapping scales, each darker at its edge and bright in the middle
      const s = W / k.scales / 1.25, hy = s * 0.62;
      for (let y = -s, r = 0; y < H + s; y += hy, r++) for (let x = head * W - s + (r % 2) * s / 2; x < W + s; x += s) {
        const v = y / H; g.beginPath(); g.arc(x, y, s * 0.62, -1.2, 1.2); g.strokeStyle = `rgba(20,20,12,${(0.42 - 0.34 * v).toFixed(2)})`; g.lineWidth = Math.max(1, s * 0.07); g.stroke();
        g.beginPath(); g.ellipse(x + s * 0.28, y, s * 0.2, s * 0.26, 0, 0, 7); g.fillStyle = k.mark === 'red' && v > 0.25 ? 'rgba(214,120,78,.3)' : `rgba(255,255,248,${(0.12 + 0.16 * Math.sin(Math.min(1, v * 1.4) * 3.1)).toFixed(2)})`; g.fill();
      }
    } else for (let i = 0; i < 1500; i++) { const x = Math.random() * W, y = Math.random() ** 1.6 * H * 0.8; g.fillStyle = `rgba(30,36,34,${Math.random() * 0.12})`; g.fillRect(x, y, 2 + Math.random() * 7, 2 + Math.random() * 3); }
    // the line along its side
    g.strokeStyle = 'rgba(30,30,20,.4)'; g.lineWidth = 2; g.setLineDash([7, 4]); g.beginPath(); g.moveTo(head * W, H * 0.4); g.quadraticCurveTo(W * 0.5, H * 0.52, W, H * 0.48); g.stroke(); g.setLineDash([]);
    const soft = (x, y, rx, ry, c) => { g.save(); g.translate(x, y); g.scale(rx, ry); const q = g.createRadialGradient(0, 0, 0, 0, 0, 1); q.addColorStop(0, c); q.addColorStop(0.55, c); q.addColorStop(1, c.replace(/[\d.]+\)$/, '0)')); g.fillStyle = q; g.fillRect(-1, -1, 2, 2); g.restore(); };
    if (k.mark === 'spot') { soft(W * 0.84, H * 0.44, 34, 52, 'rgba(18,18,16,.9)'); soft(W * 0.31, H * 0.36, 16, 26, 'rgba(18,18,16,.6)'); }
    if (k.mark === 'bars') for (let i = 0; i < 8; i++) soft(W * (0.3 + i * 0.088), H * 0.36, 30, H * 0.42, 'rgba(28,30,22,.42)');
    if (k.mark === 'blotch') for (let i = 0; i < 9; i++) { soft(W * (0.27 + i * 0.082), H * 0.16, 36, H * 0.17, 'rgba(14,14,8,.55)'); soft(W * (0.3 + i * 0.082), H * 0.6, 26, H * 0.2, 'rgba(14,14,8,.6)'); }
    if (k.mark === 'eyes') for (let i = 0; i < 7; i++) { const x = W * (0.5 + i * 0.07), y = H * (0.56 - i * 0.012), r = 24 - i * 1.6; soft(x, y, r * 1.35, r * 1.7, 'rgba(240,242,238,.95)'); soft(x, y, r * 0.95, r * 1.2, 'rgba(12,12,14,.97)'); }
    // the head: smooth, with a gill cover, a mouth and an eye
    const hd = g.createLinearGradient(0, 0, head * W, 0); hd.addColorStop(0, mixHex(back, side, 0.45)); hd.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = 0.55; g.fillStyle = hd; g.fillRect(0, 0, head * W, H * 0.75); g.globalAlpha = 1;
    g.strokeStyle = 'rgba(22,20,14,.62)'; g.lineWidth = 6; g.beginPath(); g.ellipse(head * W - 74, H * 0.52, 70, H * 0.34, 0, -1.25, 1.35); g.stroke();
    g.strokeStyle = 'rgba(255,255,245,.28)'; g.lineWidth = 5; g.beginPath(); g.ellipse(head * W - 82, H * 0.52, 68, H * 0.33, 0, -1.2, 1.3); g.stroke();
    soft(head * W - 6, H * 0.5, 16, H * 0.24, k.mark === 'red' ? 'rgba(150,50,30,.35)' : 'rgba(60,40,30,.25)');
    const jaw = k.mark === 'cat' ? 150 : 62; g.strokeStyle = 'rgba(25,18,14,.8)'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, H * 0.56); g.quadraticCurveTo(jaw * 0.6, H * 0.58, jaw, H * 0.7); g.stroke();
  });
}
const EYE = { Puti: [0.075, 0.021], Tilapia: [0.1, 0.02], Mrigel: [0.08, 0.014], Rui: [0.085, 0.015], Shol: [0.055, 0.011], Katla: [0.085, 0.017], Boal: [0.07, 0.009], Chitol: [0.06, 0.015] };

/** One fish of a kind: { group, swim(phase, amount), materials, dispose() } */
export function makeFish(name, useSun = () => {}) {
  const k = LOOKS[name], group = new THREE.Group(), map = skin(k);
  const rays = canvas(256, 64, g => { g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 64); for (let i = 0; i < 34; i++) { g.fillStyle = `rgba(20,14,8,${0.28 + 0.2 * (i % 2)})`; g.fillRect(i * 7.6, 0, 2.2, 64); } const q = g.createLinearGradient(0, 0, 0, 64); q.addColorStop(0, 'rgba(30,20,10,.35)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 256, 64); });
  const mats = [new THREE.MeshStandardMaterial({ map, roughness: 0.3, metalness: 0.18, side: THREE.DoubleSide }), new THREE.MeshStandardMaterial({ map: rays, color: k.fin, roughness: 0.5, side: THREE.DoubleSide, transparent: true, opacity: 0.93 }),
    new THREE.MeshStandardMaterial({ color: 0xc9a545, roughness: 0.2, metalness: 0.3 }), new THREE.MeshStandardMaterial({ color: 0x060606, roughness: 0.08 })];
  const parts = [[body(k), mats[0]], [fins(k), mats[1]]].map(([g, m]) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; group.add(o); return { o, rest: Float32Array.from(g.attributes.position.array) }; });
  const [t, r] = EYE[name], y = curve(k.top, t) * 0.38, w = k.wide * Math.sqrt(Math.min(1, t / 0.16));
  for (const s of [-1, 1]) for (const [m, q, out] of [[mats[2], 1, 0], [mats[3], 0.62, 0.42]]) { const e = new THREE.Mesh(new THREE.SphereGeometry(r * q, 14, 10).scale(0.6, 1, 1), m); e.position.set(s * (w * 0.8 + r * out), y, 0.5 - t); group.add(e); }
  for (const m of mats) useSun(m);
  return {
    group, half: curve(k.bottom, 0.4), materials: mats,
    // the body bends in a wave that grows towards the tail
    swim(phase, amount) {
      for (const { o, rest } of parts) {
        const p = o.geometry.attributes.position; for (let i = 0; i < rest.length; i += 3) { const u = 0.5 - rest[i + 2], e = Math.max(0, u - 0.15) ** 1.6; p.array[i] = rest[i] + Math.sin(phase - u * 4.2) * e * amount; }
        p.needsUpdate = true;
      }
    },
    dispose() { group.removeFromParent(); group.traverse(o => o.geometry?.dispose()); map.dispose(); rays.dispose(); for (const m of mats) m.dispose(); },
  };
}
