// Stand-in players for the game server, and the load test of Phase 5 (docs/SERVER.md). The bots walk, run and ride
// about campus by the game's own movement rules (shared/sim.js) on its own collision world, so the server's checks
// treat them like people. Watchers stand among them and draw them as the game does (shared/smooth.js), 60 times a
// second, and score how smoothly they are drawn against how the bots really moved.
//   npm run bots -- --url ws://localhost:8787/ws --n 50 [--room test] [--seconds 60] [--spread 60] [--watch 2]
//                   [--lag 30] [--stall 300] [--ch 1]
// --spread  how far from the main gate they start, in metres (0: all together, the worst case for the server)
// --watch   how many watchers (they join first, so they are in the first copy of the campus they try)
// --ch      the copy of the campus to try first (main-1, main-2, …): one Node process cannot play more than about 150
//           bots at 60 frames a second, so a load test of hundreds runs one process per copy (docs/SERVER.md)
// --lag     ms each way added to every message (and as much again in random jitter), in order, as over TCP
// --stall   now and then (every 2 to 6 s) a connection holds everything back for about this many ms, as a lost packet
//           does over TCP: what the live server sees from Bangladesh (docs/SERVER.md)
// Every 5 s: what each bot sends and receives, and how the server's ticks keep time. At the end, the watchers' score:
//   stutter  the spread of the drawn speed of steadily moving bots around their real speed (0 is perfect)
//   frozen   the share of frames a moving bot is drawn standing still
//   jumps    frames where a bot is drawn moving more than 3 times as far as it really goes, plus 30 cm
//   behind   how far in the past the watchers draw (ms)
import { readFileSync } from 'node:fs';
import { newPlayer, step, KEY, TICK } from '../shared/sim.js';
import { Collision } from '../shared/collision.js';
import { encodeStateMessage, decodeSnapshot, decodeMinimap, MSG, PROTOCOL } from '../shared/protocol.js';
import { Smoother, SEND_MS } from '../shared/smooth.js';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const URL_ = arg('url', 'ws://localhost:8787/ws'), N = +arg('n', 20), ROOM = arg('room', ''), SECONDS = +arg('seconds', 60), SPREAD = +arg('spread', 60);
const CH = +arg('ch', 1), WATCH = +arg('watch', 0), LAG = +arg('lag', 0), STALL = +arg('stall', 0), PCT = arg('pct'), AHEAD = arg('ahead'); // the last two: to try other settings of shared/smooth.js
const col = Collision.fromJSON(JSON.parse(readFileSync(new URL('../data/collision.json', import.meta.url), 'utf8')));
const campus = JSON.parse(readFileSync(new URL('../data/campus.json', import.meta.url), 'utf8'));

let seed = 7; const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const total = { in: 0, out: 0, snaps: 0, entries: 0, kicked: 0, full: 0, open: 0 };
const byName = new Map(); // a bot's name -> the bot, so watchers can compare what they draw with how it moved
const ticks = []; // the gaps between the server's ticks, as stamped on the snapshots a bot receives (ms)

// A connection as TCP makes it: in order, each message LAG ms late plus jitter, and all held back now and then.
function pipe(deliver) {
  if (!LAG && !STALL) return deliver;
  let lastAt = 0, holdUntil = 0, nextStall = performance.now() + 2000 + rand() * 4000;
  return msg => {
    const now = performance.now();
    if (STALL && now > nextStall) { holdUntil = now + STALL * (0.5 + rand()); nextStall = now + 2000 + rand() * 4000; }
    const at = Math.max(lastAt, holdUntil, now + LAG - Math.log(1 - rand()) * LAG * 0.5);
    lastAt = at; setTimeout(() => deliver(msg), at - now);
  };
}

const name = c => (c instanceof Bot ? `Bot ${c.i + 1}` : `Watcher ${c.k + 1}`);
// one client's connection, which moves on to the next copy of the campus when one is full
class Client {
  open(name, shirt) {
    const ws = new WebSocket(`${URL_}?${ROOM ? `room=${ROOM}` : `ch=${this.ch ??= CH}`}`); ws.binaryType = 'arraybuffer'; this.ws = ws;
    this.up = pipe(d => { if (ws.readyState === 1) { ws.send(d); total.out += typeof d === 'string' ? d.length : d.byteLength; } });
    const down = pipe(d => this.receive(d));
    ws.onmessage = e => { total.in += typeof e.data === 'string' ? e.data.length : e.data.byteLength; down(e.data); };
    ws.onopen = () => { total.open++; this.opened = true; this.up(JSON.stringify({ t: 'hello', v: PROTOCOL, name, shirt })); };
    // full (1013): on to the next copy of the campus. Told by the close itself, which can overtake the 'full' message
    // when that is held back by --lag.
    ws.onclose = e => { if (this.opened) total.open--; this.opened = false; if (!this.done && e.code === 1013) { this.ch++; total.full++; this.open(name, shirt); } };
  }
  receive(data) {
    if (typeof data === 'string') { const m = JSON.parse(data); if (m.t === 'bye') { total.kicked++; console.log(`${name(this)} sent away: ${m.why}`); } this.text?.(m); return; }
    const b = new Uint8Array(data);
    if (b[0] === MSG.SNAPSHOT) {
      const s = decodeSnapshot(b); total.snaps++; total.entries += s.entries.length;
      if (this.lastSnap) ticks.push(s.time - this.lastSnap); this.lastSnap = s.time;
      this.snapshot?.(s);
    } else if (b[0] === MSG.MINIMAP) decodeMinimap(b);
  }
}

