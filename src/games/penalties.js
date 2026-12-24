// Penalties at the north goal of the central field, alone: five kicks against a keeper.
// As in football games: aim with the mouse (the ring on the goal), hold Space for power and let go, and the student runs
// up and strikes the ball. Nothing else is in your hands: how the ball spins comes from how it is struck (side-footed and
// curling when placed across the body, driven with the laces when hit hard), and it flies with gravity, air drag and the
// push of that spin, hits posts and bar, and is caught by the net. Hit it too hard and it may fly high or wide.
// The keeper reads the kick after a human reaction time, or guesses a side early as keepers do, and dives with the whole
// body; a save is the ball meeting the keeper's hands, arms or body, as they move.
//
// Positions are worked out in the goal's own frame: lat across the goal (+ to the kicker's right), h up, dep out from
// the goal line into the field.
import * as THREE from 'three';
import { settings } from '../settings.js';
import { Solo, v3, G, ease, clamp01, rand, gauss, football, spinBall } from './solo.js';
import { STAND, applyPose, clip, sample, mix, mirror, snapshot, blend, at, palm, toSegment, Worn } from './moves.js';

const PITCH = { x: 183.92, y: -35.89, rot: 1.6249, w: 96 };   // data/campus.json pitch (src/sports.js builds the goals)
const ux = Math.cos(PITCH.rot), uy = Math.sin(PITCH.rot);
const GOAL = { x: PITCH.x + ux * PITCH.w / 2, y: PITCH.y + uy * PITCH.w / 2 };
const OUT = { x: -ux, y: -uy }, SIDE = { x: uy, y: -ux };          // into the field; along the line, to the kicker's right
export const SPOT = { x: GOAL.x + OUT.x * 11, y: GOAL.y + OUT.y * 11 };
// What the game takes up: the goal, the box in front of it, the run-up and the camera's place behind the kicker.
// While you take your penalties, nobody else is drawn here (src/games/sports.js).
export const penaltyArea = (x, y) => { const dx = x - GOAL.x, dy = y - GOAL.y, lat = dx * SIDE.x + dy * SIDE.y, dep = dx * OUT.x + dy * OUT.y; return Math.abs(lat) < 7.5 && dep > -3 && dep < 19.5; };
const HALF = 7.32 / 2, BAR = 2.44, POST = 0.06, DEPTH = 2.1, ROOF = DEPTH * 0.45, R = 0.11;
const DRAG = 0.0125; // air drag: 0.5 x air density x drag coefficient x area / mass of a football
const heading = (dlat, ddep) => { const x = SIDE.x * dlat + OUT.x * ddep, y = SIDE.y * dlat + OUT.y * ddep; return Math.atan2(x, -y); };
const world = (lat, h, dep, out = new THREE.Vector3()) => out.set(GOAL.x + SIDE.x * lat + OUT.x * dep, h, -(GOAL.y + SIDE.y * lat + OUT.y * dep));
const local = (w, out = new THREE.Vector3()) => { const dx = w.x - GOAL.x, dy = -w.z - GOAL.y; return out.set(dx * SIDE.x + dy * SIDE.y, w.y, dx * OUT.x + dy * OUT.y); };
const dirLocal = (w, out = new THREE.Vector3()) => out.set(w.x * SIDE.x - w.z * SIDE.y, w.y, w.x * OUT.x - w.z * OUT.y);

// where the kick is struck from (the student's feet), and where the run-up starts: back and to the left, as a right-footer
const KICK = { lat: -0.14, dep: 11.12 }, START = { lat: -1.75, dep: 14.7 };

