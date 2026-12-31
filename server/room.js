// @ts-check
// One copy of the campus with up to CAPACITY players: who is here, where they are, and what each of them is told.
// Plain logic with no Cloudflare in it, so the tests can run it (tests/room.test.js); server/channel.js connects it to
// the players' WebSockets.
//
// Players move on their own computers (the movement rules in shared/sim.js) and say where they are, up to 10 times a
// second. The server believes them within limits: faster than a bike can go, inside a wall, or more messages than a
// game sends, and the update is refused; enough refusals and the player is sent away. 15 times a second, each player is
// sent the players near them (the NEAR nearest within RANGE metres) who have moved since, every one of those at least
// every KEEP_ALIVE ms, and every 2 seconds where everyone is, for the map. Each state goes with the time it was true
// (`when`), so that the game can draw it then (shared/smooth.js).
// Chat goes to everyone in the room (any words; only control characters and text-direction tricks are taken out), and
// the last HISTORY lines are given to each newcomer. The mini-games on the plaza run in here too (server/games.js).
import { cleanName, cleanText } from '../shared/names.js';
import { decodeStateMessage, encodeState, encodeSnapshot, encodeMinimap, PROTOCOL } from '../shared/protocol.js';
import { PILLION } from '../shared/pillion.js';
import { readParked, PARK_EVERY } from '../shared/parked.js';
import { isEvent, wellFormed } from '../shared/games/solo.js';
import { take } from './guard.js';
import { PlazaGames } from './games.js';
import { Purse, memoryBank } from './purse.js';
import { Fights } from './fights.js';

/** @typedef {import('../shared/protocol.js').WireState} WireState */
/** @typedef {import('../shared/collision.js').Collision} Collision */
/** What the room needs of a connection: server/channel.js wraps a WebSocket in this.
 * @typedef {{ send: (data: string | Uint8Array) => void, close: (code: number, reason: string) => void }} Conn */
/** What a player was last sent of another: the time of that state, when it was sent, and the tick it was last near in.
 * @typedef {{ t: number, at: number, tick: number }} Sent */
/** s: the state believed, at: when it arrived, t: when it was true (server time), bytes: s as sent to others,
 * clock: for turning the sender's clock into ours (`when`), sent: what this player has been sent of each one near
 * @typedef {{ id: number, conn: Conn, name: string, shirt: number, s: WireState | null, at: number, t: number, bytes: Uint8Array | null, clock: { lo: number, prev: number, since: number } | null, sent: Map<number, Sent>, strikes: number[], count: number, window: number, said: number[], muted: boolean, texts: number, over: number, key: string, warp: { x: number, y: number, h: number, until: number, again: number } | null, on: number, pillion: number, boarded: number, wallet: string, from: string, spare: number, names: import('./guard.js').Pace, events: import('./guard.js').Pace, parked: import('../shared/parked.js').Parked[], parks: import('./guard.js').Pace }} Player
 * parked: their motorbike and bicycle, where they have left them (shared/parked.js); parks: how many more times they may say so just now
 * from: the network they connect from, '' if not known; spare: metres they may still move at once (`near`); names, events:
 * how many more changes of name, and events of a game played alone, are passed on just now
 * wallet: the secret key of their coins (server/purse.js), '' until they have said it
 * on: whose motorbike they are on the back of, pillion: who is on the back of theirs (ids, 0 for nobody), boarded: when
 * they last got on one
 * key: a secret their game made up, to get their place in a mini-game back after losing the connection ('' if none)
 * texts, over: text messages in this second, and seconds in a row with too many messages */
/** A chat line; id 0 is the game itself (mini-game results and the like). @typedef {{ id: number, name: string, text: string, time: number }} Line */

