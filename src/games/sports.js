// Two games to play alone on the sports grounds, all on this computer (nothing goes to the server):
//   Penalties (src/games/penalties.js): at the penalty spot in front of the north goal of the central field, E.
//   Cricket nets (src/games/nets.js): at the batting end of the practice net east of the courts, E.
// Best scores are kept in the settings (src/settings.js).
import { settings, saveSettings } from '../settings.js';
import { Penalties, SPOT } from './penalties.js';
import { Nets, inNet } from './nets.js';

export class Sports {
  // g: { scene, camera, player, character, others, sfx, caption(text, sub, ms, tone), prompt(html), setMode, freeRoam, useSun, hud, audio, audioEnv }
  constructor(g) { this.g = g; this.penalties = new Penalties(this); this.nets = new Nets(this); }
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
