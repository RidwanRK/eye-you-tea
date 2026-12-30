// @ts-check
// Everyone's coins, inside a copy of the campus (server/room.js): what is won, what is bought, and who may be seen with
// what food. A game never says how many coins it has or should get. Balances are kept by a bank (server/channel.js: one
// small Durable Object for each wallet, the same whichever copy of the campus its owner is in), found by a secret key the
// player's browser made up.
//   { t: 'wallet', key }        from the game, on coming in
//   { t: 'buy', item }          from the game: a place in MENU, 'stone', or a weapon's key (ARMS in shared/fight.js)
//   { t: 'arms', list }         to the game: the weapons it owns (their numbers), kept by the bank
//   { t: 'coins', coins, change, item? }   to the game: its coins now; item: what it has just bought
//   { t: 'coins', no: why }     to the game: not sold (poor, full, have, far, busy, bank)
//   { t: 'sell' }               from the game, at the shop in the CDS: every fish it has. Answered with coins, and sold: how many fish
// Fishing (src/games/fishing.js) is a game played alone too, but which fish bites is decided here, and what is caught is
// kept by the bank until it is sold:
//   { t: 'fish', bag }          to the game: the fish it has, as [kind, grams] (shared/fish.js)
//   { t: 'fish', next, n }      to the game: what will take the bait of its cast number n
//   { t: 'fish', kept, bag }    to the game: the one it landed is in the bag; kept: null, and why (no), if it is not
// `stones` comes along whenever the stones for the glass bridge (STONE) are told or have changed. They are kept by the bank
// too, unlike food: paid for and not yet thrown, they are still there on the next visit.
//
// Glass panels are judged by the server itself (server/games.js). Penalties and the nets are played on the player's
// computer, so for those the server can only see to it that a result is one the game could give, there and then: at the
// spot, in a game, after a kick or a hit, once for each, and no faster than it can be played.
import { STONE, MENU, PLACES, REWARDS, SHOPS, BITES, CHEW, wayOf } from '../shared/coins.js';
import { ARMS } from '../shared/fight.js';
import { FISH, CAST, bite, bagged, worthAll } from '../shared/fish.js';
import { chance, take } from './guard.js';

/** @typedef {import('./room.js').Room} Room */
/** @typedef {import('./room.js').Player} Player */
/** @typedef {import('../shared/protocol.js').WireState} WireState */
/** Each answers with the coins there are afterwards; spend with null if there are not enough, and then takes nothing.
 * @typedef {{ coins: (key: string) => Promise<number>, add: (key: string, n: number) => Promise<number>, win: (key: string, n: number, now: number) => Promise<number | null>, spend: (key: string, n: number) => Promise<number | null>, all: (key: string) => Promise<Holding>, buyStone: (key: string, price: number, max: number) => Promise<Holding | 'poor' | 'full'>, useStone: (key: string) => Promise<Holding | null>, returnStone: (key: string) => Promise<Holding>, bag: (key: string) => Promise<Caught[]>, addFish: (key: string, f: Caught, now: number) => Promise<Caught[] | null>, sellFish: (key: string) => Promise<{ coins: number, sold: Caught[] }>, arms: (key: string) => Promise<number[]>, buyArm: (key: string, w: number, price: number) => Promise<{ coins: number, arms: number[] } | 'poor' | 'have'> }} Bank */
/** win and addFish answer null, and keep nothing, when it is more than one person can have won or caught by now.
 * @typedef {import('../shared/fish.js').Caught} Caught */
/** @typedef {{ coins: number, stones: number }} Holding */
/** done: what has happened of the kick or ball being played; credit, at: results that may still be paid for just now
 * line: the cast being fished: the fish that is to take it, and whether it is hooked; secs, spent: time there has been to
 * land fish in, and when that was last counted
 * @typedef {{ done: Set<string>, credit: number, at: number, buying: boolean, opened: number, line: { fish: Caught, at: number, hooked: boolean } | null, secs: number, spent: number }} Tally */

const KEY = /^[a-z0-9]{32}$/;
const RUNS = new Set([1, 2, 4, 6]);
// A kick or a ball takes some 5 seconds; a connection that was stuck may deliver a few results at once.
const EVERY = 3500, BURST = 4;
const SPARE = 60, RECAST = 3000; // s of fishing that may be paid for at once, likewise; ms before a new cast brings another fish
const CARRY = 15 * 60e3; // ms after buying it that food may be seen in someone's hand
// each game: what begins a new kick or ball, and what has to have happened before a result that pays
const STEPS = { penalties: { begin: 'set', need: ['run', 'go'] }, nets: { begin: 'next', need: ['bowl', 'swing', 'hit'] } };

