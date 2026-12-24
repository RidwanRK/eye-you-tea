// @ts-check
// How people line up for the glass bridge over the mosque plaza (shared/games/glass.js), the same for the game and the
// game server (server/games.js). Map metres: x east, y north.
//
// Register in the pink circle at the booth (E or a click); once enough have registered the next match is called after
// a countdown, sooner when it is full, and takes the first in line. While a match is on, more can register for the
// ones after it. Once registered you can go anywhere: when your match is called you are taken to the bridge.
export const LINE = {
  min: 2,          // contestants a match needs in the public copies of the campus (1 in a private room)
  call: 20000,     // ms from enough registered to the match being called, for more to join
  full: 6000,      // ms to the call once the next match is full
  area: { x: 38, y: 0, r: 75 }, // the plaza and round it: within this (and a little more) the game's sounds and captions are heard
  warn: 10000,     // ms before the call those in the next match are told they are about to be taken to the bridge
  gap: 400,        // ms between one player's register and leave, so a held key or a twitchy finger does not flood everyone
  every: 250,      // ms: the line is told to everyone at most this often
  grace: 120000,   // ms a place in line is kept for someone whose connection dropped, or who reloaded the page
  back: 30000,     // ms a contestant's place on the bridge is kept, likewise
  slack: 1.5,      // metres round the circle the server still counts as in it (its idea of where you are lags a little)
};
/** @param {{ x: number, y: number, r: number }} c @param {number} x @param {number} y */
export const inCircle = (c, x, y) => Math.hypot(x - c.x, y - c.y) < c.r;