// CAPACITY: each player sends up to 10 messages a second, and Cloudflare advises keeping one Durable Object under about
// 1,000 a second (docs/SERVER.md); more people than this go to the next copy of the campus.
export const CAPACITY = 100, RANGE = 150, NEAR = 30, TICK_HZ = 15, MAP_EVERY = 2000, KEEP_ALIVE = 500;
const CLOCK_WINDOW = 5000; // ms: the quickest of the last 5 to 10 seconds' messages sets a sender's clock (`when`)
const MAX_SPEED = 21, SLACK = 3; // m/s (a motorbike boosts to 18) and metres of leeway for messages arriving in bunches
// Messages a second. A connection held back by the network delivers everything at once when it recovers (ten a second for
// as long as it was stuck), which is no reason to send anyone away: only a flood no hold-back explains is (CUT_OFF), or
// too many for OVER seconds in a row. Text messages, which may go on to everyone, are ignored past PER_SECOND.
const PER_SECOND = 30, CUT_OFF = 600, OVER = 8;
// What goes on to everyone else costs a hundred times what it cost its sender, so it has a pace of its own: ms for one more,
// and how many may come at once. A game sends some 5 events a second at most (a fight with a fish), for a while.
const NAMES = { every: 3000, max: 6 }, EVENTS = { every: 1000 / 6, max: 60 }, PARKS = { every: PARK_EVERY * 0.8, max: 6 };
// Places in one copy of the campus for one network, so that one computer cannot fill it. As many as this, because a whole
// campus may be behind one address: the rest of them go to the next copy.
export const SHARE = 80;
export const IDLE = 6 * 60e3; // ms: a game says something every 5 s, and closes by itself after 4 minutes in the background
const KEPT_OUT = 10 * 60e3, KEPT_QUIET = 24 * 3600e3; // ms someone sent away, or muted, by a moderator stays so
const KEY = /^[\w-]{16,40}$/;
const STRIKES = 30, STRIKE_WINDOW = 10000; // refused updates within that many ms before the player is sent away
const TEXT_MAX = 1024;
export const HISTORY = 30, CHAT_GAP = 1500, CHAT_BURST = 5, CHAT_WINDOW = 10000; // a line per 1.5 s, at most 5 in 10 s

export class Room {
  /** @param {{ col: Collision, spawn: { x: number, y: number }, capacity?: number, now?: () => number, games?: { min?: number, random?: () => number }, bank?: import('./purse.js').Bank }} o
   * games.min: how many contestants a mini-game needs (1 in a private room, for trying them alone); bank: keeps the coins */
  constructor({ col, spawn, capacity = CAPACITY, now = () => Date.now(), games = {}, bank = memoryBank() }) {
    this.col = col; this.spawn = spawn; this.capacity = capacity; this.now = now;
    /** @type {Map<number, Player>} */
    this.players = new Map();
    this.nextId = 1; this.lastMap = 0; this.ticks = 0;
    /** @type {Line[]} */
    this.chat = [];
    this.games = new PlazaGames(this, games); this.purse = new Purse(this, bank); this.fights = new Fights(this);
    /** keys of those sent away or muted by a moderator, and until when: not kept through a restart @type {Map<string, { out: number, quiet: number }>} */
    this.marks = new Map();
    this.adopted = false; // players from before a restart: their games are told that nobody rides with anybody now
  }
  get size() { return this.players.size; }

  /** A new connection. Returns its id, or null when the room is full (the connection has then been told so). With the key
   * of someone whose place in a mini-game is being kept, it is them again: the same id, and let in even if it is full.
   * @param {Conn} conn @param {string} [key] @param {string} [from] the network they are on @returns {number | null} */
  join(conn, key = '', from = '') {
    if (!KEY.test(key)) key = '';
    if ((this.marks.get(key)?.out ?? 0) > this.now()) { conn.send(JSON.stringify({ t: 'bye', why: 'removed by a moderator' })); conn.close(1008, 'removed by a moderator'); return null; }
    // their old connection may not know yet that it is dead
    if (key) for (const q of this.players.values()) if (q.key === key) { this.leave(q.id); q.conn.close(4001, 'replaced'); break; }
    const back = key ? this.games.claim(key) : null;
    let same = 0; if (from) for (const q of this.players.values()) if (q.from === from) same++;
    if (back === null && (this.players.size >= this.capacity || same >= SHARE)) { conn.send(JSON.stringify({ t: 'full' })); conn.close(1013, 'full'); return null; }
    const now = this.now();
    let id = back ?? 0;
    if (!id) {
      while (this.nextId > 65535 || this.players.has(this.nextId) || this.games.away.has(this.nextId)) this.nextId = (this.nextId % 65535) + 1; // an id travels as 16 bits
      id = this.nextId++;
    }
    const p = this.player(id, conn, '', 0, now); p.key = key; p.from = from; p.muted = !!this.games.away.get(id)?.muted || (this.marks.get(key)?.quiet ?? 0) > now;
    this.players.set(id, p);
    conn.send(JSON.stringify({ t: 'welcome', id, time: now, players: [...this.players.values()].filter(p => p.id !== id && p.name).map(p => ({ id: p.id, name: p.name, shirt: p.shirt })), chat: this.chat }));
    return id;
  }

