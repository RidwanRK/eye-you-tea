// Cricket nets, alone: an over of six balls in the practice net east of the courts.
// A bowler runs in from the open end and bowls; the student bats, in helmet, pads and gloves. Space (or click) swings,
// Shift held as well lofts the shot. The batter reads the ball as it leaves the hand: a full or good length is driven,
// a short one pulled, and they step into its line; the timing is yours. Where the bat meets the ball comes from the bat's
// real path (edges, the middle, the splice), and the runs from how far the shot would have gone on a ground.
//
// Positions are worked out in the net's own frame: lx across it (+ towards the off side for a right-hander, east), h up,
// lz along it (+ towards the batter, south).
import * as THREE from 'three';
import { settings } from '../settings.js';
import { Solo, G, ease, clamp01, rand, gauss, cricketBall, spinBall } from './solo.js';
import { M } from '../materials.js';
import { STAND, applyPose, clip, sample, mix, snapshot, blend, at, toSegment, Worn } from './moves.js';

const NET = { x: 232.6, y: 28.6, a: 0.054, W: 3.9, L: 15.4, H: 3.1 }; // the practice net (src/sports.js)
const CA = Math.cos(NET.a), SA = Math.sin(NET.a);
const world = (lx, h, lz, out = new THREE.Vector3()) => out.set(NET.x + lx * CA + lz * SA, h, -(NET.y + lx * SA - lz * CA));
const local = (w, out = new THREE.Vector3()) => { const dx = w.x - NET.x, dy = -w.z - NET.y; return out.set(dx * CA + dy * SA, w.y, dx * SA - dy * CA); };
const dirWorld = (v, out = new THREE.Vector3()) => out.set(v.x * CA + v.z * SA, v.y, -(v.x * SA - v.z * CA));
const heading = (dlx, dlz) => Math.atan2(dlx * CA + dlz * SA, -(dlx * SA - dlz * CA));
// What the game takes up: the net, the bowler's run-up beyond its open end and the camera's place behind the stumps.
// While you bat, nobody else is drawn here (src/games/sports.js).
export const netLane = (x, y) => { const dx = x - NET.x, dy = y - NET.y, lx = dx * CA + dy * SA, lz = dx * SA - dy * CA; return Math.abs(lx) < NET.W / 2 + 1 && lz > -19.5 && lz < 11.5; };
// the middle of the batting end, where E starts an over: the pink circle drawn there (src/games/circles.js)
export const NET_SPOT = { x: NET.x + 5.35 * SA, y: NET.y - 5.35 * CA, r: 2.2 };
export const inNet = (x, y) => { const dx = x - NET.x, dy = y - NET.y, lx = dx * CA + dy * SA, lz = dx * SA - dy * CA; return Math.abs(lx) < NET.W / 2 && lz > 3 && lz < NET.L / 2; };

const R = 0.036, STUMPS = 6.6, STUMP_H = 0.711, GUARD = { lx: -0.42, lz: 5.55 }, MARK = -17.5, DELIVER = -9.2;
const DRAG = 0.006, SWEET = 0.55, TOE = 0.72, BLADE0 = 0.16;
const BOWL_X = 0.32; // the bowler runs in this far to the off side of the stumps: right arm, over the wicket
const CAM = { lx: 0.25, h: 2.5, lz: 10.6 }; // the camera, 4 m behind the stumps, outside the end net (at 7.7)

// ---------------------------------------------------------------- the bowler (facing the batter: +z; its left is +lx)
const DELIVERY = clip([
  { t: 0.0, hip: [0, 0.12, 0], lean: -0.05, turn: -0.9, twist: -0.3, head: [0, 0.9, 0], // the bound: in the air, gathered
    lfoot: [0.12, 0.45, 0.1, -0.3, 0], rfoot: [-0.1, 0.3, -0.25, 0.5, 0], lknee: [0.2, 0.3, 1], rknee: [-0.1, 0, 1],
    lhand: [0.15, 1.55, 0.25], rhand: [-0.05, 1.5, 0.2], lcurl: 0.5, rcurl: 0.7 },
  { t: 0.18, hip: [0, -0.05, 0.1], lean: -0.15, turn: -1.1, twist: -0.3, head: [0, 1.0, 0], // back foot down, side-on
    lfoot: [0.12, 0.35, 0.45, -0.2, 0], rfoot: [-0.08, 0.1, 0, 0, -1.2], lhand: [0.15, 1.95, 0.35], rhand: [-0.25, 0.85, -0.45], lelbow: [0.6, -0.2, 0.4], relbow: [-0.3, -0.2, -1] },
  { t: 0.32, hip: [0, -0.06, 0.45], lean: 0, side: 0.2, turn: -0.6, twist: -0.25, head: [0.1, 0.6, 0], // front foot down, the arm coming over
    lfoot: [0.08, 0.1, 0.85, -0.2, 0], rfoot: [-0.1, 0.12, 0, 0.8, -1], lhand: [0.35, 1.45, 0.65], rhand: [-0.25, 1.85, -0.25], relbow: [-0.5, 0.2, -1] },
  { t: 0.42, hip: [0, -0.02, 0.55], lean: 0.25, bend: 0.2, side: 0.12, turn: 0, twist: 0, head: [0.2, 0, 0], // release: arm straight, high
    lfoot: [0.08, 0.1, 0.85, 0, 0], rfoot: [-0.1, 0.15, 0.1, 1, -0.6], lhand: [0.35, 1.0, 0.25], rhand: [-0.15, 1.97, 0.25], relbow: [-0.6, 0, -0.6], rcurl: 0.3 },
  { t: 0.6, hip: [0, -0.1, 0.75], lean: 0.4, bend: 0.6, side: -0.05, turn: 0.35, twist: 0.1, head: [0, -0.3, 0], // follow-through: down and across
    lfoot: [0.08, 0.12, 0.85, 0.5, 0], rfoot: [-0.05, 0.3, 0.55, 0.6, 0], lhand: [0.35, 1.0, -0.15], rhand: [0.25, 0.75, 0.35], relbow: [-0.6, -0.4, 0.4], rcurl: 0.4 },
  { t: 0.85, hip: [0, -0.03, 1.15], lean: 0.2, bend: 0.25, side: 0, turn: 0, twist: 0, head: [0.1, 0, 0],
    lfoot: [0.1, 0.2, 0.9, 0.8, 0], rfoot: [-0.1, 0.1, 1.3, 0, 0], lhand: [0.3, 0.95, 1.0], rhand: [-0.25, 0.9, 1.2], lelbow: [0.5, -0.3, -0.8], relbow: [-0.5, -0.3, -0.8] },
]);
const RELEASE = 0.42, CARRY = 1.15; // when the ball leaves the hand; how far the body has come at the clip's end
const APPEAL = { ...STAND, lean: -0.15, head: [-0.4, 0, 0], lhand: [0.35, 1.97, 0.1], rhand: [-0.35, 1.97, 0.1], lcurl: 0.9, rcurl: 0.9, lalong: [0, 1, 0], ralong: [0, 1, 0], lpalm: [0, 0, 1], rpalm: [0, 0, 1] };

