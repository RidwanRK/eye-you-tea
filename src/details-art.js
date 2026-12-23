// Signs, flags, machine fronts and notices seen in the "Everything in IUT Campus" video, redrawn on one canvas that all
// of them share, so that they cost a single material. Emblems and brand marks are simplified, not copied.
import * as THREE from 'three';

const SERIF = 'Georgia, "Times New Roman", serif', SANS = '"Segoe UI", Arial, sans-serif', ARABIC = '"Traditional Arabic", "Noto Naskh Arabic", "Geeza Pro", "Times New Roman", serif', BANGLA = '"Nirmala UI", "Noto Sans Bengali", "Bangla Sangam MN", sans-serif';
const S = 2048, GAP = 6, seeded = s => () => (s = (s * 16807) % 2147483647) / 2147483647;

// ---------------------------------------------------------------- drawing helpers
const fill = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const disc = (g, c, x, y, r) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const shape = (g, c, ...p) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); };
const text = (g, s, x, y, size, c, { font = SANS, weight = 700, max, rtl, align = 'center' } = {}) => { g.direction = rtl ? 'rtl' : 'ltr'; g.font = `${weight} ${size}px ${font}`; g.fillStyle = c; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y, max); };
// a coloured board with a thin border and centred lines: [text, size, y, options], sizes and y as parts of the height
const board = (bg, ink, lines) => (g, w, h) => { fill(g, bg, 0, 0, w, h); g.strokeStyle = ink; g.lineWidth = Math.max(2, h * 0.025); g.strokeRect(h * 0.06, h * 0.06, w - h * 0.12, h * 0.88); for (const [s, size, y, o] of lines) text(g, s, w / 2, h * y, h * size, ink, { max: w * 0.9, ...o }); };
export const crest = (g, x, y, h) => { // a shield with an open book, over a ribbon
  const u = h / 300; g.save(); g.translate(x, y); g.scale(u, u); shape(g, '#1d7a4c', 0, -150, 84, -96, 90, 70, 52, 108, -52, 108, -90, 70, -84, -96); shape(g, '#f4f5f0', 0, -134, 72, -88, 78, 64, 46, 96, -46, 96, -78, 64, -72, -88);
  disc(g, '#b5282c', 0, -88, 22); disc(g, '#f4f5f0', 6, -88, 16); shape(g, '#39403c', -58, -48, 0, -34, 58, -48, 58, 30, 0, 44, -58, 30); shape(g, '#f4f5f0', -52, -40, -3, -27, -3, 35, -52, 23); shape(g, '#f4f5f0', 52, -40, 3, -27, 3, 35, 52, 23);
  g.strokeStyle = '#39403c'; g.lineWidth = 4; g.beginPath(); g.ellipse(0, 68, 24, 9, 0.6, 0, 7); g.ellipse(0, 68, 24, 9, -0.6, 0, 7); g.stroke(); shape(g, '#1d7a4c', -96, 116, 96, 116, 80, 132, 96, 148, -96, 148, -80, 132); text(g, 'IUT', 0, 133, 26, '#fff'); g.restore();
};
export const globe = (g, x, y, r) => { // a globe held by a crescent
  disc(g, '#1d7a4c', x, y, r); disc(g, '#f4f6f2', x + r * 0.13, y - r * 0.07, r * 0.84); g.strokeStyle = '#4b5a54'; g.lineWidth = r * 0.035; const cx = x + r * 0.13, cy = y - r * 0.07, q = r * 0.78;
  g.beginPath(); for (const k of [0.33, 0.72, 1]) { g.moveTo(cx + q * k, cy); g.ellipse(cx, cy, q * k, q, 0, 0, 7); } for (const k of [-0.55, 0, 0.55]) { g.moveTo(cx - q * Math.sqrt(1 - k * k), cy + q * k); g.lineTo(cx + q * Math.sqrt(1 - k * k), cy + q * k); } g.stroke(); fill(g, '#202623', cx - r * 0.13, cy - r * 0.12, r * 0.26, r * 0.24);
};
const star = (g, x, y, r, c) => { g.strokeStyle = c; g.lineWidth = r * 0.26; g.lineCap = 'round'; for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; g.beginPath(); g.moveTo(x + Math.cos(a) * r * 0.25, y + Math.sin(a) * r * 0.25); g.quadraticCurveTo(x + Math.cos(a + 0.2) * r * 0.8, y + Math.sin(a + 0.2) * r * 0.8, x + Math.cos(a + 0.75) * r, y + Math.sin(a + 0.75) * r); g.stroke(); } };
const machine = (g, w, h, body, x0, y0, x1, y1, colors, seed) => { // front of a vending machine: a lit window full of goods, screen and tray on the right
  const r = seeded(seed); fill(g, body, 0, 0, w, h); fill(g, '#eef7fb', x0, y0, x1 - x0, y1 - y0);
  for (let j = 0; j < 6; j++) { const y = y0 + (j + 1) * (y1 - y0) / 6 - 6; for (let x = x0 + 8; x < x1 - 18; x += 24) { const t = 34 + r() * 12; fill(g, colors[Math.floor(r() * colors.length)], x, y - t, 17, t); fill(g, 'rgba(255,255,255,.55)', x + 3, y - t * 0.7, 11, t * 0.3); } fill(g, '#b9c6cc', x0, y, x1 - x0, 6); }
  fill(g, '#15191c', x1 + 14, y0 + 20, w - x1 - 26, 110); fill(g, '#dfe9ee', x1 + 20, y0 + 70, w - x1 - 38, 54); fill(g, '#2f7fb0', x1 + 14, y0 + 150, w - x1 - 26, 90); fill(g, '#143a55', x0 + 20, y1 + 24, x1 - x0 - 40, 46);
};
const atm = (g, w, h, top, mark) => { fill(g, top, 0, 0, w, h); if (mark === 'ab') { g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 6; g.beginPath(); g.moveTo(0, 60); g.bezierCurveTo(70, 110, 120, 20, w, 60); g.stroke(); } fill(g, '#26292c', 24, 118, w - 48, h - 130); fill(g, '#3a3f43', 36, 134, w - 72, 100); fill(g, '#a9d4ee', 50, 146, w - 100, 74); fill(g, '#d64545', 72, 170, 40, 30); fill(g, '#14171a', 40, 262, w - 80, 22); fill(g, '#5b6166', 56, 300, w - 112, 34); };