  // A connection that was already here before the server restarted (server/channel.js): same id, same name.
  /** @param {Conn} conn @param {{ id: number, name?: string, shirt?: number, muted?: boolean, key?: string, wallet?: string, from?: string }} was */
  adopt(conn, was) {
    const p = this.player(was.id, conn, was.name || '', was.shirt || 0, this.now()); p.muted = !!was.muted; p.key = was.key || ''; p.wallet = was.wallet || ''; p.from = was.from || ''; this.adopted = true;
    this.players.set(was.id, p); if (p.wallet) { this.purse.armed(p); this.fights.back(p); }
    this.nextId = Math.max(this.nextId, was.id + 1);
  }

  /** @param {number} id @param {Conn} conn @param {string} name @param {number} shirt @param {number} now @returns {Player} */
  player(id, conn, name, shirt, now) { return { id, conn, name, shirt, s: null, at: now, t: 0, bytes: null, clock: null, sent: new Map(), strikes: [], count: 0, window: now, said: [], muted: false, texts: 0, over: 0, key: '', warp: null, on: 0, pillion: 0, boarded: -Infinity, wallet: '', from: '', spare: SLACK, names: { n: NAMES.max, at: now }, events: { n: EVENTS.max, at: now }, parked: [], parks: { n: PARKS.max, at: now } }; }

  /** @param {number} id */
  leave(id) {
    const p = this.players.get(id); if (!p) return;
    this.alight(p, 'gone'); this.alight(this.players.get(p.pillion), 'gone');
    this.players.delete(id); this.fights.gone(p);
    if (!this.games.keep(p, this.now())) this.games.leave(id);
    if (p.name) this.broadcast(JSON.stringify({ t: 'leave', id }));
  }

  /** @param {number} id @param {string | ArrayBuffer | Uint8Array} data */
  message(id, data) {
    const p = this.players.get(id); if (!p) return;
    const now = this.now();
    if (now - p.window >= 1000) { p.over = p.count > PER_SECOND && now - p.window < 2000 ? p.over + 1 : 0; p.window = now; p.count = p.texts = 0; }
    if (++p.count > CUT_OFF || p.over >= OVER) { this.kick(id, 'too many messages', true); return; }
    if ((typeof data === 'string' ? data.length : data.byteLength) > TEXT_MAX) { this.kick(id, 'too long a message', true); return; }
    if (typeof data === 'string') { if (++p.texts <= PER_SECOND) this.text(p, data); return; }
    const m = decodeStateMessage(data);
    if (!m || !p.name) return; // a state before saying who you are, or not a state at all
    if (p.on) return; // on the back of a motorbike they are where it is, whatever their game still says
    const s = m.s, ok = this.plausible(p, s, now);
    if (ok === 'wait') return; // on its way back to the glass bridge
    if (ok) { this.purse.check(p, s); this.fights.check(p, s); p.s = s; p.at = now; p.t = this.when(p, m.stamp, now); p.bytes = encodeState(s); this.games.moved(p, now); this.carry(p, now); }
    else {
      p.strikes = p.strikes.filter(t => now - t < STRIKE_WINDOW); p.strikes.push(now);
      if (p.strikes.length > STRIKES) this.kick(id, 'moved where no one can', true);
    }
  }

