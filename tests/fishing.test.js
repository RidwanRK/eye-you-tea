// Fishing: what bites and what it is worth (shared/fish.js), the fight (src/games/angling.js), and what the server lets
// anyone keep and sell (server/purse.js).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Room } from '../server/room.js';
import { memoryBank } from '../server/purse.js';
import { Collision } from '../shared/collision.js';
import { PLACES } from '../shared/coins.js';
import { BAG, CAST, FISH, bagged, bite, isFish, worth, worthAll } from '../shared/fish.js';
import { decodeState, encodeState, encodeStateMessage, PROTOCOL } from '../shared/protocol.js';
import { Fight } from '../src/games/angling.js';
import { CIRCLE, FLOOR, POND, SPOT, open, reachOf } from '../src/games/fishing.js';
import { EVENTS, readEvent } from '../src/games/watch.js';

const seeded = s => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const read = f => JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8'));

describe('the fish', () => {
  it('are worth more the harder they are to land', () => {
    for (let i = 1; i < FISH.length; i++) for (const k of ['price', 'pull', 'secs']) expect(FISH[i][k]).toBeGreaterThan(FISH[i - 1][k]);
    for (const [sp, f] of FISH.entries()) { const [lo, hi] = f.grams.map(g => worth(sp, g)); expect(lo).toBeLessThanOrEqual(f.price); expect(hi).toBeGreaterThan(lo); if (sp) expect(lo).toBeGreaterThan(worth(sp - 1, FISH[sp - 1].grams[0])); }
  });
  it('are bigger further out, and always ones there are', () => {
    const r = seeded(1), mean = d => { let n = 0; for (let i = 0; i < 5000; i++) { const f = bite(d, r); expect(isFish(f)).toBe(true); n += worth(...f); } return n / 5000; };
    expect(mean(CAST.max)).toBeGreaterThan(mean(CAST.min) * 1.5); expect(isFish(bite(NaN, r))).toBe(true);
    for (const f of [null, [9, 100], [0, 1e6], [0.5, 50], [0], ['0', 50]]) expect(isFish(f)).toBe(false);
  });
  it('fill a bag, in which the cheapest makes room', () => {
    let bag = []; for (let i = 0; i < BAG; i++) bag = bagged(bag, [1, 400 + i]); bag = bagged(bag, [7, 3000]); expect(bag.length).toBe(BAG); expect(bag).toContainEqual([7, 3000]); expect(bag).not.toContainEqual([1, 400]);
    expect(bagged(bag, [0, 50])).toEqual(bag);
  });
});

describe('the fight', () => {
  const water = (r, a) => r < 21 && Math.abs(a) < 1, STEP = 1 / 60;
  // plays: (fight, what was seen a while ago) -> [reel, lean]; a person sees and acts some 0.3 s late, 18 steps
  const play = (sp, how, n = 60, late = 18) => {
    const random = seeded(sp * 100 + 7), out = { landed: 0, snapped: 0, lost: 0, quickest: Infinity };
    for (let i = 0; i < n; i++) {
      const [lo, hi] = FISH[sp].grams, f = new Fight(sp, lo + (hi - lo) * random() ** 1.7, 6 + random() * 13, random() - 0.5, water, random), seen = []; let end = null;
      while (!end && f.secs < 200) { seen.push({ letGo: f.letGo, mode: f.mode, side: f.side, T: f.T }); if (seen.length > late) seen.shift(); end = f.step(STEP, ...how(f, seen[0])); expect(Number.isFinite(f.r + f.a + f.T)).toBe(true); }
      out[end]++; if (end === 'landed') out.quickest = Math.min(out.quickest, f.secs);
    }
    return out;
  };
  const told = (f, s) => [!s.letGo, f.mode === 'run' ? -f.side * 0.5 : 0]; // does what the screen says; the rod leans by itself (src/games/fishing.js)
  const rash = () => [true, 0], idle = () => [false, 0];
  const ideal = f => [f.T < 0.84, f.mode === 'run' ? -f.side : 0];
  it('is easy with a small fish, and gets harder with each better one', () => {
    for (const sp of [0, 1, 2]) expect(play(sp, rash).landed).toBeGreaterThan(55);
    for (const sp of [5, 6, 7]) expect(play(sp, rash).landed).toBe(0); // just reeling breaks the line
    const [katla, boal, chitol] = [5, 6, 7].map(sp => play(sp, told, 150, 30).landed / 150); // someone slow
    expect(katla).toBeGreaterThan(0.9); expect(boal).toBeLessThan(katla); expect(chitol).toBeLessThan(boal); expect(chitol).toBeGreaterThan(0.1);
  }, 30000); // thousands of fights: slow on a busy computer
  it('is mostly won by a beginner who only does what the screen says, late', () => {
    const won = FISH.map((_, sp) => play(sp, told, 150).landed / 150);
    for (const k of won.slice(0, 6)) expect(k).toBeGreaterThan(0.95); expect(won[6]).toBeGreaterThan(0.75); expect(won[7]).toBeGreaterThan(0.6);
  }, 30000); // thousands of fights: slow on a busy computer
  it('is lost by whoever does nothing', () => { for (let sp = 0; sp < FISH.length; sp++) expect(play(sp, idle, 20).lost).toBe(20); });
  it('is never won quicker than the server allows for', () => {
    for (let sp = 0; sp < FISH.length; sp++) expect(play(sp, ideal).quickest + 0.7 + 4 + 0.45).toBeGreaterThan(FISH[sp].secs); // the cast in the air, the soonest bite, the strike
  });
});

