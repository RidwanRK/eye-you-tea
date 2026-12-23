// What the plaza games put on campus: the watcher and the painted course of Red Light, Green Light, the glass of the
// bridge and the sign-up booth, and the countdown boards. All of it original: a wooden sentinel with lamp eyes, not
// anyone's doll; candy-coloured lines; boards with red digits.
import * as THREE from 'three';
import { RLGL } from '../../shared/games/plaza.js';
import { PANELS, BOOTH, FINISH } from '../../shared/games/glass.js';

const facing = (dx, dy) => Math.atan2(dx, -dy);
const PINK = 0xe8467c, CANDY = 0xffd23f;

// ---------------------------------------------------------------- a board with lines of text, lit by itself
export class Board {
  constructor(w, h, px = 512) {
    this.c = document.createElement('canvas'); this.c.width = px; this.c.height = Math.round(px * h / w);
    this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.group = new THREE.Group();
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false }));
    const back = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, h + 0.2, 0.12), new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.6 }));
    face.position.z = 0.065; this.group.add(back, face); this.key = '';
  }
  // lines: [text, colour, size as a fraction of the height]
  draw(lines) {
    const key = JSON.stringify(lines); if (key === this.key) return; this.key = key;
    const g = this.c.getContext('2d'), W = this.c.width, H = this.c.height;
    g.fillStyle = '#070708'; g.fillRect(0, 0, W, H);
    const total = lines.reduce((s, l) => s + l[2], 0) * H * 1.15; let y = (H - total) / 2;
    g.textAlign = 'center'; g.textBaseline = 'top';
    for (const [text, colour, size] of lines) {
      const px = size * H; g.font = `800 ${px}px ui-monospace, Consolas, monospace`; g.fillStyle = colour;
      g.shadowColor = colour; g.shadowBlur = px * 0.25; g.fillText(text, W / 2, y); g.shadowBlur = 0; y += px * 1.15;
    }
    this.tex.needsUpdate = true;
  }
  at(x, y, h, dx, dy) { this.group.position.set(x, h, -y); this.group.rotation.y = facing(dx, dy); return this; }
}
export const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// ---------------------------------------------------------------- Red Light, Green Light
export class RedLightView {
  constructor(useSun) {
    this.group = new THREE.Group(); this.group.visible = false;
    this.mats = [];
    const std = (color, o = {}) => { const m = new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...o }); this.mats.push(m); useSun(m); return m; };
    // the watcher: a carved wooden figure on a plinth, painted in bands, with a round faceless head and two lamps for eyes
    const w = new THREE.Group(), wood = std(0xb88a5a), band = std(0xc0392b), cream = std(0xefe3c8), stone = std(0x8d8a84);
    const part = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = true; m.receiveShadow = true; w.add(m); return m; };
    part(new THREE.BoxGeometry(2.2, 0.8, 2.2), stone, 0.4);
    part(new THREE.CylinderGeometry(0.72, 1.1, 2.4, 20), wood, 0.8 + 1.2);
    const skirt = y => 1.1 - (y - 0.8) / 2.4 * 0.38 + 0.025; // the body's radius at a height, and a band painted round it
    for (const y of [1.3, 2.1, 2.9]) part(new THREE.CylinderGeometry(skirt(y + 0.13), skirt(y - 0.13), 0.26, 20), y === 2.1 ? cream : band, y);
    part(new THREE.CylinderGeometry(0.55, 0.7, 1.6, 20), cream, 3.2 + 0.8);
    part(new THREE.CylinderGeometry(0.6, 0.6, 0.2, 20), band, 4.65);
    for (const s of [-1, 1]) { const arm = part(new THREE.CylinderGeometry(0.16, 0.2, 1.7, 10), wood, 3.9); arm.position.x = s * 0.72; arm.rotation.z = s * 0.12; }
    const head = new THREE.Group(); head.position.y = 5.6; w.add(head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.78, 28, 20), cream); skull.castShadow = true; head.add(skull);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.08, 28), band); brim.position.y = 0.55; head.add(brim);
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.7, 28), band); hat.position.y = 0.92; head.add(hat);
    this.eyeMat = new THREE.MeshBasicMaterial({ color: 0x401010, toneMapped: false });
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), this.eyeMat); e.position.set(s * 0.26, 0.08, 0.7); head.add(e); }
    // a searchlight cone from the eyes, sweeping the plaza on red
    this.beamMat = new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.045, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(3.2, 30, 24, 1, true).translate(0, -15, 0).rotateX(-Math.PI / 2 + 0.2), this.beamMat);
    cone.userData.noAO = true; this.beam = new THREE.Group(); this.beam.add(cone); this.beam.visible = false; head.add(this.beam);
    w.position.set(RLGL.watcher.x, 0, -RLGL.watcher.y);
    this.head = head; this.turn = -Math.PI / 2; this.want = -Math.PI / 2; this.sweep = 0;
    this.group.add(w);
    // the course: start box and lines, painted in candy colours, a little above the paving
    const paint = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: opacity === 1 });
    const strip = (x0, y0, x1, y1, mat) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(Math.abs(x1 - x0) || 0.3, Math.abs(y1 - y0) || 0.3).rotateX(-Math.PI / 2), mat); m.position.set((x0 + x1) / 2, 0.06, -(y0 + y1) / 2); m.userData.noAO = true; this.group.add(m); };
    const S = RLGL.start, pink = paint(PINK), candy = paint(CANDY);
    strip(S.x0, S.y0, S.x1, S.y1, paint(PINK, 0.22));
    for (const [x0, y0, x1, y1] of [[S.x0, S.y0, S.x1, S.y0], [S.x0, S.y1, S.x1, S.y1], [S.x1, S.y0, S.x1, S.y1]]) strip(x0, y0, x1, y1, pink);
    strip(S.x0, S.y0, S.x0, S.y1, candy); // the start line
    for (let y = S.y0, i = 0; y < S.y1; y += 1, i++) strip(RLGL.finishX - 0.15, y, RLGL.finishX + 0.15, Math.min(S.y1, y + 1), i % 2 ? pink : paint(0xffffff)); // finish line
    // the countdown board at the north edge, facing the course
    this.board = new Board(5.2, 2.4).at(RLGL.board.x, RLGL.board.y, 3.6, 0, -1);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.4, 8), std(0x26282b)); post.position.set(RLGL.board.x, 1.2, -RLGL.board.y - 0.15);
    this.group.add(this.board.group, post);
  }
  // red: the head turns to face the course, fast; green: it turns its back, slowly
  light(on) { this.want = on === 'red' ? Math.PI / 2 : -Math.PI / 2; this.speed = on === 'red' ? 9 : 2.6; this.eyeMat.color.set(on === 'red' ? 0xff2020 : 0x401010); this.beam.visible = on === 'red'; }
  update(dt) {
    if (!this.group.visible) return;
    this.turn += (this.want - this.turn) * (1 - Math.exp(-dt * (this.speed || 3)));
    this.sweep += dt; this.head.rotation.y = this.turn; this.beam.rotation.y = Math.sin(this.sweep * 0.9) * 0.35;
  }
}

