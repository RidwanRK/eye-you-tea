// Fishing in the pond from the corner of the cafeteria's terrace, alone.
// As in fishing games: turn with the mouse, hold Space (or the left button) for power and let go to cast. The float lies on
// the water; a fish comes and nibbles, and then takes it: strike as the float goes, not before. Then hold to reel, and mind
// the tension in the line: let the fish run when it runs, reel when it rests (src/games/angling.js). The screen says which.
// The rod leans against the fish by itself; leaning it further, with the mouse, tires the fish faster. Q leaves. Further out are bigger fish, and the harder one is to land the more it is worth.
// Which fish bites is decided by the game server, which also keeps what is caught until it is sold at the shop in the CDS
// (server/purse.js, src/shop.js). Without the server one can fish all the same, but nothing is kept.
import * as THREE from 'three';
import { pointInPoly } from '../../shared/math.js';
import { FISH, CAST, BAG, bite, isFish, lengthOf, worth } from '../../shared/fish.js';
import { PLACES } from '../../shared/coins.js';
import { wallet } from '../coins.js';
import { shape } from '../fish.js';
import { Solo, v3, G, ease, clamp01, rand } from './solo.js';
import { STAND, applyPose, applyArms, mix, at, palm, watch, snapshot, blend } from './moves.js';
import { Fight, AT_HAND, RED, SLACK } from './angling.js';
import { makeFish } from './fish-models.js';

export const FLOOR = 0.9;                  // m: the terrace (data/collision.json)
export const SPOT = PLACES.fishing;        // where the angler stands, in the corner
export const CIRCLE = { x: 94.3, y: 0.65, r: 1.15, h: FLOOR }; // the pink circle behind it, where E begins
export const POND = [[95.8, 20.9], [110.2, 21.9], [115.7, -65], [111.9, -65.2], [101.2, -58.2], [87.9, -44.9], [70.7, -29.4], [69.8, -3.6], [95.9, -0.9]]; // data/campus.json, water
export const fishingArea = (x, y) => Math.hypot(x - SPOT.x, y - SPOT.y) < 3.4; // the angler, and the camera behind
const LEVEL = -0.32, OUT = 0.8, WIDE = 0.95;  // the water; the way out over the corner (a heading), and how far to either side one can cast
const ROD = 2.25, BUTT = 0.34, RINGS = 18;    // m
const MODES = ['run', 'rest', 'in', 'jump'], WHY = ['snapped', 'lost', 'early', 'missed', 'in'], BITES = ['peck', 'lift', 'sink', 'dash'];
const SAID = { snapped: ['The line snapped', 'Let go when it says so'], lost: ['It got off the hook', 'Reel when the line is slack'], early: ['Too soon', 'Wait for “Strike!”'], missed: ['Too late', 'Press Space as soon as it says “Strike!”'] };
const BY_ITSELF = 1.5; // s after the player last leaned the rod

const spotAt = (r, a) => [SPOT.x + Math.sin(a) * r, SPOT.y - Math.cos(a) * r];
/** Open water there, a little way off the walls? r metres from the angler, a: heading from the way out */
export const open = (r, a) => { const [x, y] = spotAt(r, OUT + a); return Math.abs(a) < WIDE + 0.25 && [[0, 0], [1.1, 0], [-1.1, 0], [0, 1.1], [0, -1.1]].every(([p, q]) => pointInPoly(x + p, y + q, POND)); };
/** Where a cast with this much power lands, metres */
export function reachOf(power, a) { let r = CAST.min + (CAST.max - CAST.min) * power ** 1.15; while (r > CAST.min && !open(r, a)) r -= 0.25; return r; }

// ---------------------------------------------------------------- the angler: the rod's grip and lean, and the body behind it
// G: the right hand (as in moves.js: +x to the left); p: how far the rod points up; quick: how fast it gets there
const HOLD = {
  aim: { G: [-0.15, 1.08, 0.34], p: 0.85, bend: 0.04, twist: 0 },
  back: { G: [-0.24, 1.5, 0.02], p: 2.2, bend: -0.1, twist: -0.3 },
  cast: { G: [-0.08, 1.3, 0.52], p: 0.42, bend: 0.16, twist: 0.12, quick: 17 },
  wait: { G: [-0.15, 1.05, 0.35], p: 0.5, bend: 0.06, twist: 0 },
  strike: { G: [-0.17, 1.3, 0.24], p: 1.35, bend: -0.12, twist: -0.1, quick: 15 },
  fight: { G: [-0.12, 1.12, 0.33], p: 0.98, bend: -0.05, twist: 0, quick: 6 },
};
// Casting is a recording (`cast`: scripts/mixamo.js): the rod taken back over the shoulder as far as the power goes, then thrown forward.
// In s of it: hands low, right back, the float let go, the rod out over the water; FLY: s after the throw begins that the float goes
const THROW = { low: 0.37, back: 1.42, away: 1.95, to: 2.7 }, FLY = 0.3, OVER = [0.75, 1.25]; // OVER: s after the throw begins that they go back to holding the rod
const POINTS = [[0.37, 0.85], [1.42, 2.2], [1.7, 1.75], [1.95, 1.05], [2.2, 0.45], [2.7, 0.42]]; // how far up the rod points (p, above), by the recording
const points = T => { let i = 1; while (i < POINTS.length - 1 && T > POINTS[i][0]) i++; const [[a, p], [b, q]] = [POINTS[i - 1], POINTS[i]]; return p + (q - p) * clamp01((T - a) / (b - a)); };
const FEET = { ...STAND, hip: [0, -0.045, 0], lfoot: [0.16, 0.1, 0.16, 0, 0.12], rfoot: [-0.17, 0.1, -0.12, 0, -0.3], lknee: [0.1, 0.1, 1], rknee: [-0.2, 0.1, 1] };
const GLUM = { ...STAND, bend: 0.12, head: [0.42, 0, 0] };

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
const face = (nose, up, out) => { const z = _a.copy(nose).normalize(), x = _b.crossVectors(up, z).normalize(), y = _c.crossVectors(z, x); return out.setFromRotationMatrix(_m.makeBasis(x, y, z)); };

