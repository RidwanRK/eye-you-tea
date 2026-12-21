// Signs, posters, chair backs and shop shelves of the CDS, drawn on one canvas and shared by one material.
import * as THREE from 'three';

export const SIZE = [2048, 1024];
// where each picture sits: x, y, width, height in pixels
export const ART = {
  name: [0, 0, 1040, 320], west: [1060, 0, 360, 120], staff: [1060, 130, 360, 120], menu: [1440, 0, 600, 120], hours: [1440, 130, 280, 180],
  smoke: [0, 340, 220, 320], tidy: [240, 340, 220, 320], notice: [480, 340, 220, 300], caution: [720, 340, 160, 160], bin: [720, 510, 160, 160],
  chair: [900, 340, 300, 300], shelf: [0, 680, 1180, 340], screen: [1220, 340, 500, 300],
  grille: [1220, 660, 240, 360], shutter: [1500, 660, 256, 256], clock: [1740, 340, 148, 148], ring: [1900, 340, 148, 148], east: [1740, 130, 300, 100], ice: [1740, 500, 300, 150], female: [1780, 660, 260, 170], male: [1780, 840, 260, 170], wash: [1500, 922, 270, 100],
};
const LIME = '#b4dc12', FONT = '"Century Gothic", "Trebuchet MS", system-ui, sans-serif';

