// Cricket nets, alone: an over of six balls in the practice net east of the courts.
// A bowler runs in from the open end and bowls, quick or slow, full or short; the student bats, in helmet, pads and
// gloves. Space (or click) swings, Shift held lofts the shot. The batter
// reads the ball as it leaves the hand: a full or good length is driven, a short one pulled (or cut, if it is wide of off stump), and they
// step into its line; the timing is yours. Where the bat meets the ball comes from the bat's real path, and where the ball
// goes from that. Runs are for what is seen to happen: 6 over the nets, 4 out past the bowler, 2 or 1 for a side net (2 well forward); and
// a catch is one the bowler really takes. The ball, the blow and the rules are in cricket.js.
//
// Positions are worked out in the net's own frame: lx across it (+ towards the off side for a right-hander, east), h up,
// lz along it (+ towards the batter, south).
import * as THREE from 'three';
import { settings } from '../settings.js';
import { Solo, ease, clamp01, rand, gauss, cricketBall, spinBall } from './solo.js';
import { M } from '../materials.js';
import { STAND, applyPose, clip, sample, mix, snapshot, blend, at, toSegment, watch, Worn } from './moves.js';
import { BALLS, G, R, CAGE, SWEET, bowl, carry, fielding, fly, foresee, netting, newBall, strike, worth } from './cricket.js';

const NET = { x: 232.6, y: 28.6, a: 0.054, W: 3.9, L: 15.4, H: 3.1 }; // the practice net (src/sports.js)
const CA = Math.cos(NET.a), SA = Math.sin(NET.a);
const world = (lx, h, lz, out = new THREE.Vector3()) => out.set(NET.x + lx * CA + lz * SA, h, -(NET.y + lx * SA - lz * CA));
const local = (w, out = new THREE.Vector3()) => { const dx = w.x - NET.x, dy = -w.z - NET.y; return out.set(dx * CA + dy * SA, w.y, dx * SA - dy * CA); };
const dirWorld = (v, out = new THREE.Vector3()) => out.set(v.x * CA + v.z * SA, v.y, -(v.x * SA - v.z * CA));
const heading = (dlx, dlz) => Math.atan2(dlx * CA + dlz * SA, -(dlx * SA - dlz * CA));
const inFrame = o => { o.position.set(NET.x, 0, -NET.y); o.rotation.y = NET.a; return o; }; // an object whose own axes are the net's
// What the game takes up: the net, the bowler's run-up beyond its open end and the camera's place behind the stumps.
// While you bat, nobody else is drawn here (src/games/sports.js).
export const netLane = (x, y) => { const dx = x - NET.x, dy = y - NET.y, lx = dx * CA + dy * SA, lz = dx * SA - dy * CA; return Math.abs(lx) < NET.W / 2 + 1 && lz > -19.5 && lz < 11.5; };
// the middle of the batting end, where E starts an over: the pink circle drawn there (src/games/circles.js)
export const NET_SPOT = { x: NET.x + 5.35 * SA, y: NET.y - 5.35 * CA, r: 2.2 };
export const inNet = (x, y) => { const dx = x - NET.x, dy = y - NET.y, lx = dx * CA + dy * SA, lz = dx * SA - dy * CA; return Math.abs(lx) < NET.W / 2 && lz > 3 && lz < NET.L / 2; };

const STUMPS = 6.6, STUMP_H = 0.711, GUARD = { lx: -0.42, lz: 5.55 }, MARK = -17.5, DELIVER = -9.2;
const TOE = 0.72, BLADE0 = 0.16;
const BOWL_X = 0.32; // the bowler runs in this far to the off side of the stumps: right arm, over the wicket
const CAM = { lx: 0.25, h: 2.5, lz: 10.6 }; // the camera, 4 m behind the stumps, outside the end net (at 7.7)
const HELP = 0.1; // s: a swing this near to right is helped to meet the ball

// ---------------------------------------------------------------- the bowler (facing the batter: +z; its left is +lx)
// The arms go round from the shoulder: the bowling arm down, back, up and over in one circle, the other up and pulled down.
const DELIVERY = clip([
  { t: 0.0, hip: [0, 0.12, 0], lean: -0.05, turn: -0.9, twist: -0.3, head: [0, 0.9, 0], // the bound: in the air, gathered
    lfoot: [0.12, 0.45, 0.1, -0.3, 0], rfoot: [-0.1, 0.3, -0.25, 0.5, 0], lknee: [0.2, 0.3, 1], rknee: [-0.1, 0, 1],
    larm: [-1.9, 0.1], rarm: [-0.2, 0.15], lcurl: 0.5, rcurl: 0.7 },
  { t: 0.18, hip: [0, -0.05, 0.1], lean: -0.18, turn: -1.1, twist: -0.3, head: [0, 1.0, 0], // back foot down, side-on
    lfoot: [0.12, 0.35, 0.45, -0.2, 0], rfoot: [-0.08, 0.1, 0, 0, -1.2], larm: [-2.75, 0.1], rarm: [0.95, 0.15] },
  { t: 0.32, hip: [0, -0.06, 0.45], lean: 0, side: 0.2, turn: -0.6, twist: -0.25, head: [0.1, 0.6, 0], // front foot down, the arm coming over
    lfoot: [0.08, 0.1, 0.85, -0.2, 0], rfoot: [-0.1, 0.12, 0, 0.8, -1], larm: [-1.7, 0.2], rarm: [2.2, 0.12] },
  { t: 0.42, hip: [0, 0, 0.58], lean: 0.18, bend: 0.15, side: 0.14, turn: 0, twist: 0.05, head: [0.15, 0, 0], // release: arm straight, high
    lfoot: [0.08, 0.1, 0.85, 0, 0], rfoot: [-0.1, 0.15, 0.1, 1, -0.6], larm: [-0.5, 0.25], rarm: [3.4, 0.08], rcurl: 0.3 },
  { t: 0.5, hip: [0, -0.05, 0.68], lean: 0.32, bend: 0.4, side: 0.04, turn: 0.25, twist: 0.12, head: [-0.1, -0.2, 0],
    lfoot: [0.08, 0.1, 0.85, 0.2, 0], rfoot: [-0.1, 0.25, 0.3, 0.9, -0.3], larm: [0.4, 0.25], rarm: [4.6, -0.08] },
  { t: 0.62, hip: [0, -0.1, 0.82], lean: 0.32, bend: 0.42, side: -0.05, turn: 0.4, twist: 0.12, head: [-0.2, -0.35, 0], // follow-through: down and across
    lfoot: [0.08, 0.12, 0.85, 0.6, 0], rfoot: [-0.06, 0.32, 0.8, 0.4, 0], larm: [1, 0.25], rarm: [5.75, -0.3], rcurl: 0.4 },
  { t: 0.85, hip: [0, -0.04, 1.15], lean: 0.14, bend: 0.14, side: 0, turn: 0, twist: 0, head: [0, 0, 0],
    lfoot: [0.1, 0.24, 0.9, 0.9, 0], rfoot: [-0.1, 0.1, 1.32, 0, 0], larm: [-0.4, 0.15], rarm: [6.7, 0.1] },
]);
const RELEASE = 0.42, CARRY = 1.15; // when the ball leaves the hand; how far the body has come at the clip's end
const UP = { lalong: [0, 1, 0], ralong: [0, 1, 0], lpalm: [0, 0, 1], rpalm: [0, 0, 1] };
const APPEAL = { ...STAND, ...UP, lean: -0.15, head: [-0.2, 0, 0], lhand: [0.35, 1.97, 0.1], rhand: [-0.35, 1.97, 0.1], lcurl: 0.9, rcurl: 0.9 };
const DESPAIR = { ...STAND, lean: -0.05, head: [-0.15, 0, 0], lhand: [0.13, 1.74, 0.02], rhand: [-0.13, 1.74, 0.02], lelbow: [1, 0, 0.5], relbow: [-1, 0, 0.5], lpalm: [0, -1, 0], rpalm: [0, -1, 0], lalong: [-1, 0.2, -0.2], ralong: [1, 0.2, -0.2], lcurl: 0.2, rcurl: 0.2 };
const HOLD = { ...STAND, lhand: [0.07, 1.2, 0.3], rhand: [-0.07, 1.2, 0.3], lpalm: [-0.6, 0.3, -0.5], rpalm: [0.6, 0.3, -0.5], lalong: [-0.3, 1, 0.3], ralong: [0.3, 1, 0.3], lcurl: 0.6, rcurl: 0.6 };
const ALOFT = { ...STAND, ...UP, lean: -0.1, head: [-0.3, 0, 0], rhand: [-0.25, 2.02, 0.1], lhand: [0.32, 1.35, 0.25], lcurl: 0.9, rcurl: 0.7 };

