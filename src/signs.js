// Pictures drawn in code for signs and wall art seen on the walk, so no photographs are needed.
import * as THREE from 'three';
import { crest, globe } from './details-art.js';

function canvas(w, h, draw, { repeat = 0 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / repeat, 1 / repeat); }
  return t;
}
const ARABIC = '"Traditional Arabic", "Noto Naskh Arabic", "Geeza Pro", "Times New Roman", serif', SERIF = 'Georgia, "Times New Roman", serif';
function board(bg, ink, lines) { // lines: [text, size, y, font, rtl]
  return (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = ink; g.lineWidth = h * 0.012; g.strokeRect(h * 0.04, h * 0.04, w - h * 0.08, h * 0.92);
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [text, size, y, font, rtl] of lines) { g.direction = rtl ? 'rtl' : 'ltr'; g.font = `600 ${h * size}px ${font}`; g.fillText(text, w / 2, h * y, w * 0.92); }
  };
}
export const hallSign = () => canvas(1024, 290, board('#0f5a48', '#eef3ea', [['دار السكن للطلاب الشمالية', 0.24, 0.24, ARABIC, 1], ['NORTH HALL OF RESIDENCE', 0.23, 0.54, SERIF], ['PAVILLON UNIVERSITAIRE NORD', 0.17, 0.8, SERIF]]));
export const mosqueSign = () => canvas(768, 384, board('#d3e6de', '#24463c', [['المسجد', 0.26, 0.24, ARABIC, 1], ['MASJID', 0.2, 0.53, SERIF], ['LA MOSQUEE', 0.2, 0.78, SERIF]]));
export const audSign = () => canvas(768, 384, board('#c4e0da', '#24463c', [['AUDITORIUM', 0.21, 0.36, SERIF], ['AMPHITHEATRE', 0.21, 0.66, SERIF]]));
export const lakeSign = () => canvas(768, 384, board('#f1efe6', '#26302c', [['KEEP THE LAKE CLEAN', 0.19, 0.34, SERIF], ['BE AN IDEAL MUSLIM', 0.19, 0.67, SERIF]]));

// Crossed steel bars; one tile is 0.9 m.
export const lattice = () => canvas(128, 128, g => {
  g.strokeStyle = '#2b2622'; g.lineWidth = 5; g.beginPath();
  for (const k of [-128, 0, 128]) { g.moveTo(k, 0); g.lineTo(k + 128, 128); g.moveTo(k + 128, 0); g.lineTo(k, 128); }
  g.moveTo(64, 0); g.lineTo(64, 128); g.stroke();
}, { repeat: 0.9 });

