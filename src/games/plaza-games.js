// The mini-games on this computer. The plaza games (Red Light, Green Light; the glass bridge) are run by the game
// server (server/games.js), which tells everyone what happens as { t: 'game', ... } events; this shows them: the
// watcher, the glass, the boards, a status line at the top, the announcer's captions, sounds, and contestant numbers by
// name tags. The sports games (src/games/sports.js) need no server at all.
// The feel is a tense game show, made of original parts: numbered contestants, a cold announcer, a buzzer, a drone and a
// heartbeat, a watcher that turns its head.
import { RedLightView, GlassView, clock } from './views.js';
import { GlassMode } from './glass-mode.js';
import { Sports } from './sports.js';
import { Sfx } from './sfx.js';
import { KEY, copyState } from '../../shared/sim.js';
import { PLAZA, inStartBox } from '../../shared/games/plaza.js';
import * as G from '../../shared/games/glass.js';

const NAMES = { rlgl: 'Red Light, Green Light', glass: 'The glass bridge' };
const WHY = { moved: 'Moved on red', running: 'Ran on green', motorbike: 'On a motorbike', 'left the course': 'Left the course', left: 'Left the game', time: 'Out of time', fell: 'The glass broke' };
const num = n => String(n).padStart(3, '0');

export class Games {
  // g: { scene, camera, net, player, others, hud, audio, audioEnv, toast, $, col, character, setMode, freeRoam, getMode, useSun }
  constructor(g) {
    this.g = g; this.sfx = new Sfx(g.audio); this.cur = null; this.feed = [];
    this.rl = new RedLightView(g.useSun); this.glass = new GlassView(g.col, g.useSun);
    g.scene.add(this.rl.group, this.glass.group);
    const caption = (t, sub, ms) => this.caption(t, sub, ms), prompt = h => this.prompt(h);
    this.sports = new Sports({ ...g, sfx: this.sfx, caption, prompt });
    this.glassMode = new GlassMode({ player: g.player, hud: g.hud, audio: g.audio, audioEnv: g.audioEnv, view: this.glass, sfx: this.sfx, started: () => this.started(), prompt, fell: () => this.toFreeRoam() });
    g.net.onGame = m => { try { this.on(m); } catch (e) { console.warn('mini-game event not understood', m, e); } };
    g.others.badge = id => this.badge(id);
    const $ = g.$; this.el = { box: $('gameBox'), line: $('gameLine'), feed: $('gameFeed'), cap: $('caption'), flash: $('flash'), prompt: $('gamePrompt') };
    this.capUntil = 0; this.beat = 0; this.shownPrompt = null; this.lastBoard = 0;
  }
  get me() { return this.g.net.id; }
  mine() { return this.cur?.list.get(this.me) || null; }
  now() { return this.g.net.serverNow(); }
  started() { const c = this.cur; return !!c && c.g === 'glass' && (c.phase === 'play' || (c.phase === 'ready' && this.now() >= c.go)); }
  near() { const P = this.g.player; return Math.hypot(P.x - PLAZA.x, P.y - PLAZA.y) < PLAZA.near + 20 || !!this.mine(); }
  badge(id) { const e = this.cur?.list.get(id); return e ? { text: `#${num(e.n)}`, out: e.st === 'out' } : null; }

