// Stand-in players for the game server: WebSocket clients that walk, run and cycle about campus by the game's own
// movement rules (shared/sim.js) on its own collision world, so the server's checks treat them like people. They report
// what each one sends and receives, for trying multiplayer alone and for load tests (docs/SERVER.md).
//   npm run bots -- --url ws://localhost:8787/ws --n 50 [--room test] [--seconds 60] [--spread 60]
// --spread: how far from the main gate they start, in metres (0: all together, the worst case for the server)
//   npm run bots -- --race ring-road --n 11 [--seconds 300]     riders in a race instead (scripts/race-bots.js)
import { readFileSync } from 'node:fs';
import { newPlayer, step, KEY, TICK } from '../shared/sim.js';
import { Collision } from '../shared/collision.js';
import { encodeStateMessage, decodeSnapshot, decodeMinimap, MSG, PROTOCOL } from '../shared/protocol.js';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const URL_ = arg('url', 'ws://localhost:8787/ws'), N = +arg('n', 20), ROOM = arg('room', ''), SECONDS = +arg('seconds', 60), SPREAD = +arg('spread', 60);
const col = Collision.fromJSON(JSON.parse(readFileSync(new URL('../data/collision.json', import.meta.url), 'utf8')));
const campus = JSON.parse(readFileSync(new URL('../data/campus.json', import.meta.url), 'utf8'));

let seed = 7; const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const total = { in: 0, out: 0, snaps: 0, entries: 0, kicked: 0, full: 0, open: 0 };

class Bot {
  constructor(i) {
    this.i = i; this.ch = 1; this.keys = KEY.FWD; this.yaw = rand() * Math.PI * 2; this.next = 0; this.sent = 0;
    // start somewhere open within SPREAD metres of the main gate
    const spawn = { ...campus.spawn };
    for (let k = 0; k < 50 && SPREAD; k++) {
      const x = spawn.x + (rand() - 0.5) * 2 * SPREAD, y = spawn.y + (rand() - 0.5) * 2 * SPREAD;
      if (!col.blocked(x, y, 0.6) && col.floor(x, y, 0) === 0) { spawn.x = x; spawn.y = y; break; }
    }
    this.world = { col, spawn }; this.s = newPlayer(this.world);
    if (i % 4 === 3) { Object.assign(this.s, { x: this.s.bike.x, y: this.s.bike.y }); step(this.s, KEY.USE, 0, this.world); } // a quarter cycle
    this.connect();
  }
  connect() {
    const ws = new WebSocket(`${URL_}?${ROOM ? `room=${ROOM}` : `ch=${this.ch}`}`); ws.binaryType = 'arraybuffer'; this.ws = ws;
    ws.onopen = () => { total.open++; this.send(JSON.stringify({ t: 'hello', v: PROTOCOL, name: `Bot ${this.i + 1}`, shirt: this.i % 9 })); };
    ws.onmessage = e => {
      total.in += typeof e.data === 'string' ? e.data.length : e.data.byteLength;
      if (typeof e.data === 'string') { const m = JSON.parse(e.data); if (m.t === 'full') { this.ch++; total.full++; } if (m.t === 'bye') total.kicked++; return; }
      const b = new Uint8Array(e.data);
      if (b[0] === MSG.SNAPSHOT) { const s = decodeSnapshot(b); total.snaps++; total.entries += s.entries.length; } else if (b[0] === MSG.MINIMAP) decodeMinimap(b);
    };
    ws.onclose = () => { total.open--; if (!this.done && this.ch > 1 && !this.retried) { this.retried = true; this.connect(); } };
  }
  send(d) { if (this.ws.readyState === 1) { this.ws.send(d); total.out += typeof d === 'string' ? d.length : d.byteLength; } }
  // a step of the movement rules; now and then, a new direction (and running, or not)
  move(now) {
    if (now > this.next) { this.next = now + 1500 + rand() * 3000; this.yaw = rand() * Math.PI * 2; this.keys = KEY.FWD | (rand() < 0.3 ? KEY.RUN : 0) | (rand() < 0.2 ? (rand() < 0.5 ? KEY.LEFT : KEY.RIGHT) : 0); }
    step(this.s, this.keys, this.yaw, this.world);
  }
  report(now) {
    if (now - this.sent < 100) return; this.sent = now;
    const s = this.s, b = s.bike;
    this.send(encodeStateMessage({ x: s.x, y: s.y, h: s.h, a: s.heading, v: s.speed, ride: s.ride, steer: b.steer, lean: b.lean, thr: b.throttle, foot: b.footDown, shirt: this.i % 9 }));
  }
}

if (arg('race', '')) {
  const { raceBots } = await import('./race-bots.js');
  await raceBots({ url: URL_, track: arg('race'), n: N, seconds: SECONDS, col });
  process.exit(0);
}

const bots = []; for (let i = 0; i < N; i++) bots.push(new Bot(i));
const t0 = Date.now(); let last = { ...total }, lastT = t0;
const sim = setInterval(() => { const now = Date.now(); for (const b of bots) { b.move(now); b.report(now); } }, TICK * 1000);
const show = setInterval(() => {
  const now = Date.now(), dt = (now - lastT) / 1000, n = Math.max(1, total.open);
  console.log(`${Math.round((now - t0) / 1000)}s  connected ${total.open}/${N}  each: in ${((total.in - last.in) / dt / n / 1024).toFixed(2)} KB/s, out ${((total.out - last.out) / dt / n / 1024).toFixed(2)} KB/s, ` +
    `updates ${((total.snaps - last.snaps) / dt / n).toFixed(1)}/s with ${((total.entries - last.entries) / Math.max(1, total.snaps - last.snaps)).toFixed(1)} players each  sent away ${total.kicked}  full ${total.full}`);
  last = { ...total }; lastT = now;
}, 5000);
setTimeout(() => { clearInterval(sim); clearInterval(show); for (const b of bots) { b.done = true; b.ws.close(); } setTimeout(() => process.exit(0), 500); }, SECONDS * 1000);
