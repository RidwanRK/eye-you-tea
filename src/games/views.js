// What the glass bridge puts on campus: the glass, the stones thrown at it, the booth where people register, and the countdown boards with red
// digits.
import * as THREE from 'three';
import { LEN, WIDE, PANELS, BOOTH, FINISH, TOSS, GRAVITY, along, toss } from '../../shared/games/glass.js';
import { food } from '../food.js';
import { M } from '../materials.js';

const facing = (dx, dy) => Math.atan2(dx, -dy);
const PINK = 0xe8467c;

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

// ---------------------------------------------------------------- the glass bridge
export class GlassView {
  constructor(col, useSun) {
    this.col = col; this.group = new THREE.Group();
    this.glass = new THREE.MeshStandardMaterial({ color: 0xcfe2f2, transparent: true, opacity: 0.3, roughness: 0.05, metalness: 0.3, depthWrite: false });
    this.known = new THREE.MeshStandardMaterial({ color: 0x6df0a4, emissive: 0x2fd47a, emissiveIntensity: 0.55, transparent: true, opacity: 0.6, roughness: 0.05, metalness: 0.3, depthWrite: false });
    useSun(this.glass); useSun(this.known);
    const geo = new THREE.BoxGeometry(1, 0.035, 1);
    this.panels = PANELS.map(p => {
      const m = new THREE.Mesh(geo, this.glass); m.scale.set(p.x1 - p.x0, 1, p.y1 - p.y0); m.position.set((p.x0 + p.x1) / 2, p.h - 0.02, -(p.y0 + p.y1) / 2); m.userData.noAO = true;
      this.group.add(m);
      const ring = [[p.x0, p.y0], [p.x1, p.y0], [p.x1, p.y1], [p.x0, p.y1]];
      col.addFlat(ring, p.h); // only on this computer: the server judges the bridge by itself (server/games.js)
      return { p, m, ring, state: '' };
    });
    // the outline of the panel a jump would land on
    const L = LEN / 2, W = WIDE / 2, b = 0.07, edge = new THREE.Shape([[-L, -W], [L, -W], [L, W], [-L, W]].map(p => new THREE.Vector2(...p)));
    edge.holes.push(new THREE.Path([[-L + b, -W + b], [-L + b, W - b], [L - b, W - b], [L - b, -W + b]].map(p => new THREE.Vector2(...p))));
    this.aim = new THREE.Mesh(new THREE.ShapeGeometry(edge).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd23f, side: THREE.DoubleSide, toneMapped: false }));
    this.aim.visible = false; this.aim.userData.noAO = true; this.group.add(this.aim);
    // the booth on the plaza, and a board at the far end of the bridge, facing the contestants and the plaza
    this.booth = new Board(2.4, 1.5, 384).at(BOOTH.x, BOOTH.y, 2.3, -0.55, -0.85);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.6, 8), new THREE.MeshStandardMaterial({ color: PINK, roughness: 0.5 }));
    useSun(post.material); post.position.set(BOOTH.x, 0.8, -BOOTH.y);
    this.board = new Board(4.4, 2.2).at(FINISH.x0 - 0.2, 0, FINISH.h + 1.7, 1, 0);
    this.group.add(this.booth.group, post, this.board.group);
    this.stones = [];
    this.shards = []; this.shardGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.14, 0, 0.03, 0.05, 0, 0.12], 3));
    this.shardMat = new THREE.MeshBasicMaterial({ color: 0xd8fff0, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false });
  }
  // outline a panel ({ row, side }), or none
  mark(at) { this.aim.visible = !!at; if (at) { const p = this.item(at.row, at.side).p; this.aim.position.set((p.x0 + p.x1) / 2, p.h + 0.012, -(p.y0 + p.y1) / 2); } }
  item(row, side) { return this.panels[row * 2 + side]; }
  // all the glass back for a new round
  reset() { for (const b of this.stones) b.m.removeFromParent(); this.stones = []; for (const it of this.panels) { if (it.state === 'broken') this.col.addFlat(it.ring, it.p.h); it.state = ''; it.m.visible = true; it.m.material = this.glass; } }
  set(row, side, state, loud) {
    const it = this.item(row, side); if (!it || it.state === state) return;
    if (state === 'safe') { it.state = 'safe'; it.m.material = this.known; return; }
    it.state = 'broken'; it.m.visible = false; this.col.removeFlat(it.ring);
    if (loud !== false) this.burst(it.p);
  }
  shatterAll() { for (const it of this.panels) if (it.state !== 'broken') this.set(it.p.row, it.p.side, 'broken'); }
  /** whether anything is known of a row, or a stone is on its way to it */
  found(row) { return [0, 1].some(s => this.item(row, s)?.state) || this.stones.some(b => b.it.p.row === row && !b.down); }
  // A stone thrown from a place (map metres) at a panel. landed(holds): when it gets there and the server has said what it found
  toss(from, row, side, landed) {
    const it = this.item(row, side); if (!it) return;
    const m = food('stone', M.paint); m.scale.setScalar(1.7); m.userData.noAO = true; this.group.add(m); // larger than life, to be seen from the plaza
    this.stones.push({ m, it, L: toss(from, it.p), t: 0, landed, down: false, v: null });
  }
  roll(dt) {
    for (const b of this.stones) {
      b.t += dt; const q = b.m.position;
      if (!b.down) {
        const p = along(b.L, Math.min(b.t, TOSS)); q.set(p.x, p.h, -p.y); b.m.rotation.x = b.t * 9;
        if (b.t < TOSS || !b.it.state && b.t < TOSS + 2) continue; // on the glass until the server's word is here
        b.down = true; const holds = b.it.state === 'safe', k = holds ? 0.45 : 0.7;
        b.v = { x: b.L.vx * k, y: holds ? 2.6 : -2.5, z: -b.L.vy * k }; if (b.it.state) b.landed?.(holds);
      }
      b.v.y -= GRAVITY * dt; q.x += b.v.x * dt; q.y += b.v.y * dt; q.z += b.v.z * dt; b.m.rotation.x += dt * 6;
      const p = b.it.p, over = q.x > p.x0 && q.x < p.x1 && -q.z > p.y0 && -q.z < p.y1; // it hops off glass that holds, and down to the plaza
      const floor = over && b.it.state === 'safe' && q.y > p.h - 0.3 ? p.h : 0;
      if (q.y < floor && b.v.y < 0) { q.y = floor; b.v.y *= -0.5; b.v.x *= 0.85; b.v.z *= 0.85; }
      if (b.t > 7) b.m.removeFromParent();
    }
    this.stones = this.stones.filter(b => b.t <= 7);
  }
  burst(p) {
    const n = 28, im = new THREE.InstancedMesh(this.shardGeo, this.shardMat, n), parts = [];
    for (let i = 0; i < n; i++) parts.push({ x: p.x0 + Math.random() * (p.x1 - p.x0), y: p.h, z: -(p.y0 + Math.random() * (p.y1 - p.y0)), vx: (Math.random() - 0.5) * 2, vy: Math.random() * 1.5, vz: (Math.random() - 0.5) * 2, r: Math.random() * 6, s: (Math.random() - 0.5) * 12 });
    im.userData.noAO = true; this.group.add(im); this.shards.push({ im, parts, t: 0 });
  }
  update(dt) {
    this.roll(dt);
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
