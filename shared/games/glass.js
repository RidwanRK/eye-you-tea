// @ts-check
// The glass bridge: from a steel deck on the cafeteria roof, west over the plaza to a deck on the auditorium roof.
// Rows of two glass panels side by side; in each row one is tempered and holds, the other breaks. The game server
// (server/games.js) picks which, keeps it to itself, and tells everyone only what has been stood on. Shared by the
// game (src/games/glass.js, src/bridge.js) and the server, which check the same rectangles.
// Map metres: x east, y north, h up. Walking west, side 1 (north) is on your right and side 0 (south) on your left.

export const ROWS = 15, LEN = 1.6, WIDE = 1.3, MID = 0.35; // panel: LEN along the bridge, WIDE across; MID: half the gap between the two
export const START = { x0: 56.0, x1: 60.5, y0: -2.2, y1: 2.2, h: 12.45 }; // deck on the cafeteria roof
export const FINISH = { x0: 9.0, x1: 14.6, y0: -2.2, y1: 2.2, h: 13.05 };  // deck on the auditorium roof
export const GAP = (START.x0 - FINISH.x1 - ROWS * LEN) / (ROWS + 1);          // ≈ 1.09 m: too far to walk across, and a panel too long to jump over
export const BOOTH = { x: 49.0, y: 13.5, r: 3.5 };                            // the pink circle to register in, on the plaza by the cafeteria
export const ZONE = { x0: FINISH.x0 - 1, x1: START.x1 + 1, y0: -3.5, y1: 3.5 }; // the bridge and its decks, and the fall below them
// Contestants in one match. Fifteen rows break about 7.5 of them on average, so with 10 someone gets across most times
// (85 %), and those at the back still have choices to make.
export const MAX = 10;
export const TIMES = { ready: 8000, play: 150000, results: 8000 }; // ready: from the call (and the lift up) to the first jump

/** @typedef {{ row: number, side: number, x0: number, x1: number, y0: number, y1: number, h: number }} Panel */

/** The panels, row by row from the cafeteria. @type {Panel[]} */
export const PANELS = [];
for (let row = 0; row < ROWS; row++) {
  const x1 = START.x0 - GAP - row * (LEN + GAP), h = START.h + (FINISH.h - START.h) * (row + 1) / (ROWS + 1);
  for (const side of [0, 1]) PANELS.push({ row, side, x0: x1 - LEN, x1, y0: side ? MID : -MID - WIDE, y1: side ? MID + WIDE : -MID, h });
}
/** @param {number} row @param {number} side */
export const panel = (row, side) => PANELS[row * 2 + side];
export const centre = (/** @type {Panel} */ p) => ({ x: (p.x0 + p.x1) / 2, y: (p.y0 + p.y1) / 2, h: p.h });

/** The panel someone standing at x, y, h is on, if any (a little margin round the glass, as feet are not points).
 * @param {number} x @param {number} y @param {number} h @returns {Panel | null} */
export function panelAt(x, y, h) {
  for (const p of PANELS) if (x >= p.x0 - 0.15 && x <= p.x1 + 0.15 && y >= p.y0 - 0.15 && y <= p.y1 + 0.15 && Math.abs(h - p.h) < 0.12) return p;
  return null;
}
const inside = (/** @type {{ x0: number, x1: number, y0: number, y1: number }} */ r, /** @type {number} */ x, /** @type {number} */ y, m = 0) => x >= r.x0 - m && x <= r.x1 + m && y >= r.y0 - m && y <= r.y1 + m;
/** @param {number} x @param {number} y @param {number} h */
export const onStart = (x, y, h) => inside(START, x, y, 0.1) && Math.abs(h - START.h) < 0.6;
/** @param {number} x @param {number} y @param {number} h */
export const onFinish = (x, y, h) => inside(FINISH, x, y, 0.1) && Math.abs(h - FINISH.h) < 0.6;
/** @param {number} x @param {number} y */
export const inZone = (x, y) => inside(ZONE, x, y);
/** Up on the bridge: on a deck, on the glass, or in a jump between, not on the plaza below or falling to it.
 * @param {number} x @param {number} y @param {number} h */
export const onBridge = (x, y, h) => inside(ZONE, x, y) && h > START.h - 3;
/** @param {number} x @param {number} y */
export const atBooth = (x, y) => Math.hypot(x - BOOTH.x, y - BOOTH.y) < BOOTH.r;

// Places on the decks: where each contestant is put when their match is called (by order in line), and where
// people are put back down on the plaza afterwards.
/** @param {number} i */
export const startSpot = i => ({ x: 57.2 + (i % 4) * 0.9, y: -1.5 + Math.floor(i / 4) * 1.0, h: START.h, a: -Math.PI / 2 });
export const DOWN = { start: { x: 47.5, y: 2.5, h: 0, a: -Math.PI / 2 }, finish: { x: 19.5, y: 3.5, h: 0, a: Math.PI / 2 } };

// Where a contestant's motorbike is put when they are taken up: on the plaza in front of the cafeteria steps, clear of the
// booth and of the ground under the bridge, so that it is at hand when they come down.
export const BIKE = { x: 52, y: 6, a: 0 };

// A small seeded random number generator, so a bridge can be laid out from one number.
/** @param {number} seed */
export function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
