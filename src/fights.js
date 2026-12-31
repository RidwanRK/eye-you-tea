// Fighting and falling, on this computer: my life under the minimap, striking (a left click; scrolling
// goes through bare hands and the weapons I own), and what one sees of everybody else's blows and falls. The game server keeps
// everyone's life and has the last word on every blow (server/fights.js; the numbers: shared/fight.js). A crash on my own
// motorbike makes me fall at once, and the server says what it cost. Without the server there is nobody to hit, but walls
// are as hard: then the life is counted here.
import { angleTo, clamp } from '../shared/math.js';
import { leaveBike } from '../shared/sim.js';
import { ARMS, LIFE, OUT, SAFE, SEATED, WAKE, armOf, crashHarm } from '../shared/fight.js';
import { wallet } from './coins.js';
import { weapon, inHand, carryArm, strikeArm, blowTime, flinch } from './weapons.js';
import { knockDown, knockOut } from './modes/fallen.js';

const HEAR = 45;          // m from which a blow can be heard
const FRONT = 1.05;       // rad to either side of where I face that a blow reaches
const LOCK = 1.3;         // m beyond its reach that I still turn towards someone
const LATE = 3000;        // ms after the server should have woken me up that I get up by myself
const SOON = 5;           // s in which a fall that has been told of, and the state saying so, are the same one
const NOTCH = 40, PAUSE = 150; // how much scrolling (px) is one step through the weapons, and ms between two steps: a touchpad sends a stream of small ones
const forward = a => [Math.sin(a), -Math.cos(a)];
const called = n => armOf(n).name.replace(/ \(.*/, '').toLowerCase().replace('t-square', 'T-square');
const a = word => `${/^[aeiou]/.test(word) ? 'an' : 'a'} ${word}`;

export class Fights {
  // g: { net, player, others, games, shop, emotes, fallen (src/modes/fallen.js), pillion, col, hud, toast, $, setMode, getMode, freeRoam, breakable: modes that a fall ends }
  constructor(g) {
    this.g = g; this.life = LIFE; this.out = 0; this.linked = false; // life: as the server last told; out: when I get up by myself, 0 if not knocked out
    this.wish = 0; this.held = null; this.next = 0; this.blow = null; this.flinched = null; this.safe = 0; this.shown = ''; this.rolled = 0; this.turned = 0; this.left = false; // left: which fist it was
    this.seen = new Map(); // id -> what the others are doing: { o, blow, flinch, T, fell, mesh }
    this.el = { box: g.$('life'), bar: g.$('lifeBar'), n: g.$('lifeN') };
    g.net.onFight = m => this.hear(m); g.net.onArms = m => wallet.armed(m);
    g.player.onCrash = c => this.crash(c);
  }
  get sfx() { return this.g.games.sfx; }
  /** the weapon I have out, by its number; 0: none */
  get arm() { return wallet.arms.includes(this.wish) ? this.wish : 0; }
  get down() { return this.g.getMode() === this.g.fallen; }
  /** whether it is in my hand just now, and seen there: not with food, on a motorbike, in a game, or while doing something else with the hands */
  get inHand() {
    const { player: P, shop, getMode, freeRoam, fallen } = this.g, m = getMode();
    return !P.riding && !P.carried && !P.mount && !P.emote && !P.sim.climb && !shop.holding && (m === freeRoam || m === fallen) ? (this.blow ? this.blow.n : this.arm) : 0; // a blow is finished with what it was begun with
  }

  // ---------------------------------------------------------------- striking
  // the mouse wheel: down for the next weapon, up for the one before
  scroll(e) {
    if (this.g.getMode() !== this.g.freeRoam || !e.deltaY) return;
    const now = performance.now(), by = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
    if (now - this.turned < PAUSE) return;
    this.rolled = this.rolled * by < 0 ? by : this.rolled + by; if (Math.abs(this.rolled) < NOTCH) return;
    this.rolled = 0; this.turned = now; this.change(Math.sign(by));
  }
  change(way) {
    const have = [0, ...[...wallet.arms].sort((a, b) => a - b)];
    if (have.length < 2) { this.g.toast('No weapons yet. The CDS and the Rocket sell them', 3500); return; }
    this.draw(have[(have.indexOf(this.arm) + way + have.length) % have.length]);
  }
  draw(n) { this.wish = n; this.g.toast(armOf(n).name, 1500); }
  // Whom a blow would land on, or who I turn to: the nearest within r metres and `wide` radians of heading a.
  target(a, r, wide) {
    const { net, player: P, pillion, col } = this.g, s = P.sim; let best = null, least = Infinity;
    for (const p of net.peers.values()) {
      const q = p.s; if (!p.play || !q || q.solo || q.down || q.life === 0 || pillion.isPassenger(p.id) || Math.abs(q.h - s.h) > 1.1) continue;
      const dx = q.x - s.x, dy = q.y - s.y, d = Math.hypot(dx, dy), off = d < 0.35 ? 0 : Math.abs(angleTo(a, Math.atan2(dx, -dy))); if (d > r || off > wide || d + off * 0.6 >= least) continue;
      const to = q.sit ? d - SEATED : d; let wall = false; for (let k = 0.3; k < to && !wall; k += 0.25) wall = col.blocked(s.x + dx * k / d, s.y + dy * k / d, 0.02, Math.max(s.h, q.h));
      if (!wall) { best = p; least = d + off * 0.6; }
    }
    return best;
  }
  strike() {
    const { player: P, getMode, freeRoam, net, shop, emotes, toast } = this.g, now = performance.now();
    if (getMode() !== freeRoam || P.riding || P.mount || P.typing || P.sim.climb || now < this.next) return;
    if (shop.holding) { toast('Your hands are full: finish that first', 2000); return; }
    emotes.stop(); P.emote = 0;
    const n = this.arm, W = armOf(n), look = P.yaw + Math.PI, near = this.target(look, W.reach + LOCK, 1.5) || this.target(P.sim.heading, W.reach + LOCK, 1.2);
    this.next = now + W.every; this.blow = { n, t: 0, left: this.left = !n && !this.left, done: false, id: near?.id || 0, a: look };
    this.sfx.swing(n ? 0.6 + W.harm / 60 : 0.5);
    net.fight({ swing: 1, w: n });
  }
  // every frame of my blow, before the arm is drawn: turning to them, and whether it lands
  striking(dt) {
    const B = this.blow; if (!B) return; const { player: P, net, others } = this.g, s = P.sim, W = armOf(B.n); B.t += dt;
    if (!B.done) {
      const q = net.peers.get(B.id)?.s; if (q) B.a = Math.atan2(q.x - s.x, s.y - q.y);
      const turn = angleTo(s.heading, B.a) * (1 - Math.exp(-dt * 16)); s.heading += turn; P.prev.heading += turn;
      if (B.t >= W.at) {
        B.done = true; const hit = this.target(s.heading, W.reach, FRONT);
        if (hit) { net.sayWhere(); net.fight({ hit: hit.id }); this.thump(B.n, 1); const o = others.shown.get(hit.id); if (o && !this.of(hit.id, o).T) this.of(hit.id, o).flinch = this.lean(o.a, ...forward(s.heading)); } // sayWhere: so that it judges me where I stand
      }
    }
    if (B.t >= blowTime(B.n)) this.blow = null;
  }
  // what being hit with it sounds like
  thump(n, v) { const k = n ? ARMS[n - 1].key : ''; if (v <= 0.02) return; this.sfx.smack(n ? 0.9 * v : 0.7 * v); if (['bat', 'hockey', 'lathi'].includes(k)) { this.sfx.bat(0.5 * v); this.sfx.thud(1.4 * v); } else if (k === 'metre' || k === 'tsquare') this.sfx.slap(v); }

  // ---------------------------------------------------------------- crashes, and being hurt
  // My motorbike has met something too hard, or somebody's motorbike has met me. c: { v, id?, dx?, dy? }: how fast, who, and which way that throws me.
  crash({ v, id, dx, dy }) {
    const { getMode, freeRoam, player: P, net, col, fallen } = this.g, s = P.sim, now = performance.now();
    if (getMode() !== freeRoam || now < this.safe) return;
    const rode = s.ride; net.fight(id ? { crash: v, with: id } : { crash: v }); this.sfx.crash(clamp(v / 14, 0.4, 1));
    let how; const k = Math.min(v, 16);
    if (id) how = { vx: dx * k * (rode ? 0.25 : 0.5), vy: dy * k * (rode ? 0.25 : 0.5), up: 1.2 + k * 0.1 };
    else { // over the handlebars where there is only something low in the way, back off a wall
      const [fx, fy] = forward(s.heading), open = !col.blocked(s.x + fx * 1.3, s.y + fy * 1.3, 0.3, s.h + 0.9), f = open ? 0.45 * k : -1.6; how = { vx: fx * f, vy: fy * f, up: open ? 2.4 : 1.6 };
    }
    let out = false; if (!net.canChat) out = this.hurt(Math.max(0, this.life - crashHarm(v, !rode)));
    fallen.fall(how, out);
  }
  // I have this much life left. Returns whether that is none.
  hurt(life) {
    this.life = life; this.g.games.flash?.();
    if (life > 0) return false;
    this.out = performance.now() + OUT + (this.g.net.canChat ? LATE : 0); return true;
  }
  // the server: { ev: 'life' | 'swing' | 'harm' | 'wake', … }; null: the connection is lost (or was not made: that is told too)
  hear(m) {
    const { net, others, player: P, games } = this.g;
    if (!m) { if (!this.linked) return; this.linked = false; this.life = LIFE; if (this.out) this.out = performance.now() + 1500; return; }
    if (m.ev === 'wake') { this.wake(m); return; }
    if (m.ev === 'life') { this.life = m.life; return; } // on coming in, and after every bite
    const o = others.shown.get(m.id), far = o ? clamp(1 - Math.hypot(o.x - P.x, o.y - P.y) / HEAR, 0, 1) : 0;
    if (m.ev === 'swing') { if (o && armOf(m.w)) { const f = this.of(m.id, o); f.blow = { n: m.w, t: 0, left: !m.w && !f.left }; f.left = f.blow.left; this.sfx.swing(far * far * 0.6); } return; }
    if (m.ev !== 'harm') return;
    const me = net.id, who = id => net.peers.get(id)?.name || 'Someone', dx = +m.dx || 0, dy = +m.dy || 0;
    if (m.id === me) {
      const out = this.hurt(m.life); if (m.why === 'hit') { this.thump(m.w, 1); if (!m.fell) this.shove(dx, dy); }
      if (out) games.caption('Knocked out', m.by ? `${who(m.by)} ${m.why === 'hit' ? (m.w ? `with ${a(called(m.w))}` : 'with bare fists') : 'on the road'} · you wake up at the Medical Centre` : 'You wake up at the Medical Centre', OUT, 'red');
      if (m.fell) this.fell(m, dx, dy); net.sayWhere(); return; // so that others see it at once
    }
    if (m.by === me && m.out) this.g.toast(`You knocked out ${who(m.id)}${m.why === 'hit' && m.w ? ` with ${a(called(m.w))}` : ''}`, 3500);
    if (!o) return; const f = this.of(m.id, o);
    if (m.why === 'hit' && m.by !== me) this.thump(m.w, far * far); else if (m.why === 'crash' && m.by !== me) this.sfx.crash(far * far * 0.8);
    if (m.fell) this.topple(f, m, dx, dy, far); else if (!f.flinch) f.flinch = this.lean(o.a, dx, dy);
  }
  // a blow that goes dx, dy over the map, for someone facing a
  lean(a, dx, dy) { const [fx, fy] = forward(a); return { t: 0, left: dy * fx - dx * fy, ahead: dx * fx + dy * fy }; }
  shove(dx, dy) { const s = this.g.player.sim; this.flinched = this.lean(s.heading, dx, dy); if (!s.ride && this.g.getMode() === this.g.freeRoam) { s.vx += dx * 2.2; s.vy += dy * 2.2; } }
  // how hard one is thrown by what the server tells of
  thrown(m, dx, dy) { const k = m.why === 'crash' ? (m.by ? 1.5 + m.n * 0.07 : 1.6) : m.out ? 2.4 : 2; return { vx: dx * k, vy: dy * k, up: m.why === 'crash' ? 2 : 1.3, blow: m.why === 'hit' && m.out ? [dx, dy] : null }; }
  fell(m, dx, dy) {
    const { fallen, getMode, freeRoam, breakable } = this.g, mode = getMode();
    if (mode === fallen) { if (m.out) fallen.fall(this.thrown(m, dx, dy), true); return; } // fallen by myself, a moment ago
    if (mode === freeRoam || breakable.includes(mode)) { this.blow = null; fallen.fall(this.thrown(m, dx, dy), !!m.out); }
  }
  // On my feet again: at the Medical Centre with what I rode last, or where I am, if a game has taken me elsewhere meanwhile.
  wake(m) {
    const { player: P, setMode, freeRoam, fallen, getMode, net, games, col } = this.g; this.life = LIFE; this.out = 0;
    if (!Number.isFinite(m.x)) return;
    if (getMode() === fallen || this.g.breakable.includes(getMode())) setMode(freeRoam); if (getMode() !== freeRoam) return;
    leaveBike(P.sim, WAKE.bike, col); P.setDown(m.x, m.y, m.h || 0); P.sim.heading = P.prev.heading = m.a || 0; P.faceSpawn(); P.show(0); P.updateCamera(0);
    net.sayWhere(); games.caption('Back on your feet', `At the Medical Centre, your ${P.sim.bike.kind === 'cycle' ? 'bicycle' : 'motorbike'} beside you`, 3500, 'green');
  }

  // ---------------------------------------------------------------- everyone else
  of(id, o) { let f = this.seen.get(id); if (!f || f.o !== o) { this.drop(id); this.seen.set(id, f = { o, blow: null, flinch: null, T: null, fell: Infinity, was: false, mesh: null, left: false }); } return f; }
  drop(id) { this.seen.get(id)?.mesh?.removeFromParent(); this.seen.delete(id); }
  topple(f, m, dx, dy, far) { const { vx, vy, up, blow } = this.thrown(m, dx, dy), thud = () => { if (far > 0.05) this.sfx.thud(2 * far); }; f.blow = f.flinch = null; f.fell = 0; f.T = blow && !f.o.riding ? knockOut(f.o.c, this.g.col, ...blow, thud) : knockDown(f.o.c, this.g.col, vx, vy, up, thud); }
  watch(dt) {
    const { others } = this.g;
    for (const [id, o] of others.shown) {
      const s = o.p.s; if (!s.arm && !s.down && !this.seen.has(id)) continue;
      const f = this.of(id, o); f.fell += dt;
      if (s.down && !f.was && !f.T && f.fell > SOON) { this.topple(f, { why: 'hit', out: s.life === 0 }, 0, 0, 0); f.T.lie?.(); } f.was = !!s.down; // down without a word: they only just came near, or it cost them nothing
      if (f.T) {
        o.mount = null;
        const h = f.T.hips(); f.T.stay = s.life === 0 && f.fell < OUT / 1000 + 2;
        if (f.T.up < 0 && Math.hypot(h.x - o.x, h.z + o.y) > 7) f.T = null; // taken elsewhere
        else { o.fresh = true; if (f.T.down) o.tall = f.T.up < 1 ? 1 : 1.6; if (!f.T.update(dt, o.a, !s.down && f.fell > 1 && o.v > 0.5)) f.T = null; }
      }
      const n = !o.riding && !o.mount && !(s.food > 0) && !s.sit && !s.emote ? s.arm || 0 : 0;
      if ((f.mesh?.userData.arm || 0) !== n) { f.mesh?.removeFromParent(); f.mesh = n ? weapon(n) : null; if (n) o.c.root.add(f.mesh); }
      if (f.mesh) f.mesh.castShadow = o.shadow;
      if (o.riding || o.mount) f.blow = f.flinch = null;
      if (!f.T && o.posed) {
        if (f.mesh && !f.blow) carryArm(o.c, f.mesh);
        if (f.flinch && !flinch(o.c, f.flinch.t, f.flinch.left, f.flinch.ahead)) f.flinch = null;
        if (f.blow && !strikeArm(o.c, f.blow.n, f.blow.t, f.blow.left)) f.blow = null;
      }
      if (f.blow || f.flinch) { o.fresh = true; for (const k of [f.blow, f.flinch]) if (k) k.t += dt; } // their limbs every frame
      if (f.mesh && (o.posed || f.T)) { if (f.T) o.c.curl('r', 0.95, 0.8); inHand(o.c, f.mesh); }
    }
    for (const [id, f] of this.seen) if (others.shown.get(id) !== f.o) this.drop(id);
  }

  // ---------------------------------------------------------------- every frame, once everyone has been posed
  tick(dt, playing) {
    const { player: P, net, setMode, freeRoam, getMode, fallen } = this.g, now = performance.now(), A = P.char; if (net.canChat) this.linked = true;
    if (this.out && now > this.out) { this.out = 0; if (net.canChat) { this.life = LIFE; if (getMode() === fallen) setMode(freeRoam); P.respawn(); } else this.wake(WAKE); } // no word from the server
    if (getMode() === fallen) this.safe = now + SAFE;
    const n = this.inHand; if ((this.held?.userData.arm || 0) !== n) { this.held?.removeFromParent(); this.held = n ? weapon(n) : null; if (n) A.root.add(this.held); }
    if (this.blow && (getMode() !== freeRoam || P.riding)) this.blow = null;
    if (playing) {
      if (!this.down) {
        if (this.held && !this.blow) carryArm(A, this.held);
        if (this.flinched) { if (P.riding || !flinch(A, this.flinched.t, this.flinched.left, this.flinched.ahead)) this.flinched = null; else this.flinched.t += dt; }
        if (this.blow) { const { n: w, t, left } = this.blow; strikeArm(A, w, t, left); this.striking(dt); }
      } else if (this.held) A.curl('r', 0.95, 0.8);
      if (this.held) inHand(A, this.held);
    }
    this.watch(dt); this.show();
  }
  show() {
    const { box, bar, n } = this.el, life = this.out ? 0 : this.life, key = `${life}`; if (key === this.shown) return; this.shown = key;
    n.textContent = life; bar.style.width = `${life}%`; box.classList.toggle('low', life <= 30);
  }
}
