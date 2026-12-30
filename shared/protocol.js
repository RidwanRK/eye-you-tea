// @ts-check
// How a player's state travels between computers: 16 bytes instead of about 150 of JSON. The game server (Phase 3 of
// docs/ROADMAP.md) sends each player the states of those near them many times a second, so size is what lets a whole
// university be online at once. Values are rounded to steps far finer than anyone can see, and every value is clamped
// on the way in and on the way out: the bytes come from strangers.
//
//   bytes  field   range                  step
//   0-1    x       -400 .. 400 m          1.2 cm     metres east
//   2-3    y       -400 .. 400 m          1.2 cm     metres north
//   4-5    h       0 .. 40 m              0.6 mm     height of the feet
//   6-7    a       0 .. 2 pi              0.006 deg  heading (three.js yaw)
//   8      v       0 .. 25.5 m/s          10 cm/s    speed
//   9      flags   bit 0: on the motorbike or the bicycle; bit 1: in a game played alone (src/games/sports.js), where nobody else is;
//                 bit 2: on a seat (Collision.seats), or with bit 0 that it is the bicycle; bits 3-6: the emote being done, 0 for none (src/emotes.js), or with
//                 bit 7 the food in their hand (MENU in shared/coins.js): nobody does both at once
//   10     steer   -0.7 .. 0.7 rad        0.3 deg
//   11     lean    -0.8 .. 0.8 rad        0.4 deg
//   12     thr     0 .. 1                 1/255      throttle
//   13     foot    0 .. 1                 1/255      a foot down
//   14     shirt   0 .. 255
//   15     fight   bits 0-2: the weapon in their hand, 0 for none (ARMS in shared/fight.js); bit 3: on the ground; bits 4-7: life,
//                 15 for all of it, 0 for knocked out (written by the server, server/fights.js)

/** @typedef {{ x: number, y: number, h: number, a: number, v: number, ride: boolean, cycle?: boolean, solo?: boolean, sit?: boolean, emote?: number, food?: number, arm?: number, down?: boolean, life?: number, steer: number, lean: number, thr: number, foot: number, shirt: number }} WireState */

// Bumped whenever a message changes shape: the server sends away a game of another version (an old copy kept by the
// browser), asking for a reload, rather than misread it. 2: the motorbike. 3: races taken out. 4: states say when they
// were true (the sender's clock in, the age of each state out), so others are drawn moving at an even pace. 5: plaza
// games have lines, one per game. 6: food from the shop, and coins. 7: weapons and life. 8: the bicycle
// to choose beside the motorbike.
export const PROTOCOL = 8;
export const STATE_BYTES = 16;
export const RANGE = { x: 400, y: 400, h: 40, v: 25.5, steer: 0.7, lean: 0.8 };
const TAU = Math.PI * 2;

