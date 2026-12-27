// Bot players for the glass bridge, to try it on localhost with a browser among them (docs/SERVER.md). Each bot walks
// to the pink circle at the booth by the game's own movement rules (shared/sim.js), registers, waits its turn, and
// plays: it jumps row by row, taking a panel known to hold when there is one, and waiting its nerve before guessing.
// Then it rests and lines up again, so the line keeps moving. The server judges them as it judges anyone.
//   npm run serve                          the game and its server on http://localhost:8787 (open it in a browser)
//   npm run game-bots -- --n 8             in another terminal
// Options: --n 8 (how many) · --url ws://localhost:8787/ws · --room name (a private room:
//   open the browser at ?room=name too; one player is then enough for a match) · --ch 1 (the public copy to join:
//   the browser goes to main-1 first, as do the bots) · --once (each bot plays one match, then stands about)
//   · --seconds 0 (how long, 0: until Ctrl+C) · --quiet (no news from the games)
// For trying bad connections: --drop 60 (each bot loses its connection about once in so many seconds, and comes back
//   with its key within 1 to 15 s, one time in three as if the page had been reloaded: at the main gate) · --stall 40
//   (about once in so many seconds, a bot's connection holds everything back for 2 to 12 s, then delivers it at once).
// At the end (--seconds or Ctrl+C) it says what became of every registration.
import { readFileSync } from 'node:fs';
import { newPlayer, step, KEY, TICK } from '../shared/sim.js';
import { Collision } from '../shared/collision.js';
import { encodeStateMessage, PROTOCOL } from '../shared/protocol.js';
import * as G from '../shared/games/glass.js';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const flag = k => process.argv.includes('--' + k);
const URL_ = arg('url', 'ws://localhost:8787/ws'), N = +arg('n', 8), ROOM = arg('room', ''), CH = +arg('ch', 1);
const DROP = +arg('drop', 0), STALL = +arg('stall', 0);
const ONCE = flag('once'), QUIET = flag('quiet'), SECONDS = +arg('seconds', 0);
const SEND_MS = 100; // a moving player says where they are this often (src/net-server.js)
const col = Collision.fromJSON(JSON.parse(readFileSync(new URL('../data/collision.json', import.meta.url), 'utf8')));
const GATE = JSON.parse(readFileSync(new URL('../data/campus.json', import.meta.url), 'utf8')).spawn;
const world = { col, spawn: { x: 35, y: 0, heading: 0 } };

let seed = 11; const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const between = (a, b) => a + rand() * (b - a);
const yawTo = (dx, dy) => Math.atan2(-dx, dy); // shared/sim.js walks towards (-sin yaw, cos yaw)
const RESULTS = G.TIMES.results;
// the way to the circle from the plaza
const ROUTE = [[46, 9], [G.BOOTH.x, G.BOOTH.y - 0.5]];
const names = new Map(); // id -> name, for the news
const news = (...a) => { if (!QUIET) console.log(new Date().toTimeString().slice(0, 8), ...a); };
const tally = { asked: 0, registered: 0, played: 0, refused: 0, lost: 0, missed: 0, left: 0, sentAway: 0, drops: 0, reloads: 0, stalls: 0, matches: 0, done: 0, waits: [], answers: [] };
const nm = id => names.get(id) || `#${id}`;