// How fast one wallet can win and catch, wherever its owner's games are: each connection is held to it as well (Purse), but a
// modified game could open many, in every copy of the campus, or connect again and again. Kept with the wallet.
/** @param {{ n: number, at: number } | undefined} was @param {number} now @returns {{ n: number, at: number } | null} what is left, null if too soon */
export function winPace(was, now) { const p = was ? { ...was } : { n: BURST, at: now }; return take(p, now, EVERY, BURST) ? p : null; }
/** @param {{ n: number, at: number } | undefined} was @param {number} now @param {Caught} f @returns {{ n: number, at: number } | null} */
export function fishPace(was, now, f) { const p = was ? { ...was } : { n: SPARE, at: now }; return take(p, now, 1000, SPARE, FISH[f[0]].secs) ? p : null; }

/** Kept in memory only: for the tests, and for a room without storage. @returns {Bank} */
export function memoryBank() {
  /** @type {Map<string, number>} */
  const all = new Map(), of = (/** @type {string} */ k) => all.get(k) || 0;
  /** @type {Map<string, number>} */
  const stones = new Map(), has = (/** @type {string} */ k) => ({ coins: of(k), stones: stones.get(k) || 0 });
  /** @type {Map<string, Caught[]>} */
  const bags = new Map();
  /** @type {Map<string, { n: number, at: number }>} */
  const wins = new Map();
  /** @type {Map<string, { n: number, at: number }>} */
  const lines = new Map();
  /** @type {Map<string, number[]>} */
  const arms = new Map();
  return {
    async arms(k) { return arms.get(k) || []; },
    async buyArm(k, w, price) { const has = arms.get(k) || []; if (has.includes(w)) return 'have'; if (of(k) < price) return 'poor'; all.set(k, of(k) - price); arms.set(k, [...has, w]); return { coins: of(k), arms: [...has, w] }; },
    async bag(k) { return bags.get(k) || []; },
    async addFish(k, f, now) { const p = fishPace(lines.get(k), now, f); if (!p) return null; lines.set(k, p); const b = bagged(bags.get(k) || [], f); bags.set(k, b); return b; },
    async sellFish(k) { const sold = bags.get(k) || []; bags.delete(k); all.set(k, of(k) + worthAll(sold)); return { coins: of(k), sold }; },
    async coins(k) { return of(k); },
    async add(k, n) { all.set(k, of(k) + n); return of(k); },
    async win(k, n, now) { const p = winPace(wins.get(k), now); if (!p) return null; wins.set(k, p); all.set(k, of(k) + n); return of(k); },
    async spend(k, n) { if (of(k) < n) return null; all.set(k, of(k) - n); return of(k); },
    async all(k) { return has(k); },
    async buyStone(k, price, max) { const h = has(k); if (h.stones >= max) return 'full'; if (h.coins < price) return 'poor'; all.set(k, h.coins - price); stones.set(k, h.stones + 1); return has(k); },
    async useStone(k) { const n = has(k).stones; if (!n) return null; stones.set(k, n - 1); return has(k); },
    async returnStone(k) { stones.set(k, has(k).stones + 1); return has(k); },
  };
}

export class Purse {
  /** @param {Room} room @param {Bank} bank */
  constructor(room, bank) {
    this.room = room; this.bank = bank; this.random = chance;
    /** @type {WeakMap<Player, Tally>} */
    this.tallies = new WeakMap();
    /** wallet key -> what it has bought (its number, from 1) -> until when it may be carried @type {Map<string, Map<number, number>>} */
    this.bags = new Map();
    /** wallet key -> the food it has bought and not finished (n: its number in MENU, from 1; left: bites), and how fast it is eaten
     * @type {Map<string, { pace: import('./guard.js').Pace, list: { n: number, left: number, until: number }[] }>} */
    this.meals = new Map();
  }
  /** @param {Player} p @returns {Tally} */
  tally(p) { let t = this.tallies.get(p); if (!t) this.tallies.set(p, t = { done: new Set(), credit: BURST, at: this.room.now(), buying: false, opened: -Infinity, line: null, secs: SPARE / 2, spent: this.room.now() }); return t; }
  /** @param {Player} p @param {Record<string, unknown>} m */
  tell(p, m) { p.conn.send(JSON.stringify({ t: 'coins', ...m })); }
  // to every tab its owner has open here
  /** @param {string} key @param {number} coins @param {number} change @param {number} [stones] */
  told(key, coins, change, stones) { for (const q of this.room.players.values()) if (q.wallet === key) this.tell(q, { coins, change, stones }); }

