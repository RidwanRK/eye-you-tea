// @ts-check
// One copy of the campus with up to CAPACITY players: who is here, where they are, and what each of them is told.
// Plain logic with no Cloudflare in it, so the tests can run it (tests/room.test.js); server/channel.js connects it to
// the players' WebSockets.
//
// Players move on their own computers (the movement rules in shared/sim.js) and say where they are, up to 10 times a
// second. The server believes them within limits: faster than a bike can go, inside a wall, or more messages than a
// game sends, and the update is refused; enough refusals and the player is sent away. 15 times a second, each player is
// sent the players near them (the NEAR nearest within RANGE metres), and every 2 seconds where everyone is, for the map.
import { cleanName } from '../shared/names.js';
import { decodeStateMessage, encodeSnapshot, encodeMinimap } from '../shared/protocol.js';

/** @typedef {import('../shared/protocol.js').WireState} WireState */
/** @typedef {import('../shared/collision.js').Collision} Collision */
/** What the room needs of a connection: server/channel.js wraps a WebSocket in this.
 * @typedef {{ send: (data: string | Uint8Array) => void, close: (code: number, reason: string) => void }} Conn */
/** @typedef {{ id: number, conn: Conn, name: string, shirt: number, s: WireState | null, at: number, strikes: number[], count: number, window: number }} Player */

export const CAPACITY = 100, RANGE = 150, NEAR = 30, TICK_HZ = 15, MAP_EVERY = 2000;
const MAX_SPEED = 14, SLACK = 2.5; // m/s (a bike sprints at 12) and metres of leeway for messages arriving in bunches
const PER_SECOND = 30, CUT_OFF = 100; // messages a second: more are ignored; far more and the player is sent away
const STRIKES = 30, STRIKE_WINDOW = 10000; // refused updates within that many ms before the player is sent away
const TEXT_MAX = 1024;

export class Room {
  /** @param {{ col: Collision, spawn: { x: number, y: number }, capacity?: number, now?: () => number }} o */
  constructor({ col, spawn, capacity = CAPACITY, now = () => Date.now() }) {
    this.col = col; this.spawn = spawn; this.capacity = capacity; this.now = now;
    /** @type {Map<number, Player>} */
    this.players = new Map();
    this.nextId = 1; this.lastMap = 0;
  }
  get size() { return this.players.size; }

  /** A new connection. Returns its id, or null when the room is full (the connection has then been told so).
   * @param {Conn} conn @returns {number | null} */
  join(conn) {
    if (this.players.size >= this.capacity) { conn.send(JSON.stringify({ t: 'full' })); conn.close(1013, 'full'); return null; }
    while (this.players.has(this.nextId) || this.nextId === 0) this.nextId = (this.nextId % 65535) + 1;
    const id = this.nextId++, now = this.now();
    this.players.set(id, { id, conn, name: '', shirt: 0, s: null, at: now, strikes: [], count: 0, window: now });
    conn.send(JSON.stringify({ t: 'welcome', id, time: now, players: [...this.players.values()].filter(p => p.id !== id && p.name).map(p => ({ id: p.id, name: p.name, shirt: p.shirt })) }));
    return id;
  }

  // A connection that was already here before the server restarted (server/channel.js): same id, same name.
  /** @param {Conn} conn @param {{ id: number, name?: string, shirt?: number }} was */
  adopt(conn, was) {
    const now = this.now();
    this.players.set(was.id, { id: was.id, conn, name: was.name || '', shirt: was.shirt || 0, s: null, at: now, strikes: [], count: 0, window: now });
    this.nextId = Math.max(this.nextId, was.id + 1);
  }

  /** @param {number} id */
  leave(id) {
    const p = this.players.get(id); if (!p) return;
    this.players.delete(id);
    if (p.name) this.broadcast(JSON.stringify({ t: 'leave', id }));
  }

