// Life, weapons and crashes (shared/fight.js, server/fights.js): what a blow does, and what the server does not believe.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Room } from '../server/room.js';
import { memoryBank } from '../server/purse.js';
import { Collision } from '../shared/collision.js';
import { encodeStateMessage, PROTOCOL } from '../shared/protocol.js';
import { MENU, PLACES, SHOPS, BITES, CHEW, wayOf } from '../shared/coins.js';
import { ARMS, FISTS, LIFE, HALF, DOWN, SAFE, OUT, NEWCOMER, HARD, WAKE, crashHarm, level } from '../shared/fight.js';

const settle = () => new Promise(r => setTimeout(r, 0)), num = key => ARMS.findIndex(a => a.key === key) + 1, BAT = num('bat'), LATHI = num('lathi');
function field(col = new Collision()) {
  let t = 1_000_000; const bank = memoryBank(), room = new Room({ col, spawn: { x: 0, y: 0 }, now: () => t, bank }), later = ms => { t += ms; };
  const arrive = (name, x, y, arms = []) => {
    const sent = [], id = room.join({ send: d => sent.push(d), close() {} }), say = m => room.message(id, JSON.stringify(m)), go = (x, y, e = {}) => room.message(id, encodeStateMessage({ x, y, h: 0, a: 0, v: 0, ...e }));
    say({ t: 'hello', v: PROTOCOL, name, shirt: 0 }); go(x, y); const p = room.players.get(id); room.fights.own(p, arms);
    const me = { id, say, go, p, f: room.fights.of(p), all: () => sent.filter(d => typeof d === 'string').map(d => JSON.parse(d)), heard: ev => me.all().filter(m => m.t === 'fight' && m.ev === ev), life: () => me.f.life,
      strike: (q, w = 0) => { say({ t: 'fight', swing: 1, w }); say({ t: 'fight', hit: q.id }); } };
    return me;
  };
  return { room, bank, arrive, later };
}
const pair = (...arms) => { const c = field(), a = c.arrive('A', 10, 10, arms), b = c.arrive('B', 11.2, 10); c.later(NEWCOMER); return { ...c, a, b }; };

describe('a blow', () => {
  it('takes as much life as the weapon does, and those near see it', () => {
    const { a, b, arrive, later } = pair(LATHI), far = arrive('C', 300, 300), near = arrive('D', 40, 10);
    a.strike(b); expect(b.life()).toBe(LIFE - FISTS.harm); later(1000); a.strike(b, LATHI); expect(b.life()).toBe(LIFE - FISTS.harm - ARMS[LATHI - 1].harm);
    for (const w of [a, b, near]) expect(w.heard('harm').at(-1)).toMatchObject({ id: b.id, by: a.id, w: LATHI, life: 85, fell: 0, out: 0, dx: 1, dy: 0 });
    expect(near.heard('swing').length).toBe(2); expect(a.heard('swing')).toEqual([]); expect(far.heard('harm')).toEqual([]);
  });
  it('is not believed without having begun, too soon, from too far, through a wall, or with a weapon that is not theirs', () => {
    const { a, b, later } = pair(), full = () => expect(b.life()).toBe(LIFE);
    a.say({ t: 'fight', hit: b.id }); full(); a.strike(b, BAT); full(); for (const w of [-1, 9, 0.5, '0', null]) { a.strike(b, w); full(); }
    for (const hit of [a.id, 999, '2', null]) { later(1000); a.say({ t: 'fight', swing: 1, w: 0 }); a.say({ t: 'fight', hit }); } full();
    later(1000); a.strike(b); a.strike(b); a.say({ t: 'fight', hit: b.id }); expect(b.life()).toBe(LIFE - FISTS.harm); // one of the three
    later(20000); b.go(16, 10); a.strike(b); expect(b.life()).toBe(LIFE - FISTS.harm);
    const col = new Collision(); col.addWall(10.6, 5, 10.6, 15, 0.05); const w = field(col), c = w.arrive('C', 10, 10), d = w.arrive('D', 11.2, 10); w.later(NEWCOMER); c.strike(d); expect(d.life()).toBe(LIFE);
  });
  it('lands on someone sitting, whose bench is not a wall', () => {
    const col = new Collision(); col.addWall(11.0, 9, 11.0, 11, 0.05); col.addSeat(11.2, 10, 0.45, 0); const { arrive, later } = field(col), a = arrive('A', 10, 10), b = arrive('B', 11.2, 10); later(NEWCOMER);
    a.strike(b); expect(b.life()).toBe(LIFE); later(1000); b.go(11.2, 10, { sit: true }); a.strike(b); expect(b.life()).toBe(LIFE - FISTS.harm);
  });
  it('from a heavy weapon knocks them down as it takes them below half, and they cannot be hit until a while after they are up', () => {
    const { a, b, later } = pair(BAT); let left = LIFE; while (left >= HALF) { later(1000); a.strike(b, BAT); left -= ARMS[BAT - 1].harm; expect(b.life()).toBe(left); expect(b.heard('harm').at(-1).fell).toBe(left < HALF ? 1 : 0); }
    b.say({ t: 'fight', swing: 1, w: 0 }); expect(a.heard('swing')).toEqual([]); // nor strike from the ground
    later(DOWN - 100); a.strike(b, BAT); later(SAFE); a.strike(b, BAT); expect(b.life()).toBe(left); later(ARMS[BAT - 1].every); a.strike(b, BAT); expect(b.life()).toBeLessThan(left);
  });
  it('does not land on newcomers until they strike, nor on anyone in a game', () => {
    const { room, arrive, later } = field(), a = arrive('A', 10, 10), b = arrive('B', 11, 10); a.strike(b); expect(b.life()).toBe(LIFE);
    later(600); b.strike(a); expect(a.life()).toBe(LIFE - FISTS.harm); later(600); a.strike(b); expect(b.life()).toBe(LIFE - FISTS.harm);
    later(1000); b.go(11, 10, { solo: true }); a.strike(b); expect(b.life()).toBe(LIFE - FISTS.harm); expect(room.fights.playing(b.p)).toBe(true);
  });
});