export class Fishing extends Solo {
  key = 'fishing';
  begin() {
    const g = this.g, add = o => { g.scene.add(o); return o; };
    this.caught = 0; this.coins = 0; this.n = 0; this.a = 0; this.lean = 0; this.crank = 0; this.down = false; this.old = null; this.clock = 0; this.clicked = 0; this.next = null; this.leaned = -9; this.held = 0;
    this.hold = { ...HOLD.aim, G: [...HOLD.aim.G] }; this.snap = snapshot(g.player.char); this.was = snapshot(g.player.char); this.fade = 1; this.swing = 0; this.thrown = 99;
    this.models = new Map(); this.drops = []; this.tip = new THREE.Vector3(); this.float = new THREE.Vector3(); this.tilt = 0;
    this.gear = makeGear(g.useSun); for (const o of [this.gear.rod, this.gear.reel, this.gear.float]) add(o);
    this.line = add(new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(28 * 3), 3)), new THREE.LineBasicMaterial({ color: 0xf4f6ee, transparent: true, opacity: 0.75 }))); this.line.frustumCulled = false; this.line.userData.noAO = true;
    this.shade = add(new THREE.Mesh(shape(0.02), new THREE.MeshBasicMaterial({ color: 0x0d1008, transparent: true, opacity: 0, depthWrite: false }))); this.shade.renderOrder = 1; this.shade.userData.noAO = true;
    this.spray = add(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(90 * 3).fill(-50), 3)), new THREE.PointsMaterial({ color: 0xeef4f2, size: 0.045, transparent: true, opacity: 0.8, depthWrite: false }))); this.spray.frustumCulled = false; this.spray.userData.noAO = true;
    this.mine = [this.gear.rod, this.gear.reel, this.gear.float, this.line, this.shade, this.spray];
    if (!this.watching) {
      this.mark = add(new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false }))); this.mark.renderOrder = 3; this.mark.userData.noAO = true; this.mine.push(this.mark);
      const hud = document.getElementById('hud'), el = (cls, html) => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; hud.append(d); return d; };
      this.meter = el('meter', '<i></i>');
      this.gauge = el('angling', '<div class="way"></div><div class="line"><b></b></div><div class="nums"><span></span><span>Fish’s strength<i><u></u></i></span></div>');
      this.card = el('catch', ''); this.card.setAttribute('role', 'status');
      g.caption('Fishing', '1 Cast · 2 Wait for “Strike!” · 3 Reel it in', 5000);
    }
    this.setUp();
  }
  end() {
    for (const m of this.models.values()) m.dispose();
    for (const o of this.mine) { o.removeFromParent(); o.traverse(q => { q.geometry?.dispose(); for (const m of [].concat(q.material || [])) m.dispose(); }); }
    for (const e of [this.meter, this.gauge, this.card]) e?.remove();
  }
  score() { return [this.caught, this.coins]; }
  setScore([n, coins]) { this.caught = Math.max(0, n | 0); this.coins = Math.max(0, coins | 0); }
  go(st) { this.st = st; this.t = 0; }
  // ready for the next cast
  setUp() {
    this.go('aim'); this.charge = 0; this.holding = false; this.f = null; this.w = null; this.fish = null; this.T = 0; this.practice = false;
    if (this.old) this.old.group.visible = false; this.old = null; this.card?.classList.remove('show');
    this.emit('set', ...this.score());
  }
  // a kind of fish as a model, made the first time it is seen
  model(sp) {
    if (!this.models.has(sp)) { const m = makeFish(FISH[sp].name, this.g.useSun); this.g.scene.add(m.group); this.models.set(sp, m); }
    const m = this.models.get(sp); if (this.old && this.old !== m) this.old.group.visible = false; m.group.visible = true; return this.old = m;
  }

  // ---------------------------------------------------------------- hands
  input(e) {
    if (e.type === 'keydown' && e.code === 'KeyQ') return this.quit();
    if (e.type === 'mousemove' && (document.pointerLockElement || e.buttons)) {
      if (this.st === 'aim') this.a = Math.max(-WIDE, Math.min(WIDE, this.a - e.movementX * 0.0022));
      else if (this.st === 'fight' || this.st === 'strike') this.leanTo( Math.max(-1, Math.min(1, this.lean - e.movementX * 0.0045)));
    }
    const press = (e.type === 'keydown' && e.code === 'Space' && !e.repeat) || (e.type === 'mousedown' && e.button === 0), release = (e.type === 'keyup' && e.code === 'Space') || (e.type === 'mouseup' && e.button === 0);
    if (press) { this.down = true; this.press(); }
    if (release) { this.down = false; if (this.holding) { this.holding = false; this.cast(this.charge); } }
  }
  leanTo(v) { this.lean = v; this.leaned = this.clock; }
  press() {
    if (this.st === 'aim' && this.t > 0.5) { this.holding = true; this.charge = 0; this.emit('hold'); }
    else if (this.st === 'wait') {
      const w = this.w; if (w.bit) { this.hook(); return; }
      if (w.nibble < 0.6) { if (w.warned) this.lose('early'); else { w.warned = true; this.g.caption('Not yet', 'Only a nibble. Wait for “Strike!”', 1500); } } // the first time it is let off; held, it winds the float in (waiting)
    } else if (this.st === 'show' && this.t > 0.8) this.setUp();
  }
  // A and D lean the rod too, for those without a mouse to spare
  keys(real) { const k = this.g.player.keys, d = (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) - (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0); if (!d) return; if (this.st === 'aim') this.a = Math.max(-WIDE, Math.min(WIDE, this.a + d * real * 0.9)); else this.leanTo(Math.max(-1, Math.min(1, this.lean + d * real * 3.2))); }

  // ---------------------------------------------------------------- what happens
  cast(power) {
    const a = this.a + rand(-0.02, 0.02), r = reachOf(power, a); this.n = (this.n + 1) % 1000; this.next = null;
    this.throw(r, a); this.emit('cast', this.n, a, r);
    if (!this.g.net.canChat) { this.next = bite(r); this.practice = true; }
  }
  throw(r, a) { this.go('cast'); this.a = a; this.f = { r, a, vr: 0, va: 0, stamina: 1, mode: 'rest', side: 1 }; this.flew = false; this.thrown = 0; this.g.sfx.swish(); }
  // the server: what is to take this bait, or whether what I landed was kept (src/shop.js passes it on)
  told(m) {
    if (this.watching || !this.card) return;
    if (m.next && m.n === this.n && isFish(m.next)) this.next = m.next;
    if (m.kept !== undefined && this.fish && this.st !== 'aim') {
      const full = m.bag?.length >= BAG, mine = m.kept && m.bag?.some(([s, g]) => s === m.kept[0] && g === m.kept[1]);
      this.show(!m.kept ? 'The game server did not get this one. It goes back in the pond.' : !mine ? `Your bag is full of better fish (${BAG}). It goes back.` : full ? `In your bag, which is full (${BAG}). Sell them at the CDS.` : 'In your bag. Sell it at the CDS.');
    }
  }
  landedOnWater() {
    const [x, y] = spotAt(this.f.r, OUT + this.f.a); this.go('wait'); this.g.sfx.plop(); this.ring(x, y, 0.9, 0.7); this.ring(x, y, 0.45, 0.6);
    // some nibbles, then the bite; watching, they come when the player's game says so
    const at = this.watching ? Infinity : rand(4, 10.5), n = Math.floor(rand(1, 3.6)), nibbles = this.watching ? [] : Array.from({ length: n }, (_, i) => at - 0.9 - (n - 1 - i) * rand(0.9, 1.4)).filter(t => t > 1.5);
    this.w = { at, nibbles, nibble: Infinity, bit: false, wound: false, from: rand(0, 6.28), dx: 0 };
  }
  nibbled() { const [x, y] = spotAt(this.f.r, OUT + this.f.a); this.w.nibble = 0; this.g.sfx.plop(0.35); this.ring(x, y, 0.35, 0.45); this.emit('nib'); }
  bitten(style) { const w = this.w, [x, y] = spotAt(this.f.r, OUT + this.f.a); w.bit = true; w.t = 0; w.style = style; w.side = Math.random() < 0.5 ? -1 : 1; this.g.sfx.plop(1.2); this.ring(x, y, 0.8, 0.8); this.emit('bite', BITES.indexOf(style)); if (!this.watching) this.g.caption('Strike!', 'Press Space now', FISH[this.next[0]].window * 1000, 'green'); }
  hook() { const [sp, gr] = this.next; this.fish = { sp, g: gr }; this.emit('hook', sp, gr / 1000); this.hooked(); this.g.caption('Hooked', '', 900, 'green'); }
  hooked() {
    const { sp, g } = this.fish, { r, a } = this.f; this.go('strike'); this.lean = 0; this.g.sfx.swish(); this.splash(...spotAt(r, OUT + a), 0.6);
    if (!this.watching) this.f = new Fight(sp, g, r, a, open);
    this.m = this.model(sp); this.len = lengthOf(sp, g) / 100; this.nose = OUT + a; this.told3 = 0; this.jumpT = -1;
  }
  lose(why) {
    this.emit('lost', WHY.indexOf(why)); this.went(why); if (SAID[why]) this.g.caption(...SAID[why], 2200, 'red');
  }
  went(why) { this.go('lost'); this.why = why; if (why === 'snapped') this.g.sfx.snap(); else if (why === 'lost') this.g.sfx.ooh(); if (this.f && this.fish) this.splash(...spotAt(this.f.r, OUT + this.f.a), 0.8); }
  land() {
    const { sp, g } = this.fish; this.emit('land', sp, g / 1000); this.lifted();
    this.caught++; this.coins += worth(sp, g); const best = this.s.best(`fish${sp}`, g); this.fish.best = best;
    if (this.practice) this.fish.note = 'Practice: without the game server it is not kept.';
  }
  lifted() { this.go('land'); this.from = this.under(); this.splash(...spotAt(this.f.r, OUT + this.f.a), 1.2); }
  show(note) {
    const f = this.fish; if (note) f.note = note; if (this.st !== 'show') return;
    const k = FISH[f.sp], cm = Math.round(lengthOf(f.sp, f.g)), kg = f.g < 1000 ? `${f.g} g` : `${(f.g / 1000).toFixed(2)} kg`;
    this.card.innerHTML = `<b>${k.name}</b><span class="hard" title="How hard it is to catch">${'●'.repeat(f.sp + 1)}${'○'.repeat(FISH.length - f.sp - 1)}</span><span>${kg} · ${cm} cm${f.best ? ' · <em>your best</em>' : ''}</span><span class="coin">${worth(f.sp, f.g)}</span><small>${f.note || 'Putting it in your bag…'}</small>`;
    this.card.classList.add('show');
  }
  // what the player's game says happened (src/games/watch.js)
  hear(ev, d) {
    const spot = (r, a) => [Math.max(2, Math.min(28, r)), Math.max(-1.3, Math.min(1.3, a))], busy = this.st === 'wait' || this.st === 'strike' || this.st === 'fight';
    if (ev === 'set') { this.setScore(d); this.setUp(); }
    else if (ev === 'hold') { if (this.st === 'aim') this.holding = true; }
    else if (ev === 'cast') { this.holding = false; this.throw(...spot(d[2], d[1])); }
    else if (ev === 'hook') { const f = [d[0], Math.round(d[1] * 1000)]; if (this.f && isFish(f)) { this.fish = { sp: f[0], g: f[1] }; this.hooked(); } }
    else if (!busy || !this.f) return; // came in half way through
    else if (ev === 'nib') { if (this.st === 'wait') this.nibbled(); }
    else if (ev === 'bite') { if (this.st === 'wait') this.bitten(BITES[d[0]] || 'sink'); }
    else if (ev === 'lost') { this.went(WHY[d[0]] || 'lost'); }
    else if (!this.fish) return;
    else if (ev === 'fight') { const [r, a] = spot(d[0], d[1]); this.f.to = { r, a, T: clamp01(d[2]), lean: Math.max(-1, Math.min(1, d[5])) }; this.f.stamina = clamp01(d[3]); this.f.mode = MODES[d[4]] || 'rest'; }
    else if (ev === 'land') this.lifted();
  }

  // ---------------------------------------------------------------- every frame
  update(dt, real) {
    this.t += real; this.clock += real; this.held = this.down ? this.held + real : 0; this.tell(real); if (!this.watching) this.keys(real);
    this[{ aim: 'aiming', cast: 'casting', wait: 'waiting', strike: 'striking', fight: 'fighting', land: 'landing', show: 'showing', lost: 'losing' }[this.st]](real);
    this.angler(dt, real); this.tackle(real); this.drip(real);
    if (this.watching) return;
    this.screen(); this.view(dt); this.frame(dt);
  }
  aiming(real) {
    if (this.holding) this.charge = Math.min(1, this.charge + real * 0.75);
  }
  casting() { // the rod comes forward, and lets the float go
    const len = 0.55 + this.f.r * 0.045, to = v3(...swap(spotAt(this.f.r, OUT + this.f.a), LEVEL)), u = (this.t - FLY) / len;
    if (u < 0) return;
    if (!this.flew) { this.flew = true; this.from = this.float.clone(); this.g.sfx.whirr(len); }
    this.float.lerpVectors(this.from, to, clamp01(u)).y += 4 * (0.6 + this.f.r * 0.085) * u * (1 - u); this.tilt = 0.9;
    if (u >= 1) { this.float.copy(to); this.landedOnWater(); }
  }
  waiting(real) {
    const w = this.w, f = this.f; w.nibble += real;
    if (!this.watching) {
      if (w.bit) { w.t += real; if (w.t > FISH[this.next[0]].window) { this.lose('missed'); return; } }
      else if (this.held > 0.5 && this.t > 0.25) { // winding it in
        f.r -= real * 2.4; w.at += real; w.nibbles = w.nibbles.map(t => t + real); this.reeling(real, 0.9); if (Math.random() < real * 5) this.ring(...spotAt(f.r, OUT + f.a), 0.4, 0.3);
        if (f.r < AT_HAND + 0.4) { this.emit('lost', WHY.indexOf('in')); this.setUp(); return; }
      } else if (this.t > (w.nibbles[0] ?? Infinity)) { w.nibbles.shift(); this.nibbled(); }
      else if (this.t > w.at) {
        if (!this.next && this.t > w.at + 5) { this.next = bite(f.r); this.practice = true; } // the server has not said: for practice, then
        if (this.next) this.bitten(FISH[this.next[0]].bite);
      }
    } else if (w.bit) w.t += real;
    // the float: rocked by the water, dipped by a nibble, and taken as each kind of fish takes it
    let [x, y] = spotAt(f.r, OUT + f.a), h = 0.014 * Math.sin(this.clock * 2.1) + 0.008 * Math.sin(this.clock * 3.7), tilt = 0.1 * Math.sin(this.clock * 1.3);
    if (w.nibble < 0.45) { const k = Math.sin(w.nibble / 0.45 * Math.PI); h -= 0.075 * k; tilt += 0.35 * k * Math.sin(w.nibble * 30); }
    if (w.bit) {
      const k = ease(clamp01(w.t / 0.3));
      if (w.style === 'peck') h -= 0.13 * k + 0.05 * Math.sin(w.t * 24);
      else if (w.style === 'lift') { h += 0.03 * k; tilt += 1.35 * k; }
      else if (w.style === 'sink') h -= 0.36 * ease(clamp01(w.t / 0.55));
      else { const s = 1.4 * w.t * w.side; x += Math.cos(OUT + f.a) * s; y += Math.sin(OUT + f.a) * s; h -= 0.17 * k; tilt += 0.8 * k * w.side; if (Math.random() < real * 14) this.ring(x, y, 0.5, 0.5); }
    }
    this.float.set(x, LEVEL + h, -y); this.tilt = tilt;
  }
  striking(real) { this.pull(real); if (this.t > 0.45) this.go('fight'); }
  fighting(real) {
    if (!this.watching) {
      if (this.clock - this.leaned > BY_ITSELF) this.lean += ((this.f.mode === 'run' ? -this.f.side * 0.5 : 0) - this.lean) * (1 - Math.exp(-real * 4));
      const got = this.f.step(Math.min(real, 0.1), this.down, this.lean);
      if (got === 'landed') { this.land(); return; }
      if (got) { this.lose(got); return; }
      if ((this.told3 += real) > 0.25) { this.told3 = 0; const f = this.f; this.emit('fight', f.r, f.a, f.T, f.stamina, MODES.indexOf(f.mode), this.lean); }
    } else if (this.f.to) { const f = this.f, k = 1 - Math.exp(-real * 5), o = f.to, r = f.r, a = f.a; f.r += (o.r - r) * k; f.a += (o.a - a) * k; f.vr = (f.r - r) / Math.max(real, 0.001); f.va = (f.a - a) / Math.max(real, 0.001); f.T = o.T; this.lean += (o.lean - this.lean) * k; }
    const f = this.f, [x, y] = spotAt(f.r, OUT + f.a), out = f.vr > 0.15;
    if (this.watching ? f.vr < -0.3 : this.down) this.reeling(real, out ? 0.4 : 1);
    if (out && f.T > 0.25) this.dragging(real, f.vr);
    if (f.mode === 'jump' && this.jumpT < 0) { this.jumpT = 0; this.splash(x, y, 1); }
    if (this.jumpT >= 0 && (this.jumpT += real) > 0.9) { this.jumpT = f.mode === 'jump' ? 0.9 : -1; if (this.jumpT < 0) this.splash(x, y, 1.1); }
    if (Math.random() < real * (f.mode === 'run' ? 6 : 1.2)) this.ring(x + rand(-0.2, 0.2), y + rand(-0.2, 0.2), 0.5 + this.len * 0.7, 0.45);
    if (f.stamina < 0.3 && Math.random() < real * 0.8) this.splash(x, y, 0.4);
    this.pull(real);
  }
  // the hooked fish under the water, and the float on the line before it
  pull(real) {
    const f = this.f, want = Math.abs(f.vr) + Math.abs(f.va) * f.r < 0.25 || f.vr < -0.2 && f.mode !== 'run' ? OUT + f.a + Math.PI : Math.atan2(Math.sin(OUT + f.a) * f.vr + Math.cos(OUT + f.a) * f.va * f.r, Math.cos(OUT + f.a) * f.vr - Math.sin(OUT + f.a) * f.va * f.r);
    this.nose += Math.atan2(Math.sin(want - this.nose), Math.cos(want - this.nose)) * (1 - Math.exp(-real * 5));
    const p = this.under(), o = this.m.group; o.position.copy(p); o.scale.setScalar(this.len); o.visible = true;
    const j = this.jumpT, up = j >= 0 && j < 0.9 ? Math.cos(j / 0.9 * Math.PI) : 0, tired = clamp01((0.22 - f.stamina) / 0.2), roll = tired * 1.2 + (j >= 0 ? Math.sin(j * 14) * 0.5 : 0);
    o.rotation.set(-up * 1.0, this.nose, roll, 'YXZ'); this.m.swim(this.clock * (f.mode === 'run' ? 19 : 9), f.mode === 'run' || j >= 0 ? 0.42 : 0.22);
    const d = _a.copy(this.tip).sub(p).normalize(); this.float.copy(p).addScaledVector(d, 0.8 + this.len * 0.45); this.tilt = 0.9;
  }
  under() { // deep while it is strong, at the top when it is spent
    const f = this.f, [x, y] = spotAt(f.r, OUT + f.a), j = this.jumpT, deep = 0.015 + 0.4 * clamp01((f.stamina - 0.08) * 1.8);
    return v3(x, LEVEL - deep * (0.6 + this.len * 0.6) + (j >= 0 && j < 0.9 ? Math.sin(j / 0.9 * Math.PI) * (0.75 + this.len * 0.4) : 0), y);
  }
  losing() { if (this.fish) { this.f.r += 0.03; const p = this.under(); this.m.group.position.set(p.x, p.y - this.t * 0.7, p.z); if (this.t > 0.6) this.m.group.visible = false; } if (!this.watching && this.t > 1.7) this.setUp(); }
  // out of the water on the line, over the wall and into the hands
  landing() {
    const u = clamp01(this.t / 1.15), k = ease(u), to = this.inHands(), o = this.m.group; o.visible = true;
    o.position.lerpVectors(this.from, to.p, k).y += Math.sin(u * Math.PI) * 0.85;
    const hang = face(_c.set(0, 1, 0.12).clone(), new THREE.Vector3(Math.sin(OUT + this.f.a), 0, Math.cos(OUT + this.f.a)), new THREE.Quaternion()); o.quaternion.copy(hang).slerp(to.q, ease(clamp01((u - 0.6) / 0.4)));
    this.m.swim(this.clock * 24, 0.34 * (1 - u * 0.5)); this.float.copy(o.position).addScaledVector(UP, this.len * 0.5 + 0.3);
    if (Math.random() < 0.4) this.drop(o.position, 0.3);
    if (this.t >= 1.15) { this.go('show'); this.g.sfx.cheer(); if (!this.watching) this.show(); }
  }
  showing() {
    const to = this.inHands(), o = this.m.group; o.position.copy(to.p); o.quaternion.copy(to.q); const kick = Math.max(0, Math.sin(this.t * 1.7) - 0.75) * 4; this.m.swim(this.clock * 22, 0.05 + 0.22 * kick);
    if (!this.watching && this.t > 9) this.setUp();
  }
  inHands() { // lying across both palms, its nose to the angler's left
    const A = this.g.player.char, R = A.root, L = A.leftSign, p = palm(A, 'l').lerp(palm(A, 'r'), 0.5); p.y += this.m.half * this.len * 0.82 + 0.015;
    const nose = new THREE.Vector3(L, 0.05, 0).applyQuaternion(R.quaternion); p.addScaledVector(nose, -0.04 * this.len); return { p, q: face(nose, UP, new THREE.Quaternion()) };
  }

  // ---------------------------------------------------------------- the angler and the rod
  angler(dt, real) {
    const P = this.g.player, C = P.char, f = this.f, hands = this.st === 'show' || (this.st === 'land' && this.t > 0.55), fight = this.st === 'fight' || this.st === 'strike';
    const turn = this.st === 'aim' || !f ? this.a : f.a * 0.8; this.body = (this.body ?? turn) + (turn - (this.body ?? turn)) * (1 - Math.exp(-real * 6));
    this.place(SPOT.x, SPOT.y, OUT + this.body, 0, FLOOR); P.yaw = OUT + this.body + Math.PI;
    if (!fight) this.lean *= Math.exp(-real * 4);
    let want = HOLD[{ aim: 'aim', cast: 'cast', wait: 'wait', strike: 'strike', fight: 'fight', land: 'strike', lost: this.why === 'early' || this.why === 'missed' ? 'strike' : 'aim', show: 'aim' }[this.st]];
    if (this.st === 'aim' && this.holding) { const k = ease(clamp01(this.watching ? this.t : this.charge * 2.2)); want = { ...HOLD.back, G: HOLD.aim.G.map((v, i) => v + (HOLD.back.G[i] - v) * k), p: HOLD.aim.p + (HOLD.back.p - HOLD.aim.p) * k, bend: HOLD.back.bend * k, twist: HOLD.back.twist * k, quick: 10 }; }
    // how much of the casting there is, and how far on it is
    this.swing += ((this.st === 'aim' && this.holding ? ease(clamp01(this.watching ? this.t : this.charge * 1.6)) : 0) - this.swing) * (1 - Math.exp(-real * 10)); this.thrown += real;
    const threw = this.st === 'cast' || this.st === 'wait', cast = threw ? 1 - ease(clamp01((this.thrown - OVER[0]) / (OVER[1] - OVER[0]))) : this.st === 'aim' ? ease(clamp01(this.swing * 2.5)) : 0;
    const T = !threw ? THROW.low + (THROW.back - THROW.low) * this.swing : this.thrown < FLY ? THROW.back + (THROW.away - THROW.back) * this.thrown / FLY : Math.min(THROW.to, THROW.away + (this.thrown - FLY) * 1.2);
    const h = this.hold, e = 1 - Math.exp(-real * (want.quick || 5)); h.G = h.G.map((v, i) => v + (want.G[i] - v) * e); for (const k of ['p', 'bend', 'twist']) h[k] += (want[k] - h[k]) * e;
    this.T += ((fight ? f.T ?? 0 : this.st === 'wait' && this.w?.bit ? 0.25 : this.st === 'land' ? 0.55 : 0.04) - this.T) * (1 - Math.exp(-real * 10));
    // the rod in the body's own space: up by p, leaned to a side; and what hangs from it, square to it
    const shake = fight ? 0.02 * this.T * Math.sin(this.clock * 23) : 0, y = this.lean * 0.75 + (fight ? (f.a - this.body) * 0.6 : 0), p = h.p + (points(T) - h.p) * cast - Math.abs(this.lean) * 0.3 + shake;
    const D = new THREE.Vector3(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)), U = new THREE.Vector3(-Math.sin(y) * Math.sin(p), Math.cos(p), -Math.cos(y) * Math.sin(p)), G = new THREE.Vector3(...h.G); G.x += this.lean * 0.1;
    const arm = D.clone().multiplyScalar(0.5).addScaledVector(U, -0.7), knob = G.clone().addScaledVector(D, 0.035 + 0.045 * Math.cos(this.crank)).addScaledVector(U, -0.095 + 0.045 * Math.sin(this.crank)); knob.x += 0.09;
    const breath = Math.sin(this.clock * 1.7) * 0.01, back = fight ? this.T * 0.16 : 0;
    let pose = { ...FEET, hip: [0, -0.045 - back * 0.25, -back * 0.25], bend: h.bend - back + breath, twist: h.twist + this.lean * 0.3, side: this.lean * 0.12,
      rhand: G.clone().addScaledVector(arm, -0.075).add(_a.set(-0.03, 0, 0)).toArray(), ralong: arm.toArray(), rpalm: [1, 0, 0.1], relbow: [-0.8, -0.7, -0.5], rcurl: 0.8,
      lhand: [knob.x + 0.055, knob.y - 0.035, knob.z - 0.06], lalong: [-0.5, 0.35, 0.8], lpalm: [-0.85, -0.2, -0.4], lelbow: [0.8, -0.8, -0.3], lcurl: 0.7 };
    if (this.st === 'aim' && this.holding) pose = { ...pose, lhand: [0.05, h.G[1] - 0.16, h.G[2] + 0.12], lpalm: [-0.4, 0.5, -0.6] }; // both hands on the butt
    if (hands) {
      const s = Math.max(0.08, Math.min(0.24, this.len * 0.24)), k = this.st === 'show' ? 1 : ease(clamp01((this.t - 0.55) / 0.5)), q = 1.13 + 0.012 * Math.sin(this.clock * 2);
      pose = mix(pose, { ...FEET, bend: -0.04, head: [0.12, 0, 0], lhand: [s + 0.06, q, 0.33], rhand: [-s - 0.06, q, 0.33], lpalm: [0, 1, 0.1], rpalm: [0, 1, 0.1], lalong: [-0.55, 0, 1], ralong: [0.55, 0, 1], lelbow: [0.8, -0.6, -0.3], relbow: [-0.8, -0.6, -0.3], lcurl: 0.25, rcurl: 0.25 }, k);
    } else if (this.st === 'lost' && this.t > 0.4) pose = mix(pose, { bend: GLUM.bend, head: GLUM.head }, ease(clamp01((this.t - 0.4) / 0.4)));
    C.update(dt, 0, false);
    if (this.st !== 'show' && this.st !== 'lost') pose = watch(C, pose, this.st === 'aim' ? this.aimAt() : hands ? this.m.group.position : this.float, 0.8);
    applyPose(C, pose); if (this.fade > 0) blend(C, this.snap, ease(this.fade = Math.max(0, this.fade - real * 3)));
    if (cast > 0.005) this.throwing(C, T, cast, D, arm);

    // the rod where the hand has it; laid against the wall while both hands hold the fish
    const L = C.leftSign, turnQ = C.root.quaternion, w = v => v.clone().setX(v.x * L).applyQuaternion(turnQ), dir = w(D), up = w(U), at = palm(C, 'r').addScaledVector(w(new THREE.Vector3(1, 0, 0)), 0.012);
    const put = clamp01(hands ? (this.st === 'show' ? 1 : (this.t - 0.55) / 0.45) : 0);
    if (put) { const fwd = w(new THREE.Vector3(0, 0, 1)), left = w(new THREE.Vector3(1, 0, 0)), rest = C.root.position.clone().addScaledVector(left, -0.62).addScaledVector(fwd, 0.12); rest.y += 0.4; at.lerp(rest, ease(put)); dir.lerp(UP.clone().addScaledVector(fwd, 0.28).normalize(), ease(put)).normalize(); up.crossVectors(dir, _a.crossVectors(up, dir)).normalize(); }
    this.gear.pose(at, dir, up, this.crank);
    // bent towards what pulls at it
    const end = at.clone().addScaledVector(dir, ROD), to = this.st === 'aim' || put ? _b.set(0, -1, 0).clone() : this.float.clone().sub(end).normalize(), side = to.addScaledVector(dir, -to.dot(dir)), b = Math.min(1, this.T * 0.95);
    this.tip.copy(this.gear.bend(at, dir, side, put ? 0.03 : b + 0.02));
    if (this.st === 'aim' || this.st === 'show' || this.st === 'cast' && !this.flew || this.st === 'lost') { const s = this.clock * 2.4; this.float.lerp(_a.copy(this.tip).add(_b.set(Math.sin(s) * 0.03, -0.42, Math.cos(s * 0.8) * 0.03)), this.st === 'lost' ? 1 - Math.exp(-real * 5) : 1); this.tilt = 0.08 * Math.sin(s); }
  }
  // The body as recorded, both hands on the rod, which points along D; arm: which way the right hand has to go to hold it. w: how much of it, on top of the pose they have
  throwing(C, T, w, D, arm) {
    snapshot(C, this.was); C.wearPose(C.motion.moment('cast', T, C.pace)); C.root.updateMatrixWorld(true);
    const L = C.leftSign, here = k => { const v = C.root.worldToLocal(at(C, k)); v.x *= L; return v; }, r = here('rhand'), elbow = s => here(s + 'forearm').sub(here(s + 'upperarm').lerp(here(s + 'hand'), 0.5)).toArray();
    applyArms(C, { rhand: r.toArray(), ralong: arm.toArray(), rpalm: [1, 0, 0.1], relbow: elbow('r'), rcurl: 0.8, lhand: r.clone().addScaledVector(D, -0.2).add(_a.set(0.05, 0, 0)).toArray(), lalong: [-0.5, 0.35, 0.8], lpalm: [-0.4, 0.5, -0.6], lelbow: elbow('l'), lcurl: 0.7 });
    blend(C, this.was, 1 - w);
  }
  // the float, and the line from the tip of the rod: straight under tension, else hanging
  tackle() {
    const F = this.gear.float, cut = this.st === 'lost' && this.why === 'snapped'; F.position.copy(this.float); F.rotation.set(this.tilt, OUT + this.a, this.tilt * 0.4, 'YXZ'); F.visible = !cut && this.st !== 'show';
    const p = this.line.geometry.attributes.position, n = p.count, hooked = this.fish && (this.st === 'fight' || this.st === 'strike' || this.st === 'land'), end = hooked ? this.m.group.position.clone().addScaledVector(_a.set(0, 0, 1).applyQuaternion(this.m.group.quaternion), this.len * 0.48) : this.float, gap = this.tip.distanceTo(end);
    const sag = cut || this.st === 'show' ? 0 : gap * (this.st === 'cast' ? 0.05 : 0.045 * (1 - clamp01(this.T * 2.2)));
    for (let i = 0; i < n; i++) { const u = i / (n - 1), y = this.tip.y + (end.y - this.tip.y) * u - 4 * sag * u * (1 - u); p.setXYZ(i, this.tip.x + (end.x - this.tip.x) * u, Math.max(hooked ? -9 : LEVEL + 0.035, y), this.tip.z + (end.z - this.tip.z) * u); }
    p.needsUpdate = true; this.line.visible = !cut && this.st !== 'show';
    // the dark shape of a fish near the top: coming to the bait, then on the hook
    let dark = 0; const S = this.shade;
    if (this.st === 'wait' && !this.w.wound) {
      const w = this.w, left = w.bit ? 0 : (this.watching ? 9 : w.at - this.t), sp = this.next; if (left < 4.5) { const R = 0.25 + left * 0.55, a = w.from + left * 0.9; S.position.set(this.float.x + Math.cos(a) * R, LEVEL + 0.012, this.float.z + Math.sin(a) * R); S.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a)) + 0.5 * Math.min(1, left); S.scale.setScalar(sp ? lengthOf(...sp) / 100 * 1.1 : 0.4); dark = 0.5 * clamp01((4.5 - left) / 1.5); }
    } else if (this.f && (this.st === 'fight' || this.st === 'strike') && this.jumpT < 0) { const o = this.m.group; S.position.set(o.position.x, LEVEL + 0.012, o.position.z); S.rotation.y = this.nose; S.scale.setScalar(this.len * 1.15); dark = 0.55 * clamp01(this.f.stamina * 3); }
    S.material.opacity = dark; S.visible = dark > 0.02;
  }
  aimAt() { const r = this.holding && !this.watching ? reachOf(this.charge, this.a) : 9; return v3(...swap(spotAt(r, OUT + this.a), LEVEL)); }

  // ---------------------------------------------------------------- water and sounds
  ring(x, y, size, bright = 0.4) { this.g.fish?.ring(x, y, size, 1.5, bright); }
  splash(x, y, v = 1) { this.g.sfx.splash(v); this.ring(x, y, 1.1 * v + 0.3, 0.75); const at = v3(x, LEVEL + 0.02, y); for (let i = 0; i < 16 * v; i++) this.drop(at, 1 + v); }
  drop(at, v) { if (this.drops.length < 90) this.drops.push({ p: at.clone().add(_a.set(rand(-0.12, 0.12), 0, rand(-0.12, 0.12))), v: new THREE.Vector3(rand(-0.7, 0.7) * v, rand(0.4, 1.5) * v, rand(-0.7, 0.7) * v) }); }
  drip(real) {
    const p = this.spray.geometry.attributes.position; this.drops = this.drops.filter(d => { d.v.y -= G * real; d.p.addScaledVector(d.v, real); return d.p.y > LEVEL; });
    for (let i = 0; i < p.count; i++) { const d = this.drops[i]; if (d) p.setXYZ(i, d.p.x, d.p.y, d.p.z); else p.setY(i, -50); } p.needsUpdate = true;
  }
  reeling(real, v) { this.crank += real * 15 * v; if ((this.clicked += real * 15 * v) > 0.8) { this.clicked = 0; this.g.sfx.tick(); } }
  dragging(real, v) { if ((this.clicked += real * (12 + v * 9)) > 1) { this.clicked = 0; this.g.sfx.tick(1.5); } } // line going out against the brake

  // ---------------------------------------------------------------- the screen and the camera
  screen() {
    const g = this.g, st = this.st, f = this.f, w = this.w;
    this.meter.firstChild.style.width = `${Math.round(this.charge * 100)}%`; this.meter.style.opacity = st === 'aim' && this.holding ? 1 : 0;
    this.mark.visible = st === 'aim' && this.holding; if (this.mark.visible) { this.mark.position.copy(this.aimAt()).y += 0.03; this.mark.scale.setScalar(1 + 0.08 * Math.sin(this.clock * 8)); }
    const fight = st === 'fight' || st === 'strike', el = this.gauge; el.classList.toggle('show', fight);
    if (fight) {
      const [way, line, nums] = el.children, stop = f.letGo;
      line.firstChild.style.left = `${Math.min(100, f.T / 1.2 * 100).toFixed(1)}%`; line.classList.toggle('red', f.T > RED); line.classList.toggle('slack', f.T < SLACK);
      const text = stop ? `Let go · ${f.mode === 'jump' ? 'it jumps' : f.T > RED ? 'the line may snap' : 'it is pulling'}` : `Hold Space · ${f.T < SLACK ? 'the line is slack' : f.stamina < 0.14 ? 'it is tired, bring it in' : 'reel it in'}`;
      if (way.textContent !== text) way.textContent = text; way.classList.toggle('stop', stop);
      const m = `${f.r.toFixed(0)} m`; if (nums.firstChild.textContent !== m) nums.firstChild.textContent = m; nums.querySelector('u').style.width = `${Math.round(f.stamina * 100)}%`;
    }
    const key = '<kbd>Space</kbd>';
const known = this.caught > 0; // the first fish is explained step by step
    g.prompt(st === 'aim' ? (this.holding ? `Let go to cast · ${Math.round(reachOf(this.charge, this.a))} m` : `Hold ${key}then let go to cast · mouse aims · bigger fish are further out`)
      : st === 'wait' ? (w.bit ? `${key}<b>Strike!</b>` : this.t < 1.2 ? '' : known ? `Wait for “Strike!” · hold ${key}to wind it in` : 'Watch the float. A fish nibbles first: wait for “Strike!”')
      : st === 'fight' && this.caught < 3 ? (known ? 'Leaning the rod further against its run (mouse, or A and D) tires it faster' : 'Do as it says above, and the fish gets tired. Then it can be landed')
      : st === 'show' && this.t > 0.8 ? `${key}Fish again · <kbd>Q</kbd>Leave` : '');
  }
  // behind the shoulder; closer on the float while it is watched; from over the water to look at the catch
  view(dt) {
    const A = OUT + this.body, out = (r, side, h, a = A) => v3(SPOT.x + Math.sin(a) * r + Math.cos(a) * side, h, SPOT.y - Math.cos(a) * r + Math.sin(a) * side); // side: + to the left
    const over = r => ease(clamp01((9.5 - r) / 5)), lean = (p, r, a) => p.lerp(out(0.35, -1.0, FLOOR + 3.3, a), over(r)); // the wall hides what is close under it: up, and out over it
    let pos, look, fov = 58, k = 3.2;
    if (this.st === 'aim') { pos = out(-2.7, -0.75, FLOOR + 2.35); look = out(7, 0, 0.1); }
    else if (this.st === 'cast' || this.st === 'wait') { const near = this.st === 'wait' ? ease(clamp01((this.t - 0.4) / 2)) : 0; const r = this.f.r; pos = lean(out(-1.4, -0.85, FLOOR + 2.45, OUT + this.f.a), r, OUT + this.f.a); look = out(r * 0.9, -0.1, LEVEL + 0.2, OUT + this.f.a); fov = 54 - near * Math.min(38, 8 + r * 2); k = 2.6; }
    else if (this.st === 'land' || this.st === 'show') { const s = Math.max(0, this.len - 0.45); pos = out(1.95 + s * 0.9, 1.15, FLOOR + 1.62); look = out(0.2, 0, FLOOR + 1.2); fov = 46; k = 3.4; }
    else { const r = this.f?.r ?? 8; pos = lean(out(-2.1, -0.8, FLOOR + 2.4), r, A); look = out(r * 0.72, 0, LEVEL + 0.5, OUT + (this.f?.a ?? 0)); fov = 58 - clamp01((r - 5) / 12) * 19; }
    this.camera(dt, pos, look, fov, k);
  }
}
const swap = ([x, y], h) => [x, h, y];