// ---------------------------------------------------------------- the batter (facing the off side: +z; its left, +x, faces the bowler)
const STANCE = { ...STAND, hip: [0, -0.07, 0], lean: 0.3, bend: 0.18, twist: 0.25, head: [0.25, 1.15, 0],
  lfoot: [0.24, 0.1, 0.02, 0, 0.25], rfoot: [-0.2, 0.1, 0, 0, 0.1], lknee: [0.3, 0.1, 1], rknee: [-0.2, 0.1, 1],
  lelbow: [1, -0.3, 0.2], relbow: [-0.2, -1, 0.1], lcurl: 0.85, rcurl: 0.85 };
const LIFTED = { ...STANCE, hip: [-0.03, -0.08, 0], twist: 0.38, head: [0.2, 1.2, 0] };
const SHOTS = {
  drive: { // a vertical bat, swung along the line of the ball
    a: [0, -1, 0], c: [-1, 0, 0], plane: 0.42, x: 0.28, yaw: 0,
    swing: [[0, 2.1, [-0.42, 0.42, -0.1]], [0.1, 1.45, [-0.3, 0.3, -0.05]], [0.2, 0, [0, 0, 0]], [0.3, -1.1, [0.2, 0.1, -0.06]], [0.55, -2.5, [0.05, 0.72, -0.3]]],
    body: clip([
      { t: 0, ...LIFTED },
      { t: 0.2, hip: [0.24, -0.17, 0.04], lean: 0.35, bend: 0.3, twist: 0.3, head: [0.55, 0.9, 0], lfoot: [0.68, 0.1, 0.1, 0, 0.35], rfoot: [-0.24, 0.12, 0, 0.9, 0.1], lknee: [1, 0.2, 0.4], rknee: [-0.2, -0.3, 1] },
      { t: 0.55, hip: [0.3, -0.12, 0], lean: 0.25, bend: 0.15, twist: 0.8, head: [0.25, 0.8, 0] },
    ]),
  },
  pull: { // a short ball: a flat bat across the line, the body turning to the leg side
    a: [0, -0.2, 1], c: [-1, 0, 0], plane: 0.85, x: 0.25, yaw: 0.75, // the face towards midwicket
    swing: [[0, 1.4, [-0.25, 0.5, 0.05]], [0.1, 0.8, [-0.12, 0.25, 0.02]], [0.2, 0, [0, 0, 0]], [0.3, -1.2, [0.05, 0.2, -0.3]], [0.55, -2.3, [-0.2, 0.55, -0.55]]],
    body: clip([
      { t: 0, ...LIFTED },
      { t: 0.2, hip: [-0.08, -0.06, 0], lean: 0.15, bend: 0.1, turn: 0.5, twist: 0.45, head: [0.15, 0.75, 0], lfoot: [0.28, 0.13, 0.1, 0.4, 0.3], rfoot: [-0.36, 0.1, -0.12, 0, -0.3] },
      { t: 0.55, turn: 1.1, twist: 0.6, head: [0.1, 0.4, 0], lfoot: [0.25, 0.2, 0, 0.8, 0.4] },
    ]),
  },
};
for (const s of Object.values(SHOTS)) { const n = Math.hypot(...s.a); s.a = s.a.map(v => v / n); }
const ADDRESS = { theta: 0.25, G: [-0.02, 0.84, 0.36] };
 // the bat grounded by the toes while waiting

