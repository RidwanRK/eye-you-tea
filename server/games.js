// @ts-check
// The glass bridge over the mosque plaza, run by the game server inside a copy of the campus (server/room.js): from
// the cafeteria roof to the auditorium roof. Plain logic with no Cloudflare in it (tests/games.test.js).
//
// Lining up (shared/games/plaza.js, LINE). A player registers in the pink circle at the booth
// ({ t: 'game', g: 'glass', join: 1 }) and can leave the line the same way ({ leave: 1 }). Once LINE.min are in line
// and no match is being played, the next match is called after a countdown (LINE.call, or LINE.full once there are
// enough for a full match); the first in line, up to a full match, are taken into it, and the rest wait for the one
// after. One match at a time: whoever registers while it is on waits for it to end. Leave the plaza, or be on a
// motorbike when your match is called, and you are taken out of the line and told why.
//
// It costs almost nothing to run. Players already say where they are, many times a second, and that is all the game
// needs to judge them: which panel someone lands on, who falls, who reaches the far deck. A player sends a message only
// to register or leave the line. What the server says goes to everyone as small JSON events ({ t: 'game', g, ev, ... });
// the line is told at most every LINE.every ms, however many join at once.
import { LINE, inArea, inCircle } from '../shared/games/plaza.js';
import * as G from '../shared/games/glass.js';

/** @typedef {import('./room.js').Room} Room */
/** @typedef {import('./room.js').Player} Player */
/** @typedef {import('../shared/protocol.js').WireState} WireState */
/** Someone playing: their contestant number, and in, out or done (over the bridge).
 * @typedef {{ id: number, n: number, name: string, st: 'in' | 'out' | 'done', place?: number, why?: string }} Entrant */
/** @typedef {{ x: number, y: number, h: number, a: number }} Spot */

const num = (/** @type {number} */ n) => String(n).padStart(3, '0');
const HERALD = 120000; // ms: "someone is waiting to play" goes to the chat at most this often
// a little wider than the circle drawn: the position the server has may be a few steps behind one just walked in
const REACH = { ...G.BOOTH, r: G.BOOTH.r + LINE.slack };

export class PlazaGames {
  /** @param {Room} room @param {{ min?: number, random?: () => number }} [o] min: contestants a match needs */
  constructor(room, { min = LINE.min, random = Math.random } = {}) {
    this.room = room; this.min = min; this.random = random; this.call = LINE.call;
    /** ids, first in line first @type {number[]} */
    this.queue = [];
    /** @type {Glass | null} */
    this.cur = null;
    this.callAt = 0;   // when the next match is called (0: not yet, too few in line or a match is on)
    this.round = 0;    // matches played, for "match 3"
    this.dirty = false; this.sent = -Infinity; this.heralded = -Infinity;
    /** id -> when they last registered or left @type {Map<number, number>} */
    this.acted = new Map();
    this.fresh = true; // the first tick tells everyone the line is empty: after a restart they may remember a match that is gone
  }
  // A private room: one contestant is enough, and matches are called quickly, for trying the bridge out.
  /** @param {string} name the room's name */
  privateRoom(name) { this.min = 1; this.call = 5000; } // eslint-disable-line no-unused-vars

  /** What a newcomer (or everyone, after a restart) is told. */
  state() { return { g: 'glass', ev: 'state', ...this.lineInfo(), match: this.cur ? this.cur.state() : null }; }
  lineInfo() { return { q: this.queue, call: this.callAt, max: G.MAX, min: this.min, round: this.round }; }