describe('life', () => {
  it('does not come back by itself, and others are told how much there is', () => {
    const { a, b, later } = pair(); a.strike(b); later(3600e3); expect(b.life()).toBe(LIFE - FISTS.harm);
    expect([level(100), level(95), level(50), level(1), level(0)]).toEqual([15, 14, 8, 1, 0]);
    a.strike(b); b.go(11.2, 10, { life: 15 }); expect(b.p.s.life).toBe(14); // not what their game says
  });
  it('comes back by eating what was bought, bite by bite, and no faster than one can eat', async () => {
    const K = 'b'.repeat(32), { room, bank, arrive, later } = field(); await bank.add(K, 1000); const a = arrive('A', 5, 5), i = MENU.findIndex(m => m.name === 'DPS'), it = MENU[i], n = BITES[wayOf(it)], eat = (k = i + 1) => a.say({ t: 'fight', eat: k });
    a.say({ t: 'wallet', key: K }); await settle(); expect(a.heard('life').at(-1).life).toBe(LIFE); a.f.life = 20; eat(); expect(a.life()).toBe(20); // nothing bought
    a.p.s = { ...a.p.s, ...PLACES.shop }; a.say({ t: 'buy', item: i }); await settle(); for (const k of [0, 99, -1, 0.5, '4', null, 1]) eat(k); expect(a.life()).toBe(20);
    for (let k = 0; k < 10; k++) eat(); expect(a.life()).toBeCloseTo(20 + 2 * it.heals / n); // gulped
    for (let k = 0; k < 10; k++) { later(CHEW); eat(); } expect(a.life()).toBeCloseTo(20 + it.heals); expect(a.heard('life').at(-1).life).toBe(20 + it.heals); // all of it, and no more
    a.f.life = 99; a.say({ t: 'buy', item: i }); await settle(); eat(); expect(a.life()).toBe(LIFE); expect(room.size).toBe(1);
  });
  it('is as it was for whoever comes back, for a while', async () => {
    const K = 'c'.repeat(32), { room, arrive, later } = field(), come = async () => { const p = arrive('A', 5, 5); p.say({ t: 'wallet', key: K }); await settle(); return p; };
    const a = await come(); a.f.life = 33; room.leave(a.id); const b = await come(); expect(b.life()).toBe(33); expect(b.heard('life').at(-1).life).toBe(33); room.leave(b.id); later(16 * 60e3); expect((await come()).life()).toBe(LIFE);
  });
  it('runs out: they lie there, and wake up at the Medical Centre with all of it', () => {
    const { room, a, b, later } = pair(num('hockey')); for (let i = 0; i < 4; i++) { a.strike(b, num('hockey')); if (i < 3) { later(DOWN + SAFE); } }
    expect(b.heard('harm').at(-1)).toMatchObject({ out: 1, fell: 1, life: 0 }); b.go(11.2, 10, { down: true }); expect(b.p.s).toMatchObject({ life: 0, down: true });
    later(OUT - 100); room.tick(); expect(b.heard('wake')).toEqual([]); later(200); room.tick(); expect(b.heard('wake')).toEqual([{ t: 'fight', ev: 'wake', x: WAKE.x, y: WAKE.y, h: 0, a: WAKE.a }]);
    b.go(WAKE.x, WAKE.y); expect(b.p.s).toMatchObject({ life: 15 }); expect(b.p.s.x).toBeCloseTo(WAKE.x, 1); expect(b.life()).toBe(LIFE); // that far, at once
  });
  it('is woken up to where there is room to stand, and for the motorbike', () => {
    const col = Collision.fromJSON(JSON.parse(readFileSync(new URL('../data/collision.json', import.meta.url), 'utf8')));
    for (const [x, y] of [[WAKE.x, WAKE.y], [WAKE.bike.x, WAKE.bike.y]]) { expect(col.blocked(x, y, 0.9, 0)).toBe(false); expect(col.floor(x, y, 0.5)).toBeCloseTo(WAKE.h, 2); }
  });
});

