// Playing the glass bridge: a game mode (like src/modes/free-roam.js) from being taken up to the cafeteria roof until
// you are back on the ground. On the decks you walk as usual. On the bridge you only jump: Q (or A, ←) to the left
// panel of the next row, E (or D, →) to the right one, facing the auditorium. Landing on glass nobody has stood on,
// you wait for the server's word (it alone knows which panels hold): a ding, or the glass gives way and you fall.
import { copyState, KEY } from '../../shared/sim.js';
import { lerp } from '../../shared/math.js';
import * as G from '../../shared/games/glass.js';

const HOP = 0.55, WEST = -Math.PI / 2, ALL = 255;

export class GlassMode {
  // g: { player, hud, audio, audioEnv, view (GlassView), sfx, started(), prompt(text), fell() }
  constructor(g) { this.g = g; }

  enter() {
    const P = this.g.player;
    this.st = 'deck'; this.row = -1; this.side = -1; this.hop = null; this.wait = 0; this.beat = 0;
    P.mask = KEY.USE; P.yaw = WEST + Math.PI; // looking along the bridge
  }
  // back on the panel I was on, after losing the connection
  standOn(row, side) { this.st = 'stand'; this.row = row; this.side = side; this.hop = null; this.wait = 0.12; }
  // whether I am up here and playing already (the server may tell me to go up more than once)
  up() { return this.st !== 'fall' && this.g.player.sim.h > G.START.h - 3; }
  exit() { this.g.player.mask = 0; this.g.prompt(''); }

  // Q E A D ← →: a jump, where one can be made. Returns whether the key was used.
  key(e) {
    const left = ['KeyQ', 'KeyA', 'ArrowLeft'].includes(e.code), right = ['KeyE', 'KeyD', 'ArrowRight'].includes(e.code);
    if (!left && !right || e.repeat) return false;
    const atEdge = this.st === 'deck' && this.atEdge(), onGlass = this.st === 'stand' && this.wait <= 0;
    if (!atEdge && !onGlass) return this.st === 'stand' || this.st === 'hop'; // on the glass the keys are only for jumping
    if (atEdge && (e.code === 'KeyA' || e.code === 'KeyD')) return false; // on the deck A and D still walk
    if (!this.g.started()) return true;
    this.jump(left ? 0 : 1); return true;
  }
  atEdge() { const P = this.g.player; return G.onStart(P.x, P.y, P.h) && P.x < G.START.x0 + 1.3; }

  jump(side) {
    const P = this.g.player, next = this.row + 1;
    const to = next < G.ROWS ? G.centre(G.panel(next, side)) : { x: G.FINISH.x1 - 1.0, y: side ? 0.9 : -0.9, h: G.FINISH.h };
    this.hop = { from: { x: P.x, y: P.y, h: P.h }, to, t: 0, row: next, side }; this.st = 'hop';
  }

  update(dt, real) {
    const { player: P, hud, audio, sfx } = this.g;
    if (this.st === 'hop') {
      const H = this.hop; H.t = Math.min(1, H.t + real / HOP);
      const k = H.t, arc = Math.sin(Math.PI * k) * 0.75;
      this.place(lerp(H.from.x, H.to.x, k), lerp(H.from.y, H.to.y, k), lerp(H.from.h, H.to.h, k) + arc, 3, dt);
      if (k >= 1) this.land();
    } else if (this.st === 'stand') {
      const c = G.centre(G.panel(this.row, this.side)); this.place(c.x, c.y, c.h, 0, dt);
      if (this.wait > 0) { this.wait -= real; this.waited += real; if ((this.beat -= real) <= 0) { this.beat = 0.62; sfx.beat(0.12); } }
    } else {
      P.update(real);
      if (this.st !== 'fall') this.onDeck();
      if (P.h < 0.3 || this.st === 'fall' && P.sim.vz === 0 && P.h < G.START.h - 3) { this.g.fell(); return; }
    }
    this.g.prompt(this.st === 'deck' && this.atEdge() ? (this.g.started() ? '<kbd>Q</kbd>left panel <kbd>E</kbd>right panel' : 'Wait for the start…')
      : this.st !== 'stand' ? '' : this.wait <= 0 ? '<kbd>Q</kbd>left <kbd>E</kbd>right' : this.waited > 2.5 ? 'Waiting for the server…' : '');
    hud.update(P, dt);
    audio.update(dt, { ...this.g.audioEnv(), roll: 0, engine: null });
  }
  // The decks have no railing towards the bridge: walking, you stop at the edge rather than fall (you jump from there).
  onDeck() {
    const s = this.g.player.sim, D = this.st === 'finish' ? G.FINISH : G.START; if (Math.abs(s.h - D.h) > 0.8) return;
    if (this.st === 'finish') { if (s.x > D.x1 - 0.3) { s.x = D.x1 - 0.3; s.vx = Math.min(0, s.vx); } } else if (s.x < D.x0 + 0.3) { s.x = D.x0 + 0.3; s.vx = Math.max(0, s.vx); }
  }
  // put the student exactly here, facing along the bridge
  place(x, y, h, speed, dt) {
    const P = this.g.player, s = P.sim;
    Object.assign(s, { x, y, h, vx: 0, vy: 0, vz: 0, heading: WEST, speed });
    P.prev = copyState(s); P.acc = 0; P.show(dt); P.updateCamera(dt);
  }
  land() {
    const H = this.hop; this.hop = null;
    if (H.row >= G.ROWS) { this.st = 'finish'; this.row = G.ROWS; this.g.player.mask = KEY.USE; this.g.player.prev = copyState(this.g.player.sim); return; }
    this.row = H.row; this.side = H.side;
    const it = this.g.view.item(H.row, H.side);
    if (it.state === 'broken') { this.fall(); return; }
    this.st = 'stand'; this.waited = 0;
    if (it.state === 'safe') this.wait = 0.12;
    else { this.wait = Infinity; this.beat = 0; this.g.sfx.creak(); } // until the server says whether it holds, however slow the network
  }
  // the server's word on a panel
  verdict(row, side, state) {
    if (this.st !== 'stand' || row !== this.row || side !== this.side) return;
    if (state === 'broken') this.fall();
    else if (this.wait > 0.12) { this.wait = 0.12; this.g.sfx.ding(); }
  }
  shatter() { if (this.st === 'stand' || this.st === 'hop') this.fall(); }
  fall() {
    const P = this.g.player; this.st = 'fall'; this.hop = null;
    P.mask = ALL; P.sim.vz = 0; P.prev = copyState(P.sim);
  }
}
