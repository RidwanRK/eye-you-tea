// The fight between an angler and a hooked fish, without any drawing, so that the tests can play it (tests/fishing.test.js).
// As in fishing games: the fish runs, rests, turns towards you or jumps, and gets tired; you hold to reel in, and lean the
// rod to either side. Everything goes by the tension in the line:
//   reeling against a run, or at the end of the line, pulls it into the red, and there it soon breaks;
//   no tension at all (the fish comes towards you, and you do not reel) and the hook falls out;
//   the rod leaned away from where the fish is running eases the line and tires the fish faster.
import { FISH, sizeOf } from '../../shared/fish.js';

export const RED = 0.85, SLACK = 0.12; // tension: the line breaks above, the hook falls out below
export const AT_HAND = 2.9, SPOOL = 26; // metres: close enough to be lifted out, and the end of the line
const REEL = 1.7; // m/s
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export class Fight {
  // sp, g: the fish (shared/fish.js); r, a: where it is, metres and radians round the angler; free(r, a): is that open water
  constructor(sp, g, r, a, free, random = Math.random) {
    this.k = FISH[sp]; this.random = random; this.free = free; this.r = r; this.a = a;
    this.power = this.k.pull * (0.85 + 0.3 * sizeOf(sp, g));
    this.stamina = 1; this.T = 0.4; this.wear = 0; this.loose = 0; this.secs = 0; this.vr = this.va = 0;
    this.mode = 'rest'; this.left = 0.7; this.side = random() < 0.5 ? -1 : 1; this.away = 0.6; this.strength = 0; this.surge = 0;
  }
  // better not to reel now: it would pull the line into the red. What the screen tells the player to do
  get letGo() { return this.mode === 'jump' || this.T > RED || this.pulled(true) > RED - 0.05; }
  // the tension this comes to, in the end
  pulled(reel, counter = 0) { return this.strength * 0.62 * (1 - 0.18 * counter) + (reel ? 0.28 + this.strength * 0.6 : 0.03) + (this.mode === 'jump' && reel ? 0.45 : 0) + 0.25 * Math.max(0, this.r - SPOOL + 3); }
  rand(a, b) { return a + this.random() * (b - a); }
  // what the fish does next
  turn() {
    const was = this.mode, w = this.k.wild, x = this.random();
    if (this.stamina <= 0.05) { this.mode = 'rest'; this.left = 1; return; }
    if (was === 'run' && x < this.k.jumps) { this.mode = 'jump'; this.left = 0.95; return; }
    if (was === 'run' || was === 'jump') { this.mode = x > 0.78 ? 'in' : 'rest'; this.left = this.mode === 'in' ? this.rand(0.8, 1.5) : this.rand(1.1, 2.3) * (1.25 - 0.7 * w); return; }
    this.run(this.rand(0.1, 1));
  }
  run(away) {
    this.mode = 'run'; this.away = away; this.surge = 0.55; this.left = this.rand(1.2, 2.6) * (0.8 + 0.6 * this.k.wild);
    this.side = this.random() < 0.5 + 0.35 * Math.sign(this.a) * Math.min(1, Math.abs(this.a)) ? -1 : 1; // rather back to open water than on along the wall
  }
  // reel: held; rod: -1 (leaned to smaller angles) .. 1. Returns null, or 'landed', 'snapped', 'lost'.
  step(dt, reel, rod) {
    this.secs += dt; if ((this.left -= dt) <= 0) this.turn();
    const { mode, k } = this, run = mode === 'run', tired = this.stamina <= 0.05;
    const s = this.strength = this.power * (0.4 + 0.6 * this.stamina) * (tired ? 0.25 : { run: 1, rest: 0.32, in: 0.08, jump: 0.7 }[mode]) * (run && this.surge > 0 ? 1 + 0.4 * k.wild : 1); // a run starts with a jerk
    this.surge -= dt;
    const counter = run ? clamp(-rod * this.side, -1, 1) : 0; // 1: leaned away from its run

    this.T += (this.pulled(reel, counter) - this.T) * (1 - Math.exp(-dt * (4 + 6 * k.wild)));
    this.wear = this.T > RED ? this.wear + dt * (0.16 + 1.4 * (this.T - RED)) * (0.7 + 0.6 * k.wild) : Math.max(0, this.wear - dt * 0.16 * (1.2 - 0.6 * k.wild)); // the wild ones are the least forgiving
    this.loose = this.T < SLACK ? this.loose + dt / 3.5 : Math.max(0, this.loose - dt);
    if (this.wear >= 1) return 'snapped';
    if (this.loose >= 1) return 'lost';

    const tire = run ? 1 + (counter > 0 ? 0.9 : 0.4) * counter : mode === 'jump' ? 1.5 : mode === 'in' ? 0.3 : reel ? 0.55 : -0.12;
    this.stamina = clamp(this.stamina - dt * tire * (tire > 0 ? 0.55 + 0.7 * Math.min(1, this.T) : 1) / k.stamina, 0, 1);

    const go = k.speed * (0.4 + 0.6 * this.stamina) * (tired ? 0 : 1), took = this.r;
    let dr = (run ? go * this.away * (reel ? 0.6 : 1) : mode === 'in' ? -1.3 : mode === 'jump' ? go * 0.4 : 0) - (reel ? REEL * (1 - 0.8 * Math.min(1, s)) : 0);
    let da = run ? this.side * go * 0.85 * (1 - 0.35 * counter) / Math.max(4, this.r) : 0;
    da -= (tired || mode === 'rest') ? this.a * 0.12 : 0;
    if (!this.free(this.r, this.a + da * dt * 4)) { if (run) this.side = -this.side; da = 0; }
    if (dr > 0 && !this.free(this.r + dr * dt * 4, this.a)) dr = 0;
    this.r = clamp(this.r + dr * dt, AT_HAND, SPOOL); this.a += da * dt; this.vr = (this.r - took) / dt; this.va = da;
    if (this.r <= AT_HAND + 0.01 && reel) {
      if (this.stamina < 0.14) return 'landed';
      if (!run) this.run(1); // it has seen you: a last dash for deep water
    }
    return null;
  }
}
