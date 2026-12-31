// Motorbikes and bicycles left standing about, as others see them (shared/parked.js, server/room.js).
import { describe, it, expect } from 'vitest';
import { Room } from '../server/room.js';
import { Collision } from '../shared/collision.js';
import { parkedOf, readParked } from '../shared/parked.js';
import { newPlayer, step, KEY } from '../shared/sim.js';
import { PROTOCOL } from '../shared/protocol.js';

const rides = { motorbike: { x: 1, y: 0, a: 0 }, cycle: { x: 4, y: 0, a: 0 } };
const world = { col: new Collision(), spawn: { x: 0, y: 0, heading: 0 }, rides };
const V = [[0, 10, 20, 0, 1, -0.1]];
function campus() {
  let t = 1e6; const room = new Room({ col: new Collision(), spawn: { x: 0, y: 0 }, now: () => t });
  const come = () => { const sent = [], id = room.join({ send: d => sent.push(d), close() {} }); room.message(id, JSON.stringify({ t: 'hello', v: PROTOCOL, name: 'A', shirt: 1 })); return { id, heard: k => sent.filter(d => typeof d === 'string').map(d => JSON.parse(d)).filter(m => m.t === k), park: v => room.message(id, JSON.stringify({ t: 'park', v })) }; };
  return { come, room, later: ms => { t += ms; } };
}

describe('vehicles left standing about', () => {
  it('mentions none that has not been moved, nor the one being ridden, but where it is left', () => {
    const s = newPlayer(world); expect(parkedOf(s, rides)).toEqual([]);
    step(s, KEY.USE, 0, world); expect(s.ride).toBe(true); for (let i = 0; i < 180; i++) step(s, KEY.FWD, 0, world);
    expect(parkedOf(s, rides)).toEqual([]);
    for (let i = 0; i < 300; i++) step(s, KEY.BACK, 0, world); for (let i = 0; i < 300 && s.ride; i++) step(s, i % 60 ? 0 : KEY.USE, 0, world);
    expect(s.ride).toBe(false); const v = parkedOf(s, rides); expect(v.length).toBe(1); expect(v[0][0]).toBe(0); expect(v[0][1]).toBeCloseTo(s.bike.x, 1); expect(v[0][2]).toBeCloseTo(s.bike.y, 1); expect(readParked(v)).toEqual(v);
    step(s, KEY.RESPAWN, 0, world); expect(parkedOf(s, rides)).toEqual([]);
  });
  it('is told to everyone else, and to those who come later', () => {
    const { come } = campus(), a = come(), b = come(); a.park(V);
    expect(b.heard('park')).toEqual([{ t: 'park', id: a.id, v: V }]); expect(a.heard('park')).toEqual([]);
    expect(come().heard('parks')).toEqual([{ t: 'parks', list: [[a.id, V]] }]);
    a.park([]); expect(b.heard('park').at(-1).v).toEqual([]); expect(come().heard('parks')).toEqual([]);
  });
  it('takes no nonsense, and not too much of it', () => {
    for (const v of [null, {}, [[2, 0, 0, 0, 0, 0]], [[0, 1e9, 0, 0, 0, 0]], [[0, 0, 0, 0, 0]], [[0, 0, 0, 0, 0, 'x']], [V[0], V[0]], [V[0], V[0], V[0]]]) expect(readParked(v)).toBe(null);
    const { come, later } = campus(), a = come(), b = come(); for (let i = 0; i < 50; i++) a.park([[0, i, 0, 0, 0, 0]]);
    expect(b.heard('park').length).toBeLessThan(10); later(1000); a.park(V); expect(b.heard('park').at(-1).v).toEqual(V);
  });
});
