// Multiplayer through the game's own server (server/, on Cloudflare), over a WebSocket at /ws.
// We say where we are 10 times a second while moving (once a second when still, and once more on stopping), each time
// with the time it was true, from the frame loop. The server sends, 15 times a second, those near us who have moved,
// each with the time their state was true on its clock, and every 2 seconds everyone's place, for the map.
// Other players are drawn a little in the past at the times their states were true, by shared/smooth.js: an even pace
// whatever the network does, as little behind as the connection allows.
// Chat lines go to everyone in the same copy of the campus (server/room.js); a newcomer is given the last few.
import { encodeStateMessage, decodeSnapshot, decodeMinimap, MSG, PROTOCOL } from '../shared/protocol.js';
import { cleanName } from '../shared/names.js';
import { Smoother, SEND_MS } from '../shared/smooth.js';

const TICK_EVERY = 100, STILL_EVERY = 1000, HIDDEN_LIMIT = 240e3;
const FIRST_CONTACT = 5000; // no welcome by then: there is no server here, and net.js falls back to the relays
const r2 = v => Math.round(v * 100) / 100;

export class ServerLink {
  // getState() -> null on the landing page, or {name, x, y, h, a, v, ride, solo, steer, lean, thr, foot, shirt}
  // peers, stats, hooks ({ join(p), leave(p) }): shared with net.js; room: a private room's name, or '' for the public
  // copies of the campus; onFail(): called once, if the server cannot be reached at all
  constructor(getState, peers, stats, hooks, room, onFail) {
    Object.assign(this, { getState, peers, stats, hooks, room, onFail });
    const q = new URLSearchParams(location.search).get('server'); // ?server=wss://… to try another server
    this.base = q || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
    this.ch = 1; this.ws = null; this.id = 0; this.welcomed = false; this.ever = false; this.since = 0; this.wait = 1000;
    this.clock = []; this.offset = 0; this.lastSent = 0; this.lastKey = ''; this.moving = false; this.profile = ''; this.closed = false;
    this.smooth = new Smoother();
    this.timer = setInterval(() => this.tick(), TICK_EVERY);
    this.onHide = () => this.ws?.close(1000, 'gone');
    addEventListener('pagehide', this.onHide);
    this.connect();
    this.giveUp = setTimeout(() => { if (!this.ever) this.fail(); }, FIRST_CONTACT);
  }
  get via() { return 'server'; }
  // which copy of the campus, and who I am in it
  get channel() { return this.welcomed ? { name: this.room ? `room:${this.room}` : `main-${this.ch}`, id: this.id } : null; }
  get connected() { return this.welcomed; }
  get ready() { return this.welcomed && performance.now() - this.since > 300; }

  connect() {
    if (this.closed) return;
    const url = `${this.base}?${this.room ? `room=${encodeURIComponent(this.room)}` : `ch=${this.ch}`}`;
    let ws; try { ws = new WebSocket(url); } catch (e) { this.fail(); return; }
    ws.binaryType = 'arraybuffer'; this.ws = ws;
    ws.onopen = () => { this.profile = ''; this.sendProfile(); };
    ws.onmessage = e => this.receive(e.data);
    ws.onclose = () => {
      const was = this.welcomed; this.welcomed = false; this.ws = null;
      for (const p of this.peers.values()) if (p.play) this.hooks.leave(p);
      this.peers.clear();
      if (this.kicked) { this.hooks.notice?.(`Multiplayer: the server closed the connection (${this.kicked}).`); this.closed = true; return; }
      if (this.closed || this.away) return;
      if (this.full) { this.full = false; this.connect(); return; } // on to the next copy of the campus
      if (!this.ever) { this.fail(); return; }
      setTimeout(() => this.connect(), this.wait); this.wait = Math.min(30000, was ? 1000 : this.wait * 2);
    };
  }
  fail() { if (this.closed) return; this.close(); this.onFail?.(); }
  close() { this.closed = true; clearInterval(this.timer); clearTimeout(this.giveUp); removeEventListener('pagehide', this.onHide); try { this.ws?.close(1000, 'bye'); } catch (e) { /* closed */ } }
  chat(text) { if (this.welcomed) this.send(JSON.stringify({ t: 'chat', text })); }
  game(m) { if (this.welcomed) this.send(JSON.stringify({ ...m, t: 'game' })); }
  // the server's clock (ms), once a ping has measured how far ahead of ours it is; the computer's clock until then
  serverNow() { return this.clock.length ? performance.now() + this.offset : Date.now(); }
  send(data) { if (this.ws?.readyState === 1 && this.ws.bufferedAmount < 64000) { this.ws.send(data); this.stats.out += typeof data === 'string' ? data.length : data.byteLength; } }