// The board by the main road: title, emblems, a plan with south at the top (as on the real one) and the numbered list.
const PLACES = [['IUT Main Gate', [268, -64]], ['Five Fundamentals', [94, -58]], ['IUT Mosque', [38, -32]], ['Auditorium', [-5, -17]], ['Cafeteria/Library', [75, 17]], ['Administrative Building', [21, 24]], ['Indoor Sports Ground', [190, 38]], ['CDS/Student Center', [142, 36]], ['Male Common Facility Building', [211, 113]], ['South Hall of Residence', [85, 75], [135, 79], [184, 82]], ['North Hall of Residence', [80, 130], [130, 134], [179, 137]], ['1st Academic Building', [16, 69]], ['Car Parking Area', [13, 92]], ['2nd Academic Building', [13, 121]], ['Southern Workshop', [-74, 56]], ['Middle Workshop', [-74, 84]], ['Northern Workshop', [-77, 112]], ['3rd Academic Building', [-76, 131]], ['Electrical Substation', [-68, 31]], ['VC Residence', [-83, -107]], ['Female Hall of Residence', [-145, -90], [-132, -124]], ['F Type Bungalow', [-125, -66]], ['D Type Building', [-135, -27]], ['Medical Center/Laundry', [-207, 88]], ['New Male Hall (Under Construction)', [-145, 102]], ['Studio Apartments (Proposed)', [-150, 40]], ['New Academic Building (Proposed)', [-10, -110]]];
export const mapPicture = data => canvas(1400, 844, (g, w, h) => {
  g.fillStyle = '#eef0ec'; g.fillRect(0, 0, w, h); g.fillStyle = '#23302a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 44px ${SERIF}`; g.fillText('ISLAMIC UNIVERSITY OF TECHNOLOGY (IUT)', w / 2, 66, 960); g.fillText('BOARD BAZAR, GAZIPUR', w / 2, 118, 700);
  crest(g, 130, 88, 140); globe(g, w - 130, 88, 62);
  const X = 40, Y = 178, W = 900, H = 630, xs = data.boundary.map(p => p[0]), ys = data.boundary.map(p => p[1]), x1 = Math.max(...xs), y0 = Math.min(...ys), k = Math.min((W - 110) / (x1 - Math.min(...xs)), (H - 70) / (Math.max(...ys) - y0)), at = ([x, y]) => [X + 80 + (x1 - x) * k, Y + 40 + (y - y0) * k];
  g.save(); g.beginPath(); g.rect(X, Y, W, H); g.clip(); g.fillStyle = '#5d625c'; g.fillRect(X, Y, W, H);
  for (const o of data.outside) { const [px, py] = at(o.poly[0]); g.fillStyle = '#8b8c86'; g.fillRect(px - 8, py - 7, 16, 14); }
  const path = (r, c) => { g.beginPath(); r.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...at(p))); g.closePath(); g.fillStyle = c; g.fill(); }, line = (pts, c, t) => { g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...at(p))); g.strokeStyle = c; g.lineWidth = t; g.stroke(); };
  line(data.roads[0].pts, '#1c1d1e', 46); path(data.boundary, '#8fd02a'); for (const p of data.paved) { g.beginPath(); for (const r of [p.outer, ...p.holes]) r.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](...at(q))); g.fillStyle = '#efc7a6'; g.fill('evenodd'); }
  for (const f of data.fields) path(f, '#2f5a26'); path(data.plaza, '#6b2a20'); for (const p of data.water) path(p, '#2a6fb8'); for (const c of data.courts) path(c.slab, '#9aa09e'); g.fillStyle = '#2f6a1c'; for (const t of data.trees) if (t[3] === 3) { const [px, py] = at(t); g.beginPath(); g.arc(px, py, 5, 0, 7); g.fill(); }
  for (const b of data.buildings) if (b.poly) path(b.poly, b.kind === 'longshed' || b.kind === 'carport' ? '#b01c22' : '#a2432f'); path(data.site, 'rgba(162,67,47,.55)'); line([...data.boundary, data.boundary[0]], '#f4f4f0', 5);
  g.font = `600 17px ${SANS}`; g.fillStyle = '#fff'; PLACES.forEach(([, ...spots], i) => spots.forEach(p => { const [px, py] = at(p); g.fillText(i + 1, px, py); })); g.font = `600 15px ${SANS}`; for (const [t, p] of [['CENTRAL FIELD', [184, -36]], ['SOUTHERN FIELD', [45, -103]], ['LAKE', [60, -62]], ['LAKE', [105, -10]], ['LAKE', [-8, -56]]]) g.fillText(t, ...at(p)); g.restore();
  g.textAlign = 'left'; g.fillStyle = '#23302a'; g.font = `500 19.5px ${SANS}`; PLACES.forEach(([s], i) => g.fillText(`${i + 1}. ${s}`, 966, 190 + i * 23.6, 330));
  g.save(); g.translate(1330, 440); g.fillStyle = '#23302a'; for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 2); g.beginPath(); g.moveTo(0, -42); g.lineTo(8, -8); g.lineTo(0, 0); g.lineTo(-8, -8); g.fill(); } g.textAlign = 'center'; g.font = `700 18px ${SERIF}`; for (const [t, x, y] of [['S', 0, -56], ['N', 0, 58], ['E', -56, 2], ['W', 56, 2]]) g.fillText(t, x, y); g.restore();
});

// The painting on the auditorium wall: rings of pen strokes in white and gold on black. Only the idea of the real
// one, drawn with loose strokes; it does not spell anything.
export const mural = () => canvas(1024, 1024, (g, w) => {
  g.fillStyle = '#23262a'; g.fillRect(0, 0, w, w);
  g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 3; for (let y = 0; y < w; y += 19) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; g.translate(w / 2, w / 2); g.lineCap = 'round';
  const ring = (r, band, ink, n, a0 = 0, a1 = Math.PI * 2) => { for (let i = 0; i < n; i++) {
    g.save(); g.rotate(a0 + (i + rnd() * 0.5) / n * (a1 - a0)); g.translate(r, 0); g.strokeStyle = ink; g.lineWidth = band * (0.07 + rnd() * 0.1);
    const u = band / 2, q = () => (rnd() - 0.5) * band * 0.9; g.beginPath(); g.moveTo(-u, q() * 0.6); g.bezierCurveTo(-u * 0.3, q(), u * 0.3, q(), u, q() * 0.6); if (rnd() > 0.45) g.arc(u * 0.5, q() * 0.4, band * 0.11, 0, 4.6); g.stroke(); g.restore();
  } };
  ring(95, 85, '#d9b832', 34); ring(190, 80, '#f1efe6', 70); ring(280, 85, '#d9b832', 92); ring(378, 95, '#f1efe6', 130, 0.5, 5.6);
  g.strokeStyle = '#d9b832'; g.lineWidth = 9; for (const r of [434, 452]) { g.beginPath(); g.arc(0, 0, r, 1.0, 4.9); g.stroke(); }
  g.fillStyle = '#f1efe6'; for (const a of [0.7, 2.2, 3.8, 5.4]) { g.save(); g.rotate(a); g.translate(235, 0); g.rotate(0.78); g.fillRect(-15, -15, 30, 30); g.restore(); }
});

