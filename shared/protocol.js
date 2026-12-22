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
//   8      v       0 .. 12.75 m/s         5 cm/s     speed
//   9      flags   bit 0: on the bike
//   10     steer   -0.7 .. 0.7 rad        0.3 deg
//   11     lean    -0.6 .. 0.6 rad        0.3 deg
//   12     ped     0 .. 1                 1/255      pedalling
//   13     foot    0 .. 1                 1/255      a foot down
//   14     shirt   0 .. 255

/** @typedef {{ x: number, y: number, h: number, a: number, v: number, ride: boolean, steer: number, lean: number, ped: number, foot: number, shirt: number }} WireState */

export const STATE_BYTES = 15;
export const RANGE = { x: 400, y: 400, h: 40, v: 12.75, steer: 0.7, lean: 0.6 };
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
  view.setUint8(at + 9, s.ride ? 1 : 0);
  view.setInt8(at + 10, toI8(s.steer, RANGE.steer));
  view.setInt8(at + 11, toI8(s.lean, RANGE.lean));
  view.setUint8(at + 12, toU(s.ped, 0, 1, 255));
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
    steer: fromI8(view.getInt8(at + 10), RANGE.steer),
    lean: fromI8(view.getInt8(at + 11), RANGE.lean),
    ped: view.getUint8(at + 12) / 255,
    foot: view.getUint8(at + 13) / 255,
    shirt: view.getUint8(at + 14),
  };
}

/** @param {Partial<WireState>} s @returns {Uint8Array} */
export function encodeState(s) { const b = new Uint8Array(STATE_BYTES); writeState(new DataView(b.buffer), 0, s); return b; }
/** @param {Uint8Array} b @returns {WireState | null} null when it is not exactly one state */
export function decodeState(b) { return b instanceof Uint8Array && b.length === STATE_BYTES ? readState(new DataView(b.buffer, b.byteOffset, b.length), 0) : null; }