  // ---------------------------------------------------------------- what we send
  sendProfile() {
    const s = this.getState(), key = s ? `${s.name}|${s.shirt}` : '';
    if (key === this.profile) return;
    const first = !this.profile; this.profile = key;
    this.send(JSON.stringify({ t: first ? 'hello' : 'name', v: PROTOCOL, name: s?.name || '', shirt: s?.shirt ?? 0 }));
  }
  tick() {
    const now = performance.now();
    if (document.hidden) { // a tab left in the background for minutes counts as gone
      this.hiddenAt ??= now;
      if (now - this.hiddenAt > HIDDEN_LIMIT && this.ws && !this.away) { this.away = true; this.ws.close(1000, 'away'); }
      return;
    }
    this.hiddenAt = undefined;
    if (this.away) { this.away = false; this.connect(); return; }
    if (!this.welcomed) return;
    if (now - (this.lastPing || 0) > (this.clock.length < 4 ? 500 : 5000)) { this.lastPing = now; this.send(JSON.stringify({ t: 'ping', c: now })); }
    this.sendProfile();
  }
  // From the frame loop, so the time sent is the frame the state was true in: every SEND_MS while moving, once more
  // when we stop (else others would carry us on past where we stopped: shared/smooth.js), and every STILL_EVERY after.
  sendState(now) {
    if (!this.welcomed || document.hidden || now - this.lastSent < SEND_MS - 8) return; // 8: not a frame late at 60 fps
    const s = this.getState(); if (!s) return;
    const key = [r2(s.x), r2(s.y), r2(s.h), r2(s.a), s.ride, s.solo, r2(s.steer)].join(), moved = key !== this.lastKey;
    if (!moved && !this.moving && now - this.lastSent < STILL_EVERY) return;
    this.moving = moved; this.lastKey = key; this.lastSent = now;
    this.send(encodeStateMessage(s, now));
  }

  // ---------------------------------------------------------------- what we hear
  receive(data) {
    const now = performance.now();
    this.stats.in += typeof data === 'string' ? data.length : data.byteLength;
    if (typeof data !== 'string') {
      const b = new Uint8Array(data);
      if (b[0] === MSG.SNAPSHOT) this.snapshot(decodeSnapshot(b), now);
      else if (b[0] === MSG.MINIMAP) this.minimap(decodeMinimap(b), now);
      return;
    }
    let m; try { m = JSON.parse(data); } catch (e) { return; }
    if (m.t === 'welcome') {
      this.id = m.id; this.welcomed = this.ever = true; this.since = now; this.wait = 1000; this.clock = [];
      for (const p of m.players || []) this.person(p.id, p.name, p.shirt);
      this.hooks.history?.(Array.isArray(m.chat) ? m.chat.map(l => this.line(l)) : []);
    }
    else if (m.t === 'chat') this.hooks.chat?.(this.line(m));
    else if (m.t === 'game') this.hooks.game?.(m); // the mini-games on the plaza (src/games/plaza-games.js)
    else if (m.t === 'chat-no') this.hooks.chatNo?.(m.why === 'muted' ? 'muted' : 'slow');
    else if (m.t === 'join' || m.t === 'name') this.person(m.id, m.name, m.shirt);
    else if (m.t === 'players' && Array.isArray(m.players)) {
      for (const p of m.players) this.person(p.id, p.name, p.shirt);
      if (Array.isArray(m.chat)) this.hooks.history?.(m.chat.map(l => this.line(l)));
    }
    else if (m.t === 'leave') { const p = this.peers.get(m.id); if (p) { this.peers.delete(m.id); if (p.play) this.hooks.leave(p); } }
    else if (m.t === 'full') { this.full = true; this.ch++; }
    else if (m.t === 'bye') { this.kicked = String(m.why || 'no reason given').slice(0, 80); this.ever = true; } // sent away: not a reason to try the relays
    else if (m.t === 'pong' && typeof m.c === 'number' && typeof m.s === 'number') {
      const rtt = now - m.c; this.clock.push({ rtt, offset: m.s + rtt / 2 - now }); if (this.clock.length > 8) this.clock.shift();
      this.offset = this.clock.reduce((a, b) => (b.rtt < a.rtt ? b : a)).offset; // the quickest answer tells the time best
    }
  }
  // a chat line as the game uses it: mine says whether I sent it
  line(m) { return { id: m.id | 0, name: cleanName(m.name), text: String(m.text ?? '').slice(0, 400), mine: !!m.id && m.id === this.id }; }
  person(id, name, shirt) {
    if (id === this.id) return;
    let p = this.peers.get(id);
    if (!p) { p = { id, play: false, name: '', s: null, ...Smoother.track(), seen: 0, at: 0, near: 0, smooth: true }; this.peers.set(id, p); }
    p.name = cleanName(name) || 'Student'; p.shirt = shirt | 0;
  }
  snapshot(snap, now) {
    if (!snap) return;
    const sn = this.serverNow();
    for (const { id, t, s } of snap.entries) {
      if (id === this.id) continue;
      let p = this.peers.get(id); if (!p) { this.person(id, '', 0); p = this.peers.get(id); }
      this.smooth.add(p, t, s, sn);
      p.seen = p.near = now;
      if (!p.s) p.s = { ...s };
      if (!p.play) { p.play = true; this.hooks.join(p); }
    }
  }
  minimap(list, now) {
    if (!list) return;
    for (const { id, x, y } of list) {
      const p = this.peers.get(id); if (!p || id === this.id) continue;
      p.seen = now;
      if (now - p.near > 1000) { p.s = { ...(p.s || { h: 0, a: 0, v: 0, ride: false, steer: 0, lean: 0, thr: 0, foot: 0, shirt: p.shirt }), x, y }; p.buf.length = 0; p.ex = p.ey = 0; p.at = now; }
      if (!p.play) { p.play = true; this.hooks.join(p); }
    }
  }

  // Every frame: say where we are when it is time to, and work out where each nearby player is to be drawn.
  update() {
    const now = performance.now();
    this.sendState(now);
    const t = this.smooth.frame(now, this.serverNow(), this.peers.values());
    for (const p of this.peers.values()) { const s = this.smooth.draw(p, t); if (s) { p.s = s; p.at = now; } }
  }
}