  /** @param {Player} p @param {string} text */
  text(p, text) {
    let m; try { m = JSON.parse(text); } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello' && m.v !== PROTOCOL) { this.kick(p.id, 'the game has been updated: please reload the page'); return; }
    if (m.t === 'hello' || m.t === 'name') {
      const was = p.name, name = cleanName(m.name) || 'Student', shirt = Number.isInteger(m.shirt) && m.shirt >= 0 && m.shirt < 256 ? m.shirt : 0;
      if (was && (was === name && p.shirt === shirt || !take(p.names, this.now(), NAMES.every, NAMES.max))) return;
      p.name = name; p.shirt = shirt;
      this.broadcast(JSON.stringify(was ? { t: 'name', id: p.id, name: p.name, shirt: p.shirt } : { t: 'join', id: p.id, name: p.name, shirt: p.shirt }), p.id);
      // who came in, and what was said, while this player was on the start screen: they were not told then (only named
      // players are)
      if (!was) { p.conn.send(JSON.stringify({ t: 'players', players: [...this.players.values()].filter(q => q !== p && q.name).map(q => ({ id: q.id, name: q.name, shirt: q.shirt })), chat: this.chat })); this.games.welcome(p); this.tellRides(p); this.tellParked(p); }
    } else if (m.t === 'chat') this.say(p, m.text);
    else if (m.t === 'ride') { if (m.off === 1) this.alight(p, 'self'); else this.board(p, m.on); }
    else if (m.t === 'park') this.park(p, m.v);
    else if (m.t === 'wallet') this.purse.open(p, m.key);
    else if (m.t === 'buy') this.purse.buy(p, m.item);
    else if (m.t === 'sell') this.purse.sell(p);
    else if (m.t === 'fight') this.fights.text(p, m);
    else if (m.t === 'game' && m.g === 'sport') this.sport(p, m);
    else if (m.t === 'game' && p.name) this.games.text(p, m);
    else if (m.t === 'ping' && typeof m.c === 'number') p.conn.send(JSON.stringify({ t: 'pong', c: m.c, s: this.now() }));
  }

  // What happens in a game someone plays alone (penalties, the nets), passed on to those near enough to see it. The server
  // knows nothing of these games but what pays (server/purse.js): it sees to it that this is a short list of numbers. (src/games/watch.js reads it.)
  /** @param {Player} p @param {Record<string, unknown>} m */
  sport(p, m) {
    const { k, ev, T, d } = m, s = p.s;
    if (!p.name || !s || typeof k !== 'string' || typeof ev !== 'string' || !isEvent(k, ev) || !Number.isFinite(T)) return;
    if (!Array.isArray(d) || d.length > 20 || !d.every(Number.isFinite)) return;
    this.purse.sport(p, k, ev, d); // coins for a goal or runs, and what is caught
    if (!wellFormed(m) || !take(p.events, this.now(), EVENTS.every, EVENTS.max)) return;
    const data = JSON.stringify({ t: 'game', g: 'sport', id: p.id, k, ev, T, d });
    for (const q of this.players.values()) if (q !== p && q.name && q.s && Math.hypot(q.s.x - s.x, q.s.y - s.y) <= RANGE) q.conn.send(data);
  }

