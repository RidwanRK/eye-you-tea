// @ts-check
// The mini-games on the mosque plaza, run by the game server inside a copy of the campus (server/room.js), one at a
// time, taking turns while enough people are near: Red Light, Green Light across the plaza, and the glass bridge from
// the cafeteria roof to the auditorium roof. Plain logic with no Cloudflare in it (tests/games.test.js).
//
// They cost almost nothing to run. Players already say where they are, many times a second, and that is all Red
// Light, Green Light needs: who stands in the start box when the lobby closes, who moves on red, who crosses the line.
// The bridge needs one message per player per round (signing up at the booth); which panel someone lands on, and so
// whether it breaks, again comes from where they say they are. What the server says goes to everyone as small JSON
// events ({ t: 'game', g, ev, ... }), and messages from the server cost nothing on Cloudflare.
import { RLGL, PLAZA, inStartBox, onCourse } from '../shared/games/plaza.js';
import * as G from '../shared/games/glass.js';

/** @typedef {import('./room.js').Room} Room */
/** @typedef {import('./room.js').Player} Player */
/** @typedef {import('../shared/protocol.js').WireState} WireState */
/** Someone playing: their contestant number, and in, out or done (across the line, over the bridge).
 * @typedef {{ id: number, n: number, name: string, st: 'in' | 'out' | 'done', place?: number, why?: string, anchor?: { x: number, y: number } | null }} Entrant */
/** @typedef {{ x: number, y: number, h: number, a: number }} Spot */

const num = (/** @type {number} */ n) => String(n).padStart(3, '0');

export class PlazaGames {
  /** @param {Room} room @param {{ min?: number, random?: () => number }} [o] min: contestants a round needs */
  constructor(room, { min = 2, random = Math.random } = {}) {
    this.room = room; this.min = min; this.random = random;
    /** @type {RedLight | Glass | null} */
    this.cur = null;
    this.next = 0; // when the next lobby opens (0: not planned yet, as too few are near)
    this.turn = 0; // even: Red Light, Green Light next; odd: the bridge
    this.only = null; this.first = PLAZA.first; this.gap = PLAZA.gap; // see privateRoom
  }
  // A private room: one contestant is enough, and the games come round quickly. A room whose name has "glass" in it
  // plays only the glass bridge, one with "rlgl" only Red Light, Green Light: for trying a game out (?room=glass).
  /** @param {string} name the room's name */
  privateRoom(name) {
    this.min = 1; this.first = 5000; this.gap = 15000;
    this.only = /glass/.test(name) ? 'glass' : /rlgl|redlight/.test(name) ? 'rlgl' : null;
  }

  /** 15 times a second, from Room.tick. @param {number} now */
  tick(now) {
    if (this.cur) {
      this.cur.tick(now);
      if (this.cur.over) { this.cur = null; this.next = now + this.gap; }
      return;
    }
    this.strays(now);
    let near = 0;
    for (const p of this.room.players.values()) if (p.name && p.s && Math.hypot(p.s.x - PLAZA.x, p.s.y - PLAZA.y) < PLAZA.near) near++;
    if (near < this.min) { if (this.next && now >= this.next) this.next = 0; return; }
    if (!this.next) this.next = now + this.first;
    if (now >= this.next) { const glass = this.only ? this.only === 'glass' : this.turn % 2 === 1; this.cur = glass ? new Glass(this, now) : new RedLight(this, now); this.turn++; }
  }
  // anyone left up on the bridge's decks with no game going (a restart, a warp that never arrived): put back down
  /** @param {number} now */
  strays(now) {
    for (const p of this.room.players.values()) {
      if (!p.s || p.s.h < 2 || !G.inZone(p.s.x, p.s.y) || (p.warp && now < p.warp.until)) continue;
      this.warp(p, p.s.x < (G.START.x0 + G.FINISH.x1) / 2 ? G.DOWN.finish : G.DOWN.start, now);
    }
  }

  /** A JSON message with t: 'game' from a player. @param {Player} p @param {Record<string, unknown>} m */
  text(p, m) { if (this.cur && m.g === this.cur.g) this.cur.text(p, m, this.room.now()); }