class Bot {
  constructor(i) {
    this.i = i; this.name = `Bot ${i + 1}`;
    // somewhere open on the plaza to begin
    let x = 35, y = 0;
    for (let k = 0; k < 50; k++) { x = between(24, 50); y = between(-10, 9); if (!col.blocked(x, y, 0.6) && col.floor(x, y, 0) === 0) break; }
    this.s = Object.assign(newPlayer({ ...world, spawn: { x, y, heading: 0 } }), { x, y });
    this.keys = 0; this.yaw = 0; this.path = []; this.arrive = null; this.acc = 0; this.last = performance.now(); this.sent = 0;
    this.mode = 'walk';  // walk: the movement rules; air: on the bridge, placed by hand
    this.id = 0; this.offset = 0; this.timers = new Set(); this.stuck = { at: 0, x, y, until: 0 };
    this.nerve = between(1.5, 7);  // seconds before guessing a glass panel nobody has stood on
    this.line = { q: [] }; this.match = null; this.panels = new Map();
    this.key = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
    this.want = false; this.held = null; // want: registered, and not played yet; held: messages a stalled connection keeps back
    this.nextDrop = DROP ? performance.now() + between(0.5, 1.5) * DROP * 1000 : Infinity;
    this.nextStall = STALL ? performance.now() + between(0.5, 1.5) * STALL * 1000 : Infinity;
    this.open();
  }
  later(ms, f) { const t = setTimeout(() => { this.timers.delete(t); f(); }, ms); this.timers.add(t); }
  serverNow() { return Date.now() + this.offset; }
  open() {
    const ws = new WebSocket(`${URL_}?${ROOM ? `room=${ROOM}` : `ch=${CH}`}&key=${this.key}`); ws.binaryType = 'arraybuffer'; this.ws = ws;
    ws.onopen = () => this.send(JSON.stringify({ t: 'hello', v: PROTOCOL, name: this.name, shirt: this.i % 9 }));
    ws.onmessage = e => { if (typeof e.data === 'string' && this.ws === ws) this.text(JSON.parse(e.data)); };
    ws.onclose = e => { if (this.done || this.ws !== ws) return; if (e.code !== 1000) console.log(`${this.name} disconnected (${e.code} ${e.reason || ''})`); this.later(between(500, 1500), () => this.open()); };
  }
  send(d) { if (this.held) this.held.push(d); else if (this.ws.readyState === 1) this.ws.send(d); }
  // the connection goes, and comes back later; now and then with the page reloaded
  trouble(now) {
    if (now > this.nextDrop && !this.held) {
      this.nextDrop = now + between(0.5, 1.5) * DROP * 1000 + 15000; tally.drops++;
      const ws = this.ws; this.ws = { readyState: 3 }; ws.close(1000, 'dropped');
      if (rand() < 0.33) { tally.reloads++; this.mode = 'walk'; this.air = null; this.path = []; Object.assign(this.s, { x: GATE.x, y: GATE.y, h: 0, vx: 0, vy: 0, vz: 0 }); }
      this.later(between(1000, 15000), () => this.open());
    }
    if (now > this.nextStall && this.ws.readyState === 1) {
      this.nextStall = now + between(0.5, 1.5) * STALL * 1000 + 12000; tally.stalls++; this.held = [];
      this.later(between(2000, 12000), () => { const h = this.held; this.held = null; for (const d of h) this.send(d); });
    }
  }
  // registering, as the game does it: asked again until the server answers
  ask() {
    if (this.asking) return; this.asking = performance.now(); tally.asked++; const again = () => { if (!this.asking) return; this.send(JSON.stringify({ t: 'game', g: 'glass', join: 1 })); this.later(1000, again); }; again();
  }
  inLine(q) {
    const at = q.includes(this.id);
    if (at && this.asking) { tally.answers.push(performance.now() - this.asking); this.asking = 0; tally.registered++; this.want = performance.now(); }
    return at;
  }

