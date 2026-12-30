// Multiplayer over free public MQTT relays: the fallback when the game's own server (net-server.js) cannot be reached,
// as in `npm run dev` or on a host without it. Players pass small messages through a relay; two relays are used at
// once and repeats are dropped, so one may fail.
// Everything that arrives comes from strangers: it is size-limited, range-checked and never used as HTML.
import { cleanName } from '../shared/names.js';

const RELAYS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const EXPIRE = 11, MAX_PEERS = 60, HIDDEN_LIMIT = 240;
const enc = new TextEncoder(), dec = new TextDecoder();

let BASE = 'eyeyoutea/v1/main/'; // set for the room by the constructor


// ---------------------------------------------------------------- a minimal MQTT 3.1.1 client (QoS 0)
const str = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
function packet(type, body) {
  const len = []; let n = body.length;
  do { let d = n % 128; n = Math.floor(n / 128); if (n) d |= 128; len.push(d); } while (n);
  return new Uint8Array([type, ...len, ...body]);
}
class Relay {
  // stats: { in, out } bytes, shared by all relays (the performance overlay shows them per second)
  constructor(url, id, will, onMessage, stats) {
    this.base = BASE; Object.assign(this, { url, id, will, onMessage, stats, open: false, wait: 2, buf: new Uint8Array(0) }); this.connect(); }
  put(bytes) { this.stats.out += bytes.length; this.ws.send(bytes); }
  connect() {
    if (this.closed) return;
    let ws; try { ws = new WebSocket(this.url, 'mqtt'); } catch (e) { return this.retry(); }
    this.ws = ws; ws.binaryType = 'arraybuffer'; this.buf = new Uint8Array(0);
    const giveUp = setTimeout(() => ws.close(), 12000);
    ws.onopen = () => this.put(packet(0x10, [...str('MQTT'), 4, 0x06, 0, 40, ...str(this.id), ...str(this.base + this.id), ...str(this.will)]));
    ws.onmessage = e => this.read(new Uint8Array(e.data), giveUp);
    ws.onclose = () => { clearTimeout(giveUp); clearInterval(this.ping); this.open = false; this.retry(); };
  }
  retry() { if (this.closed) return; clearTimeout(this.timer); this.timer = setTimeout(() => this.connect(), this.wait * 1000 * (0.7 + Math.random() * 0.6)); this.wait = Math.min(45, this.wait * 1.8); }
  read(chunk, giveUp) {
    this.stats.in += chunk.length;
    let b = chunk; if (this.buf.length) { b = new Uint8Array(this.buf.length + chunk.length); b.set(this.buf); b.set(chunk, this.buf.length); }
    let i = 0;
    while (b.length - i >= 2) {
      let len = 0, mul = 1, k = i + 1, d;
      do { if (k >= b.length || k > i + 4) break; d = b[k++]; len += (d & 127) * mul; mul *= 128; } while (d & 128);
      if ((d & 128) || b.length < k + len) break;
      const head = b[i], type = head >> 4, body = b.subarray(k, k + len); i = k + len;
      if (type === 2) {
        if (body[1] !== 0) { this.ws.close(); return; }
        clearTimeout(giveUp); this.open = true; this.wait = 2;
        this.put(packet(0x82, [0, 1, ...str(this.base + '+'), 0]));
        clearInterval(this.ping); this.ping = setInterval(() => this.ws.readyState === 1 && this.put(new Uint8Array([0xc0, 0])), 25000);
      } else if (type === 3 && len < 700) {
        const tl = (body[0] << 8) | body[1];
        this.onMessage(dec.decode(body.subarray(2, 2 + tl)), dec.decode(body.subarray(2 + tl + (head & 6 ? 2 : 0))));
      }
    }
    this.buf = b.slice(i); if (this.buf.length > 65536) this.buf = new Uint8Array(0);
  }
  send(text) { if (this.open && this.ws.readyState === 1 && this.ws.bufferedAmount < 20000) this.put(packet(0x30, [...str(this.base + this.id), ...enc.encode(text)])); }
  close() { this.closed = true; clearTimeout(this.timer); clearInterval(this.ping); try { this.ws.close(); } catch (e) { /* already closed */ } }
}

// ---------------------------------------------------------------- who is here
const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : 0);
const r2 = v => Math.round(v * 100) / 100;

