// The movement rules (shared/sim.js): the game and, from Phase 3, the server run them, and must agree to the step.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { newPlayer, step, copyState, mount, leaveBike, nearBike, KEY, TICK, RAD, CRUISE, SPRINT, RIDES } from '../shared/sim.js';
import { Collision } from '../shared/collision.js';
import { BIKE, BOOTH, ZONE } from '../shared/games/glass.js';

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

describe('low walls', () => {
  // a wall across the way, 1 m high, its near face at y = 2; the student right in front of it, facing north
  const at = (thick, more = () => {}) => { const w = open(); w.col.addWall(-5, 2 + thick / 2, 5, 2 + thick / 2, thick / 2, 0, 1); more(w.col); const s = newPlayer(w); s.y = 2 - RAD - 0.02; return [w, s]; };

  // Space pressed twice, a quarter of a second apart
  const twice = (s, w) => { run(s, w, KEY.JUMP, 0.1); run(s, w, 0, 0.15); run(s, w, KEY.JUMP | KEY.CLIMB, TICK); };

  it('stops people, jumping or not, until Space is pressed twice: then over it, when there is room behind', () => {
    const [w, s] = at(0.4);
    run(s, w, KEY.FWD | KEY.RUN, 1); expect(s.y).toBeLessThan(2 - RAD + 1e-3); expect(s.h).toBe(0);
    run(s, w, KEY.FWD | KEY.JUMP, 2); expect(s.climb).toBe(null); expect(s.y).toBeLessThan(2 - RAD + 1e-3);
    run(s, w, 0, 1); twice(s, w); expect(s.climb?.over).toBe(true);
    run(s, w, 0, 2); expect(s.climb).toBe(null); expect(s.y).toBeGreaterThan(2.4 + RAD - 0.01); expect(s.h).toBe(0);
  });

  it('is got onto when there is no room behind it, or it is thick, and walked off again', () => {
    for (const [thick, more] of [[0.6, c => c.addWall(-5, 3.3, 5, 3.3, 0.3)], [3, () => {}]]) {
      const [w, s] = at(thick, more); twice(s, w); expect(s.climb?.over).toBe(false);
      run(s, w, 0, 2); expect(s.h).toBe(1); expect(w.col.topAt(s.x, s.y)).toBe(1);
      let most = 0; for (let i = 0; i < 90; i++) { const { x, y, h } = s; step(s, KEY.BACK, 0, w); most = Math.max(most, h - s.h, Math.hypot(s.x - x, s.y - y)); }
      expect(s.h).toBe(0); expect(s.y).toBeLessThan(2 - RAD + 1e-3); expect(most).toBeLessThan(0.15); // falls, without a jolt
    }
  });

  it('an ordinary jump it is, at a wall that is too high, or facing away', () => {
    const w = open(); w.col.addWall(-5, 2, 5, 2, 0.2, 0, 1.8); const s = newPlayer(w); s.y = 1.45;
    twice(s, w); expect(s.climb).toBe(null); expect(s.h).toBeGreaterThan(0.1);
    const [v, q] = at(0.4); q.heading = 0; twice(q, v); expect(q.climb).toBe(null);
  });

  it('stops a motorbike as before', () => {
    const [w, s] = at(0.4); mount(s, 0, -8, Math.PI, w.col); run(s, w, KEY.FWD, 5); expect(s.y).toBeLessThan(2); expect(s.h).toBe(0);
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

describe('the choice of a motorbike or a bicycle', () => {
  const campus = JSON.parse(readFileSync(new URL('../data/campus.json', import.meta.url), 'utf8'));
  const real = () => ({ col: Collision.fromJSON(JSON.parse(readFileSync(new URL('../data/collision.json', import.meta.url), 'utf8'))), spawn: campus.spawn, rides: campus.rides });
  const to = (s, b) => Object.assign(s, { x: b.x - 0.3, y: b.y, h: b.h, vz: 0 });

  it('has both waiting where the campus says, with room round them, and either can be ridden off', () => {
    const w = real();
    for (const kind of ['motorbike', 'cycle']) {
      const s = newPlayer(w), b = [s.bike, s.other].find(b => b.kind === kind), at = campus.rides[kind];
      expect(b).toMatchObject({ x: at.x, y: at.y }); expect(w.col.blocked(b.x, b.y, 0.6)).toBe(false);
      to(s, b); expect(nearBike(s)).toBe(b); expect(step(s, KEY.USE, 0, w)).toBe('on'); expect(s.bike.kind).toBe(kind); expect(s.other.kind).not.toBe(kind);
      const from = { ...s.other }; run(s, w, KEY.FWD, 1.2);
      expect(Math.hypot(s.x - at.x, s.y - at.y)).toBeGreaterThan(2); expect(s.other).toEqual(from); // the other stays where it is
    }
  });

  it('rides the bicycle faster than one runs and slower than the motorbike', () => {
    const w = open(), s = newPlayer(w); to(s, s.other); step(s, KEY.USE, 0, w); expect(s.bike.kind).toBe('cycle');
    run(s, w, KEY.FWD, 9); expect(s.speed).toBeCloseTo(RIDES.cycle.cruise, 0); expect(s.speed).toBeGreaterThan(5);
    run(s, w, KEY.FWD | KEY.RUN, 9); expect(s.speed).toBeCloseTo(RIDES.cycle.sprint, 0); expect(s.speed).toBeLessThan(SPRINT);
  });

  it('puts both back on a respawn, whichever was ridden, and copies share neither', () => {
    const w = real(), s = newPlayer(w); to(s, s.other); step(s, KEY.USE, 0, w); run(s, w, KEY.FWD, 3);
    const c = copyState(s); run(s, w, KEY.RESPAWN, TICK);
    expect(s.ride).toBe(false); expect(s.bike).toMatchObject({ kind: 'motorbike', x: campus.rides.motorbike.x }); expect(s.other).toMatchObject({ kind: 'cycle', x: campus.rides.cycle.x });
    expect(c.bike.kind).toBe('cycle'); expect(c.bike.y).not.toBe(s.other.y);
  });

  it('does not ride one through the other, nor leave one on top of the other', () => {
    const w = open(), s = newPlayer(w); mount(s, 0, -8, Math.PI, w.col); Object.assign(s.other, { x: 0, y: 0, heading: Math.PI / 2 });
    run(s, w, KEY.FWD, 4); expect(s.y).toBeLessThan(-0.9);
    const at = { x: 0.2, y: 0, a: 1 }; leaveBike(s, at, w.col); expect(Math.hypot(s.bike.x - s.other.x, s.bike.y - s.other.y)).toBeGreaterThan(1.3);
  });
});

describe('the motorbike on raised ground', () => {
  // A raised lawn behind a 30 cm step, its edge along y = -6, south of a bike facing south at the origin.
  const lawn = () => { const w = open(); w.col.addFlat([[-20, -6], [20, -6], [20, -30], [-20, -30]], 0.3); return w; };
  // Where the front of the front tyre is (sim.js: 0.72 + 0.3 ahead of the middle).
  const nose = s => s.bike.y - Math.cos(s.bike.heading) * 1.02;

  it('stops at the step up to a raised lawn, on the road below it', () => {
    const w = lawn(), s = newPlayer(w); mount(s, 0, 0, 0, w.col);
    for (let i = 0; i < 4 / TICK; i++) { step(s, KEY.FWD | KEY.RUN, 0, w); expect(s.h).toBe(0); expect(s.bike.h).toBe(0); }
    expect(nose(s)).toBeGreaterThan(-6); expect(nose(s)).toBeLessThan(-5.6); // the tyre against the step
    expect(s.speed).toBeLessThan(0.5);
  });

  it('slides along the step when it meets it at a slant, as along a wall', () => {
    const w = lawn(), s = newPlayer(w); mount(s, 0, -4.5, Math.PI / 2 - 0.15, w.col); // east, a little south
    for (let i = 0; i < 4 / TICK; i++) { step(s, KEY.FWD, 0, w); expect(s.h).toBe(0); expect(nose(s)).toBeGreaterThan(-6); }
    expect(s.x).toBeGreaterThan(5);
  });

  it('keeps both tyres off a lawn it rides along, where the edge turns a corner away from it', () => {
    // the east corner of the lawn by the cafeteria (data/campus.json terraces), moved to the origin
    const ring = [[0.68, -11.93], [0, 0], [-0.16, 0.37], [-0.52, 0.56], [-10, 0.56], [-10, -11.93]];
    for (const keys of [KEY.FWD, KEY.FWD | KEY.RUN]) for (const x0 of [0.6, 0.64, 0.7, 0.8]) {
      const w = open(); w.col.addFlat(ring, 0.3);
      const s = newPlayer(w); mount(s, x0, -8, Math.PI + 0.08, w.col); // north, drifting west into the edge
      for (let i = 0; i < 3 / TICK; i++) { step(s, keys, 0, w); expect(s.h).toBe(0); }
    }
  });

  it('will not climb a flight of steps, straight at it or creeping up it at a slant', () => {
    for (const a of [0, 1.2, -1.3]) {
      const w = open(); w.col.addFloor(0, -3, 0, -4.2, 40, 0, 0.6); w.col.addFloor(0, -4.2, 0, -12, 40, 0.6); // 1 in 2, then level
      const s = newPlayer(w); mount(s, 0, 0, a, w.col);
      for (let i = 0; i < 6 / TICK; i++) { step(s, KEY.FWD, 0, w); expect(s.h).toBeLessThan(1e-3); }
      expect(nose(s)).toBeLessThan(-2.6); expect(nose(s)).toBeGreaterThan(-3.05); // it got there
    }
  });

  it('rides up a ramp and along the floor at its top, tyres on the ground and nose up on the way', () => {
    const w = open(); w.col.addFloor(0, -2, 0, -12, 1.5, 0, 0.5); w.col.addFloor(0, -12, 0, -40, 1.5, 0.5); // 1 in 20
    const s = newPlayer(w); mount(s, 0, 0, 0, w.col);
    let pitched = 0;
    for (let i = 0; i < 4 / TICK; i++) {
      step(s, KEY.FWD, 0, w); pitched = Math.min(pitched, s.bike.pitch);
      if (s.y < -3 && s.y > -11) expect(s.h).toBeCloseTo(0.05 * (-2 - s.y), 6);
    }
    expect(s.y).toBeLessThan(-14); expect(s.h).toBeCloseTo(0.5, 6);
    expect(pitched).toBeCloseTo(-Math.atan(0.05), 3); // nose up, as steep as the ramp
  });

  it('rolls off raised ground it is on, down to the road', () => {
    const w = open(); w.col.addFlat([[-3, 3], [3, 3], [3, -3], [-3, -3]], 0.3);
    const s = newPlayer(w); mount(s, 0, 0, 0, w.col);
    expect(s.h).toBe(0.3);
    run(s, w, KEY.FWD, 3);
    expect(s.y).toBeLessThan(-8); expect(s.h).toBe(0); expect(s.bike.pitch).toBe(0);
  });

  it('can be got on from a raised lawn beside it, and puts the rider on the road', () => {
    const w = lawn(), s = newPlayer(w);
    Object.assign(s.bike, { x: 0, y: -4.8, heading: Math.PI / 2 }); // on the road along the edge, facing east
    Object.assign(s, { x: 0, y: -6.5 }); run(s, w, 0, 0.1); // on the lawn
    expect(s.h).toBe(0.3);
    expect(step(s, KEY.USE, 0, w)).toBe('on');
    expect(s.h).toBe(0);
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

describe("a contestant's motorbike", () => {
  it('waits in front of the cafeteria, on open ground, and can be ridden away both ways', () => {
    const col = Collision.fromJSON(JSON.parse(readFileSync(new URL('../data/collision.json', import.meta.url), 'utf8')));
    const w = { col, spawn: { x: 0, y: 0, heading: 0 } };
    expect(col.blocked(BIKE.x, BIKE.y, 1)).toBe(false); expect(col.floor(BIKE.x, BIKE.y, 0.5)).toBeLessThan(0.05);
    expect(Math.hypot(BIKE.x - BOOTH.x, BIKE.y - BOOTH.y)).toBeGreaterThan(BOOTH.r + 2); // E there registers, it does not get on
    expect(BIKE.y).toBeGreaterThan(ZONE.y1 + 1); // nobody falls on it
    for (const turn of [0, Math.PI]) {
      const s = newPlayer(w); mount(s, 100, -100, 1, col); s.bike.v = 12; // riding somewhere else
      leaveBike(s, { ...BIKE, a: BIKE.a + turn }, col);
      expect(s.ride).toBe(false); expect(s.bike).toMatchObject({ x: BIKE.x, y: BIKE.y, v: 0 });
      Object.assign(s, { x: BIKE.x - 1, y: BIKE.y, h: 0, vz: 0 }); expect(nearBike(s)).toBe(s.bike);
      step(s, KEY.USE, 0, w); expect(s.ride).toBe(true);
      run(s, w, KEY.FWD, 3); expect(Math.hypot(s.x - BIKE.x, s.y - BIKE.y)).toBeGreaterThan(10);
    }
  });
});