  /** Before the room's own rules: true when a game vouches for this move (a warp it made, a jump on the bridge, a
   * fall from it), false when it refuses it, null to leave it to the room.
   * @param {Player} p @param {WireState} s @param {number} now @returns {boolean | null} */
  vouch(p, s, now) {
    const w = p.warp;
    if (w && now < w.until && Math.hypot(s.x - w.x, s.y - w.y) < 3 && Math.abs(s.h - w.h) < 1.5) { p.warp = null; return true; }
    return this.cur ? this.cur.vouch(p, s, now) : null;
  }
  /** @param {number} id */
  leave(id) { this.cur?.leave(id); }
  /** A newcomer: what is going on. @param {Player} p */
  welcome(p) { if (this.cur) this.tell(p, this.cur.state()); }

  /** @param {Record<string, unknown>} m */
  send(m) { this.room.broadcast(JSON.stringify({ t: 'game', ...m })); }
  /** @param {Player} p @param {Record<string, unknown>} m */
  tell(p, m) { p.conn.send(JSON.stringify({ t: 'game', ...m })); }
  /** Move a player at once (onto a deck, back down): their game is told to put them there, and the room lets them.
   * @param {Player} p @param {Spot} at @param {number} now */
  warp(p, at, now) { p.warp = { x: at.x, y: at.y, h: at.h, until: now + 6000 }; this.tell(p, { g: 'glass', ev: 'warp', x: at.x, y: at.y, h: at.h, a: at.a }); }
  /** @param {number[]} r [low, high] */
  between([a, b]) { return a + this.random() * (b - a); }
}

// What both games share: contestants with numbers, out and done, a lobby, a round and its results.
class Contest {
  /** @param {PlazaGames} games @param {'rlgl' | 'glass'} g @param {number} now */
  constructor(games, g, now) {
    this.games = games; this.room = games.room; this.g = g; this.over = false;
    /** @type {'lobby' | 'ready' | 'play' | 'results'} */
    this.phase = 'lobby'; this.until = now; this.go = 0; this.ends = 0; this.places = 0;
    /** @type {Map<number, Entrant>} */
    this.who = new Map();
  }
  /** a contestant number, 001 to 456, not taken in this round */
  number() {
    const taken = new Set([...this.who.values()].map(e => e.n));
    let n = 1 + Math.floor(this.games.random() * 456);
    while (taken.has(n)) n = (n % 456) + 1;
    return n;
  }
  /** @param {Player} p @returns {Entrant} */
  add(p) { const e = /** @type {Entrant} */ ({ id: p.id, n: this.number(), name: p.name, st: 'in' }); this.who.set(p.id, e); return e; }
  /** @param {Entrant} e @param {string} why */
  out(e, why) { if (e.st !== 'in') return; e.st = 'out'; e.why = why; this.games.send({ g: this.g, ev: 'out', id: e.id, n: e.n, why, left: this.alive() }); }
  /** @param {Entrant} e */
  done(e) { if (e.st !== 'in') return; e.st = 'done'; e.place = ++this.places; this.games.send({ g: this.g, ev: 'done', id: e.id, n: e.n, place: e.place }); }
  alive() { let n = 0; for (const e of this.who.values()) if (e.st === 'in') n++; return n; }
  list() { return [...this.who.values()].map(e => ({ id: e.id, n: e.n, st: e.st, place: e.place })); }
  /** @param {number} id */
  leave(id) { const e = this.who.get(id); if (e) this.out(e, 'left'); }
  state() { return { g: this.g, ev: 'state', phase: this.phase, until: this.until, go: this.go, ends: this.ends, list: this.list() }; }
  /** too few signed up: back to waiting @param {string} what */
  cancel(what) { this.games.send({ g: this.g, ev: 'cancel' }); this.room.announce(`${what}: not enough contestants this time.`); this.over = true; }
  /** the round is over: everyone still in is out, then the results for a few seconds @param {number} now @param {string} what @param {number} keep */
  end(now, what, keep) {
    for (const e of this.who.values()) this.out(e, 'time');
    this.phase = 'results'; this.until = now + keep;
    const won = [...this.who.values()].filter(e => e.st === 'done').sort((a, b) => (a.place ?? 0) - (b.place ?? 0));
    this.games.send({ g: this.g, ev: 'end', until: this.until, list: this.list() });
    const first = won[0];
    this.room.announce(`${what}: ${won.length} of ${this.who.size} made it.${first ? ` First: contestant ${num(first.n)} (${first.name}).` : ''}`);
  }
  /** @param {Player} p @param {Record<string, unknown>} m @param {number} now */
  text(p, m, now) {} // eslint-disable-line no-unused-vars
  /** @param {Player} p @param {WireState} s @param {number} now @returns {boolean | null} */
  vouch(p, s, now) { return null; } // eslint-disable-line no-unused-vars
  /** @param {number} now */
  tick(now) {} // eslint-disable-line no-unused-vars
}

