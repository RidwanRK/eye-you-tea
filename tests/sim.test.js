// The movement rules (shared/sim.js): the game and, from Phase 3, the server run them, and must agree to the step.
import { describe, it, expect } from 'vitest';
import { newPlayer, step, copyState, mount, collidePlayers, KEY, TICK, RAD, CRUISE, SPRINT, BODY } from '../shared/sim.js';
import { Collision } from '../shared/collision.js';

const open = () => ({ col: new Collision(), spawn: { x: 0, y: 0, heading: Math.PI / 2 } }); // empty field, facing north
const run = (s, world, keys, seconds, yaw = 0) => { const events = []; for (let i = 0; i < Math.round(seconds / TICK); i++) { const e = step(s, keys, yaw, world); if (e) events.push(e); } return events; };

describe('walking', () => {
  it('walks at 1.45 m/s and runs at 5 m/s, the way the camera faces', () => {
    const w = open(), s = newPlayer(w);
    run(s, w, KEY.FWD, 3); // yaw 0: the camera looks north
    expect(s.speed).toBeCloseTo(1.45, 1);
    expect(Math.abs(s.x)).toBeLessThan(1e-6);
    expect(s.y).toBeGreaterThan(3.5);
    run(s, w, KEY.FWD | KEY.RUN, 3);
    expect(s.speed).toBeCloseTo(5, 1);
  });

  it('stops at a wall, a person-width short of it', () => {
    const w = open(); w.col.addWall(-5, 3, 5, 3, 0.1);
    const s = newPlayer(w);
    run(s, w, KEY.FWD | KEY.RUN, 5);
    expect(s.y).toBeLessThan(3 - 0.1 - RAD + 1e-3);
    expect(s.y).toBeGreaterThan(3 - 0.1 - RAD - 0.05);
  });

  it('jumps and comes down again', () => {
    const w = open(), s = newPlayer(w);
    run(s, w, KEY.JUMP, 0.2);
    expect(s.h).toBeGreaterThan(0.1);
    run(s, w, 0, 1.5);
    expect(s.h).toBe(0);
  });

  it('walks up a raised floor and stays on it', () => {
    const w = open(); w.col.addFloor(0, 2, 0, 12, 2, 0, 0.5);
    const s = newPlayer(w);
    run(s, w, KEY.FWD, 5);
    expect(s.h).toBeGreaterThan(0.2);
    expect(s.h).toBeCloseTo(w.col.floor(s.x, s.y, s.h), 5);
  });
});

describe('the motorbike', () => {
  it('gets on, rides at cruising speed, will not get off at speed, then gets off', () => {
    const w = open(), s = newPlayer(w);
    Object.assign(s, { x: s.bike.x, y: s.bike.y });
    expect(step(s, KEY.USE, 0, w)).toBe('on');
    run(s, w, KEY.FWD, 8);
    expect(s.speed).toBeCloseTo(CRUISE, 0);
    expect(step(s, KEY.USE, 0, w)).toBe('fast');
    run(s, w, KEY.BACK, 3);
    expect(step(s, KEY.USE, 0, w)).toBe('off');
    expect(s.ride).toBe(false);
  });

  it(`boosts to ${SPRINT} m/s with Shift, and brakes from there in under 3 seconds`, () => {
    const w = open(), s = newPlayer(w); mount(s, 0, 0, 0);
    run(s, w, KEY.FWD | KEY.RUN, 10);
    expect(s.speed).toBeGreaterThan(SPRINT - 0.5); expect(s.speed).toBeLessThanOrEqual(SPRINT);
    run(s, w, KEY.BACK, 2);
    expect(s.speed).toBeLessThan(0.5);
  });

  it('turns tighter slowly than fast', () => {
    const radius = (keys, seconds) => {
      const w = open(), s = newPlayer(w); mount(s, 0, 0, 0); run(s, w, keys, 10);
      const h0 = s.bike.heading; run(s, w, keys | KEY.LEFT, seconds);
      return (s.speed * seconds) / Math.abs(s.bike.heading - h0);
    };
    const slow = radius(KEY.FWD, 1), fast = radius(KEY.FWD | KEY.RUN, 1);
    expect(slow).toBeLessThan(14); expect(fast).toBeGreaterThan(slow * 2.5);
  });
});

describe('riders bumping', () => {
  const two = (bx, by, bh) => {
    const w = open(), a = newPlayer(w), b = newPlayer(w);
    mount(a, 0, 0, 0); mount(b, bx, by, bh); return { w, a, b };
  };
  it('pushes apart two motorbikes that overlap, half each, and leaves them clear', () => {
    const { w, a, b } = two(0.3, 0, 0);
    collidePlayers([a, b], w.col);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeCloseTo(BODY * 2, 5);
    expect((a.x + b.x) / 2).toBeCloseTo(0.15, 5); // half each: the middle stays where it was
  });
  it('slows whoever rides into the other, not the one in front', () => {
    const { w, a, b } = two(0, -1.93, 0); // heading 0 faces south: b is just ahead, its back 0.6 m from a's front
    a.bike.v = 10; b.bike.v = 4;
    collidePlayers([a, b], w.col);
    expect(a.bike.v).toBeLessThan(10); expect(b.bike.v).toBe(4);
  });
  it('leaves riders alone that are apart, or on foot', () => {
    const { w, a, b } = two(2, 0, 0), was = [copyState(a), copyState(b)];
    collidePlayers([a, b], w.col);
    expect([a, b]).toEqual(was);
    const c = newPlayer(w); Object.assign(c, { x: 0.2, y: 0 });
    const before = copyState(a); collidePlayers([a, c], w.col);
    expect(a).toEqual(before);
  });
  it('gives the same result every time (the server and the game must agree)', () => {
    const once = () => { const { w, a, b } = two(0.4, 0.5, 0.7); a.bike.v = 12; b.bike.v = 6; collidePlayers([a, b], w.col); return [a, b]; };
    expect(once()).toEqual(once());
  });
});

describe('determinism', () => {
  it('the same keys give exactly the same result', () => {
    const play = () => {
      const w = open(); w.col.addWall(-3, 6, 4, 9, 0.2); w.col.addCircle(2, 3, 0.4);
      const s = newPlayer(w); let r = 12345;
      const rand = () => ((r = (r * 1103515245 + 12345) % 2147483648) / 2147483648);
      const trail = [];
      for (let i = 0; i < 1800; i++) { step(s, Math.floor(rand() * 64), rand() * 6.28, w); if (i % 60 === 0) trail.push(copyState(s)); }
      return trail;
    };
    expect(play()).toEqual(play());
  });
});
