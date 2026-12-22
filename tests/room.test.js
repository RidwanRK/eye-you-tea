// The game server's rules for one copy of the campus (server/room.js).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Room, CAPACITY, NEAR, RANGE } from '../server/room.js';
import { Collision } from '../shared/collision.js';
import { encodeStateMessage, decodeSnapshot, decodeMinimap, MSG } from '../shared/protocol.js';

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
  room.message(id, JSON.stringify({ t: 'hello', name, shirt: 3 }));
  room.message(id, state(x, y));
  return { c, id };
}

describe('joining and leaving', () => {
  it('welcomes a newcomer with who is already here, and tells the others', () => {
    const { room } = field();
    const a = arrive(room, 'Anika');
    const c = conn(), id = room.join(c);
    expect(texts(c)[0]).toMatchObject({ t: 'welcome', id, players: [{ id: a.id, name: 'Anika', shirt: 3 }] });
    room.message(id, JSON.stringify({ t: 'hello', name: '  Bilal\u202e  ', shirt: 9999 }));
    expect(texts(a.c).at(-1)).toEqual({ t: 'join', id, name: 'Bilal', shirt: 0 }); // name cleaned, nonsense shirt refused
    room.leave(id);
    expect(texts(a.c).at(-1)).toEqual({ t: 'leave', id });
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

  it('refuses a move faster than a bike, and allows it given the time', () => {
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
    room.message(id, JSON.stringify({ t: 'hello', name: 'A' }));
    room.message(id, state((ax + bx) / 2, (ay + by) / 2));
    expect(room.players.get(id).s).toBe(null);
  });

  it('sends away a player who keeps trying', () => {
    const { room, later } = field(), { id, c } = arrive(room, 'A', 10, 10);
    for (let i = 0; i < 40 && room.players.has(id); i++) { later(50); room.message(id, state(10 + (i % 2 ? 200 : -200), 10)); }
    expect(room.players.has(id)).toBe(false);
    expect(c.closed[0]).toBe(1008);
  });

  it('ignores more than 30 messages a second, and sends away a flood', () => {
    const { room } = field(), { id, c } = arrive(room, 'A', 10, 10), p = room.players.get(id);
    for (let i = 0; i < 40; i++) room.message(id, state(10 + i * 0.01, 10));
    expect(p.s.x).toBeLessThan(10.3); // the ones after 30 were not used
    for (let i = 0; i < 100; i++) room.message(id, state(10, 10));
    expect(c.closed?.[0]).toBe(1008);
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

  it('puts everyone on the map every 2 seconds', () => {
    const { room, later } = field(), a = arrive(room, 'A', 0, 0); arrive(room, 'B', 300, -300);
    room.tick(); later(500); room.tick();
    const maps = a.c.sent.filter(d => d instanceof Uint8Array && d[0] === MSG.MINIMAP).map(decodeMinimap);
    expect(maps.length).toBe(1);
    expect(maps[0].map(e => [e.x, e.y]).sort()).toEqual([[0, 0], [300, -300]].sort());
  });

  it('keeps a tick with 100 players well inside its 66 ms', () => {
    const { room } = field();
    for (let i = 0; i < CAPACITY; i++) arrive(room, 'P' + i, (i % 10) * 15, Math.floor(i / 10) * 15);
    const t0 = performance.now(); for (let i = 0; i < 50; i++) room.tick(); const ms = (performance.now() - t0) / 50;
    console.log(`one tick with ${CAPACITY} players: ${ms.toFixed(2)} ms`);
    expect(ms).toBeLessThan(10);
  });
});
