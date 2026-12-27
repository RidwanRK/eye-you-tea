// @ts-check
// Everyone's coins, inside a copy of the campus (server/room.js): what is won, what is bought, and who may be seen with
// what food. A game never says how many coins it has or should get. Balances are kept by a bank (server/channel.js: one
// small Durable Object for each wallet, the same whichever copy of the campus its owner is in), found by a secret key the
// player's browser made up.
//   { t: 'wallet', key }        from the game, on coming in
//   { t: 'buy', item }          from the game: a place in MENU
//   { t: 'coins', coins, change, item? }   to the game: its coins now; item: what it has just bought
//   { t: 'coins', no: why }     to the game: not sold (poor, far, busy, bank)
//
// Glass panels are judged by the server itself (server/games.js). Penalties and the nets are played on the player's
// computer, so for those the server can only see to it that a result is one the game could give, there and then: at the
// spot, in a game, after a kick or a hit, once for each, and no faster than it can be played.
import { MENU, PLACES, REWARDS } from '../shared/coins.js';

/** @typedef {import('./room.js').Room} Room */
/** @typedef {import('./room.js').Player} Player */
/** @typedef {import('../shared/protocol.js').WireState} WireState */
/** Each answers with the coins there are afterwards; spend with null if there are not enough, and then takes nothing.
 * @typedef {{ coins: (key: string) => Promise<number>, add: (key: string, n: number) => Promise<number>, spend: (key: string, n: number) => Promise<number | null> }} Bank */
/** done: what has happened of the kick or ball being played; credit, at: results that may still be paid for just now
 * @typedef {{ done: Set<string>, credit: number, at: number, buying: boolean, opened: number }} Tally */

const KEY = /^[a-z0-9]{32}$/;
const RUNS = new Set([1, 2, 4, 6]);
// A kick or a ball takes some 5 seconds; a connection that was stuck may deliver a few results at once.
const EVERY = 3500, BURST = 4;
const CARRY = 15 * 60e3; // ms after buying it that food may be seen in someone's hand
// each game: what begins a new kick or ball, and what has to have happened before a result that pays
const STEPS = { penalties: { begin: 'set', need: ['run', 'go'] }, nets: { begin: 'next', need: ['bowl', 'swing', 'hit'] } };

/** Kept in memory only: for the tests, and for a room without storage. @returns {Bank} */
export function memoryBank() {
  /** @type {Map<string, number>} */
  const all = new Map(), of = (/** @type {string} */ k) => all.get(k) || 0;
  return {
    async coins(k) { return of(k); },
    async add(k, n) { all.set(k, of(k) + n); return of(k); },
    async spend(k, n) { if (of(k) < n) return null; all.set(k, of(k) - n); return of(k); },
  };
}

export class Purse {
  /** @param {Room} room @param {Bank} bank */
  constructor(room, bank) {
    this.room = room; this.bank = bank;
    /** @type {WeakMap<Player, Tally>} */
    this.tallies = new WeakMap();
    /** wallet key -> what it has bought (its number, from 1) -> until when it may be carried @type {Map<string, Map<number, number>>} */
    this.bags = new Map();
  }
  /** @param {Player} p @returns {Tally} */
  tally(p) { let t = this.tallies.get(p); if (!t) this.tallies.set(p, t = { done: new Set(), credit: BURST, at: this.room.now(), buying: false, opened: -Infinity }); return t; }
  /** @param {Player} p @param {Record<string, unknown>} m */
  tell(p, m) { p.conn.send(JSON.stringify({ t: 'coins', ...m })); }
  // to every tab its owner has open here
  /** @param {string} key @param {number} coins @param {number} change */
  told(key, coins, change) { for (const q of this.room.players.values()) if (q.wallet === key) this.tell(q, { coins, change }); }

  /** Whose coins these are: said once a visit (again only if the answer did not come). @param {Player} p @param {unknown} key */
  async open(p, key) {
    const t = this.tally(p), now = this.room.now();
    if (!p.name || typeof key !== 'string' || !KEY.test(key) || p.wallet && p.wallet !== key || now - t.opened < 2000) return;
    p.wallet = key; t.opened = now;
    try { this.tell(p, { coins: await this.bank.coins(key), change: 0 }); } catch (e) { console.warn('the bank did not answer', e); }
  }
  /** @param {Player | undefined} p @param {keyof typeof REWARDS} what @param {number} [n] */
  async earn(p, what, n = 1) {
    const key = p?.wallet, won = REWARDS[what] * n; if (!key) return;
    try { this.told(key, await this.bank.add(key, won), won); } catch (e) { console.warn('coins won were not kept', e); }
  }

  /** What happens in a game played alone (Room.sport), already checked for its form. @param {Player} p @param {string} k @param {string} ev @param {number[]} d */
  sport(p, k, ev, d) {
    if (k !== 'penalties' && k !== 'nets' || !p.s) return;
    const t = this.tally(p), step = STEPS[k];
    if (ev === step.begin) { t.done.clear(); t.done.add(k); return; }
    if (ev !== 'res') { if (step.need.includes(ev) && t.done.size < 10) t.done.add(ev); return; }
    const played = t.done.has(k) && step.need.every(e => t.done.has(e)); t.done.clear();
    const goal = k === 'penalties' && d[0] === 0, runs = k === 'nets' && d[1] === 0 && RUNS.has(d[0]) ? d[0] : 0;
    if (!played || !goal && !runs) return;
    const at = PLACES[k]; if (!p.s.solo || p.s.ride || Math.hypot(p.s.x - at.x, p.s.y - at.y) > at.r) return;
    const now = this.room.now(); t.credit = Math.min(BURST, t.credit + (now - t.at) / EVERY); t.at = now;
    if (t.credit < 1) return;
    t.credit--; this.earn(p, goal ? 'goal' : 'run', goal ? 1 : runs);
  }

  /** @param {Player} p @param {unknown} n a place in MENU */
  async buy(p, n) {
    const it = typeof n === 'number' && Number.isInteger(n) ? MENU[n] : undefined, t = this.tally(p), s = p.s, key = p.wallet;
    if (!it || typeof n !== 'number') return;
    if (!key || t.buying) return this.tell(p, { no: 'busy' });
    if (!s || s.ride || p.on || Math.abs(s.h - 0.6) > 0.5 || Math.hypot(s.x - PLACES.shop.x, s.y - PLACES.shop.y) > PLACES.shop.r + 1) return this.tell(p, { no: 'far' }); // where they are may lag a step
    t.buying = true;
    try {
      const left = await this.bank.spend(key, it.price);
      if (left === null) { this.tell(p, { no: 'poor' }); return; }
      const now = this.room.now();
      for (const [k, b] of this.bags) { for (const [f, until] of b) if (until <= now) b.delete(f); if (!b.size) this.bags.delete(k); }
      const bag = this.bags.get(key) || new Map(); bag.set(n + 1, now + CARRY); this.bags.set(key, bag);
      for (const q of this.room.players.values()) if (q.wallet === key) this.tell(q, q === p ? { coins: left, change: -it.price, item: n } : { coins: left, change: -it.price });
    } catch (e) { console.warn('nothing was sold', e); this.tell(p, { no: 'bank' }); } finally { t.buying = false; }
  }
  /** Food in a hand that did not buy it is not shown to anyone. @param {Player} p @param {WireState} s */
  check(p, s) { if (s.food && (s.ride || !((this.bags.get(p.wallet)?.get(s.food) ?? 0) > this.room.now()))) s.food = 0; }
}
