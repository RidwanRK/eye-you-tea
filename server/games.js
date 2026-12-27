// @ts-check
// The glass bridge over the mosque plaza, run by the game server inside a copy of the campus (server/room.js): from
// the cafeteria roof to the auditorium roof. Plain logic with no Cloudflare in it (tests/games.test.js).
//
// Lining up (shared/games/plaza.js, LINE). A player registers in the pink circle at the booth
// ({ t: 'game', g: 'glass', join: 1 }) and can leave the line the same way ({ leave: 1 }). Once LINE.min are in line
// and no match is being played, the next match is called after a countdown (LINE.call, or LINE.full once there are
// enough for a full match); the first in line, up to a full match, are taken into it, and the rest wait for the one
// after. One match at a time: whoever registers while it is on waits for it to end. Once registered, a player can go
// anywhere on campus, on foot or on a motorbike: when their match is called they are taken up to the bridge's start
// deck from wherever they are (their game gets them off the motorbike first).
//
// A place is only lost by leaving the line. Whoever loses their connection or reloads the page has theirs kept for
// LINE.grace (in a match, LINE.back) and gets it back by the key their game connects with (server/room.js, join); while
// they are away the line goes on without them, and they are still first when they return. The line is also saved
// (`save`), so that a new version of the server, which cuts every connection, does not empty it; contestants in a match
// it interrupted go back in at the front. Whoever is called but never turns up on the deck (a frozen browser tab) is
// put first in line for the next match, once.
//
// It costs almost nothing to run. Players already say where they are, many times a second, and that is all the game
// needs to judge them: which panel someone lands on, who falls, who reaches the far deck. A player sends a message only
// to register or leave the line. What the server says goes to everyone as small JSON events ({ t: 'game', g, ev, ... });
// the line is told at most every LINE.every ms, however many join at once.
import { LINE, inCircle } from '../shared/games/plaza.js';
import * as G from '../shared/games/glass.js';
import { chance } from './guard.js';

/** @typedef {import('./room.js').Room} Room */
/** @typedef {import('./room.js').Player} Player */
/** @typedef {import('../shared/protocol.js').WireState} WireState */
/** Someone playing: their contestant number, and in, out or done (over the bridge).
 * up: seen on the bridge since the call; hold: gone, and their place kept until then (0: here); spot: where to put them
 * back; nudged: when they were last told to go there; at: when they went out;
 * row: the furthest they have stood on glass that held, which has been paid for (server/purse.js), -1 for none
 * @typedef {{ id: number, n: number, name: string, st: 'in' | 'out' | 'done', place?: number, why?: string, up: boolean, hold: number, spot: Spot, nudged: number, at: number, row: number }} Entrant */
/** row, side: the panel it is on, if any @typedef {{ x: number, y: number, h: number, a: number, row?: number, side?: number }} Spot */
/** What is kept of the line across a restart of the server.
 * @typedef {{ at: number, round: number, pace: number, min: number, call: number, line: { id: number, key: string }[] }} Saved */

const NUDGE = 1500;    // ms between tellings to go up to the bridge, to a contestant not there yet
const FALL = 4000;     // ms after which someone out of the match should have reached the ground
const SAVE_EVERY = 1000, SAVE_AGAIN = 60000; // ms: the line is saved at most, and (while anyone is in it) at least, this often
const HERALD = 120000; // ms: "someone is waiting to play" goes to the chat at most this often
// a little wider than the circle drawn: the position the server has may be a few steps behind one just walked in
const REACH = { ...G.BOOTH, r: G.BOOTH.r + LINE.slack };

export class PlazaGames {
  /** @param {Room} room @param {{ min?: number, random?: () => number }} [o] min: contestants a match needs */
  constructor(room, { min = LINE.min, random = chance } = {}) {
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
    /** id -> whose place is kept while they are not here @type {Map<number, { key: string, until: number, muted: boolean }>} */
    this.away = new Map();
    /** those called who did not turn up, and were put back in line @type {Set<number>} */
    this.missed = new Set();
    this.pace = 120000; // ms from one match's call to the next, about: for "about 4 min"
    /** keeps the line somewhere a restart does not reach (server/channel.js) @type {((s: Saved) => void) | null} */
    this.save = null; this.unsaved = false; this.savedAt = 0;
    this.fresh = true; // the first tick tells everyone the line is empty: after a restart they may remember a match that is gone
  }
  // A private room: one contestant is enough, and matches are called quickly, for trying the bridge out.
  /** @param {string} name the room's name */
  privateRoom(name) { this.min = 1; this.call = 5000; } // eslint-disable-line no-unused-vars