describe('the place', () => {
  it('is a corner of the terrace one can walk to and stand in, over the pond of the map', () => {
    const col = Collision.fromJSON(read('collision')); for (const p of [SPOT, CIRCLE]) { expect(col.blocked(p.x, p.y, 0.3, FLOOR)).toBe(false); expect(col.floor(p.x, p.y, FLOOR)).toBeCloseTo(FLOOR, 1); }
    expect(read('campus').water.some(w => w.length === POND.length && w.every(([x, y], i) => Math.hypot(x - POND[i][0], y - POND[i][1]) < 0.1))).toBe(true);
    for (let a = -0.95; a <= 0.95; a += 0.05) for (const p of [0, 0.5, 1]) { const r = reachOf(p, a); expect(r).toBeGreaterThanOrEqual(CAST.min); expect(open(r, a)).toBe(true); }
    expect(reachOf(1, 0)).toBeGreaterThan(14);
  });
  it('shows a fight to others in events the watching side reads', () => {
    expect(readEvent({ id: 1, k: 'fishing', ev: 'fight', T: 1, d: [9, 0, 0.5, 1, 0, 0] })).toBeTruthy(); expect(readEvent({ id: 1, k: 'fishing', ev: 'fight', T: 1, d: [9] })).toBe(null); expect(Object.keys(EVENTS.fishing).every(e => /^[a-z]{1,12}$/.test(e))).toBe(true);
  });
});

