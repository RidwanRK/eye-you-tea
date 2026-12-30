// @ts-check
// Life and blows, inside a copy of the campus (server/room.js): who hits whom, who falls, who is knocked out and wakes up at
// the Medical Centre. The numbers are in shared/fight.js. Life comes back by eating only. It is kept here only, and
// for KEEP after someone has left, so that loading the page again is no meal.
//   { t: 'fight', swing: 1, w }        from the game: a blow begins, with what (its number, 0 for fists)
//   { t: 'fight', hit: id }            and it has landed on someone. One blow lands once, and never without having begun
//   { t: 'fight', crash: v, with? }    they came off their motorbike, or were run into; with: the other one
//   { t: 'fight', eat: n }             a bite of the food in their hand (its number in MENU), if they have bought it
//   { t: 'fight', ev: 'life', life }   to the game: how much life they have, on coming in and after a bite
//   { t: 'fight', ev: 'swing', id, w } to those near: so that they see it
//   { t: 'fight', ev: 'harm', id, life, n, why, fell, out, by?, w?, dx?, dy? }  to those near: what it did. why: hit or crash
//   { t: 'fight', ev: 'wake', x?, y?, h?, a? }  to who was knocked out: on their feet again, there
// Players move on their own computers, so whether a blow landed is judged by the attacker's screen, and the server sees to it
// that it could have: near enough, no wall between them, a weapon that is theirs, no faster than it can be swung. A crash into a
// wall is each one's own word (it costs only them); between two, it counts for no more than the speeds they were seen at.
// Nobody is hit in a mini-game or on the glass bridge, on the ground, or just up from it.
import { LIFE, DOWN, SAFE, OUT, NEWCOMER, HARD, SEATED, WAKE, armOf, crashHarm, knocksDown, level } from '../shared/fight.js';
import * as G from '../shared/games/glass.js';

/** @typedef {import('./room.js').Room} Room */
/** @typedef {import('./room.js').Player} Player */
/** @typedef {import('../shared/protocol.js').WireState} WireState */
/** down, safe: until when they are on the ground, and cannot be hurt; out: when they
 * wake up, 0 if not knocked out; next: when they can strike again; blow: the one begun; crashed: when they last did; arms: the weapons they own
 * @typedef {{ life: number, down: number, safe: number, out: number, next: number, blow: { w: number, at: number } | null, crashed: number, seen: boolean, arms: number[] }} Fighter */
/** @typedef {{ why: 'hit' | 'crash', by?: number, w?: number, fell?: boolean, dx?: number, dy?: number }} Cause */

const LATE = 1500, AGAIN = 1500; // ms after it began that a blow may land; between two crashes of one player
const LEEWAY = 0.7, LAG = 0.3, MOST = 3; // m, and s of their movement, that two may be further apart than they were seen to be
const KEEP = 15 * 60e3; // ms that the life of someone who has left is remembered
const HIGH = 1.2; // m that one may stand above the other

export class Fights {
  /** @param {Room} room */
  constructor(room) { this.room = room; /** @type {WeakMap<Player, Fighter>} */ this.all = new WeakMap(); /** by wallet: who has left hurt @type {Map<string, { life: number, until: number }>} */ this.left = new Map(); }
  /** @param {Player} p @returns {Fighter} */
  of(p) { let f = this.all.get(p); if (!f) this.all.set(p, f = { life: LIFE, down: 0, safe: 0, out: 0, next: 0, blow: null, crashed: -Infinity, seen: false, arms: [] }); return f; }
  /** The weapons someone owns (server/purse.js). @param {Player} p @param {number[]} arms */
  own(p, arms) { this.of(p).arms = arms; }

