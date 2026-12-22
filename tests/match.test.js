// The race server's rules (server/match.js): the lobby, the start, movement only from keys, gates and laps judged by
// the server, and results.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Match, SEATS, LOBBY_WAIT, COUNTDOWN, RESULTS, CUT_OFF, QUEUE, STEP_MS } from '../server/match.js';
import { Collision } from '../shared/collision.js';
import { TRACKS } from '../shared/tracks.js';
import { encodeInput, decodeRace, encodeStateMessage, MSG, PROTOCOL } from '../shared/protocol.js';
import { newPlayer, mount, step, KEY } from '../shared/sim.js';
import { Autopilot } from '../shared/autopilot.js';

const col = Collision.fromJSON(JSON.parse(readFileSync(new URL('../data/collision.json', import.meta.url), 'utf8')));
const track = TRACKS[0];
const conn = () => ({ sent: [], closed: null, send(d) { this.sent.push(d); }, close(c, r) { this.closed = [c, r]; } });
const texts = c => c.sent.filter(d => typeof d === 'string').map(d => JSON.parse(d));
const last = (c, t) => texts(c).filter(m => m.t === t).at(-1);
const races = c => c.sent.filter(d => d instanceof Uint8Array && d[0] === MSG.RACE).map(decodeRace);

function setup() {
  let t = 1_000_000; const results = [], said = [];
  const match = new Match({ track, col, now: () => t, onResults: r => results.push(...r), onAnnounce: (text, channels) => said.push({ text, channels }) });
  return { match, results, said, later: ms => { t += ms; }, get t() { return t; } };
}
function arrive(match, name, device = `dev${name.toLowerCase()}00000`) {
  const c = conn(), id = match.join(c);
  match.message(id, JSON.stringify({ t: 'hello', v: PROTOCOL, name, shirt: 2, device, channel: { name: 'main-1', id: 40 + id } }));
  return { c, id };
}
const ready = (match, id, on = true) => match.message(id, JSON.stringify({ t: 'ready', on }));
// run the clock on, ticking every 25 ms as server/race.js does
const run = (env, ms) => { for (let k = 0; k < ms / 25; k++) { env.later(25); env.match.tick(); } };

describe('the lobby', () => {
  it('starts at once when everyone is ready: alone, a time trial', () => {
    const env = setup(), a = arrive(env.match, 'Anika');
    ready(env.match, a.id);
    env.match.tick();
    expect(env.match.state).toBe('countdown');
    const r = env.match.riders.get(a.id);
    expect([r.s.x, r.s.y]).toEqual([track.grid[0].x, track.grid[0].y]);
    run(env, COUNTDOWN);
    expect(env.match.state).toBe('racing');
  });

  it(`waits ${LOBBY_WAIT / 1000} s for the others once two are ready, and races those who are`, () => {
    const env = setup(), a = arrive(env.match, 'A'), b = arrive(env.match, 'B'), c = arrive(env.match, 'C');
    ready(env.match, a.id); env.match.tick();
    expect(env.match.state).toBe('lobby');
    env.later(1000); ready(env.match, b.id); env.match.tick();
    expect(last(c.c, 'lobby').startsAt).toBe(env.t - 1000 + LOBBY_WAIT);
    run(env, LOBBY_WAIT - 1100); expect(env.match.state).toBe('lobby');
    run(env, 200); expect(env.match.state).toBe('countdown');
    expect(env.match.racers.map(r => r.id)).toEqual([a.id, b.id]);
  });

  it(`turns away rider ${SEATS + 1}, and a game of another version`, () => {
    const env = setup();
    for (let i = 0; i < SEATS; i++) arrive(env.match, 'P' + i);
    const c = conn(); expect(env.match.join(c)).toBe(null); expect(texts(c)).toEqual([{ t: 'full' }]);
    const env2 = setup(), d = conn(), id = env2.match.join(d);
    env2.match.message(id, JSON.stringify({ t: 'hello', v: 1, name: 'Old' }));
    expect(last(d, 'bye').why).toMatch(/reload/);
  });
});

