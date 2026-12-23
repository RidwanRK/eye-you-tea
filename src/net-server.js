// Multiplayer through the game's own server (server/, on Cloudflare), over a WebSocket at /ws.
// We say where we are up to 10 times a second while moving (once a second when still). The server sends, 15 times a
// second, the players near us with the time on its clock, and every 2 seconds everyone's place, for the map.
// Other players are drawn RENDER_DELAY ms in the past, between two of those updates, on the server's clock: smooth
// whatever the network does, a fraction of a second behind.
// Chat lines go to everyone in the same copy of the campus (server/room.js); a newcomer is given the last few.
import { encodeStateMessage, decodeSnapshot, decodeMinimap, MSG, PROTOCOL } from '../shared/protocol.js';
import { cleanName } from '../shared/names.js';
import { angleTo } from '../shared/math.js';

const RENDER_DELAY = 120, SEND_EVERY = 100, STILL_EVERY = 1000, HIDDEN_LIMIT = 240e3;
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
    this.clock = []; this.offset = 0; this.lastSent = 0; this.lastKey = ''; this.profile = ''; this.closed = false;
    this.timer = setInterval(() => this.tick(), SEND_EVERY);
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
    const s = this.getState(); if (!s) return;
    const key = [r2(s.x), r2(s.y), r2(s.h), r2(s.a), s.ride, s.solo, r2(s.steer)].join();
    if (key === this.lastKey && now - this.lastSent < STILL_EVERY) return;
    this.lastKey = key; this.lastSent = now;
    this.send(encodeStateMessage(s));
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
    if (!p) { p = { id, play: false, name: '', s: null, buf: [], seen: 0, at: 0, near: 0, smooth: true }; this.peers.set(id, p); }
    p.name = cleanName(name) || 'Student'; p.shirt = shirt | 0;
  }
  snapshot(snap, now) {
    if (!snap) return;
    for (const { id, s } of snap.entries) {
      if (id === this.id) continue;
      let p = this.peers.get(id); if (!p) { this.person(id, '', 0); p = this.peers.get(id); }
      p.buf.push({ t: snap.time, s }); if (p.buf.length > 12) p.buf.shift();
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
      if (now - p.near > 1000) { p.s = { ...(p.s || { h: 0, a: 0, v: 0, ride: false, steer: 0, lean: 0, thr: 0, foot: 0, shirt: p.shirt }), x, y }; p.buf.length = 0; p.at = now; }
      if (!p.play) { p.play = true; this.hooks.join(p); }
    }
  }

  // Every frame: where each nearby player was RENDER_DELAY ms ago on the server's clock, between two updates.
  update() {
    const now = performance.now(), t = now + this.offset - RENDER_DELAY;
    for (const p of this.peers.values()) {
      const b = p.buf; if (!b.length) continue;
      let i = b.length - 1; while (i > 0 && b[i - 1].t > t) i--;
      const B = b[i], A = b[Math.max(0, i - 1)];
      const k = B.t > A.t ? Math.min(1, Math.max(0, (t - A.t) / (B.t - A.t))) : 1, a = A.s, c = B.s, l = (u, v) => u + (v - u) * k;
      p.s = { x: l(a.x, c.x), y: l(a.y, c.y), h: l(a.h, c.h), a: a.a + angleTo(a.a, c.a) * k, v: l(a.v, c.v), ride: k < 0.5 ? a.ride : c.ride, solo: k < 0.5 ? a.solo : c.solo, steer: l(a.steer, c.steer), lean: l(a.lean, c.lean), thr: l(a.thr, c.thr), foot: l(a.foot, c.foot), shirt: c.shirt };
      p.at = now;
    }
  }
}
