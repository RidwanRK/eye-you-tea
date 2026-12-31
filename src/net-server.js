// Multiplayer through the game's own server (server/, on Cloudflare), over a WebSocket at /ws.
// We say where we are 10 times a second while moving (once a second when still, and once more on stopping), each time
// with the time it was true, from the frame loop. The server sends, 15 times a second, those near us who have moved,
// each with the time their state was true on its clock, and every 2 seconds everyone's place, for the map.
// Other players are drawn a little in the past at the times their states were true, by shared/smooth.js: an even pace
// whatever the network does, as little behind as the connection allows.
// Chat lines go to everyone in the same copy of the campus (server/room.js); a newcomer is given the last few.
import { encodeStateMessage, decodeSnapshot, decodeMinimap, MSG, PROTOCOL } from '../shared/protocol.js';
import { cleanName } from '../shared/names.js';
import { walletKey } from './coins.js';
import { Smoother, SEND_MS } from '../shared/smooth.js';
import { PARK_EVERY, readParked } from '../shared/parked.js';

const TICK_EVERY = 100, STILL_EVERY = 1000, HIDDEN_LIMIT = 240e3;
// No server here, and net.js falls back to the relays: no welcome after this long, or this many tries refused outright.
// (One failed try is not enough: a busy moment at the start would leave a player without the server for their whole visit.)
const FIRST_CONTACT = 15000, FIRST_TRIES = 4;
const SILENT = 12000;   // the server says something every 2 s: nothing for this long, and the connection is dead (it can
                        // take the browser minutes to say so by itself, after a change of Wi-Fi for one)
const CONNECTING = 8000, WAIT_MAX = 8000; // ms for one try to connect; the longest pause between tries
const COPIES = 50;      // as in server/worker.js

// Who I am to the server if I lose the connection or reload the page: a random key, by which it gives me back my place in
// the line for the glass bridge, and the copy of the campus I was in. Kept in the tab only from its closing to its
// opening again, so that a duplicated tab is somebody else.
const SEAT = 'eyt-seat';
const seat = (() => {
  let s = null; try { s = JSON.parse(sessionStorage.getItem(SEAT)); sessionStorage.removeItem(SEAT); } catch (e) { /* no storage: a new seat each time */ }
  if (typeof s?.key !== 'string' || !/^[a-z0-9]{32}$/.test(s.key)) s = { key: Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join(''), ch: 1 };
  return s;
})();
const r2 = v => Math.round(v * 100) / 100;