export class Nets extends Solo {
  key = 'nets';
  begin() {
    const g = this.g;
    this.balls = []; this.wickets = 0; this.lofted = false; this.keys = new Set();
    this.ball = cricketBall(g.useSun); g.scene.add(this.ball);
    this.bowler = g.character.spawn(g.others?.shirt(1) || null); g.scene.add(this.bowler.root); this.bowler.root.rotation.order = 'YXZ';
    this.kit = this.dress(g.player.char);
    this.bat = makeBat(g.useSun); g.player.char.root.add(this.bat);
    this.wicket = makeWicket(g.useSun); g.scene.add(this.wicket.group);
    this.snap = snapshot(this.bowler);
    this.batter = { lx: GUARD.lx, want: GUARD.lx };
    g.caption('Cricket nets', 'Space or click to swing as the ball arrives · hold Shift to loft it · Q leaves', 4500);
    if (!this.watching) this.fade(true); // the camera looks through the end net
    this.nextBall(true);
  }
  // The end net between the camera and the wicket, the target board on it, and the tennis court's north fence just behind
  // the camera are not drawn while batting, so nothing stands between the camera and the game. The side nets, the posts
  // and the frames stay as they are.
  fade(on) {
    if (M.chainEnd) M.chainEnd.visible = !on;
    if (M.netTarget) M.netTarget.visible = !on;
  }
  end() {
    if (!this.watching) this.fade(false);
    const g = this.g; g.player.char.root.remove(this.bat);
    g.scene.remove(this.ball, this.bowler.root, this.wicket.group, ...this.kit.map(w => w.mesh)); this.bowler.dispose();
    for (const root of [this.ball, this.bat, this.wicket.group, ...this.kit.map(w => w.mesh)]) root.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.map?.dispose(); } });
  }
  input(e) {
    if (e.type === 'keydown' && e.code === 'KeyQ') return this.quit();
    if (e.type === 'keydown') this.keys.add(e.code); if (e.type === 'keyup') this.keys.delete(e.code);
    const press = (e.type === 'keydown' && e.code === 'Space' && !e.repeat) || e.type === 'mousedown';
    if (press && this.st === 'flight' && !this.sw?.started) this.swingNow();
  }
  // the bowler back at the mark, the ball in hand, the batter at the crease
  nextBall(first) {
    this.st = 'runup'; this.t = 0; this.bt = 0; this.hit = null; this.over = null; this.sw = null; this.passed = false;
    this.bw = { st: first ? 'run' : 'back', lz: first ? MARK : this.bw.lz, t: 0, speed: 0 };
    this.p = new THREE.Vector3(); this.v = new THREE.Vector3(); this.swingDrift = 0; this.seam = 0; this.bounced = false;
    this.batter.want = GUARD.lx; this.wicket.reset(); this.contact = 0; this.read = null;
    this.emit('next', first ? 1 : 0, ...this.score());
  }
  score() { return [this.balls.reduce((a, b) => a + b, 0), this.wickets, this.balls.length]; }
  setScore([runs, wickets, n]) { this.balls = n > 0 ? [runs, ...Array(Math.min(5, n - 1) | 0).fill(0)] : []; this.wickets = wickets; }
  // what the player's game says happened (src/games/watch.js)
  hear(ev, d) {
    const c = (i, lo, hi) => Math.max(lo, Math.min(hi, d[i])), vec = (i, m) => new THREE.Vector3(c(i, -m, m), c(i + 1, -m, m), c(i + 2, -m, m));
    if (ev === 'next') { this.setScore(d.slice(1)); this.nextBall(!!d[0]); return; }
    if (ev === 'bowl') {
      const w = this.bw; if (w.st !== 'deliver') { w.st = 'deliver'; w.lz = DELIVER; snapshot(this.bowler, this.snap); }
      w.t = RELEASE; this.st = 'flight'; this.bt = 0; this.bounced = false; this.hit = this.over = this.sw = null;
      this.p.copy(vec(0, 20)); this.v.copy(vec(3, 40)); this.swingDrift = c(6, -3, 3); this.seam = c(7, -3, 3);
      const kind = d[8] ? 'pull' : 'drive'; this.read = { kind, shot: SHOTS[kind], t: c(9, 0, 2), y: c(10, 0, 3), x: c(11, -3, 3) }; this.batter.want = c(12, -1.3, 0.15); return;
    }
    if (this.st !== 'flight') return; // came in half way through this ball
    if (ev === 'swing') { this.bt = c(0, 0, 3); this.sw = swing(d[7] ? 'pull' : 'drive', this.bt, c(1, 0.5, 2), c(2, -1.5, 1.5), c(3, -1, 1), vec(4, 3).toArray()); }
    else if (ev === 'hit') { this.p.copy(vec(1, 20)); this.v.copy(vec(4, 60)); this.bounced = true; this.hit = { t: this.bt, pad: !!d[0] }; if (d[0]) this.g.sfx.pad(); else this.g.sfx.bat(); }
    else if (ev === 'bails') { this.g.sfx.clatter(); this.wicket.fall(vec(0, 40)); }
    else if (ev === 'res') this.decide({ runs: c(0, 0, 6), label: '', out: !!d[1] });
  }

  // ---------------------------------------------------------------- every frame
  update(dt, real) {
    this.t += real; this.tell(real); this.lofted = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    this.bowl(dt, real);
    if (this.st === 'flight' || this.st === 'after') { this.bt += real; this.physics(real); }
    this.batting(dt, real);
    if (this.st === 'runup' || this.st === 'deliver') { const h = this.handBall(); world(h.x, h.y, h.z, this.ball.position); }
    else world(this.p.x, this.p.y, this.p.z, this.ball.position);
    this.wicket.update(real);
    if (this.watching) return;
    this.view(dt);
    this.frame(dt);
    const left = 6 - this.balls.length;
    this.g.prompt(this.st === 'flight' && !this.sw?.started ? `<kbd>Space</kbd>swing${this.lofted ? ' · lofted' : ''}` : this.st === 'runup' ? `Ball ${this.balls.length + 1} of 6 · ${left} to come` : '');
  }

  // ---------------------------------------------------------------- the bowler
  bowl(dt, real) {
    const B = this.bowler, w = this.bw;
    w.t += real;
    if (w.st === 'back') { // walking back to the mark: turned round, jogging
      w.speed = Math.min(3.2, w.speed + real * 4); w.lz -= w.speed * real;
      if (w.lz <= MARK) { w.lz = MARK; w.st = 'turn'; w.t = 0; w.speed = 0; }
      this.placeBowler(w.lz, heading(0, -1)); B.update(dt, w.speed, false); return;
    }
    if (w.st === 'turn') { this.placeBowler(w.lz, heading(0, 1)); B.update(dt, 0, false); if (w.t > 0.8) { w.st = 'run'; w.t = 0; } return; }
    if (w.st === 'run') { // the run-up: building up speed
      w.speed = Math.min(5.6, 1.5 + w.t * 3.2); w.lz += w.speed * real;
      this.placeBowler(w.lz, heading(0, 1)); B.update(dt, w.speed, false);
      if (w.lz >= DELIVER) { w.lz = DELIVER; w.st = 'deliver'; w.t = 0; snapshot(B, this.snap); this.st = 'deliver'; }
      return;
    }
    if (w.st === 'deliver') {
      if (this.watching && this.st !== 'flight') w.t = Math.min(w.t, RELEASE); // the ball goes when it went for the player
      this.placeBowler(DELIVER, heading(0, 1));
      applyPose(B, sample(DELIVERY, w.t)); blend(B, this.snap, 1 - clamp01(w.t / 0.12));
      if (this.st === 'deliver' && w.t >= RELEASE && !this.watching) this.release();
      if (w.t >= DELIVERY.end) { w.st = 'follow'; w.lz = DELIVER + CARRY; w.speed = 4.5; w.t = 0; snapshot(B, this.snap); }
      return;
    }
    if (w.st === 'follow') { // running on, slowing down
      w.speed = Math.max(0, w.speed - real * 3.5); w.lz += w.speed * real;
      this.placeBowler(w.lz, heading(0, 1)); B.update(dt, w.speed, false); blend(B, this.snap, 1 - clamp01(w.t / 0.15));
      if (this.over?.out && w.speed < 1) { applyPose(B, mix(STAND, APPEAL, ease(clamp01(w.t - 1.4)))); }
      if (this.st === 'done' && w.t > 1.5 && !this.watching) { w.st = 'back'; w.t = 0; w.speed = 0; this.balls.length >= 6 ? this.finish() : this.nextBall(false); }
    }
  }
  placeBowler(lz, head) { const r = this.bowler.root; world(BOWL_X, 0, lz, r.position); r.rotation.set(0, head, 0); r.updateMatrixWorld(true); }
  // the ball in the bowler's right hand, in the net's frame
  handBall() {
    const B = this.bowler, h = at(B, 'rhand'), f = at(B, 'rfinger2'), w = h.lerp(f, 0.7);
    return local(w);
  }
  // The ball leaves the hand: a length and a line, aimed for, with a little swing in the air and off the seam.
  release() {
    this.st = 'flight'; this.bt = 0;
    const from = this.handBall(), speed = rand(24, 30), r = Math.random();
    const length = r < 0.35 ? rand(2.2, 3.8) : r < 0.8 ? rand(0.3, 2.2) : rand(-2.6, 0.3), line = rand(-0.2, 0.35);
    const target = new THREE.Vector3(line, R, length), aimAt = target.clone();
    this.swingDrift = gauss() * 0.5; this.seam = gauss() * 0.55;
    for (let i = 0; i < 3; i++) {
      this.v.copy(velocityTo(from, aimAt, speed)); const b = this.toBounce(from, this.v); if (!b) break;
      aimAt.x += target.x - b.x; aimAt.z += target.z - b.z;
    }
    this.p.copy(from);
    // the batter reads it: where it will be as it reaches them
    const lzC = GUARD.lz - SHOTS.drive.x, c = this.foresee(lzC);
    const kind = c && c.y > 0.62 ? 'pull' : 'drive', shot = SHOTS[kind], lzShot = GUARD.lz - shot.x, k = this.foresee(lzShot) || c || { t: 0.6, x: line, y: 0.3 };
    this.read = { kind, shot, t: k.t, y: k.y, x: k.x };
    this.batter.want = Math.max(-1.3, Math.min(0.15, k.x - shot.plane)); // step into the line of the ball
    this.emit('bowl', ...from.toArray(), ...this.v.toArray(), this.swingDrift, this.seam, kind === 'pull' ? 1 : 0, k.t, k.y, k.x, this.batter.want);
  }
  toBounce(p0, v0) { const p = p0.clone(), v = v0.clone(), h = 1 / 240; for (let t = 0; t < 2; t += h) { this.fly(p, v, h, false); if (p.y <= R) return p; } return null; }
  // where the ball will be when it reaches lz (as bowled, nobody batting)
  foresee(lz) {
    const p = this.p.clone(), v = this.v.clone(), h = 1 / 480; let bounced = false;
    for (let t = 0; t < 2; t += h) {
      this.fly(p, v, h, true, () => bounced, b => { bounced = b; });
      if (p.z >= lz) return { t, x: p.x, y: p.y };
    }
    return null;
  }
  // one step of the ball: gravity, drag, swing in the air; a bounce off the pitch, which moves it off the seam
  fly(p, v, h, bounce = true, was = () => this.bounced, set = b => { this.bounced = b; }) {
    const s = v.length(), k = DRAG * s;
    v.x += (-k * v.x + (was() ? 0 : this.swingDrift)) * h; v.y += (-k * v.y - G) * h; v.z += (-k * v.z) * h;
    p.addScaledVector(v, h);
    if (bounce && p.y < R && v.y < 0) {
      p.y = R; const first = !was();
      v.y = -v.y * (first ? 0.55 : 0.45); v.x *= 0.88; v.z *= 0.88; if (first) { v.x += this.seam; set(true); }
      return 'bounce';
    }
    return '';
  }

  // ---------------------------------------------------------------- the ball, the bat, the wicket, the net
  physics(real) {
    const n = Math.max(1, Math.ceil(real * 600)), h = real / n, p = this.p, v = this.v;
    for (let i = 0; i < n; i++) {
      const t0 = this.bt - real + h * i, t1 = t0 + h, was = this.bounced;
      if (this.fly(p, v, h) === 'bounce' && Math.abs(v.y) > 0.6) this.g.sfx.thud?.(Math.min(1, Math.abs(v.y) / 6) * (was ? 0.4 : 0.8));
      if (this.over) continue;
      if (this.watching) { this.netting(); continue; }
      if (!this.hit && this.sw?.started) this.batContact(t0, t1);
      if (!this.hit) this.pads();
      if (this.wicket.struck(p)) { this.g.sfx.clatter?.(); this.wicket.fall(v); this.emit('bails', ...v.toArray()); this.decide(this.hit ? { runs: 0, label: 'Played on', out: true } : { runs: 0, label: 'Bowled', out: true }); }
      this.netting();
      if (!this.hit && p.z > STUMPS + 0.6) this.decide({ runs: 0, label: this.sw?.started ? 'Beaten' : 'Left alone', out: false });
    }
    if (this.contact) { this.emit('hit', this.hit.pad ? 1 : 0, ...p.toArray(), ...v.toArray()); this.contact = 0; }
    if (this.hit && !this.over && !this.watching && (this.bt - this.hit.t > 1.6 || v.lengthSq() < 0.1)) this.decide(this.hit.result);
    if (this.over && this.bt - this.over.at > 1.7) this.st = 'done';
    spinBall(this.ball, dirWorld(v), R, real, this.hit ? 25 : 60);
  }
  // the side and end nets take the ball; the front end and the top are open
  netting() {
    const p = this.p, v = this.v, half = NET.W / 2, end = NET.L / 2;
    if (p.y < NET.H && p.z > -end && p.z < end) for (const s of [-1, 1]) if (s * p.x > half - R) { p.x = s * (half - R); if (s * v.x > 0) { v.x *= -0.1; v.y *= 0.4; v.z *= 0.4; this.g.sfx.rustle?.(); } }
    if (p.y < NET.H && Math.abs(p.x) < half && p.z > end - R) { p.z = end - R; if (v.z > 0) { v.z *= -0.1; v.x *= 0.4; v.y *= 0.4; this.g.sfx.rustle?.(); } }
  }
  // the ball meeting the batter's legs
  pads() {
    const A = this.g.player.char, bw = world(this.p.x, this.p.y, this.p.z), c = new THREE.Vector3();
    for (const s of ['l', 'r']) for (const [a, b] of [['thigh', 'calf'], ['calf', 'foot']]) {
      const d = toSegment(bw, at(A, s + a), at(A, s + b), c); if (d > R + 0.08) continue;
      const n = local(bw).sub(local(c)).normalize(), vn = this.v.dot(n); if (vn >= 0) return;
      this.v.addScaledVector(n, -1.3 * vn).multiplyScalar(0.5); this.p.addScaledVector(n, R + 0.08 - d);
      this.g.sfx.pad?.(); this.hit = { t: this.bt, result: { runs: 0, label: 'Hit on the pad', out: false }, pad: true }; this.contact = 1; return;
    }
  }
  // Does the blade meet the ball between t0 and t1? The bat's path is known at any moment of the swing.
  batContact(t0, t1) {
    const now = this.bladeAt(t1), then = this.bladeAt(t0); if (!now) return;
    const p = this.p, c = new THREE.Vector3();
    toSegment(p, now.a, now.b, c);
    const w = p.clone().sub(c), wn = w.dot(now.n), we = w.dot(now.e), past = w.dot(now.d); // past: beyond the toe or the shoulder of the blade
    if (Math.abs(wn) > R + 0.018 || Math.abs(we) > 0.054 + R * 0.5 || Math.abs(past) > R * 0.7) return;
    // how far down the blade, how near its edge
    const s = c.distanceTo(now.g), edge = clamp01((Math.abs(we) - 0.03) / 0.045), sweet = Math.max(0.3, 1 - Math.abs(s - SWEET) * 2.6);
    const sw = then.g.clone().add(then.d.clone().multiplyScalar(s)), vb = c.clone().sub(sw).divideScalar(t1 - t0).multiplyScalar(0.55 + 0.45 * sweet); // the bat's speed there: off the middle, less of the bat goes into it
    const nEff = now.n.clone().multiplyScalar(Math.sign(wn) || 1).addScaledVector(now.e, Math.sign(we) * edge * 1.6).normalize();
    const rel = this.v.clone().sub(vb), vn = rel.dot(nEff); if (vn > 0) return;
    const cor = 0.5 * sweet * (1 - 0.55 * edge);
    rel.addScaledVector(nEff, -(1 + cor) * vn); const along = rel.clone().addScaledVector(nEff, -rel.dot(nEff)); rel.addScaledVector(along, -0.2);
    this.v.copy(rel.add(vb)); this.p.copy(c).addScaledVector(nEff, R + 0.02);
    this.bounced = true; // no more swing or seam once it is hit
    this.g.sfx.bat(); this.hit = { t: t1, result: this.worth(this.v.clone(), edge > 0.5, sweet), edge, sweet, along: s, exit: this.v.clone(), bat: vb.clone(), tau: (t1 - this.sw.t0) / this.sw.scale, at: c.clone(), wn, we }; this.contact = 1;
  }
  // The blade, in the net's frame, at ball time t: its centre line a..b, face normal n, edge direction e, grip g, down d.
  bladeAt(t) {
    const sw = this.sw; if (!sw?.started) return null;
    const f = this.swingFrame((t - sw.t0) / sw.scale); if (!f) return null;
    const root = this.g.player.char.root, L = this.g.player.char.leftSign;
    const toNet = v => local(root.localToWorld(new THREE.Vector3(v.x * L, v.y, v.z)));
    const dirNet = v => toNet(v).sub(toNet(new THREE.Vector3()));
    const g = toNet(f.G), d = dirNet(f.d).normalize(), n = dirNet(f.n).normalize();
    return { g, d, n, e: new THREE.Vector3().crossVectors(d, n), a: g.clone().addScaledVector(d, BLADE0), b: g.clone().addScaledVector(d, TOE) };
  }
  // The bat at a moment of the swing (tau, seconds), in the batter's own space: grip G, blade down d, face n.
  swingFrame(tau) {
    const sw = this.sw, k = sample(sw.clip, Math.max(0, Math.min(sw.clip.end, tau)));
    return this.batFrame(sw.shot, k.theta, new THREE.Vector3(...sw.Gc).add(new THREE.Vector3(...k.off)), sw.yaw);
  }
  batFrame(shot, th, G0, yaw) {
    const a = new THREE.Vector3(...shot.a), c = new THREE.Vector3(...shot.c);
    const d = a.clone().multiplyScalar(Math.cos(th)).addScaledVector(c, Math.sin(th));
    const n = a.clone().multiplyScalar(Math.sin(th)).addScaledVector(c, -Math.cos(th));
    if (yaw) { d.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw); n.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw); }
    return { G: G0, d, n };
  }
  // Space: the swing starts now. A swing within a tenth of a second of right is helped to meet the ball, but how early or
  // late it was turns the face (early: to the leg side, late: to the off side), moves the ball off the middle of the bat
  // towards the handle or the toe, and nearer an edge: a mistimed shot goes less far, and may be edged.
  swingNow() {
    const rd = this.read; if (!rd) return;
    const shot = rd.shot, e = this.bt + 0.2 - rd.t, theta = this.lofted ? -0.45 : 0.06, yaw = shot.yaw + Math.max(-0.6, Math.min(0.6, -e * 5.5));
    const f = this.batFrame(shot, theta, new THREE.Vector3(), yaw), across = new THREE.Vector3().crossVectors(f.d, f.n);
    const along = Math.max(0.2, Math.min(0.7, SWEET + e * 2.2 + gauss() * 0.015)), edge = (Math.random() - 0.5) * (Math.abs(e) * 1.6 + 0.012);
    // where the ball will be, from where the batter will then stand (as far into its line as they could get)
    const Gc = new THREE.Vector3(shot.x, rd.y, rd.x - this.batter.want).addScaledVector(f.d, -along).addScaledVector(across, -edge);
    const scale = Math.abs(e) < 0.1 ? Math.max(0.6, Math.min(1.6, (rd.t - this.bt) / 0.2)) : 1;
    this.sw = swing(rd.kind, this.bt, scale, yaw, theta, Gc.toArray());
    this.emit('swing', this.bt, scale, yaw, theta, ...this.sw.Gc, rd.kind === 'pull' ? 1 : 0);
  }
  // What the shot is worth: how far it would have gone on a ground, and which way.
  worth(v, edged, sweet) {
    const p = new THREE.Vector3(0, 0.5, 0), q = v.clone(), h = 1 / 120; let carry = 0;
    for (let t = 0; t < 8; t += h) { const s = q.length(); q.x -= 0.004 * s * q.x * h; q.z -= 0.004 * s * q.z * h; q.y -= (0.004 * s * q.y + G) * h; p.addScaledVector(q, h); if (p.y <= 0) { carry = Math.hypot(p.x, p.z); break; } }
    const ground = Math.hypot(q.x, q.z), total = carry + ground * ground / 8; // it bounces and rolls on, slowing
    const ang = Math.atan2(v.x, -v.z) * 180 / Math.PI, off = ang > 0, a = Math.abs(ang);
    if (edged && v.z > 2 && carry > 2 && Math.hypot(v.x, v.z) > 9) return { runs: 0, label: 'Edged behind: caught', out: true };
    const runs = carry >= 55 ? 6 : total >= 52 ? 4 : total >= 34 ? 2 : total >= 10 ? 1 : 0; // a campus ground: the rope about 55 m away
    const air = carry > 18 && v.y > 3, kind = this.sw?.kind;
    if (air && runs < 6 && carry < 52 && Math.random() < 0.45) return { runs: 0, label: `Caught in the deep (${Math.round(carry)} m)`, out: true }; // in the air, and not far enough
    const where = kind === 'pull' ? (a < 18 ? 'Smashed straight' : off ? (a < 112 ? 'Cut' : 'Third man') : a < 105 ? 'Pull' : 'Fine leg')
      : a < 18 ? (air ? 'Lofted straight' : 'Straight drive') : off ? (a < 65 ? 'Cover drive' : a < 112 ? 'Through point' : 'Third man') : (a < 60 ? 'On drive' : a < 105 ? 'Through midwicket' : 'Fine leg');
    return { runs, label: `${edged ? 'Edged' : where}${sweet > 0.85 && runs >= 4 ? ', middled' : ''}`, out: false };
  }
  decide(r) {
    if (this.over) return;
    this.emit('res', r.runs, r.out ? 1 : 0);
    this.over = { ...r, at: this.bt }; this.balls.push(r.out ? 0 : r.runs); if (r.out) this.wickets++;
    const total = this.balls.reduce((a, b) => a + b, 0);
    const big = r.out ? r.label : r.runs ? `${r.runs} run${r.runs > 1 ? 's' : ''}` : r.label;
    this.g.caption(big, [r.out ? 'Out' : r.runs ? r.label : '', `${total}/${this.wickets} from ${this.balls.length}`].filter(Boolean).join(' · '), 1900, r.runs >= 4 ? 'green' : r.out ? 'red' : '');
    if (r.runs >= 4) this.g.sfx.cheer(); else if (r.out) this.g.sfx.ooh?.();
  }

  // ---------------------------------------------------------------- the batter
  batting(dt, real) {
    const A = this.g.player.char, B = this.batter;
    B.lx += (B.want - B.lx) * (1 - Math.exp(-real * 9)); // a shuffle into line
    const s = world(B.lx, 0, GUARD.lz); this.place(s.x, -s.z, heading(1, 0));
    A.root.updateMatrixWorld(true);
    const shuffle = Math.abs(B.want - B.lx) > 0.03 ? Math.sin(this.t * 20) * 0.04 : 0;
    let body = { ...STANCE, lfoot: [0.24, 0.1 + Math.max(0, shuffle), 0.02, 0, 0.25], rfoot: [-0.2, 0.1 + Math.max(0, -shuffle), 0, 0, 0.1] }, frame;
    const ready = this.batFrame(SHOTS.drive, ADDRESS.theta, new THREE.Vector3(...ADDRESS.G), 0);
    if (this.sw?.started) { // swinging, then holding the finish, then back to the crease
      const tau = (this.bt - this.sw.t0) / this.sw.scale;
      body = sample(this.sw.shot.body, Math.min(tau, this.sw.shot.body.end)); frame = this.swingFrame(tau);
      if (this.over && this.bt - this.over.at > 0.9) { const u = ease(clamp01((this.bt - this.over.at - 0.9) / 0.7)); body = mix(body, STANCE, u); frame = lerpFrame(frame, ready, u); }
    } else if (this.read && (this.st === 'flight' || this.st === 'after')) { // the backlift, as the ball comes
      const u = ease(clamp01(this.bt / 0.3)), f0 = this.batFrame(this.read.shot, this.read.shot.swing[0][1], new THREE.Vector3(...this.liftGrip()), 0);
      body = mix(body, LIFTED, u); frame = lerpFrame(ready, f0, u);
      if (this.over) { const w = ease(clamp01((this.bt - this.over.at - 0.5) / 0.6)); frame = lerpFrame(frame, ready, w); body = mix(body, STANCE, w); }
    } else frame = ready;
    // hands on the handle: the top (left) hand above the bottom one
    const top = frame.G.clone().addScaledVector(frame.d, -0.07), low = frame.G.clone().addScaledVector(frame.d, 0.06), back = frame.n.clone().multiplyScalar(-0.025);
    const e = new THREE.Vector3().crossVectors(frame.d, frame.n);
    body = { ...body, lhand: top.add(back).toArray(), rhand: low.add(back).toArray(), lpalm: frame.n.clone().negate().toArray(), rpalm: frame.n.toArray(), lalong: e.toArray(), ralong: e.toArray() };
    applyPose(A, body);
    // the bat, in the batter's own space
    const L = A.leftSign, d = frame.d.clone(), n = frame.n.clone(); d.x *= L; n.x *= L;
    const y = d.clone().negate(), x = new THREE.Vector3().crossVectors(y, n);
    this.bat.position.set(frame.G.x * L, frame.G.y, frame.G.z); this.bat.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, n));
    for (const w of this.kit) w.update();
  }
  liftGrip() { const s = this.read.shot.swing[0][2]; return [this.read.shot.x + s[0], Math.max(0.75, this.read.y + SWEET + s[1]), this.read.shot.plane + s[2]]; }
  // helmet, pads and gloves, worn by the student while batting
  dress(A) {
    const g = this.g, white = new THREE.MeshStandardMaterial({ color: 0xf1efe8, roughness: 0.7 }), navy = new THREE.MeshStandardMaterial({ color: 0x1d2b55, roughness: 0.45, metalness: 0.1 }), steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.35, metalness: 0.8 });
    for (const m of [white, navy, steel]) g.useSun(m);
    const out = [], add = (bone, geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; g.scene.add(m); out.push(new Worn(A, bone, m)); };
    const merge = parts => { const gs = parts.map(([geo, x, y, z]) => geo.translate(x, y, z)); return mergeGeos(gs); };
    for (const s of ['l', 'r']) {
      const k = A.bones[s + 'calf'].wp, f = A.bones[s + 'foot'].wp, mid = k.clone().lerp(f, 0.5);
      const pad = merge([[new THREE.BoxGeometry(0.15, 0.46, 0.06), mid.x, mid.y, mid.z + 0.07], [new THREE.BoxGeometry(0.13, 0.14, 0.07), k.x, k.y + 0.03, k.z + 0.08]]);
      add(s + 'calf', pad, white);
      const h = A.bones[s + 'hand'].wp, fi = A.bones[s + 'finger2'].wp, c = h.clone().lerp(fi, 0.45);
      const glove = new THREE.SphereGeometry(1, 12, 9).scale(0.055, 0.075, 0.045); glove.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), fi.clone().sub(h).normalize())).translate(c.x, c.y, c.z);
      add(s + 'hand', glove, white);
    }
    const hd = A.bones.head.wp, top = new THREE.Vector3(hd.x, hd.y + 0.11, hd.z + 0.01);
    add('head', merge([[new THREE.SphereGeometry(0.128, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.56), top.x, top.y, top.z], [new THREE.BoxGeometry(0.2, 0.012, 0.07), top.x, top.y - 0.005, top.z + 0.13]]), navy);
    const grille = []; for (const y of [-0.06, -0.1, -0.14]) grille.push([new THREE.TorusGeometry(0.115, 0.004, 4, 16, Math.PI * 0.75).rotateX(Math.PI / 2).rotateY(-Math.PI / 8), top.x, top.y + y, top.z + 0.02]);
    grille.push([new THREE.CylinderGeometry(0.004, 0.004, 0.1, 4), top.x, top.y - 0.1, top.z + 0.135]);
    add('head', merge(grille), steel);
    return out;
  }

  // ---------------------------------------------------------------- the camera: behind the stumps, looking down the pitch
  // Raised, a few metres behind the wicket and just to the off side of it, as a television camera at that end would be:
  // the stumps at the bottom of the picture, the batter and the bat by them, the bowler running in beyond. It looks
  // through the end net, which is faded meanwhile (fade). After a shot it turns to follow the ball a little.
  view(dt) {
    const pos = world(CAM.lx, CAM.h, CAM.lz), look = world(0.05, 0.45, -3);
    if (this.hit && !this.hit.pad) look.lerp(this.ball.position, 0.35);
    this.camera(dt, pos, look, 56, 3);
  }
  finish() {
    const total = this.balls.reduce((a, b) => a + b, 0), best = this.s.best('nets', total);
    this.g.caption(`${total}/${this.wickets} from the over`, best ? 'A new best' : `Best: ${settings.bests.nets}`, 3500); this.quit();
  }
}

