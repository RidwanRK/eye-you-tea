// The other players: a student (and a bike when they ride) per person, smoothed between messages,
// with a name tag above the head.
import * as THREE from 'three';
import { Bike } from './bike.js';
import { clamp } from './util.js';

const MAX_SHOWN = 24, TAG_RANGE = 70;
export const SHIRTS = [null, '#e6e2d8', '#3f8f5b', '#d9a53a', '#8e2f3c', '#7a5fb0', '#e07b39', '#2e8f95', '#d982a5'];
export const shirtColor = i => SHIRTS[i % SHIRTS.length] || '#9db7d3';

export class Others {
  constructor(scene, camera, col, character, bike, prepare) {
    Object.assign(this, { camera, col, character, bikeMats: bike.mats, prepare });
    this.group = new THREE.Group(); scene.add(this.group);
    this.shown = new Map(); this.layer = document.getElementById('tags'); this.v = new THREE.Vector3(); this.shirts = new Map();
  }
  // The student's body material with the shirt dyed; made once per colour.
  shirt(i) {
    const k = i % SHIRTS.length; if (!SHIRTS[k]) return null;
    if (!this.shirts.has(k)) { const m = dye(this.character.bodyMaterial, SHIRTS[k]); if (!m) return null; this.shirts.set(k, m); }
    const m = this.shirts.get(k); this.prepare(m); return m;
  }
  add(p) {
    const c = this.character.spawn(this.shirt(p.s.shirt)); c.root.rotation.order = 'YXZ'; this.group.add(c.root);
    const tag = document.createElement('div'); tag.className = 'tag'; tag.style.setProperty('--c', shirtColor(p.s.shirt)); this.layer.appendChild(tag);
    const o = { p, c, tag, bike: null, x: p.s.x, y: p.s.y, h: p.s.h, up: 0, a: p.s.a, v: 0, riding: false }; this.shown.set(p.id, o); return o;
  }
  remove(id) {
    const o = this.shown.get(id); if (!o) return;
    this.group.remove(o.c.root); o.c.dispose(); this.dropBike(o); o.tag.remove(); this.shown.delete(id);
  }
  dropBike(o) { if (!o.bike) return; this.group.remove(o.bike.group); o.bike.group.traverse(m => m.geometry?.dispose()); o.bike = null; }

  update(dt, peers, tags) {
    const cam = this.camera.position, list = [];
    for (const p of peers.values()) if (p.play) list.push([Math.hypot(p.s.x - cam.x, p.s.y + cam.z), p]);
    list.sort((a, b) => a[0] - b[0]); list.length = Math.min(list.length, MAX_SHOWN);
    const keep = new Set(list.map(([, p]) => p.id));
    for (const id of [...this.shown.keys()]) if (!keep.has(id)) this.remove(id);
    for (const [, p] of list) this.move(this.shown.get(p.id) || this.add(p), dt, tags);
  }
  move(o, dt, tags) {
    const { p } = o, s = p.s, age = Math.min(0.35, (performance.now() - p.at) / 1000), ease = k => 1 - Math.exp(-dt * k);
    // aim a little ahead along their heading, to hide the time messages take
    const tx = s.x + Math.sin(s.a) * s.v * age, ty = s.y - Math.cos(s.a) * s.v * age, gap = Math.hypot(tx - o.x, ty - o.y);
    const k = gap > 12 ? 1 : ease(9);
    o.x += (tx - o.x) * k; o.y += (ty - o.y) * k;
    // height above the ground is what gets smoothed, so nobody floats on their way down steps
    const up = s.h - this.col.floor(s.x, s.y, s.h); o.up += ((up < 0.06 ? 0 : up) - o.up) * ease(14); o.h = this.col.floor(o.x, o.y, s.h) + o.up;
    o.a += Math.atan2(Math.sin(s.a - o.a), Math.cos(s.a - o.a)) * ease(10); o.v += (s.v - o.v) * ease(8);
    const root = o.c.root;
    if (s.ride) {
      if (!o.bike) { o.bike = new Bike(this.bikeMats); this.group.add(o.bike.group); }
      const b = o.bike; b.ridden = true; b.x = o.x; b.y = o.y; b.heading = o.a; b.v = o.v;
      b.steer += (s.steer - b.steer) * ease(9); b.lean += (s.lean - b.lean) * ease(9); b.pedalling += (s.ped - b.pedalling) * ease(8); b.footDown += (s.foot - b.footDown) * ease(8);
      b.roll(dt); b.sync(); root.position.copy(b.group.position); root.rotation.copy(b.group.rotation); o.c.ride(dt, b); o.riding = true;
    } else {
      if (o.riding) { o.riding = false; o.c.standUp(); this.dropBike(o); }
      root.position.set(o.x, o.h, -o.y); root.rotation.set(0, o.a, 0); o.c.update(dt, o.v < 0.05 ? 0 : o.v, o.up > 0.02);
    }
    this.label(o, tags);
  }
  label(o, on) {
    const el = o.tag, cam = this.camera, v = this.v.set(o.x, o.h + (o.riding ? 2.05 : 2.0), -o.y), d = v.distanceTo(cam.position);
    let show = on && d < TAG_RANGE;
    if (show) { v.project(cam); show = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 && this.col.cameraClear(cam.position.x, -cam.position.z, cam.position.y, o.x, o.y, o.h + 2) > 0.97; }
    el.style.opacity = show ? clamp((TAG_RANGE - d) / 15, 0, 1).toFixed(2) : 0;
    if (!show) return;
    if (el.textContent !== o.p.name) el.textContent = o.p.name;
    el.style.transform = `translate(${((v.x * 0.5 + 0.5) * innerWidth).toFixed(1)}px, ${((-v.y * 0.5 + 0.5) * innerHeight).toFixed(1)}px) translate(-50%, -100%) scale(${(1 - Math.min(0.35, d / 160)).toFixed(3)})`;
  }
}

// Recolour only the light blue shirt pixels of the body texture; skin, trousers and shoes stay as they are.
function dye(base, hex) {
  const img = base.map && base.map.image; if (!img || !img.width) return null;
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const id = g.getImageData(0, 0, c.width, c.height), d = id.data, n = parseInt(hex.slice(1), 16), R = n >> 16, G = (n >> 8) & 255, B = n & 255;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], gr = d[i + 1], b = d[i + 2];
    if (b < 105 || b < r + 6 || b < gr) continue;
    const w = clamp((b - r - 6) / 14, 0, 1), l = (r * 0.3 + gr * 0.59 + b * 0.11) / 176;
    d[i] += (Math.min(255, R * l) - r) * w; d[i + 1] += (Math.min(255, G * l) - gr) * w; d[i + 2] += (Math.min(255, B * l) - b) * w;
  }
  g.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = base.map.colorSpace; t.flipY = base.map.flipY; t.wrapS = base.map.wrapS; t.wrapT = base.map.wrapT; t.anisotropy = base.map.anisotropy; t.channel = base.map.channel;
  const m = base.clone(); m.map = t; m.name = 'body-dyed'; return m;
}
