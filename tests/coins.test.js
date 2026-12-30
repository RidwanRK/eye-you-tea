// Coins and the shop: kept, paid out and spent by the server alone (server/purse.js, shared/coins.js).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Room } from '../server/room.js';
import { memoryBank } from '../server/purse.js';
import { Collision } from '../shared/collision.js';
import { STONE, MENU, PLACES, REWARDS, SHOPS } from '../shared/coins.js';
import { encodeState, decodeState, encodeStateMessage, PROTOCOL } from '../shared/protocol.js';
import * as G from '../shared/games/glass.js';
import { SPOT } from '../src/games/penalties.js';
import { NET_SPOT } from '../src/games/nets.js';
import { FRONT } from '../src/shop.js';
import { frame } from '../src/cds.js';
import { rocket, FLOOR } from '../src/rocket.js';
import { ccw } from '../src/util.js';

const K1 = 'a'.repeat(32), K2 = 'b'.repeat(32), settle = () => new Promise(r => setTimeout(r, 0));
function campus(bank = memoryBank()) {
  let t = 1_000_000; const room = new Room({ col: new Collision(), spawn: { x: 0, y: 0 }, now: () => t, bank, games: { min: 1 } });
  const arrive = async (key = K1, name = 'A') => {
    const sent = [], id = room.join({ send: d => sent.push(d), close() {} }), say = m => room.message(id, typeof m === 'object' && !(m instanceof Uint8Array) ? JSON.stringify(m) : m);
    say({ t: 'hello', v: PROTOCOL, name, shirt: 0 }); if (key) say({ t: 'wallet', key }); await settle();
    const w = { id, say, p: room.players.get(id), heard: () => sent.filter(d => typeof d === 'string').map(d => JSON.parse(d)), coins: () => w.heard().filter(m => m.t === 'coins'),
      go: (at, o = {}) => { t += 20000; say(encodeStateMessage({ x: at.x, y: at.y, h: 0, a: 0, v: 0, ...o })); },
      ev: (k, ev, d = []) => say({ t: 'game', g: 'sport', k, ev, T: 1, d }),
      kick: (res = 0) => { for (const e of ['set', 'run', 'go']) w.ev('penalties', e); w.ev('penalties', 'res', [res, 0, 0]); },
      ball: (runs, out = 0) => { for (const e of ['next', 'bowl', 'swing', 'hit']) w.ev('nets', e); w.ev('nets', 'res', [runs, out]); } };
    return w;
  };
  return { room, bank, arrive, later: ms => { t += ms; } };
}