  /** They have said whose wallet is theirs: as hurt as when they left, and their game is told. @param {Player} p */
  back(p) {
    const f = this.of(p), was = this.left.get(p.wallet); this.left.delete(p.wallet);
    if (was && was.until > this.room.now()) f.life = Math.min(f.life, was.life);
    this.tell(p, { ev: 'life', life: Math.ceil(f.life) });
  }
  /** They leave. @param {Player} p */
  gone(p) {
    const f = this.all.get(p), now = this.room.now(); if (!f || !p.wallet) return;
    for (const [k, w] of this.left) if (w.until <= now) this.left.delete(k);
    if (f.life < LIFE && !f.out) this.left.set(p.wallet, { life: f.life, until: now + KEEP });
  }
  /** A bite of what they have bought. @param {Player} p @param {unknown} n */
  eat(p, n) {
    const f = this.of(p); if (typeof n !== 'number' || f.out || p.s?.ride || this.playing(p)) return;
    const more = this.room.purse.bite(p, n); if (!more) return;
    f.life = Math.min(LIFE, f.life + more); this.tell(p, { ev: 'life', life: Math.ceil(f.life - 1e-6) });
  }

  /** A state they send: only a weapon that is theirs is shown, and their life as it is here. @param {Player} p @param {WireState} s */
  check(p, s) {
    const f = this.of(p), now = this.room.now();
    if (!f.seen) { f.seen = true; f.safe = now + NEWCOMER; }
    if (s.arm && (s.ride || s.food || s.solo || !f.arms.includes(s.arm))) s.arm = 0;
    s.life = f.out ? 0 : level(f.life);
  }
  /** In a mini-game, on the glass bridge, or being taken there. @param {Player} p @returns {boolean} */
  playing(p) {
    const s = p.s, c = this.room.games.cur, now = this.room.now();
    return !s || !!s.solo || !!p.warp && now < p.warp.until || s.h > 2 && G.inZone(s.x, s.y) || c !== null && c.phase !== 'results' && c.who.get(p.id)?.st === 'in';
  }

  /** @param {Player} p @param {Record<string, unknown>} m */
  text(p, m) {
    if (!p.name || !p.s || p.on) return;
    if (m.swing === 1) this.swing(p, m.w); else if ('hit' in m) this.hit(p, m.hit); else if ('crash' in m) this.crash(p, m.crash, m.with); else if ('eat' in m) this.eat(p, m.eat);
  }
  /** @param {Player} p @param {unknown} w */
  swing(p, w) {
    const f = this.of(p), now = this.room.now(), W = typeof w === 'number' ? armOf(w) : undefined;
    if (typeof w !== 'number' || !W || w && !f.arms.includes(w) || now < f.next || now < f.down || f.out || p.s?.ride || this.playing(p)) return;
    f.next = now + W.every * 0.8; f.blow = { w, at: now }; f.safe = 0; // a little sooner than it can be: the network is not even
    this.near(p, { ev: 'swing', id: p.id, w }, p.id);
  }
  /** @param {Player} p @param {unknown} id */
  hit(p, id) {
    const f = this.of(p), now = this.room.now(), blow = f.blow, q = typeof id === 'number' ? this.room.players.get(id) : undefined; f.blow = null;
    if (!blow || now - blow.at > LATE || now < f.down || f.out || !q || q === p || !p.s || p.s.ride || this.playing(p) || !this.open(q) || q.on) return;
    const W = armOf(blow.w); if (!W || !q.s || !this.reach(p, q, W.reach)) return;
    const dx = q.s.x - p.s.x, dy = q.s.y - p.s.y, d = Math.hypot(dx, dy) || 1;
    this.harm(q, W.harm, { why: 'hit', by: p.id, w: blow.w, fell: knocksDown(W, this.of(q).life), dx: dx / d, dy: dy / d });
  }
  /** Can they be hurt now? @param {Player} q @returns {boolean} */
  open(q) { const f = this.of(q), now = this.room.now(); return !!q.name && !!q.s && !f.out && now >= f.down && now >= f.safe && !this.playing(q); }
  /** Can they have been within r metres of each other, with nothing in between? @param {Player} p @param {Player} q @param {number} r @returns {boolean} */
  reach(p, q, r) {
    const a = p.s, b = q.s; if (!a || !b || Math.abs(a.h - b.h) > HIGH) return false;
    const d = Math.hypot(b.x - a.x, b.y - a.y); if (d > r + Math.min(MOST, LEEWAY + LAG * (a.v + b.v))) return false;
    const to = b.sit ? d - SEATED : d; for (let k = 0.2; k < to; k += 0.2) if (this.room.col.blocked(a.x + (b.x - a.x) * k / d, a.y + (b.y - a.y) * k / d, 0.02, Math.max(a.h, b.h))) return false;
    return true;
  }
  /** @param {Player} p @param {unknown} v @param {unknown} id */
  crash(p, v, id) {
    const s = p.s, f = this.of(p), now = this.room.now(); if (!s || typeof v !== 'number' || !Number.isFinite(v) || this.playing(p) || now - f.crashed < AGAIN) return;
    const q = typeof id === 'number' ? this.room.players.get(id) : undefined, b = q?.s; let hard = Math.min(v, 25);
    if (id !== undefined) {
      if (!q || !b || q === p || q.on || !s.ride && !b.ride || this.playing(q) || !this.reach(p, q, 1.6)) return;
      hard = Math.min(hard, Math.hypot(Math.sin(s.a) * s.v - Math.sin(b.a) * b.v, Math.cos(s.a) * s.v - Math.cos(b.a) * b.v) + 1);
    } else if (!s.ride) return;
    if (hard < HARD) return;
    f.crashed = now; const both = q && b ? [p, q] : [p], rode = both.map(o => !!o.s?.ride);
    both.forEach((o, i) => {
      const t = o.s, other = both[1 - i], u = other?.s; if (!t) return;
      const dx = u ? t.x - u.x : -Math.sin(t.a), dy = u ? t.y - u.y : Math.cos(t.a), d = Math.hypot(dx, dy) || 1; // away from what they ran into
      const how = /** @type {Cause} */ ({ why: 'crash', by: other?.id, fell: true, dx: dx / d, dy: dy / d }), back = o.pillion ? this.room.players.get(o.pillion) : undefined;
      if (back && this.of(o).down <= now) { this.room.alight(back, 'fell'); if (this.open(back)) this.harm(back, crashHarm(hard), how); }
      if (this.open(o)) this.harm(o, crashHarm(hard, !rode[i]), how);
    });
  }