  /** Whose coins these are: said once a visit (again only if the answer did not come). @param {Player} p @param {unknown} key */
  async open(p, key) {
    const t = this.tally(p), now = this.room.now();
    if (!p.name || typeof key !== 'string' || !KEY.test(key) || p.wallet && p.wallet !== key || now - t.opened < 2000) return;
    p.wallet = key; t.opened = now;
    if (this.room.known(p, key)) return; // sent away by a moderator a moment ago
    this.room.fights.back(p);
    try { this.tell(p, { ...await this.bank.all(key), change: 0 }); this.fishTo(p, { bag: await this.bank.bag(key) }); await this.armed(p); } catch (e) { console.warn('the bank did not answer', e); }
  }
  /** The weapons they own, to them and to who judges blows (server/fights.js). @param {Player} p @param {number[]} [list] as known, else asked of the bank */
  async armed(p, list) {
    try { const arms = list || await this.bank.arms(p.wallet); this.room.fights.own(p, arms); p.conn.send(JSON.stringify({ t: 'arms', list: arms })); } catch (e) { console.warn('the bank did not answer', e); }
  }
  /** @param {Player | undefined} p @param {keyof typeof REWARDS} what @param {number} [n] */
  async earn(p, what, n = 1) {
    const key = p?.wallet, won = REWARDS[what] * n; if (!key) return;
    try {
      const coins = what === 'glass' ? await this.bank.add(key, won) : await this.bank.win(key, won, this.room.now()); // glass is judged here
      if (coins !== null) this.told(key, coins, won);
    } catch (e) { console.warn('coins won were not kept', e); }
  }

