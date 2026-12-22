// Race tracks (data/tracks, shared/race.js): each one is up to date with its route, can be started from every grid
// place, and can be ridden, alone and as a full field of 12 bumping into each other.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { TRACKS } from '../shared/tracks.js';
import { makeTrack } from '../scripts/make-track.js';
import { Collision } from '../shared/collision.js';
import { newPlayer, mount, step, collidePlayers, TICK, KEY } from '../shared/sim.js';
import { Progress, crosses, wrongWay, nearestOnPath } from '../shared/race.js';
import { Autopilot } from '../shared/autopilot.js';

const col = Collision.fromJSON(JSON.parse(readFileSync(new URL('../data/collision.json', import.meta.url), 'utf8')));
const world = { col, spawn: { x: 0, y: 0, heading: 0 } };

// riders on the grid with the autopilot, raced until all finish or time runs out
function race(track, n, seconds = 400) {
  const riders = track.grid.slice(0, n).map((g, i) => { const s = newPlayer(world); mount(s, g.x, g.y, g.heading); return { s, ap: new Autopilot(track, (i % 4) / 4), pr: new Progress(track, 0) }; });
  for (let k = 0; k < seconds / TICK && riders.some(r => !r.pr.done); k++) {
    const was = riders.map(r => [r.s.x, r.s.y]);
    for (const r of riders) if (!r.pr.done) step(r.s, r.ap.keys(r.s), 0, world);
    collidePlayers(riders.filter(r => !r.pr.done).map(r => r.s), col);
    riders.forEach((r, i) => r.pr.move(was[i][0], was[i][1], r.s.x, r.s.y, k + 1));
  }
  return riders;
}

for (const track of TRACKS) describe(`track ${track.name}`, () => {
  it('is what scripts/make-track.js makes of its route (run npm run make:track after changing it)', () => {
    expect(JSON.parse(JSON.stringify(makeTrack(track)))).toEqual(track);
  }, 60000);

  it('has 12 grid places clear of walls and of each other, behind the start line', () => {
    expect(track.grid.length).toBe(12);
    for (const g of track.grid) {
      expect(col.blocked(g.x, g.y, 0.8)).toBe(false);
      expect(crosses(track.gates[0], g.x, g.y, g.x + Math.sin(g.heading) * 30, g.y - Math.cos(g.heading) * 30)).toBe(true);
    }
    for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) expect(Math.hypot(track.grid[i].x - track.grid[j].x, track.grid[i].y - track.grid[j].y)).toBeGreaterThan(2.4);
  });

  it('can be ridden alone, every lap, without stopping', () => {
    const [r] = race(track, 1);
    expect(r.pr.done).toBe(true);
    const laps = r.pr.lapSteps().map(t => t * TICK);
    console.log(`${track.name}: laps of ${laps.map(t => t.toFixed(1)).join(', ')} s alone`);
    for (const t of laps) expect(t).toBeLessThan(track.length / 11);
  });

  it('can be raced by a full field of 12, all finishing', () => {
    const riders = race(track, 12);
    expect(riders.every(r => r.pr.done)).toBe(true);
  }, 60000);
});

describe('gates and laps', () => {
  const track = TRACKS[0], g = track.gates[3], ahead = [Math.sin(g.heading), -Math.cos(g.heading)];
  const before = [g.x - ahead[0] * 2, g.y - ahead[1] * 2], after = [g.x + ahead[0] * 2, g.y + ahead[1] * 2];

  it('counts a gate crossed forwards between its ends, not backwards or round its end', () => {
    expect(crosses(g, ...before, ...after)).toBe(true);
    expect(crosses(g, ...after, ...before)).toBe(false);
    const out = [g.a[0] + (g.a[0] - g.x), g.a[1] + (g.a[1] - g.y)]; // beyond its left end
    expect(crosses(g, out[0] - ahead[0] * 2, out[1] - ahead[1] * 2, out[0] + ahead[0] * 2, out[1] + ahead[1] * 2)).toBe(false);
  });

  it('counts only the next gate: skipping one gains nothing', () => {
    const pr = new Progress(track, 0), through = i => { const q = track.gates[i], d = [Math.sin(q.heading), -Math.cos(q.heading)]; return pr.move(q.x - d[0], q.y - d[1], q.x + d[0], q.y + d[1], i); };
    expect(through(0)).toBe('gate'); // off the grid
    expect(through(2)).toBe(null); // gate 1 skipped
    expect(pr.next).toBe(1);
    for (let i = 1; i < track.gates.length; i++) expect(through(i)).toBe('gate');
    expect(through(0)).toBe('lap');
    expect(pr.lap).toBe(1);
  });

  it('knows the wrong way', () => {
    const i = nearestOnPath(track, g.x, g.y);
    expect(wrongWay(track, i, g.heading)).toBe(false);
    expect(wrongWay(track, i, g.heading + Math.PI)).toBe(true);
  });

  it('cannot be beaten by riding into the start line backwards and forwards', () => {
    const pr = new Progress(track, 0), s = track.gates[0], d = [Math.sin(s.heading), -Math.cos(s.heading)];
    for (let i = 0; i < 10; i++) { pr.move(s.x - d[0], s.y - d[1], s.x + d[0], s.y + d[1], i); pr.move(s.x + d[0], s.y + d[1], s.x - d[0], s.y - d[1], i); }
    expect(pr.lap).toBe(0);
  });
});
