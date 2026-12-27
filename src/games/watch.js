// Watching someone else's penalties, nets or fishing (src/games/penalties.js, nets.js, fishing.js): them, the keeper or the bowler, and the ball.
// Each player plays on their own computer, and tells those near by, through the game server, the few things that cannot be
// worked out: a kick as it was struck, the keeper's choice, what the ball met, a ball as it was bowled, the swing, the
// result. Here the same game runs with a student of its own in the player's place, no camera and no keys, and does what it
// is told at the time it was true on the player's clock, a little (DELAY) behind so that everything arrives in time. What
// the ball met and what came of it are never worked out here, so nobody sees a goal where the player saw a save.
import * as THREE from 'three';
import { Sfx } from './sfx.js';
import { lookOf } from '../looks.js';

const DELAY = 0.5;  // s behind the player
const AHEAD = 0.8;  // s it goes on past what was last heard (they say something every second): then they have paused
const BEHIND = 2;   // s: further behind than this (a tab that was in the background), and it skips to the kick or ball now
export const SEEN = 120, HEARD = 70; // metres from which a game is seen, and heard

// The numbers that go with each event: how many (also what the server is sent, so never trusted: they come from strangers).
export const EVENTS = {
  penalties: { in: 0, out: 0, tick: 2, set: 2, hold: 0, run: 16, go: 0, ball: 9, res: 3 },
  nets: { in: 0, out: 0, tick: 3, next: 4, bowl: 13, swing: 9, hit: 10, field: 5, bails: 3, res: 2 },
  fishing: { in: 0, out: 0, tick: 2, set: 2, hold: 0, cast: 3, nib: 0, bite: 1, hook: 2, fight: 6, land: 2, lost: 1 },
};
/** An event from the server, checked, or null. */
export function readEvent(m) {
  const n = Object.hasOwn(EVENTS, m.k) && Object.hasOwn(EVENTS[m.k], m.ev) ? EVENTS[m.k][m.ev] : -1;
  if (n < 0 || !Number.isFinite(m.T) || m.T < 0 || !Array.isArray(m.d) || m.d.length !== n || !m.d.every(v => Number.isFinite(v) && Math.abs(v) <= 1000)) return null;
  return { id: m.id, k: m.k, ev: m.ev, T: m.T, d: m.d };
}

export class Stage {
  // Game: Penalties or Nets; g: what the games on this computer use (sports.js); T: the player's clock, as last heard
  constructor(Game, g, peer, T) {
    this.id = peer.id; this.clock = T - DELAY; this.heard = T; this.queue = []; this.over = false;
    this.group = new THREE.Group(); g.scene.add(this.group);
    this.actor = g.character.spawn(g.others.shirt(peer.s.shirt), lookOf(peer.s.shirt)); this.group.add(this.actor.root);
    // sounds go through a volume of their own, quieter with distance
    const far = this.far = { gain: null, get ctx() { return g.audio.ctx; }, get master() { if (!this.gain && g.audio.ctx) { this.gain = g.audio.ctx.createGain(); this.gain.gain.value = 0; this.gain.connect(g.audio.master); } return this.gain; } };
    const nothing = () => {};
    this.player = { char: this.actor, sim: { bike: {} }, x: peer.s.x, y: peer.s.y, h: 0, heading: 0, speed: 0 };
    this.game = new Game({ g: { ...g, scene: this.group, player: this.player, sfx: new Sfx(far), caption: nothing, prompt: nothing }, emit: nothing }, true);
    this.game.begin();
  }
  hear(e) {
    this.heard = Math.max(this.heard, e.T);
    const lag = e.T - this.clock;
    if (lag > BEHIND) {
      const i = this.queue.findLastIndex(q => q.ev === 'set' || q.ev === 'next');
      this.queue = i < 0 ? [] : this.queue.slice(i); this.clock = Math.min(e.T - DELAY, this.queue[0]?.T ?? Infinity);
    } else if (lag < 0.1) this.clock = e.T - DELAY * 0.7; // it came late: a little further behind from here on
    this.queue.push(e);
  }
  update(dt, real, cam) {
    const now = Math.max(this.clock, Math.min(this.clock + real, this.heard + AHEAD)), step = now - this.clock; this.clock = now;
    const gain = this.far.gain; if (gain) gain.gain.value = Math.max(0, 1 - Math.hypot(this.player.x - cam.x, this.player.y + cam.z) / HEARD) ** 2;
    while (this.queue.length && this.queue[0].T <= now) {
      const e = this.queue.shift();
      if (e.ev === 'out') { this.over = true; return; }
      if (e.ev === 'tick') this.game.setScore(e.d); else if (e.ev !== 'in') this.game.hear(e.ev, e.d);
    }
    this.game.update(Math.min(dt, step), step);
  }
  dispose() {
    this.game.end(); this.actor.dispose(); this.group.removeFromParent();
    const gain = this.far.gain; if (gain) setTimeout(() => gain.disconnect(), 2000); // let the last sound finish
  }
}