describe('winning coins', () => {
  it('pays for goals and runs, and tells the player', async () => {
    const { bank, arrive } = campus(), a = await arrive(); expect(a.coins()).toEqual([{ t: 'coins', coins: 0, stones: 0, change: 0 }]);
    a.go(PLACES.penalties, { solo: true }); a.kick(0); a.kick(1); await settle(); expect(await bank.coins(K1)).toBe(REWARDS.goal);
    a.go(PLACES.nets, { solo: true }); a.ball(6); a.ball(4, 1); a.ball(0); await settle();
    expect(a.coins().at(-1)).toEqual({ t: 'coins', coins: REWARDS.goal + 6 * REWARDS.run, change: 6 * REWARDS.run });
  });
  it('does not pay for what the game could not have given', async () => {
    const { bank, arrive } = campus(), a = await arrive();
    a.go({ x: 0, y: 0 }, { solo: true }); a.kick();                             // somewhere else
    a.go(PLACES.penalties); a.kick();                                           // not in a game
    a.go(PLACES.penalties, { solo: true }); a.ev('penalties', 'res', [0, 0, 0]); // no kick
    a.ev('penalties', 'set'); a.ev('penalties', 'res', [0, 0, 0]);
    a.go(PLACES.nets, { solo: true }); for (const r of [1000, 5, 3, -6, 0.5]) a.ball(r);
    a.say({ t: 'coins', coins: 999, change: 999 }); a.say({ t: 'wallet', key: K1, coins: 999 });
    await settle(); expect(await bank.coins(K1)).toBe(0);
  });
  it('pays once a kick, and no faster than it can be played', async () => {
    const { bank, arrive, later } = campus(), a = await arrive(); a.go(PLACES.penalties, { solo: true });
    a.kick(); a.ev('penalties', 'res', [0, 0, 0]); await settle(); expect(await bank.coins(K1)).toBe(5);
    for (let i = 0; i < 9; i++) a.kick(); await settle(); expect(await bank.coins(K1)).toBe(20); // what a stuck connection may bring at once
    later(3500); a.kick(); a.kick(); await settle(); expect(await bank.coins(K1)).toBe(25);
  });
  it('pays each glass panel that holds, once', async () => {
    const { room, bank, arrive, later } = campus(), a = await arrive(); a.go(G.BOOTH); a.say({ t: 'game', g: 'glass', join: 1 });
    for (let i = 0; i < 400 && !room.games.cur; i++) { later(100); room.tick(); }
    const c = room.games.cur, on = q => { later(1000); a.say(encodeStateMessage({ ...q, a: 0, v: 0 })); };
    on(G.startSpot(0)); later(G.TIMES.ready); room.tick(); expect(c.phase).toBe('play');
    for (const row of [0, 0, 1]) on(G.centre(G.panel(row, c.tempered[row]))); room.tick(); await settle(); expect(await bank.coins(K1)).toBe(2 * REWARDS.glass);
    on(G.centre(G.panel(2, 1 - c.tempered[2]))); await settle(); expect(await bank.coins(K1)).toBe(2 * REWARDS.glass);
  });
});

describe('the shop', () => {
  const rich = async n => { const c = campus(); await c.bank.add(K1, n); const a = await c.arrive(); return { ...c, a }; };
  it('takes its own price, and hands over what was bought', async () => {
    const { a, bank } = await rich(100); a.go(PLACES.shop, { h: 0.6 }); a.p.s ??= null;
    a.p.s = { ...decodeState(encodeState({})), x: PLACES.shop.x, y: PLACES.shop.y, h: 0.6 }; a.say({ t: 'buy', item: 6, price: 0 }); await settle();
    expect(a.coins().at(-1)).toEqual({ t: 'coins', coins: 10, change: -90, item: 6 }); expect(await bank.coins(K1)).toBe(10);
    a.say({ t: 'buy', item: 2 }); await settle(); expect(a.coins().at(-1)).toEqual({ t: 'coins', no: 'poor' }); expect(await bank.coins(K1)).toBe(10);
  });
  it('sells nothing from afar, nothing that is not on the menu, and one thing at a time', async () => {
    const { a, bank } = await rich(20); a.go({ x: 0, y: 0 }); a.say({ t: 'buy', item: 0 }); await settle(); expect(a.coins().at(-1).no).toBe('far');
    a.p.s = { ...a.p.s, x: PLACES.shop.x, y: PLACES.shop.y, h: 0.6 };
    for (const item of [-1, 8, 0.5, '0', null, 'price']) a.say({ t: 'buy', item }); await settle(); expect(await bank.coins(K1)).toBe(20);
    a.say({ t: 'buy', item: 0 }); a.say({ t: 'buy', item: 0 }); await settle(); expect(await bank.coins(K1)).toBe(10); expect(a.coins().some(m => m.no === 'busy')).toBe(true);
  });
  it('sells at each shop only what that shop has', async () => {
    const { a, bank } = await rich(500), be = ({ x, y, h }) => { a.p.s = { ...decodeState(encodeState({})), x, y, h }; }, buy = async item => { a.say({ t: 'buy', item }); await settle(); return a.coins().at(-1); };
    be(PLACES.rocket); expect((await buy(6)).no).toBe('far'); expect((await buy('stone')).no).toBe('far'); a.say({ t: 'sell' }); await settle(); expect(a.coins().at(-1).no).toBe('far'); expect(await bank.coins(K1)).toBe(500);
    expect(await buy(14)).toMatchObject({ item: 14, change: -120 }); be(PLACES.shop); expect((await buy(14)).no).toBe('far'); expect((await buy(8)).no).toBe('far'); expect(await bank.coins(K1)).toBe(380);
  });
  it('sells at the Rocket too, on its own step', async () => {
    const { a, bank } = await rich(20), { x, y, h } = PLACES.rocket; a.p.s = { ...decodeState(encodeState({})), x, y, h };
    a.say({ t: 'buy', item: 0 }); await settle(); expect(a.coins().at(-1)).toMatchObject({ coins: 10, item: 0 });
    a.p.s = { ...a.p.s, x: x + 4 }; a.say({ t: 'buy', item: 0 }); await settle(); expect(a.coins().at(-1).no).toBe('far'); expect(await bank.coins(K1)).toBe(10);
  });
  it('can be walked up to at the Rocket, but not into', () => {
    const col = Collision.fromJSON(JSON.parse(readFileSync(new URL('../data/collision.json', import.meta.url), 'utf8'))), { x, y, h } = PLACES.rocket;
    expect(col.blocked(x, y, 0.33, h)).toBe(false); expect(col.floor(x, y, 0)).toBeCloseTo(h, 5); expect(col.blocked(56.2, 92.56, 0.33, h)).toBe(true);
  });
  it('shows food to others only in the hand that bought it, and for a while', async () => {
    const { a, room, arrive, later } = await rich(20), b = await arrive(K2, 'B'), at = { x: PLACES.shop.x, y: PLACES.shop.y, h: 0.6 };
    a.p.s = { ...decodeState(encodeState({})), ...at }; a.say({ t: 'buy', item: 0 }); await settle();
    a.go(PLACES.shop, { food: 1 }); b.go(PLACES.shop, { food: 1 }); expect(a.p.s.food).toBe(1); expect(b.p.s.food).toBe(0);
    a.go(PLACES.shop, { food: 7 }); expect(a.p.s.food).toBe(0); later(16 * 60e3); a.go(PLACES.shop, { food: 1 }); expect(a.p.s.food).toBe(0); expect(room.size).toBe(2);
  });
});

