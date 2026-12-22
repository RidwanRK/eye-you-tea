// Racing, on top of exploring (Phase 4 of docs/ROADMAP.md). A player is always in one of these:
//   none       exploring, as everyone does; start arches on campus say what is going on at each track
//   lobby      still exploring, with a banner: who is in the race, R to be ready, Q to leave
//   waiting    a race is on that started without you: you are in the next one
//   countdown  on the start grid, the race server moving you from now on (player.js startRace)
//   racing     riding: place, lap, time, the next gate, wrong way
//   done       finished: exploring again while the others finish
//   results    the order and times, and the track's best, until the lobby opens again
// Two links while in a race: the campus (net.js) and the race (net-race.js). Other riders in my race are drawn from
// the race server's word (fresher, and the one that counts), and their copies on the campus feed are left out. While
// racing, everyone else (explorers, and riders in other races) is drawn faded and left off the minimap: they pass
// through you and you through them.
import { RaceLink } from './net-race.js';
import { Arches } from './arches.js';
import { TRACKS, trackById } from '../shared/tracks.js';
import { nearestOnPath, wrongWay } from '../shared/race.js';
import { TICK } from '../shared/sim.js';
import { angleTo } from '../shared/math.js';
import { settings, saveSettings } from './settings.js';

const STEP_MS = TICK * 1000, DRAW_BEHIND = 100, ARCH_REACH = 10, BOARD_REACH = 60, POLL = 10000;
const ordinal = n => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
export const clockText = ms => { const s = Math.max(0, ms) / 1000, m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`; };

export class Racing {
  // g: { scene, player, net, others, toast, $, setMode, freeRoam, raceMode }
  constructor(g) {
    this.g = g; this.arches = new Arches(g.scene, TRACKS);
    this.phase = 'none'; this.link = null; this.track = null; this.lobby = null; this.me = null; this.standing = null;
    this.riders = new Map(); // id in the race -> drawn rider (same shape as net.js peers)
    this.view = new Map(); // everyone to draw: what others.js and the minimap are given
    this.polled = 0; this.status = null; this.best = new Map(); this.bestAt = 0; this.wrongI = -1; this.goShown = 0;
    if (!/^[a-z0-9]{16}$/.test(settings.device || '')) { settings.device = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join(''); saveSettings(); }
  }
  get inSession() { return !!this.link; }
  get racing() { return this.phase === 'countdown' || this.phase === 'racing'; } // moved by the race server
  get $() { return this.g.$; }

  // ---------------------------------------------------------------- joining and leaving
  join(track) {
    const { net, toast } = this.g;
    if (!net.canChat) { toast('Racing needs the game server, which is not reachable now', 4000); return; }
    if (this.link) { if (this.track.id === track.id) return; this.leave(true); }
    this.track = track; this.phase = 'lobby'; this.lobby = null; this.me = null; this.wantReady = false;
    this.link = new RaceLink(track, () => ({ name: settings.name, shirt: settings.shirt, device: settings.device, channel: net.channel }), {
      lobby: m => this.onLobby(m), standings: m => this.onStandings(m), results: m => this.onResults(m), snapshot: r => this.onSnapshot(r),
      notice: text => toast(text, 6000), closed: why => { if (this.link) { this.leave(true); toast(`Left the race: ${why}`, 5000); } },
    });
    this.arches.showGates(track.id); this.arches.nextGate(track.id, 1);
    toast(`${track.name}: R when you are ready, Q to leave`, 4000);
    this.board(track, true);
  }
  // to the busiest lobby with a seat, or the first track
  async quickJoin() {
    let pick = TRACKS[0];
    try {
      const list = await (await fetch('races', { cache: 'no-store' })).json();
      const open = list.map(t => ({ t: trackById(t.id), r: t.races.find(r => r.riders < r.seats) })).filter(o => o.t && o.r);
      open.sort((a, b) => (b.r.state === 'lobby') - (a.r.state === 'lobby') || b.r.riders - a.r.riders);
      if (open[0]) pick = open[0].t;
    } catch (e) { /* no server: join() says so */ }
    this.join(pick);
  }
  leave(quiet) {
    const { player, setMode, freeRoam, toast } = this.g;
    const link = this.link; this.link = null; link?.close();
    if (player.race) player.stopRace();
    if (this.phase === 'countdown' || this.phase === 'racing') setMode(freeRoam);
    this.phase = 'none'; this.riders.clear(); this.lobby = null; this.me = null; this.standing = null;
    this.arches.showGates(null); this.show('raceBox', false); this.show('countdown', false); this.show('wrongWay', false); this.show('gateArrow', false);
    if (!quiet) toast('You left the race', 2500);
  }

  // Keys while playing. True when the key was for racing.
  key(e) {
    if (e.repeat) return false;
    const near = !this.link && this.nearArch();
    if (e.code === 'KeyF' && near) { this.join(near); return true; }
    if (!this.link) return false;
    if (e.code === 'KeyR' && this.racing) { this.g.player.respawn(); return true; } // back to the last gate
    if (e.code === 'KeyR' && this.phase === 'lobby') {
      if (!this.me) this.wantReady = true; // pressed before the lobby has answered: ready as soon as it does
      else if (this.lobby.state === 'lobby') this.link.ready(!this.me.ready);
      return true;
    }
    if (e.code === 'KeyQ' && !this.racing) { this.leave(); return true; }
    return false;
  }
  nearArch() { const p = this.g.player; return this.arches.near(p.x, p.y, ARCH_REACH); }

  // ---------------------------------------------------------------- what the race server says
  onLobby(m) {
    this.lobby = m;
    const me = m.riders.find(r => r.id === this.link.id); this.me = me || null;
    if (me && this.wantReady) { this.wantReady = false; if (m.state === 'lobby' && !me.ready) this.link.ready(true); }
    if (m.state === 'countdown' && me?.racing && this.phase !== 'countdown') this.toGrid(m, me);
    else if (m.state === 'racing' && this.phase === 'countdown') this.phase = 'racing';
    else if (m.state === 'lobby' && ['countdown', 'racing', 'done', 'results', 'waiting'].includes(this.phase)) this.backToLobby();
    else if ((m.state === 'countdown' || m.state === 'racing') && !me?.racing && this.phase === 'lobby') this.phase = 'waiting';
  }
  toGrid(m, me) {
    const { player, setMode, raceMode } = this.g;
    this.phase = 'countdown'; this.riders.clear(); this.standing = null; this.goShown = 0;
    player.startRace(this.link, this.track, me.slot, m.go);
    setMode(raceMode);
    this.arches.nextGate(this.track.id, 1);
  }
  backToLobby() {
    const { player, setMode, freeRoam } = this.g;
    if (player.race) { player.stopRace(); setMode(freeRoam); }
    this.phase = 'lobby'; this.riders.clear(); this.standing = null;
    this.show('countdown', false); this.show('wrongWay', false); this.show('gateArrow', false);
  }
  onStandings(m) {
    if (!this.link) return;
    this.standing = m;
    const mine = m.list.find(r => r.id === this.link.id); if (!mine) return;
    const { player } = this.g;
    if (player.race) player.race.lastGate = mine.last;
    this.arches.nextGate(this.track.id, mine.done ? -1 : mine.next); // the start line has the arch: no poles for it
    if (mine.done && this.racing) this.finished(mine, m.list.length);
  }
  finished(mine, n) {
    const { player, setMode, freeRoam, toast } = this.g;
    player.stopRace(); setMode(freeRoam); this.phase = 'done';
    this.arches.nextGate(this.track.id, -1);
    this.show('wrongWay', false); this.show('gateArrow', false);
    toast(n > 1 ? `Finished ${ordinal(mine.place)} in ${clockText(mine.time)}` : `Finished in ${clockText(mine.time)}`, 5000);
  }
  onResults(m) {
    if (!this.link) return;
    if (this.racing) { this.g.player.stopRace(); this.g.setMode(this.g.freeRoam); }
    this.phase = 'results'; this.results = m;
    this.board(this.track, true).then(() => this.showResults());
    this.showResults();
  }
  onSnapshot(r) {
    if (!this.link || !this.racing) return;
    const now = performance.now();
    for (const b of r.riders) {
      if (b.id === this.link.id) { if (!b.done) this.g.player.reconcile(b, r.ack); continue; }
      let p = this.riders.get(b.id);
      if (!p) {
        const who = this.lobby?.riders.find(x => x.id === b.id);
        p = { id: `r${b.id}`, chatId: who?.channel?.id, play: true, name: who?.name || 'Rider', shirt: who?.shirt ?? 0, buf: [], s: null, at: now, smooth: true, ghost: false, done: false };
        this.riders.set(b.id, p);
      }
      p.done = b.done; p.buf.push({ step: r.step, b }); if (p.buf.length > 10) p.buf.shift();
    }
  }

  // ---------------------------------------------------------------- every frame
  update(dt) {
    this.drawRiders();
    this.prompt();
    this.hud();
    this.poll();
  }
  // Other riders where they were DRAW_BEHIND ms ago on the server's clock, between two snapshots.
  drawRiders() {
    if (!this.racing || !this.link) return;
    const t = (this.link.serverNow() - DRAW_BEHIND - this.lobby.go) / STEP_MS, now = performance.now();
    for (const p of this.riders.values()) {
      const B = p.buf; if (!B.length) continue;
      let i = B.length - 1; while (i > 0 && B[i - 1].step > t) i--;
      const b1 = B[i], b0 = B[Math.max(0, i - 1)], k = b1.step > b0.step ? Math.min(1, Math.max(0, (t - b0.step) / (b1.step - b0.step))) : 1;
      const a = b0.b, c = b1.b, l = (u, v) => u + (v - u) * k;
      p.s = { x: l(a.x, c.x), y: l(a.y, c.y), h: 0, a: a.heading + angleTo(a.heading, c.heading) * k, v: Math.abs(l(a.v, c.v)), ride: true, race: true, steer: l(a.steer, c.steer), lean: l(a.lean, c.lean), thr: l(a.throttle, c.throttle), foot: l(a.footDown, c.footDown), shirt: p.shirt };
      p.at = now;
    }
  }
  // Everyone to draw: the campus feed less my race's riders (drawn from the race feed instead), faded while I race.
  peers(netPeers) {
    const out = this.view; out.clear();
    const mine = this.g.net.channel?.name, racingNow = this.racing;
    const hide = new Set();
    if (racingNow && this.lobby) for (const r of this.lobby.riders) if (r.racing && r.channel?.name === mine && !this.riders.get(r.id)?.done) hide.add(r.channel.id);
    for (const [id, p] of netPeers) { if (hide.has(id)) continue; p.ghost = racingNow; out.set(id, p); }
    if (racingNow) for (const p of this.riders.values()) if (p.s && !p.done) out.set(p.id, p);
    return out;
  }
  prompt() {
    const near = !this.link && this.g.player && this.nearArch();
    const el = this.$('racePrompt'), text = near ? `Join the ${near.name} race` : '';
    if (el.dataset.text !== text) { el.dataset.text = text; el.lastChild.textContent = text; }
    el.classList.toggle('show', !!near);
  }
  hud() {
    const box = this.$('raceBox'), now = this.link?.serverNow() ?? 0;
    if (!this.link) return;
    const L = this.lobby, lines = [];
    if (this.phase === 'lobby' || this.phase === 'waiting') {
      const named = L?.riders || [], ready = named.filter(r => r.ready).length;
      lines.push(`<b>${esc(this.track.name)}</b> · ${this.track.laps} laps`);
      if (this.phase === 'waiting') lines.push('A race is on: you are in the next one · Q leave');
      else {
        lines.push(`${named.length} here, ${ready} ready${L?.startsAt ? ` · starts in ${Math.max(0, Math.ceil((L.startsAt - now) / 1000))} s` : named.length > 1 ? ' · starts when all are ready' : ''}`);
        lines.push(`<kbd>R</kbd> ${this.me?.ready ? 'not ready' : 'ready'} · <kbd>Q</kbd> leave · ride to the start arch while you wait`);
      }
    } else if (this.phase === 'countdown' || this.phase === 'racing') {
      const mine = this.standing?.list.find(r => r.id === this.link.id), n = this.standing?.list.length || L?.riders.filter(r => r.racing).length || 1;
      const t = now - L.go, lap = Math.min(this.track.laps, (mine?.lap ?? 0) + 1);
      lines.push(`<span class="big">${n > 1 ? `${ordinal(mine?.place ?? 1)}<small>/${n}</small>` : 'Time trial'}</span><span class="big">Lap ${lap}<small>/${this.track.laps}</small></span><span class="big">${clockText(Math.max(0, t))}</span>`);
      const laps = mine?.laps || [];
      lines.push(`${laps.length ? `Last lap ${clockText(laps.at(-1))} · best ${clockText(Math.min(...laps))}` : 'Through every gate in order'} · <kbd>R</kbd> back to the last gate`);
      this.countdown(now);
      this.guide();
    } else if (this.phase === 'done') {
      lines.push(`<b>Finished</b> · waiting for the others`);
    } else if (this.phase === 'results') lines.push(`<b>${esc(this.track.name)}</b> · results`);
    const html = lines.map(l => `<div>${l}</div>`).join('');
    if (box.dataset.html !== html) { box.dataset.html = html; box.innerHTML = html; }
    this.show('raceBox', true);
  }
  countdown(now) {
    const left = this.lobby.go - now, el = this.$('countdown');
    const text = left > 0 ? String(Math.ceil(left / 1000)) : left > -900 ? 'GO!' : '';
    if (el.textContent !== text) el.textContent = text;
    this.show('countdown', !!text);
  }
  // The arrow to the next gate, at the top of the screen, and the wrong-way warning.
  guide() {
    const { player } = this.g, mine = this.standing?.list.find(r => r.id === this.link.id), t = this.track;
    const g = t.gates[mine ? mine.next : 0], arrow = this.$('gateArrow');
    if (g) {
      const fx = -Math.sin(player.yaw), fy = Math.cos(player.yaw), dx = g.x - player.x, dy = g.y - player.y;
      const rel = Math.atan2(fx * dy - fy * dx, fx * dx + fy * dy);
      arrow.style.transform = `translateX(-50%) rotate(${(-rel * 180) / Math.PI}deg)`;
      this.show('gateArrow', this.phase === 'racing');
    }
    this.wrongI = nearestOnPath(t, player.x, player.y, this.wrongI);
    this.show('wrongWay', this.phase === 'racing' && player.speed > 2 && wrongWay(t, this.wrongI, player.heading));
  }
  showResults() {
    const m = this.results, el = this.$('results'); if (!m || this.phase !== 'results') return;
    const best = this.best.get(this.track.id);
    el.innerHTML = `<h3>${esc(this.track.name)}: results</h3><table>${m.list.map(r => `<tr class="${r.id === this.link?.id ? 'me' : ''}"><td>${r.raceMs === null ? '–' : r.place}</td><td>${esc(r.name)}</td><td>${r.raceMs === null ? 'did not finish' : clockText(r.raceMs)}</td><td>${r.lapMs === null ? '' : `best lap ${clockText(r.lapMs)}`}</td></tr>`).join('')}</table>`
      + (best ? `<h4>Fastest on ${esc(this.track.name)} (guest times)</h4><ol>${best.race.slice(0, 5).map(r => `<li>${esc(r.name)} <span>${clockText(r.ms)}</span></li>`).join('')}</ol>${best.lap[0] ? `<p>Best lap: ${esc(best.lap[0].name)} ${clockText(best.lap[0].ms)}</p>` : ''}` : '')
      + '<p class="hint"><kbd>R</kbd> race again when the lobby opens · <kbd>Q</kbd> leave</p>';
    this.show('results', true);
    clearTimeout(this.resultsT); this.resultsT = setTimeout(() => this.show('results', false), Math.max(4000, m.until - this.link.serverNow()));
  }

  // The arches' boards: what is going on at each track, asked of the server every POLL ms while someone is near one.
  poll() {
    const p = this.g.player; if (!p) return;
    const near = TRACKS.find(t => Math.hypot(t.arch.x - p.x, t.arch.y - p.y) < BOARD_REACH);
    if (!near || performance.now() - this.polled < POLL) return;
    this.polled = performance.now();
    if (!this.g.net.canChat) { this.arches.setBoard(near.id, [`${near.laps} laps · ${near.length} m`, 'Racing needs the game server']); return; }
    fetch('races', { cache: 'no-store' }).then(r => r.json()).then(list => {
      for (const t of list) {
        const r = t.races[0], best = this.best.get(t.id)?.race[0], last = best ? `Best: ${best.name} ${clockText(best.ms)}` : `${t.laps} laps · ${t.length} m`;
        const lines = r.state === 'lobby' ? [r.riders ? `${r.riders} in the lobby, ${r.ready} ready` : 'Nobody waiting', 'Press F here to race', last]
          : [`Race on: lap ${r.lap}/${r.laps}`, r.riders < r.seats ? 'Press F to be in the next one' : 'Full: press F for another', last];
        this.arches.setBoard(t.id, lines);
      }
    }).catch(() => this.arches.setBoard(near.id, [`${near.laps} laps · ${near.length} m`, 'Racing needs the game server']));
    this.board(near);
  }
  // A track's leaderboard, fetched at most once a minute unless asked for anew.
  board(track, fresh = false) {
    if (!fresh && performance.now() - this.bestAt < 60000) return Promise.resolve();
    this.bestAt = performance.now();
    return fetch(`board?track=${encodeURIComponent(track.id)}`).then(r => r.json()).then(b => { this.best.set(track.id, b); }).catch(() => {});
  }
  show(id, on) { this.$(id).classList.toggle('hidden', !on); }
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