export class Relays {
  // getState() -> null on the landing page, or {name, x, y, h, a, v, ride, cycle, solo, steer, lean, thr, foot, shirt}
  // peers, stats, hooks ({ join(p), leave(p) }): shared with net.js; room: the room's name
  constructor(getState, peers, stats, hooks, room) {
    BASE = `eyeyoutea/v1/${room}/`; this.base = BASE;
    this.id = Array.from(crypto.getRandomValues(new Uint8Array(10)), n => 'abcdefghijklmnopqrstuvwxyz234567'[n & 31]).join('');
    this.getState = getState; this.peers = peers; this.seq = 0; this.last = 0; this.lastKey = ''; this.hooks = hooks; this.since = 0;
    const bye = JSON.stringify({ i: this.id, q: 1e15, b: 1 });
    this.stats = stats;
    this.relays = RELAYS.map(u => new Relay(u, this.id, bye, (t, m) => this.receive(t, m), this.stats));
    this.timer = setInterval(() => this.tick(), 125);
    this.onHide = () => { for (const r of this.relays) r.send(bye); };
    this.onShow = e => { if (e.persisted) this.last = 0; };
    addEventListener('pagehide', this.onHide); addEventListener('pageshow', this.onShow);
    this.bye = bye;
  }
  get via() { return 'relays'; }
  update() { /* positions are eased in others.js */ }
  close() {
    clearInterval(this.timer); removeEventListener('pagehide', this.onHide); removeEventListener('pageshow', this.onShow);
    for (const r of this.relays) { r.send(this.bye); r.close(); }
  }
  get connected() { return this.relays.some(r => r.open); }
  // the first answers take a moment to come in, so counts are only trusted after that
  get ready() { return this.connected && this.since > 0 && performance.now() - this.since > 1500; }
  get online() { return this.peers.size + 1; }
  get playing() { let n = 0; for (const p of this.peers.values()) if (p.play) n++; return n; }

  tick() {
    const now = performance.now();
    if (this.connected) { if (!this.since) this.since = now; } else this.since = 0;
    for (const [id, p] of this.peers) if (now - p.seen > EXPIRE * 1000) this.drop(id);
    if (!this.connected) return;
    // a tab left in the background for minutes counts as gone
    if (document.hidden) { this.hiddenAt ??= now; if (now - this.hiddenAt > HIDDEN_LIMIT * 1000) { if (!this.away) for (const r of this.relays) r.send(this.bye); this.away = true; return; } }
    else { this.hiddenAt = undefined; if (this.away) { this.away = false; this.last = 0; } }
    const s = this.getState(), key = s ? [r2(s.x), r2(s.y), r2(s.h), r2(s.a), s.ride, s.cycle, s.solo, s.sit, s.emote, s.name].join() : '';
    const gap = now - this.last, wait = this.hello ? 0 : !s ? 4000 : key !== this.lastKey ? 0 : 2000;
    if (gap < wait || (gap < 120 && !this.hello)) return;
    this.last = now; this.lastKey = key; this.hello = false;
    const m = { i: this.id, q: ++this.seq };
    if (s) { m.n = s.name; m.p = [s.x, s.y, s.h, s.a, s.v, (s.ride ? 1 : 0) | (s.solo ? 2 : 0) | ((s.ride ? s.cycle : s.sit) ? 4 : 0) | ((s.emote || 0) << 3), s.steer, s.lean, s.thr, s.foot, s.shirt].map(r2); }
    const text = JSON.stringify(m); for (const r of this.relays) r.send(text);
  }
  receive(topic, text) {
    const id = topic.slice(this.base.length);
    if (id === this.id || !/^[a-z2-7]{10}$/.test(id) || !topic.startsWith(this.base) || text.length > 600) return;
    let m; try { m = JSON.parse(text); } catch (e) { return; }
    if (!m || m.i !== id || typeof m.q !== 'number') return;
    if (m.b) return this.drop(id);
    let p = this.peers.get(id);
    if (!p) { if (this.peers.size >= MAX_PEERS) return; p = { id, q: 0, play: false, name: '' }; this.peers.set(id, p); this.hello = true; } // answer newcomers at once
    if (m.q <= p.q && performance.now() - p.seen < 5000) return; // the same message from the other relay
    p.q = m.q; p.seen = performance.now();
    const was = p.play, a = Array.isArray(m.p) && m.p.length === 11 ? m.p : null;
    p.play = !!a;
    if (a) {
      p.name = cleanName(m.n) || 'Student';
      p.s = { x: num(a[0], -400, 400), y: num(a[1], -400, 400), h: num(a[2], 0, 3), a: num(a[3], -1e4, 1e4), v: num(a[4], 0, 25), ride: (a[5] & 1) === 1, solo: (a[5] & 2) === 2, cycle: (a[5] & 5) === 5, sit: (a[5] & 5) === 4, emote: (a[5] >> 3) & 15, steer: num(a[6], -0.7, 0.7), lean: num(a[7], -0.8, 0.8), thr: num(a[8], 0, 1), foot: num(a[9], 0, 1), shirt: Math.floor(num(a[10], 0, 99)) };
      p.at = p.seen;
      if (!was) this.hooks.join(p);
    } else if (was) this.hooks.leave(p);
  }
  drop(id) { const p = this.peers.get(id); if (!p) return; this.peers.delete(id); if (p.play) this.hooks.leave(p); }
}
