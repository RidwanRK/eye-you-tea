// @ts-check
// The glass bridge: from a steel deck on the cafeteria roof, west over the plaza to a deck on the auditorium roof.
// Rows of two glass panels side by side; in each row one is tempered and holds, the other breaks. The game server
// (server/games.js) picks which, keeps it to itself, and tells everyone only what has been stood on. Shared by the
// game (src/games/glass.js, src/bridge.js) and the server, which check the same rectangles.
// Map metres: x east, y north, h up. Walking west, side 1 (north) is on your right and side 0 (south) on your left.

export const ROWS = 15, LEN = 1.6, WIDE = 1.3, MID = 0.35; // panel: LEN along the bridge, WIDE across; MID: half the gap between the two
export const START = { x0: 56.0, x1: 60.5, y0: -2.2, y1: 2.2, h: 12.45 }; // deck on the cafeteria roof
export const FINISH = { x0: 9.0, x1: 14.6, y0: -2.2, y1: 2.2, h: 13.05 };  // deck on the auditorium roof
export const GAP = (START.x0 - FINISH.x1 - ROWS * LEN) / (ROWS + 1);          // ≈ 1.09 m: too far to step across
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

// ---------------------------------------------------------------- jumping
// A standing jump, as the body does it: one push-off, then nothing but gravity, so the speed over the ground stays what
// it was at the push-off. The longer the jump the higher it goes, as people do. REACH is a very good standing jump.
export const GRAVITY = 9.8, REACH = 3.3;
const EASY = 2.7, INSET = 0.3, TURN = 40 * Math.PI / 180; // m jumped without stretching; m kept from the edges when landing; how far off one may aim
const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => Math.min(hi, Math.max(lo, v));

/** @typedef {{ x: number, y: number, h: number }} Point */
/** @typedef {Point & { row: number, side: number }} Landing row ROWS: the far deck */
/** @typedef {{ from: Point, vx: number, vy: number, vz: number, time: number }} Leap */

/** The push-off that lands at `to`, and how long it takes. @param {Point} from @param {Point} to @returns {Leap} */
export function leap(from, to) {
  const d = Math.hypot(to.x - from.x, to.y - from.y), rise = to.h - from.h, top = clamp(0.22 * d, 0.35, 0.6) + Math.max(0, rise);
  const vz = Math.sqrt(2 * GRAVITY * top), time = (vz + Math.sqrt(vz * vz - 2 * GRAVITY * rise)) / GRAVITY;
  return { from: { ...from }, vx: (to.x - from.x) / time, vy: (to.y - from.y) / time, vz, time };
}
/** Where a leap has got to after t seconds. @param {Leap} l @param {number} t @returns {Point} */
export const along = (l, t) => ({ x: l.from.x + l.vx * t, y: l.from.y + l.vy * t, h: l.from.h + l.vz * t - GRAVITY * t * t / 2 });

/** Where someone at x, y would land in a row: the middle of the panel if that is an easy jump, else as near it as they
 * can; null when out of reach. @param {number} x @param {number} y @param {number} row @param {number} side @returns {Landing | null} */
export function landing(x, y, row, side) {
  const far = row >= ROWS, r = far ? FINISH : panel(row, side);
  const lo = { x: r.x0 + INSET, y: r.y0 + INSET }, hi = { x: r.x1 - INSET, y: r.y1 - INSET };
  const near = { x: clamp(x, lo.x, hi.x), y: clamp(y, lo.y, hi.y) }, mid = far ? { x: r.x1 - 0.8, y: near.y } : { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 };
  if (Math.hypot(near.x - x, near.y - y) > REACH) return null;
  let to = near;
  for (let k = 1; k <= 10; k++) { const p = { x: near.x + (mid.x - near.x) * k / 10, y: near.y + (mid.y - near.y) * k / 10 }; if (Math.hypot(p.x - x, p.y - y) <= EASY) to = p; }
  return { ...to, h: r.h, row, side };
}
/** The landing someone at x, y on (row, side) means, going the way dx, dy: the one most in line with it among the panels
 * around theirs (row -1: the start deck). @param {number} x @param {number} y @param {number} row @param {number} side
 * @param {number} dx @param {number} dy @returns {Landing | null} */
export function target(x, y, row, side, dx, dy) {
  /** @type {Landing | null} */
  let best = null;
  let least = TURN;
  for (let r = Math.max(0, row - 1); r <= Math.min(ROWS, row + 1); r++) for (const s of r === ROWS ? [side] : [0, 1]) {
    if (r === row && s === side) continue;
    const to = landing(x, y, r, s); if (!to) continue;
    const m = r === ROWS ? to : centre(panel(r, s)), ax = m.x - x, ay = m.y - y, off = Math.abs(Math.atan2(ax * dy - ay * dx, ax * dx + ay * dy));
    if (off < least) { least = off; best = to; }
  }
  return best;
}

// ---------------------------------------------------------------- stones
// A stone from the shop (STONE in shared/coins.js), thrown at a panel of the next row: it rings on glass that holds, and goes
// through glass that does not. TOSS: s from the hand to the glass.
export const TOSS = 0.9;
const HAND = 1.6, RIGHT = 0.3; // m above the feet, and to the right of them, that it leaves the hand
/** The flight of a stone thrown by someone standing at `from` to the middle of a panel. @param {Point} from @param {Panel} to @returns {Leap} */
export function toss(from, to) {
  const c = centre(to), h = from.h + HAND, dx = c.x - from.x, dy = c.y - from.y, d = Math.hypot(dx, dy) || 1, x = from.x + dy / d * RIGHT, y = from.y - dx / d * RIGHT;
  return { from: { x, y, h }, vx: (c.x - x) / TOSS, vy: (c.y - y) / TOSS, vz: (c.h - h) / TOSS + GRAVITY * TOSS / 2, time: TOSS };
}
/** The row someone standing there is on: -1 on the start deck, null when on neither that nor a panel.
 * @param {number} x @param {number} y @param {number} h @returns {number | null} */
export const rowAt = (x, y, h) => (onStart(x, y, h) ? -1 : panelAt(x, y, h)?.row ?? null);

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