// ---------------------------------------------------------------- the glass bridge
export class GlassView {
  constructor(col, useSun) {
    this.col = col; this.group = new THREE.Group();
    this.glass = new THREE.MeshStandardMaterial({ color: 0xbfeee0, transparent: true, opacity: 0.3, roughness: 0.05, metalness: 0.3, depthWrite: false });
    this.known = new THREE.MeshStandardMaterial({ color: 0xc8ffe0, emissive: 0x2fd47a, emissiveIntensity: 0.18, transparent: true, opacity: 0.38, roughness: 0.05, metalness: 0.3, depthWrite: false });
    useSun(this.glass); useSun(this.known);
    const geo = new THREE.BoxGeometry(1, 0.035, 1);
    this.panels = PANELS.map(p => {
      const m = new THREE.Mesh(geo, this.glass); m.scale.set(p.x1 - p.x0, 1, p.y1 - p.y0); m.position.set((p.x0 + p.x1) / 2, p.h - 0.02, -(p.y0 + p.y1) / 2); m.userData.noAO = true;
      this.group.add(m);
      const ring = [[p.x0, p.y0], [p.x1, p.y0], [p.x1, p.y1], [p.x0, p.y1]];
      col.addFlat(ring, p.h); // only on this computer: the server judges the bridge by itself (server/games.js)
      return { p, m, ring, state: '' };
    });
    // the booth on the plaza, and a board at the far end of the bridge, facing the contestants and the plaza
    this.booth = new Board(2.4, 1.5, 384).at(BOOTH.x, BOOTH.y, 2.3, -0.55, -0.85);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.6, 8), new THREE.MeshStandardMaterial({ color: PINK, roughness: 0.5 }));
    useSun(post.material); post.position.set(BOOTH.x, 0.8, -BOOTH.y);
    this.board = new Board(4.4, 2.2).at(FINISH.x0 - 0.2, 0, FINISH.h + 1.7, 1, 0);
    this.group.add(this.booth.group, post, this.board.group);
    this.shards = []; this.shardGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.14, 0, 0.03, 0.05, 0, 0.12], 3));
    this.shardMat = new THREE.MeshBasicMaterial({ color: 0xd8fff0, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false });
  }
  item(row, side) { return this.panels[row * 2 + side]; }
  // all the glass back for a new round
  reset() { for (const it of this.panels) { if (it.state === 'broken') this.col.addFlat(it.ring, it.p.h); it.state = ''; it.m.visible = true; it.m.material = this.glass; } }
  set(row, side, state, loud) {
    const it = this.item(row, side); if (!it || it.state === state) return;
    if (state === 'safe') { it.state = 'safe'; it.m.material = this.known; return; }
    it.state = 'broken'; it.m.visible = false; this.col.removeFlat(it.ring);
    if (loud !== false) this.burst(it.p);
  }
  shatterAll() { for (const it of this.panels) if (it.state !== 'broken') this.set(it.p.row, it.p.side, 'broken'); }
  burst(p) {
    const n = 28, im = new THREE.InstancedMesh(this.shardGeo, this.shardMat, n), parts = [];
    for (let i = 0; i < n; i++) parts.push({ x: p.x0 + Math.random() * (p.x1 - p.x0), y: p.h, z: -(p.y0 + Math.random() * (p.y1 - p.y0)), vx: (Math.random() - 0.5) * 2, vy: Math.random() * 1.5, vz: (Math.random() - 0.5) * 2, r: Math.random() * 6, s: (Math.random() - 0.5) * 12 });
    im.userData.noAO = true; this.group.add(im); this.shards.push({ im, parts, t: 0 });
  }
  update(dt) {
    const o = new THREE.Object3D();
    for (const s of this.shards) {
      s.t += dt;
      s.parts.forEach((q, i) => { q.vy -= 9.8 * dt; q.x += q.vx * dt; q.y = Math.max(0.05, q.y + q.vy * dt); q.z += q.vz * dt; q.r += q.s * dt; if (q.y <= 0.05) { q.vx *= 0.8; q.vz *= 0.8; q.s *= 0.8; } o.position.set(q.x, q.y, q.z); o.rotation.set(q.r, q.r * 0.7, q.r * 0.3); o.updateMatrix(); s.im.setMatrixAt(i, o.matrix); });
      s.im.instanceMatrix.needsUpdate = true;
      if (s.t > 6) { this.group.remove(s.im); s.im.dispose(); }
    }
    this.shards = this.shards.filter(s => s.t <= 6);
  }
}