describe('movement in a race', () => {
  function started(n = 1) {
    const env = setup(), riders = [];
    for (let i = 0; i < n; i++) { const r = arrive(env.match, 'R' + i); riders.push(r); ready(env.match, r.id); }
    env.match.tick(); run(env, COUNTDOWN);
    return { env, riders };
  }

  it('moves a rider by their keys exactly as the game does, and says which keys it used', () => {
    const { env, riders: [a] } = started(), keys = Array(30).fill(KEY.FWD | KEY.RUN);
    env.match.message(a.id, encodeInput(0, keys));
    run(env, 30 * STEP_MS);
    const own = newPlayer({ col, spawn: { x: 0, y: 0, heading: 0 } }), g = track.grid[0]; mount(own, g.x, g.y, g.heading);
    const used = env.match.riders.get(a.id).ack + 1;
    for (let k = 0; k < env.match.stepNo; k++) step(own, k < used ? keys[k] : keys[used - 1], 0, { col, spawn: { x: 0, y: 0, heading: 0 } });
    const r = env.match.riders.get(a.id).s;
    expect([r.x, r.y, r.bike.v]).toEqual([own.x, own.y, own.bike.v]);
    expect(used).toBe(Math.min(30, env.match.stepNo));
  });

  it(`gains nothing by sending keys faster than the clock: at most ${QUEUE} wait`, () => {
    const { env, riders: [a] } = started(), fast = started().env, b = fast.match.racers[0];
    env.match.message(a.id, encodeInput(0, Array(30).fill(KEY.FWD | KEY.RUN))); // all at once
    fast.match.message(b.id, encodeInput(0, Array(1).fill(KEY.FWD | KEY.RUN))); // one, then held
    expect(env.match.riders.get(a.id).queue.length).toBe(QUEUE);
    run(env, 1000); run(fast, 1000);
    expect(env.match.riders.get(a.id).s.y).toBeCloseTo(b.s.y, 6);
  });

  it('pays no attention to a rider saying where they are', () => {
    const { env, riders: [a] } = started(), r = env.match.riders.get(a.id).s, g = track.gates[5];
    for (let i = 0; i < 20; i++) env.match.message(a.id, encodeStateMessage({ x: g.x, y: g.y, ride: true }));
    run(env, 500);
    expect(Math.hypot(r.x - track.grid[0].x, r.y - track.grid[0].y)).toBeLessThan(0.01);
  });

  it('takes a rider who asks back to their last gate, with no gate counted for it', () => {
    const { env, riders: [a] } = started(), p = env.match.riders.get(a.id);
    env.match.message(a.id, encodeInput(0, [KEY.RESPAWN]));
    run(env, 100);
    expect([p.s.x, p.s.y]).toEqual([track.grid[0].x, track.grid[0].y]); // no gate yet: the grid place
    expect(p.progress.next).toBe(0);
  });
});

describe('a whole race', () => {
  // each rider's game drives with the autopilot, sending its keys a few steps at a time as src/net-race.js does
  function race(n) {
    const env = setup(), riders = [];
    for (let i = 0; i < n; i++) { const r = arrive(env.match, 'Rider' + i); riders.push(r); ready(env.match, r.id); }
    env.match.tick(); run(env, COUNTDOWN);
    const drivers = riders.map((r, i) => ({ ...r, ap: new Autopilot(track, i / n), sent: 0 }));
    for (let k = 0; k < 400 * 40 && env.match.state === 'racing'; k++) {
      env.later(25);
      for (const d of drivers) { // keys for every step up to the clock, worked out from where the server has them
        const s = env.match.riders.get(d.id)?.s, due = Math.floor((env.t - env.match.go) / STEP_MS) + 1;
        if (!s || d.sent >= due) continue;
        const keys = Array(due - d.sent).fill(d.ap.keys(s));
        env.match.message(d.id, encodeInput(d.sent, keys)); d.sent = due;
      }
      env.match.tick();
    }
    return { env, riders };
  }

  it('finishes with everyone placed by finishing time, the winner announced and every time recorded', () => {
    const { env, riders } = race(4);
    expect(env.match.state).toBe('results');
    const res = last(riders[0].c, 'results').list;
    expect(res.map(r => r.place)).toEqual([1, 2, 3, 4]);
    expect(res.every(r => r.raceMs > 0 && r.lapMs > 0 && r.lapMs < r.raceMs)).toBe(true);
    for (let i = 1; i < res.length; i++) expect(res[i].raceMs).toBeGreaterThanOrEqual(res[i - 1].raceMs);
    expect(env.said).toEqual([{ text: expect.stringMatching(/^\S+ won Ring Road in \d:\d\d\.\d$/), channels: ['main-1'] }]);
    expect(env.results.map(r => r.device).sort()).toEqual(riders.map((_, i) => `devrider${i}00000`).sort());
    run(env, RESULTS + 100);
    expect(env.match.state).toBe('lobby');
    expect(env.match.racers.length).toBe(0);
  }, 60000);

  it(`ends ${CUT_OFF / 1000} s after the winner, with whoever has not finished left unplaced in time`, () => {
    const env = setup(), a = arrive(env.match, 'Fast'), b = arrive(env.match, 'Parked');
    ready(env.match, a.id); ready(env.match, b.id); env.match.tick(); run(env, COUNTDOWN);
    const ap = new Autopilot(track); let sent = 0;
    for (let k = 0; k < 400 * 40 && env.match.state === 'racing'; k++) {
      env.later(25);
      const due = Math.floor((env.t - env.match.go) / STEP_MS) + 1, s = env.match.riders.get(a.id).s;
      if (sent < due) { env.match.message(a.id, encodeInput(sent, Array(due - sent).fill(ap.keys(s)))); sent = due; }
      env.match.tick();
    }
    const res = last(a.c, 'results').list;
    expect(res.map(r => [r.name, r.raceMs === null])).toEqual([['Fast', false], ['Parked', true]]);
    expect(env.t - env.match.winnerAt).toBeLessThan(CUT_OFF + 100);
  }, 60000);

  it('goes back to the lobby when the last rider leaves mid-race', () => {
    const env = setup(), a = arrive(env.match, 'A');
    ready(env.match, a.id); env.match.tick(); run(env, COUNTDOWN + 500);
    env.match.leave(a.id);
    expect(env.match.state).toBe('lobby');
  });
});
