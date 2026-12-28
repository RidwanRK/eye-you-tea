// Speed bumps under a motorbike's wheels (src/bumps.js).
import { describe, it, expect } from 'vitest';
import { Wheel, bumpAt } from '../src/bumps.js';

const ONE = [{ a: [-3, 0], b: [3, 0], half: 0.2 }];
// a wheel ridden north over it at v m/s, drawn fps times a second: the highest it gets, and how hard it was hit
const ride = (v, fps, x = 0) => { const w = new Wheel(); let top = 0, hit = 0, hits = 0; for (let t = 0; t < 3 / v + 1.5; t += 1 / fps) { const k = w.roll(x, -3 + v * t, 1 / fps, ONE); hit = Math.max(hit, k); hits += k > 0; top = Math.max(top, w.y); } return { top, hit, hits, end: Math.abs(w.y) }; };

describe('speed bumps', () => {
  it('lift a wheel that stands on one, and nothing beside or past its ends', () => {
    expect(bumpAt(0, 0, ONE)).toBeCloseTo(0.07); expect(bumpAt(0, 0.4, ONE)).toBe(0); expect(bumpAt(3.2, 0, ONE)).toBe(0);
  });
  it('bump a wheel a bit at every speed and frame rate, and let it settle', () => {
    for (const v of [1, 4, 9, 18]) for (const fps of [30, 60, 144]) {
      const r = ride(v, fps); expect(r.top).toBeGreaterThan(0.06); expect(r.top).toBeLessThan(0.13); expect(r.end).toBeLessThan(0.002); expect(r.hits).toBe(1);
    }
    expect(ride(9, 60).hit).toBeGreaterThan(ride(1, 60).hit); expect(ride(9, 60, 3.5)).toEqual({ top: 0, hit: 0, hits: 0, end: 0 });
  });
  it('do nothing to a motorbike put somewhere else', () => {
    const w = new Wheel(); w.roll(0, -30, 1 / 60, ONE); expect(w.roll(0, 30, 1 / 60, ONE)).toBe(0); expect(w.y).toBe(0);
  });
});