  // ---------------------------------------------------------------- on the back of someone's motorbike
  // Who rides with whom goes to everyone here, as { t: 'ride', id, on } on getting on (on: the driver) and
  // { t: 'ride', id, on: 0, why } on getting off; a refusal, { t: 'ride', no }, only to who asked. From then on the
  // passenger's state is their driver's, so they are seen, counted near and on the map where the motorbike is.
  /** @param {Player} p @param {unknown} id the driver */
  board(p, id) {
    const now = this.now(), d = typeof id === 'number' ? this.players.get(id) : undefined;
    const no = (/** @type {string} */ why) => p.conn.send(JSON.stringify({ t: 'ride', no: why }));
    if (!p.name || !p.s || p.on || p.s.ride || p.s.down || p.warp && now < p.warp.until || this.games.featured().has(p.id)) return no('busy');
    if (now - p.boarded < PILLION.gap) return no('soon');
    if (!d || d === p || !d.name || !d.s?.ride) return no('gone');
    if (d.s.cycle) return no('cycle'); // a bicycle carries one
    if (d.pillion) return no('taken');
    if (d.s.v > PILLION.slow + PILLION.slowSlack) return no('moving');
    if (Math.hypot(d.s.x - p.s.x, d.s.y - p.s.y) > PILLION.reach + PILLION.reachSlack || Math.abs(d.s.h - p.s.h) > 1) return no('far');
    p.on = d.id; d.pillion = p.id; p.boarded = now;
    this.broadcast(JSON.stringify({ t: 'ride', id: p.id, on: d.id }));
    this.carry(d, now);
  }
  /** Off the back of a motorbike, if on one. why: 'self', 'stopped' (the driver got off), 'gone' (one of them left),
   * 'called' (to the glass bridge), 'fell' (off it, with the driver) @param {Player | undefined} p @param {string} why */
  alight(p, why) {
    if (!p?.on) return;
    const d = this.players.get(p.on); if (d) d.pillion = 0;
    p.on = 0; this.broadcast(JSON.stringify({ t: 'ride', id: p.id, on: 0, why }));
  }
  /** The driver has moved: their passenger with them, or off if the driver has got off. @param {Player} d @param {number} now */
  carry(d, now) {
    const p = d.pillion ? this.players.get(d.pillion) : undefined; if (!p || !p.s || !d.s) return;
    if (!d.s.ride || d.s.cycle) { this.alight(p, d.s.down ? 'fell' : 'stopped'); return; }
    p.s = { ...p.s, x: d.s.x, y: d.s.y, h: d.s.h, a: d.s.a, v: 0, ride: false, solo: false, sit: false, emote: 0, food: 0, arm: 0, down: false };
    p.at = now; p.t = Math.max(p.t + 1, d.t); p.bytes = encodeState(p.s);
  }
  /** To a newcomer (if anyone rides with anyone), or to everyone. @param {Player} [to] */
  tellRides(to) {
    const list = []; for (const p of this.players.values()) if (p.on) list.push([p.id, p.on]);
    const data = JSON.stringify({ t: 'rides', list });
    if (!to) this.broadcast(data); else if (list.length) to.conn.send(data);
  }

  // Where someone has left their motorbike and bicycle goes to everyone here, as { t: 'park', id, v }, and to a newcomer
  // for everybody at once. Only something to look at: nothing here depends on it.
  /** @param {Player} p @param {unknown} said */
  park(p, said) {
    const v = readParked(said); if (!p.name || !v || JSON.stringify(v) === JSON.stringify(p.parked) || !take(p.parks, this.now(), PARKS.every, PARKS.max)) return;
    p.parked = v; this.broadcast(JSON.stringify({ t: 'park', id: p.id, v }), p.id);
  }
  /** @param {Player} to */
  tellParked(to) {
    const list = []; for (const p of this.players.values()) if (p !== to && p.parked.length) list.push([p.id, p.parked]);
    if (list.length) to.conn.send(JSON.stringify({ t: 'parks', list }));
  }

  // A chat line from a player: cleaned and sent to everyone here, the sender too (their screen shows it at
  // once and swaps in this copy). Too fast and it is refused, and counts as a strike, as a refused move does.
  /** @param {Player} p @param {unknown} said */
  say(p, said) {
    if (!p.name) return;
    const text = cleanText(said); if (!text) return;
    if (p.muted) { p.conn.send(JSON.stringify({ t: 'chat-no', why: 'muted' })); return; }
    const now = this.now();
    p.said = p.said.filter(t => now - t < CHAT_WINDOW);
    if (p.said.length >= CHAT_BURST || (p.said.length && now - p.said[p.said.length - 1] < CHAT_GAP)) {
      p.conn.send(JSON.stringify({ t: 'chat-no', why: 'slow' }));
      p.strikes = p.strikes.filter(t => now - t < STRIKE_WINDOW); p.strikes.push(now);
      if (p.strikes.length > STRIKES) this.kick(p.id, 'too many messages', true);
      return;
    }
    p.said.push(now);
    this.line({ id: p.id, name: p.name, text, time: now });
  }
  // A line from the game itself, such as who won a mini-game.
  // skip: ids of those it is not shown to, as their screen tells them already
  /** @param {string} text @param {number[]} [skip] */
  announce(text, skip) { const t = cleanText(text); if (t) this.line({ id: 0, name: '', text: t, time: this.now() }, skip); }
  /** @param {Line} l @param {number[]} [skip] */
  line(l, skip = []) {
    this.chat.push(l); if (this.chat.length > HISTORY) this.chat.shift();
    const data = JSON.stringify({ t: 'chat', ...l });
    for (const p of this.players.values()) if (p.name && !skip.includes(p.id)) p.conn.send(data);
  }