// ---------------------------------------------------------------- the kicker's moves
const KICKING = clip([
  { t: 0.00, hip: [0.02, -0.05, -0.05], lean: 0.18, bend: 0.06, turn: 0.15, roll: 0.05, head: [0.25, 0, 0],
    lfoot: [0.14, 0.22, -0.05, -0.35, 0], rfoot: [-0.08, 0.14, -0.5, 0.9, 0], lknee: [0.1, 0.2, 1], rknee: [-0.05, -0.2, 1],
    lhand: [0.32, 1.0, -0.2], rhand: [-0.28, 1.0, 0.22] },
  { t: 0.12, hip: [0.04, -0.09, 0.05], lean: 0.05, turn: 0.25, roll: 0.14, twist: -0.1, head: [0.45, 0.1, 0],
    lfoot: [0.12, 0.1, 0.1, -0.25, 0.1], rfoot: [-0.1, 0.4, -0.48, 1.25, -0.2], rknee: [-0.05, -0.5, 1],
    lhand: [0.55, 1.22, 0.12], rhand: [-0.32, 0.95, -0.28] },
  { t: 0.24, hip: [0.03, -0.07, 0.12], lean: 0.12, turn: 0.05, roll: 0.2, twist: -0.25, head: [0.55, 0, 0], // the strike
    lfoot: [0.12, 0.1, 0.1, 0, 0.1], rfoot: [-0.13, 0.17, 0.02, 1.1, 0.35], rknee: [-0.1, 0.3, 1],
    lhand: [0.62, 1.3, 0.25], rhand: [-0.25, 0.95, -0.2] },
  { t: 0.4, hip: [0, 0, 0.2], lean: -0.15, turn: -0.1, roll: 0.12, twist: -0.35, head: [0.3, 0, 0],
    lfoot: [0.12, 0.12, 0.1, 0.45, 0.1], rfoot: [0, 0.6, 0.86, 0.75, 0.2], rknee: [-0.05, 0.8, 0.6],
    lhand: [0.55, 1.2, 0.35], rhand: [-0.35, 1.05, -0.15] },
  { t: 0.62, hip: [0, -0.05, 0.42], lean: 0.05, turn: 0, roll: 0, twist: -0.1, head: [0.15, 0, 0],
    lfoot: [0.12, 0.18, 0.05, 0.9, 0], rfoot: [-0.1, 0.1, 0.62, 0, 0], rknee: [-0.08, 0.15, 1],
    lhand: [0.35, 0.95, 0.2], rhand: [-0.3, 0.95, 0.15] },
  { t: 0.9, hip: [0, -0.01, 0.5], lean: 0, roll: 0, twist: 0, head: [0, 0, 0],
    lfoot: [0.12, 0.1, 0.45, 0, 0], rfoot: [-0.12, 0.1, 0.55, 0, 0], lhand: [0.25, 0.87, 0.5], rhand: [-0.25, 0.87, 0.55] },
]);
const STRIKE = 0.24, FORWARD = 0.5; // when in the clip the foot meets the ball; how far the body has come at its end
const SET = { ...STAND, hip: [0, -0.03, 0], lean: 0.1, bend: 0.08, head: [0.05, 0, 0], lfoot: [0.13, 0.1, 0.06, 0, 0.1], rfoot: [-0.13, 0.1, -0.12, 0, -0.1] };
const CHEER = { ...STAND, lean: -0.12, head: [-0.35, 0, 0], lhand: [0.32, 1.98, 0.12], rhand: [-0.32, 1.98, 0.12], lelbow: [1, 0, -0.3], relbow: [-1, 0, -0.3], lcurl: 0.95, rcurl: 0.95, lpalm: [0, 0, 1], rpalm: [0, 0, 1], lalong: [0, 1, 0], ralong: [0, 1, 0] };
const DESPAIR = { ...STAND, bend: 0.18, head: [0.35, 0, 0], lhand: [0.11, 1.72, 0.04], rhand: [-0.11, 1.72, 0.04], lelbow: [1, 0.3, 0.3], relbow: [-1, 0.3, 0.3], lpalm: [-0.3, -1, 0], rpalm: [0.3, -1, 0], lalong: [-1, 0.1, 0.2], ralong: [1, 0.1, 0.2], lcurl: 0.2, rcurl: 0.2 };

// ---------------------------------------------------------------- the keeper's moves (diving to its own left; mirror() for the right)
const READY = { ...STAND, hip: [0, -0.15, 0.02], lean: 0.32, bend: 0.22, head: [-0.5, 0, 0],
  lfoot: [0.3, 0.1, 0.06, 0, 0.15], rfoot: [-0.3, 0.1, 0.06, 0, -0.15], lknee: [0.5, 0.1, 1], rknee: [-0.5, 0.1, 1],
  lhand: [0.4, 0.98, 0.42], rhand: [-0.4, 0.98, 0.42], lelbow: [0.7, -0.6, -0.2], relbow: [-0.7, -0.6, -0.2],
  lpalm: [0, 0.1, 1], rpalm: [0, 0.1, 1], lalong: [0.25, 0.85, 0.3], ralong: [-0.25, 0.85, 0.3], lcurl: 0.15, rcurl: 0.15 };
const LOAD = { ...READY, hip: [0.08, -0.24, 0], side: 0.15, lean: 0.38, lfoot: [0.45, 0.1, 0.05, 0, 0.3], rfoot: [-0.25, 0.1, 0.05, 0.35, 0], lhand: [0.55, 1.05, 0.35], rhand: [-0.05, 1.0, 0.42] };
const FLY = { ...READY, hip: [0, 0, 0], lean: 0.1, bend: 0.05, side: 0.25, roll: 0.05, twist: 0.1, head: [-0.1, 0.25, 0.35],
  lfoot: [0.18, 0.32, 0.12, -0.1, 0], rfoot: [-0.22, 0.12, -0.08, 0.6, 0], lknee: [0.4, 0.2, 1], rknee: [-0.2, 0, 1],
  lhand: [0.38, 1.9, 0.3], rhand: [0.12, 1.95, 0.28], lelbow: [0.6, 0, -0.6], relbow: [-0.2, 0.2, -1],
  lpalm: [0.1, 0, 1], rpalm: [0.1, 0, 1], lalong: [0.4, 1, 0], ralong: [0.3, 1, 0], lcurl: 0.1, rcurl: 0.1 };
const LIE = { ...FLY, side: 0.1, lfoot: [0.16, 0.24, 0.12, 0, 0], rfoot: [-0.18, 0.12, 0.02, 0.3, 0], lhand: [0.3, 1.82, 0.35], rhand: [0.05, 1.8, 0.38], head: [0, 0.3, 0.2], lcurl: 0.4, rcurl: 0.4 };
const UP = { ...READY, hip: [0, 0.05, 0], lean: 0.05, bend: 0, head: [-0.6, 0, 0], lfoot: [0.16, 0.18, 0.02, 0.5, 0], rfoot: [-0.16, 0.18, 0.02, 0.5, 0], lhand: [0.25, 2.0, 0.3], rhand: [-0.25, 2.0, 0.3], lalong: [0, 1, 0.2], ralong: [0, 1, 0.2] };
const PELVIS = 0.874; // the keeper's hips at rest: the keeper turns and flies about them
const SHUFFLE = t => ({ lfoot: [0.3, 0.1 + Math.max(0, Math.sin(t * 9)) * 0.05, 0.06, 0, 0.15], rfoot: [-0.3, 0.1 + Math.max(0, -Math.sin(t * 9)) * 0.05, 0.06, 0, -0.15] });