  /** What a newcomer (or everyone, after a restart) is told. */
  state() { return { g: 'glass', ev: 'state', ...this.lineInfo(), match: this.cur ? this.cur.state() : null }; }
  lineInfo() { return { q: this.queue.filter(id => !this.away.has(id)), call: this.callAt, max: G.MAX, min: this.min, round: this.round, pace: Math.round(this.pace) }; }
  /** The player, if they can be taken up to the bridge now. @param {number} id @returns {Player | null} */
  here(id) { const p = this.room.players.get(id); return p && p.s && p.name && !this.away.has(id) ? p : null; }
  changed() { this.dirty = this.unsaved = true; }

  /** 15 times a second, from Room.tick. @param {number} now */
  tick(now) {
    if (this.fresh) { this.fresh = false; this.send(this.state()); }
    this.strays(now);
    // whoever has been gone too long for their place to be kept; wherever the rest are, they keep theirs
    for (const [id, a] of this.away) if (now >= a.until && !this.room.players.has(id)) { this.away.delete(id); this.leave(id); }
    if (this.cur) { this.cur.tick(now); if (this.cur.over) { this.cur = null; this.dirty = true; } }
    // the next match: called once enough are in line and the one before has finished being played (its results may
    // still be showing)
    const playing = this.cur && this.cur.phase !== 'results';
    let ready = 0; if (!playing) for (const id of this.queue) if (this.here(id)) ready++;
    if (!playing && ready >= this.min) {
      const free = this.cur ? this.cur.until : now; // results on the boards until then
      if (!this.callAt) { this.callAt = Math.max(free, now + this.call); this.dirty = true; }
      if (ready >= G.MAX) { const soon = Math.max(free, now + LINE.full); if (soon < this.callAt) { this.callAt = soon; this.dirty = true; } }
      if (now >= this.callAt && !this.cur) this.start(now);
    } else if (this.callAt) { this.callAt = 0; this.dirty = true; }
    if (this.dirty && now - this.sent >= LINE.every) { this.dirty = false; this.sent = now; this.send({ g: 'glass', ev: 'queue', ...this.lineInfo() }); }
    if (this.save && now - this.savedAt >= (this.unsaved ? SAVE_EVERY : this.queue.length || playing ? SAVE_AGAIN : Infinity)) { this.unsaved = false; this.savedAt = now; this.save(this.snapshot(now)); }
  }
  // Anyone up on the bridge who is not playing (a restart, a match that ended while they were cut off): put back down.
  /** @param {number} now */
  strays(now) {
    for (const p of this.room.players.values()) {
      if (!p.s || p.s.h < 2 || !G.inZone(p.s.x, p.s.y) || (p.warp && now < p.warp.again)) continue;
      const e = this.cur?.who.get(p.id);
      if (e && (e.st === 'in' || (e.st === 'done' && this.cur?.phase !== 'results') || (e.st === 'done' && this.cur?.downAt) || (e.st === 'out' && now - e.at < FALL))) continue; // playing, watching from the far deck, or falling
      this.bringDown(p, p.s, now);
    }
  }
  /** @param {Player} p @param {WireState} s @param {number} now */
  bringDown(p, s, now) { this.warp(p, s.x < (G.START.x0 + G.FINISH.x1) / 2 ? G.DOWN.finish : G.DOWN.start, now); }

