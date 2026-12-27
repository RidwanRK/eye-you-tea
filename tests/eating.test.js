// How a meal goes (src/carry.js): bites one after another, less left after each, nothing left at the end.
import { describe, it, expect } from 'vitest';
import { meal, lasts } from '../src/carry.js';
import { MENU } from '../shared/coins.js';

describe('eating', () => {
  it('leaves less after each bite, and nothing at the end', () => {
    for (const it of MENU) {
      const end = lasts(it); let was = 1, n = 0; expect(meal(it, 0).left).toBe(1);
      for (let t = 0; t < end; t += 1 / 30) { const m = meal(it, t); expect(m.left).toBeLessThanOrEqual(was + 1e-9); expect(m.n - n).toBeLessThanOrEqual(1); expect(m.u).toBeGreaterThanOrEqual(0); was = m.left; n = m.n; }
      expect(was).toBeCloseTo(0, 5); expect(n).toBeGreaterThan(3); expect(end).toBeLessThan(60);
    }
  });
});
