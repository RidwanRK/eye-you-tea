// @ts-check
// One race on one track, from the lobby to the results, for up to SEATS riders. Plain logic with no Cloudflare in it,
// so the tests can run it (tests/match.test.js); server/race.js connects it to the riders' WebSockets.
//
//   lobby      riders join and say they are ready. It starts at once when everyone is ready (one alone makes a time
//              trial), or LOBBY_WAIT after the first of two or more got ready, with those who are.
//   countdown  everyone racing is put on the start grid; GO comes COUNTDOWN later.
//   racing     the server moves the riders (shared/sim.js), 60 steps a second, from the keys they send, and decides
//              who passed which gate (shared/race.js). Nothing a rider's game says about where it is counts.
//   results    the order and the times, for RESULTS; then the lobby again, everyone still here and not ready.
//
// Keys: a rider's inputs are numbered from GO. Each step uses the next one; if it has not come yet, the last keys
// again. At most QUEUE (half a second) are kept waiting: one is used a step, so sending faster than the clock gains nothing. Each rider is told the number
// of the last of their inputs used, so that their game can replay the ones after it (src/net-race.js).
import { newPlayer, mount, step, collidePlayers, KEY, TICK } from '../shared/sim.js';
import { Progress } from '../shared/race.js';
import { cleanName } from '../shared/names.js';
import { decodeInput, encodeRace, PROTOCOL } from '../shared/protocol.js';

/** @typedef {import('../shared/race.js').Track} Track */
/** @typedef {import('../shared/collision.js').Collision} Collision */
/** @typedef {import('../shared/sim.js').PlayerState} PlayerState */
/** @typedef {import('./room.js').Conn} Conn */
/** @typedef {{ id: number, conn: Conn, name: string, shirt: number, device: string, channel: { name: string, id: number } | null, ready: boolean, readyAt: number,
 *   racing: boolean, slot: number, s: PlayerState | null, queue: [number, number][], next: number, ack: number, last: number, progress: Progress | null, finish: number,
 *   count: number, window: number }} Rider */
/** What a finished race leaves for the leaderboard. @typedef {{ track: string, device: string, name: string, raceMs: number, lapMs: number }} Result */

export const SEATS = 12, LOBBY_WAIT = 30000, COUNTDOWN = 4000, RESULTS = 12000, CUT_OFF = 30000, QUEUE = 30;
export const STEP_MS = 1000 * TICK, SNAP_MS = 50, STANDINGS_MS = 250;
const PER_SECOND = 60, KICK_AT = 150, TEXT_MAX = 1024;
const DEVICE = /^[a-z0-9]{8,32}$/, CHANNEL = /^(main-\d{1,2}|room:[a-z0-9-]{1,24})$/;
/** @param {number} steps */
export const ms = steps => Math.round(steps * STEP_MS);

export class Match {
  /** @param {{ track: Track, col: Collision, now?: () => number, onResults?: (r: Result[]) => void, onAnnounce?: (text: string, channels: string[]) => void }} o */
  constructor({ track, col, now = () => Date.now(), onResults = () => {}, onAnnounce = () => {} }) {
    this.track = track; this.now = now; this.onResults = onResults; this.onAnnounce = onAnnounce;
    const g = track.grid[0];
    this.world = { col, spawn: { x: g.x, y: g.y, heading: 0 } }; // spawn: never used, a race has no respawn at the main gate
    /** @type {Map<number, Rider>} */ this.riders = new Map();
    this.nextId = 1; this.state = 'lobby'; this.go = 0; this.stepNo = 0; this.lastSnap = 0; this.lastStandings = 0;
    this.winnerAt = 0; this.until = 0; this.firstReady = 0;
    /** @type {{ id: number, name: string, shirt: number, place: number, raceMs: number | null, lapMs: number | null }[]} */
    this.results = [];
  }
  get size() { return this.riders.size; }
  get racers() { return [...this.riders.values()].filter(r => r.racing).sort((a, b) => a.id - b.id); }