// ---------------------------------------------------------------- the batter (facing the off side: +z; its left, +x, faces the bowler)
const STANCE = { ...STAND, hip: [0, -0.09, 0], lean: 0.3, bend: 0.2, twist: 0.25, head: [0.25, 1.15, 0],
  lfoot: [0.2, 0.1, 0.02, 0, 0.25], rfoot: [-0.19, 0.1, 0, 0, 0.1], lknee: [0.3, 0.1, 1], rknee: [-0.2, 0.1, 1],
  lelbow: [1, -0.3, 0.2], relbow: [-0.2, -1, 0.1], lcurl: 0.85, rcurl: 0.85 };
// the trigger: weight back and across as the arm comes over, the front foot light, ready to go either way
const LIFTED = { ...STANCE, hip: [-0.06, -0.1, 0.02], twist: 0.32, head: [0.2, 1.2, 0], lfoot: [0.22, 0.12, 0.05, 0.15, 0.3], rfoot: [-0.24, 0.1, 0.03, 0, 0.05] };
// A shot: the way the blade points as it meets the ball (a) and where it swings from (c); how far from the batter that is,
// across (plane) and towards the bowler (x); which way the face looks (yaw). The swing: when, the bat's angle, and the
// hands; the wrists hold the bat back and let it go late, so the blade is at its quickest (about 20 rad/s) at the ball (0.2).
const SHOTS = {
  drive: { // a vertical bat, swung along the line of the ball, the weight going onto the front foot
    a: [0, -1, 0], c: [-1, 0, 0], plane: 0.42, x: 0.28, yaw: 0, upright: true,
    swing: [[0, 2.1, [-0.42, 0.42, -0.1]], [0.09, 1.72, [-0.35, 0.27, -0.08]], [0.155, 0.92, [-0.17, 0.07, -0.02]], [0.2, 0, [0, 0, 0]], [0.245, -0.9, [0.14, 0.03, -0.02]], [0.34, -1.75, [0.22, 0.26, -0.12]], [0.62, -2.6, [0.02, 0.7, -0.32]]],
    body: clip([
      { t: 0, ...LIFTED },
      { t: 0.1, hip: [0.04, -0.1, 0.02], lean: 0.33, bend: 0.24, twist: 0.2, lfoot: [0.46, 0.17, 0.08, -0.1, 0.35], rfoot: [-0.24, 0.1, 0.02, 0.1, 0.1] },
      { t: 0.2, hip: [0.26, -0.17, 0.04], lean: 0.36, bend: 0.3, twist: 0.35, head: [0.55, 0.9, 0], lfoot: [0.68, 0.1, 0.1, 0, 0.4], rfoot: [-0.22, 0.13, 0, 0.8, 0.1], lknee: [1, 0.2, 0.4], rknee: [0, -0.1, 1] },
      { t: 0.34, hip: [0.34, -0.14, 0.02], lean: 0.3, bend: 0.2, turn: 0.25, twist: 0.65, rfoot: [-0.16, 0.16, 0, 1, 0.3], rknee: [0.4, 0, 1] },
      { t: 0.62, hip: [0.36, -0.1, 0], lean: 0.18, bend: 0.1, turn: 0.45, twist: 0.8, head: [0.1, 0.4, 0], rfoot: [-0.12, 0.17, 0, 1.05, 0.5] },
    ]),
  },
  pull: { // a short ball: a flat bat across the line, the body turning to the leg side
    a: [0, -0.2, 1], c: [-1, 0, 0], plane: 0.85, x: 0.25, yaw: 0.42, // the face towards midwicket
    swing: [[0, 1.5, [-0.25, 0.5, 0.05]], [0.09, 1.3, [-0.18, 0.32, 0.03]], [0.155, 0.75, [-0.07, 0.08, 0.02]], [0.2, 0, [0, 0, 0]], [0.245, -0.85, [0.04, 0.05, -0.08]], [0.34, -1.6, [0.02, 0.22, -0.32]], [0.62, -2.3, [-0.2, 0.52, -0.55]]],
    body: clip([
      { t: 0, ...LIFTED },
      { t: 0.1, hip: [-0.1, -0.08, 0], lean: 0.2, bend: 0.12, turn: 0.1, twist: 0.2, lfoot: [0.24, 0.16, 0.06, 0.2, 0.3], rfoot: [-0.36, 0.1, -0.08, 0, -0.1] },
      { t: 0.2, hip: [-0.08, -0.06, 0], lean: 0.15, bend: 0.1, turn: 0.5, twist: 0.45, head: [0.15, 0.75, 0], lfoot: [0.26, 0.14, 0.12, 0.4, 0.5], rfoot: [-0.36, 0.1, -0.12, 0, 0] },
      { t: 0.34, turn: 0.95, twist: 0.6, lfoot: [0.2, 0.24, 0.05, 0.6, 0.9], rfoot: [-0.36, 0.1, -0.12, 0.1, 0.5] },
      { t: 0.62, hip: [-0.12, -0.04, -0.02], turn: 1.2, twist: 0.6, head: [0.1, 0.4, 0], lfoot: [0.12, 0.12, -0.16, 0.2, 1.2], rfoot: [-0.34, 0.12, -0.1, 0.3, 0.9] },
    ]),
  },
  cut: { // a short ball, square on the off side: back on the right foot, the hands thrown down and out at it
    a: [0, -0.15, 1], c: [-1, 0, 0], plane: 0.8, x: -0.08, yaw: -0.6,
    swing: [[0, 1.5, [-0.35, 0.5, -0.15]], [0.09, 1.3, [-0.27, 0.36, -0.12]], [0.155, 0.75, [-0.1, 0.11, -0.05]], [0.2, 0, [0, 0, 0]], [0.245, -0.75, [0.05, -0.02, 0.02]], [0.34, -1.3, [0.07, 0.06, -0.03]], [0.62, -1.9, [0.04, 0.38, -0.18]]],
    body: clip([
      { t: 0, ...LIFTED },
      { t: 0.1, hip: [-0.08, -0.1, 0.05], lean: 0.26, bend: 0.2, turn: -0.1, twist: 0.05, lfoot: [0.2, 0.13, 0.04, 0.3, 0.1], rfoot: [-0.38, 0.15, 0.16, 0, -0.2] },
      { t: 0.2, hip: [-0.08, -0.14, 0.12], lean: 0.36, bend: 0.28, turn: 0.1, twist: 0.3, head: [0.3, 0.5, 0], lfoot: [0.2, 0.15, 0.04, 0.6, 0.1], rfoot: [-0.4, 0.1, 0.24, 0, -0.3], rknee: [-0.3, 0.1, 1] },
      { t: 0.62, hip: [-0.06, -0.08, 0.08], lean: 0.22, bend: 0.14, turn: 0.35, twist: 0.6, head: [0.15, 0.4, 0], lfoot: [0.18, 0.14, 0.02, 0.5, 0.2] },
    ]),
  },
};
const KINDS = Object.keys(SHOTS);
for (const s of Object.values(SHOTS)) { const n = Math.hypot(...s.a); s.a = s.a.map(v => v / n); }
const ADDRESS = { theta: 0.25, G: [-0.02, 0.84, 0.36] }; // the bat grounded by the toes while waiting
let playing = 0; // games with nets that give: the still side nets are not drawn meanwhile

