// Two games to play alone on the sports grounds, all on this computer (nothing goes to the server):
//   Penalties (src/games/penalties.js): at the penalty spot in front of the north goal of the central field, E.
//   Cricket nets (src/games/nets.js): at the batting end of the practice net east of the courts, E.
// Best scores are kept in the settings (src/settings.js).
// Each player has the game to themselves, so everyone who plays stands on the same spot (the crease, the run-up). While
// you play, nobody else in the game's area is drawn; watching, you see one player at each game, not a pile of them
// one inside another. Who is playing travels with each player's state (solo, shared/protocol.js).
import { settings, saveSettings } from '../settings.js';
import { Penalties, SPOT, penaltyArea } from './penalties.js';
import { Nets, inNet, netLane } from './nets.js';

export class Sports {
  // g: { scene, camera, player, character, others, sfx, caption(text, sub, ms, tone), prompt(html), setMode, freeRoam, useSun, hud, audio, audioEnv }
  constructor(g) {
    this.g = g; this.penalties = new Penalties(this); this.nets = new Nets(this);
    this.games = [[this.penalties, penaltyArea], [this.nets, netLane]];
    g.others.hide = peers => this.hidden(peers);
  }
  // the game being played here, or null
  playing() { const m = this.g.getMode(); return this.games.some(([game]) => game === m) ? m : null; }
  // The other players not to draw this frame (ids).
  hidden(peers) {
    const out = new Set(), mine = this.playing(), area = mine && this.games.find(([game]) => game === mine)[1], taken = new Set();
    for (const p of peers.values()) {
      if (!p.play || !p.s) continue;
      if (area) { if (area(p.s.x, p.s.y)) out.add(p.id); continue; } // my game: nobody else in it
      if (!p.s.solo) continue;
      const at = this.games.find(([, inside]) => inside(p.s.x, p.s.y)); if (!at) continue;
      if (taken.has(at[0])) out.add(p.id); else taken.add(at[0]); // the first playing there is drawn, the rest are not
    }
    return out;
  }
  // E near a spot: start that game. Returns whether it did.
  key(e) {
    if (e.code !== 'KeyE' || e.repeat) return false;
    const game = this.near(); if (!game) return false;
    this.g.setMode(game); return true;
  }
  near() {
    const P = this.g.player; if (P.riding || P.h > 0.5) return null;
    if (Math.hypot(P.x - SPOT.x, P.y - SPOT.y) < 2.5) return this.penalties;
    if (inNet(P.x, P.y)) return this.nets;
    return null;
  }
  prompt() { const n = this.near(); return n === this.penalties ? '<kbd>E</kbd>Take five penalties' : n === this.nets ? '<kbd>E</kbd>Face an over in the nets' : ''; }
  best(key, score) {
    settings.bests = settings.bests || {};
    const was = settings.bests[key] ?? null; if (was === null || score > was) { settings.bests[key] = score; saveSettings(); return true; }
    return false;
  }
}