class Bot extends Client {
  constructor(i) {
    super();
    this.i = i; this.keys = KEY.FWD; this.yaw = rand() * Math.PI * 2; this.next = 0; this.sent = 0; this.acc = 0; this.last = performance.now();
    this.hist = []; // where it really was, 60 times a second, for the watchers
    // start somewhere open within SPREAD metres of the main gate
    const spawn = { ...campus.spawn };
    for (let k = 0; k < 50 && SPREAD; k++) {
      const x = spawn.x + (rand() - 0.5) * 2 * SPREAD, y = spawn.y + (rand() - 0.5) * 2 * SPREAD;
      if (!col.blocked(x, y, 0.6) && col.floor(x, y, 0) === 0) { spawn.x = x; spawn.y = y; break; }
    }
    this.world = { col, spawn }; this.s = newPlayer(this.world);
    if (i % 4 === 3) { Object.assign(this.s, { x: this.s.bike.x, y: this.s.bike.y }); step(this.s, KEY.USE, 0, this.world); } // a quarter ride
    byName.set(`Bot ${i + 1}`, this);
    this.open(`Bot ${i + 1}`, i % 9);
  }
  // the movement rules, as fast as real time (as the game runs them); now and then, a new direction, and running or not
  move(now) {
    if (now > this.next) { this.next = now + 1500 + rand() * 3000; this.yaw = rand() * Math.PI * 2; this.keys = KEY.FWD | (rand() < 0.3 ? KEY.RUN : 0) | (rand() < 0.2 ? (rand() < 0.5 ? KEY.LEFT : KEY.RIGHT) : 0); }
    this.acc += Math.min(0.25, (now - this.last) / 1000); this.last = now;
    while (this.acc >= TICK) { this.acc -= TICK; step(this.s, this.keys, this.yaw, this.world); }
    if (WATCH) { this.hist.push({ t: now, v: this.s.speed }); if (this.hist.length > 60) this.hist.shift(); }
    if (now - this.sent < SEND_MS) return; this.sent = now;
    const s = this.s, b = s.bike;
    this.up(encodeStateMessage({ x: s.x, y: s.y, h: s.h, a: s.heading, v: s.speed, ride: s.ride, steer: b.steer, lean: b.lean, thr: b.throttle, foot: b.footDown, shirt: this.i % 9 }, now));
  }
}