// ---------------------------------------------------------------- the pictures: key, width, height, painter
const ARROWS = ['ACADEMIC BUILDING-1', 'ACADEMIC BUILDING-2', 'ACADEMIC BUILDING-3', 'WORKSHOPS', 'AUDITORIUM', 'MOSQUE', 'LIBRARY', 'CDS', 'SOUTH HALL', 'MAIN GATE'];
const arrow = (s, back) => (g, w, h) => { const c = '#e9ebe8'; if (back) shape(g, c, w, 3, w, h - 3, h * 0.55, h - 3, 0, h / 2, h * 0.55, 3); else shape(g, c, 0, 3, w - h * 0.55, 3, w, h / 2, w - h * 0.55, h - 3, 0, h - 3); text(g, s, w / 2 + (back ? h * 0.2 : -h * 0.2), h / 2 + 2, h * 0.42, '#2a3431', { max: w * 0.76 }); };
const LABS = ['AUTOMOTIVE & HEAT TRANSFER LAB', 'SIMULATION LAB', 'AIRCONDITION & REFRIGERATION LAB', 'RENEWABLE ENERGY LAB', 'FLUID MECHANICS & IC ENGINE LAB'];
const academic = (ar, en, fr) => (g, w, h) => { fill(g, '#123a30', 0, 0, w, h); text(g, ar, w * 0.55, h * 0.2, h * 0.2, '#e8ede6', { font: ARABIC, rtl: 1 }); text(g, 'iut', w * 0.1, h * 0.52, h * 0.32, '#e8ede6'); text(g, en, w * 0.58, h * 0.48, h * 0.18, '#e8ede6', { max: w * 0.76 }); text(g, fr, w * 0.58, h * 0.74, h * 0.15, '#e8ede6', { max: w * 0.76 }); };
const LIST = [
  ['gate2', 1152, 216, (g, w, h) => { fill(g, '#1d3a30', 0, 0, w, h); g.strokeStyle = '#51675c'; g.lineWidth = 5; g.strokeRect(4, 4, w - 8, h - 8); text(g, 'الجامعة الإسلامية للتكنولوجيا', w / 2, 66, 88, '#efe9d6', { font: ARABIC, rtl: 1, max: w * 0.92 }); text(g, 'UNIVERSITE ISLAMIQUE DE TECHNOLOGIE', w / 2, 156, 62, '#efe9d6', { font: SERIF, weight: 600, max: w * 0.95 }); }],
  ['crest', 200, 310, (g, w, h) => crest(g, w / 2, h / 2 + 2, 300)], ['globe', 240, 240, (g, w) => globe(g, w / 2, w / 2, w / 2 - 3)],
  ['prayer', 420, 100, board('#0f5a3a', '#eef3ea', [['FEMALE PRAYER ROOM', 0.42, 0.54]])],
  ['danger', 300, 218, (g, w, h) => { // green board on the pond wall: skull and crossbones over DANGER
    fill(g, '#1f7d4b', 0, 0, w, h); g.strokeStyle = '#e9efe6'; g.lineWidth = 4; g.strokeRect(6, 6, w - 12, h - 12);
    g.strokeStyle = '#eef2ea'; g.lineWidth = 9; g.lineCap = 'round'; g.beginPath(); g.moveTo(w / 2 - 34, 30); g.lineTo(w / 2 + 34, 82); g.moveTo(w / 2 + 34, 30); g.lineTo(w / 2 - 34, 82); g.stroke();
    disc(g, '#eef2ea', w / 2, 50, 22); fill(g, '#eef2ea', w / 2 - 12, 62, 24, 16); disc(g, '#1f7d4b', w / 2 - 8, 48, 6); disc(g, '#1f7d4b', w / 2 + 8, 48, 6);
    text(g, 'DANGER', w / 2, 118, 40, '#f4e86a', { max: w - 30 }); text(g, 'NOT SAFE FOR SWIMMING', w / 2, 160, 21, '#eef2ea', { max: w - 30 }); text(g, 'STAY AWAY FROM THE POOL', w / 2, 188, 21, '#eef2ea', { max: w - 30 });
  }],
  ['gatePlaque', 90, 150, (g, w, h) => { // small plaque on the gate's piers: a white pointed cap over a green body
    shape(g, '#f1f3ee', w / 2, 2, w - 6, 34, w - 6, 46, 6, 46, 6, 34); fill(g, '#1f8a52', 6, 46, w - 12, 72); fill(g, '#f1f3ee', 6, 118, w - 12, 18); shape(g, '#1f8a52', 6, 136, w - 6, 136, w / 2, 148);
    disc(g, '#f1f3ee', w / 2 - 3, 82, 17); disc(g, '#1f8a52', w / 2 + 3, 79, 15); // a crescent
  }],
  ['speed', 160, 220, (g, w, h) => { fill(g, '#eef0ef', 0, 0, w, h); disc(g, '#c4242b', w / 2, 100, 74); disc(g, '#f6f6f3', w / 2, 100, 57); text(g, 'SPEED LIMIT', w / 2, 66, 13, '#222'); text(g, '15', w / 2, 102, 56, '#1b1b1b'); text(g, 'km/h', w / 2, 138, 18, '#222'); text(g, 'Drive slowly', w / 2, 197, 19, '#444'); }],
  ['nws', 440, 120, (g, w, h) => { fill(g, '#e8e9e4', 0, 0, w, h); crest(g, 34, 60, 78); text(g, 'Department of Mechanical and Production Engineering', w / 2 + 26, 32, 15, '#3c4440', { max: w - 90 }); text(g, 'NORTHERN WORKSHOP', w / 2 + 24, 76, 36, '#2c3531', { max: w - 90 }); }],
  ['labs', 340, 560, (g, w) => { ['NORTHERN WORKSHOP', ...LABS].forEach((s, i) => { const y = i * 94 + 2, h = 80; fill(g, '#0f5a3a', 0, y, w, h); g.strokeStyle = '#eef3ea'; g.lineWidth = 4; if (!i) { g.strokeRect(7, y + 7, w - 14, h - 14); text(g, s, w / 2, y + h / 2 + 2, 29, '#eef3ea', { max: w - 30 }); return; } g.beginPath(); for (const p of [[8, h / 2], [38, 10], [38, 24], [w - 40, 24], [w - 10, 10], [w - 28, h / 2], [w - 10, h - 10], [w - 40, h - 24], [38, h - 24], [38, h - 10]]) g.lineTo(p[0], y + p[1]); g.closePath(); g.stroke(); text(g, s, w / 2 + 4, y + h / 2 + 1, 17, '#eef3ea', { max: w - 92 }); }); }],
  ['assembly', 220, 190, (g, w, h) => { fill(g, '#0f8a52', 0, 0, w, h); const c = '#f2f7f3'; for (const [x, y, a] of [[40, 34, 0.8], [180, 34, 2.35], [40, 116, -0.8], [180, 116, -2.35]]) { g.save(); g.translate(x, y); g.rotate(a); shape(g, c, -20, -6, 4, -6, 4, -16, 24, 0, 4, 16, 4, 6, -20, 6); g.restore(); } for (const x of [84, 110, 136]) { disc(g, c, x, 56, 8); fill(g, c, x - 8, 66, 16, 34); } text(g, 'ASSEMBLY POINT', w / 2, 164, 22, c, { max: w - 16 }); }],
  ['acad1', 440, 150, academic('المبنى الأكاديمي الأول', 'FIRST ACADEMIC BUILDING', 'PREMIER BATIMENT PEDAGOGIQUE')], ['acad2', 440, 150, academic('المبنى الأكاديمي الثاني', 'SECOND ACADEMIC BUILDING', 'SECOND BATIMENT PEDAGOGIQUE')],
  ['parking', 560, 132, (g, w, h) => { fill(g, '#f0e14a', 0, 0, w, h); text(g, 'Faculty and Staff Parking', w / 2, h / 2 + 3, 58, '#2b2b20', { weight: 600, max: w - 24 }); }],
  ['south', 540, 154, board('#0f5a48', '#eef3ea', [['دار السكن للطلاب الجنوبية', 0.24, 0.24, { font: ARABIC, rtl: 1 }], ['SOUTH HALL OF RESIDENCE', 0.22, 0.54, { font: SERIF }], ['PAVILLON UNIVERSITAIRE SUD', 0.17, 0.8, { font: SERIF }]])],
  ['passage', 340, 90, board('#d6ebe1', '#1b5a44', [['SOUTH HALL', 0.5, 0.54]])],
  ['abhead', 440, 150, (g, w, h) => { fill(g, '#f2f3f2', 0, 0, w, h); star(g, 62, 58, 26, '#c8202c'); text(g, 'AB Bank', 178, 60, 44, '#3a3d40', { weight: 500 }); text(g, 'এটিএম', 350, 56, 46, '#c8202c', { font: BANGLA }); fill(g, '#d4d6d5', 0, 112, w, 28); ['#1f4fa3', '#2a62b8', '#2a62b8', '#23366f', '#2f86c5', '#c8452c', '#d98a1f'].forEach((c, i) => fill(g, c, 40 + i * 54, 119, 30, 14)); fill(g, '#c8202c', 0, 140, w, 10); }],
  ['abside', 380, 560, (g, w, h) => { const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#d23440'); s.addColorStop(0.55, '#b9c9d2'); s.addColorStop(1, '#cfdbe2'); fill(g, s, 0, 0, w, h); star(g, 230, 70, 28, '#fff'); text(g, 'ATM', 248, 160, 88, '#fff'); g.fillStyle = '#8f1b24'; g.beginPath(); g.roundRect(44, 50, 110, 300, 18); g.fill(); g.fillStyle = '#e25a64'; g.beginPath(); g.roundRect(54, 62, 90, 276, 12); g.fill(); for (let i = 0; i < 6; i++) fill(g, '#6d7c85', 190, 230 + i * 36, 150 - (i % 3) * 26, 10); fill(g, '#c8202c', 0, h - 74, w, 74); star(g, 92, h - 37, 20, '#fff'); text(g, 'AB Bank', 206, h - 36, 40, '#fff'); }],
  ['abatm', 230, 440, (g, w, h) => atm(g, w, h, '#c01f2b', 'ab')],
  ['snack', 340, 470, (g, w, h) => machine(g, w, h, '#dfe3e6', 22, 26, 222, 372, ['#d3352c', '#f2b21c', '#2467b8', '#2f9a4a', '#ef7a22', '#7a3b98', '#e6e2d6'], 5)],
  ['pubhead', 340, 100, (g, w, h) => { fill(g, '#06331f', 0, 0, w, h); disc(g, '#8fe04a', 42, 48, 24); disc(g, '#06331f', 42, 48, 13); text(g, 'পূবালী ব্যাংক পিএলসি', 160, 34, 26, '#c8f28a', { font: BANGLA, max: 170 }); text(g, 'PUBALI BANK PLC.', 160, 68, 21, '#fff', { max: 170 }); text(g, 'ATM', 294, 34, 26, '#fff'); text(g, 'CRM', 294, 68, 26, '#fff'); }],
  ['pubside', 300, 440, (g, w, h) => { fill(g, '#eef3f6', 0, 0, w, h); shape(g, '#1f9a4c', 0, 60, 120, 130, 60, 250, 0, 250); shape(g, '#e2b42a', 0, h, 0, 380, 180, 300, 300, 220, 300, 330, 120, h); g.fillStyle = '#157a40'; g.beginPath(); g.roundRect(108, 130, 88, 180, 12); g.fill(); fill(g, '#e2b42a', 124, 240, 56, 12); text(g, 'π', 152, 196, 52, '#e2b42a'); text(g, 'পাই ব্যাংকিং', 110, 36, 34, '#d99a1c', { font: BANGLA, max: 190 }); text(g, 'PUBALI BANK PLC.', 206, h - 24, 18, '#157a40', { max: 170 }); }],
  ['pubatm', 220, 440, (g, w, h) => atm(g, w, h, '#0f7a45')],
  ['drinks', 340, 500, (g, w, h) => { machine(g, w, h, '#1c8a3c', 22, 34, 214, 390, ['#e8f3ec', '#dfeee6', '#3d9a50', '#cfe4ee', '#f2f6f2'], 9); text(g, 'CLEMON', 278, 30, 24, '#f0f8ee', { max: 110 }); g.save(); g.translate(288, 410); g.rotate(-Math.PI / 2); text(g, 'CLEMON', 0, 0, 38, '#f0f8ee'); g.restore(); }],
  ['flagOIC', 300, 190, (g, w, h) => { fill(g, '#eef0ec', 0, 0, w, h); globe(g, w / 2, h / 2, 62); }], ['flagBD', 300, 190, (g, w, h) => { fill(g, '#0c5a42', 0, 0, w, h); disc(g, '#c8283a', w * 0.45, h / 2, 60); }], ['flagIUT', 300, 190, (g, w, h) => { fill(g, '#0f6a48', 0, 0, w, h); disc(g, '#eef0ec', w * 0.56, h / 2, 62); disc(g, '#0f6a48', w * 0.56, h / 2, 40); disc(g, '#c8283a', w * 0.56, h / 2, 22); }],
  ['banner', 220, 260, (g, w, h) => { fill(g, '#eef1f3', 0, 0, w, h); shape(g, '#2a5f9a', 0, h, 0, h * 0.74, w * 0.45, h * 0.64, w, h * 0.8, w, h); shape(g, '#6fa3cf', 0, h * 0.72, w * 0.45, h * 0.61, w, h * 0.77, w, h * 0.72, w * 0.5, h * 0.56, 0, h * 0.67); crest(g, w / 2, 62, 84); fill(g, '#5a6a74', 40, 122, w - 80, 7); fill(g, '#8b98a0', 58, 138, w - 116, 5); }],
  ['cds', 640, 190, (g, w, h) => { crest(g, 84, 95, 176); text(g, 'CDS', w / 2, h / 2 + 8, 148, '#fdfdfa', { font: '"Century Gothic", "Trebuchet MS", sans-serif' }); globe(g, 552, 95, 80); }],
  ['ttcourt', 200, 230, (g, w, h) => { fill(g, '#12803f', 0, 0, w, h); text(g, 'TABLE TENNIS', w / 2, 42, 27, '#f2e23a', { max: w - 16 }); text(g, 'COURT', w / 2, 74, 27, '#f2e23a'); for (let i = 0; i < 4; i++) fill(g, '#dcefe2', 26, 108 + i * 22, w - 52 - (i % 2) * 24, 6); }],
  ['serving', 340, 120, (g, w, h) => { const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#5fa04a'); s.addColorStop(1, '#2f6a34'); fill(g, s, 0, 0, w, h); for (let i = 0; i < 26; i++) disc(g, ['#c9482f', '#e0a02a', '#7fb84a'][i % 3], 12 + i * 13, 24 + (i * 7) % 12, 6); text(g, 'SERVING SECTION', w / 2, 78, 34, '#fff', { max: w - 24 }); }],
  ['exit', 150, 64, (g, w, h) => { fill(g, '#b3231f', 0, 0, w, h); text(g, 'EXIT', w / 2, h / 2 + 2, 42, '#fff'); }],
  ['clock', 110, 110, (g, w) => { disc(g, '#5a4326', w / 2, w / 2, 53); disc(g, '#f3f1e8', w / 2, w / 2, 45); g.strokeStyle = '#1c1d20'; g.lineWidth = 5; g.beginPath(); g.moveTo(55, 55); g.lineTo(55, 22); g.moveTo(55, 55); g.lineTo(78, 66); g.stroke(); for (let i = 0; i < 12; i++) disc(g, '#1c1d20', 55 + Math.sin(i * Math.PI / 6) * 38, 55 - Math.cos(i * Math.PI / 6) * 38, 3); }],
  ['door', 170, 60, (g, w, h) => { fill(g, '#1c2f2a', 0, 0, w, h); fill(g, '#dfe6e0', 20, 16, w - 40, 8); fill(g, '#dfe6e0', 38, 34, w - 76, 8); }],
  ['notice', 150, 190, (g, w, h) => { fill(g, '#dfe5dc', 0, 0, w, h); disc(g, '#4f9a6a', w / 2, 76, 40); disc(g, '#dfe5dc', w / 2, 76, 28); for (let i = 0; i < 4; i++) fill(g, '#7c8a82', 24, 134 + i * 12, w - 48, 5); }],
  ...ARROWS.flatMap(s => [[`>${s}`, 330, 60, arrow(s)], [`<${s}`, 330, 60, arrow(s, 1)]]),
];

// ---------------------------------------------------------------- packing: tallest first, in rows
const AT = {};
{ let x = GAP, y = GAP, row = 0; for (const [k, w, h] of [...LIST].sort((a, b) => b[2] - a[2])) { if (x + w + GAP > S) { x = GAP; y += row + GAP; row = 0; } AT[k] = [x, y, w, h]; x += w + GAP; row = Math.max(row, h); } if (y + row > S) console.error('details-art: the sheet is full'); }

export function drawBoards() {
  const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  for (const [k, w, h, draw] of LIST) { const [x, y] = AT[k]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); draw(g, w, h); g.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
// A picture w metres wide (and h high, or as high as its shape asks for), centred on the origin and facing +z.
export function boardPicture(key, w, h) {
  const [x, y, pw, ph] = AT[key], g = new THREE.PlaneGeometry(w, h || w * ph / pw).toNonIndexed(), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + 1 + uv.getX(i) * (pw - 2)) / S, 1 - (y + 1 + (1 - uv.getY(i)) * (ph - 2)) / S);
  return g;
}

// White salts washed out of old brick: dense at the foot of the picture, streaks above. See-through elsewhere.
export function stainTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d'), r = seeded(23);
  for (let i = 0; i < 1500; i++) { const y = 1 - r() ** 1.7, x = r() * 512, w = 5 + r() * 34, a = 0.05 + 0.13 * y * r(); g.fillStyle = `rgba(232,222,212,${a})`; for (const o of [0, 512, -512]) g.fillRect(x + o, y * 256 - 4, w, 3 + r() * 6); }
  for (let i = 0; i < 90; i++) { const x = r() * 505, h = 40 + r() * 150; g.fillStyle = `rgba(232,222,212,${0.05 + r() * 0.12})`; g.fillRect(x, 256 - h, 2 + r() * 5, h); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
