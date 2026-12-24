// The game server's rules for one copy of the campus (server/room.js).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Room, CAPACITY, NEAR, RANGE, HISTORY, CHAT_GAP, KEEP_ALIVE } from '../server/room.js';
import { Collision } from '../shared/collision.js';
import { encodeStateMessage, decodeSnapshot, decodeMinimap, MSG, PROTOCOL } from '../shared/protocol.js';

const conn = () => ({ sent: [], closed: null, send(d) { this.sent.push(d); }, close(c, r) { this.closed = [c, r]; } });
const texts = c => c.sent.filter(d => typeof d === 'string').map(d => JSON.parse(d));
const snapshots = c => c.sent.filter(d => d instanceof Uint8Array && d[0] === MSG.SNAPSHOT).map(decodeSnapshot);
const state = (x, y, extra = {}) => encodeStateMessage({ x, y, h: 0, a: 0, v: 1, shirt: 2, ...extra });

// an open field with a clock that only moves when told
function field(capacity) {
  let t = 1_000_000;
  const room = new Room({ col: new Collision(), spawn: { x: 0, y: 0 }, capacity, now: () => t });
  return { room, later: ms => { t += ms; } };
}
function arrive(room, name = 'Ridwan', x = 10, y = 10) {
  const c = conn(), id = room.join(c);
  room.message(id, JSON.stringify({ t: 'hello', v: PROTOCOL, name, shirt: 3 }));
  room.message(id, state(x, y));
  return { c, id };
}

describe('joining and leaving', () => {
  it('welcomes a newcomer with who is already here, and tells the others', () => {
    const { room } = field();
    const a = arrive(room, 'Anika');
    const c = conn(), id = room.join(c);
    expect(texts(c)[0]).toMatchObject({ t: 'welcome', id, players: [{ id: a.id, name: 'Anika', shirt: 3 }] });
    room.message(id, JSON.stringify({ t: 'hello', v: PROTOCOL, name: '  Bilal\u202e  ', shirt: 9999 }));
    expect(texts(a.c).at(-1)).toEqual({ t: 'join', id, name: 'Bilal', shirt: 0 }); // name cleaned, nonsense shirt refused
    room.leave(id);
    expect(texts(a.c).at(-1)).toEqual({ t: 'leave', id });
  });

  it('tells someone who waited on the start screen the names of those who came in meanwhile', () => {
    const { room } = field(), c = conn(), id = room.join(c); // on the start screen: no name yet
    const a = arrive(room, 'Anika');
    expect(texts(c).some(m => m.t === 'join')).toBe(false); // not told then
    room.message(id, JSON.stringify({ t: 'hello', v: PROTOCOL, name: 'Chandni', shirt: 1 }));
    expect(texts(c).find(m => m.t === 'players')).toEqual({ t: 'players', players: [{ id: a.id, name: 'Anika', shirt: 3 }], chat: [] });
  });

  it('sends away a game of another version, asking for a reload', () => {
    const { room } = field(), c = conn(), id = room.join(c);
    room.message(id, JSON.stringify({ t: 'hello', name: 'Old', shirt: 1 }));
    expect(texts(c).at(-1)).toMatchObject({ t: 'bye' });
    expect(texts(c).at(-1).why).toMatch(/reload/);
    expect(room.players.has(id)).toBe(false);
  });

  it(`turns away player ${CAPACITY + 1}`, () => {
    const { room } = field();
    for (let i = 0; i < CAPACITY; i++) expect(room.join(conn())).not.toBe(null);
    const c = conn();
    expect(room.join(c)).toBe(null);
    expect(texts(c)).toEqual([{ t: 'full' }]);
    expect(c.closed[0]).toBe(1013);
  });
});

