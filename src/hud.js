// Labels over buildings, the info card, and the minimap that turns with the camera.
import * as THREE from 'three';
import { distToPoly } from './util.js';
import { shirtColor } from './others.js';
import { asset } from './assets.js';

const MM = { S: 2, X0: -330, Y1: 260, RANGE: 150 };
const SHOW = 15, HIDE = 20, LABEL_RANGE = 120, MAX_LABELS = 6;

export class HUD {
  constructor(landmarks, camera, col) {
    this.lm = landmarks; this.camera = camera; this.col = col; this.enabled = true;
    this.layer = document.getElementById('labels');
    this.card = document.getElementById('card');
    this.cardName = document.getElementById('cardName'); this.cardFloors = document.getElementById('cardFloors'); this.cardText = document.getElementById('cardText');
    this.current = null; this.tick = 0;
    for (const l of landmarks) {
      const d = document.createElement('div'); d.className = 'lbl'; d.textContent = l.name; d.style.opacity = 0;
      this.layer.appendChild(d); l.el = d; l.anchor = new THREE.Vector3(l.x, l.labelH, -l.y);
    }
    this.mm = document.getElementById('mm'); this.ctx = this.mm.getContext('2d');
    this.img = new Image(); this.img.src = asset('data/minimap.png');
    this.v = new THREE.Vector3();
  }
  setLabels(on) { this.enabled = on; if (!on) for (const l of this.lm) l.el.style.opacity = 0; }
  update(player, dt) {
    this.labels();
    if ((this.tick += dt) > 0.1) { this.tick = 0; this.infoCard(player); }
    this.minimap(player);
  }
  labels() {
    if (!this.enabled) return;
    const cam = this.camera, W = innerWidth, H = innerHeight, cp = cam.position;
    const cand = [];
    for (const l of this.lm) {
      const d = cp.distanceTo(l.anchor);
      if (d > LABEL_RANGE) { l.el.style.opacity = 0; continue; }
      this.v.copy(l.anchor).project(cam);
      if (this.v.z > 1 || Math.abs(this.v.x) > 1.1 || Math.abs(this.v.y) > 1.1) { l.el.style.opacity = 0; continue; }
      if (this.col.cameraClear(cp.x, -cp.z, cp.y, l.x, l.y, l.labelH, l.id) < 0.97) { l.el.style.opacity = 0; continue; }
      cand.push([d, l, (this.v.x * 0.5 + 0.5) * W, (-this.v.y * 0.5 + 0.5) * H]);
    }
    cand.sort((a, b) => a[0] - b[0]);
    cand.forEach(([d, l, x, y], i) => {
      if (i >= MAX_LABELS) { l.el.style.opacity = 0; return; }
      const op = d < 80 ? 1 : 1 - (d - 80) / (LABEL_RANGE - 80);
      l.el.style.opacity = op.toFixed(2);
      l.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) scale(${(1 - Math.min(0.25, d / 480)).toFixed(3)})`;
    });
  }
  infoCard(p) {
    let best = null, bd = Infinity;
    for (const l of this.lm) {
      let d = Infinity;
      for (const a of l.area) d = Math.min(d, distToPoly(p.x, p.y, a));
      if (d < bd) { bd = d; best = l; }
    }
    if (this.current && this.current !== best) {
      const cd = Math.min(...this.current.area.map(a => distToPoly(p.x, p.y, a)));
      if (cd > HIDE || bd < SHOW) this.hide();
    }
    if (!this.current && best && bd < SHOW) this.show(best);
    if (this.current && bd > HIDE && best === this.current) this.hide();
  }
  show(l) {
    this.current = l;
    this.cardName.textContent = l.name;
    this.cardFloors.textContent = l.floors ? `${l.floors} floor${l.floors > 1 ? 's' : ''}${l.id.endsWith('hall') && l.id !== 'ub_hall' ? ' per wing' : ''}` : '';
    this.cardText.textContent = l.text;
    this.card.classList.add('show');
  }
  hide() { this.current = null; this.card.classList.remove('show'); }
  minimap(p) {
    const c = this.ctx, N = this.mm.width, R = N / 2;
    const k = (R / MM.RANGE) / MM.S; // canvas px per image px
    const fx = -Math.sin(p.yaw), fy = Math.cos(p.yaw);
    const alpha = Math.atan2(fx, fy); // bearing of the view, clockwise from north
    c.save(); c.clearRect(0, 0, N, N);
    c.beginPath(); c.arc(R, R, R, 0, Math.PI * 2); c.clip();
    c.fillStyle = '#93a093'; c.fillRect(0, 0, N, N);
    c.translate(R, R); c.rotate(-alpha);
    if (this.img.complete) {
      c.scale(k, k);
      c.drawImage(this.img, -(p.x - MM.X0) * MM.S, -(MM.Y1 - p.y) * MM.S);
      c.setTransform(1, 0, 0, 1, 0, 0);
    }
    c.restore();
    // landmark names, kept upright
    c.font = '600 17px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const ca = Math.cos(-alpha), sa = Math.sin(-alpha), ppm = R / MM.RANGE;
    for (const l of this.lm) {
      if (!l.mini) continue;
      const ex = (l.x - p.x) * ppm, ny = -(l.y - p.y) * ppm;
      const X = R + ex * ca - ny * sa, Y = R + ex * sa + ny * ca;
      if (Math.hypot(X - R, Y - R) > R - 22) continue;
      c.lineWidth = 4; c.strokeStyle = 'rgba(255,255,255,.85)'; c.strokeText(l.short || l.name, X, Y);
      c.fillStyle = '#2a201b'; c.fillText(l.short || l.name, X, Y);
    }
    // where the mini-games are played: pink circles, filled and pulsing while one has people in line or a match on
    // (markers, live: set by src/games/plaza-games.js)
    const beat = 0.5 + 0.5 * Math.sin(performance.now() / 260);
    c.font = '700 13px system-ui, sans-serif';
    for (const m of this.markers || []) {
      const ex = (m.x - p.x) * ppm, ny = -(m.y - p.y) * ppm, X = R + ex * ca - ny * sa, Y = R + ex * sa + ny * ca;
      if (Math.hypot(X - R, Y - R) > R - 16) continue;
      const on = this.live?.has(m.key), r = Math.max(11, m.r * ppm);
      c.beginPath(); c.arc(X, Y, r, 0, Math.PI * 2);
      c.fillStyle = on ? `rgba(232,70,124,${(0.35 + 0.35 * beat).toFixed(2)})` : 'rgba(232,70,124,.22)'; c.fill();
      c.lineWidth = 4; c.strokeStyle = '#fff'; c.stroke(); c.lineWidth = 2.5; c.strokeStyle = '#e8467c'; c.stroke();
      c.lineWidth = 3.5; c.strokeStyle = 'rgba(255,255,255,.9)'; c.strokeText(m.label, X, Y + r + 10);
      c.fillStyle = '#a0204f'; c.fillText(m.label, X, Y + r + 10);
    }
    // the motorbike, while you are away from it
    if (!p.riding) {
      const ex = (p.bike.x - p.x) * ppm, ny = -(p.bike.y - p.y) * ppm, far = Math.min(1, (R - 40) / Math.max(1, Math.hypot(ex, ny)));
      const X = R + (ex * ca - ny * sa) * far, Y = R + (ex * sa + ny * ca) * far;
      c.fillStyle = '#b5241b'; c.strokeStyle = '#fff'; c.lineWidth = 3;
      c.beginPath(); c.arc(X, Y, 15, 0, Math.PI * 2); c.fill(); c.stroke();
      c.lineWidth = 2; c.beginPath(); c.arc(X - 5.5, Y + 2.5, 4, 0, Math.PI * 2); c.moveTo(X + 9.5, Y + 2.5); c.arc(X + 5.5, Y + 2.5, 4, 0, Math.PI * 2);
      c.moveTo(X - 5.5, Y + 2.5); c.lineTo(X - 2, Y - 4); c.lineTo(X + 4, Y - 4); c.lineTo(X + 5.5, Y + 2.5); c.moveTo(X + 4, Y - 4); c.lineTo(X + 3, Y - 7); c.stroke();
    }
    // other players, in the colour of their shirt
    for (const o of this.peers?.values() || []) {
      if (!o.play) continue;
      const ex = (o.s.x - p.x) * ppm, ny = -(o.s.y - p.y) * ppm, X = R + ex * ca - ny * sa, Y = R + ex * sa + ny * ca;
      if (Math.hypot(X - R, Y - R) > R - 12) continue;
      c.fillStyle = shirtColor(o.s.shirt); c.strokeStyle = '#1b1410'; c.lineWidth = 3; c.beginPath(); c.arc(X, Y, 9, 0, Math.PI * 2); c.fill(); c.stroke();
    }
    // player arrow
    c.save(); c.translate(R, R);
    c.fillStyle = '#e0b25c'; c.strokeStyle = '#1b1410'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(0, -16); c.lineTo(11, 12); c.lineTo(0, 6); c.lineTo(-11, 12); c.closePath(); c.fill(); c.stroke();
    c.restore();
    // north marker on the rim
    const nx = R + Math.sin(-alpha) * (R - 18), ny2 = R - Math.cos(-alpha) * (R - 18);
    c.fillStyle = '#b3402c'; c.beginPath(); c.arc(nx, ny2, 14, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fff'; c.font = '700 17px system-ui, sans-serif'; c.fillText('N', nx, ny2 + 1);
  }
}