export class Nets extends Solo {
  key = 'nets';
  begin() {
    const g = this.g;
    this.balls = []; this.wickets = 0; this.keys = new Set();
    this.ball = cricketBall(g.useSun); g.scene.add(this.ball);
    this.trail = new Trail(); this.dust = new Dust(); g.scene.add(this.trail.mesh, this.dust.mesh);
    this.nets = [-1, 1].map(s => new SideNet(s)); g.scene.add(...this.nets.map(n => n.mesh)); playing++; this.fade();
    this.bowler = g.character.spawn(g.others?.shirt(1) || null); g.scene.add(this.bowler.root); this.bowler.root.rotation.order = 'YXZ';
    this.kit = this.dress(g.player.char);
    this.bat = makeBat(g.useSun); g.player.char.root.add(this.bat);
    this.wicket = makeWicket(g.useSun); g.scene.add(this.wicket.group);
    this.snap = snapshot(this.bowler); this.gazing = 0;
    this.batter = { lx: GUARD.lx, want: GUARD.lx }; this.lift = 0; this.liftG = null; this.shown = null;
    g.caption('Cricket nets', 'Space or click: swing as the ball arrives\nHold Shift to loft it\nOver the nets 6 · past the bowler 4 · side nets 2 or 1', 6500);
    this.nextBall(true);
  }
  // The end net between the camera and the wicket, the target board on it, and the tennis court's north fence just behind
  // the camera are not drawn while batting, so nothing stands between the camera and the game. The side nets are drawn by
  // the game while it is on, here or being watched, as they give when the ball goes into them.
  fade(on = true) {
    if (!this.watching) for (const m of [M.chainEnd, M.netTarget]) if (m) m.visible = !on;
    if (M.chainSide) M.chainSide.visible = !playing;
  }
  end() {
    playing--; this.fade(false);
    const g = this.g; g.player.char.root.remove(this.bat);
    g.scene.remove(this.ball, this.trail.mesh, this.dust.mesh, this.bowler.root, this.wicket.group, ...this.nets.map(n => n.mesh), ...this.kit.map(w => w.mesh)); this.bowler.dispose();
    for (const n of this.nets) n.mesh.geometry.dispose(); // the wire itself is the campus's
    this.trail.dispose(); this.dust.dispose();
    for (const root of [this.ball, this.bat, this.wicket.group, ...this.kit.map(w => w.mesh)]) root.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.map?.dispose(); o.material.dispose(); } });
  }
  input(e) {
    if (e.type === 'keydown' && e.code === 'KeyQ') return this.quit();
    if (e.type === 'keydown') this.keys.add(e.code); if (e.type === 'keyup') this.keys.delete(e.code);
    const press = (e.type === 'keydown' && e.code === 'Space' && !e.repeat) || e.type === 'mousedown';
    if (press && this.st === 'flight' && !this.sw && !this.hit && !this.over) this.swingNow();
  }
  held(...codes) { return codes.some(c => this.keys.has(c)); }
  get lofted() { return this.held('ShiftLeft', 'ShiftRight'); }
  // the bowler back at the mark, the ball in hand, the batter at the crease
  nextBall(first) {
    this.st = 'runup'; this.t = 0; this.bt = 0; this.hit = this.over = this.sw = this.read = this.field = null; this.caught = 0; this.contact = false; this.touched = '';
    this.bw = { st: first ? 'run' : 'back', lx: first ? BOWL_X : this.bw.lx, lz: first ? MARK : this.bw.lz, t: 0, speed: 0 };
    this.b = newBall(); this.name = ''; this.batter.want = GUARD.lx; this.wicket.reset(); this.trail.clear();
    this.emit('next', first ? 1 : 0, ...this.score());
  }
  score() { return [this.balls.reduce((a, b) => a + b, 0), this.wickets, this.balls.length]; }
  setScore([runs, wickets, n]) { this.balls = n > 0 ? [runs, ...Array(Math.min(5, n - 1) | 0).fill(0)] : []; this.wickets = wickets; }
  // what the player's game says happened (src/games/watch.js)
  hear(ev, d) {
    const c = (i, lo, hi) => Math.max(lo, Math.min(hi, d[i])), vec = (i, m) => new THREE.Vector3(c(i, -m, m), c(i + 1, -m, m), c(i + 2, -m, m));
    if (ev === 'next') { this.setScore(d.slice(1)); this.nextBall(!!d[0]); return; }
    if (ev === 'bowl') {
      const w = this.bw; if (w.st !== 'deliver') { w.st = 'deliver'; w.lx = BOWL_X; w.lz = DELIVER; snapshot(this.bowler, this.snap); }
      w.t = RELEASE; this.st = 'flight'; this.bt = 0; this.hit = this.over = this.sw = this.field = null; this.caught = 0; this.touched = '';
      this.b = Object.assign(newBall(), { p: vec(0, 20), v: vec(3, 40), drift: c(6, -3, 3), seam: c(7, -3, 3) });
      this.read = { kind: kindOf(d[8]), t: c(9, 0, 2.5), y: c(10, 0, 3), x: c(11, -3, 3) }; this.batter.want = c(12, -1.3, 0.15); return;
    }
    if (this.st !== 'flight') return; // came in half way through this ball
    if (ev === 'swing') { this.bt = c(0, 0, 3); this.sw = { ...swing(kindOf(d[7]), this.bt, c(1, 0.08, 0.35), c(2, -1.7, 1.7), c(3, -1, 1), c(8, -1, 1), vec(4, 3).toArray()), from: this.shown }; }
    else if (ev === 'hit') { Object.assign(this.b, { p: vec(1, 20), v: vec(4, 60), w: vec(7, 600), bounced: true }); this.hit = { t: this.bt, pad: !!d[0], at: vec(1, 20) }; if (d[0]) this.g.sfx.pad(); else this.g.sfx.bat(); }
    else if (ev === 'field') this.toField({ kind: Math.sign(Math.round(d[0])), t: c(1, 0, 4), p: vec(2, 20) });
    else if (ev === 'bails') { this.g.sfx.clatter(); this.wicket.fall(vec(0, 40), this.b.p.x); }
    else if (ev === 'res') this.decide({ runs: c(0, 0, 6), how: '', out: !!d[1] });
  }

  // ---------------------------------------------------------------- every frame
  update(dt, real) {
    this.t += real; this.tell(real);
    this.bowl(dt, real);
    if (this.st === 'flight') { this.bt += real; this.physics(real); }
    this.batting(dt, real);
    this.showBall(real);
    this.wicket.update(real); for (const n of this.nets) n.update(real);
    this.dust.update(real);
    if (this.watching) return;
    this.view(dt);
    this.frame(dt);
    this.g.prompt(this.st === 'flight' ? (this.sw || this.hit || this.over ? '' : `<kbd>Space</kbd>swing${this.lofted ? ' · lofted' : ''}`)
      : `Ball ${Math.min(6, this.balls.length + 1)} of 6 · <kbd>Shift</kbd>loft`);
  }
  // the ball in the bowler's hand or hands, or flying
  showBall(real) {
    const p = this.ball.position, A = this.bowler, was = p.clone();
    if (this.st === 'runup' || this.st === 'deliver') world(...this.handBall().toArray(), p);
    else if (this.caught) {
      const hands = this.bw.t > 0.75 && this.over?.out ? palmOf(A, 'r') : palmOf(A, 'l').lerp(palmOf(A, 'r'), 0.5);
      p.copy(was.lerp(hands, 1 - Math.exp(-real * 30)));
    } else { world(this.b.p.x, this.b.p.y, this.b.p.z, p); spinBall(this.ball, dirWorld(this.b.v), R, real, this.hit ? 25 : 60); }
    // a ball a long way off is drawn a little larger, so that it can still be followed
    this.ball.scale.setScalar(this.b.out ? Math.max(1, Math.min(12, p.distanceTo(this.g.camera.position) / 5)) : 1);
    this.trail.update(p, this.st === 'flight' && !this.caught && this.b.v.length() > 7, this.ball.scale.x);
  }

  // ---------------------------------------------------------------- the bowler
  bowl(dt, real) {
    const B = this.bowler, w = this.bw;
    w.t += real;
    if (w.st === 'back') { // walking back to the mark: turned round, jogging
      const go = Math.max(0.01, w.lz - MARK), dx = BOWL_X - w.lx, step = (w.speed = Math.min(3.2, w.speed + real * 4)) * real;
      w.lx += dx * Math.min(1, step / go * 2); w.lz -= step;
      if (w.lz <= MARK) { w.lz = MARK; w.lx = BOWL_X; w.st = 'turn'; w.t = 0; w.speed = 0; }
      w.head = turnTo(w.head, heading(Math.max(-1, Math.min(1, dx * 2 / go)), -1), real * 7);
      this.placeBowler(w.head); B.update(dt, w.speed, false); return;
    }
    if (w.st === 'turn') { w.head = turnTo(w.head, heading(0, 1), real * 7); this.placeBowler(w.head); B.update(dt, 0, false); if (w.t > 0.8) { w.st = 'run'; w.t = 0; } return; }
    if (w.st === 'run') { // the run-up: building up speed
      w.speed = Math.min(5.8, 1.5 + w.t * 3.2); w.lz += w.speed * real; w.head = heading(0, 1);
      this.placeBowler(w.head); B.update(dt, w.speed, false);
      if (w.lz >= DELIVER) { w.lz = DELIVER; w.st = 'deliver'; w.t = 0; snapshot(B, this.snap); this.st = 'deliver'; }
      return;
    }
    if (w.st === 'deliver') {
      if (this.watching && this.st !== 'flight') w.t = Math.min(w.t, RELEASE); // the ball goes when it went for the player
      this.placeBowler(w.head = heading(0, 1));
      const release = this.st === 'deliver' && w.t >= RELEASE && !this.watching;
      applyPose(B, sample(DELIVERY, release ? RELEASE : w.t)); blend(B, this.snap, 1 - clamp01(w.t / 0.12)); // let go from where the hand is then, however slow the frames
      if (release) this.release();
      if (w.t >= DELIVERY.end) { w.st = 'follow'; w.lz = DELIVER + CARRY; w.speed = 4.2; w.t = 0; snapshot(B, this.snap); }
      return;
    }
    if (w.st === 'field' && this.field) { this.fieldIt(dt, real); this.again(1.6); return; }
    if (w.st === 'follow') { // running on, slowing down
      w.speed = Math.max(0, w.speed - real * 5); w.lz += w.speed * real;
      this.placeBowler(w.head); B.update(dt, w.speed, false); blend(B, this.snap, 1 - clamp01(w.t / 0.2));
      const react = this.over && (this.over.out ? APPEAL : this.over.runs === 6 ? DESPAIR : null), u = react ? ease(clamp01((this.bt - this.over.at - (this.over.out ? 0.15 : 0.6)) / 0.35)) : 0;
      if (u && w.speed < 1.5) { snapshot(B, this.snap2 ||= snapshot(B)); applyPose(B, react); blend(B, this.snap2, 1 - u); }
      else this.gaze(B, this.ball.position, real);
      this.again(1.5);
    }
  }
  again(wait) { // back for the next one, or the over is done
    const w = this.bw; if (!this.over || this.watching || this.bt - this.over.at < this.over.hold || w.t < wait) return;
    if (this.balls.length >= 6) this.finish(); else { w.st = 'back'; w.t = 0; w.speed = 0; this.nextBall(false); }
  }
  // the bowler's head follows the ball, on top of the walking cycle
  gaze(B, target, real) {
    const h = watch(B, STAND, target).head; this.look = (this.look || [0, 0]).map((v, i) => v + (h[i] - v) * (1 - Math.exp(-real * 10)));
    B.pose('neck', [[X, this.look[0] * 0.4], [Y, this.look[1] * B.leftSign * 0.4]]); B.pose('head', [[X, this.look[0] * 0.6], [Y, this.look[1] * B.leftSign * 0.6]]);
  }
  placeBowler(head) { const r = this.bowler.root, w = this.bw; world(w.lx, 0, w.lz, r.position); r.rotation.set(0, head, 0); r.updateMatrixWorld(true); }
  // the ball in the bowler's right hand, in the net's frame
  handBall() { return local(palmOf(this.bowler, 'r')); }

  // The bowler goes for a ball hit back: runs or steps across to where it will be (or out of its way), and takes it in
  // both hands. When and where was worked out as it was hit (fielding, cricket.js), so hands and ball meet.
  toField(f) {
    const w = this.bw; this.field = f; if (w.st === 'deliver') { w.lz = DELIVER + CARRY; } w.st = 'field'; w.t = 0; snapshot(this.bowler, this.snap);
    const side = f.p.x > w.lx ? -1 : 1;
    f.from = [w.lx, w.lz]; f.to = f.kind < 0 ? [Math.max(-1.6, Math.min(1.6, w.lx + side * 0.75)), w.lz] : [f.p.x, f.p.z - 0.36]; f.side = side;
    f.far = Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1]); this.shape = null;
  }
  fieldIt(dt, real) {
    const B = this.bowler, w = this.bw, f = this.field, t = this.bt - this.hit.t, left = f.t - t, front = heading(0, 1);
    const u = ease(clamp01((t - 0.08) / Math.max(0.12, f.t - 0.1))), x = f.from[0] + (f.to[0] - f.from[0]) * u, z = f.from[1] + (f.to[1] - f.from[1]) * u;
    const speed = real > 0 ? Math.hypot(x - w.lx, z - w.lz) / real : 0; w.lx = x; w.lz = z;
    const run = f.kind >= 0 && f.far > 1.6 && left > 0.4;
    w.head = turnTo(w.head, run ? heading(f.to[0] - f.from[0], f.to[1] - f.from[1]) : front, real * 11); this.placeBowler(w.head);
    if (run) { B.update(dt, Math.min(6, speed), false); blend(B, this.snap, 1 - clamp01(w.t / 0.15)); this.gaze(B, this.ball.position, real); snapshot(B, this.snap); this.shape = null; w.pose = 0; return; }
    let p;
    if (f.kind < 0) { // out of the way: swaying to one side, an arm up
      const k = Math.sin(Math.PI * clamp01((t - 0.02) / (f.t + 0.7)));
      p = mix(STAND, { ...STAND, hip: [f.side * 0.05, -0.16, -0.05], side: f.side * 0.45, lean: -0.05, lhand: [0.35, 1.45, 0.3], rhand: [-0.35, 1.45, 0.3], lfoot: [0.24, 0.1 + (f.side > 0 ? 0.12 : 0) * k, 0, 0, 0.2], rfoot: [-0.24, 0.1 + (f.side < 0 ? 0.12 : 0) * k, 0, 0, -0.2] }, k);
    } else {
      const to = B.root.worldToLocal(world(f.p.x, f.p.y, f.p.z)), y = f.p.y, low = clamp01((1.1 - y) / 1), hx = to.x * B.leftSign, hz = Math.max(0.25, to.z);
      const k = ease(clamp01(1 - (left - 0.03) / 0.3)), quick = Math.min(0.12, speed * 0.04) * Math.sin(this.t * 24);
      const under = y < 1.25, take = { ...STAND, hip: [0, -0.05 - 0.4 * low, -0.12 * low], lean: 0.1 + 0.45 * low, bend: 0.1 + 0.45 * low,
        lfoot: [0.22, 0.1, 0.1, 0, 0.2], rfoot: [-0.22, 0.1, -0.08, 0.3 * low, -0.2], lknee: [0.4, 0.1, 1], rknee: [-0.4, 0.1, 1],
        lhand: [hx + 0.05, y - (under ? 0.05 : 0.08), hz - 0.07], rhand: [hx - 0.05, y - (under ? 0.05 : 0.08), hz - 0.07],
        lpalm: under ? [0, 0.6, 0.6] : [0, 0, 1], rpalm: under ? [0, 0.6, 0.6] : [0, 0, 1], lalong: under ? [0.1, -0.5, 0.8] : [0.1, 1, 0.1], ralong: under ? [-0.1, -0.5, 0.8] : [-0.1, 1, 0.1], lcurl: 0.25, rcurl: 0.25 };
      p = mix({ ...HOLD, lcurl: 0.2, rcurl: 0.2, hip: [0, -0.08, 0], lfoot: [0.18, 0.1 + Math.max(0, quick), 0, 0, 0.1], rfoot: [-0.18, 0.1 + Math.max(0, -quick), 0, 0, -0.1] }, take, k);
      if (this.caught) { // gathered in, and held up if that is the wicket
        const g = this.bt - this.caught; p = mix({ ...p, lcurl: 0.65, rcurl: 0.65 }, HOLD, ease(clamp01((g - 0.08) / 0.35)));
        if (this.over?.out) p = mix(p, ALOFT, ease(clamp01((g - 0.55) / 0.35)));
        w.pose = 1;
      }
    }
    if (!(this.caught && this.over?.out && this.bt - this.caught > 0.6)) p = watch(B, p, this.ball.position, 0.9);
    if (!this.shape) { this.shape = this.t; w.t = Math.min(w.t, 0.2); }
    applyPose(B, p); blend(B, this.snap, 1 - clamp01((this.t - this.shape) / 0.16));
    if (f.kind < 0 && t > f.t + 0.75) { w.st = 'follow'; w.speed = 0; snapshot(B, this.snap); w.t = 0; }
  }

  // The ball leaves the hand, and the batter reads it: where it will be as it reaches them, and so which shot.
  release() {
    const { ball, name, speed } = bowl(this.handBall()), from = ball.p.clone();
    this.st = 'flight'; this.bt = 0; this.b = ball; this.name = [name, `${Math.round(speed * 3.6)} km/h`].filter(Boolean).join(' '); this.from = { ...ball, p: from, v: ball.v.clone() };
    const at = this.reach('drive'), kind = at.y > 0.66 ? (at.x > 0.2 ? 'cut' : 'pull') : 'drive', rd = this.read = { kind, ...this.reach(kind) };
    this.batter.want = Math.max(-1.3, Math.min(0.15, rd.x - SHOTS[kind].plane)); // step into the line of the ball
    this.emit('bowl', ...from.toArray(), ...ball.v.toArray(), ball.drift, ball.seam, KINDS.indexOf(kind), rd.t, rd.y, rd.x, this.batter.want);
  }
  reach(kind) { return foresee(this.from, GUARD.lz - SHOTS[kind].x) || { t: 0.6, x: 0, y: 0.3 }; } // where that shot would meet the ball

  // ---------------------------------------------------------------- the ball, the bat, the wicket, the net
  physics(real) {
    if (this.caught) return;
    const b = this.b, near = this.sw && !this.hit && Math.abs(b.p.z - GUARD.lz) < 1.6, n = Math.max(1, Math.ceil(real * (near ? 2000 : 600))), h = real / n, before = b.p.clone();
    for (let i = 0; i < n; i++) {
      const t0 = this.bt - real + h * i, t1 = t0 + h, hard = fly(b, h);
      if (hard > 0.7) { if (!b.out) this.g.sfx.thud(Math.min(1, hard / 6) * (this.hit ? 0.4 : 0.8)); if (hard > 2) this.dust.puff(world(b.p.x, b.p.y - R, b.p.z), hard); }
      const f = this.field; if (f && f.kind >= 0 && t1 - this.hit.t >= f.t) { this.take(f); return; }
      const net = netting(b, h);
      if (net === 'left' || net === 'right') { this.nets[net === 'left' ? 0 : 1].press(b.p); if (!this.touched) this.g.sfx.rustle(); }
      if (net) { if (!this.touched && net === 'end') this.g.sfx.rustle(); this.touched ||= net; }
      if (this.over || this.watching) continue;
      if (!this.hit && this.sw) this.batContact(t0, t1);
      if (!this.hit) this.pads();
      if (this.wicket.struck(b.p)) { this.g.sfx.clatter(); this.wicket.fall(b.v, b.p.x); this.emit('bails', ...b.v.clone().clampScalar(-40, 40).toArray()); this.decide({ runs: 0, out: true, how: this.hit && !this.hit.pad ? 'Played on' : 'Bowled' }); b.v.multiplyScalar(0.6); continue; }
      if (this.hit?.pad) { if (t1 - this.hit.t > 0.7) this.decide({ runs: 0, how: 'Hit on the pads' }); continue; }
      if (!this.hit) { if (b.p.z > STUMPS + 0.6 || t1 > 3) this.decide({ runs: 0, how: this.sw ? 'Swing and a miss' : 'Left alone' }); continue; }
      const r = f && f.kind >= 0 ? null : worth(b, net);
      if (r) this.decide({ ...r, metres: r.runs === 6 ? carry(b, this.hit.at) : 0 });
      else if (t1 - this.hit.t > 3.4 || b.v.lengthSq() < 0.09) this.decide({ runs: 0, how: 'It stays in the net' });
    }
    if (this.contact) { const cap = (v, m) => v.clone().clampScalar(-m, m).toArray(); this.emit('hit', this.hit.pad ? 1 : 0, ...b.p.toArray(), ...cap(b.v, 60), ...cap(b.w, 600)); if (this.field) this.emit('field', this.field.kind, this.field.t, ...this.field.p.toArray()); this.contact = false; }
    if (b.out) this.beyond(before);
  }
  // out on the campus it comes off walls, trunks and buildings
  beyond(before) {
    const col = this.g.col, b = this.b; if (!col) return;
    const a = world(before.x, before.y, before.z), p = world(b.p.x, b.p.y, b.p.z);
    if (p.y < 2.6 && col.blocked(p.x, -p.z, R) || p.y > 0.3 && col.cameraClear(a.x, -a.z, a.y, p.x, -p.z, p.y) < 1) { b.p.x = before.x; b.p.z = before.z; b.v.x *= -0.3; b.v.z *= -0.3; b.w.set(0, 0, 0); }
  }
  take(f) { // in the bowler's hands
    this.caught = this.bt; this.b.p.copy(f.p); this.b.v.set(0, 0, 0); this.g.sfx.smack(); this.trail.clear();
    if (!this.watching && !this.over) this.decide(f.kind ? { runs: 0, out: true, how: 'Caught by the bowler' } : { runs: 0, how: 'Stopped by the bowler' });
  }
  // the ball meeting the batter's legs
  pads() {
    const b = this.b; if (Math.abs(b.p.z - GUARD.lz) > 1.3) return;
    const A = this.g.player.char, bw = world(b.p.x, b.p.y, b.p.z), c = new THREE.Vector3();
    for (const s of ['l', 'r']) for (const [i, j] of [['thigh', 'calf'], ['calf', 'foot']]) {
      const d = toSegment(bw, at(A, s + i), at(A, s + j), c); if (d > R + 0.08) continue;
      const n = local(bw).sub(local(c)).normalize(), vn = b.v.dot(n); if (vn >= 0) return;
      b.v.addScaledVector(n, -1.25 * vn).multiplyScalar(0.45); b.p.addScaledVector(n, R + 0.08 - d); b.bounced = true;
      this.g.sfx.pad(); this.hit = { t: this.bt, pad: true, at: b.p.clone() }; this.contact = true; return;
    }
  }
  // Does the blade meet the ball between t0 and t1? The bat's path is known at any moment of the swing.
  batContact(t0, t1) {
    const b = this.b, p = b.p; if (Math.abs(p.z - GUARD.lz) > 1.5) return;
    const now = this.bladeAt(t1), c = new THREE.Vector3();
    toSegment(p, now.a, now.b, c);
    const w = p.clone().sub(c), wn = w.dot(now.n), we = w.dot(now.e), past = w.dot(now.d); // past: beyond the toe or the shoulder of the blade
    if (Math.abs(wn) > R + 0.02 || Math.abs(we) > 0.054 + R * 0.5 || Math.abs(past) > R * 0.7) return;
    const then = this.bladeAt(t0), s = c.distanceTo(now.g); // how far down the blade
    const vb = c.clone().sub(then.g.clone().addScaledVector(then.d, s)).divideScalar(t1 - t0); // the bat's speed there
    const q = strike(b, { n: now.n, e: now.e, along: s, across: we, vb }); if (!q) return;
    this.hit = { t: t1, ...q, at: p.clone(), exit: b.v.clone(), bat: vb.length() }; this.contact = true;
    this.g.sfx.bat(q.sweet * (1 - 0.6 * q.edge));
    const f = fielding(b, this.bw.lx, this.bw.st === 'deliver' ? DELIVER + CARRY : this.bw.lz); if (f) this.toField(f);
  }
  // The blade, in the net's frame, at ball time t: its centre line a..b, face normal n, edge direction e, grip g, down d.
  bladeAt(t) {
    const f = this.swingFrame(tauOf(this.sw, t)), root = this.g.player.char.root, L = this.g.player.char.leftSign;
    const toNet = v => local(root.localToWorld(new THREE.Vector3(v.x * L, v.y, v.z)));
    const o = toNet(new THREE.Vector3()), dirNet = v => toNet(v).sub(o);
    const g = toNet(f.G), d = dirNet(f.d).normalize(), n = dirNet(f.n).normalize();
    return { g, d, n, e: new THREE.Vector3().crossVectors(d, n), a: g.clone().addScaledVector(d, BLADE0), b: g.clone().addScaledVector(d, TOE) };
  }
  // The bat at a moment of the swing (tau, seconds), in the batter's own space: grip G, blade down d, face n.
  swingFrame(tau) {
    const sw = this.sw, k = sample(sw.clip, Math.max(0, Math.min(sw.clip.end, tau)));
    const f = this.batFrame(sw.shot, k.theta, new THREE.Vector3(...sw.Gc).add(new THREE.Vector3(...k.off)), sw.yaw, sw.tilt);
    return sw.from && tau < 0.1 ? lerpFrame(sw.from, f, ease(clamp01(tau / 0.1))) : f; // from wherever the backlift had got to
  }
  // th: the bat's angle in the plane of the swing; yaw: turned to a side; tilt: the face laid back (up, for a flat bat)
  batFrame(shot, th, G0, yaw, tilt = 0) {
    const a = new THREE.Vector3(...shot.a), c = new THREE.Vector3(...shot.c);
    const d = a.clone().multiplyScalar(Math.cos(th)).addScaledVector(c, Math.sin(th));
    const n = a.clone().multiplyScalar(Math.sin(th)).addScaledVector(c, -Math.cos(th));
    if (yaw) { d.applyAxisAngle(Y, yaw); n.applyAxisAngle(Y, yaw); }
    if (tilt) n.applyAxisAngle(d, tilt);
    return { G: G0, d, n };
  }
  // Space: the swing starts now. A swing within a tenth of a second of right (HELP) is helped to meet the ball, but how early
  // or late it was tells: early, the bat is through before the ball, which goes up and to the leg side, off the toe; late, the
  // face is still closed, and it goes down and to the off side, off the splice; and either way nearer an edge (a
  // lofted shot most of all: mistimed, it may miss altogether).
  swingNow() {
    const rd = this.read; if (!rd) return;
    const shot = SHOTS[rd.kind], up = shot.upright, e = this.bt + 0.2 - rd.t, loft = this.lofted;
    const yaw = shot.yaw + Math.max(-0.35, Math.min(0.35, -e * 3.5));
    const lay = (up ? (loft ? 0.42 : -0.08) : loft ? 0.6 : -0.14) - e * 4.5, theta = up ? -lay : 0, tilt = up ? 0 : lay;
    const f = this.batFrame(shot, theta, new THREE.Vector3(), yaw, tilt), across = new THREE.Vector3().crossVectors(f.d, f.n);
    let along = SWEET - e * 1.7 + gauss() * 0.012; if (up) along = Math.max(along, (0.74 - rd.y) / Math.cos(theta)); // the hands get no lower than this: a yorker is dug out with the toe
    along = Math.max(0.24, Math.min(0.7, along)); const edge = (Math.random() - 0.5) * (Math.abs(e) * (loft ? 3.4 : 1.6) + 0.012);
    // where the ball will be, from where the batter will then stand (as far into its line as they could get)
    const Gc = new THREE.Vector3(shot.x, rd.y, rd.x - this.batter.want).addScaledVector(f.d, -along).addScaledVector(across, -edge);
    const lead = Math.abs(e) < HELP ? Math.max(0.09, rd.t - this.bt) : 0.2;
    this.sw = { ...swing(rd.kind, this.bt, lead, yaw, theta, tilt, Gc.toArray()), from: this.shown, e };
    this.emit('swing', this.bt, lead, yaw, theta, ...this.sw.Gc, KINDS.indexOf(rd.kind), tilt);
  }
  // the shot, by where the ball went
  shotName() {
    const v = this.hit.exit; if (!v) return '';
    if (this.hit.edge > 0.5) return v.y > 5 ? 'Top edge' : v.x > 0 ? 'Outside edge' : 'Inside edge';
    const a = Math.atan2(v.x, -v.z) * 180 / Math.PI, off = a > 0, w = Math.abs(a), up = v.y > 6, kind = this.sw?.kind;
    if (w > 118) return off ? 'Late cut' : 'Glance';
    if (kind === 'cut') return w < 30 ? 'Punched straight' : 'Cut';
    if (kind === 'pull') return w < 18 ? 'Smashed straight' : off ? 'Slapped over the off side' : up ? 'Hook' : 'Pull';
    return w < 14 ? (up ? 'Lofted straight' : 'Straight drive') : off ? (up ? 'Lofted over cover' : 'Cover drive') : up ? 'Lofted over the leg side' : w < 40 ? 'On drive' : 'Flick';
  }
  timing() { const e = this.sw?.e ?? 0, m = Math.abs(e); return !this.sw ? '' : m < 0.022 ? 'perfect timing' : m < 0.045 ? 'good timing' : `${m < 0.075 ? 'a little' : 'too'} ${e < 0 ? 'early' : 'late'}`; }
  decide(r) {
    if (this.over) return;
    this.emit('res', r.runs, r.out ? 1 : 0);
    this.over = { out: false, ...r, at: this.bt, hold: r.runs === 6 ? 2.6 : r.runs === 4 || r.out ? 2 : 1.5 }; this.balls.push(r.out ? 0 : r.runs); if (r.out) this.wickets++;
    const [total] = this.score();
    if (!this.watching) {
      const big = r.out ? 'Out!' : r.runs === 6 ? 'Six!' : r.runs === 4 ? 'Four!' : r.runs ? `${r.runs} run${r.runs > 1 ? 's' : ''}` : 'No run';
      const how = [r.how, this.hit && !this.hit.pad && !(r.out && r.how === 'Bowled') ? this.shotName() : '', r.metres ? `${Math.round(r.metres)} m` : '', this.timing()].filter(Boolean).join(' · ');
      this.g.caption(big, `${how}\n${total}/${this.wickets} after ${this.balls.length} · ${this.name}`, 1000 * this.over.hold + 300, r.runs >= 4 ? 'green' : r.out ? 'red' : '');
    }
    if (r.runs >= 4) this.g.sfx.cheer(); else if (r.out) this.g.sfx.ooh();
  }

  // ---------------------------------------------------------------- the batter
  batting(dt, real) {
    const A = this.g.player.char, B = this.batter, ready = this.batFrame(SHOTS.drive, ADDRESS.theta, new THREE.Vector3(...ADDRESS.G), 0);
    B.lx += (B.want - B.lx) * (1 - Math.exp(-real * 9)); // a shuffle into line
    const s = world(B.lx, 0, GUARD.lz); this.place(s.x, -s.z, heading(1, 0));
    A.root.updateMatrixWorld(true);
    const shuffle = Math.abs(B.want - B.lx) > 0.03 ? Math.sin(this.t * 20) * 0.04 : 0, breath = Math.sin(this.t * 1.9) * 0.012;
    let body = { ...STANCE, bend: STANCE.bend + breath, lfoot: [0.2, 0.1 + Math.max(0, shuffle), 0.02, 0, 0.25], rfoot: [-0.19, 0.1 + Math.max(0, -shuffle), 0, 0, 0.1] }, frame;
    // the backlift starts as the bowler's arm comes over, and goes to where the shot will start from
    const up = !this.over && (this.st === 'flight' || this.st === 'deliver' && this.bw.t > 0.2); this.lift = clamp01(this.lift + (up ? real / 0.32 : -real / 0.5));
    const rd = this.read, shot = SHOTS[rd?.kind || 'drive'], [, th0, off0] = shot.swing[0];
    const G0 = new THREE.Vector3(shot.x + off0[0], Math.max(0.75, Math.min(1.5, (rd?.y ?? 0.3) + (shot.upright ? SWEET : 0.1) + off0[1])), shot.plane + off0[2]); this.liftG = this.liftG ? this.liftG.lerp(G0, 1 - Math.exp(-real * 14)) : G0;
    const since = this.over ? this.bt - this.over.at : 0;
    if (this.sw && this.st === 'flight') { // swinging, then holding the finish, then back to the crease
      const tau = tauOf(this.sw, this.bt); body = mix(body, sample(this.sw.shot.body, Math.min(tau, this.sw.shot.body.end)), 1 - (1 - ease(this.lift)) * (1 - clamp01(tau / 0.1))); frame = this.swingFrame(tau);
      const u = this.over ? ease(clamp01((since - this.over.hold + 0.8) / 0.7)) : 0; if (u) { body = mix(body, STANCE, u); frame = lerpFrame(frame, ready, u); }
      if (tau > 0.3) this.lift = 0;
    } else {
      const u = ease(this.lift); body = mix(body, LIFTED, u); frame = ready;
      if (u) frame = lerpFrame(ready, this.batFrame(shot, th0, this.liftG.clone(), 0), u);
      else if (this.bw.st === 'run') { const k = Math.max(0, Math.sin(this.t * 6.5)) ** 2; frame = this.batFrame(SHOTS.drive, ADDRESS.theta + 0.22 * k, new THREE.Vector3(...ADDRESS.G).add(new THREE.Vector3(-0.02 * k, 0.03 * k, 0)), 0); } // tapping the bat
    }
    this.shown = frame;
    // the eyes: on the bowler, then on the ball; down, if that was the wicket
    const eyes = this.st === 'flight' ? this.ball.position : at(this.bowler, 'head');
    body = watch(A, body, eyes, 0.92); if (this.over?.out && since > 0.5) body.head = mix({ head: body.head }, { head: [0.6, 0.1, 0] }, ease(clamp01((since - 0.5) / 0.5))).head;
    // hands on the handle: the top (left) hand above the bottom one
    const top = frame.G.clone().addScaledVector(frame.d, -0.07), low = frame.G.clone().addScaledVector(frame.d, 0.06), back = frame.n.clone().multiplyScalar(-0.025);
    const e = new THREE.Vector3().crossVectors(frame.d, frame.n);
    body = { ...body, lhand: top.add(back).toArray(), rhand: low.add(back).toArray(), lpalm: frame.n.clone().negate().toArray(), rpalm: frame.n.toArray(), lalong: e.toArray(), ralong: e.toArray() };
    applyPose(A, body);
    // the bat, in the batter's own space: in the hands, where an arm is too short for the swing as planned
    const L = A.leftSign, slip = new THREE.Vector3();
    for (const s of ['l', 'r']) { const w = A.root.worldToLocal(at(A, s + 'hand')), h = body[s + 'hand']; slip.add(w.sub(_p.set(h[0] * L, h[1], h[2])).multiplyScalar(0.5)); }
    const d = frame.d.clone(), n = frame.n.clone(); d.x *= L; n.x *= L;
    const y = d.clone().negate(), x = new THREE.Vector3().crossVectors(y, n);
    this.bat.position.set(frame.G.x * L, frame.G.y, frame.G.z).add(slip); this.bat.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, n));
    for (const w of this.kit) w.update();
  }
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
  // through the end net, which is left out meanwhile (fade). After a shot it turns to the ball, and goes with it, closer,
  // once it has left the net, so that you see where your runs came from.
  view(dt) {
    const pos = world(CAM.lx, CAM.h, CAM.lz), look = world(0.05, 0.45, -3); let fov = 56, k = 3;
    if (this.hit && !this.hit.pad && this.st === 'flight') {
      const ahead = this.b.p.z < CAM.lz - 5; // not round to a ball behind the camera
      if (this.caught) { look.lerp(this.ball.position, 0.8); fov = 34; }
      else if (this.b.out && ahead) { if (this.over?.runs === 6) world(this.b.p.x * 0.1, 5.2, 4.5, pos); look.copy(this.ball.position); fov = 46; k = 7; } // up over the nets, after a six
      else if (ahead) look.lerp(this.ball.position, 0.35);
    }
    this.camera(dt, pos, look, fov, k);
  }
  finish() {
    const [total] = this.score(), best = this.s.best('nets', total);
    this.g.caption(`${total}/${this.wickets} from the over`, best ? 'A new best' : `Best: ${settings.bests.nets}`, 3500); this.quit();
  }
}

