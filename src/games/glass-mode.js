// Playing the glass bridge: a game mode (like src/modes/free-roam.js) from being taken up to the cafeteria roof until
// you are back on the ground. You walk on the decks and on the glass as usual (never off an edge: nobody steps off by
// accident), F throws a stone from the shop at the outlined panel to find out whether it holds, and Space jumps to the panel you are facing, or the one the movement keys point at; it is outlined.
// A jump is a real one (leap() in shared/games/glass.js): the knees bend, the legs push off once, and from then on only
// gravity acts, so there is no steering in the air. Landing on glass nobody has stood on, you wait for the server's word
// (it alone knows which panels hold): a ding, or the glass gives way and you fall: a real fall (src/tumble.js), and up again from
// where you came to lie.
import { copyState, KEY } from '../../shared/sim.js';
import { angleTo, clamp } from '../../shared/math.js';
import { Vector3 } from 'three';
import { Tumble } from '../tumble.js';
import * as G from '../../shared/games/glass.js';

const WEST = -Math.PI / 2, ALL = 511, WALK = KEY.USE | KEY.RUN | KEY.JUMP | KEY.CLIMB; // keys taken away: all, or all but walking
const CROUCH = 0.14;  // s the knees bend before the push-off
const CARRY = 0.35;   // of the speed over the ground is left after landing: the legs take up the rest
const EARLY = 0.3;    // s a press of Space that came a little too soon is remembered
const EDGE = 0.12;    // m from an edge that the middle of the foot stops, walking

export class GlassMode {
  // g: { player, hud, audio, audioEnv, view (GlassView), sfx, started(), prompt(text), fell(), stones(), toss(row, side) }
  constructor(g) { this.g = g; }

  // st: deck | stand (on a panel) | crouch | air | finish | fall
  enter() {
    const P = this.g.player;
    this.st = 'deck'; this.row = -1; this.side = -1; this.leap = null; this.wait = 0; this.waited = 0; this.beat = 0; this.asked = 0; this.tossed = -Infinity; this.tumble = null; P.low = false;
    P.mask = WALK; P.yaw = WEST + Math.PI; // looking along the bridge
    P.bound = s => this.keepOn(s);
    this.g.hud.layer.style.visibility = 'hidden'; // no building names in the way
  }
  // back on the panel I was on, after losing the connection
  standOn(row, side) { this.st = 'stand'; this.row = row; this.side = side; this.leap = null; this.wait = 0.12; this.waited = 0; }
  // whether I am up here and playing already (the server may tell me to go up more than once)
  up() { return this.st !== 'fall' && this.g.player.sim.h > G.START.h - 3; }
  exit() { const P = this.g.player; P.mask = 0; P.bound = null; this.tumble = null; P.low = false; this.g.hud.layer.style.visibility = ''; this.g.view.mark(null); this.g.prompt(''); }

  // Space: a jump. Returns whether the key was used.
  key(e) {
    if (e.code === 'KeyF') { if (!e.repeat) this.toss(); return true; }
    if (e.code !== 'Space') return false;
    if (!e.repeat) this.asked = EARLY; // update() jumps, now or as soon as I am ready
    return true;
  }
  /** whether I can jump now */
  ready() { return this.g.started() && (this.st === 'deck' || this.st === 'stand' && this.wait <= 0); }

  // Which way I mean to go: where the movement keys point, else where I look.
  aim() {
    const P = this.g.player, k = P.held(), f = (k & KEY.FWD ? 1 : 0) - (k & KEY.BACK ? 1 : 0), r = (k & KEY.RIGHT ? 1 : 0) - (k & KEY.LEFT ? 1 : 0);
    const fx = -Math.sin(P.yaw), fy = Math.cos(P.yaw);
    return f || r ? [fx * f + fy * r, fy * f - fx * r] : [fx, fy];
  }
  target() { const s = this.g.player.sim, [dx, dy] = this.aim(); return G.target(s.x, s.y, this.row, this.side, dx, dy); }

  // F: a stone at the outlined panel, if it is in the next row and nobody knows yet which one holds there. The server says
  // whether I had one, and what it finds (server/games.js); until its answer (tossed) there is no throwing another.
  canToss(to) { return !!to && this.g.stones() > 0 && to.row === this.row + 1 && to.row < G.ROWS && !this.g.view.found(to.row) && performance.now() - this.tossed > 4000; }
  toss() {
    if (!this.ready()) return;
    const to = this.target(); if (!this.canToss(to)) return;
    this.tossed = performance.now(); this.g.toss(to.row, to.side);
  }

  crouch() {
    const P = this.g.player; this.asked = 0;
    this.to = this.target(); // nothing within reach that way: a jump on the spot
    this.st = 'crouch'; this.t = 0; P.mask = ALL; P.char.dipV = 5;
  }
  takeOff() {
    const { x, y, h } = this.g.player.sim;
    this.leap = G.leap({ x, y, h }, this.to || { x, y, h }); this.st = 'air'; this.t = 0;
  }