  // ---------------------------------------------------------------- keeping places
  /** Someone's connection has gone: whether their place, in line or in the match, is kept for them.
   * @param {Player} p @param {number} now @returns {boolean} */
  keep(p, now) {
    const queued = this.queue.includes(p.id), e = this.cur?.who.get(p.id), playing = !!e && e.st === 'in' && this.cur?.phase !== 'results';
    if (!p.key || (!queued && !playing)) return false;
    this.away.set(p.id, { key: p.key, until: now + (queued ? LINE.grace : LINE.back), muted: p.muted });
    if (e && playing) e.hold = now + LINE.back;
    this.changed(); return true;
  }
  /** The id whose place is kept under this key, if any. @param {string} key @returns {number | null} */
  claim(key) { for (const [id, a] of this.away) if (a.key === key) return id; return null; }
  /** Everyone who is still to play, to save. @param {number} now @returns {Saved} */
  snapshot(now) {
    const c = this.cur, playing = c && c.phase !== 'results' ? [...c.who.values()].filter(e => e.st === 'in').map(e => e.id) : [];
    const line = [...playing, ...this.queue].map(id => ({ id, key: this.room.players.get(id)?.key || this.away.get(id)?.key || '' })).filter(l => l.key);
    return { at: now, round: this.round, pace: this.pace, min: this.min, call: this.call, line };
  }
  /** After a restart: the line as it was saved, each place kept for whoever is not back yet.
   * @param {Saved | undefined} was @param {number} now */
  restore(was, now) {
    if (!was || !Array.isArray(was.line)) return;
    this.round = was.round || 0; this.pace = was.pace || this.pace; this.min = was.min || this.min; this.call = was.call || this.call;
    const old = now - was.at > LINE.grace + SAVE_AGAIN;
    for (const { id, key } of was.line) {
      if (this.queue.includes(id)) continue;
      if (this.room.players.get(id)?.key !== key) { if (old) continue; this.away.set(id, { key, until: now + LINE.grace, muted: false }); }
      this.queue.push(id);
    }
    this.dirty = true;
  }

  /** A JSON message with t: 'game' from a player. @param {Player} p @param {Record<string, unknown>} m */
  text(p, m) {
    if (m.g === 'glass' && m.stone === 1) { this.stone(p, m.row, m.side); return; }
    if (m.g !== 'glass' || (m.join !== 1 && m.leave !== 1)) return;
    const now = this.room.now();
    if (now - (this.acted.get(p.id) ?? -Infinity) < LINE.gap) return;
    this.acted.set(p.id, now);
    if (m.leave === 1) { if (this.drop(p.id)) this.tell(p, { g: 'glass', ev: 'drop', why: 'self' }); return; }
    const no = (/** @type {string} */ why) => this.tell(p, { g: 'glass', ev: 'no', why });
    if (this.queue.includes(p.id)) return no('already');
    if (this.cur?.who.get(p.id)?.st === 'in') return no('playing');
    if (!p.s) return no('far');
    if (p.s.ride || p.on) return no('ride');
    if (p.s.h > 1.5 || !inCircle(REACH, p.s.x, p.s.y)) return no('far');
    this.queue.push(p.id); this.changed();
    // the first to wait, in the public copies: tell the chat, so others know they are wanted (not too often)
    if (this.queue.length === 1 && this.min > 1 && !this.cur && now - this.heralded > HERALD) {
      this.heralded = now;
      this.room.announce(`${p.name} wants to play the glass bridge: join at the pink circle.`, [p.id]);
    }
  }
  /** Someone throws a stone at a panel, { t: 'game', g: 'glass', stone: 1, row, side }. Everyone is told ({ ev: 'stone' }), or they
   * alone why not ({ ev: 'nostone', why }: none left, busy, late: not there or not now, bank). @param {Player} p @param {unknown} row @param {unknown} side */
  async stone(p, row, side) {
    const c = this.cur, may = () => !!c && this.cur === c && this.room.players.get(p.id) === p && c.mayThrow(p, row, side, this.room.now());
    const got = may() ? await this.room.purse.throwStone(p, may) : 'late';
    if (got === 'thrown') c?.throwStone(p, Number(row), Number(side), this.room.now()); else this.tell(p, { g: 'glass', ev: 'nostone', why: got });
  }
  /** Out of the line, if in it. @param {number} id @returns {boolean} */
  drop(id) { const i = this.queue.indexOf(id); if (i < 0) return false; this.queue.splice(i, 1); this.missed.delete(id); this.changed(); return true; }

  // Call the next match: the first in line, up to a full one, from wherever they are (Glass warps them to the deck).
  /** @param {number} now */
  start(now) {
    /** @type {Player[]} */
    const picked = [];
    for (const id of [...this.queue]) {
      if (picked.length >= G.MAX) break;
      const p = this.here(id); if (p) picked.push(p); // whoever is cut off just now keeps their place for the next match
    }
    this.callAt = 0; this.changed();
    if (picked.length < this.min) return; // wait for more (the countdown starts again once there are enough)
    const taken = new Set(picked.map(p => p.id)); this.queue = this.queue.filter(id => !taken.has(id));
    this.round++;
    this.cur = new Glass(this, picked, now);
  }

