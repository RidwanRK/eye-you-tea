// What someone with a modified game might try against the server and the other players (server/room.js, server/games.js,
// server/purse.js, server/guard.js).
import { describe, it, expect } from 'vitest';
import { Room, SHARE, IDLE } from '../server/room.js';
import { memoryBank } from '../server/purse.js';
import { sameSite, network } from '../server/guard.js';
import { Collision } from '../shared/collision.js';
import { encodeStateMessage, PROTOCOL } from '../shared/protocol.js';
import { PLACES, REWARDS } from '../shared/coins.js';
import { LINE } from '../shared/games/plaza.js';
import * as G from '../shared/games/glass.js';
import { cleanName } from '../shared/names.js';

const K1 = 'a'.repeat(32), settle = () => new Promise(r => setTimeout(r, 0));
const texts = c => c.sent.filter(d => typeof d === 'string').map(d => JSON.parse(d));
function field(o = {}) {
  let t = 1_000_000; const room = new Room({ col: new Collision(), spawn: { x: 0, y: 0 }, now: () => t, ...o });
  const arrive = (name, x = 10, y = 10, { key = '', wallet = '', ...extra } = {}) => {
    const c = { sent: [], closed: null, send(d) { this.sent.push(d); }, close(code, why) { this.closed = [code, why]; } }, id = room.join(c, key);
    const say = m => room.message(id, JSON.stringify(m)), go = (x, y, e = {}) => room.message(id, encodeStateMessage({ x, y, h: 0, a: 0, v: 0, ...e }));
    say({ t: 'hello', v: PROTOCOL, name, shirt: 0 }); if (wallet) say({ t: 'wallet', key: wallet }); go(x, y, extra);
    return { c, id, say, go, at: () => room.players.get(id)?.s, heard: k => texts(c).filter(m => m.t === k) };
  };
  return { room, arrive, later: ms => { t += ms; } };
}

describe('messages made up to harm others', () => {
  it('an event no game has is passed to nobody: "warp" would move everyone near', () => {
    const { arrive } = field(), a = arrive('A'), b = arrive('B');
    for (const m of [{ k: 'x', ev: 'warp', d: [] }, { k: 'penalties', ev: 'warp', d: [] }, { k: 'constructor', ev: 'name', d: [] }, { k: 'penalties', ev: 'set', d: [1] }, { k: 'penalties', ev: 'set', d: [1, 1e300] }]) a.say({ t: 'game', g: 'sport', T: 1, ...m });
    expect(b.heard('game').filter(m => m.g === 'sport')).toEqual([]);
  });
  it('events and names go on to others at a pace, however many are sent', () => {
    const { arrive, later } = field(), a = arrive('A'), b = arrive('B'); b.c.sent.length = 0;
    for (let s = 0; s < 60; s++) { for (let i = 0; i < 14; i++) { a.say({ t: 'game', g: 'sport', k: 'penalties', ev: 'hold', T: 1, d: [] }); a.say({ t: 'name', name: `N${s}-${i}` }); } later(1000); }
    expect(a.c.closed).toBe(null); expect(b.heard('game').length).toBeLessThanOrEqual(60 * 6 + 60); expect(b.heard('name').length).toBeLessThanOrEqual(26);
  });
  it('a huge message gets its sender sent away', () => {
    const { room, arrive } = field(), a = arrive('A'), b = arrive('B');
    room.message(a.id, 'x'.repeat(5000)); room.message(b.id, new Uint8Array(5000)); expect(a.c.closed[0]).toBe(1008); expect(b.c.closed[0]).toBe(1008);
  });
  it('a name cannot be made of characters nobody sees', () => { for (const s of ['\u3164', '\u2800\u2800', '\u00ad\u061c', '\u115f\u1160']) expect(cleanName(s)).toBe(''); expect(cleanName('রিদওয়ান')).toBe('রিদওয়ান'.normalize('NFC')); });
});

describe('taking up places', () => {
  it(`gives at most ${SHARE} places in a copy of the campus to one network`, () => {
    const { room } = field(), join = from => { const c = { sent: [], send(d) { this.sent.push(d); }, close(code) { this.closed = code; } }; return [room.join(c, '', from), c]; };
    for (let i = 0; i < SHARE; i++) expect(join('1.2.3.4')[0]).not.toBe(null);
    const [id, c] = join('1.2.3.4'); expect(id).toBe(null); expect(c.closed).toBe(1013); // sent on to the next copy
    expect(join('5.6.7.8')[0]).not.toBe(null); expect(join('')[0]).not.toBe(null);
  });
  it('lets go of a connection nothing is heard from, and keeps one that only pings', () => {
    const { room, arrive, later } = field(), a = arrive('A'), b = arrive('B');
    for (let t = 0; t <= IDLE + 5000; t += 5000) { later(5000); b.say({ t: 'ping', c: 1 }); room.tick(); }
    expect(a.c.closed[0]).toBe(1008); expect(room.players.has(b.id)).toBe(true);
  });
});

describe('moving as no one can', () => {
  it('many small jumps at once go no further than one', () => {
    const { arrive, later } = field(), a = arrive('A', 10, 10); later(100);
    for (let i = 1; i <= 20; i++) a.go(10 + i * 2.9, 10); expect(a.at().x).toBeLessThan(16);
  });
  it('nor do they add up, a few every moment', () => {
    const { arrive, later } = field(), a = arrive('A', 10, 10); let x = 10;
    for (let s = 0; s < 40; s++) { later(50); a.go(x + 2.9, 10); x = a.at()?.x ?? x; } expect(x).toBeLessThan(10 + 21 * 2 + 4);
  });
});