// ---------------------------------------------------------------- Red Light, Green Light
// Stand in the start box when the lobby closes. Walk west on green; on red, stop within the grace time and stay put.
// Move on red, run, ride, or leave the course, and you are out. Cross the finish line before the time is up.
export class RedLight extends Contest {
  /** @param {PlazaGames} games @param {number} now */
  constructor(games, now) {
    super(games, 'rlgl', now);
    this.until = now + RLGL.lobby; this.light = 'green'; this.switchAt = 0; this.redAt = 0;
    games.send({ g: 'rlgl', ev: 'lobby', until: this.until });
    this.room.announce('Red Light, Green Light opens on the plaza: stand in the start box by the cafeteria within 30 seconds.');
  }
  state() { return { ...super.state(), light: this.light }; }
  /** @param {number} now */
  tick(now) {
    const players = this.room.players;
    if (this.phase === 'lobby') {
      if (now < this.until) return;
      for (const p of players.values()) if (p.name && p.s && !p.s.ride && p.s.h < 1.5 && inStartBox(p.s.x, p.s.y)) this.add(p);
      if (this.who.size < this.games.min) { this.cancel('Red Light, Green Light'); return; }
      this.phase = 'ready'; this.go = now + 4000; this.ends = this.go + RLGL.play;
      this.games.send({ g: 'rlgl', ev: 'start', go: this.go, ends: this.ends, list: this.list() });
      return;
    }
    if (this.phase === 'results') { if (now >= this.until) this.over = true; return; }
    if (this.phase === 'ready') {
      for (const e of this.who.values()) { const p = players.get(e.id); if (!p?.s || !inStartBox(p.s.x, p.s.y) && !onCourse(p.s.x, p.s.y)) this.out(e, 'left'); }
      if (now < this.go) return;
      this.phase = 'play'; this.setLight('green', now);
    }
    if (now >= this.switchAt) this.setLight(this.light === 'green' ? 'red' : 'green', now);
    const judging = this.light === 'red' && now >= this.redAt + RLGL.grace;
    for (const e of this.who.values()) {
      if (e.st !== 'in') continue;
      const s = players.get(e.id)?.s;
      if (!s) { this.out(e, 'left'); continue; }
      if (s.ride) { this.out(e, 'motorbike'); continue; }
      if (!onCourse(s.x, s.y)) { this.out(e, 'left the course'); continue; }
      if (s.x <= RLGL.finishX) { this.done(e); continue; }
      if (this.light === 'green' && s.v > RLGL.runs) { this.out(e, 'running'); continue; }
      if (!judging) continue;
      if (!e.anchor) e.anchor = { x: s.x, y: s.y }; // where they stopped: from now until green, stay there
      else if (Math.hypot(s.x - e.anchor.x, s.y - e.anchor.y) > RLGL.drift) this.out(e, 'moved');
    }
    if (now >= this.ends || !this.alive()) this.end(now, 'Red Light, Green Light', RLGL.results);
  }
  /** @param {'green' | 'red'} light @param {number} now */
  setLight(light, now) {
    this.light = light; this.switchAt = now + this.games.between(light === 'green' ? RLGL.green : RLGL.red);
    if (light === 'red') { this.redAt = now; for (const e of this.who.values()) e.anchor = null; }
    this.games.send({ g: 'rlgl', ev: 'light', on: light });
  }
}

