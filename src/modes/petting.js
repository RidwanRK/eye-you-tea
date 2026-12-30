// Petting a campus cat: E next to one that is not on its way somewhere (src/cats.js) takes you the last step to it, down
// on one knee (or only bent forward, if it lies on something high) and strokes it. It closes its eyes and purrs, for as
// long as you go on and a little after. E again or any key that moves gets you up; so does the cat walking off. A game
// mode, like sitting.js. Others see it as an emote (PET in src/emotes.js) and their games find the same cat.
import { RAD } from '../../shared/sim.js';
import { angleTo } from '../../shared/math.js';
import { PET } from '../emotes.js';

const REACH = 1.4, PACE = 1.3; // m, m/s

export class Petting {
  // g: { cats, player, hud, audio, audioEnv, toast, col, games, pillion, sitting, setMode, getMode, freeRoam }
  constructor(g) { this.g = g; this.cat = null; this.spot = null; this.ready = false; }
  get on() { return this.cat !== null; }
  // The cat E would have me pet, or null: the nearest within reach, not through a wall, and nearer than a seat, my motorbike or my bicycle.
  near() {
    const { cats, player, games, pillion, sitting, getMode, freeRoam } = this.g, s = player.sim, away = q => Math.hypot(q.x - s.x, q.y - s.y);
    if (getMode() !== freeRoam || player.riding || s.vz !== 0 || games.inCircle() || games.sports.near()) return null;
    const own = player.nearBike; let best = null, d = own ? Math.min(REACH, away(own)) : REACH;
    for (const c of cats.list) {
      const q = c.at; if (!q || q.kind === 'walk' || q.h - s.h < -0.5 || q.h - s.h > 1.2) continue;
      const k = away(q); if (k < d && this.sees(c, s.x, s.y, s.h)) { d = k; best = c; }
    }
    if (!best || pillion.near()) return null;
    const seat = sitting.near(); return seat && away(seat) < d || !this.place(best) ? null : best;
  }
  sees(c, x, y, h) { return c.arch || this.g.col.cameraClear(x, y, h + 0.9, c.at.x, c.at.y, c.at.h + 0.3) === 1; }
  // Where to pet it from: an arm's length off, on my side of it if there is room, else further round, on the
  // same floor and with nothing in the way; from where I am if that is near enough; else null.
  place(c) {
    const { player, col } = this.g, s = player.sim, q = c.at, a = Math.atan2(s.y - q.y, s.x - q.x), high = q.h - s.h > 0.4;
    for (const turn of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4, 1.75, -1.75]) for (const far of high ? [0.5, 0.6, 0.7] : [0.6, 0.7]) {
      const x = q.x + Math.cos(a + turn) * far, y = q.y + Math.sin(a + turn) * far;
      if ([0.25, 0.5, 0.75, 1].every(k => { const X = s.x + (x - s.x) * k, Y = s.y + (y - s.y) * k; return !col.blocked(X, Y, RAD, s.h) && Math.abs(col.floor(X, Y, s.h) - s.h) < 0.12; }) && this.sees(c, x, y, s.h)) return [x, y];
    }
    return Math.hypot(s.x - q.x, s.y - q.y) < 0.8 ? [s.x, s.y] : null;
  }
  // returns whether the key was used
  key(e) {
    if (e.code !== 'KeyE' || e.repeat) return false;
    if (this.on) { this.g.setMode(this.g.freeRoam); return true; }
    const c = this.near(); if (!c) return false;
    this.cat = c; this.spot = this.place(c); this.ready = false;
    this.g.setMode(this); return true;
  }

  // ---------------------------------------------------------------- the game mode
  enter() { this.g.toast('E or move to stop petting', 2500); }
  update(dt, real) {
    const { player, hud, audio, setMode, freeRoam, col, cats } = this.g, s = player.sim, q = this.cat.at;
    const keys = player.held(); if (!keys) this.ready = true; // keys still down from walking up to it do not count
    if (keys && this.ready || !q || q.kind === 'walk') { setMode(freeRoam); return; }
    const dx = this.spot[0] - s.x, dy = this.spot[1] - s.y, left = Math.hypot(dx, dy), go = Math.min(left, PACE * real), there = left < 0.02;
    const x = there ? s.x : s.x + dx / left * go, y = there ? s.y : s.y + dy / left * go;
    const a = s.heading + angleTo(s.heading, Math.atan2(q.x - x, -(q.y - y))) * (1 - Math.exp(-real * 9));
    player.emote = there ? PET : 0; player.low = there && q.h - s.h < 0.4;
    player.pet(x, y, col.floor(x, y, s.h), a, there ? 0 : PACE, there ? cats.stroked(x, y, s.h, a) : null, real);
    hud.update(player);
    audio.update(dt, { ...this.g.audioEnv(), roll: 0, engine: null });
  }
  exit() { this.cat = null; const p = this.g.player; p.emote = 0; p.low = false; p.sim.speed = 0; }
}
