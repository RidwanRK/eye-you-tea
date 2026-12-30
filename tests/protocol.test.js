// A player's state on the wire (shared/protocol.js): small, precise enough, and safe with anything a stranger sends.
import { describe, it, expect } from 'vitest';
import { encodeState, decodeState, encodeStateMessage, decodeStateMessage, encodeSnapshot, decodeSnapshot, STATE_BYTES, RANGE } from '../shared/protocol.js';

const state = { x: 123.456, y: -78.9, h: 4.21, a: 2.5, v: 17.3, ride: true, steer: -0.31, lean: 0.12, thr: 0.8, foot: 0.25, shirt: 7 };
const angle = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

describe('player state', () => {
  it('is 16 bytes', () => {
    expect(STATE_BYTES).toBe(16);
    expect(encodeState(state).length).toBe(16);
  });

  it('comes back within half a step of what went in', () => {
    const d = decodeState(encodeState(state));
    expect(Math.abs(d.x - state.x)).toBeLessThanOrEqual(RANGE.x / 65535 + 1e-9);
    expect(Math.abs(d.y - state.y)).toBeLessThanOrEqual(RANGE.y / 65535 + 1e-9);
    expect(Math.abs(d.h - state.h)).toBeLessThanOrEqual(RANGE.h / 65535 / 2 + 1e-9);
    expect(angle(d.a, state.a)).toBeLessThanOrEqual(Math.PI / 65536 + 1e-9);
    expect(Math.abs(d.v - state.v)).toBeLessThanOrEqual(RANGE.v / 255 / 2 + 1e-9);
    expect(Math.abs(d.steer - state.steer)).toBeLessThanOrEqual(RANGE.steer / 127 / 2 + 1e-9);
    expect(Math.abs(d.lean - state.lean)).toBeLessThanOrEqual(RANGE.lean / 127 / 2 + 1e-9);
    expect(Math.abs(d.thr - state.thr)).toBeLessThanOrEqual(1 / 510 + 1e-9);
    expect(d.ride).toBe(true);
    expect(d.shirt).toBe(7);
  });

  it('says who is in a game alone, apart from riding', () => {
    for (const [ride, solo] of [[false, false], [true, false], [false, true]]) {
      const d = decodeState(encodeState({ ...state, ride, solo }));
      expect(d.ride).toBe(ride); expect(d.solo).toBe(solo);
    }
  });

  it('carries the weapon in hand, being on the ground, and life: all of it unless said', () => {
    for (let arm = 0; arm < 8; arm++) for (let life = 0; life < 16; life++) for (const down of [true, false]) expect(decodeState(encodeState({ ...state, arm, life, down }))).toMatchObject({ arm, life, down, ride: true, shirt: 7 });
    expect(decodeState(encodeState(state))).toMatchObject({ arm: 0, life: 15, down: false });
  });

  it('turns any heading into 0 .. 2 pi, the same way round', () => {
    for (const a of [-0.1, -7, 6.3, 100]) expect(angle(decodeState(encodeState({ a })).a, a)).toBeLessThan(1e-4);
  });

  it('clamps what is out of range, and reads nonsense as zero', () => {
    const d = decodeState(encodeState({ x: 1e9, y: -1e9, h: -5, v: 99, steer: 5, shirt: 900, a: NaN, thr: Infinity }));
    expect(d.x).toBeCloseTo(400); expect(d.y).toBeCloseTo(-400); expect(d.h).toBe(0); expect(d.v).toBeCloseTo(25.5);
    expect(d.steer).toBeCloseTo(0.7); expect(d.shirt).toBe(255); expect(d.a).toBe(0); expect(d.thr).toBe(0);
    expect(decodeState(encodeState({ x: '1; drop table', ride: 'yes' })).x).toBeCloseTo(0, 1);
  });

  it('reads any 16 bytes as a state within range, and refuses anything else', () => {
    expect(decodeState(new Uint8Array(15))).toBe(null);
    expect(decodeState(new Uint8Array(17))).toBe(null);
    expect(decodeState('not bytes')).toBe(null);
    for (let n = 0; n < 2000; n++) {
      const d = decodeState(Uint8Array.from({ length: 16 }, () => Math.floor(Math.random() * 256)));
      expect(Math.abs(d.x)).toBeLessThanOrEqual(400); expect(Math.abs(d.y)).toBeLessThanOrEqual(400);
      expect(d.h).toBeGreaterThanOrEqual(0); expect(d.h).toBeLessThanOrEqual(40);
      expect(d.a).toBeGreaterThanOrEqual(0); expect(d.a).toBeLessThan(Math.PI * 2);
      expect(Math.abs(d.steer)).toBeLessThanOrEqual(0.7); expect(Math.abs(d.lean)).toBeLessThanOrEqual(0.8);
      expect(d.thr).toBeLessThanOrEqual(1); expect(d.foot).toBeLessThanOrEqual(1);
    }
  });
});

describe('messages', () => {
  it('carries the time a state was true on the sender\'s clock, in 21 bytes', () => {
    const m = encodeStateMessage(state, 123456.7);
    expect(m.length).toBe(21);
    const d = decodeStateMessage(m);
    expect(d.stamp).toBe(123456); expect(d.s.x).toBeCloseTo(state.x, 1);
    expect(decodeStateMessage(encodeStateMessage(state, 2 ** 32 + 5)).stamp).toBe(5); // wraps after 49 days
    expect(decodeStateMessage(encodeStateMessage(state)).stamp).toBe(0);
    expect(decodeStateMessage(m.slice(0, 20))).toBe(null);
    expect(decodeStateMessage(new Uint8Array(16))).toBe(null); // the old 16-byte message
  });

  it('tells how old each state in a snapshot is, from values or from bytes written once', () => {
    const snap = decodeSnapshot(encodeSnapshot(50000, [{ id: 7, t: 49880, s: state }, { id: 9, t: 49990, bytes: encodeState(state) }, { id: 3, t: -1e9, s: state }]));
    expect(snap.time).toBe(50000);
    expect(snap.entries.map(e => [e.id, e.t])).toEqual([[7, 49880], [9, 49990], [3, 50000 - 65535]]); // older than 65 s: as old as can be said
    expect(snap.entries[1].s).toEqual(snap.entries[0].s);
    expect(decodeSnapshot(encodeSnapshot(1, [{ id: 1, t: 1, s: state }]).slice(0, -1))).toBe(null);
  });
});
