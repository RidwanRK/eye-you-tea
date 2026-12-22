// The link to one race (server/race.js, rules in server/match.js), over a second WebSocket at /race: the campus link
// (net-server.js) stays open beside it, so that everyone exploring still sees the riders go by.
// What comes in is handed to `on` (src/racing.js): lobby, standings, results, the riders' motorbikes (snapshot), notice,
// closed. What goes out: hello, ready, and while racing the keys pressed at each step (sendKeys), numbered from GO.
// The server's clock is found from pings, as for the campus, so that the countdown and the steps keep to it.
import { encodeInput, decodeRace, MSG, PROTOCOL } from '../shared/protocol.js';

const TRIES = 20; // copies of a race to try when one is full (server/worker.js RACES)

export class RaceLink {
  // hello() -> { name, shirt, device, channel: { name, id } | null }
  constructor(track, hello, on) {
    Object.assign(this, { track, hello, on });
    const q = new URLSearchParams(location.search).get('server'); // as net-server.js: ?server=wss://…/ws to try another
    this.base = q ? q.replace(/\/ws$/, '/race') : `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/race`;
    this.n = 1; this.id = 0; this.welcomed = false; this.closed = false; this.clock = []; this.offset = 0; this.rtt = 100; this.lobby = null;
    this.timer = setInterval(() => this.ping(), 1000);
    this.connect();
  }
  connect() {
    if (this.closed) return;
    let ws; try { ws = new WebSocket(`${this.base}?track=${encodeURIComponent(this.track.id)}&n=${this.n}`); } catch (e) { this.fail('could not connect'); return; }
    ws.binaryType = 'arraybuffer'; this.ws = ws;
    ws.onopen = () => this.send(JSON.stringify({ t: 'hello', v: PROTOCOL, ...this.hello() }));
    ws.onmessage = e => this.receive(e.data);
    ws.onclose = () => {
      this.welcomed = false; this.ws = null;
      if (this.full && this.n < TRIES) { this.full = false; this.n++; this.connect(); return; }
      if (!this.closed) { this.closed = true; clearInterval(this.timer); this.on.closed(this.why || (this.full ? 'every race on this track is full' : 'the connection to the race was lost')); }
    };
  }
  fail(why) { this.why = why; this.close(); this.on.closed(why); }
  close() { if (this.closed) return; this.closed = true; clearInterval(this.timer); try { this.ws?.close(1000, 'bye'); } catch (e) { /* closed */ } }
  send(data) { if (this.ws?.readyState === 1 && this.ws.bufferedAmount < 64000) this.ws.send(data); }
  ready(on) { this.send(JSON.stringify({ t: 'ready', on })); }
  sendKeys(first, keys) { if (keys.length) this.send(encodeInput(first, keys)); }
  serverNow() { return performance.now() + this.offset; }
  ping() { if (this.welcomed && (this.clock.length < 6 || ++this.pings % 5 === 0)) this.send(JSON.stringify({ t: 'ping', c: performance.now() })); }

  receive(data) {
    if (typeof data !== 'string') {
      const b = new Uint8Array(data);
      if (b[0] === MSG.RACE) { const r = decodeRace(b); if (r) this.on.snapshot(r); }
      return;
    }
    let m; try { m = JSON.parse(data); } catch (e) { return; }
    const now = performance.now();
    if (m.t === 'welcome') { this.id = m.id; this.welcomed = true; this.pings = 0; this.offset = m.time - now; this.ping(); }
    else if (m.t === 'full') this.full = true;
    else if (m.t === 'bye') { this.why = String(m.why || 'sent away').slice(0, 80); this.on.notice?.(`The race server closed the connection (${this.why}).`); }
    else if (m.t === 'lobby') { this.lobby = m; this.on.lobby(m); }
    else if (m.t === 'standings') this.on.standings(m);
    else if (m.t === 'results') this.on.results(m);
    else if (m.t === 'pong' && typeof m.c === 'number' && typeof m.s === 'number') {
      const rtt = now - m.c; this.clock.push({ rtt, offset: m.s + rtt / 2 - now }); if (this.clock.length > 8) this.clock.shift();
      const best = this.clock.reduce((a, b) => (b.rtt < a.rtt ? b : a)); this.offset = best.offset; this.rtt = best.rtt; // the quickest answer tells the time best
    }
  }
}