describe('stones for the glass bridge', () => {
  const at = { x: PLACES.shop.x, y: PLACES.shop.y, h: 0.6 };
  // someone with so many stones, on the start deck of a match being played
  const playing = async (stones, bank = memoryBank()) => {
    await bank.add(K1, 1000); for (let i = 0; i < stones; i++) await bank.buyStone(K1, 0, 9);
    const c = campus(bank), a = await c.arrive(); a.go(G.BOOTH); a.say({ t: 'game', g: 'glass', join: 1 });
    for (let i = 0; i < 400 && !c.room.games.cur; i++) { c.later(100); c.room.tick(); }
    const m = c.room.games.cur, on = q => { c.later(1000); a.say(encodeStateMessage({ ...q, a: 0, v: 0 })); };
    const start = () => { c.later(G.TIMES.ready); c.room.tick(); }, land = () => { c.later(G.TOSS * 1000 + 10); c.room.tick(); };
    const toss = async (row, side) => { a.say({ t: 'game', g: 'glass', stone: 1, row, side }); await settle(); }, ev = e => a.heard().filter(x => x.t === 'game' && x.ev === e);
    on(G.startSpot(0)); return { ...c, a, m, on, start, land, toss, ev, left: async () => (await bank.all(K1)).stones };
  };
  it('are sold up to as many as one may have, and kept for the next visit', async () => {
    const c = campus(); await c.bank.add(K1, 1000); const a = await c.arrive(); a.p.s = { ...decodeState(encodeState({})), ...at };
    a.say({ t: 'buy', item: 'stone' }); await settle(); expect(a.coins().at(-1)).toEqual({ t: 'coins', coins: 1000 - STONE.price, stones: 1, change: -STONE.price, item: 'stone' });
    for (let i = 1; i <= STONE.max; i++) { a.say({ t: 'buy', item: 'stone' }); await settle(); }
    expect(a.coins().at(-1)).toEqual({ t: 'coins', no: 'full' }); expect(await c.bank.all(K1)).toEqual({ coins: 1000 - STONE.max * STONE.price, stones: STONE.max });
    c.room.leave(a.id); expect((await c.arrive()).coins()[0].stones).toBe(STONE.max);
  });
  it('are not sold to the poor or from afar', async () => {
    const c = campus(); await c.bank.add(K1, STONE.price - 1); const a = await c.arrive(); a.go({ x: 0, y: 0 });
    a.say({ t: 'buy', item: 'stone' }); await settle(); expect(a.coins().at(-1).no).toBe('far');
    a.p.s = { ...a.p.s, ...at }; a.say({ t: 'buy', item: 'stone' }); await settle(); expect(a.coins().at(-1).no).toBe('poor'); expect((await c.bank.all(K1)).stones).toBe(0);
  });
  it('find out whether a panel of the next row holds, once they get there, and nobody falls or is paid', async () => {
    const p = await playing(2); p.start(); const [s0, s1] = p.m.tempered, coins = await p.bank.coins(K1);
    await p.toss(0, s0); expect(p.ev('stone').at(-1)).toMatchObject({ id: p.a.id, row: 0, side: s0 }); expect(p.ev('safe')).toEqual([]);
    expect(JSON.stringify(p.ev('stone'))).not.toMatch(/safe|broken|holds/); // the answer comes with the landing
    p.land(); expect(p.ev('safe').at(-1)).toMatchObject({ row: 0, side: s0 }); expect(await p.left()).toBe(1); expect(p.a.coins().at(-1)).toMatchObject({ stones: 1, change: 0 });
    p.on(G.centre(G.panel(0, s0))); await p.toss(1, 1 - s1); p.land(); expect(p.ev('break').at(-1)).toMatchObject({ row: 1, side: 1 - s1 });
    expect(p.m.who.get(p.a.id).st).toBe('in'); expect(await p.left()).toBe(0); expect(await p.bank.coins(K1)).toBe(coins + REWARDS.glass); // for row 0, stood on
    p.on(G.centre(G.panel(1, s1))); await p.toss(2, 0); expect(p.ev('nostone').at(-1).why).toBe('none');
  });
  it('are not used up by a throw that cannot be made', async () => {
    const p = await playing(3); await p.toss(0, 0); expect(p.ev('nostone').at(-1).why).toBe('late'); // before the start
    p.start(); for (const [row, side] of [[1, 0], [-1, 0], [15, 0], [0, 2], [0.5, 0], ['0', 0], [0, null]]) await p.toss(row, side);
    expect(p.ev('stone')).toEqual([]); expect(await p.left()).toBe(3);
    await p.toss(0, 0); await p.toss(0, 1); expect(await p.left()).toBe(2); // one is on its way there already
    p.land(); await p.toss(0, 1); expect(await p.left()).toBe(2); expect(p.ev('stone').length).toBe(1); // known now
  });
  it('are given back if the match has moved on while the bank was asked', async () => {
    const bank = memoryBank(), p = await playing(1, bank); p.start(); const use = bank.useStone;
    bank.useStone = async k => { p.m.reveal(0, 0, 0); return use(k); };
    await p.toss(0, 0); expect(p.ev('nostone').at(-1).why).toBe('late'); expect(await p.left()).toBe(1); expect(p.a.coins().at(-1).stones).toBe(1);
  });
  it('fly from the hand to the middle of the panel', () => {
    const to = G.panel(0, 1), L = G.toss(G.startSpot(0), to), end = G.along(L, G.TOSS), c = G.centre(to);
    for (const k of ['x', 'y', 'h']) expect(end[k]).toBeCloseTo(c[k], 6);
    expect(G.rowAt(c.x, c.y, c.h)).toBe(0); expect(G.rowAt(57.2, 0, G.START.h)).toBe(-1); expect(G.rowAt(c.x, c.y, 0)).toBe(null);
  });
});