describe('what the server keeps', () => {
  const K1 = 'a'.repeat(32), K2 = 'b'.repeat(32), settle = () => new Promise(r => setTimeout(r, 0));
  const pond = async (bank = memoryBank()) => {
    let t = 1_000_000; const room = new Room({ col: new Collision(), spawn: { x: 0, y: 0 }, now: () => t, bank }); room.purse.random = seeded(3);
    const arrive = async (key = K1) => {
      const sent = [], id = room.join({ send: d => sent.push(d), close() {} }), say = m => room.message(id, JSON.stringify(m)); say({ t: 'hello', v: PROTOCOL, name: 'A', shirt: 0 }); say({ t: 'wallet', key }); await settle();
      const heard = k => sent.filter(d => typeof d === 'string').map(d => JSON.parse(d)).filter(m => m.t === k), p = room.players.get(id);
      const a = { id, p, say, fish: () => heard('fish'), coins: () => heard('coins'), ev: (ev, d = []) => say({ t: 'game', g: 'sport', k: 'fishing', ev, T: 1, d }),
        at: (q, o) => { p.s = { ...decodeState(encodeState({})), x: q.x, y: q.y, ...o }; },
        catch: async (secs = 30) => { a.ev('cast', [1, 0, 12]); const f = a.fish().at(-1).next; t += secs * 1000; a.ev('hook', [f[0], f[1] / 1000]); a.ev('land', [f[0], f[1] / 1000]); await settle(); return f; } };
      a.at(PLACES.fishing, { h: FLOOR, solo: true }); return a;
    };
    return { room, bank, arrive, a: await arrive(), later: ms => { t += ms; } };
  };
  it('is the fish it sent itself, whatever the game says it was', async () => {
    const { bank, a } = await pond(); a.ev('cast', [4, 0, 15]); const m = a.fish().at(-1); expect(m.n).toBe(4); expect(isFish(m.next)).toBe(true);
    a.ev('hook', [7, 7]); const p = bank.bag(K1); expect(await p).toEqual([]); a.ev('land', [7, 7]); await settle(); expect(await bank.bag(K1)).toEqual([m.next]); expect(a.fish().at(-1)).toEqual({ t: 'fish', kept: m.next, bag: [m.next] });
  });
  it('is nothing that was not hooked, twice, or from elsewhere, or outside the game', async () => {
    const { bank, a } = await pond(); a.ev('land', [0, 0.1]); a.ev('cast', [1, 0, 9]); a.ev('land', [0, 0.1]); a.ev('hook', [0, 0.1]); a.ev('land', [0, 0.1]); await settle(); expect(await bank.bag(K1)).toEqual([]);
    await a.catch(); a.ev('land', [0, 0.1]); await settle(); expect((await bank.bag(K1)).length).toBe(1);
    a.at({ x: 0, y: 0 }, { solo: true }); a.ev('cast', [1, 0, 9]); a.at(PLACES.fishing, { h: FLOOR }); a.ev('cast', [1, 0, 9]); a.ev('hook', [0, 0.1]); a.ev('land', [0, 0.1]); await settle(); expect((await bank.bag(K1)).length).toBe(1);
  });
  it('is no more than can be caught in the time, though a stuck connection may bring some at once', async () => {
    const { bank, a } = await pond(); let n = 0; for (let i = 0; i < 40; i++) { a.ev('cast', [1, 0, 12]); a.ev('hook', [0, 0.1]); a.ev('land', [0, 0.1]); await settle(); n += !!a.fish().at(-1).kept; } expect(n).toBeGreaterThan(0); expect(n).toBeLessThan(9);
    for (let i = 0; i < 6; i++) { await a.catch(30); expect(a.fish().at(-1).kept).toBeTruthy(); } expect((await bank.bag(K1)).length).toBeLessThanOrEqual(BAG);
  });
  it('does not bring another fish to whoever casts again at once', async () => {
    const { a, later } = await pond(); a.ev('cast', [1, 0, 12]); const f = a.fish().at(-1).next; for (let i = 0; i < 9; i++) { a.ev('cast', [1, 0, 12]); expect(a.fish().at(-1).next).toEqual(f); }
    const seen = new Set(); for (let i = 0; i < 9; i++) { later(4000); a.ev('cast', [1, 0, 12]); seen.add(a.fish().at(-1).next.join()); } expect(seen.size).toBeGreaterThan(4);
  });
  it('is sold at the shop alone, once, for what it is worth, and is still there on the next visit', async () => {
    const { room, bank, a, arrive } = await pond(), other = await arrive(K2); await a.catch(); await a.catch(); const bag = await bank.bag(K1), pay = worthAll(bag); expect(bag.length).toBe(2);
    a.say({ t: 'sell' }); await settle(); expect(a.coins().at(-1).no).toBe('far'); room.leave(a.id); const b = await arrive(); expect(b.fish().at(-1).bag).toEqual(bag);
    b.at(PLACES.shop, { h: 0.6 }); b.say({ t: 'sell' }); b.say({ t: 'sell' }); await settle(); expect(await bank.coins(K1)).toBe(pay); expect(b.coins().find(m => m.sold)).toEqual({ t: 'coins', coins: pay, change: pay, sold: 2 }); expect(b.fish().at(-1).bag).toEqual([]);
    b.say({ t: 'sell' }); await settle(); expect(b.coins().at(-1).no).toBe('nofish'); expect(await bank.coins(K1)).toBe(pay); expect(await bank.coins(K2)).toBe(0); expect(other.fish().at(-1).bag).toEqual([]);
  });
  it('is said not to be kept when the bank fails', async () => {
    const bank = memoryBank(), { a } = await pond(bank), warn = console.warn; console.warn = () => {}; bank.addFish = async () => { throw new Error('down'); }; await a.catch(); console.warn = warn; expect(a.fish().at(-1)).toEqual({ t: 'fish', kept: null, no: 'bank' });
  });
});