  /** 15 times a second, from Room.tick. @param {number} now */
  tick(now) {
    if (this.fresh) { this.fresh = false; this.send(this.state()); }
    if (!this.cur) this.strays(now);
    const players = this.room.players;
    // those in line who have gone (the room has already said) or wandered off
    for (const id of [...this.queue]) {
      const p = players.get(id);
      if (!p) { this.drop(id); continue; }
      if (p.s && !inArea(p.s.x, p.s.y)) { this.drop(id); this.tell(p, { g: 'glass', ev: 'drop', why: 'far' }); }
    }
    if (this.cur) { this.cur.tick(now); if (this.cur.over) { this.cur = null; this.dirty = true; } }
    // the next match: called once enough are in line and the one before has finished being played (its results may
    // still be showing)
    const playing = this.cur && this.cur.phase !== 'results';
    if (!playing && this.queue.length >= this.min) {
      const free = this.cur ? this.cur.until : now; // results on the boards until then
      if (!this.callAt) { this.callAt = Math.max(free, now + this.call); this.dirty = true; }
      if (this.queue.length >= G.MAX) { const soon = Math.max(free, now + LINE.full); if (soon < this.callAt) { this.callAt = soon; this.dirty = true; } }
      if (now >= this.callAt && !this.cur) this.start(now);
    } else if (this.callAt) { this.callAt = 0; this.dirty = true; }
    if (this.dirty && now - this.sent >= LINE.every) { this.dirty = false; this.sent = now; this.send({ g: 'glass', ev: 'queue', ...this.lineInfo() }); }
  }
  // anyone left up on the bridge's decks with no match going (a restart, a warp that never arrived): put back down
  /** @param {number} now */
  strays(now) {
    for (const p of this.room.players.values()) {
      if (!p.s || p.s.h < 2 || !G.inZone(p.s.x, p.s.y) || (p.warp && now < p.warp.until)) continue;
      this.warp(p, p.s.x < (G.START.x0 + G.FINISH.x1) / 2 ? G.DOWN.finish : G.DOWN.start, now);
    }
  }

  /** A JSON message with t: 'game' from a player. @param {Player} p @param {Record<string, unknown>} m */
  text(p, m) {
    if (m.g !== 'glass' || (m.join !== 1 && m.leave !== 1)) return;
    const now = this.room.now();
    if (now - (this.acted.get(p.id) ?? -Infinity) < LINE.gap) return;
    this.acted.set(p.id, now);
    if (m.leave === 1) { if (this.drop(p.id)) this.tell(p, { g: 'glass', ev: 'drop', why: 'self' }); return; }
    const no = (/** @type {string} */ why) => this.tell(p, { g: 'glass', ev: 'no', why });
    if (this.queue.includes(p.id)) return no('already');
    if (this.cur?.who.get(p.id)?.st === 'in') return no('playing');
    if (!p.s || p.s.ride) return no('ride');
    if (p.s.h > 1.5 || !inCircle(REACH, p.s.x, p.s.y)) return no('far');
    this.queue.push(p.id); this.dirty = true;
    // the first to wait, in the public copies: tell the chat, so others know they are wanted (not too often)
    if (this.queue.length === 1 && this.min > 1 && !this.cur && now - this.heralded > HERALD) {
      this.heralded = now;
      this.room.announce(`${p.name} is waiting to play the glass bridge: register in the pink circle at its booth by the cafeteria to play with them.`);
    }
  }
  /** Out of the line, if in it. @param {number} id @returns {boolean} */
  drop(id) { const i = this.queue.indexOf(id); if (i < 0) return false; this.queue.splice(i, 1); this.dirty = true; return true; }

  // Call the next match: the first in line, up to a full one. Anyone on a motorbike loses their place.
  /** @param {number} now */
  start(now) {
    /** @type {Player[]} */
    const picked = [];
    for (const id of [...this.queue]) {
      if (picked.length >= G.MAX) break;
      const p = this.room.players.get(id);
      if (!p || !p.s || !p.name) { this.drop(id); continue; }
      if (p.s.ride) { this.drop(id); this.tell(p, { g: 'glass', ev: 'drop', why: 'ride' }); continue; }
      picked.push(p);
    }
    this.callAt = 0; this.dirty = true;
    if (picked.length < this.min) return; // wait for more (the countdown starts again once there are enough)
    for (const p of picked) this.drop(p.id);
    this.round++;
    this.cur = new Glass(this, picked, now);
  }