const finite = (/** @type {unknown} */ v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => Math.min(hi, Math.max(lo, v));
// a value in lo..hi to an unsigned integer of n steps, and back
const toU = (/** @type {unknown} */ v, /** @type {number} */ lo, /** @type {number} */ hi, /** @type {number} */ n) => Math.round(((clamp(finite(v), lo, hi) - lo) / (hi - lo)) * n);
const fromU = (/** @type {number} */ u, /** @type {number} */ lo, /** @type {number} */ hi, /** @type {number} */ n) => lo + (u / n) * (hi - lo);
// a value in -r..r to a signed byte, and back
const toI8 = (/** @type {unknown} */ v, /** @type {number} */ r) => Math.round((clamp(finite(v), -r, r) / r) * 127);
const fromI8 = (/** @type {number} */ i, /** @type {number} */ r) => (clamp(i, -127, 127) / 127) * r;

/** @param {DataView} view @param {number} at byte offset @param {Partial<WireState>} s */
export function writeState(view, at, s) {
  view.setUint16(at, toU(s.x, -RANGE.x, RANGE.x, 65535));
  view.setUint16(at + 2, toU(s.y, -RANGE.y, RANGE.y, 65535));
  view.setUint16(at + 4, toU(s.h, 0, RANGE.h, 65535));
  const a = finite(s.a) % TAU;
  view.setUint16(at + 6, Math.round(((a < 0 ? a + TAU : a) / TAU) * 65536) % 65536);
  view.setUint8(at + 8, toU(s.v, 0, RANGE.v, 255));
  const emote = toU(s.emote, 0, 15, 15), food = emote ? 0 : toU(s.food, 0, 15, 15);
  view.setUint8(at + 9, (s.ride ? 1 : 0) | (s.solo ? 2 : 0) | ((s.ride ? s.cycle : s.sit) ? 4 : 0) | ((emote || food) << 3) | (food ? 128 : 0));
  view.setInt8(at + 10, toI8(s.steer, RANGE.steer));
  view.setInt8(at + 11, toI8(s.lean, RANGE.lean));
  view.setUint8(at + 12, toU(s.thr, 0, 1, 255));
  view.setUint8(at + 13, toU(s.foot, 0, 1, 255));
  view.setUint8(at + 14, toU(s.shirt, 0, 255, 255));
  view.setUint8(at + 15, toU(s.arm, 0, 7, 7) | (s.down ? 8 : 0) | (toU(s.life ?? 15, 0, 15, 15) << 4));
}

/** @param {DataView} view @param {number} at byte offset @returns {WireState} */
export function readState(view, at) {
  return {
    x: fromU(view.getUint16(at), -RANGE.x, RANGE.x, 65535),
    y: fromU(view.getUint16(at + 2), -RANGE.y, RANGE.y, 65535),
    h: fromU(view.getUint16(at + 4), 0, RANGE.h, 65535),
    a: (view.getUint16(at + 6) / 65536) * TAU,
    v: fromU(view.getUint8(at + 8), 0, RANGE.v, 255),
    ride: (view.getUint8(at + 9) & 1) === 1,
    solo: (view.getUint8(at + 9) & 2) === 2,
    cycle: (view.getUint8(at + 9) & 5) === 5,
    sit: (view.getUint8(at + 9) & 5) === 4,
    emote: view.getUint8(at + 9) & 128 ? 0 : (view.getUint8(at + 9) >> 3) & 15,
    food: view.getUint8(at + 9) & 128 ? (view.getUint8(at + 9) >> 3) & 15 : 0,
    steer: fromI8(view.getInt8(at + 10), RANGE.steer),
    lean: fromI8(view.getInt8(at + 11), RANGE.lean),
    thr: view.getUint8(at + 12) / 255,
    foot: view.getUint8(at + 13) / 255,
    shirt: view.getUint8(at + 14),
    arm: view.getUint8(at + 15) & 7,
    down: (view.getUint8(at + 15) & 8) === 8,
    life: view.getUint8(at + 15) >> 4,
  };
}

/** @param {Partial<WireState>} s @returns {Uint8Array} */
export function encodeState(s) { const b = new Uint8Array(STATE_BYTES); writeState(new DataView(b.buffer), 0, s); return b; }
/** @param {Uint8Array} b @returns {WireState | null} null when it is not exactly one state */
export function decodeState(b) { return b instanceof Uint8Array && b.length === STATE_BYTES ? readState(new DataView(b.buffer, b.byteOffset, b.length), 0) : null; }

// ---------------------------------------------------------------- messages between the game and the game server
// Binary messages start with a type byte. Rare messages (hello, who joined, who left) are JSON text instead.
//   to the server    STATE     [1] [stamp: u32] [state: 16]                                    = 21 bytes
//   to a player      SNAPSHOT  [1] [server time: f64] [n: u16] n x ([id: u16] [age: u16] [state: 16])
//                    MINIMAP   [2] [n: u16] n x ([id: u16] [x: i16] [y: i16], whole metres) everyone, for the map
// stamp: when the state was true, in ms on the sender's own clock (it wraps after 49 days). The server turns it into
// its own time (server/room.js), and tells each player how old every state in a snapshot is (age, ms before the
// snapshot's time), so that states are drawn at the times they were true, not at the times they happened to arrive:
// a player sending 10 times a second through a server sending 15 times a second is then still drawn at an even pace.
export const MSG = { STATE: 1, SNAPSHOT: 1, MINIMAP: 2 };
export const STATE_MESSAGE_BYTES = 5 + STATE_BYTES, ENTRY_BYTES = 4 + STATE_BYTES;

/** @param {Partial<WireState>} s @param {number} [stamp] ms on the sender's clock @returns {Uint8Array} */
export function encodeStateMessage(s, stamp = 0) {
  const b = new Uint8Array(STATE_MESSAGE_BYTES), v = new DataView(b.buffer);
  b[0] = MSG.STATE; v.setUint32(1, Math.floor(finite(stamp)) >>> 0); writeState(v, 5, s); return b;
}
/** @param {ArrayBuffer | Uint8Array} data @returns {{ stamp: number, s: WireState } | null} */
export function decodeStateMessage(data) {
  const b = bytes(data); if (!b || b.length !== STATE_MESSAGE_BYTES || b[0] !== MSG.STATE) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.length);
  return { stamp: v.getUint32(1), s: readState(v, 5) };
}