Nets.SHOTS = SHOTS; Nets.BALLS = BALLS; // for trying the shots by hand from the console (EYT.games.sports.nets.constructor.SHOTS)

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const kindOf = i => KINDS[i] || 'drive'; // as sent to those watching
const palmOf = (A, side) => at(A, side + 'hand').lerp(at(A, side + 'finger2'), 0.7);
const turnTo = (a, b, step) => { const d = Math.atan2(Math.sin(b - (a ?? b)), Math.cos(b - (a ?? b))); return (a ?? b) + Math.max(-step, Math.min(step, d)); };
// A swing of the bat from ball time t0, to meet the ball `lead` seconds later: yaw and tilt (which way the face looks), theta
// (the bat's angle where it meets the ball) and Gc (where the grip is then, in the batter's own space).
function swing(kind, t0, lead, yaw, theta, tilt, Gc) {
  const shot = SHOTS[kind], keys = shot.swing.map(([t, th, off]) => ({ t, theta: t === 0.2 ? theta : th + (t > 0.2 ? theta : theta * t / 0.2), off }));
  return { t0, lead, yaw, tilt, shot, kind, clip: clip(keys, {}), Gc };
}
// How far into the swing they are at ball time t. Only the first part of it is slowed or hurried to fit: the bat always
// comes through the ball at its full speed.
const LAST = 0.07;
const tauOf = (sw, t) => { const s = t - sw.t0, first = Math.max(0.01, sw.lead - LAST); return s < first ? (0.2 - LAST) * s / first : 0.2 + s - sw.lead; };