// A watcher stands by the main gate and draws everyone near as the game does (src/net-server.js).
class Watcher extends Client {
  constructor(k) {
    super();
    this.k = k; this.names = new Map(); this.peers = new Map(); this.smooth = new Smoother({ ...(PCT && { pct: +PCT }), ...(AHEAD && { ahead: +AHEAD }) }); this.clock = []; this.offset = 0;
    this.score = { frames: 0, frozen: 0, jumps: 0, sq: 0, behind: 0 }; this.last = new Map();
    this.here = { x: campus.spawn.x + k, y: campus.spawn.y, h: 0, a: 0, v: 0 };
    this.open(`Watcher ${k + 1}`, 1);
    setInterval(() => { if (this.ws.readyState !== 1) return; this.up(JSON.stringify({ t: 'ping', c: performance.now() })); this.up(encodeStateMessage(this.here, performance.now())); }, 500);
  }
  serverNow() { return performance.now() + this.offset; }
  text(m) {
    for (const p of m.t === 'join' ? [m] : m.players || []) this.names.set(p.id, p.name);
    if (m.t === 'pong') { const now = performance.now(), rtt = now - m.c; this.clock.push({ rtt, offset: m.s + rtt / 2 - now }); if (this.clock.length > 8) this.clock.shift(); this.offset = this.clock.reduce((a, b) => (b.rtt < a.rtt ? b : a)).offset; }
  }
  snapshot(snap) {
    const sn = this.serverNow();
    for (const { id, t, s } of snap.entries) { let p = this.peers.get(id); if (!p) this.peers.set(id, p = Smoother.track()); this.smooth.add(p, t, s, sn); p.heard = performance.now(); }
  }
  frame() {
    const now = performance.now(), t = this.smooth.frame(now, this.serverNow(), this.peers.values()), sc = this.score;
    sc.behind += this.smooth.delay;
    // the 24 nearest, as the game draws at most (src/quality.js): well inside the server's NEAR, so none of them is
    // dropped from what the server sends while being scored
    const drawn = [];
    for (const [id, p] of this.peers) {
      if (now - p.heard > 1000) { this.peers.delete(id); this.last.delete(id); continue; } // out of range: the game shows them on the map only
      const r = this.smooth.draw(p, t); if (r) drawn.push([Math.hypot(r.x - this.here.x, r.y - this.here.y), id, r]);
    }
    drawn.sort((a, b) => a[0] - b[0]);
    for (const [, id, r] of drawn.slice(0, 24)) {
      const bot = byName.get(this.names.get(id)); if (!bot) continue;
      const L = this.last.get(id); this.last.set(id, { x: r.x, y: r.y, t: now });
      if (!L || now - L.t > 50 || now - L.t < 5) continue;
      // only bots that have kept a steady speed for the last 0.8 s: any change in how fast they are drawn is then ours
      let lo = Infinity, hi = 0, sum = 0, n = 0;
      for (let i = bot.hist.length - 1; i >= 0 && bot.hist[i].t > now - 800; i--) if (bot.hist[i].t < now - 50) { const v = bot.hist[i].v; lo = Math.min(lo, v); hi = Math.max(hi, v); sum += v; n++; }
      if (n < 20 || lo < 1 || hi > lo * 1.1) continue;
      const v = sum / n, dt = (now - L.t) / 1000, drawn = Math.hypot(r.x - L.x, r.y - L.y) / dt;
      sc.frames++; sc.sq += (drawn / v - 1) ** 2;
      if (drawn < 0.25 * v) sc.frozen++;
      if (drawn * dt > 3 * v * dt + 0.3) sc.jumps++;
    }
  }
}

const watchers = Array.from({ length: WATCH }, (_, k) => new Watcher(k));
const bots = [];
setTimeout(() => { for (let i = 0; i < N; i++) bots.push(new Bot(i)); }, WATCH ? 500 : 0);
const t0 = Date.now(); let last = { ...total }, lastT = t0, frames = 0;
const sim = setInterval(() => { const now = performance.now(); for (const b of bots) b.move(now); }, 1000 / 60);
const draw = setInterval(() => { for (const w of watchers) w.frame(); frames++; }, 1000 / 60);
const pct = (a, p) => a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))] : 0;
const show = setInterval(() => {
  const now = Date.now(), dt = (now - lastT) / 1000, n = Math.max(1, total.open), g = ticks.splice(0).sort((a, b) => a - b);
  console.log(`${Math.round((now - t0) / 1000)}s  connected ${total.open}/${N + WATCH}  each: in ${((total.in - last.in) / dt / n / 1024).toFixed(2)} KB/s, out ${((total.out - last.out) / dt / n / 1024).toFixed(2)} KB/s, ` +
    `updates ${((total.snaps - last.snaps) / dt / n).toFixed(1)}/s with ${((total.entries - last.entries) / Math.max(1, total.snaps - last.snaps)).toFixed(1)} players each  ` +
    `server ticks: median ${pct(g, 0.5).toFixed(0)} ms, 99% within ${pct(g, 0.99).toFixed(0)} ms  sent away ${total.kicked}  full ${total.full}  frames ${(frames / dt).toFixed(0)}/60 a second`);
  last = { ...total }; lastT = now; frames = 0;
}, 5000);
setTimeout(() => { for (const w of watchers) { w.score = { frames: 0, frozen: 0, jumps: 0, sq: 0, behind: 0 }; } }, 6000); // scored once settled
setTimeout(() => {
  clearInterval(sim); clearInterval(draw); clearInterval(show);
  for (const w of watchers) {
    const s = w.score, f = Math.max(1, s.frames);
    console.log(`watcher ${w.k + 1} (${w.peers.size} near): stutter ${Math.sqrt(s.sq / f).toFixed(3)}  frozen ${(100 * s.frozen / f).toFixed(2)}%  jumps ${s.jumps}  behind ${(s.behind / Math.max(1, (SECONDS - 6) * 60)).toFixed(0)} ms  (${s.frames} frames)`);
  }
  for (const c of [...bots, ...watchers]) { c.done = true; c.ws.close(); }
  setTimeout(() => process.exit(0), 500);
}, SECONDS * 1000);
