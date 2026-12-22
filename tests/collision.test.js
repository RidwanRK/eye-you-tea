// The collision world (shared/collision.js), and its copy for the game server (data/collision.json).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Collision } from '../shared/collision.js';
import { newPlayer, step, KEY, TICK, RAD } from '../shared/sim.js';
import { buildCollision } from '../scripts/export-collision.js';

const file = () => JSON.parse(readFileSync(new URL('../data/collision.json', import.meta.url), 'utf8'));

describe('collision', () => {
  it('blocks near walls and circles, and only for the heights it was given', () => {
    const c = new Collision();
    c.addWall(0, 0, 10, 0, 0.2);
    c.storey(3, 6); c.addCircle(5, 5, 0.5); c.storey();
    expect(c.blocked(5, 0.4, 0.3)).toBe(true);
    expect(c.blocked(5, 0.6, 0.3)).toBe(false);
    expect(c.blocked(5, 5, 0.3, 0)).toBe(false); // the circle is upstairs
    expect(c.blocked(5, 5, 0.3, 4)).toBe(true);
    const [x, y] = c.resolve(5, 0.1, 0.3);
    expect(x).toBeCloseTo(5);
    expect(y).toBeCloseTo(0.5);
  });

  it('a floor more than a step above your feet is a ceiling', () => {
    const c = new Collision();
    c.addFlat([[0, 0], [10, 0], [10, 10], [0, 10]], 4);
    expect(c.floor(5, 5, 0)).toBe(0); // under the library: the floor above is a ceiling
    expect(c.floor(5, 5, 3.5)).toBe(4); // close below it: step up
  });

  it('survives the trip to JSON and back', () => {
    const c = Collision.fromJSON(file());
    expect(c.toJSON()).toEqual(file());
  });
});

describe('data/collision.json', () => {
  it('is up to date with the world (if not: npm run export:collision)', async () => {
    expect(await buildCollision()).toEqual(file());
  }, 60000);

  it('lets a student walk out from the main entrance without getting stuck in anything', () => {
    const campus = JSON.parse(readFileSync(new URL('../data/campus.json', import.meta.url), 'utf8'));
    const world = { col: Collision.fromJSON(file()), spawn: campus.spawn }, s = newPlayer(world);
    const yaw = s.heading + Math.PI; // the camera behind the student
    for (let i = 0; i < Math.round(20 / TICK); i++) {
      step(s, KEY.FWD | KEY.RUN, yaw + Math.sin(i / 120), world);
      expect(world.col.blocked(s.x, s.y, RAD * 0.9, s.h)).toBe(false);
    }
    expect(Math.hypot(s.x - campus.spawn.x, s.y - campus.spawn.y)).toBeGreaterThan(20); // and got somewhere
  });
});