describe('whose coins they are', () => {
  it('are the same after leaving, are in every tab, and stay with their key', async () => {
    const { room, arrive } = campus(), a = await arrive(K1), b = await arrive(K1), c = await arrive(K2, 'C');
    a.go(PLACES.penalties, { solo: true }); a.kick(); await settle(); expect(b.coins().at(-1).coins).toBe(5); expect(c.coins().at(-1).coins).toBe(0);
    a.say({ t: 'wallet', key: K2 }); expect(a.p.wallet).toBe(K1); room.leave(a.id); room.leave(b.id);
    expect((await arrive(K1)).coins()).toEqual([{ t: 'coins', coins: 5, stones: 0, change: 0 }]);
    expect(JSON.stringify(c.heard())).not.toContain(K1); // nobody is told anyone's key
  });
  it('are not lost to a bad key or a bank that fails', async () => {
    const down = async () => { throw new Error('down'); }, { arrive } = campus({ coins: down, add: down, spend: down, all: down, buyStone: down, useStone: down, returnStone: down }), warn = console.warn; console.warn = () => {};
    const a = await arrive(); a.p.s = { ...decodeState(encodeState({})), x: PLACES.shop.x, y: PLACES.shop.y, h: 0.6 }; a.say({ t: 'buy', item: 1 }); await settle(); console.warn = warn;
    expect(a.coins()).toEqual([{ t: 'coins', no: 'bank' }]);
    for (const key of ['', 'x', 5, null, 'A'.repeat(32)]) expect((await campus().arrive(key || 'no')).p.wallet).toBe('');
  });
});

