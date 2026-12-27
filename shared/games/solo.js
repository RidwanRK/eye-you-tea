// @ts-check
// What the games played alone (penalties, the nets, fishing) tell those watching, through the game server. Both the server
// (server/room.js) and the watching side (src/games/watch.js) go by this list: anything else a game sends is dropped, as
// it comes from strangers.

/** each game's events, and how many numbers go with each @type {Record<string, Record<string, number>>} */
export const EVENTS = {
  penalties: { in: 0, out: 0, tick: 2, set: 2, hold: 0, run: 16, go: 0, ball: 9, res: 3 },
  nets: { in: 0, out: 0, tick: 3, next: 4, bowl: 13, swing: 9, hit: 10, field: 5, bails: 3, res: 2 },
  fishing: { in: 0, out: 0, tick: 2, set: 2, hold: 0, cast: 3, nib: 0, bite: 1, hook: 2, fight: 6, land: 2, lost: 1 },
};
/** Whether there is such an event. @param {unknown} k @param {unknown} ev */
export const isEvent = (k, ev) => typeof k === 'string' && typeof ev === 'string' && Object.hasOwn(EVENTS, k) && Object.hasOwn(EVENTS[k], ev);
/** Whether it comes with the numbers it should. @param {Record<string, unknown>} m */
export const wellFormed = m => isEvent(m.k, m.ev) && typeof m.T === 'number' && Number.isFinite(m.T) && m.T >= 0
  && Array.isArray(m.d) && m.d.length === EVENTS[String(m.k)][String(m.ev)] && m.d.every(v => typeof v === 'number' && Math.abs(v) <= 1000);