export class Penalties extends Solo {
  key = 'penalties';
  begin() {
    const g = this.g;
    this.kicks = []; this.aim = new THREE.Vector2(0, 1.2); this.charge = 0; this.holding = false;
    this.ball = football(g.useSun); g.scene.add(this.ball);
    this.keeper = g.character.spawn(g.others?.shirt(2) || null); this.pivot = new THREE.Group(); this.pivot.rotation.order = 'YXZ';
    this.pivot.add(this.keeper.root); this.keeper.root.position.y = -PELVIS; g.scene.add(this.pivot);
    this.keeper.model.traverse(o => { if (o.isMesh) { for (const m of [].concat(o.material)) g.useSun(m); } });
    // the keeper's gloves, worn on the hands
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0xf2f25a, roughness: 0.6 }); g.useSun(gloveMat);
    this.gloves = ['l', 'r'].map(side => {
      const k = this.keeper, h = k.bones[side + 'hand'].wp, f = k.bones[side + 'finger2'].wp, mid = h.clone().lerp(f, 0.5);
      const geo = new THREE.SphereGeometry(1, 14, 10).scale(0.06, 0.06, 0.06); geo.scale(1.15, 1.5, 0.75);
      const along = f.clone().sub(h).normalize(); geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along)); geo.translate(mid.x, mid.y, mid.z);
      const m = new THREE.Mesh(geo, gloveMat); m.castShadow = true; g.scene.add(m); return new Worn(k, side + 'hand', m);
    });
    this.snap = snapshot(g.player.char);
    if (this.watching) { this.setUp(); return; }
    this.reticle = new THREE.Mesh(new THREE.RingGeometry(0.17, 0.23, 32), new THREE.MeshBasicMaterial({ color: 0xff3b6b, depthTest: false, transparent: true, opacity: 0.9, toneMapped: false }));
    this.reticle.renderOrder = 10; g.scene.add(this.reticle);
    this.meter = document.createElement('div'); this.meter.className = 'meter'; this.meter.innerHTML = '<i></i>'; document.getElementById('hud').appendChild(this.meter);
    g.caption('Penalties', 'Mouse aims · hold Space for power and let go · Q leaves', 4500);
    this.setUp();
  }
  end() {
    const g = this.g;
    const mine = [this.ball, this.reticle, ...this.gloves.map(w => w.mesh)].filter(Boolean);
    g.scene.remove(this.pivot, ...mine); this.keeper.dispose(); this.meter?.remove();
    for (const o of mine) { o.geometry.dispose(); o.material.map?.dispose(); o.material.dispose(); }
  }
  // a new kick: the student at the start of the run-up, the ball on the spot, the keeper on the line
  setUp() {
    this.st = 'aim'; this.t = 0; this.charge = 0; this.holding = false;
    this.p = new THREE.Vector3(0, R, 11); this.v = new THREE.Vector3(); this.spin = { side: 0, top: 0 }; this.ball.visible = true;
    this.k = { lat: 0, dep: 0.3, y: PELVIS - 0.15, roll: 0, plan: null, t: 0, vel: new THREE.Vector3(), pose: READY, caught: false };
    this.touched = false; this.wood = false; this.netHit = false; this.result = null; this.react = null;
    this.shot = null; this.contact = 0;
    this.g.sfx.whistle?.(); this.emit('set', ...this.score());
  }
  score() { return [this.kicks.filter(Boolean).length, this.kicks.length]; }
  setScore([goals, n]) { this.kicks = Array.from({ length: Math.max(0, Math.min(5, n | 0)) }, (_, i) => i < goals); }
  // what the player's game says happened (src/games/watch.js)
  hear(ev, d) {
    if (ev === 'set') { this.setScore(d); this.setUp(); }
    else if (ev === 'hold') this.holding = true;
    else if (ev === 'run') { this.shot = readShot(d); this.power = this.shot.power; this.holding = false; this.st = 'run'; this.t = 0; }
    else if (ev === 'go') { if (!this.shot || this.st !== 'run' && this.st !== 'kick') return; if (this.st === 'run') snapshot(this.g.player.char, this.snap); this.kt = STRIKE; this.launch(); }
    else if (this.st !== 'flight' && this.st !== 'result') return; // came in half way through this kick
    else if (ev === 'ball') { this.p.set(d[1], Math.max(R, d[2]), d[3]); this.v.set(d[4], d[5], d[6]); this.spin = { side: d[7], top: d[8] }; if (d[0] === 1) this.g.sfx.clang(); else this.g.sfx.smack(); }
    else if (ev === 'res') { this.k.caught = !!d[1]; this.touched = !!d[2]; if (d[1]) this.g.sfx.smack(); this.decide(RESULTS[d[0]] || 'wide'); }
  }
  input(e) {
    if (e.type === 'keydown' && e.code === 'KeyQ') return this.quit();
    if (e.type === 'mousemove' && this.st === 'aim' && (document.pointerLockElement || e.buttons)) {
      this.aim.x = Math.max(-HALF - 1, Math.min(HALF + 1, this.aim.x + e.movementX * 0.006));
      this.aim.y = Math.max(0.15, Math.min(BAR + 1, this.aim.y - e.movementY * 0.005));
    }
    const press = (e.type === 'keydown' && e.code === 'Space' && !e.repeat) || e.type === 'mousedown', release = (e.type === 'keyup' && e.code === 'Space') || e.type === 'mouseup';
    if (press && this.st === 'aim' && this.t > 0.6) { this.holding = true; this.charge = 0; this.emit('hold'); }
    if (release && this.holding) { this.holding = false; this.st = 'run'; this.t = 0; this.power = this.charge; this.shot = this.decideShot(); this.emit('run', ...writeShot(this.shot)); }
  }

  // ---------------------------------------------------------------- every frame
  update(dt, real) {
    const g = this.g, P = g.player, C = P.char;
    this.t += real; this.tell(real);
    if (this.st === 'aim') {
      if (this.holding) this.charge = Math.min(1, this.charge + real * 0.85);
      const s = world(START.lat, 0, START.dep); this.place(s.x, -s.z, heading(KICK.lat - START.lat + 0.6, KICK.dep - START.dep));
      C.update(dt, 0, false); applyPose(C, mix(STAND, SET, this.holding ? 1 : 0.4));
      g.prompt(`Kick ${this.kicks.length + 1} of 5 · ${this.holding ? `power ${Math.round(this.charge * 100)}%` : '<kbd>Space</kbd>hold and let go'}`);
    } else { g.prompt(''); if (this.st === 'run') this.runUp(dt, real); } // the run-up may end in the strike, this same frame
    if (this.st === 'kick' || this.st === 'flight' || this.st === 'result') this.strike(dt, real);
    if (this.meter) {
    this.meter.firstChild.style.width = `${Math.round((this.st === 'aim' ? this.charge : this.power || 0) * 100)}%`; this.meter.classList.toggle('hot', this.charge > 0.85);
    this.meter.style.opacity = this.st === 'aim' || this.st === 'run' ? 1 : 0;
    }
    if (this.st === 'flight' || this.st === 'result') this.physics(real);
    this.keeperMoves(dt, real);
    if (this.k.caught) { const a = palm(this.keeper, 'l'), b = palm(this.keeper, 'r'); local(a.lerp(b, 0.5), this.p); this.v.set(0, 0, 0); }
    world(this.p.x, this.p.y, this.p.z, this.ball.position);
    if (this.watching) return;
    // the aim ring on the goal
    world(this.aim.x, this.aim.y, 0, this.reticle.position); this.reticle.lookAt(g.camera.position); this.reticle.visible = this.st === 'aim';
    this.view(dt);
    this.frame(dt);
    if (this.st === 'result' && this.t > 2.8) { if (this.kicks.length >= 5) this.finish(); else this.setUp(); }
  }
  // Three or four running strides from the start to the ball, speeding up, turning to face the goal at the end.
  runUp(dt, real) {
    const C = this.g.player.char, dl = KICK.lat - START.lat, dd = KICK.dep - START.dep, len = Math.hypot(dl, dd);
    this.ran = this.st === 'run' && this.t <= real ? 0 : this.ran;
    const speed = Math.min(3.9, 1.2 + this.t * 5.5); this.ran = Math.min(len, this.ran + speed * real);
    const k = this.ran / len, lat = START.lat + dl * k, dep = START.dep + dd * k, s = world(lat, 0, dep);
    const toBall = heading(dl, dd), toGoal = heading(0, -1), turn = ease(clamp01((k - 0.75) / 0.25)) * 0.6;
    this.place(s.x, -s.z, toBall + Math.atan2(Math.sin(toGoal - toBall), Math.cos(toGoal - toBall)) * turn, speed);
    C.update(dt, speed, false);
    if (k >= 1) { snapshot(C, this.snap); this.st = 'kick'; this.t = 0; this.kt = 0; }
  }
  // The strike and what follows it, all from one place on the ground.
  strike(dt, real) {
    const C = this.g.player.char, s = world(KICK.lat, 0, KICK.dep);
    this.kt += real; // time in the kicking clip, which goes on while the ball flies
    if (this.watching && this.st === 'kick') this.kt = Math.min(this.kt, STRIKE); // the ball goes when it went for the player
    if (this.kt < KICKING.end) {
      this.place(s.x, -s.z, heading(0, -1));
      applyPose(C, sample(KICKING, this.kt));
      blend(C, this.snap, 1 - clamp01(this.kt / 0.14)); // out of the running stride
      if (this.st === 'kick' && this.kt >= STRIKE && !this.watching) this.launch();
      return;
    }
    // after: a step on, and a reaction once the kick is decided
    const f = world(KICK.lat, 0, KICK.dep - FORWARD); this.place(f.x, -f.z, heading(0, -1));
    const end = { ...sample(KICKING, KICKING.end), hip: [0, -0.01, 0], lfoot: [0.12, 0.1, -0.05, 0, 0], rfoot: [-0.12, 0.1, 0.05, 0, 0], lhand: [0.25, 0.87, 0], rhand: [-0.25, 0.87, 0.05] };
    const r = this.react ? clamp01((this.t - this.react.at) / 0.35) : 0;
    let p = end;
    if (this.react) {
      const goal = this.react.goal, bounce = goal ? Math.abs(Math.sin((this.t - this.react.at) * 7)) * 0.07 : 0;
      p = mix(end, goal ? { ...CHEER, hip: [0, bounce, 0], lfoot: [0.12, 0.1 + bounce, 0, 0, 0], rfoot: [-0.12, 0.1 + bounce, 0, 0, 0] } : DESPAIR, ease(r));
    }
    applyPose(C, p);
  }
  // The ball leaves the foot: where it was aimed, how hard, how far off (more, the harder), and the spin of the strike.
  launch() {
    const s = this.shot; this.st = 'flight'; this.t = 0; this.g.sfx.kick(); this.emit('go');
    this.v.copy(s.v); this.spin = { ...s.spin }; this.k.plan = { ...s.plan };
  }
  // All of that, and what the keeper will do, is settled as the run-up begins, so that those watching know it in time.
  decideShot() {
    const pw = this.power, err = 0.12 + 0.38 * pw * pw;
    const target = new THREE.Vector3(this.aim.x + gauss() * err, Math.max(0.12, this.aim.y + gauss() * err * 0.8 + Math.max(0, pw - 0.82) * 5), 0);
    const spin = strike(this.aim.x, pw), v = new THREE.Vector3();
    const speed = 15 + 14 * pw, from = this.p.clone(), aimAt = target.clone();
    for (let i = 0; i < 4; i++) { // aim, fly, see where it crosses the line, and aim again for what the air did
      v.copy(velocityTo(from, aimAt, speed));
      const hit = this.predict(from, v, spin); if (!hit) break;
      aimAt.x += target.x - hit.p.x; aimAt.y += target.y - hit.p.y;
    }
    // the keeper decides
    const hit = this.predict(from, v, spin), K = { lat: 0, plan: null };
    const early = Math.random() < 0.3, side = early ? (Math.random() < 0.12 ? 0 : Math.random() < 0.5 ? -1 : 1) : 0;
    const lat = early ? side * rand(1.6, 2.8) : (hit ? hit.p.x : 0) + gauss() * 0.3, h = early ? rand(0.3, 1.7) : (hit ? hit.p.y : 1) + gauss() * 0.25;
    K.plan = { start: early ? 0.02 : rand(0.15, 0.24), lat, h, early, arrive: hit ? hit.t : 0.6 };
    const d = lat - K.lat;
    if (Math.abs(d) < 0.55) K.plan.kind = h > 1.45 ? 'jump' : 'stay';
    else {
      K.plan.kind = 'dive'; K.plan.side = Math.sign(d);
      K.plan.D = Math.min(1.9, Math.max(0.25, Math.abs(d) - 0.75));
      K.plan.yc = Math.min(1.35, Math.max(0.35, h * 0.62 + 0.18));
      K.plan.R = Math.min(1.2, Math.max(0.7, 1.3 - h * 0.28));
      K.plan.T = 0.28 + 0.11 * K.plan.D + 0.08 * Math.max(0, K.plan.yc - 0.8);
    }
    return { power: pw, v, spin, plan: K.plan };
  }
  // Where a ball kicked like this crosses the goal line, flying free.
  predict(p0, v0, spin) {
    const p = p0.clone(), v = v0.clone(), h = 1 / 240;
    for (let t = 0; t < 3; t += h) { step(p, v, spin, h); if (p.z <= 0) return { p, t }; }
    return null;
  }

  // ---------------------------------------------------------------- the ball
  physics(real) {
    if (this.k.caught) return;
    const n = Math.max(1, Math.ceil(real * 480)), h = real / n;
    for (let i = 0; i < n; i++) {
      step(this.p, this.v, this.spin, h);
      const p = this.p, v = this.v;
      if (p.y < R) { p.y = R; if (v.y < -0.5) this.g.sfx.thud?.(Math.min(1, -v.y / 8)); v.y = Math.abs(v.y) > 0.8 ? -v.y * 0.55 : 0; v.x *= 0.88; v.z *= 0.88; this.spin.side *= 0.6; this.spin.top *= 0.3; }
      if (p.y <= R + 0.01) { const f = Math.exp(-h * 0.7); v.x *= f; v.z *= f; }
      if (this.watching) { this.netting(); continue; }
      this.woodwork(); this.netting(); if (!this.k.caught) this.saves();
      if (!this.result) {
        if (p.z < -R && Math.abs(p.x) < HALF && p.y < BAR) this.decide('goal');
        else if (p.z < -R || (this.t > 0.4 && v.lengthSq() < 0.5)) this.decide(this.touched ? 'saved' : this.wood ? 'wood' : p.y > BAR ? 'over' : 'wide');
      }
    }
    if (this.contact && !this.k.caught) this.emit('ball', this.contact, ...this.p.toArray(), ...this.v.toArray(), this.spin.side, this.spin.top);
    this.contact = 0;
    if (this.t > 3.5 && !this.result && !this.watching) this.decide(this.touched ? 'saved' : 'wide');
    spinBall(this.ball, dirWorld(this.v), R, real, (Math.abs(this.spin.side) + Math.abs(this.spin.top)) * 120);
  }
  woodwork() {
    const p = this.p, v = this.v;
    const bounce = (nx, ny, nz, d) => {
      const n = new THREE.Vector3(nx, ny, nz).divideScalar(d || 1), vn = v.dot(n);
      p.addScaledVector(n, R + POST - d); if (vn < 0) { v.addScaledVector(n, -1.65 * vn); v.multiplyScalar(0.9); }
      this.contact = 1;
      if (!this.wood) { this.wood = true; this.g.sfx.clang?.(); this.shake = 0.35; }
    };
    for (const s of [-1, 1]) { // the posts, standing on the line
      const dx = p.x - s * (HALF + POST), dz = p.z, d = Math.hypot(dx, dz);
      if (p.y < BAR + POST && d < R + POST) bounce(dx, 0, dz, d);
    }
    if (Math.abs(p.x) < HALF + POST) { const dy = p.y - (BAR + POST), dz = p.z, d = Math.hypot(dy, dz); if (d < R + POST) bounce(0, dy, dz, d); }
  }
  // inside the goal the net takes the ball: it gives, and the ball drops
  netting() {
    const p = this.p, v = this.v; if (p.z > 0 || p.z < -DEPTH - 0.2 || Math.abs(p.x) > HALF + 0.3) return;
    const roof = p.z > -ROOF ? BAR : BAR * (p.z + DEPTH) / (DEPTH - ROOF);
    const catchIt = n => { const vn = v.dot(n); if (vn < 0) { v.addScaledVector(n, -vn * 1.08); v.multiplyScalar(0.55); } if (!this.netHit && this.result === 'goal') { this.netHit = true; this.g.sfx.swish?.(); } };
    if (Math.abs(p.x) < HALF) {
      if (p.y > roof - R && p.z < -0.05) { p.y = Math.min(p.y, roof - R); catchIt(p.z > -ROOF ? new THREE.Vector3(0, -1, 0) : new THREE.Vector3(0, -(DEPTH - ROOF), BAR).normalize()); }
      if (p.z < -DEPTH + R) { p.z = -DEPTH + R; catchIt(new THREE.Vector3(0, 0, 1)); }
      for (const s of [-1, 1]) if (s * p.x > HALF - R) { p.x = s * (HALF - R); catchIt(new THREE.Vector3(-s, 0, 0)); }
    } else if (p.y < roof) for (const s of [-1, 1]) if (s * p.x > HALF && s * p.x < HALF + R) { p.x = s * (HALF + R); catchIt(new THREE.Vector3(s, 0, 0)); } // the side netting, from outside
  }
  // the keeper's body, as it is this frame: the ball bounces off whatever part it meets
  saves() {
    const K = this.keeper, bw = world(this.p.x, this.p.y, this.p.z), c = new THREE.Vector3();
    const parts = this.parts || (this.parts = []);
    for (const [kind, a, b, r] of parts) {
      const d = b ? toSegment(bw, a, b, c) : bw.distanceTo(c.copy(a));
      if (d > R + r) continue;
      const nW = bw.clone().sub(c).normalize(), n = dirLocal(nW), rel = this.v.clone().sub(this.k.vel), vn = rel.dot(n);
      if (vn >= 0) continue;
      this.touched = true; this.contact = 2;
      const hands = kind === 'hand';
      if (hands && this.v.length() < 17 && palm(K, 'l').distanceTo(palm(K, 'r')) < 0.4) { this.k.caught = true; this.g.sfx.smack?.(); this.decide('saved'); return; }
      rel.addScaledVector(n, -(1 + (hands ? 0.35 : 0.25)) * vn); rel.multiplyScalar(0.75); this.v.copy(rel.add(this.k.vel.clone().multiplyScalar(0.5)));
      this.p.add(n.multiplyScalar(R + r - d + 0.01)); this.spin.side *= 0.3; this.spin.top *= 0.3; this.g.sfx.smack?.(); return;
    }
  }
  bodyParts() {
    const K = this.keeper, A = n => at(K, n), out = [];
    for (const s of ['l', 'r']) {
      out.push(['hand', palm(K, s), null, 0.1], ['arm', A(s + 'forearm'), A(s + 'hand'), 0.06], ['arm', A(s + 'upperarm'), A(s + 'forearm'), 0.07]);
      out.push(['leg', A(s + 'thigh'), A(s + 'calf'), 0.09], ['leg', A(s + 'calf'), A(s + 'foot'), 0.07]);
    }
    out.push(['body', A('pelvis'), A('neck'), 0.17], ['body', A('head').add(new THREE.Vector3(0, 0.1, 0)), null, 0.12]);
    return out;
  }
  decide(what) {
    if (this.result) return;
    this.emit('res', RESULTS.indexOf(what), this.k.caught ? 1 : 0, this.touched ? 1 : 0);
    this.result = what; this.st = 'result'; this.t = 0; const goal = what === 'goal';
    this.kicks.push(goal);
    const n = this.kicks.filter(Boolean).length, score = `${n} of ${this.kicks.length}`;
    const words = { goal: this.touched ? ['Goal!', 'It went in off the keeper'] : ['Goal!', ''], saved: this.k.caught ? ['Caught', ''] : ['Saved', ''], wood: ['Off the woodwork', ''], over: ['Over the bar', ''], wide: ['Wide', ''] }[what];
    this.g.caption(words[0], [words[1], score].filter(Boolean).join(' · '), 2200, goal ? 'green' : '');
    if (goal) this.g.sfx.cheer(); else this.g.sfx.ooh?.();
    this.react = { at: 0.35, goal };
  }

  // ---------------------------------------------------------------- the keeper
  keeperMoves(dt, real) {
    const K = this.k, A = this.keeper, pl = K.plan, was = world(K.lat, K.y, K.dep);
    K.t += real;
    let pose = READY, lat = K.lat, y = PELVIS - 0.15, roll = 0;
    if (!pl || this.st === 'aim' || this.st === 'run' || (this.st === 'kick' && !pl)) { // waiting: on the toes, a small shuffle, a hop as the kicker strikes
      const t = performance.now() / 1000;
      pose = { ...READY, ...SHUFFLE(t), hip: [Math.sin(t * 1.3) * 0.04, -0.15, 0.02] };
      if (this.st === 'kick') { const s = clamp01((this.t - 0.05) / 0.2); y += Math.sin(s * Math.PI) * 0.07; }
      K.lat += (0 - K.lat) * (1 - Math.exp(-real * 2)); lat = K.lat; K.t = 0;
    } else {
      const tau = this.st === 'flight' || this.st === 'result' ? K.t - pl.start : -1;
      if (tau < 0) pose = READY;
      else if (pl.kind === 'dive') ({ pose, lat, y, roll } = this.dive(pl, tau));
      else if (pl.kind === 'jump') { const s = clamp01(tau / 0.3); y = PELVIS - 0.15 + Math.sin(Math.min(1, s) * Math.PI * 0.5) * 0.5 - Math.max(0, tau - 0.6) * 0.8; y = Math.max(PELVIS - 0.15, y); pose = mix(READY, UP, ease(s)); }
      else pose = mix(READY, { ...READY, hip: [0, -0.3, 0.05], lfoot: [0.34, 0.1, 0.12, 0, 0.2], rfoot: [-0.34, 0.1, 0.12, 0, -0.2] }, ease(clamp01(tau / 0.2)));
      // the hands go to the ball as it comes, as far as they reach
      const reaching = pl.kind === 'dive' ? tau > 0.12 && tau < 0.12 + pl.T + 0.05 : tau > 0; // until the keeper lands
      if (reaching && !this.result) {
        const target = this.p.z < 2.5 && this.p.z > -0.5 ? world(this.p.x, this.p.y, Math.max(0.1, this.p.z)) : world(pl.lat, pl.h, 0.1);
        this.pivotAt(lat, y, roll); const tl = A.root.worldToLocal(target.clone()), L = A.leftSign;
        const w = pl.kind === 'dive' ? ease(clamp01((tau - 0.15) / (pl.T * 0.6))) : ease(clamp01(tau / 0.2));
        pose = mix(pose, { lhand: [tl.x * L + 0.09, tl.y + 0.02, tl.z], rhand: [tl.x * L - 0.09, tl.y + 0.02, tl.z] }, w);
      }
      if (this.k.caught) pose = { ...pose, lcurl: 0.8, rcurl: 0.8 };
    }
    // after the kick is decided the keeper gets up, and walks back to the middle for the next
    if (this.st === 'result' && this.t > 1.2 && pl?.kind === 'dive') {
      const u = clamp01((this.t - 1.2) / 0.9), d = this.dive(pl, 99);
      pose = mix(d.pose, READY, ease(u)); y = d.y + (PELVIS - 0.15 - d.y) * ease(u); roll = d.roll * (1 - ease(u)); lat = d.lat;
      if (this.t > 2.1) { K.lat = d.lat; pl.kind = 'stay'; }
    }
    if (this.st === 'result' && this.t > 2.1 && pl?.kind !== 'dive') { K.lat += (0 - K.lat) * (1 - Math.exp(-real * 3)); lat = K.lat; pose = { ...READY, ...SHUFFLE(this.t) }; }
    K.y = y; K.pose = pose;
    this.pivotAt(lat, y, roll); applyPose(A, pose);
    A.root.updateMatrixWorld(true); for (const w of this.gloves) w.update();
    const now = world(lat, y, K.dep); K.vel.copy(dirLocal(now.sub(was).divideScalar(Math.max(real, 1e-3))));
    if (!this.watching) this.parts = this.bodyParts();
  }
  // roll > 0 tips the keeper over to its own left
  pivotAt(lat, y, roll) { world(lat, y, this.k.dep, this.pivot.position); this.pivot.rotation.set(0, heading(0, 1), -roll * this.keeper.leftSign); this.pivot.updateMatrixWorld(true); }
  // A dive: crouch and push off, fly with the arms up towards the ball, land on the side.
  dive(pl, tau) {
    const s = pl.side, x0 = this.k.lat, side = p => (s > 0 ? p : mirror(p)), load = 0.12;
    if (tau < load) { const u = ease(tau / load); return { pose: mix(READY, side(LOAD), u), lat: x0 + s * 0.12 * u, y: PELVIS - 0.15 - 0.08 * u, roll: s * 0.12 * u }; }
    const T = pl.T, u = (tau - load) / T, end = 0.3;
    if (u <= 1) {
      const far = 0.12 + (pl.D + 0.35) * (1 - (1 - Math.min(1, u * 1.05)) ** 2), peak = 0.62;
      const yy = u < peak ? (PELVIS - 0.23) + (pl.yc - (PELVIS - 0.23)) * Math.sin(u / peak * Math.PI / 2) : pl.yc + (end - pl.yc) * ((u - peak) / (1 - peak)) ** 2;
      const rr = s * (0.12 + (pl.R - 0.12) * ease(Math.min(1, u / 0.7)) + Math.max(0, u - 0.7) / 0.3 * (1.3 - pl.R));
      return { pose: mix(side(LOAD), side(FLY), ease(Math.min(1, u / 0.35))), lat: x0 + s * far, y: yy, roll: rr };
    }
    const v = clamp01((tau - load - T) / 0.25);
    return { pose: mix(side(FLY), side(LIE), ease(v)), lat: x0 + s * (0.12 + pl.D + 0.35 + 0.08 * ease(v)), y: end - 0.02 * Math.sin(v * Math.PI), roll: s * 1.3 };
  }

  // ---------------------------------------------------------------- the camera
  view(dt) {
    const shake = this.shake > 0 ? (this.shake -= dt) * 0.08 : 0, j = () => (Math.random() - 0.5) * shake;
    const goal = world(0, 1.05, 0), ball = this.ball.position;
    if (this.st === 'aim' || this.st === 'run') this.camera(dt, world(-0.7, 2.05, 18.2), goal, 46, 3);
    else if (this.st === 'kick') this.camera(dt, world(-0.45, 1.85, 16.6), goal, 46, 3);
    else this.camera(dt, world(-0.3, 1.9 + j(), 16.0 + j()), goal.clone().lerp(ball, this.result ? 0.25 : 0.45), this.result === 'goal' ? 38 : 44, 2.5);
  }
  finish() {
    const n = this.kicks.filter(Boolean).length, best = this.s.best('penalties', n);
    this.g.caption(`${n} of 5`, best ? 'A new best' : `Best: ${settings.bests.penalties} of 5`, 3500); this.quit();
  }
}