describe('what the server believes', () => {
  it('ignores positions from someone who has not said who they are', () => {
    const { room } = field(), c = conn(), id = room.join(c);
    room.message(id, state(5, 5));
    expect(room.players.get(id).s).toBe(null);
  });

  it('allows a motorbike at full boost', () => {
    const { room, later } = field(), { id } = arrive(room, 'A', 10, 10), p = room.players.get(id);
    for (let i = 1; i <= 10; i++) { later(100); room.message(id, state(10 + i * 1.8, 10, { ride: true, v: 18 })); }
    expect(p.s.x).toBeCloseTo(28, 1);
  });

  it('refuses a move faster than a motorbike, and allows it given the time', () => {
    const { room, later } = field(), { id } = arrive(room, 'A', 10, 10), p = room.players.get(id);
    later(100); room.message(id, state(110, 10));
    expect(p.s.x).toBeCloseTo(10, 1);
    later(10000); room.message(id, state(110, 10));
    expect(p.s.x).toBeCloseTo(110, 1);
  });

  it('lets a player respawn at the main gate from anywhere', () => {
    const { room, later } = field(), { id } = arrive(room, 'A', 300, 300);
    later(100); room.message(id, state(1, -1));
    expect(room.players.get(id).s.x).toBeCloseTo(1, 1);
  });

  it('refuses a position inside a wall of the real campus', () => {
    const data = JSON.parse(readFileSync(new URL('../data/collision.json', import.meta.url), 'utf8'));
    const room = new Room({ col: Collision.fromJSON(data), spawn: { x: 258.69, y: -68.21 } });
    const [ax, ay, bx, by] = data.walls.find(w => w[6] === null && w[5] === 0 && Math.hypot(w[2] - w[0], w[3] - w[1]) > 4);
    const c = conn(), id = room.join(c);
    room.message(id, JSON.stringify({ t: 'hello', v: PROTOCOL, name: 'A' }));
    room.message(id, state((ax + bx) / 2, (ay + by) / 2));
    expect(room.players.get(id).s).toBe(null);
  });

  it('sends away a player who keeps trying', () => {
    const { room, later } = field(), { id, c } = arrive(room, 'A', 10, 10);
    for (let i = 0; i < 40 && room.players.has(id); i++) { later(50); room.message(id, state(10 + (i % 2 ? 200 : -200), 10)); }
    expect(room.players.has(id)).toBe(false);
    expect(c.closed[0]).toBe(1008);
  });

  it('takes in all a connection held back delivers at once when it recovers, and nobody is sent away for it', () => {
    const { room, later } = field(), { id, c } = arrive(room, 'A', 10, 10), p = room.players.get(id);
    later(30000); // half a minute of running, all of it arriving together
    for (let i = 1; i <= 300; i++) room.message(id, state(10 + i * 0.5, 10));
    expect(c.closed).toBe(null);
    expect(p.s.x).toBeCloseTo(160, 1); // where they are now, not where they were
    later(100); room.message(id, state(160.5, 10)); expect(p.s.x).toBeCloseTo(160.5, 1);
    expect(p.strikes.length).toBe(0);
  });

  it('sends away a flood, and whoever keeps sending too much', () => {
    const { room, later } = field(), a = arrive(room, 'A', 10, 10), b = arrive(room, 'B', 10, 10);
    for (let i = 0; i < 700; i++) room.message(a.id, state(10, 10));
    expect(a.c.closed?.[0]).toBe(1008);
    for (let s = 0; s < 12 && !b.c.closed; s++) { for (let i = 0; i < 60; i++) room.message(b.id, state(10, 10)); later(1000); }
    expect(b.c.closed?.[0]).toBe(1008);
  });

  it('lets a game sent away by a check connect again by itself, but not one sent away by a moderator', () => {
    const { room } = field(), a = arrive(room, 'A'), b = arrive(room, 'B');
    for (let i = 0; i < 700; i++) room.message(a.id, state(10, 10));
    room.kick(b.id, 'removed by a moderator');
    expect(texts(a.c).at(-1)).toMatchObject({ t: 'bye', again: 1 });
    expect(texts(b.c).at(-1).again).toBeUndefined();
  });

  it('passes on at most 30 text messages a second from one player', () => {
    const { room } = field(), a = arrive(room, 'A'), b = arrive(room, 'B');
    for (let i = 0; i < 100; i++) room.message(a.id, JSON.stringify({ t: 'name', name: 'A' + i }));
    expect(texts(b.c).filter(m => m.t === 'name').length).toBeLessThanOrEqual(30);
  });
});

