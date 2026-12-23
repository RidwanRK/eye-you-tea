// The mini-games on the plaza, as the game server runs them (server/games.js), with a clock that only moves when told.
import { describe, it, expect } from 'vitest';
import { Room } from '../server/room.js';
import { Collision } from '../shared/collision.js';
import { encodeStateMessage, PROTOCOL } from '../shared/protocol.js';
import { RLGL } from '../shared/games/plaza.js';
import * as G from '../shared/games/glass.js';

const conn = () => ({ sent: [], send(d) { this.sent.push(d); }, close() {} });
const events = c => c.sent.filter(d => typeof d === 'string').map(d => JSON.parse(d)).filter(m => m.t === 'game');
const state = (x, y, extra = {}) => encodeStateMessage({ x, y, h: 0, a: 0, v: 0, shirt: 1, ...extra });

function plaza(turn = 0) {
  let t = 1_000_000;
  const room = new Room({ col: new Collision(), spawn: { x: 0, y: 0 }, now: () => t, games: { random: G.rng(7) } });
  room.games.turn = turn; // 0: Red Light, Green Light first; 1: the glass bridge first
  const later = ms => { t += ms; room.tick(); };
  const arrive = (name, x, y) => {
    const c = conn(), id = room.join(c);
    room.message(id, JSON.stringify({ t: 'hello', v: PROTOCOL, name, shirt: 1 }));
    room.message(id, state(x, y));
    return { c, id, at: () => room.players.get(id).s, go: (x, y, extra) => room.message(id, state(x, y, extra)) };
  };
  return { room, later, arrive, now: () => t };
}
// on to the moment a lobby opens
const openLobby = later => { later(0); later(20000); };

describe('Red Light, Green Light', () => {
  it('takes those in the start box when the lobby closes, and nobody else', () => {
    const { room, later, arrive } = plaza();
    const a = arrive('Anika', 51, 0), b = arrive('Bilal', 51, 3), c = arrive('Chandni', 30, 0);
    openLobby(later);
    expect(events(c.c).at(-1)).toMatchObject({ g: 'rlgl', ev: 'lobby' });
    later(RLGL.lobby);
    const start = events(a.c).find(m => m.ev === 'start');
    expect(start.list.map(e => e.id).sort()).toEqual([a.id, b.id].sort());
    expect(new Set(start.list.map(e => e.n)).size).toBe(2); // two different contestant numbers
  });

  it('puts out whoever moves on red after the grace time, and keeps whoever stopped', () => {
    const { room, later, arrive } = plaza();
    const a = arrive('Anika', 51, 0), b = arrive('Bilal', 51, 3);
    openLobby(later); later(RLGL.lobby); later(4000); // the round has begun, on green
    a.go(49, 0, { v: 1.4 }); b.go(49, 3, { v: 1.4 }); // walking on green is fine
    const g = room.games.cur; g.setLight('red', room.now());
    later(300); a.go(48.8, 0); b.go(48.8, 3); // still stopping, within the grace time
    later(500); // judged from here
    later(100); a.go(48.0, 0, { v: 1.4 }); b.go(48.85, 3); // Anika walks on; Bilal only sways
    later(100);
    const outs = events(b.c).filter(m => m.ev === 'out');
    expect(outs).toEqual([expect.objectContaining({ id: a.id, why: 'moved' })]);
  });

  it('puts out a runner on green, and finishes whoever crosses the line', () => {
    const { room, later, arrive } = plaza();
    const a = arrive('Anika', 51, 0), b = arrive('Bilal', 51, 3);
    openLobby(later); later(RLGL.lobby); later(4000);
    room.games.cur.setLight('green', room.now());
    a.go(49, 0, { v: 4.8 }); later(50);
    let t = 0; for (let x = 49; x >= RLGL.finishX - 1; x -= 0.12) { t++; later(100); b.go(x, 3, { v: 1.2 }); room.games.cur.switchAt = Infinity; }
    later(100);
    const ev = events(a.c);
    expect(ev.find(m => m.ev === 'out')).toMatchObject({ id: a.id, why: 'running' });
    expect(ev.find(m => m.ev === 'done')).toMatchObject({ id: b.id, place: 1 });
    expect(ev.find(m => m.ev === 'end')).toBeTruthy(); // nobody left in: the round ends at once
  });

  it('needs two contestants in the public copies', () => {
    const { later, arrive } = plaza();
    const a = arrive('Anika', 51, 0); arrive('Bilal', 30, 0);
    openLobby(later); later(RLGL.lobby);
    expect(events(a.c).at(-1)).toMatchObject({ ev: 'cancel' });
  });
});

