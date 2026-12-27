// Falling off the glass bridge (src/tumble.js): what the body may and may not do on its way down and on the ground.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Ragdoll } from '../src/tumble.js';

const at = (x, y, z) => new THREE.Vector3(x, y, z);
const REST = { lsh: at(0.19, 1.46, 0), rsh: at(-0.19, 1.46, 0), lhip: at(0.1, 0.94, 0), rhip: at(-0.1, 0.94, 0), neck: at(0, 1.52, 0), front: at(0, 1.28, 0.13), back: at(0, 1.28, -0.1), head: at(0, 1.68, 0.02),
  lel: at(0.32, 1.2, 0), rel: at(-0.32, 1.2, 0), lha: at(0.44, 0.97, 0.03), rha: at(-0.44, 0.97, 0.03), lkn: at(0.1, 0.51, 0), rkn: at(-0.1, 0.51, 0), lft: at(0.1, 0.09, -0.02), rft: at(-0.1, 0.09, -0.02) };
const BONES = [['lsh', 'lel'], ['lel', 'lha'], ['rsh', 'rel'], ['rel', 'rha'], ['lhip', 'lkn'], ['lkn', 'lft'], ['rhip', 'rkn'], ['rkn', 'rft'], ['neck', 'head'], ['lsh', 'rhip']];
const fall = (spin, v = at(0, 0, 0), high = 12.5) => new Ragdoll(REST, Object.fromEntries(Object.entries(REST).map(([k, p]) => [k, p.clone().add(at(0, high, 0))])), v, spin, () => 0);
const ways = [at(1, 0, 0.1), at(-1, 0.3, 0), at(-0.8, -0.5, 0.3), at(0.9, 0.5, -0.3), at(0.85, 0, 0)]; // about a quarter turn on the way down, as Tumble has it;

describe('a fall from the bridge', () => {
  it('is as fast as falling is, and ends lying still on the ground', () => {
    for (const spin of ways) {
      const d = fall(spin, at(1.5, 0, 0)); let t = 0; while (!d.hit && t < 3) { d.update(1 / 60); t += 1 / 60; }
      expect(t).toBeGreaterThan(1.4); expect(t).toBeLessThan(1.75); // 12.5 m
      let high = 0; for (let i = 0; i < 150; i++) { d.update(1 / 60); if (i > 15) high = Math.max(high, d.hips().y); }
      expect(high).toBeLessThan(0.75); // no bouncing
      expect(d.hips().y).toBeLessThan(0.45); expect(d.p.neck.x.y).toBeLessThan(0.6);
      const was = d.hips().clone(); for (let i = 0; i < 30; i++) d.update(1 / 60); expect(d.hips().distanceTo(was)).toBeLessThan(0.05);
    }
  });
  it('turns them as far as it set out to, however they throw their limbs about', () => {
    for (const way of [1, -1]) { const d = fall(at(way * 0.95, 0, 0)); while (!d.hit) d.update(1 / 60); const lean = Math.acos(d.up.y) * 180 / Math.PI; expect(lean).toBeGreaterThan(55); expect(lean).toBeLessThan(125); }
  });
  it('keeps the bones their length, above the ground, and knees bending backwards', () => {
    for (const spin of ways) {
      const d = fall(spin); let off = 0, low = 1, knee = 0;
      for (let i = 0; i < 240; i++) {
        d.update(1 / 60);
        for (const [a, b] of BONES) off = Math.max(off, Math.abs(d.p[a].x.distanceTo(d.p[b].x) / REST[a].distanceTo(REST[b]) - 1));
        for (const q of Object.values(d.p)) { expect(Number.isFinite(q.x.x + q.x.y + q.x.z)).toBe(true); low = Math.min(low, q.x.y); }
        d.axes(); for (const s of 'lr') { const u = d.p[s + 'kn'].x.clone().sub(d.p[s + 'hip'].x).normalize(), f = d.p[s + 'ft'].x.clone().sub(d.p[s + 'kn'].x).normalize(); knee = Math.max(knee, -f.dot(d.bend(u, true, at(0, 0, 0)))); }
      }
      expect(off).toBeLessThan(0.3); expect(low).toBeGreaterThan(0); expect(knee).toBeLessThan(0.45); // for a moment, as they hit the ground
    }
  });
});