Nets.SHOTS = SHOTS; // for trying the shots by hand from the console (EYT.games.sports.nets.constructor.SHOTS)

// A swing of the bat from ball time t0: scale (slower or quicker), yaw (the face turned), theta (the bat's angle where it meets
// the ball) and Gc (where the grip is then, in the batter's own space).
function swing(kind, t0, scale, yaw, theta, Gc) {
  const shot = SHOTS[kind], keys = shot.swing.map(([t, th, off]) => ({ t, theta: t === 0.2 ? theta : th + (t > 0.2 ? theta : 0), off }));
  return { started: true, t0, scale, yaw, shot, kind, clip: clip(keys, {}), Gc };
}

// ---------------------------------------------------------------- things
function velocityTo(from, to, speed) {
  const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz), T = d / speed;
  return new THREE.Vector3(dx / T, (to.y - from.y + 0.5 * G * T * T) / T, dz / T);
}
const lerpFrame = (a, b, u) => ({ G: a.G.clone().lerp(b.G, u), d: a.d.clone().lerp(b.d, u).normalize(), n: (() => { const n = a.n.clone().lerp(b.n, u); const d = a.d.clone().lerp(b.d, u).normalize(); return n.addScaledVector(d, -n.dot(d)).normalize(); })() });
function mergeGeos(list) {
  const pos = [], nor = [], idx = []; let off = 0;
  for (const g0 of list) { const g = g0.index ? g0 : g0; const p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); } if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off); else for (let i = 0; i < p.count; i++) idx.push(i + off); off += p.count; }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setIndex(idx); return out;
}
// A bat: the grip between the hands at its origin, the blade down -y, its face towards +z.
function makeBat(useSun) {
  const willow = new THREE.MeshStandardMaterial({ color: 0xe3cf9c, roughness: 0.55 }), grip = new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.9 }), edge = new THREE.MeshStandardMaterial({ color: 0xcdb27c, roughness: 0.6 });
  for (const m of [willow, grip, edge]) useSun(m);
  const g = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.0165, 0.0175, 0.31, 12), grip); handle.position.y = -0.005; g.add(handle);
  const splice = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.03, 0.06, 10).scale(1, 1, 0.6), willow); splice.position.y = -0.18; g.add(splice);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.108, 0.56, 0.022), willow); blade.position.set(0, -0.44, 0); g.add(blade);
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.026, 0.46, 10, 1, false, Math.PI / 2, Math.PI).scale(1, 1, 0.9), edge); spine.position.set(0, -0.47, -0.011); g.add(spine);
  const toe = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.054, 0.022, 16, 1, false, Math.PI / 2, Math.PI).rotateX(Math.PI / 2), willow); toe.position.set(0, -0.72, 0); toe.rotation.z = Math.PI; g.add(toe);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