  // ---------------------------------------------------------------- what the server says
  on(m) {
    const P = this.g.player;
    if (m.ev === 'warp') return this.warp(m);
    if (m.ev === 'no') return this.g.toast({ closed: 'The glass bridge is not taking sign-ups now.', full: 'The glass bridge is full this round.', far: 'Stand at the booth, on foot, to sign up.' }[m.why] || 'Not now.', 3000);
    if (m.ev === 'lobby' || m.ev === 'state') {
      this.cur = { g: m.g, phase: m.phase || 'lobby', until: m.until, go: m.go || 0, ends: m.ends || 0, light: m.light || 'green', list: new Map() };
      for (const e of m.list || []) this.cur.list.set(e.id, { n: e.n, st: e.st, place: e.place });
      this.feed = [];
      if (m.g === 'glass') { this.glass.reset(); for (const [row, side, st] of m.panels || []) this.glass.set(row, side, st, false); }
      if (m.g === 'rlgl') this.rl.light(this.cur.light);
      if (m.ev === 'lobby' && this.near()) { this.sfx.chime(); this.caption(NAMES[m.g], m.g === 'rlgl' ? 'Stand in the pink box by the cafeteria to play' : 'Sign up at the booth by the cafeteria (E)', 4500); }
      return;
    }
    const c = this.cur; if (!c || c.g !== m.g) return;
    const say = (t, sub, ms) => { if (this.near()) { this.sfx.chime(); this.caption(t, sub, ms); } };
    switch (m.ev) {
      case 'join': c.list.set(m.id, { n: m.n, st: 'in' }); if (m.id === this.me) this.caption(`Contestant ${num(m.n)}`, 'Wait on the deck for the start', 4000); break;
      case 'start': {
        c.phase = 'ready'; c.go = m.go; c.ends = m.ends;
        for (const e of m.list || []) c.list.set(e.id, { n: e.n, st: e.st });
        const me = this.mine();
        if (me) { this.sfx.chime(); this.caption(`Contestant ${num(me.n)}`, `${c.list.size} contestants · the round begins in a few seconds`, 3500); this.sfx.droneOn(); if (c.g === 'rlgl') P.mask = KEY.RUN | KEY.USE; }
        else say(NAMES[c.g], `${c.list.size} contestants`, 2500);
        break;
      }
      case 'light':
        c.phase = 'play'; c.light = m.on; this.rl.light(m.on);
        if (!this.near()) break;
        if (m.on === 'green') { this.sfx.hum(0.16 + Math.random() * 0.2); this.caption('Green light', '', 1100, 'green'); }
        else { this.sfx.snap(); this.caption('Red light', '', 1100, 'red'); }
        break;
      case 'out': {
        const e = c.list.get(m.id); if (!e) break; e.st = 'out';
        this.log(`#${num(e.n)} eliminated · ${WHY[m.why] || m.why}`);
        if (m.id === this.me) { this.flash(); this.sfx.buzzer(); this.caption(`Contestant ${num(e.n)}. Eliminated.`, WHY[m.why] || '', 3500, 'red'); if (c.g === 'rlgl') P.mask = 0; }
        else if (this.near()) this.sfx.buzzer(0.04);
        break;
      }
      case 'done': {
        const e = c.list.get(m.id); if (!e) break; e.st = 'done'; e.place = m.place;
        this.log(`#${num(e.n)} safe · place ${m.place}`);
        if (m.id === this.me) { this.sfx.ding(); this.caption(`Contestant ${num(e.n)}. Safe.`, `Place ${m.place}`, 3500, 'green'); if (c.g === 'rlgl') P.mask = 0; }
        break;
      }
      case 'safe': case 'break':
        this.glass.set(m.row, m.side, m.ev === 'safe' ? 'safe' : 'broken');
        this.glassMode.verdict(m.row, m.side, m.ev === 'safe' ? 'safe' : 'broken');
        if (m.ev === 'break' && this.near()) this.sfx.shatter(this.mine() ? 0.35 : 0.15);
        break;
      case 'shatter': this.glass.shatterAll(); this.glassMode.shatter(); if (this.near()) this.sfx.shatter(0.4); break;
      case 'end': {
        c.phase = 'results'; c.until = m.until;
        for (const e of m.list || []) { const k = c.list.get(e.id); if (k) Object.assign(k, { st: e.st, place: e.place }); }
        const all = [...c.list.values()], won = all.filter(e => e.st === 'done').length;
        say(NAMES[c.g], `${won} of ${all.length} made it`, 4000);
        P.mask = this.g.getMode() === this.glassMode ? P.mask : 0; this.sfx.droneOff();
        break;
      }
      case 'cancel': say(NAMES[c.g], 'Not enough contestants this time', 3000); this.cur = null; P.mask = 0; this.sfx.droneOff(); break;
    }
  }
  // the server moves me: up to the bridge, or back down to the plaza
  warp(m) {
    const P = this.g.player, s = P.sim;
    if (s.ride) return; // the server only takes people on foot; a warp to someone riding is out of date
    Object.assign(s, { x: m.x, y: m.y, h: m.h, vx: 0, vy: 0, vz: 0, heading: m.a ?? s.heading, speed: 0 });
    P.prev = copyState(s); P.acc = 0; P.yaw = s.heading + Math.PI;
    if (G.onStart(m.x, m.y, m.h)) this.g.setMode(this.glassMode);
    else if (this.g.getMode() === this.glassMode) this.toFreeRoam();
  }
  toFreeRoam() { this.g.player.mask = 0; this.g.setMode(this.g.freeRoam); }

  // ---------------------------------------------------------------- keys: true when used
  key(e) {
    const mode = this.g.getMode();
    if (mode === this.glassMode) return this.glassMode.key(e);
    if (mode !== this.g.freeRoam) return false; // a sports game has the keys
    if (e.code === 'KeyE' && !e.repeat && this.canSignUp()) { this.g.net.game({ g: 'glass', join: 1 }); return true; }
    return this.sports.key(e);
  }
  canSignUp() {
    const c = this.cur, P = this.g.player;
    return !!c && c.g === 'glass' && c.phase === 'lobby' && !this.mine() && !P.riding && P.h < 1.5 && G.atBooth(P.x, P.y);
  }