  update(dt, real) {
    const { player: P, hud, audio, sfx, view } = this.g;
    if (this.asked > 0) { if (this.ready()) this.crouch(); else this.asked -= real; }
    if (this.st === 'air') this.fly(dt, real);
    else {
      P.update(real);
      if (this.st === 'crouch' && (this.t += real) >= CROUCH) this.takeOff();
      if (this.st === 'stand' && this.wait > 0) {
        this.wait -= real; this.waited += real; if ((this.beat -= real) <= 0) { this.beat = 0.62; sfx.beat(0.12); }
        if (this.wait <= 0) P.mask = WALK;
      }
      if (this.st === 'fall' ? !this.falling(real) : P.h < 0.3) { this.g.fell(); return; }
    }
    const to = this.ready() ? this.target() : null;
    view.mark(to && to.row < G.ROWS ? to : null);
    const n = this.g.stones(), stone = this.canToss(to) ? `<kbd>F</kbd>test it with a stone (${n} left) · ` : '';
    this.g.prompt(this.st === 'deck' && !this.g.started() ? 'Wait for the start…'
      : this.st === 'stand' && this.wait > 0 ? (this.waited > 2.5 ? 'Waiting for the server…' : '')
      : !this.ready() ? '' : !to ? '<kbd>W</kbd>step closer, facing the next panel'
      : stone ? `${stone}<kbd>Space</kbd>jump`
      : this.row < 1 ? '<kbd>Space</kbd>jump to the outlined panel · look or walk left and right to choose' : '<kbd>Space</kbd>jump');
    hud.update(P);
    audio.update(dt, { ...this.g.audioEnv(), roll: 0, engine: null });
  }
  // Called after every step on foot: nobody walks off the open end of a deck, or off a panel.
  keepOn(s) {
    if (this.st === 'fall' || this.st === 'air') return;
    const R = this.st === 'finish' ? { ...G.FINISH, x0: -Infinity } : this.row < 0 ? { ...G.START, x1: Infinity } : G.panel(this.row, this.side);
    const x = clamp(s.x, R.x0 + EDGE, R.x1 - EDGE), y = clamp(s.y, R.y0 + EDGE, R.y1 - EDGE);
    if (x !== s.x) { s.x = x; s.vx = 0; } if (y !== s.y) { s.y = y; s.vy = 0; }
    s.speed = Math.min(s.speed, Math.hypot(s.vx, s.vy) + 0.05); // no walking on the spot
  }
  // in the air: exactly where the push-off sends me
  fly(dt, real) {
    const P = this.g.player, s = P.sim, L = this.leap; this.t = Math.min(L.time, this.t + real);
    Object.assign(s, G.along(L, this.t), { vx: L.vx, vy: L.vy, vz: L.vz - G.GRAVITY * this.t, speed: Math.hypot(L.vx, L.vy) });
    if (s.speed > 0.1) s.heading += angleTo(s.heading, Math.atan2(L.vx, -L.vy)) * (1 - Math.exp(-real * 12));
    if (this.t >= L.time) this.land();
    P.prev = copyState(s); P.acc = 0; P.show(dt); P.updateCamera(dt);
  }
  land() {
    const P = this.g.player, s = P.sim, { row, side } = this.to || this;
    this.leap = null; this.row = row; this.side = side;
    if (row >= 0 && row < G.ROWS && this.g.view.item(row, side).state === 'broken') { this.fall(); return; } // it went while I was in the air
    s.vx *= CARRY; s.vy *= CARRY; s.vz = 0; this.g.sfx.thud(0.8); // the character's knees give by themselves (src/character.js)
    if (row < 0 || row >= G.ROWS) { this.st = row < 0 ? 'deck' : 'finish'; P.mask = WALK; return; }
    this.st = 'stand'; this.waited = 0; P.mask = ALL;
    if (this.g.view.item(row, side).state === 'safe') this.wait = 0.12;
    else { this.wait = Infinity; this.beat = 0; this.g.sfx.creak(); } // until the server says whether it holds, however slow the network
  }
  // the server's word on a panel
  verdict(row, side, state) {
    if (row !== this.row || side !== this.side || this.st !== 'stand' && this.st !== 'crouch') return;
    if (state === 'broken') this.fall();
    else if (this.wait > 0.12) { this.wait = 0.12; this.g.sfx.ding(); }
  }
  // all the glass goes: whoever is on it, or in the air over it, goes too
  shatter() {
    if (this.st === 'air' ? this.to && !(this.to.row >= G.ROWS && this.g.player.sim.x < G.FINISH.x1) // over the far deck already: safe
      : (this.st === 'stand' || this.st === 'crouch') && this.row >= 0) this.fall();
  }
  // Down to the plaza, with whatever speed I had.
  fall() {
    const P = this.g.player, s = P.sim; this.st = 'fall'; this.leap = null; P.mask = ALL;
    this.speed = [s.vx, s.vy]; s.vx = s.vy = 0; // the body has it from here on, and I am where it is
  }
  // Every frame of it, once I have been drawn standing where I am. Returns whether there is more to come.
  falling(dt) {
    const P = this.g.player, s = P.sim, T = this.tumble ??= tumble(P.char, P.col, ...this.speed, this.g.sfx), more = T.update(dt, s.heading);
    if (T.up < 0) { const h = T.hips(), [x, y] = P.col.resolve(h.x, -h.z, 0.3, false, s.h); s.x = P.prev.x = x; s.y = P.prev.y = y; }
    else s.heading = P.prev.heading = T.heading;
    P.low = T.down && (T.up < 0 || T.up < 1.2); return more;
  }
}
// Someone begins to fall, at vx, vy (map, m/s). The plaza is what they land on: the rest of the bridge is out of reach.
export const tumble = (A, col, vx, vy, sfx, loud = 1) => new Tumble(A, new Vector3(vx, 0, -vy), (x, z, y) => col.floor(x, -z, Math.min(y, G.START.h - 3)), () => { if (loud > 0) { sfx.thud(2.2 * loud); if (loud > 0.5) sfx.smack(); } });
