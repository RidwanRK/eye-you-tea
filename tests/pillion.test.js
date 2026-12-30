// Riding on the back of someone else's motorbike: the server's side of it (server/room.js), and where a passenger
// gets off (shared/sim.js).
import { describe, it, expect } from 'vitest';
import { Room } from '../server/room.js';
import { Collision } from '../shared/collision.js';
import { stepOff } from '../shared/sim.js';
import { PILLION } from '../shared/pillion.js';
import { BOOTH } from '../shared/games/glass.js';
import { encodeStateMessage, decodeSnapshot, MSG, PROTOCOL } from '../shared/protocol.js';

const conn = () => ({ sent: [], closed: null, send(d) { this.sent.push(d); }, close(c, r) { this.closed = [c, r]; } });
const texts = c => c.sent.filter(d => typeof d === 'string').map(d => JSON.parse(d));
const rides = c => texts(c).filter(m => m.t === 'ride');
const state = (x, y, extra = {}) => encodeStateMessage({ x, y, h: 0, a: 0, v: 0, shirt: 2, ...extra });

function field(games) {
  let t = 1_000_000;
  const room = new Room({ col: new Collision(), spawn: { x: 0, y: 0 }, now: () => t, games });
  const arrive = (name, x, y, extra) => {
    const c = conn(), id = room.join(c);
    room.message(id, JSON.stringify({ t: 'hello', v: PROTOCOL, name, shirt: 3 }));
    room.message(id, state(x, y, extra));
    return { c, id, get p() { return room.players.get(id); }, move: (x, y, e) => room.message(id, state(x, y, e)), say: m => room.message(id, JSON.stringify(m)) };
  };
  return { room, arrive, later: ms => { t += ms; } };
}
function pair(o) {
  const f = field(o), d = f.arrive('Driver', 100, 100, { ride: true }), p = f.arrive('Passenger', 101, 100), w = f.arrive('Watcher', 110, 100);
  p.say({ t: 'ride', on: d.id });
  return { ...f, d, p, w };
}

