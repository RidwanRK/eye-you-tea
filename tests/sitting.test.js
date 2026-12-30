// Seats and emotes: what travels, and what the server lets a player do (shared/collision.js, server/room.js).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Room } from '../server/room.js';
import { Collision } from '../shared/collision.js';
import { Smoother } from '../shared/smooth.js';
import { encodeState, decodeState, encodeStateMessage, PROTOCOL } from '../shared/protocol.js';
import { EMOTES, PET } from '../src/emotes.js';

const campus = () => Collision.fromJSON(JSON.parse(readFileSync(new URL('../data/collision.json', import.meta.url), 'utf8')));

describe('seats and emotes on the wire', () => {
  it('has petting a cat as an emote that is not on the wheel, with the hand on the cat however high it lies', () => {
    const e = EMOTES[PET - 1]; expect(e).toMatchObject({ name: 'Pet a cat', hidden: true }); expect(EMOTES.filter(x => x.hidden)).toHaveLength(2); // this and climbing
    for (const y of [0.15, 0.5, 0.95]) for (let t = 0.6; t < 5; t += 0.1) {
      const p = e.pose(t, 0.95, [[-0.1, y + 0.05, 0.5], [0, y, 0.55], [0.1, y, 0.6]]);
      expect(p.rhand[1]).toBeGreaterThan(y); expect(p.rhand[1]).toBeLessThan(y + 0.2); expect(Object.values(p).flat().every(Number.isFinite)).toBe(true);
    }
  });

  it('carries every emote with every other flag, in the same 16 bytes', () => {
    expect(EMOTES.length).toBeLessThanOrEqual(15);
    for (let emote = 0; emote < 16; emote++) for (let f = 0; f < 8; f++) {
      const s = { ride: !!(f & 1), solo: !!(f & 2), [f & 1 ? 'cycle' : 'sit']: !!(f & 4), emote }, b = encodeState(s);
      expect(b.length).toBe(16); expect(decodeState(b)).toMatchObject(s);
    }
    expect(decodeState(encodeState({ emote: 99 })).emote).toBe(15); expect(decodeState(encodeState({ emote: -3 })).emote).toBe(0);
  });

  it('keeps them while drawing between two states', () => {
    const at = (t, o) => ({ t, s: { x: 0, y: 0, h: 0, a: 0, v: 0, ride: false, steer: 0, lean: 0, thr: 0, foot: 0, shirt: 0, sit: false, emote: 0, ...o } });
    const b = [at(0, {}), at(100, { emote: 3, sit: true })], S = new Smoother();
    expect(S.at(b, 20)).toMatchObject({ emote: 0, sit: false }); expect(S.at(b, 80)).toMatchObject({ emote: 3, sit: true }); expect(S.at(b, 150)).toMatchObject({ emote: 3, sit: true });
  });
});

describe('the seats on campus', () => {
  it('are all at the height of a seat above the ground at their foot', () => {
    const col = campus(); expect(col.seats.length).toBeGreaterThan(900);
    for (const s of col.seats) { const up = s.top - col.floor(s.x, s.y, s.top); expect(up, JSON.stringify(s)).toBeGreaterThan(0.38); expect(up, JSON.stringify(s)).toBeLessThan(0.56); expect(col.seatAt(s.x, s.y, s.top - up)).toBe(s); }
  });

  it('can be sat on, though not stood in, and only there', () => {
    const col = campus(), seat = col.seats.find(s => col.blocked(s.x, s.y, 0.12, col.floor(s.x, s.y, s.top))), h = col.floor(seat.x, seat.y, seat.top);
    const wall = col.toJSON().walls.find(w => w[6] === null && w[5] === 0 && Math.hypot(w[2] - w[0], w[3] - w[1]) > 4 && !col.seatAt((w[0] + w[2]) / 2, (w[1] + w[3]) / 2, 0));
    const go = (x, y, o) => {
      const room = new Room({ col, spawn: { x: 0, y: 0 } }), id = room.join({ send() {}, close() {} });
      room.message(id, JSON.stringify({ t: 'hello', v: PROTOCOL, name: 'A', shirt: 0 }));
      room.message(id, encodeStateMessage({ x, y, h: 0, a: 0, v: 0, ...o })); return room.players.get(id).s;
    };
    expect(go(seat.x, seat.y, { h, sit: true, emote: 1 })).toMatchObject({ sit: true, emote: 1 });
    expect(go(seat.x, seat.y, { h })).toBe(null);
    expect(go(seat.x, seat.y, { h, sit: true, ride: true })).toBe(null);
    expect(go((wall[0] + wall[2]) / 2, (wall[1] + wall[3]) / 2, { sit: true })).toBe(null);
  });
});
