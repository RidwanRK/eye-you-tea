// What a race track looks like on campus. Everyone sees its start arch over the road, with a board beside it saying
// what is going on there (setBoard). Riders in its lobby or race also see its gates: a pair of poles at each, the next
// one to ride through taller and green (showGates, nextGate). Data from data/tracks/*.json (shared/race.js).
// Map coordinates: x east, y north; three.js: (x, height, -y).
import * as THREE from 'three';

const POLE_H = 1.7, ARCH_H = 4.4, BOARD_W = 2.6, BOARD_H = 1.5;
const left = h => [Math.cos(h), Math.sin(h)]; // to the left of a rider with heading h (shared/sim.js)

export class Arches {
  constructor(scene, tracks) {
    this.group = new THREE.Group(); this.group.name = 'arches'; scene.add(this.group);
    const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.1, ...extra });
    this.mats = { post: mat(0xe9e4da), beam: mat(0xffffff, { map: null }), pole: mat(0xf07a1a), next: mat(0x34d36a, { emissive: 0x1e8f45, emissiveIntensity: 0.6 }), board: mat(0xffffff) };
    this.tracks = new Map();
    for (const t of tracks) { this.tracks.set(t.id, this.build(t)); this.setBoard(t.id, [`${t.laps} laps · ${t.length} m`, 'Ride up and press F to race']); }
  }
  materials() { return Object.values(this.mats).concat([...this.tracks.values()].flatMap(a => [a.beamMat, a.boardMat])); }

  build(t) {
    const g = new THREE.Group(), { x, y, heading, half } = t.arch, [lx, ly] = left(heading);
    // the arch: two posts and a banner across, START / FINISH and the track's name on both faces
    const post = new THREE.CylinderGeometry(0.16, 0.2, ARCH_H, 12).translate(0, ARCH_H / 2, 0);
    for (const s of [1, -1]) {
      const m = new THREE.Mesh(post, this.mats.post); m.position.set(x + lx * half * s, 0, -(y + ly * half * s)); m.castShadow = true; g.add(m);
    }
    const banner = canvas(1024, 128), bc = banner.getContext('2d');
    for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) { bc.fillStyle = (i + j) % 2 ? '#111' : '#fff'; bc.fillRect(i * 32, j * 32, 32, 32); }
    bc.fillStyle = 'rgba(181,36,27,.92)'; bc.fillRect(170, 14, 684, 100);
    bc.fillStyle = '#fff'; bc.font = '700 58px system-ui, sans-serif'; bc.textAlign = 'center'; bc.textBaseline = 'middle';
    bc.fillText(`${t.name.toUpperCase()} · START`, 512, 66);
    const beamMat = this.mats.beam.clone(); beamMat.map = texture(banner);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 0.5, 0.75, 0.22), [this.mats.post, this.mats.post, this.mats.post, this.mats.post, beamMat, beamMat]);
    beam.position.set(x, ARCH_H - 0.3, -y); beam.rotation.y = heading; beam.castShadow = true; g.add(beam);
    // the board, on its own legs beside the right-hand post, facing riders coming up to the line
    const board = canvas(512, 296), boardMat = this.mats.board.clone(); boardMat.map = texture(board);
    const bx = x - lx * (half + 2.2), by = y - ly * (half + 2.2), [fx, fy] = [Math.sin(heading), -Math.cos(heading)];
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(BOARD_W, BOARD_H), boardMat);
    panel.position.set(bx - fx * 0.5, 1.6, -(by - fy * 0.5)); panel.rotation.y = heading + Math.PI; g.add(panel);
    const back = new THREE.Mesh(new THREE.BoxGeometry(BOARD_W + 0.12, BOARD_H + 0.12, 0.06), this.mats.post);
    back.position.copy(panel.position); back.rotation.y = panel.rotation.y; back.translateZ(-0.04); back.castShadow = true; g.add(back);
    for (const s of [1, -1]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.0, 0.08).translate(0, 0.5, 0), this.mats.post); leg.position.copy(panel.position).setY(0); leg.rotation.y = panel.rotation.y; leg.translateX(s * (BOARD_W / 2 - 0.15)); leg.translateZ(-0.04); g.add(leg); }
    this.group.add(g);

    // the gates (not the start, which has the arch): hidden until riding this track
    const ends = t.gates.slice(1).flatMap(q => [q.a, q.b]);
    const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.08, POLE_H, 8).translate(0, POLE_H / 2, 0), this.mats.pole, ends.length);
    ends.forEach(([px, py], i) => poles.setMatrixAt(i, new THREE.Matrix4().makeTranslation(px, 0, -py)));
    poles.visible = false; this.group.add(poles);
    const next = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.11, POLE_H * 1.8, 8).translate(0, POLE_H * 0.9, 0), this.mats.next, 2);
    next.visible = false; this.group.add(next);
    return { track: t, board, boardMat, beamMat, poles, next, at: { x, y }, text: '' };
  }

  // Up to four lines on the board: the first big.
  setBoard(id, lines) {
    const a = this.tracks.get(id); if (!a) return;
    const key = lines.join('|'); if (key === a.text) return; a.text = key;
    const c = a.board.getContext('2d'), W = a.board.width, H = a.board.height;
    c.fillStyle = '#1d1714'; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 16; i++) { c.fillStyle = i % 2 ? '#111' : '#eee'; c.fillRect(i * 32, 0, 32, 16); }
    c.fillStyle = '#f3d98b'; c.font = '700 40px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'top';
    c.fillText(a.track.name, W / 2, 30);
    c.fillStyle = '#fff'; c.font = '600 27px system-ui, sans-serif';
    lines.slice(0, 5).forEach((l, i) => c.fillText(l, W / 2, 88 + i * 40));
    a.boardMat.map.needsUpdate = true;
  }
  showGates(id) { for (const [k, a] of this.tracks) { a.poles.visible = k === id; if (k !== id) a.next.visible = false; } }
  nextGate(id, i) {
    const a = this.tracks.get(id); if (!a) return;
    const q = a.track.gates[i];
    a.next.visible = !!q && i > 0; if (!a.next.visible) return;
    [q.a, q.b].forEach(([px, py], k) => a.next.setMatrixAt(k, new THREE.Matrix4().makeTranslation(px, 0, -py)));
    a.next.instanceMatrix.needsUpdate = true;
  }
  // The track whose arch is within `r` metres of x, y.
  near(x, y, r) { for (const a of this.tracks.values()) if (Math.hypot(a.at.x - x, a.at.y - y) < r) return a.track; return null; }
}

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function texture(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