describe('riding on the back', () => {
  it('puts a passenger on, tells everyone, and moves them with the driver', () => {
    const { room, d, p, w, later } = pair();
    for (const c of [d.c, p.c, w.c]) expect(rides(c)).toEqual([{ t: 'ride', id: p.id, on: d.id }]);
    for (let i = 1; i <= 20; i++) { later(100); d.move(100 + i * 1.8, 100, { ride: true, v: 18, a: 1 }); }
    expect(p.p.s).toMatchObject({ ride: false, v: 0 });
    expect(p.p.s.x).toBeCloseTo(136, 1); expect(p.p.s.a).toBeCloseTo(1, 2);
    w.c.sent.length = 0; room.tick();
    const e = decodeSnapshot(w.c.sent.find(x => x instanceof Uint8Array && x[0] === MSG.SNAPSHOT)).entries.find(e => e.id === p.id);
    expect(e.s.x).toBeCloseTo(136, 1); expect(e.s.shirt).toBe(2); // the passenger's own shirt
  });

  it('takes no notice of where the passenger says they are, nor counts it against them', () => {
    const { d, p, later } = pair();
    for (let i = 0; i < 60; i++) { later(100); p.move(300, 300); }
    expect(p.p.s.x).toBeCloseTo(d.p.s.x, 1); expect(p.p.strikes).toEqual([]);
  });

  it('lets them off where the motorbike has got to', () => {
    const { d, p, w, later } = pair();
    for (let i = 1; i <= 100; i++) { later(100); d.move(100 + i, 100, { ride: true, v: 10 }); }
    p.say({ t: 'ride', off: 1 }); p.move(200, 99.3);
    expect(rides(w.c).at(-1)).toEqual({ t: 'ride', id: p.id, on: 0, why: 'self' });
    expect(p.p.s.y).toBeCloseTo(99.3, 1); expect(p.p.strikes).toEqual([]); expect(d.p.pillion).toBe(0);
  });

  it('has no room for anyone on a bicycle', () => {
    const f = field(), d = f.arrive('Cyclist', 100, 100, { ride: true, cycle: true }), p = f.arrive('Passenger', 101, 100);
    p.say({ t: 'ride', on: d.id }); expect(rides(p.c)).toEqual([{ t: 'ride', no: 'cycle' }]); expect(p.p.on).toBe(0); expect(d.p.s.cycle).toBe(true);
  });

  it('refuses what cannot be', () => {
    const { arrive, d, p, w, later } = pair();
    const no = x => rides(x.c).at(-1).no;
    w.say({ t: 'ride', on: d.id }); expect(no(w)).toBe('taken');
    w.say({ t: 'ride', on: p.id }); expect(no(w)).toBe('gone'); // a passenger is no driver
    w.say({ t: 'ride', on: w.id }); expect(no(w)).toBe('gone');
    w.say({ t: 'ride', on: 'x' }); expect(no(w)).toBe('gone');
    const e = arrive('Far', 150, 100, { ride: true }); w.say({ t: 'ride', on: e.id }); expect(no(w)).toBe('far');
    const g = arrive('Fast', 110, 101, { ride: true, v: 9 }); w.say({ t: 'ride', on: g.id }); expect(no(w)).toBe('moving');
    e.say({ t: 'ride', on: g.id }); expect(no(e)).toBe('busy'); // on a motorbike already
    p.say({ t: 'ride', off: 1 }); p.say({ t: 'ride', on: d.id }); expect(no(p)).toBe('soon');
    later(PILLION.gap); p.say({ t: 'ride', on: d.id }); expect(d.p.pillion).toBe(p.id);
  });

  it('ends when the driver gets off, or either of them leaves', () => {
    const a = pair(); a.later(100); a.d.move(99, 100);
    expect(rides(a.p.c).at(-1)).toMatchObject({ on: 0, why: 'stopped' }); expect(a.p.p.on).toBe(0);
    const b = pair(); b.room.leave(b.d.id);
    expect(rides(b.p.c).at(-1)).toMatchObject({ on: 0, why: 'gone' }); expect(b.p.p.on).toBe(0);
    const c = pair(); c.room.leave(c.p.id);
    expect(rides(c.d.c).at(-1)).toMatchObject({ on: 0, why: 'gone' }); expect(c.d.p.pillion).toBe(0);
  });

  it('tells a newcomer who rides with whom, and everyone after a restart that nobody does', () => {
    const { room, arrive, d, p } = pair();
    expect(texts(arrive('New', 0, 0).c).find(m => m.t === 'rides')).toEqual({ t: 'rides', list: [[p.id, d.id]] });
    const c = conn(), after = new Room({ col: room.col, spawn: { x: 0, y: 0 } });
    after.adopt(c, { id: 7, name: 'A' }); after.tick(); after.tick();
    expect(texts(c).filter(m => m.t === 'rides')).toEqual([{ t: 'rides', list: [] }]);
  });

  it('takes a passenger off to the glass bridge when their match is called, but registers nobody on a motorbike', () => {
    const { room, arrive, d, p, later } = pair({ min: 1 });
    p.say({ t: 'ride', off: 1 }); later(1000);
    const x = arrive('Drives by', BOOTH.x, BOOTH.y, { ride: true }), q = arrive('Queues', BOOTH.x, BOOTH.y);
    q.say({ t: 'ride', on: x.id }); q.say({ t: 'game', g: 'glass', join: 1 });
    expect(texts(q.c).at(-1)).toMatchObject({ ev: 'no', why: 'ride' });
    q.say({ t: 'ride', off: 1 }); later(1000); q.say({ t: 'game', g: 'glass', join: 1 }); q.say({ t: 'ride', on: x.id });
    expect(q.p.on).toBe(x.id);
    for (let i = 0; i < 400 && !q.p.warp; i++) { later(100); room.tick(); }
    expect(q.p.warp).toBeTruthy(); expect(q.p.on).toBe(0); expect(x.p.pillion).toBe(0);
    const said = texts(q.c), off = said.findIndex(m => m.t === 'ride' && m.why === 'called'), up = said.findIndex(m => m.ev === 'warp');
    expect(off).toBeGreaterThan(-1); expect(off).toBeLessThan(up);
    q.move(q.p.warp.x, q.p.warp.y, { h: q.p.warp.h }); expect(q.p.s.h).toBeGreaterThan(2);
    expect(d.p.pillion).toBe(0);
  });
});

it('gets off on the other side from the driver, or wherever there is room', () => {
  const col = new Collision(), b = { x: 0, y: 0, h: 0, heading: 0 }, [dx] = stepOff(b, col), [px] = stepOff(b, col, true);
  expect(Math.abs(dx)).toBeCloseTo(0.7); expect(px).toBeCloseTo(-dx);
});