  /** Called, but they never turned up on the deck: first in line for the next match, the first time.
   * @param {number[]} ids */
  again(ids) {
    const kept = ids.filter(id => this.room.players.has(id) && !this.queue.includes(id) && !this.missed.has(id));
    for (const id of ids) {
      const p = this.room.players.get(id), k = kept.includes(id); if (k) this.missed.add(id); else this.missed.delete(id);
      if (p) this.tell(p, { g: 'glass', ev: 'drop', why: 'missed', kept: k ? 1 : 0 });
    }
    this.queue.unshift(...kept); this.changed();
  }

  /** Before the room's own rules: true when the game vouches for this move (a warp it made, a jump on the bridge, a
   * fall from it), false when it refuses it, 'wait' when it is to be ignored for now, null to leave it to the room.
   * @param {Player} p @param {WireState} s @param {number} now @returns {boolean | null | 'wait'} */
  vouch(p, s, now) {
    const w = p.warp;
    if (w && now < w.until && Math.hypot(s.x - w.x, s.y - w.y) < 3 && Math.abs(s.h - w.h) < 1.5) { p.warp = null; return true; }
    const said = this.cur ? this.cur.vouch(p, s, now) : null;
    // up there with no match to be in: it was cut short by a restart, or ended while they were cut off
    if (said === null && !this.cur?.who.has(p.id) && G.onBridge(s.x, s.y, s.h)) { if (!w || now >= w.again) this.bringDown(p, s, now); return 'wait'; }
    return said;
  }
  /** A move the room has believed: judged at once, so that nothing between two ticks is missed. @param {Player} p @param {number} now */
  moved(p, now) { this.cur?.moved(p, now); }
  /** Gone for good. @param {number} id */
  leave(id) { this.drop(id); this.acted.delete(id); this.missed.delete(id); this.cur?.leave(id); }
  /** A newcomer, or someone back in their place: what is going on. @param {Player} p */
  welcome(p) { if (this.away.delete(p.id)) this.changed(); this.tell(p, this.state()); }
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
  warp(p, at, now) { this.room.alight(p, 'called'); p.warp = { x: at.x, y: at.y, h: at.h, until: now + 20000, again: now + 3000 }; this.tell(p, { g: 'glass', ev: 'warp', ...at }); }
}

// ---------------------------------------------------------------- one match
// The contestants are taken up to the deck on the cafeteria roof. When the match starts, jump row by row, left or
// right. A tempered panel holds; the other breaks, and you fall to the plaza. Reach the auditorium roof before the time
// is up. Whatever has been stood on is known to all, so those behind can follow. A stone from the shop thrown at a panel of
// the next row finds out the same without anyone standing on it, and that too is known to all.
export class Glass {
  /** @param {PlazaGames} games @param {Player[]} picked @param {number} now */
  constructor(games, picked, now) {
    this.games = games; this.room = games.room; this.over = false;
    /** @type {'ready' | 'play' | 'results'} */
    this.phase = 'ready'; this.go = now + G.TIMES.ready; this.ends = this.go + G.TIMES.play; this.until = this.go;
    this.places = 0; this.downAt = 0; this.called = now;
    /** @type {Map<number, Entrant>} */
    this.who = new Map();
    picked.forEach((p, i) => this.add(p, G.startSpot(i), now));
    const r = G.rng(1 + Math.floor(games.random() * 2 ** 31));
    /** which side holds in each row: secret */
    this.tempered = Array.from({ length: G.ROWS }, () => (r() < 0.5 ? 0 : 1));
    /** what has been stood on: row * 2 + side -> 'safe' | 'broken' @type {Map<number, 'safe' | 'broken'>} */
    this.panels = new Map();
    /** thrown, and not down yet @type {{ id: number, row: number, side: number, at: number }[]} */
    this.stones = [];
    for (const p of picked) games.warp(p, /** @type {Entrant} */ (this.who.get(p.id)).spot, now);
    games.send({ g: 'glass', ev: 'start', round: games.round, go: this.go, ends: this.ends, list: this.list() });
  }
  /** a contestant number, 001 to 456, not taken in this match */
  number() {
    const taken = new Set([...this.who.values()].map(e => e.n));
    let n = 1 + Math.floor(this.games.random() * 456);
    while (taken.has(n)) n = (n % 456) + 1;
    return n;
  }
  /** @param {Player} p @param {Spot} spot @param {number} now */
  add(p, spot, now) { this.who.set(p.id, { id: p.id, n: this.number(), name: p.name, st: 'in', up: false, hold: 0, spot, nudged: now, at: 0, row: -1 }); }
  /** @param {Entrant} e @param {string} why */
  out(e, why) { if (e.st !== 'in') return; e.st = 'out'; e.why = why; e.at = this.room.now(); this.games.unsaved = true; this.games.send({ g: 'glass', ev: 'out', id: e.id, n: e.n, why, left: this.alive() }); }
  /** @param {Entrant} e */
  done(e) { if (e.st !== 'in') return; e.st = 'done'; e.place = ++this.places; this.games.unsaved = true; this.games.send({ g: 'glass', ev: 'done', id: e.id, n: e.n, place: e.place }); }
  alive() { let n = 0; for (const e of this.who.values()) if (e.st === 'in') n++; return n; }
  list() { return [...this.who.values()].map(e => ({ id: e.id, n: e.n, st: e.st, place: e.place })); }
  /** @param {number} id */
  leave(id) { const e = this.who.get(id); if (e) this.out(e, 'left'); }
  state() { return { phase: this.phase, round: this.games.round, until: this.until, go: this.go, ends: this.ends, list: this.list(), panels: [...this.panels].map(([k, v]) => [k >> 1, k & 1, v]) }; }

