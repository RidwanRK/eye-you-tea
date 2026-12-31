// The motion capture file and how clips are chosen for a speed (src/motion.js), and the choice of person that travels in the shirt byte.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { Motion, Idle, gait } from '../src/motion.js';
import { LOOKS, COLOURS, lookOf, dressed } from '../src/looks.js';
import { encodeState, decodeState } from '../shared/protocol.js';

const b = fs.readFileSync(new URL('../models/motion.bin', import.meta.url)), M = new Motion(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
const apart = (p, q) => { let far = 0; for (let i = 0; i < p.q.length; i += 4) far = Math.max(far, 1 - Math.abs(p.q[i] * q.q[i] + p.q[i + 1] * q.q[i + 1] + p.q[i + 2] * q.q[i + 2] + p.q[i + 3] * q.q[i + 3])); return far; };

describe('motion capture', () => {
  it('holds every frame its clips ask for, and turns of length 1', () => {
    expect(Math.max(...Object.values(M.clips).map(c => c.at + c.n * M.size))).toBe(M.data.length);
    const p = M.pose(); for (const k in M.clips) { M.sample(k, 0.37, p); for (let i = 0; i < p.q.length; i += 4) expect(Math.hypot(...p.q.slice(i, i + 4))).toBeCloseTo(1, 2); }
  });
  it('loops without a jump', () => { for (const k in M.clips) expect(apart(M.sample(k, 0.9999, M.pose()), M.sample(k, 0.0001, M.pose()))).toBeLessThan(1e-3); });
  it('takes longer strides the faster someone goes, with a foot down more than half the time only when walking', () => {
    for (const who of ['m', 'f']) {
      let last = 0; for (let v = 0.1; v <= 6; v += 0.1) { const s = gait(M, who, v).stride; expect(s).toBeGreaterThanOrEqual(last); last = s; }
      const on = v => { const [a, z] = gait(M, who, v).down.l; return z - a; }; expect(on(1.45)).toBeGreaterThan(0.5); expect(on(5)).toBeLessThan(0.45);
    }
  });
  it('has a punch with either hand, as long as each other (scripts/mixamo.js)', () => {
    const { punchL, punchR } = M.clips; expect(punchL.n).toBeGreaterThan(30); expect(punchR.n).toBe(punchL.n);
    const l = M.sample('punchL', 0.43, M.pose()), r = M.sample('punchR', 0.43, M.pose()); expect(l.hip[0]).toBeCloseTo(-r.hip[0], 3); expect(l.hip[1]).toBeCloseTo(r.hip[1], 2);
  });
  it('stops at the ends of what is only part of a recording, and keeps the hips in place in the air', () => {
    for (const k of ['jump', 'leap', 'slash', 'heave', 'climb', 'faint', 'rise', 'kick', 'cast', 'defeat', 'diveL', 'diveR', 'blockL', 'blockR']) {
      const c = M.clips[k], z = M.moment(k, 99, M.pose()); expect(apart(z, M.moment(k, c.from + c.secs, M.pose()))).toBeLessThan(1e-6);
      expect(apart(M.moment(k, -9, M.pose()), M.moment(k, c.from, M.pose()))).toBeLessThan(1e-6);
    }
    for (const k of ['jump', 'leap']) for (let t = 0; t < 1.2; t += 0.05) { const { hip } = M.moment(k, t, M.pose()); expect(Math.abs(hip[1])).toBeLessThan(0.01); expect(Math.hypot(hip[0], hip[2])).toBeLessThan(0.3); }
  });
  it('gets up from the ground to standing where the recording ends', () => {
    expect(M.moment('rise', 0.2, M.pose()).hip[1]).toBeLessThan(-0.5); const { hip } = M.moment('rise', 1.62, M.pose()); expect(Math.abs(hip[1])).toBeLessThan(0.1); expect(Math.hypot(hip[0], hip[2])).toBeLessThan(0.05);
  });
  it('has the keeper save to either side alike, down where the game lands them, and no place out of reach of the file', () => {
    for (const [k, land, far] of [['dive', 1.36, 2], ['block', 0.88, 0.7]]) {
      const at = (s, t) => M.moment(k + s, t, M.pose()).hip, l = at('L', land), r = at('R', land); expect(Math.hypot(l[0], l[2])).toBeLessThan(0.1); expect(l[1]).toBeLessThan(-0.5);
      expect(l[0]).toBeCloseTo(-r[0], 2); expect(at('L', 0.3)[0]).toBeLessThan(-far); expect(at('R', 0.3)[0]).toBeGreaterThan(far); // from the right of there to the left, and the other way round
    }
    for (const k of ['rise', 'kick', 'cast', 'diveL', 'diveR', 'blockL', 'blockR']) { const c = M.clips[k]; for (let i = 0; i < c.n; i++) for (let j = 0; j < 3; j++) expect(Math.abs(M.data[c.at + i * M.size + j])).toBeLessThan(32700); }
  });
  it('never jumps while standing about', () => {
    const idle = new Idle(M, 'm'), last = M.pose().copy(idle.step(0)); let far = 0;
    for (let i = 0; i < 60 * 120; i++) { const p = idle.step(1 / 60); far = Math.max(far, apart(last, p)); last.copy(p); }
    expect(far).toBeLessThan(0.02);
  });
});
describe('who a player is', () => {
  it('travels with the colour of their shirt', () => {
    expect(LOOKS.length * COLOURS).toBeLessThanOrEqual(256);
    LOOKS.forEach((_, i) => { const { shirt } = decodeState(encodeState({ shirt: dressed(i, 7) })); expect(lookOf(shirt)).toBe(i); expect(shirt % COLOURS).toBe(7); expect(dressed(1, shirt) % COLOURS).toBe(7); });
    for (const l of LOOKS) { expect(l.outfits.length).toBe(COLOURS); expect(new Set(l.outfits.map(o => o.name)).size).toBe(COLOURS); }
    expect(lookOf(255)).toBeLessThan(LOOKS.length); expect(lookOf(undefined)).toBe(0);
  });
});
