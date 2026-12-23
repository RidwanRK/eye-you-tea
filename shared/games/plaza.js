// @ts-check
// Where the mini-games on the mosque plaza happen, the same for the game and the game server (server/games.js).
// Map metres: x east, y north, h up. The plaza runs from the auditorium's east wall (x ≈ 14) to the cafeteria's
// west arcade (x ≈ 52), between the globe lamps (y ≈ ±7) and the mosque (y < -17).

// ---------------------------------------------------------------- Red Light, Green Light
// From the start line by the cafeteria, west across the plaza to the finish line at the auditorium, on foot.
export const RLGL = {
  start: { x0: 50, x1: 53, y0: -14, y1: 9 },   // stand in here when the lobby closes to play
  finishX: 18.5,                                 // across this line (going west) and you are safe
  bounds: { x0: 14, x1: 56, y0: -17, y1: 13 },   // leave this and you are out
  watcher: { x: 15.6, y: -2.5 },                 // the sentinel, its back to the auditorium wall
  board: { x: 34, y: 13.2 },                     // the countdown board at the north edge of the course
  lobby: 30000, play: 75000, results: 8000,      // ms
  green: [2000, 5000], red: [2000, 4000],        // how long each light lasts, at random within these
  grace: 700,                                    // ms after red to stop moving
  drift: 0.45,                                   // metres of movement allowed during red, for jitter
  runs: 2.6,                                     // m/s: faster than a walk (1.45) is running, and out
};

/** @param {number} x @param {number} y */
export const inStartBox = (x, y) => x >= RLGL.start.x0 && x <= RLGL.start.x1 && y >= RLGL.start.y0 && y <= RLGL.start.y1;
/** @param {number} x @param {number} y */
export const onCourse = (x, y) => x >= RLGL.bounds.x0 && x <= RLGL.bounds.x1 && y >= RLGL.bounds.y0 && y <= RLGL.bounds.y1;

// ---------------------------------------------------------------- the scheduler
// One plaza game at a time, taking turns, while enough people are near the plaza.
export const PLAZA = { x: 35, y: 0, near: 110, gap: 100000, first: 20000 };
