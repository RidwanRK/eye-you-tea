// The mini-games on this computer. The glass bridge over the plaza is run by the game server (server/games.js), which
// tells everyone what happens as { t: 'game', ... } events; this shows them: the glass, the boards, the pink circles,
// the line at the top of the screen, the announcer's captions, sounds, and contestant numbers by name tags. The sports
// games (src/games/sports.js) run here alone; the server only passes on what happens in them to those watching.
//
// Walk into the pink circle at the booth and press E (or click) to register; X twice, anywhere, leaves the line (never E
// or a click, which people press again when a slow network has not answered yet). Then go where you like: a few seconds
// before your match is called you are told, and at the call you are taken up to the bridge's start deck from wherever you
// are (off the motorbike, out of a sports game, out of the pause menu; with the tab in the background, its title says so).
// What I asked for is asked again until the server answers, and my place is kept if the connection drops.
// Each thing is said once, in one place: the status box says how I stand (registered, when I play, the time left), the
// prompt at the bottom what I can press here, the big captions only what just happened to me (called, out, safe).
// The feel is a tense game show, made of original parts: numbered contestants, a cold announcer, a buzzer, a drone and a
// heartbeat.
import { GlassView, clock } from './views.js';
import { GlassMode, tumble } from './glass-mode.js';
import { Sports } from './sports.js';
import { Sfx } from './sfx.js';
import { Circles, SPOTS } from './circles.js';
import { clamp } from '../../shared/math.js';
import { copyState, dismount, leaveBike } from '../../shared/sim.js';
import { LINE, inCircle } from '../../shared/games/plaza.js';
import * as G from '../../shared/games/glass.js';
import { wallet } from '../coins.js';
import { tossArm } from '../carry.js';