  /** Whether they can throw a stone at a panel now: playing, and it is in the row after theirs, which nobody knows anything of yet.
   * @param {Player} p @param {unknown} row @param {unknown} side @param {number} now */
  mayThrow(p, row, side, now) {
    const s = p.s, e = this.who.get(p.id); if (!s || e?.st !== 'in' || e.hold || this.phase !== 'play' || now >= this.ends) return false;
    if (typeof row !== 'number' || side !== 0 && side !== 1 || row >= G.ROWS || this.panels.has(row * 2) || this.panels.has(row * 2 + 1)) return false;
    const on = G.rowAt(s.x, s.y, s.h); return on !== null && row === on + 1 && !this.stones.some(b => b.row === row);
  }
  /** @param {Player} p @param {number} row @param {number} side @param {number} now */
  throwStone(p, row, side, now) {
    const s = p.s; if (!s) return;
    this.stones.push({ id: p.id, row, side, at: now + G.TOSS * 1000 });
    const r = (/** @type {number} */ v) => Math.round(v * 100) / 100;
    this.games.send({ g: 'glass', ev: 'stone', id: p.id, row, side, x: r(s.x), y: r(s.y), h: r(s.h) });
  }
  /** A panel is found out, by someone standing on it or by their stone. @param {number} row @param {number} side @param {number} id */
  reveal(row, side, id) {
    const k = row * 2 + side, holds = this.tempered[row] === side; if (this.panels.has(k)) return;
    this.panels.set(k, holds ? 'safe' : 'broken');
    this.games.send({ g: 'glass', ev: holds ? 'safe' : 'break', row, side, id });
  }