  // Could someone playing the game have got there? (Their own computer runs the same rules: these are only limits.)
  /** @param {Player} p @param {WireState} s @param {number} now @returns {boolean | 'wait'} */
  plausible(p, s, now) {
    const game = this.games.vouch(p, s, now); // a mini-game moving people (onto the glass bridge, off it, down from it)
    if (game !== null) return game;
    const floor = this.col.floor(s.x, s.y, s.h);
    if (s.h > floor + 2.6) return false; // a jump is half a metre, and low walls stand up to 2 m above the ground behind them
    if (this.col.blocked(s.x, s.y, 0.12, s.h) && !(s.sit && !s.ride && this.col.seatAt(s.x, s.y, s.h))) return false; // inside a wall, a trunk or a post, and not on a seat
    if (!p.s || this.near(p, s, now, MAX_SPEED)) return true;
    if (Math.hypot(s.x - this.spawn.x, s.y - this.spawn.y) >= 4) return false;
    p.spare = SLACK; return true; // respawning puts you back at the main gate
  }
  // Whether they can have come this far since their last state, at `speed` m/s. What a move leaves over is kept for the
  // next (`spare`), as a connection that was stuck delivers many at once, and is forgotten over 3 seconds: the leeway is for
  // the lot of them, not for each, or many small steps in a moment would add up to a flight across campus.
  /** @param {Player} p @param {WireState} s @param {number} now @param {number} speed @returns {boolean} */
  near(p, s, now, speed) {
    if (!p.s) return true;
    const secs = Math.max(0, now - p.at) / 1000, kept = p.spare > SLACK ? SLACK + (p.spare - SLACK) * Math.max(0, 1 - secs / 3) : p.spare;
    const allowed = Math.min(kept + speed * Math.min(10, secs), speed * 10 + SLACK), moved = Math.hypot(s.x - p.s.x, s.y - p.s.y);
    if (moved > allowed) return false;
    p.spare = allowed - moved; return true;
  }

  // When a state was true, on the server's clock, from the time on the sender's clock it carries. The smallest
  // (arrival - stamp) seen lately is how far their clock is from ours plus the quickest the network has been, so
  // stamp + that is when the state would have arrived over the quickest network: what the network added on top (Wi-Fi,
  // a resent packet) is taken out. Never later than now, and always after the state before; a nonsense stamp only
  // spoils how its own sender is drawn.
  /** @param {Player} p @param {number} stamp @param {number} now */
  when(p, stamp, now) {
    const c = p.clock ??= { lo: Infinity, prev: Infinity, since: now };
    if (now - c.since >= CLOCK_WINDOW) { c.prev = c.lo; c.lo = Infinity; c.since = now; } // forget slowly: clocks drift, routes change
    c.lo = Math.min(c.lo, now - stamp);
    return Math.min(now, Math.max(p.t + 1, stamp + Math.min(c.lo, c.prev)));
  }

  // 15 times a second: each player is sent the players near them who have moved since they were last sent, and the
  // others near them at least every KEEP_ALIVE ms (so the game knows they are still near: src/net-server.js).
  tick() {
    const now = this.now(), tick = ++this.ticks;
    if (this.adopted) { this.adopted = false; this.tellRides(); }
    /** @type {Player[]} */
    const placed = []; for (const p of this.players.values()) if (p.s && p.name) placed.push(p); // nobody to see from the start screen
    const star = this.games.featured();
    for (const p of placed) {
      const near = this.nearest(p, placed, star), out = [];
      for (const q of near) {
        let e = p.sent.get(q.id); if (!e) p.sent.set(q.id, e = { t: -1, at: 0, tick });
        e.tick = tick;
        if (q.t > e.t || now - e.at >= KEEP_ALIVE) { e.t = q.t; e.at = now; out.push({ id: q.id, t: q.t, bytes: /** @type {Uint8Array} */ (q.bytes) }); }
      }
      if (p.sent.size > near.length) for (const [id, e] of p.sent) if (e.tick !== tick) p.sent.delete(id); // no longer near: sent in full if they come back
      if (out.length) p.conn.send(encodeSnapshot(now, out));
    }
    this.games.tick(now); this.fights.tick(now);
    if (now - this.lastMap >= MAP_EVERY) {
      for (const p of [...this.players.values()]) if (now - p.window > IDLE) this.kick(p.id, 'nothing heard for a while', true); // gone without a word, or only taking up a place
      this.lastMap = now; this.broadcast(encodeMinimap(placed.map(q => ({ id: q.id, x: /** @type {WireState} */ (q.s).x, y: /** @type {WireState} */ (q.s).y }))));
    }
  }