  /** @param {Conn} conn @returns {number | null} */
  join(conn) {
    if (this.riders.size >= SEATS) { conn.send(JSON.stringify({ t: 'full' })); conn.close(1013, 'full'); return null; }
    while (this.riders.has(this.nextId)) this.nextId = (this.nextId % 65535) + 1;
    const id = this.nextId++, now = this.now();
    this.riders.set(id, { id, conn, name: '', shirt: 0, device: '', channel: null, ready: false, readyAt: 0, racing: false, slot: -1, s: null, queue: [], next: 0, ack: -1, last: 0, progress: null, finish: 0, count: 0, window: now });
    conn.send(JSON.stringify({ t: 'welcome', id, time: now, track: this.track.id }));
    return id;
  }
  // Back after the server restarted: in the lobby, whatever was going on (a race in progress is lost).
  /** @param {Conn} conn @param {{ id: number, name?: string, shirt?: number, device?: string, channel?: { name: string, id: number } | null }} was */
  adopt(conn, was) {
    this.riders.set(was.id, { id: was.id, conn, name: was.name || '', shirt: was.shirt || 0, device: was.device || '', channel: was.channel || null, ready: false, readyAt: 0, racing: false, slot: -1, s: null, queue: [], next: 0, ack: -1, last: 0, progress: null, finish: 0, count: 0, window: this.now() });
    this.nextId = Math.max(this.nextId, was.id + 1);
  }
  /** @param {number} id */
  leave(id) {
    const r = this.riders.get(id); if (!r) return;
    this.riders.delete(id);
    if (this.state !== 'lobby' && !this.racers.length) this.toLobby(); // the last rider left: nothing to finish
    this.lobby();
  }
  /** @param {number} id @param {string} why */
  kick(id, why) {
    const r = this.riders.get(id); if (!r) return;
    r.conn.send(JSON.stringify({ t: 'bye', why })); this.leave(id); r.conn.close(1008, why);
  }

