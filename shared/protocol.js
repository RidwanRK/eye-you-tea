// @ts-check
// How a player's state travels between computers: 15 bytes instead of about 150 of JSON. The game server (Phase 3 of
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
//   9      flags   bit 0: on the motorbike, bit 1: in a race
//   10     steer   -0.7 .. 0.7 rad        0.3 deg
//   11     lean    -0.8 .. 0.8 rad        0.4 deg
//   12     thr     0 .. 1                 1/255      throttle
//   13     foot    0 .. 1                 1/255      a foot down
//   14     shirt   0 .. 255

/** @typedef {{ x: number, y: number, h: number, a: number, v: number, ride: boolean, race?: boolean, steer: number, lean: number, thr: number, foot: number, shirt: number }} WireState */

// Bumped whenever a message changes shape: the server sends away a game of another version (an old copy kept by the
// browser), asking for a reload, rather than misread it. 2: the motorbike (Phase 4).
export const PROTOCOL = 2;
export const STATE_BYTES = 15;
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
  view.setUint8(at + 9, (s.ride ? 1 : 0) | (s.race ? 2 : 0));
  view.setInt8(at + 10, toI8(s.steer, RANGE.steer));
  view.setInt8(at + 11, toI8(s.lean, RANGE.lean));
  view.setUint8(at + 12, toU(s.thr, 0, 1, 255));
  view.setUint8(at + 13, toU(s.foot, 0, 1, 255));
  view.setUint8(at + 14, toU(s.shirt, 0, 255, 255));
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
    race: (view.getUint8(at + 9) & 2) === 2,
    steer: fromI8(view.getInt8(at + 10), RANGE.steer),
    lean: fromI8(view.getInt8(at + 11), RANGE.lean),
    thr: view.getUint8(at + 12) / 255,
    foot: view.getUint8(at + 13) / 255,
    shirt: view.getUint8(at + 14),
  };
}

/** @param {Partial<WireState>} s @returns {Uint8Array} */
export function encodeState(s) { const b = new Uint8Array(STATE_BYTES); writeState(new DataView(b.buffer), 0, s); return b; }
/** @param {Uint8Array} b @returns {WireState | null} null when it is not exactly one state */
export function decodeState(b) { return b instanceof Uint8Array && b.length === STATE_BYTES ? readState(new DataView(b.buffer, b.byteOffset, b.length), 0) : null; }

// ---------------------------------------------------------------- messages between the game and the game server
// Binary messages start with a type byte. Rare messages (hello, who joined, who left) are JSON text instead.
//   to the server    STATE     [1] [state: 15 bytes]                                       = 16 bytes
//   to a player      SNAPSHOT  [1] [server time: f64] [n: u16] n x ([id: u16] [state: 15]) the players near you
//                    MINIMAP   [2] [n: u16] n x ([id: u16] [x: i16] [y: i16], whole metres) everyone, for the map
export const MSG = { STATE: 1, SNAPSHOT: 1, MINIMAP: 2, INPUT: 3, RACE: 4 };

/** @param {Partial<WireState>} s @returns {Uint8Array} */
export function encodeStateMessage(s) {
  const b = new Uint8Array(1 + STATE_BYTES); b[0] = MSG.STATE; writeState(new DataView(b.buffer), 1, s); return b;
}
/** @param {ArrayBuffer | Uint8Array} data @returns {WireState | null} */
export function decodeStateMessage(data) {
  const b = bytes(data);
  return b && b.length === 1 + STATE_BYTES && b[0] === MSG.STATE ? readState(new DataView(b.buffer, b.byteOffset, b.length), 1) : null;
}

/** @typedef {{ id: number, s: Partial<WireState> }} SnapshotEntry */
/** @param {number} time server time in ms @param {SnapshotEntry[]} entries @returns {Uint8Array} */
export function encodeSnapshot(time, entries) {
  const b = new Uint8Array(11 + entries.length * (2 + STATE_BYTES)), v = new DataView(b.buffer);
  b[0] = MSG.SNAPSHOT; v.setFloat64(1, time); v.setUint16(9, entries.length);
  entries.forEach((e, i) => { const at = 11 + i * (2 + STATE_BYTES); v.setUint16(at, e.id); writeState(v, at + 2, e.s); });
  return b;
}
/** @param {ArrayBuffer | Uint8Array} data @returns {{ time: number, entries: { id: number, s: WireState }[] } | null} */
export function decodeSnapshot(data) {
  const b = bytes(data); if (!b || b.length < 11 || b[0] !== MSG.SNAPSHOT) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.length), n = v.getUint16(9);
  if (b.length !== 11 + n * (2 + STATE_BYTES)) return null;
  const entries = [];
  for (let i = 0; i < n; i++) { const at = 11 + i * (2 + STATE_BYTES); entries.push({ id: v.getUint16(at), s: readState(v, at + 2) }); }
  return { time: v.getFloat64(1), entries };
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