const SANS = '"Segoe UI", Arial, sans-serif';
export const parkSign = () => canvas(1024, 180, board('#12805a', '#f3f7f4', [['IUT Car Parking Pool', 0.52, 0.53, SANS]]));
export const middleSign = () => canvas(1024, 164, board('#e8e6dc', '#3c4440', [['MIDDLE WORKSHOP', 0.46, 0.55, SANS]]));
export const solarSign = () => canvas(1024, 144, board('#e6efe9', '#14724c', [['MPE SOLAR PARK', 0.6, 0.55, SANS]]));
export const busSign = () => canvas(2048, 122, (g, w, h) => { g.fillStyle = '#f0f2f0'; g.fillRect(0, 0, w, h); g.fillStyle = '#20382c'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 ${h * 0.74}px ${SANS}`; g.fillText('ISLAMIC UNIVERSITY OF TECHNOLOGY', w / 2, h * 0.55, w * 0.96); });

export const acad3Sign = () => canvas(768, 416, board('#eef0ec', '#1f3a5c', [['ACADEMIC', 0.2, 0.33, SANS], ['BUILDING-3', 0.2, 0.62, SANS]]));

// The Medical Centre: its big board with the red crescent, the small plate, and the folding gate (one tile 0.24 x 0.6 m).
export const medSign = () => canvas(1160, 280, (g, w, h) => {
  g.fillStyle = '#0d8a4e'; g.fillRect(0, 0, w, h); g.strokeStyle = '#e9f2ec'; g.lineWidth = 5; g.strokeRect(8, 8, w - 16, h - 16);
  g.fillStyle = '#f6f6f3'; g.fillRect(22, 36, 200, 208); g.fillStyle = '#d3202b'; g.beginPath(); g.arc(122, 140, 82, 0, 7); g.fill(); g.fillStyle = '#f6f6f3'; g.beginPath(); g.arc(150, 140, 66, 0, 7); g.fill();
  g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = `700 200px "Arial Narrow", ${SANS}`; g.fillText('IUT MEDICAL CENTRE', 238, 152, w - 262);
});
// the plate in the deep bay beside the entrance: white, the name in green, the university's emblem on the right
export const medPlate = () => canvas(520, 200, (g, w, h) => {
  g.fillStyle = '#f4f5f1'; g.fillRect(0, 0, w, h); g.strokeStyle = '#9aa39c'; g.lineWidth = 4; g.strokeRect(2, 2, w - 4, h - 4);
  g.fillStyle = '#17653f'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = `700 ${h * 0.2}px ${SANS}`; g.fillText('UNIVERSITY MEDICAL CENTER', 18, h * 0.3, w * 0.7);
  g.font = `500 ${h * 0.1}px ${SANS}`; for (const [t, y] of [['ISLAMIC UNIVERSITY OF TECHNOLOGY (IUT)', 0.54], ['ORGANISATION OF ISLAMIC COOPERATION (OIC)', 0.68], ['BOARD BAZAR, GAZIPUR', 0.82]]) g.fillText(t, 18, h * y, w * 0.7);
  g.strokeStyle = '#17653f'; g.lineWidth = 7; g.beginPath(); g.arc(w - 72, h / 2, 50, 0, 7); g.stroke(); g.fillStyle = '#17653f'; g.beginPath(); g.arc(w - 80, h / 2, 30, 0, 7); g.fill(); g.fillStyle = '#f4f5f1'; g.beginPath(); g.arc(w - 68, h / 2 - 4, 26, 0, 7); g.fill();
});
export const laundrySign = () => canvas(720, 158, board('#17653f', '#eef3ea', [['IUT LAUNDRY', 0.56, 0.55, SANS]]));
export const foldGate = () => { const t = canvas(64, 160, (g, w, h) => {
  g.strokeStyle = '#4a372d'; g.lineWidth = 7; g.beginPath(); for (const y of [0, h / 2]) { g.moveTo(0, y); g.lineTo(w, y + h / 2); g.moveTo(w, y); g.lineTo(0, y + h / 2); } g.stroke();
  g.fillStyle = '#3a2a22'; for (const x of [0, w / 2]) g.fillRect(x, 0, 13, h);
}, { repeat: 1 }); t.repeat.set(1 / 0.24, 1 / 0.6); return t; };

// Ribbed metal sheet, a rib every 20 cm.
export const ribs = color => canvas(64, 16, (g, w, h) => {
  g.fillStyle = color; g.fillRect(0, 0, w, h); const s = g.createLinearGradient(0, 0, w, 0);
  s.addColorStop(0, 'rgba(0,0,0,.42)'); s.addColorStop(0.3, 'rgba(255,255,255,.14)'); s.addColorStop(0.7, 'rgba(255,255,255,0)'); s.addColorStop(1, 'rgba(0,0,0,.42)'); g.fillStyle = s; g.fillRect(0, 0, w, h);
}, { repeat: 0.2 });
// Painted roofing sheet: colour, and the bumps that catch the sun.
export const sheeting = color => canvas(64, 16, (g, w, h) => { g.fillStyle = color; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(40,0,0,.26)'; g.fillRect(0, 0, 14, h); }, { repeat: 0.25 });
export const sheetBumps = () => { const t = canvas(64, 16, (g, w, h) => { g.fillStyle = 'rgb(128,128,255)'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgb(66,128,238)'; g.fillRect(12, 0, 9, h); g.fillStyle = 'rgb(190,128,238)'; g.fillRect(w - 9, 0, 9, h); }, { repeat: 0.25 }); t.colorSpace = THREE.NoColorSpace; return t; };
// Wire fence.
export const chainLink = () => canvas(64, 64, g => {
  g.strokeStyle = 'rgba(52,54,52,.85)'; g.lineWidth = 5; g.beginPath();
  for (const k of [-64, 0, 64]) { g.moveTo(k, 0); g.lineTo(k + 64, 64); g.moveTo(k + 64, 0); g.lineTo(k, 64); } g.stroke();
}, { repeat: 0.16 });
export const solarCells = () => canvas(128, 128, g => { g.fillStyle = '#c9ced2'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#141d33'; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.beginPath(); g.roundRect(i * 32 + 1.5, j * 32 + 1.5, 29, 29, 6); g.fill(); } }, { repeat: 0.66 });
// Fallen leaves over dry grass.
export const litterTexture = () => canvas(512, 512, (g, w) => {
  let s = 91; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; g.fillStyle = '#6e6842'; g.fillRect(0, 0, w, w);
  for (let i = 0; i < 5200; i++) { g.fillStyle = `hsl(${38 + r() * 45},${16 + r() * 16}%,${20 + r() * 20}%)`; g.fillRect(r() * w, r() * w, 2 + r() * 5, 1 + r() * 2); }
  for (let i = 0; i < 1500; i++) { g.save(); g.translate(r() * w, r() * w); g.rotate(r() * 6.3); g.fillStyle = `hsl(${20 + r() * 24},${26 + r() * 26}%,${18 + r() * 24}%)`; g.beginPath(); g.ellipse(0, 0, 4 + r() * 5, 1.8 + r() * 2, 0, 0, 7); g.fill(); g.restore(); }
}, { repeat: 3.2 });
// One bay of the National University front: white frame, red panel, dark window behind a balcony rail.
export const nuFacade = () => canvas(128, 128, g => {
  const f = (c, ...r) => { g.fillStyle = c; g.fillRect(...r); };
  f('#e9e9e4', 0, 0, 128, 128); f('#8c3a28', 10, 14, 30, 100); f('#39434a', 48, 14, 70, 100); f('#6f7d84', 52, 18, 28, 58); f('#d9dad5', 48, 78, 70, 5); for (let x = 50; x < 118; x += 7) f('rgba(225,226,220,.75)', x, 78, 2.5, 36);
}, { repeat: 1 });
// Ordinary flats: one window per tile of 3.2 m, tinted by the colour of the building.
export const cityFacade = () => canvas(128, 128, g => {
  const f = (c, ...r) => { g.fillStyle = c; g.fillRect(...r); };
  f('#e4e2dc', 0, 0, 128, 128); f('rgba(70,64,56,.25)', 0, 120, 128, 8); f('#4b565c', 34, 32, 58, 56); f('#c9c7bf', 61, 32, 4, 56); f('#c9c7bf', 34, 28, 58, 4); f('rgba(60,54,48,.45)', 28, 88, 70, 6); f('rgba(40,36,30,.12)', 8, 0, 6, 128);
}, { repeat: 3.2 });

// ---------------------------------------------------------------- inside the rooms
const seeded = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
// Prayer carpet: one place is 0.8 m wide and 1.25 m long; the niches point west.
export const carpet = () => canvas(320, 205, (g, w, h) => {
  g.fillStyle = '#0c5143'; g.fillRect(0, 0, w, h); g.fillStyle = '#17211e'; g.fillRect(0, 0, 34, h); g.fillRect(w - 26, 0, 26, h); g.fillRect(0, 0, w, 20); g.fillRect(0, h - 20, w, 20);
  const r = seeded(5); g.fillStyle = '#a79f86'; for (let i = 0; i < 420; i++) { const e = r(), x = e < 0.35 ? r() * 32 : e < 0.6 ? w - r() * 24 : r() * w, y = e < 0.6 ? r() * h : r() < 0.5 ? r() * 17 : h - r() * 17; g.fillRect(x, y, 2 + r() * 4, 1.5 + r() * 2); }
  g.strokeStyle = '#b9b094'; g.lineWidth = 4; g.beginPath(); g.moveTo(w - 30, 32); g.lineTo(108, 32); g.quadraticCurveTo(60, 48, 42, h / 2); g.quadraticCurveTo(60, h - 48, 108, h - 32); g.lineTo(w - 30, h - 32); g.stroke();
  g.fillStyle = '#d8d4c4'; g.fillRect(w - 5, 0, 5, h);
}, { repeat: 1 });
// Five shelves of books, 2 m wide.
export const books = () => canvas(1024, 1024, (g, w, h) => {
  const r = seeded(17), H = h / 5; g.fillStyle = '#4a4231'; g.fillRect(0, 0, w, h);
  for (let j = 0; j < 5; j++) { let x = 4; while (x < w - 6) { if (r() < 0.06) { x += 20 + r() * 60; continue; } const run = 2 + Math.floor(r() * 7), hue = [8, 18, 34, 46, 120, 150, 205, 214, 222, 228][Math.floor(r() * 10)], sat = 10 + r() * 38, l = 16 + r() * 46, bh = H * (0.62 + r() * 0.24), bw = 9 + r() * 13; for (let i = 0; i < run && x < w - 6; i++) { const t = (j + 1) * H - 8 - bh; g.fillStyle = `hsl(${hue},${sat}%,${l + r() * 5}%)`; g.fillRect(x, t, bw - 1.5, bh); g.fillStyle = 'rgba(240,235,215,.6)'; g.fillRect(x + 2, t + bh * 0.2, bw - 5.5, 5); x += bw; } } g.fillStyle = '#d9cba0'; g.fillRect(0, (j + 1) * H - 8, w, 8); }
}, { repeat: 1 });
// Boards of oiled wood; `n` boards across a tile of `size` metres.
export const planks = (base, n, size) => canvas(512, 512, (g, w) => {
  const r = seeded(29), p = w / n; for (let i = 0; i < n; i++) { g.fillStyle = `hsl(${base[0] + r() * 5},${base[1]}%,${base[2] + r() * 7}%)`; g.fillRect(i * p, 0, p, w); g.fillStyle = 'rgba(60,30,8,.10)'; for (let k = 0; k < 16; k++) g.fillRect(i * p + r() * p, 0, 1 + r() * 2, w); g.fillStyle = 'rgba(40,20,6,.55)'; g.fillRect(i * p, 0, 2, w); g.fillRect(i * p, r() * w, p, 2); }
}, { repeat: size });
export const magazines = () => canvas(256, 256, (g, w) => { const r = seeded(43); g.fillStyle = '#e6dcc0'; g.fillRect(0, 0, w, w); for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { g.fillStyle = `hsl(${[12, 40, 150, 205, 215, 225][Math.floor(r() * 6)]},${15 + r() * 35}%,${40 + r() * 40}%)`; g.fillRect(i * 64 + 8, j * 64 + 6, 46, 50); g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(i * 64 + 13, j * 64 + 11, 34, 7); g.fillStyle = 'rgba(20,30,40,.35)'; g.fillRect(i * 64 + 13, j * 64 + 26, 36, 22); } });
export const libSign = () => canvas(512, 120, board('#12703f', '#f0e36a', [['LIBRARY', 0.6, 0.55, SANS]]));
export const allah = () => canvas(512, 444, (g, w, h) => { g.fillStyle = '#eeece5'; g.fillRect(0, 0, w, h); g.fillStyle = '#7a4a22'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl'; g.font = `700 ${h * 0.62}px ${ARABIC}`; g.fillText('الله', w / 2, h * 0.5, w * 0.94); });
