// Three games to play alone, two on the sports grounds and one by the pond, all on this computer:
//   Penalties (src/games/penalties.js): at the penalty spot in front of the north goal of the central field, E.
//   Cricket nets (src/games/nets.js): at the batting end of the practice net east of the courts, E.
//   Fishing (src/games/fishing.js): in the corner of the cafeteria's terrace, over the pond, E.
// Best scores are kept in the settings (src/settings.js).
// Each player has the game to themselves, so everyone who plays stands on the same spot (the crease, the run-up). While
// you play, nobody else in the game's area is drawn; watching, you see one player at each game, not a pile of them
// one inside another, with their keeper or bowler and the ball (src/games/watch.js). The prompt says who else is playing
// there, and T goes on to the next of them. Who is playing travels with each
// player's state (solo, shared/protocol.js), and what happens in their game as events through the game server.
import * as THREE from 'three';
import { settings, saveSettings } from '../settings.js';
import { Penalties, SPOT, penaltyArea } from './penalties.js';
import { Nets, inNet, netLane } from './nets.js';
import { Fishing, fishingArea, CIRCLE } from './fishing.js';
import { Stage, readEvent, SEEN } from './watch.js';
import { SPOTS } from './circles.js';

const CLOSE = 6;     // m from a game's pink circle: who else plays there is said, and T changes to them
const SILENT = 3000; // ms: nothing heard for this long (they say something every second): they have paused
const SCORED = { tick: d => d, set: d => d, next: d => d.slice(1) }; // the events that carry the score (shared/games/solo.js)
const html = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`); // names come from strangers

export class Sports {
  // g: { scene, camera, net, player, character, others, sfx, caption(text, sub, ms, tone), prompt(html), setMode, freeRoam, useSun, hud, audio, audioEnv }
  constructor(g) {
    this.group = new THREE.Group(); g.scene.add(this.group); // everything the games put on campus
    this.g = g = { ...g, scene: this.group }; this.penalties = new Penalties(this); this.nets = new Nets(this); this.fishing = new Fishing(this);
    this.games = [[this.penalties, penaltyArea], [this.nets, netLane], [this.fishing, fishingArea]];
    this.stages = new Map(); // game -> the one being watched there
    this.told = new Map();   // id -> { k, T, at, score }: who has said what they are playing, when, and their score if heard
    this.there = new Map();  // game -> everyone playing it (peers), one of whom is watched
    this.picked = new Map(); // game -> the one I asked to watch (id)
    g.others.hide = peers => this.hidden(peers);
    g.others.staged = id => { for (const s of this.stages.values()) if (s.id === id) return s.player; return null; };
  }
  // the game being played here, or null
  playing() { const m = this.g.getMode(); return this.games.some(([game]) => game === m) ? m : null; }
  // The other players not to draw this frame (ids).
  hidden(peers) {
    const out = new Set(), mine = this.playing(), area = mine && this.games.find(([game]) => game === mine)[1], there = this.there = new Map(), taken = new Map();
    for (const p of peers.values()) {
      if (!p.play || !p.s) continue;
      if (area?.(p.s.x, p.s.y)) { out.add(p.id); continue; } // my game: nobody else in it
      if (!p.s.solo) continue;
      const game = this.games.find(([, inside]) => inside(p.s.x, p.s.y))?.[0]; if (!game) continue;
      if (there.has(game)) there.get(game).push(p); else there.set(game, [p]);
    }
    for (const game of this.picked.keys()) if (!there.get(game)?.some(p => p.id === this.picked.get(game))) this.picked.delete(game); // they have stopped
    for (const [game, all] of there) { // one playing there is drawn (the one I picked, else the one already being watched, else the first), the rest are not
      const is = id => id !== undefined && all.find(p => p.id === id), one = is(this.picked.get(game)) || is(this.stages.get(game)?.id) || all[0];
      taken.set(game, one); for (const p of all) if (p !== one) out.add(p.id);
    }
    this.cast(taken);
    return out;
  }
  // Put on the games to be watched: one for whoever is drawn at each, once their game has said what is going on.
  cast(playing) {
    const cam = this.g.camera.position, near = (p, r) => Math.hypot(p.s.x - cam.x, p.s.y + cam.z) < r;
    for (const [game, s] of this.stages) { const p = playing.get(game); if (p?.id !== s.id || s.over || !near(p, SEEN + 10)) { s.dispose(); this.stages.delete(game); } }
    for (const [game, p] of playing) {
      const t = this.told.get(p.id); if (this.stages.has(game) || !t || t.k !== game.key || performance.now() - t.at > SILENT || !near(p, SEEN)) continue;
      const s = new Stage(game.constructor, this.g, p, t.T); this.stages.set(game, s);
      if (t.score) s.game.setScore(t.score); // not from nothing until they next say it
    }
  }
  // what happens in my game, to those near by; and what the server passes on of others' games
  emit(k, ev, T, d) { this.g.net.game({ g: 'sport', k, ev, T: +T.toFixed(3), d: d.map(v => +v.toFixed(5)) }); }
  on(m) {
    const e = readEvent(m); if (!e) return;
    if (e.ev === 'out') this.told.delete(e.id); else {
      const was = this.told.get(e.id), score = SCORED[e.ev]?.(e.d) ?? (was?.k === e.k && e.ev !== 'in' ? was.score : null);
      this.told.set(e.id, { k: e.k, T: e.T, at: performance.now(), score });
    }
    if (this.told.size > 200) this.told.delete(this.told.keys().next().value);
    for (const [game, s] of this.stages) if (s.id === e.id) {
      if (game.key !== e.k || e.ev === 'in') s.over = true; // another game begun: a new stage for it
      else s.hear(e);
    }
  }
  // what is watched is worked out from what a stranger's game said: if that makes no sense, it ends there, not my game
  update(dt, real) { for (const s of this.stages.values()) if (!s.over) try { s.update(dt, real, this.g.camera.position); } catch (e) { s.over = true; console.warn('stopped watching', e); } }
  // the score by the name of whoever is being watched
  badge(id) {
    for (const [game, s] of this.stages) if (s.id === id) return { text: this.tally(game, s.game.score()), out: false };
    return null;
  }
  tally(game, score) { const [a, b, n] = score.map(Math.trunc); return game === this.penalties ? `${a} of ${b}` : game === this.fishing ? `${a} fish` : `${a}/${b} (${n})`; }

  // ---------------------------------------------------------------- several playing the same game: who else, and T for the next
  // The game whose pink circle I am near (not in: there the prompt is for playing), and the others playing it, from the one after whoever is being watched; or null.
  // Those who have paused are left out: there is nothing of theirs to see.
  rest() {
    if (this.near()) return null;
    const P = this.g.player; let best = null, d = CLOSE;
    for (const [game, s] of this.stages) { const c = SPOTS.find(q => q.key === game.key), k = Math.hypot(c.x - P.x, c.y - P.y) - c.r; if (k < 0) return null; if (!s.over && k < d) { d = k; best = game; } }
    const all = this.there.get(best); if (!all) return null;
    const i = all.findIndex(p => p.id === this.stages.get(best).id), now = performance.now();
    const others = [...all.slice(i + 1), ...all.slice(0, Math.max(0, i))].filter(p => { const t = this.told.get(p.id); return t?.k === best.key && now - t.at <= SILENT; });
    return others.length ? { game: best, others } : null;
  }
  watchPrompt() {
    const r = this.rest(); if (!r) return '';
    const [p] = r.others, score = this.told.get(p.id).score, more = r.others.length - 1;
    return `Also playing: ${html(p.name)}${score ? `, ${this.tally(r.game, score)}` : ''}${more ? ` and ${more} more` : ''} · <kbd>T</kbd>watch ${more ? 'the next' : 'them'}`;
  }
  watchKey(e) {
    if (e.code !== 'KeyT' || e.repeat) return false;
    const r = this.rest(); if (!r) return false;
    this.picked.set(r.game, r.others[0].id); return true; // drawn from the next frame (hidden, cast)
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
  prompt() { const n = this.near(); return n === this.penalties ? '<kbd>E</kbd>Take five penalties' : n === this.nets ? '<kbd>E</kbd>Face an over in the nets' : n === this.fishing ? '<kbd>E</kbd>Fish in the lake' : ''; }
  best(key, score) {
    settings.bests = settings.bests || {};
    const was = settings.bests[key] ?? null; if (was === null || score > was) { settings.bests[key] = score; saveSettings(); return true; }
    return false;
  }
}
