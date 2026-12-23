// The glass bridge's steelwork, which stays up between games: a deck on the cafeteria roof and one on the auditorium
// roof, each with a railing on three sides and a slim tower at its bridge end, cables hung between the towers, and a
// light steel frame for every row of panels. The glass itself comes and goes with the game (src/games/glass.js).
// The decks and their railings are part of what stops people (data/collision.json), as only the game takes anyone up.
import { brush, bar, place } from './props.js';
import { START, FINISH, PANELS, ROWS, MID, WIDE } from '../shared/games/glass.js';

const DARK = 0x24282c, RAIL = 0x3a3f44, CABLE = 0x15181b;

export function buildBridge(batch, col) {
  const b = brush(batch, col, place(0, 0, 0)); // map x, y -> local x, -z
  for (const [d, open] of [[START, 'w'], [FINISH, 'e']]) deck(b, col, d, open);
  // rails along both outer edges and the middle of each row: the frame the glass sits in
  const edge = MID + WIDE + 0.05;
  for (const p of PANELS) if (p.side === 0) {
    for (const y of [-edge, -MID + 0.02, MID - 0.02, edge]) bar(b, RAIL, [p.x0 - 0.05, p.h - 0.06, -y], [p.x1 + 0.05, p.h - 0.06, -y], 0.07);
    for (const x of [p.x0, p.x1]) bar(b, RAIL, [x, p.h - 0.08, edge], [x, p.h - 0.08, -edge], 0.06);
  }
  // a tower at each end, and two cables between them sagging to just over the middle rows, with a hanger to each frame
  const top = (d, x) => ({ x, h: d.h + 4.6 });
  const towers = [top(START, START.x0 + 0.25), top(FINISH, FINISH.x1 - 0.25)];
  for (const t of towers) for (const s of [-1, 1]) {
    b.tone(DARK, 0.18, t.h - (t === towers[0] ? START.h : FINISH.h), 0.18, t.x, (t.h + (t === towers[0] ? START.h : FINISH.h)) / 2, -s * (edge + 0.25));
  }
  for (const t of towers) bar(b, DARK, [t.x, t.h, -(edge + 0.25)], [t.x, t.h, edge + 0.25], 0.16);
  const mid = (PANELS[0].h + PANELS.at(-1).h) / 2 + 1.1, a = towers[0], z = towers[1];
  const cable = x => { const t = (a.x - x) / (a.x - z.x), straight = a.h + (z.h - a.h) * t; return straight - (straight - mid) * 4 * t * (1 - t); };
  for (const s of [-1, 1]) {
    const y = -s * (edge + 0.25);
    for (let i = 0; i < 24; i++) { const x0 = a.x + (z.x - a.x) * i / 24, x1 = a.x + (z.x - a.x) * (i + 1) / 24; bar(b, CABLE, [x0, cable(x0), y], [x1, cable(x1), y], 0.035); }
    for (let r = 0; r < ROWS; r++) { const p = PANELS[r * 2], x = (p.x0 + p.x1) / 2; bar(b, CABLE, [x, cable(x), y], [x, p.h - 0.06, y * edge / (edge + 0.25)], 0.02); }
  }
}

// A steel deck with a railing on three sides, open on the bridge side.
function deck(b, col, d, open) {
  const t = 0.16, cx = (d.x0 + d.x1) / 2, cy = (d.y0 + d.y1) / 2, L = d.x1 - d.x0, W = d.y1 - d.y0;
  b.tone(DARK, L, t, W, cx, d.h - t / 2, -cy);
  for (const x of [d.x0 + 0.3, d.x1 - 0.3]) for (const y of [d.y0 + 0.3, d.y1 - 0.3]) b.tone(DARK, 0.14, 1.1, 0.14, x, d.h - t - 0.55, -y); // legs down to the roof
  col.addFlat([[d.x0, d.y0], [d.x1, d.y0], [d.x1, d.y1], [d.x0, d.y1]], d.h);
  const sides = { n: [[d.x0, d.y1], [d.x1, d.y1]], s: [[d.x0, d.y0], [d.x1, d.y0]], e: [[d.x1, d.y0], [d.x1, d.y1]], w: [[d.x0, d.y0], [d.x0, d.y1]] };
  col.storey(d.h - 0.5, d.h + 3); // the railing only stops feet up here, not anyone in the building below
  for (const [k, [p, q]] of Object.entries(sides)) {
    if (k === open) continue;
    for (const h of [0.5, 1.0]) bar(b, RAIL, [p[0], d.h + h, -p[1]], [q[0], d.h + h, -q[1]], 0.05);
    const n = Math.max(2, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 1.1));
    for (let i = 0; i <= n; i++) { const x = p[0] + (q[0] - p[0]) * i / n, y = p[1] + (q[1] - p[1]) * i / n; bar(b, RAIL, [x, d.h, -y], [x, d.h + 1.02, -y], 0.05); }
    col.addWall(p[0], p[1], q[0], q[1], 0.08);
  }
  col.storey();
}