  /** @param {number} id @param {string | ArrayBuffer | Uint8Array} data */
  message(id, data) {
    const p = this.players.get(id); if (!p) return;
    const now = this.now();
    if (now - p.window >= 1000) { p.window = now; p.count = 0; }
    if (++p.count > CUT_OFF) { this.kick(id, 'too many messages'); return; }
    if (p.count > PER_SECOND) return;
    if (typeof data === 'string') { this.text(p, data); return; }
    const s = decodeStateMessage(data);
    if (!s || !p.name) return; // a state before saying who you are, or not a state at all
    if (this.plausible(p, s, now)) { p.s = s; p.at = now; }
    else {
      p.strikes = p.strikes.filter(t => now - t < STRIKE_WINDOW); p.strikes.push(now);
      if (p.strikes.length > STRIKES) this.kick(id, 'moved where no one can');
    }
  }

  /** @param {Player} p @param {string} text */
  text(p, text) {
    if (text.length > TEXT_MAX) return;
    let m; try { m = JSON.parse(text); } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello' || m.t === 'name') {
      const was = p.name;
      p.name = cleanName(m.name) || 'Student';
      p.shirt = Number.isInteger(m.shirt) && m.shirt >= 0 && m.shirt < 256 ? m.shirt : 0;
      this.broadcast(JSON.stringify(was ? { t: 'name', id: p.id, name: p.name, shirt: p.shirt } : { t: 'join', id: p.id, name: p.name, shirt: p.shirt }), p.id);
    } else if (m.t === 'ping' && typeof m.c === 'number') p.conn.send(JSON.stringify({ t: 'pong', c: m.c, s: this.now() }));
  }

  // Could someone playing the game have got there? (Their own computer runs the same rules: these are only limits.)
  /** @param {Player} p @param {WireState} s @param {number} now */
  plausible(p, s, now) {
    const floor = this.col.floor(s.x, s.y, s.h);
    if (s.h > floor + 1.5) return false; // a jump is half a metre
    if (this.col.blocked(s.x, s.y, 0.12, s.h)) return false; // inside a wall, a trunk or a post
    if (!p.s) return true;
    const moved = Math.hypot(s.x - p.s.x, s.y - p.s.y), allowed = MAX_SPEED * Math.min(10, (now - p.at) / 1000) + SLACK;
    return moved <= allowed || Math.hypot(s.x - this.spawn.x, s.y - this.spawn.y) < 4; // respawning puts you back at the main gate
  }

  // 15 times a second: each player is sent the players near them.
  tick() {
    const now = this.now(), all = [...this.players.values()], placed = all.filter(p => p.s && p.name);
    for (const p of all) {
      if (!p.name || !p.s) continue; // on the start screen there is nobody to see
      const me = p.s;
      /** @type {[number, Player][]} */
      const near = [];
      for (const q of placed) { if (q === p || !q.s) continue; const d = Math.hypot(q.s.x - me.x, q.s.y - me.y); if (d <= RANGE) near.push([d, q]); }
      near.sort((a, b) => a[0] - b[0]); near.length = Math.min(near.length, NEAR);
      p.conn.send(encodeSnapshot(now, near.map(([, q]) => ({ id: q.id, s: /** @type {WireState} */ (q.s) }))));
    }
    if (now - this.lastMap >= MAP_EVERY) { this.lastMap = now; this.broadcast(encodeMinimap(placed.map(q => ({ id: q.id, x: /** @type {WireState} */ (q.s).x, y: /** @type {WireState} */ (q.s).y })))); }
  }

  /** @param {string | Uint8Array} data @param {number} [except] */
  broadcast(data, except) { for (const p of this.players.values()) if (p.id !== except && p.name) p.conn.send(data); }

  /** @param {number} id @param {string} why */
  kick(id, why) {
    const p = this.players.get(id); if (!p) return;
    p.conn.send(JSON.stringify({ t: 'bye', why }));
    this.leave(id); p.conn.close(1008, why);
  }

  // For moderators (server/worker.js): who is here.
  list() { return [...this.players.values()].map(p => ({ id: p.id, name: p.name, x: p.s ? Math.round(p.s.x) : null, y: p.s ? Math.round(p.s.y) : null })); }
}