export class ServerLink {
  // getState() -> null on the landing page, or {name, x, y, h, a, v, ride, solo, steer, lean, thr, foot, shirt}
  // peers, stats, hooks ({ join(p), leave(p) }): shared with net.js; room: a private room's name, or '' for the public
  // copies of the campus; onFail(): called once, if the server cannot be reached at all
  // hooks.keep(): whether I must stay connected even with the tab in the background (registered for a match, or in one)
  constructor(getState, peers, stats, hooks, room, onFail) {
    Object.assign(this, { getState, peers, stats, hooks, room, onFail });
    // ?server=wss://… to try another server: only on one's own computer. On the live site a link with it in would hand
    // whoever made the link the secret keys of the player's coins and place.
    const q = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).get('server');
    this.base = q || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
    this.ch = seat.ch >= 1 && seat.ch <= COPIES ? seat.ch : 1; this.fails = 0; this.heard = 0; this.ws = null; this.id = 0; this.welcomed = false; this.ever = false; this.since = 0; this.wait = 1000;
    this.clock = []; this.offset = 0; this.lastSent = 0; this.lastKey = ''; this.moving = false; this.profile = ''; this.parked = '[]'; this.saidParked = 0; this.closed = false;
    this.smooth = new Smoother();
    this.timer = setInterval(() => this.tick(), TICK_EVERY);
    this.onHide = () => { try { sessionStorage.setItem(SEAT, JSON.stringify({ key: seat.key, ch: this.ch })); } catch (e) { /* no storage */ } this.ws?.close(1000, 'gone'); };
    this.onShow = e => { if (e.persisted) try { sessionStorage.removeItem(SEAT); } catch (err) { /* no storage */ } };
    addEventListener('pagehide', this.onHide); addEventListener('pageshow', this.onShow);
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
    clearTimeout(this.again); this.again = 0;
    const url = `${this.base}?${this.room ? `room=${encodeURIComponent(this.room)}` : `ch=${this.ch}`}&key=${seat.key}`;
    let ws; try { ws = new WebSocket(url); } catch (e) { this.fail(); return; }
    ws.binaryType = 'arraybuffer'; this.ws = ws; this.tried = performance.now(); this.full = false;
    ws.onopen = () => { if (this.ws === ws) { this.profile = ''; this.parked = '[]'; this.sendProfile(); } };
    ws.onmessage = e => { if (this.ws === ws) this.receive(e.data); };
    ws.onclose = e => { if (this.ws === ws) this.lost(e.code); };
  }
  // The connection is gone: closed, or given up on (then the browser may take a long time to close it, so it is let go).
  lost(code) {
    const was = this.welcomed, ws = this.ws; this.welcomed = false; this.ws = null;
    try { ws?.close(1000, 'lost'); } catch (e) { /* closed already */ }
    for (const p of this.peers.values()) if (p.play) this.hooks.leave(p);
    this.peers.clear(); this.hooks.ride?.({ t: 'rides', list: [] }); this.hooks.coins?.(null); this.hooks.fight?.(null); this.coins = false;
    if (code === 4001) this.kicked = 'opened somewhere else'; // someone else came with my key
    if (this.kicked) { this.hooks.notice?.(`Multiplayer: the server closed the connection (${this.kicked}).`); this.closed = true; return; }
    if (this.closed || this.away) return;
    if (this.full || code === 1013) { if (!this.room) this.ch = (this.ch % COPIES) + 1; if (this.ch > 1) { this.connect(); return; } } // on to the next copy of the campus
    if (!this.ever && ++this.fails >= FIRST_TRIES) { this.fail(); return; }
    // not all at once after a restart of the server: some a little sooner, some a little later
    if (was) this.wait = 1000;
    this.again = setTimeout(() => this.connect(), this.wait * (0.5 + Math.random())); this.wait = Math.min(WAIT_MAX, this.wait * 2);
  }
  fail() { if (this.closed) return; this.close(); this.onFail?.(); }
  close() { this.closed = true; clearInterval(this.timer); clearTimeout(this.giveUp); clearTimeout(this.again); removeEventListener('pagehide', this.onHide); removeEventListener('pageshow', this.onShow); try { this.ws?.close(1000, 'bye'); } catch (e) { /* closed */ } }
  chat(text) { if (this.welcomed) this.send(JSON.stringify({ t: 'chat', text })); }
  game(m) { if (this.welcomed) this.send(JSON.stringify({ ...m, t: 'game' })); }
  ride(m) { if (this.welcomed) this.send(JSON.stringify({ ...m, t: 'ride' })); }
  fight(m) { if (this.welcomed) this.send(JSON.stringify({ ...m, t: 'fight' })); }
  buy(item) { if (this.welcomed) this.send(JSON.stringify({ t: 'buy', item })); }
  sell() { if (this.welcomed) this.send(JSON.stringify({ t: 'sell' })); }
  // whose coins I have; again now and then until the server has told me how many
  sayWallet() { this.saidWallet = performance.now(); this.send(JSON.stringify({ t: 'wallet', key: walletKey })); }
  // the server's clock (ms): roughly from its welcome, then as the pings measure it; the computer's own, which may be
  // minutes out, only before that
  serverNow() { return this.ever ? performance.now() + this.offset : Date.now(); }
  send(data) { if (this.ws?.readyState === 1 && this.ws.bufferedAmount < 64000) { this.ws.send(data); this.stats.out += typeof data === 'string' ? data.length : data.byteLength; } }

  // ---------------------------------------------------------------- what we send
  sendProfile() {
    const s = this.getState(), key = s ? `${s.name}|${s.shirt}` : '';
    if (key === this.profile) return;
    const first = !this.profile; this.profile = key;
    this.send(JSON.stringify({ t: first ? 'hello' : 'name', v: PROTOCOL, name: s?.name || '', shirt: s?.shirt ?? 0 }));
    if (first) this.sayWallet();
  }
  tick() {
    const now = performance.now();
    if (this.ws && !this.welcomed && now - this.tried > CONNECTING) { this.lost(); return; }
    if (document.hidden && this.hooks.keep?.()) { this.asleep = true; if (this.welcomed) this.ping(now); return; } // registered: my turn may come while I look at something else
    if (document.hidden) { // a tab left in the background for minutes counts as gone
      this.hiddenAt ??= now;
      if (now - this.hiddenAt > HIDDEN_LIMIT && this.ws && !this.away) { this.away = true; this.ws.close(1000, 'away'); }
      return;
    }
    if (this.hiddenAt || this.asleep) { this.hiddenAt = undefined; this.asleep = false; this.heard = now; } // a browser may have held messages back meanwhile
    if (this.away) { this.away = false; this.connect(); return; }
    if (!this.welcomed) return;
    if (now - this.heard > SILENT) { this.lost(); return; }
    this.ping(now);
    this.sendProfile();
    if (this.profile && !this.coins && now - this.saidWallet > 5000) this.sayWallet();
  }
  ping(now) { if (now - (this.lastPing || 0) > (this.clock.length < 4 ? 500 : 5000)) { this.lastPing = now; this.send(JSON.stringify({ t: 'ping', c: now })); } }
  // From the frame loop, so the time sent is the frame the state was true in: every SEND_MS while moving, once more
  // when we stop (else others would carry us on past where we stopped: shared/smooth.js), and every STILL_EVERY after.
  // force: now, whatever else (the server has just moved me, and wants to hear that I am there, tab in view or not).
  sendState(now, force = false) {
    if (!this.welcomed || !force && (document.hidden || now - this.lastSent < SEND_MS - 8)) return; // 8: not a frame late at 60 fps
    if (!force && this.ws.bufferedAmount > 1000) return; // the network is holding back: where I was is no use by the time it goes
    const s = this.getState(); if (!s) return;
    const key = [r2(s.x), r2(s.y), r2(s.h), r2(s.a), s.ride, s.cycle, s.solo, s.sit, s.emote, s.food, s.arm, s.down, r2(s.steer)].join(), moved = !s.aboard && key !== this.lastKey; // on the back of a motorbike the server moves me (server/room.js)
    if (!force && !moved && !this.moving && now - this.lastSent < STILL_EVERY) return;
    this.moving = moved; this.lastKey = key; this.lastSent = now;
    this.send(encodeStateMessage(s, now));
  }

  // Where I have left my motorbike and bicycle, whenever that changes (shared/parked.js).
  sendParked(now) {
    if (!this.welcomed || !this.profile || now - this.saidParked < PARK_EVERY) return;
    this.saidParked = now; const v = JSON.stringify(this.hooks.parked?.() || []); if (v === this.parked) return;
    this.parked = v; this.send(`{"t":"park","v":${v}}`);
  }

  // ---------------------------------------------------------------- what we hear
  receive(data) {
    const now = this.heard = performance.now();
    this.stats.in += typeof data === 'string' ? data.length : data.byteLength;
    if (typeof data !== 'string') {
      const b = new Uint8Array(data);
      if (b[0] === MSG.SNAPSHOT) this.snapshot(decodeSnapshot(b), now);
      else if (b[0] === MSG.MINIMAP) this.minimap(decodeMinimap(b), now);
      return;
    }
    let m; try { m = JSON.parse(data); } catch (e) { return; }
    if (m.t === 'welcome') {
      this.id = m.id; this.welcomed = this.ever = true; this.since = now; this.wait = 1000; this.fails = 0;
      if (typeof m.time === 'number' && !this.clock.length) this.offset = m.time - now;
      this.clock = []; this.lastPing = 0; this.lastSent = 0;
      for (const p of m.players || []) this.person(p.id, p.name, p.shirt);
      this.hooks.history?.(Array.isArray(m.chat) ? m.chat.map(l => this.line(l)) : []);
    }
    else if (m.t === 'chat') this.hooks.chat?.(this.line(m));
    else if (m.t === 'game') this.hooks.game?.(m); // the mini-games on the plaza (src/games/plaza-games.js)
    else if (m.t === 'park') this.park(m.id, m.v);
    else if (m.t === 'parks' && Array.isArray(m.list)) for (const [id, v] of m.list) this.park(id, v);
    else if (m.t === 'ride' || m.t === 'rides') { this.hooks.ride?.(m); if (m.t === 'rides') this.parked = ''; } // who is on the back of whose motorbike (src/modes/pillion.js); to everyone after a restart of the server, which has forgotten what is parked where
    else if (m.t === 'coins') { this.coins = true; this.hooks.coins?.(m); } // mine, now (server/purse.js)
    else if (m.t === 'fish') this.hooks.fish?.(m); // what bites, and what I have caught (likewise)
    else if (m.t === 'arms') this.hooks.arms?.(m); // the weapons I own (likewise)
    else if (m.t === 'fight') this.hooks.fight?.(m); // blows and falls near me, and my own (server/fights.js)
    else if (m.t === 'chat-no') this.hooks.chatNo?.(m.why === 'muted' ? 'muted' : 'slow');
    else if (m.t === 'join' || m.t === 'name') this.person(m.id, m.name, m.shirt);
    else if (m.t === 'players' && Array.isArray(m.players)) {
      for (const p of m.players) this.person(p.id, p.name, p.shirt);
      if (Array.isArray(m.chat)) this.hooks.history?.(m.chat.map(l => this.line(l)));
    }
    else if (m.t === 'leave') { const p = this.peers.get(m.id); if (p) { this.peers.delete(m.id); if (p.play) this.hooks.leave(p); } }
    else if (m.t === 'full') this.full = true;
    else if (m.t === 'bye') { // sent away: not a reason to try the relays
      this.ever = true; const why = String(m.why || 'no reason given').slice(0, 80);
      if (m.again) this.hooks.notice?.(`Multiplayer: connecting again (${why}).`); else this.kicked = why; // by a check, which can be wrong; or by a person
    }
    else if (m.t === 'pong' && typeof m.c === 'number' && typeof m.s === 'number') {
      const rtt = now - m.c; this.clock.push({ rtt, offset: m.s + rtt / 2 - now }); if (this.clock.length > 8) this.clock.shift();
      this.offset = this.clock.reduce((a, b) => (b.rtt < a.rtt ? b : a)).offset; // the quickest answer tells the time best
    }
  }
  park(id, v) { const p = this.peers.get(id), list = readParked(v); if (p && list) p.parked = list; }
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
    this.sendState(now); this.sendParked(now);
    const t = this.smooth.frame(now, this.serverNow(), this.peers.values());
    for (const p of this.peers.values()) { const s = this.smooth.draw(p, t); if (s) { p.s = s; p.at = now; } }
  }
}