  // ---------------------------------------------------------------- every frame
  update(dt) {
    this.rl.update(dt); this.glass.update(dt);
    const c = this.cur, now = this.now(), me = this.mine();
    this.rl.group.visible = c?.g === 'rlgl';
    if (c && c.phase === 'results' && now > c.until + 1000) { this.cur = null; this.g.player.mask = this.g.getMode() === this.glassMode ? this.g.player.mask : 0; }
    // heartbeat on red for those playing
    if (c?.g === 'rlgl' && me?.st === 'in' && c.phase === 'play' && c.light === 'red' && (this.beat -= dt) <= 0) { this.beat = 0.7; this.sfx.beat(); }
    this.status(c, now, me);
    if (performance.now() - this.lastBoard > 250) { this.lastBoard = performance.now(); this.boards(c, now); }
    if (this.g.getMode() === this.g.freeRoam) this.prompt(this.canSignUp() ? '<kbd>E</kbd>Sign up for the glass bridge' : this.sports.prompt() || (c?.g === 'rlgl' && c.phase === 'lobby' && this.near() && !inStartBox(this.g.player.x, this.g.player.y) ? 'Stand in the pink box by the cafeteria to play' : ''));
    if (this.capUntil && performance.now() > this.capUntil) { this.capUntil = 0; this.el.cap.classList.remove('show'); }
  }
  // the line at the top of the screen
  status(c, now, me) {
    const show = !!c && this.near();
    this.el.box.classList.toggle('hidden', !show); if (!show) return;
    const t = ms => `<span class="t">${clock(ms)}</span>`, left = [...c.list.values()].filter(e => e.st === 'in').length, you = me ? ` · <span class="me">you: #${num(me.n)}</span>` : '';
    let line;
    if (c.phase === 'lobby') line = `${NAMES[c.g]}${t(c.until - now)}${c.g === 'rlgl' ? `${this.inBox()} in the box` : `${c.list.size} signed up`}${you}`;
    else if (c.phase === 'ready') line = `${NAMES[c.g]} · begins in${t(c.go - now)}${you}`;
    else if (c.phase === 'play') line = `${c.g === 'rlgl' ? `<span class="${c.light === 'red' ? 'r' : 'g'}">${c.light} light</span>` : NAMES[c.g]}${t(c.ends - now)}${left} of ${c.list.size} left${you}`;
    else line = `${NAMES[c.g]} · ${[...c.list.values()].filter(e => e.st === 'done').length} of ${c.list.size} made it`;
    if (this.el.line.innerHTML !== line) this.el.line.innerHTML = line;
    const feed = this.feed.slice(-2).join(' · ');
    if (this.el.feed.textContent !== feed) this.el.feed.textContent = feed;
  }
  inBox() { let n = inStartBox(this.g.player.x, this.g.player.y) ? 1 : 0; for (const p of this.g.net.peers.values()) if (p.play && p.s && inStartBox(p.s.x, p.s.y)) n++; return n; }
  boards(c, now) {
    const red = '#ff3b3b', pink = '#ff6f9c', white = '#f4f0ea', green = '#3be38d';
    const tally = () => { const all = [...c.list.values()]; return `${all.filter(e => e.st === 'in').length + all.filter(e => e.st === 'done').length}/${all.length}`; };
    if (c?.g === 'rlgl') {
      const t = c.phase === 'lobby' ? c.until : c.phase === 'ready' ? c.go : c.phase === 'play' ? c.ends : now;
      this.rl.board.draw([[clock(t - now), red, 0.42], [c.phase === 'play' ? (c.light === 'red' ? 'RED LIGHT' : 'GREEN LIGHT') : c.phase.toUpperCase(), c.light === 'red' && c.phase === 'play' ? red : green, 0.16], [c.list.size ? `ALIVE ${tally()}` : 'STAND IN THE BOX', pink, 0.13]]);
    }
    if (c?.g === 'glass') {
      const t = c.phase === 'lobby' ? c.until : c.phase === 'ready' ? c.go : c.phase === 'play' ? c.ends : now;
      this.glass.board.draw([[clock(t - now), red, 0.42], [c.phase === 'play' ? 'CROSS' : c.phase.toUpperCase(), white, 0.15], [`ALIVE ${tally()}`, pink, 0.14]]);
      this.glass.booth.draw([['GLASS BRIDGE', pink, 0.2], [c.phase === 'lobby' ? `SIGN UP · E · ${clock(c.until - now)}` : 'IN PROGRESS', c.phase === 'lobby' ? green : white, 0.15], [`${c.list.size}/${G.MAX}`, white, 0.14]]);
    } else {
      this.glass.board.draw([['--:--', '#5a1010', 0.42], ['GLASS BRIDGE', white, 0.15]]);
      this.glass.booth.draw([['GLASS BRIDGE', pink, 0.2], ['OPENS NOW AND THEN', white, 0.13], ['WATCH THE CHAT', white, 0.11]]);
    }
  }

  // ---------------------------------------------------------------- the announcer
  caption(text, sub = '', ms = 2500, tone = '') {
    const el = this.el.cap; el.className = `show ${tone}`;
    el.textContent = text; if (sub) { const s = document.createElement('small'); s.textContent = sub; el.appendChild(s); }
    this.capUntil = performance.now() + ms;
  }
  prompt(html) { if (html === this.shownPrompt) return; this.shownPrompt = html; this.el.prompt.innerHTML = html; this.el.prompt.classList.toggle('show', !!html); }
  flash() { const f = this.el.flash; f.classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('on'))); }
  log(text) { this.feed.push(text); if (this.feed.length > 20) this.feed.shift(); }
}