// ---------------------------------------------------------------- messages of a race (server/match.js)
// In a race the server moves the riders (Phase 4): a rider sends the keys they press, step by step, numbered from the
// start, and is sent everyone's motorbike exactly as the server has it, with the number of the last of their own
// inputs it has used, so that their game can replay the ones after it.
//   to the server    INPUT  [3] [first input's number: u32] [n: u8] n x [keys: u8]                      = 6 + n bytes
//   to a rider       RACE   [4] [server step: u32] [your last input used: i32] [n: u8] n x RIDER       = 10 + 35 n bytes
//                    RIDER  [id: u16] [flags: u8, bit 0 finished] [x, y, heading, v, steer, lean, throttle, footDown: f32]
export const INPUT_MAX = 32, RIDER_BYTES = 35;

/** @param {number} first @param {number[]} keys @returns {Uint8Array} */
export function encodeInput(first, keys) {
  const n = Math.min(keys.length, INPUT_MAX), b = new Uint8Array(6 + n), v = new DataView(b.buffer);
  b[0] = MSG.INPUT; v.setUint32(1, first >>> 0); b[5] = n; for (let i = 0; i < n; i++) b[6 + i] = keys[i] & 255;
  return b;
}
/** @param {ArrayBuffer | Uint8Array} data @returns {{ first: number, keys: number[] } | null} */
export function decodeInput(data) {
  const b = bytes(data); if (!b || b.length < 6 || b[0] !== MSG.INPUT) return null;
  const n = b[5]; if (n > INPUT_MAX || b.length !== 6 + n) return null;
  return { first: new DataView(b.buffer, b.byteOffset, b.length).getUint32(1), keys: Array.from(b.subarray(6, 6 + n)) };
}

/** @typedef {{ id: number, done: boolean, x: number, y: number, heading: number, v: number, steer: number, lean: number, throttle: number, footDown: number }} Rider */
const RIDER_KEYS = /** @type {const} */ (['x', 'y', 'heading', 'v', 'steer', 'lean', 'throttle', 'footDown']);
/** @param {number} stepNo @param {number} ack @param {Rider[]} riders @returns {Uint8Array} */
export function encodeRace(stepNo, ack, riders) {
  const n = Math.min(riders.length, 255), b = new Uint8Array(10 + n * RIDER_BYTES), v = new DataView(b.buffer);
  b[0] = MSG.RACE; v.setUint32(1, stepNo >>> 0); v.setInt32(5, ack | 0); b[9] = n;
  for (let i = 0; i < n; i++) {
    const r = riders[i], at = 10 + i * RIDER_BYTES;
    v.setUint16(at, r.id); b[at + 2] = r.done ? 1 : 0;
    RIDER_KEYS.forEach((k, j) => v.setFloat32(at + 3 + j * 4, finite(r[k])));
  }
  return b;
}
/** @param {ArrayBuffer | Uint8Array} data @returns {{ step: number, ack: number, riders: Rider[] } | null} */
export function decodeRace(data) {
  const b = bytes(data); if (!b || b.length < 10 || b[0] !== MSG.RACE) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.length), n = b[9];
  if (b.length !== 10 + n * RIDER_BYTES) return null;
  const riders = [];
  for (let i = 0; i < n; i++) {
    const at = 10 + i * RIDER_BYTES, r = /** @type {Rider} */ ({ id: v.getUint16(at), done: (b[at + 2] & 1) === 1 });
    RIDER_KEYS.forEach((k, j) => { r[k] = finite(v.getFloat32(at + 3 + j * 4)); });
    riders.push(r);
  }
  return { step: v.getUint32(1), ack: v.getInt32(5), riders };
}

/** @param {unknown} d @returns {Uint8Array | null} */
function bytes(d) { return d instanceof Uint8Array ? d : d instanceof ArrayBuffer ? new Uint8Array(d) : null; }
