// Sitting on one of the campus's seats: benches, the chairs of the CDS, the dining hall, the library and the auditorium.
// Each is known to the collision world with the way it faces (Collision.addSeat, filled in by what builds it), so the
// server lets a player be in one, where they could not stand. E sits down on the nearest free one and gets up again, as
// does any key that moves. A game mode, like free-roam.js. For sitting on the ground anywhere, see src/emotes.js.
const REACH = 1.15; // m

export class Sitting {
  // g: { net, player, hud, audio, audioEnv, toast, $, col, games, pillion, setMode, getMode, freeRoam }
  constructor(g) { this.g = g; this.seat = null; this.from = null; this.ready = false; }
  get on() { return this.seat !== null; }
  // who else is on a seat, or null
  sitter(seat) {
    for (const p of this.g.net.peers.values()) if (p.play && p.s?.sit && Math.hypot(p.s.x - seat.x, p.s.y - seat.y) < 0.25 && Math.abs(p.s.h + 0.45 - seat.top) < 0.5) return p;
    return null;
  }
  // The free seat E would put me on, or null: the nearest within reach, not through a wall, and nearer than my motorbike or bicycle.
  near() {
    const { player, games, pillion, col, getMode, freeRoam } = this.g, s = player.sim;
    if (getMode() !== freeRoam || player.riding || s.vz !== 0 || games.inCircle() || games.sports.near() || pillion.near()) return null;
    const own = player.nearBike; let best = null, d = own ? Math.min(REACH, Math.hypot(own.x - s.x, own.y - s.y)) : REACH;
    for (const q of col.seats) {
      const up = q.top - s.h; if (up < 0.25 || up > 0.75 || Math.abs(q.x - s.x) > d || Math.abs(q.y - s.y) > d) continue;
      const k = Math.hypot(q.x - s.x, q.y - s.y);
      if (k < d && !this.sitter(q) && col.cameraClear(s.x, s.y, s.h + 0.9, q.x, q.y, q.top + 0.4) === 1) { d = k; best = q; }
    }
    return best;
  }
  // returns whether the key was used
  key(e) {
    if (e.code !== 'KeyE' || e.repeat) return false;
    if (this.on) { this.g.setMode(this.g.freeRoam); return true; }
    const q = this.near(); if (!q) return false;
    const s = this.g.player.sim; this.seat = q; this.from = [s.x, s.y, s.h]; this.ready = false;
    this.g.setMode(this); return true;
  }

  // ---------------------------------------------------------------- the game mode
  enter() { this.g.toast('E or move to get up', 2500); }
  update(dt) {
    const { player, hud, audio, net, toast, setMode, freeRoam, col } = this.g, q = this.seat;
    const keys = player.held(); if (!keys) this.ready = true; // keys still down from walking up to it do not count
    const other = this.sitter(q), first = other && other.id < net.link.id; // two at once: one of us has to give way
    if (keys && this.ready || first) { if (first) toast(`${other.name} is sitting here`, 2000); setMode(freeRoam); return; }
    player.sitOn(q, col.floor(q.x, q.y, q.top), dt);
    hud.update(player);
    audio.update(dt, { ...this.g.audioEnv(), roll: 0, engine: null });
  }
  // up again, where I stood before
  exit() { const [x, y, h] = this.from; this.seat = null; this.g.player.setDown(x, y, h); }
}