// A kick as a list of numbers, and back (within what a kick can be: it may come from a stranger).
const RESULTS = ['goal', 'saved', 'wood', 'over', 'wide'], KINDS = ['stay', 'jump', 'dive'];
function writeShot({ power, v, spin, plan: k }) { return [power, ...v.toArray(), spin.side, spin.top, k.start, k.lat, k.h, k.arrive, KINDS.indexOf(k.kind), k.side || 0, k.D || 0, k.yc || 0, k.R || 0, k.T || 0]; }
function readShot(d) {
  const c = (i, lo, hi) => Math.max(lo, Math.min(hi, d[i]));
  return { power: c(0, 0, 1), v: new THREE.Vector3(c(1, -40, 40), c(2, -40, 40), c(3, -40, 40)), spin: { side: c(4, -0.05, 0.05), top: c(5, -0.05, 0.05) },
    plan: { start: c(6, 0, 1), lat: c(7, -6, 6), h: c(8, 0, 4), arrive: c(9, 0, 3), kind: KINDS[d[10]] || 'stay', side: d[11] < 0 ? -1 : 1, D: c(12, 0, 2), yc: c(13, 0.3, 1.5), R: c(14, 0.5, 1.3), T: c(15, 0.2, 1) } };
}

// How a right-footed penalty taker strikes the ball, from where it is aimed (lat, + to their right) and how hard (0..1).
// Placed to their left, across the body, it is side-footed: the foot wraps round the ball, which spins about the
// upright and bends in from the right, with some backspin that holds it up. Hit hard, it is driven with the laces: little
// sidespin, a touch of topspin that makes it dip. Placed to their right, it fades a little. (Spin in rad/s terms folded
// into the Magnus push: side > 0 bends it to the right, top > 0 makes it dip.)
function strike(lat, pw) {
  const across = Math.max(0, -lat) / HALF, open = Math.max(0, lat) / HALF, placed = 1 - pw;
  return { side: -0.009 * across * (0.35 + placed) + 0.003 * open * placed + gauss() * 0.0012, top: 0.004 * pw * pw - 0.005 * placed * placed };
}
// One step of a flying ball: gravity, air drag, and the Magnus push of its spin, square to its path.
function step(p, v, spin, h) {
  const s = v.length(), k = DRAG * s, hs = Math.max(Math.hypot(v.x, v.z), 1e-3), m = spin.side * s * s / hs; // the push grows with speed squared
  v.x += (-k * v.x - m * v.z) * h; v.z += (-k * v.z + m * v.x) * h;
  v.y += (-k * v.y - G - spin.top * s * s) * h;
  p.addScaledVector(v, h);
}
// The kick that would reach `to` from `from` at this speed, if there were no air.
function velocityTo(from, to, speed) {
  const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz), T = d / speed;
  return new THREE.Vector3(dx / T, (to.y - from.y + 0.5 * G * T * T) / T, dz / T);
}
// a velocity in the goal's frame, as a three.js direction (for spinning the ball)
const dirWorld = v => new THREE.Vector3(SIDE.x * v.x + OUT.x * v.z, v.y, -(SIDE.y * v.x + OUT.y * v.z));