  /** Before the room's own rules: true when the game vouches for this move (a warp it made, a jump on the bridge, a
   * fall from it), false when it refuses it, null to leave it to the room.
   * @param {Player} p @param {WireState} s @param {number} now @returns {boolean | null} */
  vouch(p, s, now) {
    const w = p.warp;
    if (w && now < w.until && Math.hypot(s.x - w.x, s.y - w.y) < 3 && Math.abs(s.h - w.h) < 1.5) { p.warp = null; return true; }
    return this.cur ? this.cur.vouch(p, s, now) : null;
  }
  /** @param {number} id */
  leave(id) { this.drop(id); this.acted.delete(id); this.cur?.leave(id); }
  /** A newcomer: what is going on. @param {Player} p */
  welcome(p) { this.tell(p, this.state()); }
  /** Who is playing a match now (still in it): the room sends them first to those watching. @returns {Set<number>} */
  featured() {
    const out = new Set();
    if (this.cur && this.cur.phase !== 'results') for (const e of this.cur.who.values()) if (e.st === 'in') out.add(e.id);
    return out;
  }

  /** @param {Record<string, unknown>} m */
  send(m) { this.room.broadcast(JSON.stringify({ t: 'game', ...m })); }
  /** @param {Player} p @param {Record<string, unknown>} m */
  tell(p, m) { p.conn.send(JSON.stringify({ t: 'game', ...m })); }
  /** Move a player at once (onto a deck, back down): their game is told to put them there, and the room lets them.
   * @param {Player} p @param {Spot} at @param {number} now */
  warp(p, at, now) { p.warp = { x: at.x, y: at.y, h: at.h, until: now + 6000 }; this.tell(p, { g: 'glass', ev: 'warp', x: at.x, y: at.y, h: at.h, a: at.a }); }
}