  // The NEAR players nearest p within RANGE, nearest first: one pass, keeping the nearest so far in order. Those in
  // `star` (still playing a mini-game's match) come before everyone else within RANGE, so a crowd watching does not
  // hide the contestants.
  /** @param {Player} p @param {Player[]} placed @param {Set<number>} [star] @returns {Player[]} */
  nearest(p, placed, star) {
    const me = /** @type {WireState} */ (p.s), R2 = RANGE * RANGE;
    /** @type {number[]} */
    const d2 = [];
    /** @type {Player[]} */
    const who = [];
    for (const q of placed) {
      if (q === p) continue;
      const s = /** @type {WireState} */ (q.s), dx = s.x - me.x, dy = s.y - me.y;
      let d = dx * dx + dy * dy;
      if (d > R2) continue;
      if (star?.has(q.id)) d -= R2;
      if (d2.length === NEAR && d >= d2[NEAR - 1]) continue;
      let i = Math.min(d2.length, NEAR - 1);
      while (i > 0 && d2[i - 1] > d) { d2[i] = d2[i - 1]; who[i] = who[i - 1]; i--; }
      d2[i] = d; who[i] = q;
    }
    return who;
  }

  /** @param {string | Uint8Array} data @param {number} [except] */
  broadcast(data, except) { for (const p of this.players.values()) if (p.id !== except && p.name) p.conn.send(data); }

  // Sent away. again: by a check, not a person: their game may connect again by itself (a check can be wrong, and it is
  // then put right by starting afresh), and a place in a mini-game is kept meanwhile.
  /** @param {number} id @param {string} why @param {boolean} [again] */
  kick(id, why, again = false) {
    const p = this.players.get(id); if (!p) return;
    if (!again) p.key = '';
    p.conn.send(JSON.stringify(again ? { t: 'bye', why, again: 1 } : { t: 'bye', why }));
    this.leave(id); p.conn.close(1008, why);
  }

  // For moderators (server/worker.js): who is here, what was said lately, muting someone, and sending someone away. Both are
  // remembered by the keys their browser keeps, not their address, which many students share: reloading the page undoes
  // neither, but clearing the browser's data does.
  /** @param {Player} p @param {{ out?: number, quiet?: number }} what */
  mark(p, what) {
    const now = this.now(); for (const [k, m] of this.marks) if (m.out <= now && m.quiet <= now) this.marks.delete(k);
    for (const k of [p.key, p.wallet]) if (k) this.marks.set(k, { out: 0, quiet: 0, ...this.marks.get(k), ...what });
  }
  /** Someone has said which wallet is theirs: whether they have been sent away for it. @param {Player} p @param {string} wallet @returns {boolean} */
  known(p, wallet) {
    const m = this.marks.get(wallet), now = this.now(); if (!m) return false;
    if (m.quiet > now) p.muted = true;
    if (m.out <= now) return false;
    this.kick(p.id, 'removed by a moderator'); return true;
  }
  /** @param {number} id @param {string} why */
  remove(id, why) { const p = this.players.get(id); if (p) { this.mark(p, { out: this.now() + KEPT_OUT }); this.kick(id, why); } }
  chatLog() { return this.chat; }
  /** @param {number} id @returns {boolean} whether there was such a player */
  mute(id) {
    const p = this.players.get(id); if (!p) return false;
    this.mark(p, { quiet: this.now() + KEPT_QUIET }); p.muted = true; p.conn.send(JSON.stringify({ t: 'chat-no', why: 'muted' })); return true;
  }
  list() { return [...this.players.values()].map(p => ({ id: p.id, name: p.name, x: p.s ? Math.round(p.s.x) : null, y: p.s ? Math.round(p.s.y) : null })); }
}