describe('a crash', () => {
  const E = Math.PI / 2; // heading east
  it('costs more the harder it is, and a nudge nothing', () => {
    expect(crashHarm(HARD - 0.1)).toBe(0); expect(crashHarm(9)).toBe(13); expect(crashHarm(18)).toBe(35); expect(crashHarm(99, true)).toBeLessThan(LIFE); expect(crashHarm(12, true)).toBeGreaterThan(crashHarm(12));
  });
  it('into a wall hurts the rider and whoever is on the back, and both fall', () => {
    const { room, a, b, later } = pair(); b.go(11.2, 10, { ride: true }); a.say({ t: 'ride', on: b.id }); expect(a.p.on).toBe(b.id);
    later(500); b.go(14, 10, { ride: true, v: 12, a: E }); b.say({ t: 'fight', crash: 12 }); for (const w of [a, b]) { expect(w.life()).toBe(LIFE - crashHarm(12)); expect(w.heard('harm').find(m => m.id === w.id).fell).toBe(1); }
    expect(a.p.on).toBe(0); b.say({ t: 'fight', crash: 12 }); expect(b.life()).toBe(LIFE - crashHarm(12)); expect(room.size).toBe(2);
  });
  it('between two counts for no more than the speeds they were seen at, however fast one says it was', () => {
    const { a, b, later } = pair(); later(1000); a.go(9.8, 10, { ride: true, v: 9, a: E }); a.say({ t: 'fight', crash: 500, with: b.id });
    expect(a.life()).toBe(LIFE - crashHarm(10)); expect(b.life()).toBe(LIFE - crashHarm(10, true)); expect(b.heard('harm').find(m => m.id === b.id)).toMatchObject({ why: 'crash', by: a.id, dx: 1 });
  });
  it('is not believed of people on foot, standing still, or far from each other', () => {
    const { a, b, later } = pair(); a.say({ t: 'fight', crash: 18 }); a.say({ t: 'fight', crash: 18, with: b.id }); for (const crash of [NaN, '18', null]) a.say({ t: 'fight', crash });
    a.go(10, 10, { ride: true, v: 0 }); a.say({ t: 'fight', crash: 18, with: b.id }); later(5000); a.go(60, 10, { ride: true, v: 18, a: E }); a.say({ t: 'fight', crash: 18, with: b.id }); expect(a.life() + b.life()).toBe(2 * LIFE);
  });
});

describe('weapons in the shops', () => {
  it('are dear, dearer the harder they hit, and each is sold somewhere', () => {
    expect(Math.min(...ARMS.map(a => a.price))).toBeGreaterThan(Math.max(...MENU.map(m => m.price))); expect(ARMS.length).toBeLessThanOrEqual(7);
    for (const S of SHOPS) { const own = S.arms.map(w => ARMS[w - 1]).sort((a, b) => a.price - b.price); own.forEach((a, i) => { if (i) expect(a.harm).toBeGreaterThan(own[i - 1].harm); }); }
    expect(SHOPS.flatMap(S => S.arms).sort()).toEqual(ARMS.map((_, i) => i + 1));
  });
  it('knock out sooner the dearer they are, counting the time there is to hit back, and none at once', () => {
    const open = W => (Math.ceil(LIFE / W.harm) - 1 - (W.fells ? 1 : 0)) * W.every, all = [FISTS, ...ARMS].sort((a, b) => a.price - b.price); // whoever has just been knocked down is not hitting back
    all.forEach((W, i) => { if (i) expect(open(W)).toBeLessThan(open(all[i - 1])); expect(Math.ceil(LIFE / W.harm)).toBeGreaterThanOrEqual(4); });
  });
  it('are bought once, at the shop that has them, and kept for the next visit', async () => {
    const K = 'a'.repeat(32), { room, bank, arrive } = field(); await bank.add(K, 1000); const a = arrive('A', 5, 5), coins = () => a.all().filter(m => m.t === 'coins').at(-1), buy = async item => { a.say({ t: 'buy', item }); await settle(); return coins(); };
    a.say({ t: 'wallet', key: K }); await settle(); a.p.s = { ...a.p.s, ...PLACES.rocket }; expect((await buy('bat')).no).toBe('far');
    a.p.s = { ...a.p.s, ...PLACES.shop }; expect(await buy('bat')).toMatchObject({ item: 'bat', coins: 400, change: -600 }); expect((await buy('bat')).no).toBe('have'); expect((await buy('hockey')).no).toBe('poor'); expect(await bank.coins(K)).toBe(400);
    const s = { arm: BAT }; room.fights.check(a.p, s); expect(s.arm).toBe(BAT); room.leave(a.id);
    const b = arrive('A', 5, 5); b.go(5, 5, { arm: BAT }); expect(b.p.s.arm).toBe(0); b.say({ t: 'wallet', key: K }); await settle(); expect(b.all().find(m => m.t === 'arms').list).toEqual([BAT]); b.go(5, 5, { arm: BAT }); expect(b.p.s.arm).toBe(BAT);
  });
});