// ---------------------------------------------------------------- one match
// The contestants are taken up to the deck on the cafeteria roof. When the match starts, jump row by row, left or
// right. A tempered panel holds; the other breaks, and you fall to the plaza. Reach the auditorium roof before the time
// is up. Whatever has been stood on is known to all, so those behind can follow.
export class Glass {
  /** @param {PlazaGames} games @param {Player[]} picked @param {number} now */
  constructor(games, picked, now) {
    this.games = games; this.room = games.room; this.over = false;
    /** @type {'ready' | 'play' | 'results'} */
    this.phase = 'ready'; this.go = now + G.TIMES.ready; this.ends = this.go + G.TIMES.play; this.until = this.go;
    this.places = 0; this.downAt = 0;
    /** @type {Map<number, Entrant>} */
    this.who = new Map();
    for (const p of picked) this.add(p);
    const r = G.rng(1 + Math.floor(games.random() * 2 ** 31));
    /** which side holds in each row: secret */
    this.tempered = Array.from({ length: G.ROWS }, () => (r() < 0.5 ? 0 : 1));
    /** what has been stood on: row * 2 + side -> 'safe' | 'broken' @type {Map<number, 'safe' | 'broken'>} */
    this.panels = new Map();
    picked.forEach((p, i) => games.warp(p, G.startSpot(i), now));
    games.send({ g: 'glass', ev: 'start', round: games.round, go: this.go, ends: this.ends, list: this.list() });
    const waiting = games.queue.length;
    this.room.announce(`The glass bridge, match ${games.round}: ${this.who.size} contestant${this.who.size > 1 ? 's' : ''}.${waiting ? ` ${waiting} waiting for the next.` : ''}`);
  }
  /** a contestant number, 001 to 456, not taken in this match */
  number() {
    const taken = new Set([...this.who.values()].map(e => e.n));
    let n = 1 + Math.floor(this.games.random() * 456);
    while (taken.has(n)) n = (n % 456) + 1;
    return n;
  }
  /** @param {Player} p */
  add(p) { this.who.set(p.id, { id: p.id, n: this.number(), name: p.name, st: 'in' }); }
  /** @param {Entrant} e @param {string} why */
  out(e, why) { if (e.st !== 'in') return; e.st = 'out'; e.why = why; this.games.send({ g: 'glass', ev: 'out', id: e.id, n: e.n, why, left: this.alive() }); }
  /** @param {Entrant} e */
  done(e) { if (e.st !== 'in') return; e.st = 'done'; e.place = ++this.places; this.games.send({ g: 'glass', ev: 'done', id: e.id, n: e.n, place: e.place }); }
  alive() { let n = 0; for (const e of this.who.values()) if (e.st === 'in') n++; return n; }
  list() { return [...this.who.values()].map(e => ({ id: e.id, n: e.n, st: e.st, place: e.place })); }
  /** @param {number} id */
  leave(id) { const e = this.who.get(id); if (e) this.out(e, 'left'); }
  state() { return { phase: this.phase, round: this.games.round, until: this.until, go: this.go, ends: this.ends, list: this.list(), panels: [...this.panels].map(([k, v]) => [k >> 1, k & 1, v]) }; }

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
    if (this.phase === 'results') {
      if (this.downAt && now >= this.downAt) { this.downAt = 0; this.down(now); }
      if (now >= this.until) this.over = true;
      return;
    }
    if (this.phase === 'ready') {
      for (const e of this.who.values()) if (!players.get(e.id)) this.out(e, 'left');
      if (now < this.go) return;
      // whoever is not up on the deck by now (their game never took them up, or they came down) is out
      for (const e of this.who.values()) { const s = players.get(e.id)?.s; if (e.st === 'in' && (!s || !G.onStart(s.x, s.y, s.h))) this.out(e, 'left'); }
      this.phase = 'play'; this.until = this.ends;
    }
    for (const e of this.who.values()) {
      if (e.st !== 'in') continue;
      const s = players.get(e.id)?.s;
      if (!s || !G.inZone(s.x, s.y)) { this.out(e, 'left'); continue; }
      if (s.h < G.START.h - 3) { this.out(e, 'fell'); continue; }
      if (G.onFinish(s.x, s.y, s.h)) { this.done(e); continue; }
      const pan = G.panelAt(s.x, s.y, s.h); if (!pan) continue;
      const k = pan.row * 2 + pan.side;
      if (this.panels.has(k)) { if (this.panels.get(k) === 'broken') this.out(e, 'fell'); continue; } // nobody stands on broken glass
      const holds = this.tempered[pan.row] === pan.side;
      this.panels.set(k, holds ? 'safe' : 'broken');
      this.games.send({ g: 'glass', ev: holds ? 'safe' : 'break', row: pan.row, side: pan.side, id: e.id });
      if (!holds) this.out(e, 'fell');
    }
    if (now >= this.ends || !this.alive()) {
      this.games.send({ g: 'glass', ev: 'shatter' }); // the glass left goes, and whoever is still on it
      this.end(now);
    }
  }
  /** the match is over: everyone still in is out, then the results for a few seconds @param {number} now */
  end(now) {
    for (const e of this.who.values()) this.out(e, 'time');
    this.phase = 'results'; this.until = now + G.TIMES.results; this.downAt = now + 3500;
    const won = [...this.who.values()].filter(e => e.st === 'done').sort((a, b) => (a.place ?? 0) - (b.place ?? 0));
    this.games.send({ g: 'glass', ev: 'end', until: this.until, list: this.list() });
    const first = won[0];
    this.room.announce(`The glass bridge, match ${this.games.round}: ${won.length} of ${this.who.size} made it.${first ? ` First: contestant ${num(first.n)} (${first.name}).` : ''}`);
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