describe('the menu and the places', () => {
  it('are the eight things asked for in the CDS, and stationery, tea and coffee at the Rocket', () => {
    const names = i => SHOPS[i].items.map(n => MENU[n].name); expect(MENU.length).toBeLessThanOrEqual(15); // four bits
    expect(names(1)).toEqual(['Dudh cha', 'Rong cha', 'Coffee', 'Pen', 'Pencil', 'Khata (notebook)', 'File', 'Scale (ruler)', 'Calculator']);
    expect(names(0)).toEqual(['Dudh cha', 'Rong cha', 'Chaap rice', 'DPS', 'Khichuri chaap', 'Chicken fry', 'Meat box', 'Pasta']);
    for (const m of MENU) { expect(Number.isInteger(m.price) && m.price > 0).toBe(true); expect(!!m.heals).toBe(!m.kept); }
    const food = MENU.filter(m => m.heals).sort((a, b) => a.price - b.price); food.forEach((m, i) => { if (i) expect(m.heals).toBeGreaterThan(food[i - 1].heals); expect(m.heals).toBeLessThanOrEqual(100); });
  });
  it('are where the games and the counter are', () => {
    const near = (p, x, y) => expect(Math.hypot(p.x - x, p.y - y)).toBeLessThan(0.05), data = JSON.parse(readFileSync(new URL('../data/campus.json', import.meta.url), 'utf8'));
    near(PLACES.penalties, SPOT.x, SPOT.y); near(PLACES.nets, NET_SPOT.x, NET_SPOT.y); near(PLACES.shop, ...frame(ccw(data.buildings.find(b => b.kind === 'student').poly)).at(...FRONT));
    near(PLACES.rocket, ...rocket(data.kiosk).front); expect(PLACES.rocket.h).toBe(FLOOR);
  });
  it('carries every food in the same 16 bytes, but not along with an emote', () => {
    for (let food = 0; food < 16; food++) { const b = encodeState({ food, sit: true }); expect(b.length).toBe(16); expect(decodeState(b)).toMatchObject({ food, emote: 0, sit: true, ride: false }); }
    expect(decodeState(encodeState({ food: 3, emote: 2 }))).toMatchObject({ food: 0, emote: 2 });
  });
});
