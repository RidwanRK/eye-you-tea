// @ts-check
// The motorbikes and bicycles players have left standing about: what a game says of its own, and what the server
// (server/room.js) passes on to everyone. Those still at the campus map, where everybody's wait, are not mentioned.
import { RANGE } from './protocol.js';

/** kind: 0 the motorbike, 1 the bicycle; then the place, the height of the ground there, heading and lean
 * @typedef {[kind: number, x: number, y: number, h: number, a: number, lean: number]} Parked */
/** The least time between two such messages of one game, ms. */
export const PARK_EVERY = 500;
const SAME = 1; // m from where it waited at first: not moved

/** What my game says of mine. @param {import('./sim.js').PlayerState} s @param {{ motorbike: { x: number, y: number }, cycle: { x: number, y: number } } | undefined} rides where they wait at first @returns {Parked[]} */
export function parkedOf(s, rides) {
  /** @type {Parked[]} */
  const list = [], cm = (/** @type {number} */ v) => Math.round(v * 100) / 100;
  for (const b of [s.bike, s.other]) {
    const at = rides?.[b.kind]; if (s.ride && b === s.bike || at && Math.hypot(b.x - at.x, b.y - at.y) < SAME) continue;
    list.push([b.kind === 'cycle' ? 1 : 0, cm(b.x), cm(b.y), cm(b.h), cm(b.heading), cm(b.lean)]);
  }
  return list.sort((a, b) => a[0] - b[0]);
}

/** A list that came from somebody else's computer: as it should be, or null. @param {unknown} v @returns {Parked[] | null} */
export function readParked(v) {
  if (!Array.isArray(v) || v.length > 2) return null;
  for (const p of v) {
    if (!Array.isArray(p) || p.length !== 6 || !p.every(Number.isFinite) || p[0] !== 0 && p[0] !== 1) return null;
    if (Math.abs(p[1]) > RANGE.x || Math.abs(p[2]) > RANGE.y || p[3] < 0 || p[3] > RANGE.h || Math.abs(p[4]) > 1000 || Math.abs(p[5]) > 1.6) return null;
  }
  return v.length === 2 && v[0][0] === v[1][0] ? null : v;
}
