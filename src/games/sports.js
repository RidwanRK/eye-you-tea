// Three games to play alone, two on the sports grounds and one by the pond, all on this computer:
//   Penalties (src/games/penalties.js): at the penalty spot in front of the north goal of the central field, E.
//   Cricket nets (src/games/nets.js): at the batting end of the practice net east of the courts, E.
//   Fishing (src/games/fishing.js): in the corner of the cafeteria's terrace, over the pond, E.
// Best scores are kept in the settings (src/settings.js).
// Each player has the game to themselves, so everyone who plays stands on the same spot (the crease, the run-up). While
// you play, nobody else in the game's area is drawn; watching, you see one player at each game, not a pile of them
// one inside another, with their keeper or bowler and the ball (src/games/watch.js). Who is playing travels with each
// player's state (solo, shared/protocol.js), and what happens in their game as events through the game server.
import * as THREE from 'three';
import { settings, saveSettings } from '../settings.js';
import { Penalties, SPOT, penaltyArea } from './penalties.js';
import { Nets, inNet, netLane } from './nets.js';
import { Fishing, fishingArea, CIRCLE } from './fishing.js';
import { Stage, readEvent, SEEN } from './watch.js';

export class Sports {
  // g: { scene, camera, net, player, character, others, sfx, caption(text, sub, ms, tone), prompt(html), setMode, freeRoam, useSun, hud, audio, audioEnv }
  constructor(g) {
    this.group = new THREE.Group(); g.scene.add(this.group); // everything the games put on campus
    this.g = g = { ...g, scene: this.group }; this.penalties = new Penalties(this); this.nets = new Nets(this); this.fishing = new Fishing(this);
    this.games = [[this.penalties, penaltyArea], [this.nets, netLane], [this.fishing, fishingArea]];
    this.stages = new Map(); // game -> the one being watched there
    this.told = new Map();   // id -> { k, T, at }: who has said what they are playing, and when
    g.others.hide = peers => this.hidden(peers);
    g.others.staged = id => { for (const s of this.stages.values()) if (s.id === id) return s.player; return null; };
  }
  // the game being played here, or null
  playing() { const m = this.g.getMode(); return this.games.some(([game]) => game === m) ? m : null; }
  // The other players not to draw this frame (ids).
  hidden(peers) {
    const out = new Set(), mine = this.playing(), area = mine && this.games.find(([game]) => game === mine)[1], taken = new Map();
    for (const p of peers.values()) {
      if (!p.play || !p.s) continue;
      if (area?.(p.s.x, p.s.y)) { out.add(p.id); continue; } // my game: nobody else in it
      if (!p.s.solo) continue;
      const game = this.games.find(([, inside]) => inside(p.s.x, p.s.y))?.[0]; if (!game) continue;
      const was = taken.get(game), kept = this.stages.get(game)?.id;
      if (was && p.id !== kept) out.add(p.id); else { if (was) out.add(was.id); taken.set(game, p); } // one playing there is drawn (the one already being watched, else the first), the rest are not
    }
    this.cast(taken);
    return out;
  }
  // Put on the games to be watched: one for whoever is drawn at each, once their game has said what is going on.
  cast(playing) {
    const cam = this.g.camera.position, near = (p, r) => Math.hypot(p.s.x - cam.x, p.s.y + cam.z) < r;
    for (const [game, s] of this.stages) { const p = playing.get(game); if (p?.id !== s.id || s.over || !near(p, SEEN + 10)) { s.dispose(); this.stages.delete(game); } }
    for (const [game, p] of playing) {
      const t = this.told.get(p.id); if (this.stages.has(game) || !t || t.k !== game.key || performance.now() - t.at > 3000 || !near(p, SEEN)) continue;
      this.stages.set(game, new Stage(game.constructor, this.g, p, t.T));
    }
  }
  // what happens in my game, to those near by; and what the server passes on of others' games
  emit(k, ev, T, d) { this.g.net.game({ g: 'sport', k, ev, T: +T.toFixed(3), d: d.map(v => +v.toFixed(5)) }); }
  on(m) {
    const e = readEvent(m); if (!e) return;
    if (e.ev === 'out') this.told.delete(e.id); else this.told.set(e.id, { k: e.k, T: e.T, at: performance.now() });
    if (this.told.size > 200) this.told.delete(this.told.keys().next().value);
    for (const [game, s] of this.stages) if (s.id === e.id) {
      if (game.key !== e.k || e.ev === 'in') s.over = true; // another game begun: a new stage for it
      else s.hear(e);
    }
  }
  update(dt, real) { for (const s of this.stages.values()) if (!s.over) s.update(dt, real, this.g.camera.position); }
  // the score by the name of whoever is being watched
  badge(id) {
    for (const [game, s] of this.stages) if (s.id === id) { const [a, b, n] = s.game.score(); return { text: game === this.penalties ? `${a} of ${b}` : game === this.fishing ? `${a} fish` : `${a}/${b} (${n})`, out: false }; }
    return null;
  }
  // E near a spot: start that game. Returns whether it did.
  key(e) {
    if (e.code !== 'KeyE' || e.repeat) return false;
    const game = this.near(); if (!game) return false;
    this.g.setMode(game); return true;
  }
  near() {
    const P = this.g.player; if (P.riding) return null;
    if (Math.hypot(P.x - CIRCLE.x, P.y - CIRCLE.y) < CIRCLE.r + 0.35 && Math.abs(P.h - CIRCLE.h) < 0.3) return this.fishing;
    if (P.h > 0.5) return null;
    if (Math.hypot(P.x - SPOT.x, P.y - SPOT.y) < 2.5) return this.penalties;
    if (inNet(P.x, P.y)) return this.nets;
    return null;
  }
  prompt() { const n = this.near(); return n === this.penalties ? '<kbd>E</kbd>Take five penalties' : n === this.nets ? '<kbd>E</kbd>Face an over in the nets' : n === this.fishing ? '<kbd>E</kbd>Fish in the pond' : ''; }
  best(key, score) {
    settings.bests = settings.bests || {};
    const was = settings.bests[key] ?? null; if (was === null || score > was) { settings.bests[key] = score; saveSettings(); return true; }
    return false;
  }
}
