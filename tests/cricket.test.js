import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BALLS, CAGE, R, bowl, carry, fielding, fly, floorAt, foresee, netting, newBall, strike, worth } from '../src/games/cricket.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ball = (p, v) => { const b = newBall(); b.p.copy(p); b.v.copy(v); b.bounced = true; return b; };
// plays a hit ball out until it is worth something, or 4 s
const play = b => { for (let t = 0; t < 4; t += 1 / 600) { fly(b, 1 / 600); const r = worth(b, netting(b, 1 / 600)); if (r) return r; } return { runs: 0, how: '' }; };
const HIT = V(0, 0.4, 5.2); // where the batter meets it

describe('what a shot is worth is what is seen', () => {
  it('gives six for anything over the nets, straight, to either side or behind', () => {
    for (const v of [V(0, 14, -22), V(9, 16, -9), V(-9, 16, -9), V(1, 14, 8)]) expect(play(ball(HIT, v))).toEqual({ runs: 6, how: 'Over the nets' });
  });
  it('gives four past the bowler, one or two for the side nets, nothing behind', () => {
    expect(play(ball(HIT, V(-0.5, 1, -26))).runs).toBe(4);
    expect(play(ball(HIT, V(5, 2, -24))).runs).toBe(2);
    expect(play(ball(HIT, V(-14, 2, -12))).runs).toBe(1);
    expect(play(ball(HIT, V(1, 1, 14))).runs).toBe(0);
  });
  it('never puts a ball back in the net once it has gone over', () => {
    const b = ball(HIT, V(9, 16, -9)); let out = false;
    for (let t = 0; t < 6; t += 1 / 600) { fly(b, 1 / 600); netting(b, 1 / 600); if (b.out) out = true; if (out) expect(Math.abs(b.p.x)).toBeGreaterThan(CAGE.half - R - 1e-6); }
    expect(out).toBe(true); expect(b.p.x).toBeGreaterThan(10);
  });
  it('is not settled by the ball coming in through the open end as it is bowled', () => {
    const { ball: b } = bowl(V(0.2, 2.1, -8.8)); while (b.p.z < 5) { fly(b, 1 / 600); expect(worth(b, netting(b, 1 / 600))).toBe(null); }
  });
  it('keeps a hard shot in the side net, and lets it drop', () => {
    const b = ball(HIT, V(26, 2, -10)); let far = 0;
    for (let t = 0; t < 3; t += 1 / 600) { fly(b, 1 / 600); netting(b, 1 / 600); far = Math.max(far, b.p.x); }
    expect(b.out).toBe(false); expect(far).toBeLessThan(CAGE.half + 0.7); expect(Math.abs(b.p.x)).toBeLessThan(CAGE.half); expect(b.p.y).toBeLessThan(0.1);
  });
});

describe('the ball', () => {
  it('comes to rest', () => {
    const b = ball(V(0, 1, 0), V(1, 0, -4)); for (let t = 0; t < 12; t += 1 / 240) fly(b, 1 / 240);
    expect(b.v.length()).toBeLessThan(0.1); expect(b.p.y).toBeCloseTo(floorAt(b.p) + R, 2);
  });
  it('gains no energy from the pitch', () => {
    const b = ball(V(0, 2, 0), V(0, -8, 20)), was = b.v.length() ** 2 / 2 + 9.81 * b.p.y;
    for (let i = 0; i < 300; i++) fly(b, 1 / 600);
    expect(b.v.length() ** 2 / 2 + 9.81 * b.p.y).toBeLessThan(was);
  });
  it('every kind of ball reaches the batter where it can be played', () => {
    const from = V(0.2, 2.1, -8.8);
    for (const k of BALLS) for (let i = 0; i < 60; i++) {
      const b = bowl(from, Math.random, k.key), at = foresee(b.ball, 5.27);
      expect(at, k.key).toBeTruthy(); expect(at.t).toBeGreaterThan(0.42); expect(at.t).toBeLessThan(1.1);
      expect(Math.abs(at.x), k.key).toBeLessThan(1); expect(at.y, k.key).toBeLessThan(1.9);
    }
  });
});

describe('bat on ball', () => {
  const hit = (along, across, vb = 17, lift = 0) => {
    const b = ball(V(0, 0.4, 5), V(0, -2, 22)), n = V(0, Math.sin(lift), -Math.cos(lift)), q = strike(b, { n, e: V(1, 0, 0), along, across, vb: n.clone().multiplyScalar(vb) });
    return { ...q, b, speed: b.v.length() };
  };
  it('is fastest off the middle, and turned aside by an edge', () => {
    const middle = hit(0.55, 0), toe = hit(0.7, 0), edge = hit(0.55, 0.06);
    expect(middle.speed).toBeGreaterThan(22); expect(middle.speed).toBeLessThan(36);
    expect(toe.speed).toBeLessThan(middle.speed - 4);
    expect(edge.edge).toBeGreaterThan(0.5); expect(edge.b.v.x).toBeGreaterThan(3);
  });
  it('a clean lofted hit clears the nets by a long way', () => {
    const { b } = hit(0.55, 0, 18, 0.35); expect(carry(b, b.p)).toBeGreaterThan(40); expect(play(b).runs).toBe(6);
  });
});

describe('the bowler in the field', () => {
  it('catches a ball chipped back, stops a slow one, and neither for one over the nets', () => {
    expect(fielding(ball(HIT, V(-0.3, 5, -12)), 0.3, -7).kind).toBe(1);
    expect(fielding(ball(V(0, 0.1, 5), V(0.2, 0, -9)), 0.3, -7).kind).toBe(0);
    expect(fielding(ball(HIT, V(0, 14, -24)), 0.3, -7)).toBe(null);
  });
  it('stops a hard one only if it is hit right at them, and gets out of the way of one close by', () => {
    expect(fielding(ball(HIT, V(0.6, 2, -28)), 0.3, -7).kind).toBeGreaterThanOrEqual(0);
    expect(fielding(ball(HIT, V(1.6, 2, -28)), 0.3, -7).kind).toBe(-1);
  });
});