// ---------------------------------------------------------------- the tackle: a spinning rod with its reel, and a float
function makeGear(useSun) {
  const mat = (color, roughness, metalness = 0) => { const m = new THREE.MeshStandardMaterial({ color, roughness, metalness }); useSun(m); return m; };
  const cork = mat(0xb98a58, 0.85), black = mat(0x17191c, 0.4, 0.2), steel = mat(0xb9bec4, 0.28, 0.8), red = mat(0xd8261c, 0.35), white = mat(0xf3f1ea, 0.4), thread = mat(0xe6ead9, 0.6);
  const mesh = (geo, m, parent) => { const o = new THREE.Mesh(geo, m); o.castShadow = true; parent.add(o); return o; }, cyl = (r, r2, h, y) => new THREE.CylinderGeometry(r2, r, h, 14).translate(0, y, 0);
  // the handle and the reel: +y along the rod, the reel hanging towards -z, its crank to the left, -x
  const reel = new THREE.Group();
  mesh(cyl(0.0135, 0.0125, BUTT - 0.08, -BUTT / 2 - 0.03), cork, reel); mesh(cyl(0.016, 0.016, 0.03, -BUTT), black, reel); mesh(cyl(0.012, 0.012, 0.12, 0), black, reel); mesh(cyl(0.014, 0.009, 0.13, 0.125), cork, reel); mesh(cyl(0.0125, 0.0125, 0.012, 0.058), steel, reel);
  mesh(new THREE.BoxGeometry(0.012, 0.022, 0.075).translate(0, 0.02, -0.045), black, reel); mesh(new THREE.SphereGeometry(0.028, 16, 12).scale(0.85, 1.25, 0.95).translate(0, 0.035, -0.095), black, reel);
  mesh(cyl(0.024, 0.024, 0.03, 0.09).translate(0, 0, -0.095), thread, reel); for (const y of [0.074, 0.107]) mesh(cyl(0.028, 0.028, 0.005, y).translate(0, 0, -0.095), steel, reel); mesh(new THREE.TorusGeometry(0.036, 0.0022, 6, 18, Math.PI).rotateY(Math.PI / 2).translate(0, 0.095, -0.095), steel, reel);
  const crank = new THREE.Group(); crank.position.set(-0.024, 0.035, -0.095); crank.scale.x = -1; reel.add(crank);
  mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.035, 8).rotateZ(Math.PI / 2).translate(0.016, 0, 0), steel, crank); mesh(new THREE.BoxGeometry(0.005, 0.05, 0.008).translate(0.034, 0.022, 0), steel, crank); mesh(new THREE.CapsuleGeometry(0.0085, 0.02, 4, 10).rotateZ(Math.PI / 2).translate(0.052, 0.045, 0), black, crank);
  // the blank: a tapering tube along a curve made anew each frame, and its line guides
  const SIDES = 7, geo = new THREE.BufferGeometry(), count = (RINGS + 1) * SIDES, idx = []; geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3)); geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < SIDES; j++) { const a = i * SIDES + j, b = i * SIDES + (j + 1) % SIDES; idx.push(a, b, a + SIDES, b, b + SIDES, a + SIDES); } geo.setIndex(idx);
  const rod = new THREE.Group(), blank = mesh(geo, black, rod); blank.frustumCulled = false; black.side = THREE.DoubleSide;
  const guides = [0.3, 0.5, 0.67, 0.81, 0.92, 1].map((s, i) => { const o = mesh(new THREE.TorusGeometry(0.017 - i * 0.0024, 0.0018, 6, 14).rotateX(Math.PI / 2), steel, rod); o.userData.s = s; return o; });
  // the float: a pear on a thin stem, red above and white below, as big as is easily seen
  const float = new THREE.Group(); float.scale.setScalar(1.6); mesh(new THREE.SphereGeometry(0.042, 18, 12, 0, 7, 0, Math.PI / 2).scale(1, 1.35, 1), red, float); mesh(new THREE.SphereGeometry(0.042, 18, 12, 0, 7, Math.PI / 2, Math.PI / 2).scale(1, 1.8, 1), white, float); mesh(cyl(0.006, 0.005, 0.15, 0.12), red, float); mesh(cyl(0.0075, 0.0075, 0.03, 0.18), white, float); mesh(cyl(0.004, 0.004, 0.09, -0.11), black, float);
  const at = new THREE.Vector3(), was = new THREE.Vector3(), t = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), down = new THREE.Vector3();
  const along = (s, P, D, S, b, o) => o.copy(P).addScaledVector(D, ROD * (s - 0.3 * b * b * s ** 2.6)).addScaledVector(S, ROD * 0.62 * b * s ** 2.4);
  return { rod, reel, float,
    pose(P, D, U, turn) { reel.position.copy(P); v.crossVectors(D, U).normalize(); reel.quaternion.setFromRotationMatrix(_m.makeBasis(v, D, u.crossVectors(v, D))); down.copy(u).negate(); crank.rotation.x = turn; },
    bend(P, D, S, b) {
      const p = geo.attributes.position, n = geo.attributes.normal;
      for (let i = 0; i <= RINGS; i++) {
        const s = i / RINGS, r = 0.0075 - 0.0058 * s; along(s, P, D, S, b, at); along(s + 0.01, P, D, S, b, was); t.subVectors(was, at).normalize(); u.crossVectors(t, down).normalize(); v.crossVectors(t, u);
        for (let j = 0; j < SIDES; j++) { const a = j / SIDES * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), k = i * SIDES + j; n.setXYZ(k, u.x * c + v.x * q, u.y * c + v.y * q, u.z * c + v.z * q); p.setXYZ(k, at.x + n.getX(k) * r, at.y + n.getY(k) * r, at.z + n.getZ(k) * r); }
      }
      p.needsUpdate = n.needsUpdate = true;
      for (const o of guides) { const s = o.userData.s; along(s, P, D, S, b, o.position); along(s + 0.01, P, D, S, b, was); t.subVectors(was, o.position).normalize(); o.quaternion.setFromUnitVectors(UP, t); o.position.addScaledVector(down, s === 1 ? 0 : 0.02 - s * 0.012); }
      return along(1, P, D, S, b, at);
    } };
}