// Three stumps and two bails at the batter's end; when hit, the bails fly and the stumps lean back.
function makeWicket(useSun) {
  const wood = new THREE.MeshStandardMaterial({ color: 0xead9b5, roughness: 0.6 }); useSun(wood);
  const group = new THREE.Group(), stumps = [], bails = [];
  for (const x of [-0.114, 0, 0.114]) {
    const pivot = new THREE.Group(); pivot.rotation.order = 'YXZ'; world(x, 0, STUMPS, pivot.position); pivot.rotation.y = heading(0, 1); // leaning back = towards +lz
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.0175, 0.0175, STUMP_H, 10), wood); m.position.y = STUMP_H / 2; m.castShadow = true; pivot.add(m); group.add(pivot);
    stumps.push({ pivot, x, lean: 0, want: 0 });
  }
  for (const x of [-0.057, 0.057]) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.11, 8).rotateZ(Math.PI / 2), wood); m.castShadow = true; group.add(m);
    bails.push({ m, x, p: new THREE.Vector3(), v: new THREE.Vector3(), w: new THREE.Vector3(), flying: false });
  }
  const W = {
    group,
    reset() {
      for (const s of stumps) { s.lean = s.want = 0; s.pivot.rotation.x = 0; }
      for (const b of bails) { b.flying = false; b.p.set(b.x, STUMP_H + 0.012, STUMPS); world(b.p.x, b.p.y, b.p.z, b.m.position); b.m.rotation.set(0, heading(0, 1), 0); }
    },
    struck: p => Math.abs(p.z - STUMPS) < R + 0.0175 && Math.abs(p.x) < 0.114 + 0.0175 + R && p.y < STUMP_H + 0.02 + R && !W.down,
    fall(v) {
      W.down = true;
      for (const s of stumps) s.want = 0.25 + Math.random() * 0.35;
      for (const b of bails) { b.flying = true; b.v.set(rand(-1.5, 1.5) + v.x * 0.15, rand(2.5, 4.5), Math.max(1.5, v.z * 0.25) + rand(0, 1.5)); b.w.set(rand(-20, 20), rand(-20, 20), rand(-20, 20)); }
    },
    update(dt) {
      for (const s of stumps) { s.lean += (s.want - s.lean) * (1 - Math.exp(-dt * 14)); s.pivot.rotation.x = s.lean; }
      for (const b of bails) {
        if (!b.flying) continue;
        b.v.y -= G * dt; b.p.addScaledVector(b.v, dt);
        if (b.p.y < 0.01) { b.p.y = 0.01; b.v.y *= -0.3; b.v.x *= 0.6; b.v.z *= 0.6; b.w.multiplyScalar(0.6); if (b.v.lengthSq() < 0.05) b.flying = false; }
        world(b.p.x, b.p.y, b.p.z, b.m.position); b.m.rotation.x += b.w.x * dt; b.m.rotation.y += b.w.y * dt; b.m.rotation.z += b.w.z * dt;
      }
    },
    down: false,
  };
  const reset = W.reset; W.reset = () => { W.down = false; reset(); };
  W.reset();
  return W;
}