  /** @param {Player} q @param {number} n @param {Cause} how */
  harm(q, n, { why, by, w, fell = false, dx = 0, dy = 0 }) {
    const f = this.of(q), now = this.room.now(), life = Math.max(0, f.life - n), out = life <= 0; if (!q.s) return;
    f.life = life; f.blow = null; fell ||= out || q.s.ride;
    if (fell) { f.down = now + (out ? OUT : DOWN); f.safe = f.down + SAFE; }
    if (out) f.out = now + OUT;
    const r = (/** @type {number} */ v) => Math.round(v * 100) / 100;
    this.near(q, { ev: 'harm', id: q.id, life: Math.ceil(life), n, why, fell: fell ? 1 : 0, out: out ? 1 : 0, by, w, dx: r(dx), dy: r(dy) });
  }
  /** 15 times a second, from Room.tick: those whose time has come wake up. @param {number} now */
  tick(now) {
    for (const p of this.room.players.values()) {
      const f = this.all.get(p); if (!f?.out || now < f.out) continue;
      Object.assign(f, { life: LIFE, out: 0, down: 0, safe: now + NEWCOMER, blow: null });
      if (!p.s || this.playing(p)) { this.tell(p, { ev: 'wake' }); continue; } // taken up to the glass bridge meanwhile
      const { x, y, h, a } = WAKE; this.room.alight(p, 'gone'); p.warp = { x, y, h, until: now + 20000, again: now + 3000 };
      this.tell(p, { ev: 'wake', x, y, h, a });
    }
  }

  /** @param {Player} p @param {Record<string, unknown>} m */
  tell(p, m) { p.conn.send(JSON.stringify({ t: 'fight', ...m })); }
  /** To those who can see it. @param {Player} p where @param {Record<string, unknown>} m @param {number} [except] */
  near(p, m, except) {
    const data = JSON.stringify({ t: 'fight', ...m }), at = p.s; if (!at) return;
    for (const q of this.room.players.values()) if (q.id !== except && q.name && (q === p || q.s && Math.hypot(q.s.x - at.x, q.s.y - at.y) <= SEEN)) q.conn.send(data);
  }
}
const SEEN = 120; // m: as far as people are drawn (src/others.js)