describe('private rooms', () => {
  it('play only the glass bridge in a room named for it, soon and with one contestant', () => {
    const { room, later, arrive } = plaza(); room.games.privateRoom('glass');
    const a = arrive('Anika', G.BOOTH.x, G.BOOTH.y);
    later(0); later(5000);
    expect(events(a.c).at(-1)).toMatchObject({ g: 'glass', ev: 'lobby' });
    later(G.TIMES.lobby); // nobody signed up: cancelled, and the next is the bridge again
    later(15000); later(0);
    expect(events(a.c).filter(m => m.ev === 'lobby').map(m => m.g)).toEqual(['glass', 'glass']);
  });
});

describe('the glass bridge', () => {
  const ready = () => {
    const p = plaza(1), a = p.arrive('Anika', G.BOOTH.x, G.BOOTH.y), b = p.arrive('Bilal', G.BOOTH.x + 1, G.BOOTH.y);
    openLobby(p.later);
    return { ...p, a, b };
  };
  const join = (room, who) => room.message(who.id, JSON.stringify({ t: 'game', g: 'glass', join: 1 }));
  const warpOf = who => events(who.c).filter(m => m.ev === 'warp').at(-1);

  it('takes someone at the booth up to the cafeteria roof, and nobody who has not signed up', () => {
    const { room, a, b } = ready();
    join(room, a);
    const w = warpOf(a);
    expect(w).toMatchObject({ h: G.START.h });
    a.go(w.x, w.y, { h: w.h }); expect(a.at().h).toBeCloseTo(G.START.h, 2);
    b.go(w.x + 0.5, w.y, { h: w.h }); expect(b.at().h).toBe(0); // no sign-up, no lift
  });

  it('turns people away from the booth when they are not at it', () => {
    const { room, arrive } = ready(), far = arrive('Chandni', 20, 0);
    join(room, far);
    expect(events(far.c).at(-1)).toMatchObject({ ev: 'no', why: 'far' });
  });

  it('breaks the fragile panel under whoever lands on it, and lets the tempered one hold', () => {
    const { room, later, a, b } = ready();
    for (const p of [a, b]) { join(room, p); const w = warpOf(p); p.go(w.x, w.y, { h: w.h }); }
    later(G.TIMES.lobby); later(G.TIMES.ready);
    const safe = room.games.cur.tempered[0], fragile = 1 - safe;
    const land = (p, side) => { const c = G.centre(G.panel(0, side)); later(600); p.go(c.x, c.y, { h: c.h }); };
    land(a, fragile); land(b, safe); later(70);
    const ev = events(a.c);
    expect(ev).toContainEqual(expect.objectContaining({ ev: 'break', row: 0, side: fragile, id: a.id }));
    expect(ev).toContainEqual(expect.objectContaining({ ev: 'safe', row: 0, side: safe, id: b.id }));
    expect(ev.find(m => m.ev === 'out')).toMatchObject({ id: a.id, why: 'fell' });
    // falling from the bridge to the plaza is allowed for those who were on it
    later(500); a.go(G.centre(G.panel(0, fragile)).x, 0, { h: 6 }); expect(a.at().h).toBeCloseTo(6, 1);
  });

  it('never tells anyone which side holds before it is stood on', () => {
    const { room, later, a, b } = ready();
    for (const p of [a, b]) { join(room, p); const w = warpOf(p); p.go(w.x, w.y, { h: w.h }); }
    later(G.TIMES.lobby); later(G.TIMES.ready); later(1000);
    const all = a.c.sent.filter(d => typeof d === 'string').join('\n');
    expect(all).not.toMatch(/tempered/);
    expect(events(a.c).filter(m => m.ev === 'safe' || m.ev === 'break')).toEqual([]);
  });
});