const NAME = 'The glass bridge';
const WHY = { left: 'Left the game', time: 'Out of time', fell: 'The glass broke', missed: 'Not here at the start' };
const ASK_EVERY = 1000, ASK_FOR = 10000; // ms between askings, and how long before giving up
const num = n => String(n).padStart(3, '0');
const nth = n => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const timer = ms => `<span class="t">${clock(ms)}</span>`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export class Games {
  // g: { scene, camera, net, player, others, hud, audio, audioEnv, toast, $, col, character, setMode, freeRoam, getMode, useSun, wake }
  constructor(g) {
    this.g = g; this.sfx = new Sfx(g.audio); this.feed = [];
    this.line = { q: [], call: 0, max: G.MAX, min: LINE.min, round: 0, m: null }; // the line, and the match (m) if one is on
    this.glass = new GlassView(g.col, g.useSun); this.circles = new Circles(g.col);
    g.scene.add(this.glass.group, this.circles.group);
    g.hud.markers = SPOTS; g.hud.live = new Set();
    const caption = (t, sub, ms, tone) => this.caption(t, sub, ms, tone), prompt = h => this.prompt(h);
    this.sports = new Sports({ ...g, sfx: this.sfx, caption, prompt });
    this.glassMode = new GlassMode({ player: g.player, hud: g.hud, audio: g.audio, audioEnv: g.audioEnv, view: this.glass, sfx: this.sfx, started: () => this.started(), prompt, fell: () => this.toFreeRoam(),
      stones: () => wallet.stones, toss: (row, side) => { g.net.sayWhere(); g.net.game({ g: 'glass', stone: 1, row, side }); } });
    this.falls = new Map(); // id -> how someone else is falling off the bridge
    this.arms = new Map(); // id -> how long ago they threw a stone
    g.net.onGame = m => { try { this.on(m); } catch (e) { console.warn('mini-game event not understood', m, e); } };
    g.net.keep = () => this.queued() || this.playing();
    g.others.badge = id => this.badge(id);
    const $ = g.$; this.el = { box: $('gameBox'), line: $('gameLine'), feed: $('gameFeed'), cap: $('caption'), flash: $('flash'), prompt: $('gamePrompt') };
    this.el.prompt.addEventListener('click', e => { if (e.target.closest('[data-act]')) this.act(); }); // when the mouse is not captured
    this.capUntil = 0; this.shownPrompt = null; this.lastBoard = 0; this.warned = 0;
    this.asked = null;    // what I asked of the server and have no answer to yet: { join, at (last asked), since }
    this.leaveAt = 0;     // when X was first pressed
    this.wasIn = false;   // registered or playing, as last heard (to notice if a place was lost)
    this.title = '';
    this.helpUntil = 0;   // until when the status box explains what being registered means
    setInterval(() => { if (document.hidden) { this.headsUp(this.now()); this.ask(); } }, 1000); // no frames are drawn then
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.untitle(); });
  }
  get me() { return this.g.net.id; }
  now() { return this.g.net.serverNow(); }
  /** my entry in the match, or null */
  mine() { return this.line.m?.list.get(this.me) || null; }
  /** whether I am still playing the match */
  playing() { return this.mine()?.st === 'in' && this.line.m.phase !== 'results'; }
  queued() { return this.line.q.includes(this.me); }
  started() { const m = this.line.m; return !!m && (m.phase === 'play' || (m.phase === 'ready' && this.now() >= m.go)); }
  near() { const P = this.g.player; return Math.hypot(P.x - LINE.area.x, P.y - LINE.area.y) < LINE.area.r + 25; }
  // whether to make a fuss (sound, caption): near the plaza, or in the match
  audience() { return this.near() || !!this.mine(); }
  badge(id) { const e = this.line.m?.list.get(id); return e ? { text: `#${num(e.n)}`, out: e.st === 'out' } : this.sports.badge(id); }

  // ---------------------------------------------------------------- what the server says
  on(m) {
    if (m.g === 'sport') return this.sports.on(m); // first: these come from other players, and must never pass for the server's own
    if (m.g !== 'glass') return;
    if (m.ev === 'warp') return this.warp(m);
    const L = this.line;
    switch (m.ev) {
      case 'no':
        if (m.why === 'already') { this.asked = null; return; } // an answer to asking twice
        // the server had me a step or two behind, outside the circle or on the motorbike: ask() asks again, now it knows
        if ((m.why === 'far' && this.inCircle() || m.why === 'ride' && !this.g.player.riding) && this.asked) return;
        this.asked = null;
        return this.g.toast({
          far: 'Stand inside the pink circle, on foot, to register for the glass bridge.', ride: 'You have to be on foot to register.',
          playing: 'You are still in this match.',
        }[m.why] || 'Not now.', 4000);
      case 'drop':
        if (m.why === 'self') { this.asked = null; this.wasIn = false; this.g.toast('You left the line for the glass bridge.', 3000); }
        if (m.why === 'missed') {
          this.wasIn = !!m.kept;
          this.g.toast(m.kept ? 'You did not reach the bridge in time. You are first in line for the next match.' : 'You missed your match twice, so you are out of the line. Register again when you are ready.', 9000);
        }
        return;
      case 'nostone': {
        this.glassMode.tossed = -Infinity;
        const why = { none: 'You have no stone to throw.', bank: 'The game server could not take your stone just now. Please try again.' }[m.why]; if (why) this.g.toast(why, 3000);
        return;
      }
      case 'state': {
        this.setLine(m); L.m = m.match ? this.match(m.match) : null; this.feed = [];
        this.glass.reset(); for (const [row, side, st] of m.match?.panels || []) { this.glass.set(row, side, st, false); this.glassMode.verdict(row, side, st); }
        const was = this.wasIn; this.wasIn = this.queued() || this.playing();
        if (was && this.queued()) this.g.toast('Connected again. Your place in line was kept.', 5000);
        else if (was && !this.wasIn) this.g.toast('You were away too long for your place on the glass bridge to be kept. Register again at the pink circle.', 8000);
        return;
      }
      case 'queue': {
        const was = L.q.indexOf(this.me); this.setLine(m); const at = L.q.indexOf(this.me);
        if (at >= 0) this.wasIn = true;
        if (was < 0 && at >= 0 && this.asked?.join) {
          this.asked = null;
          this.sfx.chime(); this.explain(); // the status box says the rest
        }
        return;
      }
      case 'start': {
        L.m = this.match({ phase: 'ready', round: m.round, go: m.go, ends: m.ends, until: m.go, list: m.list }); this.feed = [];
        this.glass.reset();
        const me = this.mine();
        if (me) {
          this.wasIn = true;
          this.sfx.chime(); this.sfx.droneOn();
          this.caption(`Contestant ${num(me.n)}`, '', 3000); // the status box says the rules
        } else if (this.audience()) this.sfx.chime();
        return;
      }
    }
    const c = L.m; if (!c) return;
    switch (m.ev) {
      case 'out': {
        const e = c.list.get(m.id); if (!e) break; e.st = 'out'; if (m.id === this.me) this.wasIn = false;
        if (m.id !== this.me) this.log(`#${num(e.n)} is out`);
        if (m.id === this.me) { this.flash(); this.sfx.buzzer(); this.sfx.droneOff(); this.caption('Eliminated', WHY[m.why] || '', 3500, 'red'); }
        else if (this.audience()) this.sfx.buzzer(0.04);
        break;
      }
      case 'done': {
        const e = c.list.get(m.id); if (!e) break; e.st = 'done'; e.place = m.place; if (m.id === this.me) this.wasIn = false;
        if (m.id !== this.me) this.log(`#${num(e.n)} made it across`);
        if (m.id === this.me) { this.sfx.ding(); this.sfx.droneOff(); this.caption('You made it', `${nth(m.place)} across`, 3500, 'green'); }
        break;
      }
      case 'stone': {
        const e = c.list.get(m.id); if (m.id === this.me) this.glassMode.tossed = -Infinity; else if (e) this.log(`#${num(e.n)} threw a stone`);
        this.arms.set(m.id, 0); if (this.audience()) this.sfx.swish();
        this.glass.toss({ x: m.x, y: m.y, h: m.h }, m.row, m.side, holds => { if (holds && this.audience()) this.sfx.ding(); }); // glass that breaks says so itself
        break;
      }
      case 'safe': case 'break':
        this.glass.set(m.row, m.side, m.ev === 'safe' ? 'safe' : 'broken');
        this.glassMode.verdict(m.row, m.side, m.ev === 'safe' ? 'safe' : 'broken');
        if (m.ev === 'break' && this.audience()) this.sfx.shatter(this.mine() ? 0.35 : 0.15);
        break;
      case 'shatter': this.glass.shatterAll(); this.glassMode.shatter(); if (this.audience()) this.sfx.shatter(0.4); break;
      case 'end': {
        c.phase = 'results'; c.until = m.until;
        for (const e of m.list || []) { const k = c.list.get(e.id); if (k) Object.assign(k, { st: e.st, place: e.place }); }
        this.feed = []; if (this.mine()) this.sfx.droneOff(); // how many made it is in the status box
        break;
      }
    }
  }
  setLine(m) { const L = this.line; L.q = Array.isArray(m.q) ? m.q : []; L.call = m.call || 0; L.max = m.max || L.max; L.min = m.min || L.min; L.round = m.round || 0; L.pace = m.pace || 0; }
  match(m) {
    const c = { phase: m.phase, round: m.round || 0, go: m.go || 0, ends: m.ends || 0, until: m.until || 0, list: new Map() };
    for (const e of m.list || []) c.list.set(e.id, { n: e.n, st: e.st, place: e.place });
    return c;
  }
  // where I am in the line, in a few words: position i (from 0)
  myTurn(i, now) {
    const L = this.line, ahead = Math.floor(i / L.max), on = L.m && L.m.phase !== 'results';
    if (ahead > 0) { const min = Math.max(1, Math.round((ahead + (on ? 0.5 : 0)) * L.pace / 60000)); return `${nth(i + 1)} in line${L.pace ? `, about ${min} min` : ''}`; }
    if (on) return 'you play in the next match';
    if (L.call) return `you play in${timer(L.call - now)}`;
    return L.q.length < L.min ? `waiting for ${plural(L.min - L.q.length, 'more player')}` : 'you play next';
  }
  // the server moves me: up to the bridge (from wherever I am when my match is called), or back down to the plaza
  warp(m) {
    if (![m.x, m.y, m.h].every(Number.isFinite)) return;
    const P = this.g.player, s = P.sim, up = m.h > 2;
    if (up && this.g.getMode() === this.glassMode && this.glassMode.up()) { this.g.net.sayWhere(); return; } // told again, but there already
    if (up) leaveBike(s, G.BIKE, this.g.col); else dismount(s); // what I rode last waits in front of the cafeteria for when I come down
    if (this.g.getMode() !== this.g.freeRoam && this.g.getMode() !== this.glassMode) this.g.setMode(this.g.freeRoam); // out of a sports game
    Object.assign(s, { climb: null, x: m.x, y: m.y, h: m.h, vx: 0, vy: 0, vz: 0, heading: m.a ?? s.heading, speed: 0 });
    P.prev = copyState(s); P.acc = 0; P.yaw = s.heading + Math.PI;
    if (up) {
      if (this.g.getMode() === this.glassMode) this.glassMode.enter(); else this.g.setMode(this.glassMode);
      if (Number.isInteger(m.row)) this.glassMode.standOn(m.row, m.side);
      this.g.wake(); // out of the pause menu
      this.retitle('▶ Your match is starting!');
    } else if (this.g.getMode() === this.glassMode) this.toFreeRoam();
    P.show(0); this.g.net.sayWhere(); // at once, even paused or in the background, when no frames would do it
  }
  // the tab's title, while it is in the background
  retitle(text) { if (!document.hidden) return; this.title ||= document.title; document.title = text; }
  untitle() { if (this.title) { document.title = this.title; this.title = ''; } if (this.playing()) this.g.wake(); }
  toFreeRoam() { this.g.player.mask = 0; this.g.setMode(this.g.freeRoam); }

  // ---------------------------------------------------------------- registering: E or a click in the pink circle
  // whether I stand in the circle, on foot (judged from the position sent to the server, as the server will judge it,
  // not the one drawn)
  inCircle() { const s = this.g.player.sim; return inCircle(G.BOOTH, s.x, s.y) && s.h < 1.5; }
  act() {
    if (!this.inCircle() || this.g.player.riding || this.g.getMode() !== this.g.freeRoam) return false;
    if (!this.g.net.canChat) { this.g.toast('The glass bridge needs the game server, which cannot be reached just now.', 4000); return true; }
    if (this.playing()) return true;
    if (this.queued()) { this.explain(); return true; }
    if (!this.asked?.join) { const t = performance.now(); this.asked = { join: true, since: t, at: -Infinity }; this.ask(); }
    return true;
  }
  // draw the eye to the status box, and have it say for a while what being registered means
  explain() {
    this.helpUntil = performance.now() + 10000;
    const b = this.el.box; b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump');
  }
  // Ask the server to put me in line, or take me out of it, until it has: an answer can be lost with the connection.
  ask() {
    const a = this.asked, t = performance.now(); if (!a) return;
    if (this.queued() === a.join || a.join && this.playing()) { this.asked = null; return; }
    if (t - a.since > ASK_FOR) { this.asked = null; this.g.toast('The game server is not answering. Please try again in a moment.', 5000); return; }
    if (t - a.at < ASK_EVERY || !this.g.net.canChat) return;
    a.at = t; if (a.join) this.g.net.sayWhere(); // so that it judges me where I stand
    this.g.net.game(a.join ? { g: 'glass', join: 1 } : { g: 'glass', leave: 1 });
  }
  // X: out of the line, from anywhere; twice, so that it is never by accident
  leaveKey() {
    if (!this.queued()) return false;
    const t = performance.now();
    if (t - this.leaveAt > 3000) { this.leaveAt = t; this.g.toast('Press X again to leave the line.', 3000); return true; }
    this.leaveAt = 0; this.asked = { join: false, since: t, at: -Infinity }; this.ask(); return true;
  }
  // where people crowd together, they do not push each other about: the pink circle, and the bridge's start deck
  packed() { const s = this.g.player.sim; return this.g.getMode() === this.glassMode || inCircle({ ...G.BOOTH, r: G.BOOTH.r + 2 }, s.x, s.y); }
  click() { return this.act(); } // a left click while the mouse is captured (src/main.js)

  // ---------------------------------------------------------------- keys: true when used
  // the modes in which others' games can be watched, and T changes whose
  canWatch(mode) { return [this.g.freeRoam, this.g.sitting, this.g.petting, this.g.pillion].includes(mode); }
  key(e) {
    const mode = this.g.getMode();
    if (mode === this.glassMode) return this.glassMode.key(e);
    if (this.canWatch(mode) && this.sports.watchKey(e)) return true;
    if (mode === this.g.pillion || mode === this.g.sitting || mode === this.g.petting || mode === this.g.shop) return e.code === 'KeyX' && !e.repeat && this.leaveKey();
    if (mode !== this.g.freeRoam) return false; // a sports game has the keys
    if (e.code === 'KeyX' && !e.repeat && this.leaveKey()) return true;
    if (e.code === 'KeyE' && !e.repeat && this.inCircle()) return this.act();
    return this.sports.key(e);
  }

  // ---------------------------------------------------------------- every frame
  update(dt, real) {
    this.glass.update(dt); this.throwers(dt); this.fallers(dt); this.sports.update(dt, real);
    const now = this.now(), L = this.line;
    if (L.m && L.m.phase === 'ready' && now >= L.m.go) { L.m.phase = 'play'; L.m.until = L.m.ends; } // no event says so
    if (L.m && L.m.phase === 'results' && now > L.m.until + 1000) L.m = null;
    const live = new Set(L.q.length || L.m ? ['glass'] : []);
    this.circles.update(dt, live, this.sports.playing()?.key); this.g.hud.live = live;
    this.ask(); this.status(now); this.headsUp(now);
    if (performance.now() - this.lastBoard > 250) { this.lastBoard = performance.now(); this.boards(now); }
    const mode = this.g.getMode();
    if (this.canWatch(mode)) {
      const here = mode === this.g.freeRoam ? this.circlePrompt() || this.sports.prompt() : '';
      this.prompt(here || this.sports.watchPrompt());
    } else if (mode === this.g.shop) this.prompt('');
    if (this.capUntil && performance.now() > this.capUntil) { this.capUntil = 0; this.el.cap.classList.remove('show'); }
  }
  // the arms of those who have just thrown a stone, once everyone has been posed
  throwers(dt) {
    for (const [id, t] of this.arms) {
      const A = id === this.me ? this.g.player.char : this.g.others.shown.get(id)?.c;
      if (A && !tossArm(A, t) || t > 2) this.arms.delete(id); else this.arms.set(id, t + dt);
    }
  }
  // Everyone else who comes off the bridge, for whatever reason: they are over the plaza, and lower than any of the glass.
  // Someone put back down on the ground is never seen part of the way.
  fallers(dt) {
    const { others, col, player: P } = this.g;
    for (const [id, o] of others.shown) {
      if (this.falls.has(id) || o.riding || o.h > G.START.h - 0.15 || o.h < G.START.h - 5 || !G.inZone(o.x, o.y) || o.p.s.h > o.h + 0.02) continue;
      this.falls.set(id, { o, T: tumble(o.c, col, Math.sin(o.a) * o.v, -Math.cos(o.a) * o.v, this.sfx, clamp(1 - Math.hypot(o.x - P.x, o.y - P.y) / 60, 0, 1)) });
    }
    for (const [id, f] of this.falls) {
      const { o, T } = f, h = T.hips();
      if (others.shown.get(id) !== o || o.riding || Math.hypot(h.x - o.x, h.z + o.y) > 6) { this.falls.delete(id); continue; } // gone, or taken elsewhere
      o.fresh = true; if (T.down) o.tall = T.up < 1 ? 1 : 1.6; // their limbs every frame; their name nearer the ground
      if (!T.update(dt, o.a, T.down && o.v > 0.5)) this.falls.delete(id);
    }
  }
  // standing in the pink circle: what E (or a click) will do there
  circlePrompt() {
    if (!this.inCircle()) return '';
    const L = this.line, at = L.q.indexOf(this.me);
    const btn = text => `<button type="button" data-act>${text}</button>`;
    if (this.g.player.riding) return `Get off the ${this.g.player.sim.bike.kind === 'cycle' ? 'bicycle' : 'motorbike'} to register`;
    if (this.asked?.join) return 'Registering…';
    if (this.g.net.via === 'server' && !this.g.net.canChat) return 'Connecting to the game server…';
    if (!this.g.net.canChat) return 'The glass bridge needs the game server, which cannot be reached just now';
    if (at >= 0 || this.playing()) return ''; // the status box says it
    return btn(`<kbd>E</kbd>Play the glass bridge${L.q.length ? ` · ${L.q.length} waiting` : ''}`);
  }
  // in the next match, which is about to be called: a warning before I am taken to the bridge, wherever I am
  headsUp(now) {
    const L = this.line, at = L.q.indexOf(this.me);
    if (at < 0 || at >= L.max || !L.call || Math.abs(L.call - this.warned) < 3000 || L.call - now > LINE.warn || L.call - now < 1000) return;
    if (L.m && L.m.phase !== 'results') return; // a match is still on: the call waits for it
    this.warned = L.call; this.sfx.chime(); this.retitle('⏳ Your match is about to start');
    this.caption('Get ready', 'You are about to be taken to the glass bridge', 3500);
  }

  // the box at the top of the screen, while I am in the line or the match, or near the plaza with something going on
  status(now) {
    const L = this.line, show = this.queued() || !!this.mine() || (this.near() && (L.q.length > 0 || !!L.m));
    this.el.box.classList.toggle('hidden', !show); if (!show) return;
    const html = this.lineText(now);
    if (this.el.line.innerHTML !== html) this.el.line.innerHTML = html;
    const last = this.feed.at(-1), feed = last && performance.now() - last.at < 4000 ? last.text : '';
    if (this.el.feed.textContent !== feed) this.el.feed.textContent = feed;
  }
  // One short line about what matters to me now, and under it (when it helps) what to do about it.
  lineText(now) {
    const L = this.line, c = L.m, at = L.q.indexOf(this.me), mine = !!this.mine();
    const box = (main, sub = '') => main + (sub ? `<small>${sub}</small>` : '');
    if (!this.g.net.canChat) return box('Reconnecting…', at >= 0 || this.playing() ? 'Your place is kept' : '');
    if (at >= 0) {
      const help = performance.now() < this.helpUntil || this.inCircle();
      return box(`<span class="me">Registered</span> · ${this.myTurn(at, now)}`, help ? 'Go anywhere, you will be taken to the bridge · <kbd>X</kbd>twice to leave the line' : '');
    }
    const title = mine ? '' : `${NAME} · `, count = st => [...c.list.values()].filter(e => e.st === st).length;
    if (c && c.phase === 'ready') return box(`${title}starts in${timer(c.go - now)}`, mine ? 'In each row one panel holds and one breaks. Green panels are safe.' : '');
    if (c && c.phase === 'play') return box(`${title}${timer(c.ends - now)}${count('in')} of ${c.list.size} left`);
    if (c) return box(`${title}${count('done')} of ${c.list.size} made it`);
    return box(`${title}${L.call ? `starts in${timer(L.call - now)}` : `${plural(L.q.length, 'player')} waiting`}`, 'Join at the pink circle');
  }
  boards(now) {
    const red = '#ff3b3b', pink = '#ff6f9c', white = '#f4f0ea', green = '#3be38d', dim = '#5a1010';
    const L = this.line, d = L.m;
    const tally = () => { const all = [...d.list.values()]; return `${all.filter(e => e.st !== 'out').length}/${all.length}`; };
    const lineText = L.call ? [`NEXT MATCH ${clock(L.call - now)}`, green] : L.q.length ? [`${L.q.length} WAITING`, white] : ['REGISTER HERE', green];
    if (d && d.phase !== 'results') this.glass.board.draw([[clock((d.phase === 'ready' ? d.go : d.ends) - now), red, 0.42], [d.phase === 'play' ? 'CROSS' : 'GET READY', white, 0.15], [`ALIVE ${tally()}`, pink, 0.14]]);
    else if (d) this.glass.board.draw([['DONE', red, 0.32], [`${[...d.list.values()].filter(e => e.st === 'done').length}/${d.list.size} MADE IT`, green, 0.16]]);
    else this.glass.board.draw([[L.call ? clock(L.call - now) : '--:--', L.call ? red : dim, 0.42], ['GLASS BRIDGE', white, 0.15]]);
    this.glass.booth.draw([['GLASS BRIDGE', pink, 0.2], lineText.concat(0.15), ...(d && d.phase !== 'results' ? [['MATCH ON', white, 0.14]] : [])]);
  }

  // ---------------------------------------------------------------- the announcer
  caption(text, sub = '', ms = 2500, tone = '') {
    const el = this.el.cap; el.className = `show ${tone}`;
    el.textContent = text; if (sub) { const s = document.createElement('small'); s.textContent = sub; el.appendChild(s); }
    this.capUntil = performance.now() + ms;
  }
  prompt(html) { if (html === this.shownPrompt) return; this.shownPrompt = html; this.el.prompt.innerHTML = html; this.el.prompt.classList.toggle('show', !!html); }
  flash() { const f = this.el.flash; f.classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('on'))); }
  log(text) { this.feed.push({ text, at: performance.now() }); if (this.feed.length > 20) this.feed.shift(); }
}