describe('who sees whom', () => {
  it(`sends each player the ${NEAR} nearest within ${RANGE} m, nearest first, and not themselves`, () => {
    const { room } = field(), me = arrive(room, 'Me', 0, 0);
    const others = [];
    for (let i = 1; i <= 45; i++) others.push(arrive(room, 'P' + i, i * 4, 0)); // 4, 8, ... 180 m away
    room.tick();
    const snap = snapshots(me.c).at(-1);
    expect(snap.entries.length).toBe(NEAR);
    expect(snap.entries.map(e => e.id)).toEqual(others.slice(0, NEAR).map(o => o.id));
    expect(snap.entries.every(e => e.id !== me.id)).toBe(true);
    const far = snapshots(others[44].c).at(-1); // the one 180 m out: only those within 150 m of them
    expect(far.entries.every(e => Math.abs(e.s.x - 180) <= RANGE + 0.1)).toBe(true);
  });

  it('dates each state to when it was true, taking out what the network added', () => {
    const { room, later } = field(), { id } = arrive(room, 'A', 10, 10), p = room.players.get(id);
    const clock = 5_000_000, delays = [80, 20, 55, 0, 70, 10, 90, 40, 65, 5, 30]; // ms each message spent on the way
    const ts = [];
    for (let i = 0; i < delays.length; i++) {
      later(i ? 100 - delays[i - 1] + delays[i] : delays[0]); // sent every 100 ms on their clock, arriving unevenly
      room.message(id, encodeStateMessage({ x: 10 + i * 0.5, y: 10, h: 0, a: 0, v: 5 }, clock + i * 100));
      ts.push(p.t);
    }
    const gaps = ts.slice(4).map((t, i, a) => (i ? t - a[i - 1] : 100)); // from the quickest message (the 4th) on
    expect(gaps.every(g => g === 100)).toBe(true);
    expect(ts.every(t => t <= room.now())).toBe(true);
  });

  it('never dates a state later than it arrived, nor before the one before it, whatever stamp it carries', () => {
    const { room, later } = field(), { id } = arrive(room, 'A', 10, 10), p = room.players.get(id);
    let was = p.t;
    for (const stamp of [0, 4e9, 1, 123, 4e9, 77]) {
      later(100); room.message(id, encodeStateMessage({ x: 10, y: 10, h: 0, a: 0, v: 0 }, stamp));
      expect(p.t).toBeLessThanOrEqual(room.now()); expect(p.t).toBeGreaterThan(was); was = p.t;
    }
  });

  it(`sends someone again only once they have moved, or ${KEEP_ALIVE} ms later to say they are still near`, () => {
    const { room, later } = field(), a = arrive(room, 'A', 0, 0), b = arrive(room, 'B', 5, 0);
    const heard = () => snapshots(a.c).map(s => s.entries.length);
    room.tick(); later(67); room.tick(); later(67); room.tick();
    expect(heard()).toEqual([1]); // B, once: nothing new since
    room.message(b.id, state(5.5, 0)); later(67); room.tick();
    expect(heard()).toEqual([1, 1]);
    for (let t = 0; t < KEEP_ALIVE; t += 67) { later(67); room.tick(); }
    expect(heard()).toEqual([1, 1, 1]); // still near
  });

  it('puts everyone on the map every 2 seconds', () => {
    const { room, later } = field(), a = arrive(room, 'A', 0, 0); arrive(room, 'B', 300, -300);
    room.tick(); later(500); room.tick();
    const maps = a.c.sent.filter(d => d instanceof Uint8Array && d[0] === MSG.MINIMAP).map(decodeMinimap);
    expect(maps.length).toBe(1);
    expect(maps[0].map(e => [e.x, e.y]).sort()).toEqual([[0, 0], [300, -300]].sort());
  });

  it('keeps a tick with 100 players well inside its 66 ms', () => {
    const { room, later } = field(), all = [];
    for (let i = 0; i < CAPACITY; i++) all.push(arrive(room, 'P' + i, (i % 10) * 15, Math.floor(i / 10) * 15));
    // as in play: between two ticks, two thirds of them say they have moved (10 a second, against 15 ticks a second)
    const t0 = performance.now();
    for (let k = 0; k < 50; k++) {
      all.forEach((o, i) => { if ((i + k) % 3) room.message(o.id, encodeStateMessage({ x: (i % 10) * 15 + k * 0.1, y: Math.floor(i / 10) * 15, h: 0, a: 0, v: 1.5 }, k * 67)); });
      room.tick(); later(67);
    }
    const ms = (performance.now() - t0) / 50;
    console.log(`one tick with ${CAPACITY} players, and the moves before it: ${ms.toFixed(2)} ms`);
    expect(ms).toBeLessThan(10);
  });
});