export function drawArt() {
  const c = document.createElement('canvas'); [c.width, c.height] = SIZE;
  const g = c.getContext('2d'), at = (k, fn) => { const [x, y, w, h] = ART[k]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); fn(w, h); g.restore(); };
  const fill = (s, x, y, w, h) => { g.fillStyle = s; g.fillRect(x, y, w, h); };
  const text = (s, x, y, font, color, max) => { g.font = font; g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y, max); };
  const disc = (x, y, r, s) => { g.fillStyle = s; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  const shape = (s, ...p) => { g.fillStyle = s; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); };

  at('chair', (w, h) => { // honeycomb back (first, because its mask clears everything else)
    g.strokeStyle = LIME; g.lineWidth = 21; g.beginPath(); g.roundRect(12, 12, w - 24, h - 6, 46); g.stroke();
    const r = 47, dx = r * Math.sqrt(3); g.lineWidth = 15;
    for (let j = -1; j < 5; j++) for (let i = -1; i < 5; i++) { const x = 28 + i * dx + (j & 1) * dx / 2, y = 34 + j * r * 1.5; g.beginPath(); for (let k = 0; k < 6; k++) g.lineTo(x + r * Math.sin(k * Math.PI / 3), y + r * Math.cos(k * Math.PI / 3)); g.closePath(); g.stroke(); }
    g.globalCompositeOperation = 'destination-in'; g.fillStyle = '#000'; g.beginPath(); g.roundRect(2, 2, w - 4, h + 20, 54); g.fill();
  });
  at('name', () => { // cut-out letters: everything not painted stays see-through
    text('CDS', 520, 108, `700 212px ${FONT}`, '#fff', 560); text('Central Departmental Shop', 520, 274, `700 74px ${FONT}`, '#fff', 1030);
    // left: a shield over a ribbon; right: a globe held by a crescent (simplified, not the real emblems)
    shape('#7d8a82', 80, 6, 146, 38, 139, 144, 21, 144, 14, 38); shape('#eef0ec', 80, 16, 136, 46, 130, 135, 30, 135, 24, 46);
    fill('#7d8a82', 46, 98, 68, 8); fill('#7d8a82', 46, 114, 68, 8); shape('#7d8a82', 80, 44, 106, 84, 54, 84);
    shape('#eef0ec', 8, 150, 152, 150, 140, 172, 152, 196, 8, 196, 20, 172);
    disc(945, 104, 94, '#4f8272'); disc(957, 98, 80, '#eef0ec'); g.strokeStyle = '#9fb0a8'; g.lineWidth = 5;
    for (const k of [0.35, 0.8]) { g.beginPath(); g.ellipse(957, 98, 78 * k, 78, 0, 0, 7); g.stroke(); g.beginPath(); g.ellipse(957, 98, 78, 78 * k, 0, 0, 7); g.stroke(); }
    disc(957, 98, 15, '#3c5f53');
  });
  const green = (k, ...lines) => at(k, (w, h) => {
    fill('#0f6a47', 0, 0, w, h); g.strokeStyle = '#dfeee6'; g.lineWidth = 5; g.strokeRect(6, 6, w - 12, h - 12);
    lines.forEach((s, i) => text(s, w / 2, lines.length === 1 ? h / 2 : h * (0.32 + i * 0.36), `700 ${lines.length === 1 ? 54 : 36}px ${FONT}`, '#fff', w - 34));
  });
  green('west', 'WEST SHOP'); green('east', 'EAST SHOP'); green('wash', 'WASHROOM'); green('staff', 'RESERVED FOR', 'STAFF MEMBERS');
  at('menu', (w, h) => { fill('#c01f36', 0, 0, w, h); fill('#ff5a6e', 0, 0, w, 6); fill('#ff5a6e', 0, h - 6, w, 6); text('TEA · COFFEE · SNACKS · STATIONERY', w / 2, h / 2 + 2, `700 44px ${FONT}`, '#fff3ea', w - 40); });
  at('hours', (w, h) => { fill('#f6f6f2', 0, 0, w, h); fill('#0f6a47', 0, 0, w, 52); text('OPEN', w / 2, 28, `700 34px ${FONT}`, '#fff'); text('7 AM – 2 AM', w / 2, 92, `700 42px ${FONT}`, '#222', w - 20); text('every day', w / 2, 142, `500 30px ${FONT}`, '#444'); });
  const board = (k, label, draw) => at(k, (w, h) => { fill('#17120f', 0, 0, w, h); disc(w / 2, 120, 84, '#f4f1ea'); draw(w / 2, 120); text(label, w / 2, 258, `700 27px ${FONT}`, '#f4f1ea', w - 20); });
  const person = (x, y, s, color) => { // someone dropping litter in a bin
    disc(x - 14 * s, y - 38 * s, 9 * s, color); g.strokeStyle = color; g.lineWidth = 11 * s; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x - 16 * s, y - 20 * s); g.lineTo(x - 18 * s, y + 36 * s); g.moveTo(x - 14 * s, y - 16 * s); g.lineTo(x + 14 * s, y - 4 * s); g.stroke();
    shape(color, x + 6 * s, y + 8 * s, x + 40 * s, y + 8 * s, x + 35 * s, y + 44 * s, x + 11 * s, y + 44 * s);
  };
  board('smoke', 'NO SMOKING', (x, y) => { fill('#222', x - 48, y - 8, 78, 18); fill('#d8752a', x + 32, y - 8, 14, 18); g.strokeStyle = '#c9252b'; g.lineWidth = 15; g.beginPath(); g.arc(x, y, 74, 0, 7); g.moveTo(x - 52, y - 52); g.lineTo(x + 52, y + 52); g.stroke(); });
  board('tidy', 'USE THE BINS', (x, y) => person(x, y, 1, '#222'));
  at('bin', () => person(74, 78, 1.35, '#f3f7f4'));
  at('notice', (w, h) => { fill('#e6e1ea', 0, 0, w, h); fill('#6c5a80', 40, 18, w - 80, 14); for (let i = 0; i < 13; i++) fill('#8d8596', 20, 52 + i * 18, (w - 40) * (0.7 + 0.3 * Math.sin(i * 2.3) ** 2), 6); });
  at('caution', () => { disc(80, 80, 76, '#f0a51e'); shape('#2a1c08', 80, 18, 104, 58, 56, 58); text('CAUTION', 80, 84, `800 29px ${FONT}`, '#2a1c08', 136); text('GLASS', 80, 114, `700 22px ${FONT}`, '#2a1c08'); });
  const toilet = (k, label) => at(k, (w, h) => { // a figure and a word on green
    fill('#0f6a47', 0, 0, w, h); g.strokeStyle = '#dfeee6'; g.lineWidth = 5; g.strokeRect(6, 6, w - 12, h - 12); const c = '#fff', x = 58; disc(x, 38, 14, c);
    if (k === 'female') { shape(c, x - 12, 56, x + 12, 56, x + 30, 112, x - 30, 112); fill(c, x - 13, 110, 10, 36); fill(c, x + 3, 110, 10, 36); } else { fill(c, x - 18, 56, 36, 50); fill(c, x - 15, 104, 13, 42); fill(c, x + 2, 104, 13, 42); }
    text(label, 168, 68, `800 36px ${FONT}`, c, 144); text('WASHROOM', 168, 110, `600 24px ${FONT}`, c, 144);
  });
  toilet('female', 'FEMALE'); toilet('male', 'MALE');
  at('grille', (w, h) => { // window with a black iron grille of squares and diagonals
    fill('#5d6d73', 0, 0, w, h); fill('#46545a', w / 2, 0, w / 2, h); g.strokeStyle = '#0d0e10'; g.lineWidth = 5; g.beginPath(); const nx = 4, ny = 6, a = w / nx, b = h / ny;
    for (let i = 0; i <= nx; i++) { g.moveTo(i * a, 0); g.lineTo(i * a, h); } for (let j = 0; j <= ny; j++) { g.moveTo(0, j * b); g.lineTo(w, j * b); }
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const up = (i + j) % 2; g.moveTo(i * a, (j + up) * b); g.lineTo((i + 1) * a, (j + 1 - up) * b); } g.stroke(); g.lineWidth = 14; g.strokeRect(0, 0, w, h);
  });
  at('shutter', (w, h) => { for (let i = 0; i < 16; i++) { const y = i * h / 16, s = g.createLinearGradient(0, y, 0, y + h / 16); s.addColorStop(0, '#a99a6c'); s.addColorStop(0.2, '#e6d9ac'); s.addColorStop(0.7, '#dccd9c'); s.addColorStop(1, '#b8a878'); fill(s, 0, y, w, h / 16); } });
  at('clock', () => { disc(74, 74, 72, '#1c1d20'); disc(74, 74, 62, '#f5f4ef'); g.strokeStyle = '#1c1d20'; g.lineWidth = 6; g.beginPath(); for (let i = 0; i < 12; i++) { const s = Math.sin(i * Math.PI / 6), c = Math.cos(i * Math.PI / 6); g.moveTo(74 + s * 50, 74 + c * 50); g.lineTo(74 + s * 58, 74 + c * 58); } g.moveTo(74, 74); g.lineTo(100, 58); g.moveTo(74, 74); g.lineTo(74, 28); g.stroke(); });
  at('ring', () => { disc(74, 74, 73, '#c5202c'); disc(74, 74, 54, '#f6f3ee'); fill('#26262a', 40, 68, 56, 13); fill('#d8752a', 97, 68, 10, 13); g.strokeStyle = '#c5202c'; g.lineWidth = 13; g.beginPath(); g.moveTo(35, 35); g.lineTo(113, 113); g.stroke(); });
  at('ice', (w, h) => { fill('#b81f28', 0, 0, w, h); disc(76, 52, 30, '#f8efe2'); disc(58, 70, 22, '#f3d9c0'); disc(94, 70, 22, '#f8efe2'); shape('#d99a4e', 40, 78, 112, 78, 76, 144); text('ICE CREAM', 206, 78, `800 34px ${FONT}`, '#fff6ea', 170); });
  at('screen', (w, h) => { fill('#08090b', 0, 0, w, h); const s = g.createLinearGradient(0, 0, w, h); s.addColorStop(0, '#1b2028'); s.addColorStop(0.5, '#0a0b0e'); fill(s, 14, 14, w - 28, h - 34); });
  at('shelf', (w, h) => { // rows of packets, tins, bottles and notebooks
    const r = random(7), tones = ['#d3352c', '#f2b21c', '#2467b8', '#2f9a4a', '#e8e4da', '#7a3b98', '#ef7a22', '#1b1b1e', '#d94f8a', '#58b5d6'], tone = () => tones[Math.floor(r() * 10)];
    fill('#cfc8b8', 0, 0, w, h);
    for (let row = 0; row < 4; row++) {
      const y = row * 85; fill('#77705f', 0, y, w, 26); fill('#efece2', 0, y + 76, w, 9);
      for (let x = 6; x < w - 20; x += 5) {
        const n = 2 + Math.floor(r() * 4), pw = 16 + r() * 24, ph = 34 + r() * 26, a = tone(), b = tone();
        for (let k = 0; k < n && x < w - 20; k++, x += pw + 2) { fill(a, x, y + 76 - ph, pw, ph); fill(b, x + 2, y + 76 - ph * 0.65, pw - 4, ph * 0.28); }
      }
    }
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const random = s => () => (s = (s * 16807) % 2147483647) / 2147483647;

// Speckled cement floor tiles (30 cm) and pale glazed wall tiles (60 cm); the picture covers 1.2 m.
export function drawTiles(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d'), r = random(11), floor = kind === 'floor', n = floor ? 4 : 2, p = 512 / n;
  g.fillStyle = floor ? '#aeaca3' : '#d3d4d2'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const l = floor ? 202 + r() * 11 : 232 + r() * 7; g.fillStyle = floor ? `rgb(${l},${l - 1},${l - 8})` : `rgb(${l},${l},${l + 1})`; g.fillRect(i * p + 1.5, j * p + 1.5, p - 3, p - 3); }
  if (floor) for (let i = 0; i < 9000; i++) { const l = r() < 0.55 ? 120 + r() * 50 : 225 + r() * 25; g.fillStyle = `rgba(${l},${l - 4},${l - 12},.55)`; g.fillRect(r() * 512, r() * 512, 1 + r() * 2.4, 1 + r() * 2.4); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 1.2, 1 / 1.2); t.anisotropy = 8; return t;
}