  /** What happens in a game played alone (Room.sport), already checked for its form. @param {Player} p @param {string} k @param {string} ev @param {number[]} d */
  sport(p, k, ev, d) {
    if (k === 'fishing') { this.fishing(p, ev, d); return; }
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

  /** @param {Player} p @param {Record<string, unknown>} m */
  fishTo(p, m) { p.conn.send(JSON.stringify({ t: 'fish', ...m })); }
  // Someone's fishing. The game plays the fight, so here it is seen to that the fish landed is the one that was sent, that
  // it was hooked first, and that there has been time enough for it: a connection that was stuck may deliver a whole fight at
  // once, so time is saved up (secs) and spent on each fish.
  /** @param {Player} p @param {string} ev @param {number[]} d */
  fishing(p, ev, d) {
    const t = this.tally(p), at = PLACES.fishing, now = this.room.now(), key = p.wallet;
    if (!key || !p.s?.solo || p.s.ride || Math.hypot(p.s.x - at.x, p.s.y - at.y) > at.r) return;
    if (ev === 'cast') { // [number of the cast, which way, how far]
      const fish = t.line && now - t.line.at < RECAST ? t.line.fish : bite(Math.min(CAST.max, Math.max(CAST.min, d[2] || 0)), this.random);
      t.line = { fish, at: now, hooked: false }; this.fishTo(p, { next: fish, n: d[0] });
    } else if (ev === 'hook') { if (t.line) t.line.hooked = true; }
    else if (ev === 'lost') t.line = null;
    else if (ev === 'land') {
      const line = t.line; t.line = null; t.secs = Math.min(SPARE, t.secs + (now - t.spent) / 1000); t.spent = now;
      if (!line?.hooked || t.secs < FISH[line.fish[0]].secs) { this.fishTo(p, { kept: null, no: 'line' }); return; }
      t.secs -= FISH[line.fish[0]].secs; this.keepFish(p, key, line.fish);
    }
  }
  /** @param {Player} p @param {string} key @param {Caught} fish */
  async keepFish(p, key, fish) {
    try {
      const bag = await this.bank.addFish(key, fish, this.room.now());
      if (!bag) { this.fishTo(p, { kept: null, no: 'line' }); return; }
      for (const q of this.room.players.values()) if (q.wallet === key) this.fishTo(q, q === p ? { kept: fish, bag } : { bag });
    } catch (e) { console.warn('a fish was not kept', e); this.fishTo(p, { kept: null, no: 'bank' }); }
  }
  /** Every fish they have, at the shop in the CDS. @param {Player} p */
  async sell(p) {
    const t = this.tally(p), key = p.wallet;
    if (!key || t.buying) return this.tell(p, { no: 'busy' });
    if (!this.atShop(p)?.fish) return this.tell(p, { no: 'far' });
    t.buying = true;
    try {
      const { coins, sold } = await this.bank.sellFish(key);
      if (!sold.length) { this.tell(p, { no: 'nofish' }); return; }
      for (const q of this.room.players.values()) if (q.wallet === key) { this.fishTo(q, { bag: [] }); this.tell(q, { coins, change: worthAll(sold), sold: q === p ? sold.length : undefined }); }
    } catch (e) { console.warn('no fish was sold', e); this.tell(p, { no: 'bank' }); } finally { t.buying = false; }
  }
  /** The shop at whose counter they are, on foot; where they are may lag a step. @param {Player} p */
  atShop(p) { const s = p.s; return !s || s.ride || p.on ? undefined : SHOPS.find(({ at }) => Math.abs(s.h - at.h) <= 0.5 && Math.hypot(s.x - at.x, s.y - at.y) <= at.r + 1); }

  /** @param {Player} p @param {unknown} n a place in MENU, 'stone', or the key of a weapon */
  async buy(p, n) {
    const w = ARMS.findIndex(a => a.key === n) + 1, it = w ? ARMS[w - 1] : n === 'stone' ? STONE : typeof n === 'number' && Number.isInteger(n) ? MENU[n] : undefined, t = this.tally(p), key = p.wallet;
    if (!it) return;
    if (!key || t.buying) return this.tell(p, { no: 'busy' });
    const shop = this.atShop(p); if (!shop || !(w ? shop.arms.includes(w) : typeof n === 'number' ? shop.items.includes(n) : shop.stones)) return this.tell(p, { no: 'far' }); // each shop sells its own things
    t.buying = true;
    try {
      if (w) {
        const has = await this.bank.buyArm(key, w, it.price);
        if (has === 'poor' || has === 'have') { this.tell(p, { no: has }); return; }
        for (const q of this.room.players.values()) if (q.wallet === key) { this.armed(q, has.arms); this.tell(q, { coins: has.coins, change: -it.price, item: q === p ? n : undefined }); }
        return;
      }
      if (typeof n !== 'number') {
        const has = await this.bank.buyStone(key, STONE.price, STONE.max);
        if (has === 'poor' || has === 'full') { this.tell(p, { no: has }); return; }
        for (const q of this.room.players.values()) if (q.wallet === key) this.tell(q, { ...has, change: -STONE.price, item: q === p ? 'stone' : undefined });
        return;
      }
      const left = await this.bank.spend(key, it.price);
      if (left === null) { this.tell(p, { no: 'poor' }); return; }
      const now = this.room.now();
      for (const [k, b] of this.bags) { for (const [f, until] of b) if (until <= now) b.delete(f); if (!b.size) this.bags.delete(k); }
      const bag = this.bags.get(key) || new Map(); bag.set(n + 1, now + CARRY); this.bags.set(key, bag);
      this.dish(key, n);
      for (const q of this.room.players.values()) if (q.wallet === key) this.tell(q, q === p ? { coins: left, change: -it.price, item: n } : { coins: left, change: -it.price });
    } catch (e) { console.warn('nothing was sold', e); this.tell(p, { no: 'bank' }); } finally { t.buying = false; }
  }
  /** Food they have paid for, to be eaten. @param {string} key @param {number} i its place in MENU */
  dish(key, i) {
    const now = this.room.now(), it = MENU[i]; if (!it.heals) return;
    for (const [k, m] of this.meals) { m.list = m.list.filter(d => d.until > now); if (!m.list.length && k !== key) this.meals.delete(k); }
    const m = this.meals.get(key) || { pace: { n: 2, at: now }, list: [] }; m.list.push({ n: i + 1, left: BITES[wayOf(it)], until: now + CARRY }); this.meals.set(key, m);
  }
  /** One bite of dish n (its number in MENU, from 1): the life it gives, 0 if they have none left of it, or eat faster than anyone can. @param {Player} p @param {number} n @returns {number} */
  bite(p, n) {
    const now = this.room.now(), m = this.meals.get(p.wallet), d = m?.list.find(d => d.n === n && d.left > 0 && d.until > now), it = MENU[n - 1];
    if (!m || !d || !it.heals || !take(m.pace, now, CHEW, 2)) return 0; // two at once, for a connection that was stuck
    if (!--d.left) m.list.splice(m.list.indexOf(d), 1);
    return it.heals / BITES[wayOf(it)];
  }
  /** One of their stones, to throw on the glass bridge: whether they had one, and it is gone. `still` is asked once the bank has
   * answered, as the match goes on meanwhile: if there is nothing left to throw it at, they keep it.
   * @param {Player} p @param {() => boolean} still @returns {Promise<'thrown' | 'none' | 'late' | 'busy' | 'bank'>} */
  async throwStone(p, still) {
    const key = p.wallet, t = this.tally(p);
    if (!key) return 'none';
    if (t.buying) return 'busy';
    t.buying = true;
    try {
      const has = await this.bank.useStone(key); if (!has) return 'none';
      if (!still()) { const back = await this.bank.returnStone(key); this.told(key, back.coins, 0, back.stones); return 'late'; }
      this.told(key, has.coins, 0, has.stones); return 'thrown';
    } catch (e) { console.warn('no stone was thrown', e); return 'bank'; } finally { t.buying = false; }
  }
  /** Food in a hand that did not buy it is not shown to anyone. @param {Player} p @param {WireState} s */
  check(p, s) { if (s.food && (s.ride || !((this.bags.get(p.wallet)?.get(s.food) ?? 0) > this.room.now()))) s.food = 0; }
}