  // ---------------------------------------------------------------- what the server says
  text(m) {
    if (m.t === 'welcome') { this.id = m.id; this.offset = m.time - Date.now(); for (const p of m.players) names.set(p.id, p.name); if (!this.been) { this.been = true; this.later(between(500, 2500), () => this.goRegister()); } return; }
    if (m.t === 'join' || m.t === 'players') for (const p of m.t === 'join' ? [m] : m.players) names.set(p.id, p.name);
    if (m.t === 'bye') { tally.sentAway++; console.log(`${this.name} sent away: ${m.why}`); }
    if (m.t === 'chat' && m.id === 0 && this.i === 0) news('  chat:', m.text);
    if (m.t !== 'game') return;
    if (this.i === 0) this.report(m);
    if (m.ev === 'warp') return this.warp(m);
    if (m.g !== 'glass') return;
    switch (m.ev) {
      case 'state': case 'queue': this.line = m; {
          const at = this.inLine(m.q);
          if (m.ev === 'state') { // connected (again): what of my place?
            if (m.match) { this.match = m.match; for (const [r, s, st] of m.match.panels) this.panels.set(r * 2 + s, st); }
            const e = m.match?.phase !== 'results' && m.match?.list.find(e => e.id === this.id); this.playing = e?.st === 'in';
            if (this.want && !at && !this.playing) { this.want = false; if (e || m.match?.phase === 'results') tally.left++; else { tally.lost++; console.log(`${this.name} lost its place`); } }
            if (this.mode === 'air' && this.air?.st === 'stand' && this.panels.get(this.row * 2 + this.side)) { if (this.panels.get(this.row * 2 + this.side) === 'broken') this.fall(); else this.air.wait = 0; }
            if (!at && !this.playing) this.later(between(3000, 6000), () => this.goRegister());
          }
          return;
        }
      case 'no':
        if (m.why === 'already') return;
        this.asking = 0; tally.refused++;
        if (m.why === 'far') this.later(1000, () => this.goRegister());
        else this.later(5000, () => this.goRegister());
        return;
      case 'drop': if (m.why === 'missed') tally.missed++; if (m.why !== 'self' && !m.kept) this.later(2000, () => this.goRegister()); return;
      case 'start':
        this.match = m; this.panels.clear();
        if (this.i === 0) tally.matches++;
        if (m.list.some(e => e.id === this.id)) { this.playing = true; if (this.want) { tally.played++; tally.waits.push(performance.now() - this.want); this.want = false; } }
        return;
      case 'safe': case 'break': {
        this.panels.set(m.row * 2 + m.side, m.ev === 'safe' ? 'safe' : 'broken');
        if (this.mode === 'air' && this.air?.st === 'stand' && this.row === m.row && this.side === m.side) { if (m.ev === 'break') this.fall(); else this.air.wait = 0; }
        return;
      }
      case 'shatter': if (this.mode === 'air' && this.air && this.air.st !== 'finish') this.fall(); return;
      case 'out': if (m.id === this.id) { if (m.why === 'left') tally.left++; if (m.why === 'missed') { this.playing = false; this.want = performance.now(); tally.played--; } } return;
      case 'done': if (m.id === this.id) tally.done++; return;
      case 'end':
        if (!this.playing) return;
        this.playing = false;
        // rest, then line up again (unless only once): after the results, and after being brought down from the bridge
        if (!ONCE) this.later(RESULTS + between(2000, 12000), () => { if (this.mode !== 'air') this.goRegister(); else this.again = true; });
        return;
    }
  }
  // the news, from one bot's point of view
  report(m) {
    const g = 'GLASS', L = this.line;
    if (m.ev === 'queue') {
      const key = `${m.q.length}/${m.call ? 'call' : '-'}/${m.round}`; if (L.key === key) return; m.key = key;
      return news(`[${g}] line: ${m.q.length} (${m.q.map(nm).join(', ') || 'nobody'})${m.call ? ` · next match in ${Math.round((m.call - this.serverNow()) / 1000)} s` : m.q.length < m.min ? ` · needs ${m.min - m.q.length} more` : ' · waiting for the match being played'}`);
    }
    if (m.ev === 'start') return news(`[${g}] match ${m.round} called: ${m.list.map(e => `${nm(e.id)} #${String(e.n).padStart(3, '0')}`).join(', ')}`);
    if (m.ev === 'out') return news(`[${g}]   ${nm(m.id)} out: ${m.why} (${m.left} left)`);
    if (m.ev === 'done') return news(`[${g}]   ${nm(m.id)} safe, place ${m.place}`);
    if (m.ev === 'end') return news(`[${g}] match over: ${m.list.filter(e => e.st === 'done').length} of ${m.list.length} made it`);
  }

  // ---------------------------------------------------------------- moving
  // to the circle, then register a moment after arriving
  goRegister() {
    if (this.mode === 'air' || this.playing || this.line.q?.includes(this.id)) return;
    this.mode = 'walk';
    const near = Math.hypot(this.s.x - G.BOOTH.x, this.s.y - G.BOOTH.y) < 12;
    this.walk(near ? [ROUTE.at(-1)] : ROUTE, () => this.later(between(300, 2000), () => this.ask()));
  }
  walk(path, then) { this.path = path.map(([x, y]) => [x + between(-0.6, 0.6), y + between(-0.6, 0.6)]); this.arrive = then; }
  warp(m) {
    Object.assign(this.s, { x: m.x, y: m.y, h: m.h, vx: 0, vy: 0, vz: 0, heading: m.a ?? this.s.heading, speed: 0 });
    this.path = []; this.keys = 0;
    // the server moves contestants just before it says the match has started: a move up is the call
    if (m.h > 2) { if (this.held) return; this.playing = true; this.mode = 'air'; this.air = { st: 'stand', wait: 0 }; this.row = m.row ?? -1; this.side = m.side ?? -1; return; } // up on the deck, or back on a panel
    this.mode = 'walk'; this.air = null;                                                       // brought back down
    if (this.again) { this.again = false; this.later(between(1000, 4000), () => this.goRegister()); }
  }
  tick(now) {
    const dt = Math.min(0.25, (now - this.last) / 1000); this.last = now;
    this.trouble(now);
    if (this.mode === 'air') this.flyTick(dt);
    else {
      this.steer(now);
      this.acc += dt;
      while (this.acc >= TICK) { this.acc -= TICK; step(this.s, this.keys, this.yaw, world); }
    }
    if (now - this.sent < SEND_MS) return; this.sent = now;
    const s = this.s, b = s.bike;
    this.send(encodeStateMessage({ x: s.x, y: s.y, h: s.h, a: s.heading, v: s.speed, ride: false, steer: b.steer, lean: b.lean, thr: 0, foot: 0, shirt: this.i % 9 }, now));
  }
  // along the path; when stuck against something, a step to the side
  steer(now) {
    const s = this.s, st = this.stuck;
    if (!this.path.length) { this.keys = 0; return; }
    if (now < st.until) return;
    const [x, y] = this.path[0], dx = x - s.x, dy = y - s.y;
    if (Math.hypot(dx, dy) < 0.5) { this.path.shift(); if (!this.path.length) { this.keys = 0; const f = this.arrive; this.arrive = null; f?.(); } return; }
    this.yaw = yawTo(dx, dy); this.keys = KEY.FWD;
    if (now - st.at > 1500) { if (Math.hypot(s.x - st.x, s.y - st.y) < 0.4) { this.yaw += (rand() < 0.5 ? 1 : -1) * Math.PI / 2; st.until = now + 700; } st.at = now; st.x = s.x; st.y = s.y; }
  }

  // ---------------------------------------------------------------- the glass bridge, by hand
  flyTick(dt) {
    const A = this.air, s = this.s; if (!A) return;
    if (A.st === 'hop') {
      A.t = Math.min(A.leap.time, A.t + dt); Object.assign(s, G.along(A.leap, A.t)); s.speed = Math.hypot(A.leap.vx, A.leap.vy);
      if (A.t >= A.leap.time) this.land();
    } else if (A.st === 'fall') {
      A.vz -= 9.8 * dt; s.h += A.vz * dt;
      const floor = col.floor(s.x, s.y, s.h);
      if (s.h <= floor) { s.h = floor; s.vz = 0; this.mode = 'walk'; this.air = null; this.walk([[s.x + between(-3, 3), s.y > 0 ? 5 : -5]], null); if (this.again) { this.again = false; this.later(between(2000, 5000), () => this.goRegister()); } }
    } else if (A.st === 'stand') {
      s.speed = 0;
      const m = this.match; if (!m || this.serverNow() < m.go || A.wait > 0 && (A.wait -= dt) > 0) return;
      // the next row: a panel known to hold, the other side of one known broken, or a guess once nerve allows
      const next = this.row + 1;
      if (next >= G.ROWS) return this.hop(G.ROWS, rand() < 0.5 ? 0 : 1);
      const known = [0, 1].map(side => this.panels.get(next * 2 + side));
      A.think = (A.think ?? (known.includes('safe') ? between(0.3, 1.2) : this.nerve * (m.ends - this.serverNow() < 40000 ? 0.3 : 1))) - dt;
      if (A.think > 0) return;
      A.think = undefined;
      const side = known[0] === 'safe' || known[1] === 'broken' ? 0 : known[1] === 'safe' || known[0] === 'broken' ? 1 : rand() < 0.5 ? 0 : 1;
      this.hop(next, side);
    }
  }
  hop(row, side) {
    const s = this.s, d = G.START;
    if (this.row < 0) { s.x = Math.min(s.x, d.x0 + 0.5); if (!G.landing(s.x, s.y, row, side)) s.y = side ? 0.5 : -0.5; } // to the edge first, as a player walks there
    const to = G.landing(s.x, s.y, row, side) || (row < G.ROWS ? G.centre(G.panel(row, side)) : { x: G.FINISH.x1 - 0.8, y: s.y, h: G.FINISH.h });
    this.air = { st: 'hop', leap: G.leap({ x: s.x, y: s.y, h: s.h }, to), to, t: 0, row, side }; s.heading = Math.atan2(to.x - s.x, s.y - to.y);
  }
  land() {
    const { row, side, to } = this.air; Object.assign(this.s, { x: to.x, y: to.y, h: to.h, speed: 0 });
    if (row >= G.ROWS) { this.air = { st: 'finish' }; return; }
    this.row = row; this.side = side;
    const known = this.panels.get(row * 2 + side);
    if (known === 'broken') return this.fall();
    this.air = { st: 'stand', wait: known === 'safe' ? 0.2 : Infinity }; // on new glass, until the server says it holds
  }
  fall() { this.air = { st: 'fall', vz: 0 }; }
}

console.log(`${N} bots for the glass bridge → ${URL_} (${ROOM ? `room ${ROOM}` : `main-${CH}`}). Ctrl+C to stop.`);
console.log(`Open ${URL_.replace(/^ws/, 'http').replace(/\/ws$/, '/')}${ROOM ? `?room=${ROOM}` : ''} in a browser and go to the mosque plaza to watch or play.`);
const bots = Array.from({ length: N }, (_, i) => new Bot(i));
const loop = setInterval(() => { const now = performance.now(); for (const b of bots) b.tick(now); }, 1000 / 60);
const report = () => {
  const mid = (a, q) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : 0; }, T = tally;
  console.log(`\n${T.matches} matches · registrations: ${T.asked} asked for, ${T.registered} given (answered in ${mid(T.answers, 0.5).toFixed(0)} ms, 95% within ${mid(T.answers, 0.95).toFixed(0)} ms), ${T.refused} refused`);
  console.log(`of those: ${T.played} taken to the bridge (after ${(mid(T.waits, 0.5) / 1000).toFixed(0)} s, at most ${(mid(T.waits, 1) / 1000).toFixed(0)} s), ${bots.filter(b => b.want).length} still in line, ${T.lost} PLACES LOST`);
  console.log(`in matches: ${T.done} made it, ${T.missed} missed the call and were put back, ${T.left} out for being gone too long · ${T.sentAway} SENT AWAY`);
  if (DROP || STALL) console.log(`trouble: ${T.drops} dropped connections (${T.reloads} of them page reloads), ${T.stalls} stalls`);
};
const stop = () => { report(); clearInterval(loop); for (const b of bots) { b.done = true; for (const t of b.timers) clearTimeout(t); b.ws.close?.(); } setTimeout(() => process.exit(0), 300); };
process.on('SIGINT', stop);
if (SECONDS) setTimeout(stop, SECONDS * 1000);
if (flag('debug')) setInterval(() => { for (const b of bots) console.log(`${b.name} id ${b.id} ${b.mode} at ${b.s.x.toFixed(1)},${b.s.y.toFixed(1)},${b.s.h.toFixed(1)} path ${b.path.length} keys ${b.keys} playing ${!!b.playing} ws ${b.ws.readyState}`); }, 2000);