// ---------------------------------------------------------------- the glass bridge
// Sign up at the booth (E) during the lobby and you are taken up to the cafeteria roof. When the round starts, jump
// row by row, left or right. A tempered panel holds; the other breaks, and you fall to the plaza. Reach the
// auditorium roof before the time is up. Whatever has been stood on is known to all, so those behind can follow.
export class Glass extends Contest {
  /** @param {PlazaGames} games @param {number} now */
  constructor(games, now) {
    super(games, 'glass', now);
    this.until = now + G.TIMES.lobby; this.downAt = 0;
    const r = G.rng(1 + Math.floor(games.random() * 2 ** 31));
    /** which side holds in each row: secret */
    this.tempered = Array.from({ length: G.ROWS }, () => (r() < 0.5 ? 0 : 1));
    /** what has been stood on: row * 2 + side -> 'safe' | 'broken' @type {Map<number, 'safe' | 'broken'>} */
    this.panels = new Map();
    games.send({ g: 'glass', ev: 'lobby', until: this.until });
    this.room.announce('The glass bridge opens: sign up at the booth by the cafeteria (E) within 45 seconds.');
  }
  state() { return { ...super.state(), panels: [...this.panels].map(([k, v]) => [k >> 1, k & 1, v]) }; }
  /** @param {Player} p @param {Record<string, unknown>} m @param {number} now */
  text(p, m, now) {
    if (m.join !== 1) return;
    const no = (/** @type {string} */ why) => this.games.tell(p, { g: 'glass', ev: 'no', why });
    if (this.phase !== 'lobby') return no('closed');
    if (this.who.has(p.id)) return;
    if (this.who.size >= G.MAX) return no('full');
    if (!p.s || p.s.ride || p.s.h > 1.5 || !G.atBooth(p.s.x, p.s.y)) return no('far');
    const e = this.add(p);
    this.games.send({ g: 'glass', ev: 'join', id: e.id, n: e.n });
    this.games.warp(p, G.startSpot(this.who.size - 1), now);
  }
  /** @param {Player} p @param {WireState} s @param {number} now */
  vouch(p, s, now) {
    if (!this.who.has(p.id) || !G.inZone(s.x, s.y)) return null;
    if (s.h > G.FINISH.h + 1.5) return false;
    if (!p.s) return true;
    return Math.hypot(s.x - p.s.x, s.y - p.s.y) <= 12 * Math.min(10, (now - p.at) / 1000) + 3;
  }
  /** @param {number} now */
  tick(now) {
    const players = this.room.players;
    if (this.phase === 'lobby') {
      if (now < this.until) return;
      for (const e of this.who.values()) { const s = players.get(e.id)?.s; if (!s || !G.onStart(s.x, s.y, s.h)) this.out(e, 'left'); }
      if (this.alive() < this.games.min) { this.down(now); this.cancel('The glass bridge'); return; }
      this.phase = 'ready'; this.go = now + G.TIMES.ready; this.ends = this.go + G.TIMES.play;
      this.games.send({ g: 'glass', ev: 'start', go: this.go, ends: this.ends, list: this.list() });
      return;
    }
    if (this.phase === 'results') {
      if (this.downAt && now >= this.downAt) { this.downAt = 0; this.down(now); }
      if (now >= this.until) this.over = true;
      return;
    }
    if (this.phase === 'ready' && now >= this.go) this.phase = 'play';
    for (const e of this.who.values()) {
      if (e.st !== 'in') continue;
      const s = players.get(e.id)?.s;
      if (!s || !G.inZone(s.x, s.y)) { this.out(e, 'left'); continue; }
      if (s.h < G.START.h - 3) { this.out(e, 'fell'); continue; }
      if (G.onFinish(s.x, s.y, s.h)) { this.done(e); continue; }
      const pan = G.panelAt(s.x, s.y, s.h); if (!pan) continue;
      const k = pan.row * 2 + pan.side;
      if (this.panels.has(k)) continue;
      const holds = this.tempered[pan.row] === pan.side;
      this.panels.set(k, holds ? 'safe' : 'broken');
      this.games.send({ g: 'glass', ev: holds ? 'safe' : 'break', row: pan.row, side: pan.side, id: e.id });
      if (!holds) this.out(e, 'fell');
    }
    if (now >= this.ends || !this.alive()) {
      this.games.send({ g: 'glass', ev: 'shatter' }); // the glass left goes, and whoever is still on it
      this.end(now, 'The glass bridge', G.TIMES.results); this.downAt = now + 3500;
    }
  }
  // Everyone still up on a deck back down to the plaza.
  /** @param {number} now */
  down(now) {
    for (const e of this.who.values()) {
      const p = this.room.players.get(e.id), s = p?.s; if (!p || !s) continue;
      if (G.onFinish(s.x, s.y, s.h)) this.games.warp(p, G.DOWN.finish, now);
      else if (G.onStart(s.x, s.y, s.h)) this.games.warp(p, G.DOWN.start, now);
    }
  }
}