// A snapshot entry: who, when their state was true (server time, ms), and the state, either as values or already
// written as its 16 bytes (the server writes each player's state once, when it arrives, and copies it after that).
/** @typedef {{ id: number, t: number, s?: Partial<WireState>, bytes?: Uint8Array }} SnapshotEntry */
/** @param {number} time server time in ms @param {SnapshotEntry[]} entries @returns {Uint8Array} */
export function encodeSnapshot(time, entries) {
  const b = new Uint8Array(11 + entries.length * ENTRY_BYTES), v = new DataView(b.buffer);
  b[0] = MSG.SNAPSHOT; v.setFloat64(1, time); v.setUint16(9, entries.length);
  for (let i = 0, at = 11; i < entries.length; i++, at += ENTRY_BYTES) {
    const e = entries[i];
    v.setUint16(at, e.id); v.setUint16(at + 2, clamp(Math.round(time - e.t), 0, 65535) || 0);
    if (e.bytes) b.set(e.bytes, at + 4); else writeState(v, at + 4, e.s || {});
  }
  return b;
}
/** @param {ArrayBuffer | Uint8Array} data @returns {{ time: number, entries: { id: number, t: number, s: WireState }[] } | null} */
export function decodeSnapshot(data) {
  const b = bytes(data); if (!b || b.length < 11 || b[0] !== MSG.SNAPSHOT) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.length), n = v.getUint16(9), time = v.getFloat64(1);
  if (b.length !== 11 + n * ENTRY_BYTES || !Number.isFinite(time)) return null;
  const entries = [];
  for (let i = 0, at = 11; i < n; i++, at += ENTRY_BYTES) entries.push({ id: v.getUint16(at), t: time - v.getUint16(at + 2), s: readState(v, at + 4) });
  return { time, entries };
}

/** @param {{ id: number, x: number, y: number }[]} entries @returns {Uint8Array} */
export function encodeMinimap(entries) {
  const b = new Uint8Array(3 + entries.length * 6), v = new DataView(b.buffer);
  b[0] = MSG.MINIMAP; v.setUint16(1, entries.length);
  entries.forEach((e, i) => { const at = 3 + i * 6; v.setUint16(at, e.id); v.setInt16(at + 2, clamp(Math.round(finite(e.x)), -32768, 32767)); v.setInt16(at + 4, clamp(Math.round(finite(e.y)), -32768, 32767)); });
  return b;
}
/** @param {ArrayBuffer | Uint8Array} data @returns {{ id: number, x: number, y: number }[] | null} */
export function decodeMinimap(data) {
  const b = bytes(data); if (!b || b.length < 3 || b[0] !== MSG.MINIMAP) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.length), n = v.getUint16(1);
  if (b.length !== 3 + n * 6) return null;
  const out = [];
  for (let i = 0; i < n; i++) { const at = 3 + i * 6; out.push({ id: v.getUint16(at), x: v.getInt16(at + 2), y: v.getInt16(at + 4) }); }
  return out;
}

/** @param {unknown} d @returns {Uint8Array | null} */
function bytes(d) { return d instanceof Uint8Array ? d : d instanceof ArrayBuffer ? new Uint8Array(d) : null; }