describe('cheating on the glass bridge', () => {
  const match = () => {
    const f = field(), [a, b] = ['A', 'B'].map(n => { const w = f.arrive(n, G.BOOTH.x, G.BOOTH.y); w.say({ t: 'game', g: 'glass', join: 1 }); return w; });
    const run = ms => { for (let k = 0; k < ms; k += 100) { f.later(100); f.room.tick(); } }, ev = (w, e) => w.heard('game').filter(m => m.ev === e);
    run(LINE.call + 300); for (const w of [a, b]) { const to = ev(w, 'warp').at(-1); w.go(to.x, to.y, { h: to.h }); }
    return { ...f, a, b, run, ev };
  };
  const fly = m => { for (let x = 56; x > 10; x -= 1) { m.run(100); m.a.go(x, 0, { h: 13.6 }); } m.a.go(12, 0, { h: G.FINISH.h }); m.run(200); };
  it('nobody is across who flew over glass nobody knew', () => { const m = match(); m.run(G.TIMES.ready); fly(m); expect(m.ev(m.b, 'done')).toEqual([]); expect(m.ev(m.a, 'warp').length).toBeGreaterThan(1); });
  it('nor who did so before the start', () => { const m = match(); fly(m); m.run(G.TIMES.ready); expect(m.ev(m.b, 'done')).toEqual([]); });
});

describe('coins made faster than anyone can win them', () => {
  const kick = w => { for (const e of ['set', 'run', 'go']) w.say({ t: 'game', g: 'sport', k: 'penalties', ev: e, T: 1, d: [] }); w.say({ t: 'game', g: 'sport', k: 'penalties', ev: 'res', T: 1, d: [0, 0, 0] }); };
  it('neither many tabs, many copies of the campus nor connecting again bring more', async () => {
    const bank = memoryBank(), at = PLACES.penalties;
    for (let c = 0; c < 3; c++) { const { arrive } = field({ bank }); for (let i = 0; i < 5; i++) { const w = arrive('A', at.x, at.y, { wallet: K1, solo: true }); for (let k = 0; k < 4; k++) kick(w); } }
    await settle(); expect(await bank.coins(K1)).toBe(4 * REWARDS.goal);
  });
  it('nor fish', async () => {
    const bank = memoryBank(), at = PLACES.fishing; let n = 0;
    for (let i = 0; i < 40; i++) { const { arrive } = field({ bank }), w = arrive('A', at.x, at.y, { wallet: K1, solo: true }); for (const [ev, d] of [['cast', [1, 0, 12]], ['hook', [0, 1]], ['land', [0, 1]]]) w.say({ t: 'game', g: 'sport', k: 'fishing', ev, T: 1, d }); await settle(); n += w.heard('fish').filter(m => m.kept).length; }
    expect(n).toBeGreaterThan(3); expect(n).toBeLessThanOrEqual(15);
  });
});

describe('moderators', () => {
  it('keep someone sent away out for a while, though they reload the page, and nobody else', () => {
    const { room, arrive, later } = field(), key = 'k'.repeat(32), a = arrive('A', 1, 1, { key, wallet: K1 }); room.remove(a.id, 'removed by a moderator'); expect(a.c.closed[0]).toBe(1008);
    expect(room.players.has(arrive('A', 1, 1, { key }).id)).toBe(false); expect(room.players.has(arrive('A', 1, 1, { wallet: K1 }).id)).toBe(false); expect(room.players.has(arrive('B').id)).toBe(true);
    later(11 * 60e3); expect(room.players.has(arrive('A', 1, 1, { key, wallet: K1 }).id)).toBe(true);
  });
  it('mute someone who then reloads the page', () => {
    const { room, arrive } = field(), a = arrive('A', 1, 1, { wallet: K1 }); room.mute(a.id); room.leave(a.id);
    const b = arrive('A', 1, 1, { wallet: K1 }); b.say({ t: 'chat', text: 'hi' }); expect(b.heard('chat')).toEqual([]); expect(b.heard('chat-no').at(-1).why).toBe('muted');
  });
});

describe('who may connect', () => {
  const ask = (url, Origin) => sameSite(new URL(url), Origin ?? null);
  it('the game itself, and programs, but no page of another site', () => {
    expect(ask('https://game.example/ws', 'https://game.example')).toBe(true); expect(ask('https://game.example/ws')).toBe(true);
    for (const o of ['https://evil.example', 'null', '', 'https://game.example.evil.com', 'http://localhost:5173']) expect(ask('https://game.example/ws', o)).toBe(false);
    expect(ask('http://localhost:8787/ws', 'http://localhost:5173')).toBe(true);
  });
  it('counts a home by its IPv6 network, not by each of its addresses', () => {
    expect(network('2001:db8:1:2:3:4:5:6')).toBe(network('2001:db8:1:2::9')); expect(network('2001:db8::1')).toBe('2001:db8:0:0'); expect(network('2001:db8:1:3::1')).not.toBe(network('2001:db8:1:2::1')); expect(network('9.8.7.6')).toBe('9.8.7.6'); expect(network(null)).toBe('');
  });
});
