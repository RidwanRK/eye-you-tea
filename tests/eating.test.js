// How a meal goes (src/carry.js): bites one after another, less left after each, nothing left at the end.
import { describe, it, expect } from 'vitest';
import { meal, lasts, bitten } from '../src/carry.js';
import { MENU, BITES, CHEW, wayOf } from '../shared/coins.js';

describe('eating', () => {
  it('leaves less after each bite, and nothing at the end', () => {
    for (const it of MENU.filter(m => !m.kept)) {
      const end = lasts(it); let was = 1, n = 0; expect(meal(it, 0).left).toBe(1);
      for (let t = 0; t < end; t += 1 / 30) { const m = meal(it, t); expect(m.left).toBeLessThanOrEqual(was + 1e-9); expect(m.n - n).toBeLessThanOrEqual(1); expect(m.u).toBeGreaterThanOrEqual(0); was = m.left; n = m.n; }
      expect(was).toBeCloseTo(0, 5); expect(n).toBeGreaterThan(3); expect(end).toBeLessThan(60);
    }
  });
  it('counts every bite, and none faster than the server believes', () => {
    for (const it of MENU) { let n = 0, last = -Infinity; for (let t = 0; t < lasts(it); t += 1 / 30) { const b = bitten(it, t); if (b > n) { expect(b).toBe(n + 1); expect((t - last) * 1000).toBeGreaterThan(CHEW); last = t; n = b; } } expect(n).toBe(it.kept ? 0 : BITES[wayOf(it)]); }
  });
});