// ---------------------------------------------------------------- things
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
// Three stumps and two bails at the batter's end, and the creases. When it is hit, the bails fly, the stump the ball met is
// torn out and goes over backwards (head over heels, if it was quick), and the others are knocked back.
function makeWicket(useSun) {
  const wood = new THREE.MeshStandardMaterial({ color: 0xead9b5, roughness: 0.6 }), paint = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.9 }); useSun(wood); useSun(paint);
  const group = inFrame(new THREE.Group()), stumps = [], bails = [];
  const line = (w, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.008, d), paint); m.position.set(x, y, z); m.receiveShadow = true; group.add(m); };
  line(1.86, 0.05, 0, 0.053, STUMPS - 1.22); // the popping crease, on the cement
  for (const x of [-0.114, 0, 0.114]) {
    const pivot = new THREE.Group(); pivot.position.set(x, 0, STUMPS); // leaning back = towards +z
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.0175, 0.0175, STUMP_H, 10), wood); m.position.y = STUMP_H / 2; m.castShadow = true; pivot.add(m); group.add(pivot);
    stumps.push({ pivot, x, lean: 0, want: 0, out: null });
  }
  for (const x of [-0.057, 0.057]) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.11, 8).rotateZ(Math.PI / 2), wood); m.castShadow = true; group.add(m);
    bails.push({ m, x, v: new THREE.Vector3(), w: new THREE.Vector3(), flying: false });
  }
  const W = {
    group, down: false,
    reset() {
      W.down = false;
      for (const s of stumps) { s.lean = s.want = 0; s.out = null; s.pivot.rotation.set(0, 0, 0); s.pivot.position.set(s.x, 0, STUMPS); }
      for (const b of bails) { b.flying = false; b.m.position.set(b.x, STUMP_H + 0.012, STUMPS); b.m.rotation.set(0, 0, 0); }
    },
    struck: p => !W.down && Math.abs(p.z - STUMPS) < R + 0.0175 && Math.abs(p.x) < 0.114 + 0.0175 + R && p.y < STUMP_H + 0.02 + R,
    fall(v, x) {
      W.down = true; const back = v.z >= 0 ? 1 : -1, hard = Math.min(1, Math.abs(v.z) / 24), met = stumps.reduce((a, s) => (Math.abs(s.x - x) < Math.abs(a.x - x) ? s : a));
      for (const s of stumps) s.want = back * (0.08 + rand(0.1, 0.35) * hard);
      if (hard > 0.3) met.out = { t: 0, T: 0.45 + 0.25 * hard, turn: back * (Math.PI / 2 + (hard > 0.8 ? Math.PI * 2 : 0)), far: back * (0.1 + 0.28 * hard), side: rand(-0.25, 0.25) }; // never as far as the end net
      for (const b of bails) { b.flying = true; b.v.set(rand(-1.5, 1.5) + v.x * 0.15, rand(2.5, 4.5) * (0.5 + 0.5 * hard), back * (Math.max(0.6, Math.abs(v.z) * 0.12) + rand(0, 1))); b.w.set(rand(-20, 20), rand(-20, 20), rand(-20, 20)); }
    },
    update(dt) {
      for (const s of stumps) {
        const o = s.out;
        if (o) { // out of the ground: turning over as it goes, and flat when it lands
          o.t = Math.min(o.T, o.t + dt); const u = o.t / o.T, a = o.turn * (1 - (1 - u) ** 1.4);
          s.pivot.rotation.set(a, o.side * u, 0); s.pivot.position.set(s.x + o.side * u, 0.02 * u + Math.max(0, -Math.cos(a)) * STUMP_H + 1.5 * u * (1 - u) * Math.abs(o.turn) / 6, STUMPS + o.far * u);
        } else { s.lean += (s.want - s.lean) * (1 - Math.exp(-dt * 16)); s.pivot.rotation.x = s.lean; }
      }
      for (const b of bails) {
        if (!b.flying) continue; const p = b.m.position;
        b.v.y -= G * dt; p.addScaledVector(b.v, dt); b.m.rotation.x += b.w.x * dt; b.m.rotation.y += b.w.y * dt; b.m.rotation.z += b.w.z * dt;
        if (p.y < 0.01) { p.y = 0.01; b.v.y *= -0.3; b.v.x *= 0.6; b.v.z *= 0.6; b.w.multiplyScalar(0.6); if (b.v.lengthSq() < 0.05) { b.flying = false; b.m.rotation.set(0, b.m.rotation.y, 0); } }
        if (p.z > CAGE.end - 0.03) { p.z = CAGE.end - 0.03; b.v.z = 0; }
      }
    },
  };
  W.reset();
  return W;
}
// A side net that gives: a grid of points, held along its edges, that the ball pushes out and that swings back and settles.
// Drawn in place of the campus's own, which is flat (src/sports.js), with the same wire at the same places.
class SideNet {
  constructor(side) {
    const n = this.n = 56, m = this.m = 12, g = new THREE.PlaneGeometry(NET.L, NET.H - 0.02, n, m), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), p.getY(i)); // in metres, as metricUV (src/kit.js)
    this.side = side; this.q = new Float32Array(p.count); this.v = new Float32Array(p.count); this.awake = 0;
    g.rotateY(-Math.PI / 2).translate(side * NET.W / 2, (NET.H + 0.02) / 2, 0); // now facing across, its x along the net
    this.x0 = side * NET.W / 2; this.mesh = inFrame(new THREE.Mesh(g, M.chain)); this.mesh.receiveShadow = true; this.mesh.userData.noAO = true; this.mesh.frustumCulled = false;
  }
  press(p) { this.at = p.clone(); this.awake = 2.2; }
  update(dt) {
    if (this.awake <= 0) return; this.awake -= dt;
    const pos = this.mesh.geometry.attributes.position, { q, v, n, m } = this, w = n + 1, at = this.at, steps = Math.max(1, Math.ceil(dt * 240)), h = dt / steps;
    const depth = at ? Math.max(0, Math.abs(at.x) - NET.W / 2 + R) : 0;
    for (let s = 0; s < steps; s++) for (let j = 1; j < m; j++) for (let i = 1; i < n; i++) {
      const k = j * w + i, pull = (q[k - 1] + q[k + 1] + q[k - w] + q[k + w]) / 4 - q[k];
      v[k] += (pull * 1500 - q[k] * 30 - v[k] * 4.5) * h; q[k] += v[k] * h;
    }
    const still = this.awake <= 0;
    for (let k = 0; k < q.length; k++) {
      if (still) q[k] = v[k] = 0;
      else if (depth > 0) { // the net is wherever the ball has pushed it
        const j = Math.floor(k / w), i = k % w; if (j && j < m && i && i < n) { const d2 = (pos.getZ(k) - at.z) ** 2 + (pos.getY(k) - at.y) ** 2, to = depth * Math.exp(-d2 / 0.18); if (to > q[k]) { q[k] = to; v[k] = Math.max(0, v[k]); } }
      }
      pos.setX(k, this.x0 + this.side * q[k]);
    }
    this.at = null; pos.needsUpdate = true; this.mesh.geometry.computeVertexNormals();
  }
}
// The last moments of the ball's flight, as beads getting smaller: it is quick, and easy to lose.
class Trail {
  constructor() { this.n = 16; this.pts = []; this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff2e2, transparent: true, opacity: 0.3, depthWrite: false }), this.n); Object.assign(this.mesh, { count: 0, frustumCulled: false }); this.mesh.userData.noAO = true; }
  clear() { this.pts.length = 0; this.mesh.count = 0; }
  update(p, on, scale) {
    if (on) { const a = this.pts[0], gap = a ? a.distanceTo(p) : 0; if (gap > 6) this.pts.length = 0; this.pts.unshift(p.clone()); } else this.pts.pop();
    if (this.pts.length > 9) this.pts.length = 9;
    let k = 0; for (let i = 0; i + 1 < this.pts.length && k < this.n; i++) for (const u of [0.5, 1]) { const s = scale * (1 - (i + u) / 9) * 0.95; _m.makeScale(s, s, s).setPosition(_p.lerpVectors(this.pts[i], this.pts[i + 1], u)); this.mesh.setMatrixAt(k++, _m); }
    this.mesh.count = k; this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.dispose(); }
}
// A puff of dust where the ball lands.
class Dust {
  constructor() { this.bits = []; this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 7, 5), new THREE.MeshBasicMaterial({ color: 0xcfc4ae, transparent: true, opacity: 0.22, depthWrite: false }), 24); Object.assign(this.mesh, { count: 0, frustumCulled: false }); this.mesh.userData.noAO = true; }
  puff(at, hard) { for (let i = 0; i < 6; i++) { const a = Math.random() * 6.3, s = rand(0.2, 0.7) * Math.min(1.4, hard / 5); this.bits.push({ p: at.clone(), v: new THREE.Vector3(Math.cos(a) * s, rand(0.2, 0.6), Math.sin(a) * s), t: 0 }); } if (this.bits.length > 24) this.bits.splice(0, this.bits.length - 24); }
  update(dt) {
    if (!this.bits.length && !this.mesh.count) return;
    this.bits = this.bits.filter(b => (b.t += dt) < 0.45); this.bits.forEach((b, i) => { b.v.multiplyScalar(Math.exp(-dt * 4)); b.p.addScaledVector(b.v, dt); const s = 0.055 * Math.sin(Math.PI * (0.15 + 0.85 * b.t / 0.45)); this.mesh.setMatrixAt(i, _m.makeScale(s, s, s).setPosition(b.p)); });
    this.mesh.count = this.bits.length; this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.dispose(); }
}
const _m = new THREE.Matrix4(), _p = new THREE.Vector3();