describe('games played alone, watched by others', () => {
  const ev = { t: 'game', g: 'sport', k: 'penalties', ev: 'res', T: 12.5, d: [0, 0, 1] };
  const got = c => texts(c).filter(m => m.g === 'sport');
  const tell = (room, id, m) => room.message(id, JSON.stringify(m));

  it('passes what happens on to those near by, said to be from the player, and to nobody else', () => {
    const { room } = field(), a = arrive(room, 'A', 0, 0), b = arrive(room, 'B', 40, 0), far = arrive(room, 'C', RANGE + 20, 0);
    tell(room, a.id, { ...ev, id: 999, more: 'x' });
    expect(got(b.c)).toEqual([{ ...ev, id: a.id }]);
    expect(got(a.c)).toEqual([]); expect(got(far.c)).toEqual([]);
  });

  it('refuses anything but a short list of numbers', () => {
    const { room } = field(), a = arrive(room, 'A', 0, 0), b = arrive(room, 'B', 5, 0);
    for (const bad of [{ d: ['<b>'] }, { d: [null] }, { d: Array(21).fill(0) }, { d: 'x' }, { d: {} }, { k: 'A b' }, { ev: 5 }, { T: 'now' }, { T: null }]) tell(room, a.id, { ...ev, ...bad });
    expect(got(b.c)).toEqual([]);
  });
});

describe('chat', () => {
  const say = (room, id, text) => room.message(id, JSON.stringify({ t: 'chat', text }));
  const lines = c => texts(c).filter(m => m.t === 'chat');

  it('sends a line to everyone in the room, the sender too, with any words', () => {
    const { room } = field(), a = arrive(room, 'Anika'), b = arrive(room, 'Bilal');
    say(room, a.id, '  hello\u202e   damn  everyone ');
    for (const c of [a.c, b.c]) expect(lines(c).at(-1)).toMatchObject({ t: 'chat', id: a.id, name: 'Anika', text: 'hello damn everyone' });
  });

  it('cuts a long line, and ignores empty ones and lines from someone with no name yet', () => {
    const { room } = field(), a = arrive(room, 'A'), c = conn(), id = room.join(c);
    say(room, a.id, 'x'.repeat(500));
    expect(lines(a.c).at(-1).text.length).toBe(140);
    say(room, id, 'hi'); say(room, a.id, '   ');
    expect(lines(a.c).length).toBe(1);
  });

  it('refuses lines that come too fast, and lets them through given time', () => {
    const { room, later } = field(), a = arrive(room, 'A');
    say(room, a.id, 'one'); say(room, a.id, 'two');
    expect(lines(a.c).map(l => l.text)).toEqual(['one']);
    expect(texts(a.c).at(-1)).toEqual({ t: 'chat-no', why: 'slow' });
    later(CHAT_GAP); say(room, a.id, 'three');
    expect(lines(a.c).map(l => l.text)).toEqual(['one', 'three']);
  });

  it('allows five lines in ten seconds, not six', () => {
    const { room, later } = field(), a = arrive(room, 'A');
    for (let i = 0; i < 6; i++) { say(room, a.id, `line ${i}`); later(CHAT_GAP); }
    expect(lines(a.c).length).toBe(5);
  });

  it(`gives a newcomer the last ${HISTORY} lines`, () => {
    const { room, later } = field(), a = arrive(room, 'A');
    for (let i = 0; i < HISTORY + 5; i++) { later(10_000); say(room, a.id, `line ${i}`); }
    const c = conn(); room.join(c);
    const chat = texts(c)[0].chat;
    expect(chat.length).toBe(HISTORY);
    expect(chat.at(-1)).toMatchObject({ id: a.id, name: 'A', text: `line ${HISTORY + 4}` });
  });

  it('lets the game announce, and a moderator mute someone', () => {
    const { room, later } = field(), a = arrive(room, 'A'), b = arrive(room, 'B');
    room.announce('Anika won Ring Road');
    expect(lines(b.c).at(-1)).toMatchObject({ id: 0, name: '', text: 'Anika won Ring Road' });
    expect(room.mute(a.id)).toBe(true);
    later(CHAT_GAP); say(room, a.id, 'still here');
    expect(lines(b.c).length).toBe(1);
    expect(texts(a.c).at(-1)).toEqual({ t: 'chat-no', why: 'muted' });
    expect(room.mute(999)).toBe(false);
  });
});