  /** Told again to go up to their place, now and then. @param {Entrant} e @param {Player} p @param {number} now */
  nudge(e, p, now) { if (now - e.nudged >= NUDGE) { e.nudged = now; this.games.warp(p, e.spot, now); } }
  /** @param {Player} p @param {WireState} s @param {number} now @returns {boolean | null | 'wait'} */
  vouch(p, s, now) {
    const e = this.who.get(p.id);
    // back after losing their connection: if their page was reloaded they are at the main gate, and are put back up
    if (e && e.st === 'in' && e.hold && this.phase !== 'results' && !G.onBridge(s.x, s.y, s.h)) { this.nudge(e, p, now); return 'wait'; }
    if (!e || !G.inZone(s.x, s.y)) return null;
    if (s.h > G.FINISH.h + 1.5) return false;
    if (e.st === 'in' && this.phase !== 'results' && !this.reachable(e, s)) { this.nudge(e, p, now); return 'wait'; } // put back where they were
    return !p.s || this.room.near(p, s, now, 12);
  }
  // Whether they can have got to the glass or the deck they say they are on: row by row, over none that nobody knows the
  // right side of. The game waits on such glass until the server has said whether it holds, so the server has always heard
  // of them there; rows known to hold may be crossed while the connection is stuck. Without this, a modified game could
  // fly over the glass to the far deck.
  /** @param {Entrant} e @param {WireState} s */
  reachable(e, s) {
    const to = G.onFinish(s.x, s.y, s.h) ? G.ROWS : G.panelAt(s.x, s.y, s.h)?.row ?? -1;
    for (let r = e.row + 1; r < to; r++) if (this.panels.get(r * 2) !== 'safe' && this.panels.get(r * 2 + 1) !== 'safe') return false;
    return true;
  }
  /** @param {Player} p @param {number} now */
  moved(p, now) {
    const e = this.who.get(p.id), s = p.s; if (!e || !s || e.st !== 'in' || this.phase === 'results') return;
    if (G.onBridge(s.x, s.y, s.h)) { e.up = true; e.hold = 0; this.games.missed.delete(e.id); }
    if (this.phase === 'play' && now < this.ends) this.judge(e, s);
  }
  /** @param {Entrant} e @param {WireState} s */
  judge(e, s) {
    if (!G.inZone(s.x, s.y)) return this.out(e, 'left');
    if (s.h < G.START.h - 3) return this.out(e, 'fell');
    if (G.onFinish(s.x, s.y, s.h)) return this.done(e);
    const pan = G.panelAt(s.x, s.y, s.h); if (!pan) return;
    const holds = this.tempered[pan.row] === pan.side; this.reveal(pan.row, pan.side, e.id);
    if (!holds) return this.out(e, 'fell'); // nobody stands on broken glass
    if (pan.row > e.row) { e.row = pan.row; this.room.purse.earn(this.room.players.get(e.id), 'glass'); }
    if (e.spot.row !== pan.row || e.spot.side !== pan.side) e.spot = { ...G.centre(pan), a: -Math.PI / 2, row: pan.row, side: pan.side };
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
      for (const e of this.who.values()) { const p = players.get(e.id); if (e.st === 'in' && !e.up && !e.hold && p) this.nudge(e, p, now); }
      if (now < this.go) return;
      // whoever has come down from the deck is out; whoever never got there missed it, and goes back in line
      const late = [];
      for (const e of this.who.values()) {
        const s = players.get(e.id)?.s; if (e.st !== 'in' || e.hold || (s && G.onBridge(s.x, s.y, s.h))) continue;
        if (!e.up) late.push(e.id);
        this.out(e, e.up ? 'left' : 'missed');
      }
      if (late.length) this.games.again(late);
      this.phase = 'play'; this.until = this.ends;
    }
    for (const b of this.stones) if (now >= b.at) this.reveal(b.row, b.side, b.id);
    this.stones = this.stones.filter(b => now < b.at);
    for (const e of this.who.values()) {
      if (e.st !== 'in') continue;
      if (e.hold) { if (now >= e.hold) this.out(e, 'left'); continue; } // cut off: their place is kept a while
      const s = players.get(e.id)?.s;
      if (s) this.judge(e, s); else this.out(e, 'left');
    }
    if (now >= this.ends || !this.alive()) {
      this.games.send({ g: 'glass', ev: 'shatter' }); // the glass left goes, and whoever is still on it
      this.end(now);
    }
  }
  /** the match is over: everyone still in is out, then the results for a few seconds @param {number} now */
  end(now) {
    for (const e of this.who.values()) this.out(e, 'time');
    this.phase = 'results'; this.until = now + G.TIMES.results; this.downAt = now + 3500; this.games.unsaved = true;
    this.games.pace += 0.3 * (this.until - this.called - this.games.pace);
    const won = [...this.who.values()].filter(e => e.st === 'done').sort((a, b) => (a.place ?? 0) - (b.place ?? 0));
    this.games.send({ g: 'glass', ev: 'end', until: this.until, list: this.list() });
    if (won.length) this.room.announce(`${won[0].name} won the glass bridge.`); // the first across; nobody across is no news
  }
  // Everyone still up on a deck back down to the plaza.
  /** @param {number} now */
  down(now) {
    for (const e of this.who.values()) {
      const p = this.room.players.get(e.id), s = p?.s; if (!p || !s) continue; // those missed here are found by strays()
      if (G.onFinish(s.x, s.y, s.h)) this.games.warp(p, G.DOWN.finish, now);
      else if (G.onStart(s.x, s.y, s.h)) this.games.warp(p, G.DOWN.start, now);
    }
  }
}