  /** @param {number} id @param {string | ArrayBuffer | Uint8Array} data */
  message(id, data) {
    const r = this.riders.get(id); if (!r) return;
    const now = this.now();
    if (now - r.window >= 1000) { r.window = now; r.count = 0; }
    if (++r.count > KICK_AT) { this.kick(id, 'too many messages'); return; }
    if (r.count > PER_SECOND) return;
    if (typeof data !== 'string') { this.input(r, data); return; }
    if (data.length > TEXT_MAX) return;
    let m; try { m = JSON.parse(data); } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello') {
      if (m.v !== PROTOCOL) { this.kick(id, 'the game has been updated: please reload the page'); return; }
      r.name = cleanName(m.name) || 'Student';
      r.shirt = Number.isInteger(m.shirt) && m.shirt >= 0 && m.shirt < 256 ? m.shirt : 0;
      r.device = typeof m.device === 'string' && DEVICE.test(m.device) ? m.device : '';
      r.channel = m.channel && typeof m.channel.name === 'string' && CHANNEL.test(m.channel.name) && Number.isInteger(m.channel.id) ? { name: m.channel.name, id: m.channel.id } : null;
      this.lobby();
    } else if (m.t === 'ready' && r.name && this.state === 'lobby') {
      r.ready = !!m.on; r.readyAt = r.ready ? now : 0; this.lobby();
    } else if (m.t === 'ping' && typeof m.c === 'number') r.conn.send(JSON.stringify({ t: 'pong', c: m.c, s: now }));
  }

  // Keys from a rider in the race: kept, in order, for the steps to come.
  /** @param {Rider} r @param {ArrayBuffer | Uint8Array} data */
  input(r, data) {
    const m = decodeInput(data); if (!m || !r.racing || this.state === 'lobby' || this.state === 'results') return;
    m.keys.forEach((k, i) => {
      const n = m.first + i; if (n < r.next) return; // had it already
      r.queue.push([n, k]); r.next = n + 1;
    });
    while (r.queue.length > QUEUE) r.ack = /** @type {[number, number]} */ (r.queue.shift())[0]; // ahead of the clock: dropped, counted as used
  }

  // Called often (server/race.js: every 25 ms while racing): runs the steps that are due, and tells the riders.
  tick() {
    const now = this.now();
    if (this.state === 'lobby') this.lobbyTick(now);
    if (this.state === 'countdown' && now >= this.go) { this.state = 'racing'; this.stepNo = 0; this.lobby(); }
    if (this.state === 'racing') {
      const due = Math.floor((now - this.go) / STEP_MS);
      for (let k = 0; k < 120 && this.stepNo < due; k++) this.step(now);
      if (this.stepNo < due) this.go += (due - this.stepNo) * STEP_MS; // the server was held up for seconds: the race waited too
      if (now - this.lastSnap >= SNAP_MS) { this.lastSnap = Math.max(this.lastSnap + SNAP_MS, now - SNAP_MS); this.snapshot(); } // on schedule, though ticks come late
      if (now - this.lastStandings >= STANDINGS_MS) { this.lastStandings = now; this.standings(); }
      const left = this.racers.filter(r => !r.finish);
      if (!left.length || (this.winnerAt && now - this.winnerAt >= CUT_OFF)) this.end(now);
    }
    if (this.state === 'results' && now >= this.until) this.toLobby();
  }
  /** @param {number} now */
  lobbyTick(now) {
    const named = [...this.riders.values()].filter(r => r.name), ready = named.filter(r => r.ready);
    if (!ready.length) { this.firstReady = 0; return; }
    const first = Math.min(...ready.map(r => r.readyAt));
    if (ready.length === named.length || (ready.length >= 2 && now - first >= LOBBY_WAIT)) this.countdown(ready, now);
  }
  /** @param {Rider[]} ready @param {number} now */
  countdown(ready, now) {
    this.state = 'countdown'; this.go = now + COUNTDOWN; this.winnerAt = 0; this.results = [];
    ready.sort((a, b) => a.readyAt - b.readyAt).slice(0, SEATS).forEach((r, i) => {
      const g = this.track.grid[i], s = newPlayer(this.world); mount(s, g.x, g.y, g.heading);
      Object.assign(r, { racing: true, slot: i, s, queue: [], next: 0, ack: -1, last: 0, progress: new Progress(this.track, 0), finish: 0 });
    });
    this.lobby();
  }

  // One step of the race: everyone moves by their keys, then bumps, then the gates are judged.
  /** @param {number} now */
  step(now) {
    const racers = this.racers, moving = racers.filter(r => !r.finish), was = new Map();
    for (const r of moving) {
      const s = /** @type {PlayerState} */ (r.s);
      let keys = r.last;
      const q = r.queue.shift(); if (q) { [r.ack, keys] = q; r.last = keys; }
      if (keys & KEY.RESPAWN) { this.reset(r); r.last &= ~KEY.RESPAWN; continue; } // back to the last gate: no gate counts for this
      was.set(r, [s.x, s.y]);
      step(s, keys & ~(KEY.USE | KEY.RESPAWN | KEY.JUMP), 0, this.world);
    }
    collidePlayers(moving.map(r => /** @type {PlayerState} */ (r.s)), this.world.col);
    this.stepNo++;
    for (const [r, [x0, y0]] of was) {
      const s = /** @type {PlayerState} */ (r.s), what = /** @type {Progress} */ (r.progress).move(x0, y0, s.x, s.y, this.stepNo);
      if (what === 'finish') { r.finish = this.stepNo; if (!this.winnerAt) this.winnerAt = now; }
    }
  }
  /** @param {Rider} r */
  reset(r) {
    const p = /** @type {Progress} */ (r.progress), s = /** @type {PlayerState} */ (r.s);
    const at = p.lastGate >= 0 ? this.track.gates[p.lastGate] : this.track.grid[r.slot];
    mount(s, at.x, at.y, at.heading);
  }

  /** @param {number} now */
  end(now) {
    const racers = this.racers, order = [...racers].sort((a, b) => (a.finish && b.finish ? a.finish - b.finish : a.finish ? -1 : b.finish ? 1 : this.score(b) - this.score(a)));
    this.results = order.map((r, i) => {
      const laps = /** @type {Progress} */ (r.progress).lapSteps();
      return { id: r.id, name: r.name, shirt: r.shirt, place: i + 1, raceMs: r.finish ? ms(r.finish) : null, lapMs: laps.length ? ms(Math.min(...laps)) : null };
    });
    this.state = 'results'; this.until = now + RESULTS;
    this.standings();
    this.broadcast(JSON.stringify({ t: 'results', list: this.results, until: this.until }));
    const won = this.results[0];
    if (won && won.raceMs !== null) {
      const channels = [...new Set(racers.map(r => r.channel?.name).filter(c => !!c))];
      this.onAnnounce(`${won.name} ${racers.length > 1 ? 'won' : 'rode'} ${this.track.name} in ${clockText(won.raceMs)}`, /** @type {string[]} */ (channels));
    }
    this.onResults(this.results.filter(x => x.raceMs !== null && this.riders.get(x.id)?.device).map(x => ({
      track: this.track.id, device: /** @type {Rider} */ (this.riders.get(x.id)).device, name: x.name, raceMs: /** @type {number} */ (x.raceMs), lapMs: /** @type {number} */ (x.lapMs),
    })));
  }
  toLobby() {
    this.state = 'lobby'; this.winnerAt = 0;
    for (const r of this.riders.values()) Object.assign(r, { ready: false, readyAt: 0, racing: false, slot: -1, s: null, queue: [], progress: null, finish: 0 });
    this.lobby();
  }
  /** @param {Rider} r */
  score(r) { const s = /** @type {PlayerState} */ (r.s); return /** @type {Progress} */ (r.progress).score(s.x, s.y); }

  // ---------------------------------------------------------------- what the riders are told
  // Who is here and what is happening: on every change.
  lobby() {
    const named = [...this.riders.values()].filter(r => r.name), ready = named.filter(r => r.ready);
    const startsAt = this.state === 'lobby' && ready.length >= 2 && ready.length < named.length ? Math.min(...ready.map(r => r.readyAt)) + LOBBY_WAIT : null;
    this.broadcast(JSON.stringify({
      t: 'lobby', state: this.state, track: this.track.id, laps: this.track.laps, startsAt, go: this.go,
      riders: named.map(r => ({ id: r.id, name: r.name, shirt: r.shirt, ready: r.ready, racing: r.racing, slot: r.slot, channel: r.channel })),
    }));
  }
  // Each rider's motorbike exactly as the server has it, to those racing, 20 times a second.
  snapshot() {
    const racers = this.racers, list = racers.map(r => { const s = /** @type {PlayerState} */ (r.s), b = s.bike; return { id: r.id, done: !!r.finish, x: b.x, y: b.y, heading: b.heading, v: b.v, steer: b.steer, lean: b.lean, throttle: b.throttle, footDown: b.footDown }; });
    for (const r of racers) r.conn.send(encodeRace(this.stepNo, r.ack, list));
  }
  // Places, laps and times, 4 times a second.
  standings() {
    const racers = this.racers, order = [...racers].sort((a, b) => (a.finish && b.finish ? a.finish - b.finish : a.finish ? -1 : b.finish ? 1 : this.score(b) - this.score(a)));
    this.broadcast(JSON.stringify({
      t: 'standings', step: this.stepNo,
      list: order.map((r, i) => { const p = /** @type {Progress} */ (r.progress); return { id: r.id, place: i + 1, lap: p.lap, next: p.next, last: p.lastGate, done: !!r.finish, time: r.finish ? ms(r.finish) : null, laps: p.lapSteps().map(ms) }; }),
    }));
  }
  /** @param {string | Uint8Array} data */
  broadcast(data) { for (const r of this.riders.values()) if (r.name) r.conn.send(data); }

  // For the arch on campus (GET /races): what is going on, without names.
  status() {
    const named = [...this.riders.values()].filter(r => r.name);
    const lead = this.state === 'racing' ? Math.max(0, ...this.racers.map(r => /** @type {Progress} */ (r.progress).lap)) : 0;
    return { state: this.state, riders: named.length, ready: named.filter(r => r.ready).length, racing: this.racers.length, lap: Math.min(lead + 1, this.track.laps), laps: this.track.laps, seats: SEATS };
  }
}

/** 1:42.3 @param {number} t ms */
export function clockText(t) { const s = t / 1000, m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`; }
