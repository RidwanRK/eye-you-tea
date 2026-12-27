// The glass bridge, as the game server runs it (server/games.js), with a clock that only moves when told: the line
// (registering, calling matches, the next match waiting for the one being played, losing your place), crowds, and the
// rules of the bridge.
import { describe, it, expect } from 'vitest';
import { Room } from '../server/room.js';
import { Collision } from '../shared/collision.js';
import { encodeStateMessage, PROTOCOL } from '../shared/protocol.js';
import { LINE } from '../shared/games/plaza.js';
import * as G from '../shared/games/glass.js';

const conn = () => ({ sent: [], send(d) { this.sent.push(d); }, close() {} });
const events = c => c.sent.filter(d => typeof d === 'string').map(d => JSON.parse(d)).filter(m => m.t === 'game');
const state = (x, y, extra = {}) => encodeStateMessage({ x, y, h: 0, a: 0, v: 0, shirt: 1, ...extra });
const C = G.BOOTH;

function plaza() {
  let t = 1_000_000;
  const room = new Room({ col: new Collision(), spawn: { x: 0, y: 0 }, now: () => t, games: { random: G.rng(7) } });
  const games = room.games;
  const later = (ms = 0) => { t += ms; room.tick(); };
  // on, a tick at a time, for ms
  const run = (ms, step = 100) => { for (let k = 0; k < ms; k += step) later(step); };
  let k = 0;
  const arrive = (name, x, y, key = '') => {
    const c = conn(), id = room.join(c, key);
    room.message(id, JSON.stringify({ t: 'hello', v: PROTOCOL, name, shirt: 1 }));
    room.message(id, state(x, y));
    const who = {
      c, id, name,
      at: () => room.players.get(id).s,
      go: (x, y, extra) => room.message(id, state(x, y, extra)),
      say: m => room.message(id, JSON.stringify({ t: 'game', g: 'glass', ...m })),
      ev: () => events(c),
      last: ev => events(c).filter(m => m.ev === ev).at(-1),
      // as the game does when the server moves it: go where it was told
      follow: () => { const w = events(c).filter(m => m.ev === 'warp').at(-1); if (w) who.go(w.x, w.y, { h: w.h }); return w; },
    };
    return who;
  };
  // someone standing in the pink circle (spread round its middle, as a crowd would be)
  const inCircle = (name, key) => { const a = (k++) * 2.4, r = C.r * 0.6 * ((k % 3) + 1) / 3; return arrive(name, C.x + Math.cos(a) * r, C.y + Math.sin(a) * r, key); };
  const register = who => who.say({ join: 1 });
  return { room, games, later, run, arrive, inCircle, register, now: () => t };
}
// a crowd in the circle, all registered
const crowd = (p, n, prefix = 'P') => Array.from({ length: n }, (_, i) => { const w = p.inCircle(`${prefix}${i}`); p.register(w); return w; });

describe('lining up', () => {
  it('tells the chat that someone is waiting, but not the one who is', () => {
    const p = plaza(), a = p.inCircle('A'), b = p.arrive('B', 0, 0);
    const chat = w => w.c.sent.filter(d => typeof d === 'string').map(d => JSON.parse(d)).filter(m => m.t === 'chat');
    p.register(a);
    expect(chat(a)).toEqual([]);
    expect(chat(b).map(l => l.text)).toEqual(['A wants to play the glass bridge: join at the pink circle.']);
  });
  it('takes a registration only from inside the pink circle, on foot', () => {
    const p = plaza();
    const a = p.inCircle('Anika'), far = p.arrive('Bilal', 30, 0), rider = p.arrive('Chandni', C.x, C.y - 1);
    rider.go(C.x, C.y - 1, { ride: true });
    p.register(a); p.register(far); p.register(rider); p.later(LINE.every);
    expect(p.games.queue).toEqual([a.id]);
    expect(far.last('no')).toMatchObject({ g: 'glass', why: 'far' });
    expect(rider.last('no')).toMatchObject({ g: 'glass', why: 'ride' });
    expect(a.last('queue')).toMatchObject({ g: 'glass', q: [a.id], call: 0, min: 2, max: G.MAX });
  });

  it('counts a step outside the circle as in it (the server may not yet have the step that took them in)', () => {
    const p = plaza();
    const near = p.arrive('Anika', C.x + C.r + 1, C.y), off = p.arrive('Bilal', C.x + C.r + LINE.slack + 0.5, C.y);
    p.register(near); p.register(off); p.later(LINE.every);
    expect(p.games.queue).toEqual([near.id]);
    expect(off.last('no')).toMatchObject({ why: 'far' });
  });

  it('waits for two, then calls the match after a countdown and takes them up to the deck', () => {
    const p = plaza();
    const [a, b] = crowd(p, 2);
    p.later();
    const q = a.last('queue');
    expect(q.q).toEqual([a.id, b.id]);
    expect(q.call).toBe(p.now() + LINE.call);
    p.run(LINE.call - 200); expect(p.games.cur).toBeNull(); // not yet
    p.run(300);
    const start = a.last('start');
    expect(start).toMatchObject({ g: 'glass', round: 1 });
    expect(start.list.map(e => e.id).sort()).toEqual([a.id, b.id].sort());
    for (const w of [a, b]) { const to = w.follow(); expect(to.h).toBe(G.START.h); expect(w.at().h).toBeCloseTo(G.START.h, 2); }
    expect(p.games.queue).toEqual([]);
  });

  it('with one registered, never starts, and says how many more it needs', () => {
    const p = plaza();
    const [a] = crowd(p, 1);
    p.run(120000, 500);
    expect(p.games.cur).toBeNull();
    expect(a.last('queue')).toMatchObject({ q: [a.id], call: 0, min: 2 });
    expect(a.ev().some(m => m.ev === 'start')).toBe(false);
  });

  it('stops the countdown if the line drops below two, and starts it again when someone comes', () => {
    const p = plaza();
    const [a, b] = crowd(p, 2); p.later();
    expect(p.games.callAt).toBeGreaterThan(0);
    p.run(500); b.say({ leave: 1 }); p.run(300);
    expect(p.games.callAt).toBe(0);
    expect(a.last('queue')).toMatchObject({ q: [a.id], call: 0 });
    expect(b.last('drop')).toMatchObject({ why: 'self' });
    const c = p.inCircle('Chandni'); p.register(c); p.later(300);
    expect(p.games.callAt).toBe(p.now() + LINE.call);
  });

  it('calls sooner once the next match is full, takes the first ten, and keeps the rest in line in order', () => {
    const p = plaza();
    const all = crowd(p, 13); p.later(300);
    expect(p.games.callAt).toBe(p.now() + LINE.full);
    p.run(LINE.full);
    const start = all[0].last('start');
    expect(start.list.map(e => e.id)).toEqual(all.slice(0, G.MAX).map(w => w.id));
    p.later(LINE.every);
    expect(all[12].last('queue').q).toEqual(all.slice(G.MAX).map(w => w.id));
  });

  it('lets people register while a match is on, and only calls the next once that one is over', () => {
    const p = plaza();
    const [a, b] = crowd(p, 2); p.run(LINE.call + 200);
    for (const w of [a, b]) w.follow();
    const next = crowd(p, 3, 'L'); p.later(LINE.every);
    expect(next[0].last('queue')).toMatchObject({ q: next.map(w => w.id), call: 0 }); // waiting for the match being played
    // a contestant still in the match cannot register for the next one
    p.register(a); p.later(LINE.gap); expect(a.last('no')).toMatchObject({ why: 'playing' });
    // the match runs out of time
    p.run(G.TIMES.ready + G.TIMES.play + 200, 500);
    expect(a.last('end')).toBeTruthy();
    expect(p.games.cur.phase).toBe('results');
    // the countdown runs while the results show: no wait longer than LINE.call
    expect(p.games.callAt).toBeGreaterThan(p.now());
    expect(p.games.callAt - p.now()).toBeLessThanOrEqual(LINE.call);
    p.run(LINE.call + 200);
    const second = next[0].last('start');
    expect(second).toMatchObject({ round: 2 });
    expect(second.list.map(e => e.id)).toEqual(next.map(w => w.id));
  });

  it('lets someone out of a match register for the next', () => {
    const p = plaza();
    const [a, b] = crowd(p, 2); p.run(LINE.call + 200);
    for (const w of [a, b]) w.follow();
    p.run(G.TIMES.ready);
    const c = G.centre(G.panel(0, 1 - p.games.cur.tempered[0])); p.later(600); a.go(c.x, c.y, { h: c.h }); p.later(100);
    expect(a.last('out')).toMatchObject({ id: a.id, why: 'fell' });
    // down to the plaza, a few seconds' walk to the booth, and register
    p.later(500); a.go(c.x, 3.4, { h: 0 }); p.run(4000); a.go(C.x - 1, C.y - 1); p.later(); p.register(a); p.later(LINE.every);
    expect(p.games.queue).toEqual([a.id]);
  });

  it('keeps the place of whoever wanders off across campus, and takes them up to the bridge from there at the call', () => {
    const p = plaza();
    const [a, b] = crowd(p, 2); p.later();
    // Anika walks off across campus, a little at a time, far from the plaza
    const far = LINE.area.x + LINE.area.r + 40;
    for (let x = C.x; x < far; x += 2) { p.later(100); a.go(x, C.y); }
    p.later(LINE.every);
    expect(a.last('drop')).toBeUndefined();
    expect(p.games.queue).toEqual([a.id, b.id]);
    p.run(LINE.call);
    expect(a.last('start').list.map(e => e.id)).toEqual([a.id, b.id]);
    const w = a.follow();
    expect(w).toMatchObject({ x: G.startSpot(0).x, y: G.startSpot(0).y, h: G.START.h });
    const at = a.at(); // the room let the long move through
    expect(Math.hypot(at.x - w.x, at.y - w.y)).toBeLessThan(0.05); expect(at.h).toBeCloseTo(w.h, 1);
    b.follow(); p.run(G.TIMES.ready);
    expect(p.games.cur.phase).toBe('play');
    expect([...p.games.featured()].sort()).toEqual([a.id, b.id].sort());
  });

  it('takes away the place of whoever goes', () => {
    const p = plaza();
    const [, b, c] = crowd(p, 3); p.later();
    p.room.leave(b.id); p.later(LINE.every);
    expect(c.last('queue').q).toEqual([p.games.queue[0], c.id]);
  });

  it('takes whoever is on a motorbike when the match is called too: their game gets them off it', () => {
    const p = plaza();
    const [a, b] = crowd(p, 2); p.later();
    p.run(1000); a.go(a.at().x, a.at().y, { ride: true });
    p.run(LINE.call);
    expect(a.last('drop')).toBeUndefined();
    expect(b.last('start').list.map(e => e.id)).toEqual([a.id, b.id]);
    a.follow();
    expect(a.at().ride).toBe(false); expect(a.at().h).toBeCloseTo(G.START.h, 1);
  });

  it('turns away a held key: register and leave no faster than LINE.gap', () => {
    const p = plaza();
    const a = p.inCircle('Anika');
    for (let i = 0; i < 20; i++) a.say(i % 2 ? { leave: 1 } : { join: 1 }); // all within one millisecond
    p.later(LINE.every);
    expect(p.games.queue).toEqual([a.id]); // only the first counted
  });

  it('sends the contestants first to those watching', () => {
    const p = plaza();
    const [a, b] = crowd(p, 2); p.run(LINE.call + 200);
    for (const w of [a, b]) w.follow();
    expect([...p.games.featured()].sort()).toEqual([a.id, b.id].sort());
  });
});

describe('crowds', () => {
  it('a hundred in line: everyone plays once, in the order they registered, ten at a time', () => {
    const p = plaza();
    const all = crowd(p, 100);
    const played = [], g = p.games;
    for (let guard = 0; guard < 20 && played.length < 100; guard++) {
      const before = g.round; for (const w of all) p.room.message(w.id, JSON.stringify({ t: 'ping', c: 1 })); // their games are still there
      for (let t = 0; t < 60000 && g.round === before; t += 500) p.later(500); // the next call
      expect(g.round).toBe(before + 1);
      const ids = [...g.cur.who.keys()];
      expect(ids.length).toBe(Math.min(G.MAX, 100 - played.length));
      played.push(...ids);
      for (const id of ids) all.find(w => w.id === id).follow(); // up to the deck
      // they stand on the deck until the time runs out
      for (let t = 0; t < 400000 && g.cur && g.cur.phase !== 'results'; t += 500) p.later(500);
      expect(g.cur.who.size).toBe(ids.length);
    }
    expect(played).toEqual(all.map(w => w.id));
    // the line is told to everyone a few times a second at most, however busy
    const q = all[99].ev().filter(m => m.ev === 'queue').length, secs = (p.now() - 1_000_000) / 1000;
    expect(q / secs).toBeLessThanOrEqual(1000 / LINE.every + 0.01);
  }, 60000); // ten matches of a hundred players, a tick at a time: a few seconds

  it('a newcomer is told the line and any match being played', () => {
    const p = plaza();
    crowd(p, 3); p.run(LINE.call + 200);
    const late = p.arrive('Late', 30, 0);
    const st = late.last('state');
    expect(st).toMatchObject({ g: 'glass', round: 1 });
    expect(st.match).toMatchObject({ phase: 'ready', round: 1 });
    expect(st.match.list.length).toBe(3);
  });
});

describe('private rooms', () => {
  it('start a match with one player, soon', () => {
    const p = plaza(); p.games.privateRoom('test');
    const [a] = crowd(p, 1);
    p.run(5200);
    expect(a.last('start')).toMatchObject({ g: 'glass' });
    expect(a.follow()).toMatchObject({ h: G.START.h });
  });
});

describe('jumping on the glass', () => {
  const west = [-1, 0], mid = (row, side) => G.centre(G.panel(row, side));
  it('is ballistic: constant speed over the ground, gravity alone in the air, down exactly where it was aimed', () => {
    const from = mid(3, 0), to = G.landing(from.x, from.y, 4, 1), l = G.leap(from, to), dt = 0.01;
    const [a, b, c] = [0.2, 0.2 + dt, 0.2 + 2 * dt].map(t => G.along(l, t));
    expect((c.h - 2 * b.h + a.h) / dt ** 2).toBeCloseTo(-9.8, 3);
    expect(c.x - b.x).toBeCloseTo(b.x - a.x, 9);
    const end = G.along(l, l.time); for (const k of ['x', 'y', 'h']) expect(end[k]).toBeCloseTo(to[k], 9);
  });
  it('can reach either panel of the next row from the middle of any, at a speed a person can manage', () => {
    for (let row = 0; row < G.ROWS; row++) for (const side of [0, 1]) for (const next of [0, 1]) {
      const from = mid(row, side), to = G.landing(from.x, from.y, row + 1, next); expect(to).toBeTruthy();
      const l = G.leap(from, to); expect(Math.hypot(l.vx, l.vy, l.vz)).toBeLessThan(6); expect(l.time).toBeGreaterThan(0.5); expect(l.time).toBeLessThan(0.8);
      if (row + 1 < G.ROWS) expect(G.panelAt(to.x, to.y, to.h)).toBe(G.panel(row + 1, next)); else expect(G.onFinish(to.x, to.y, to.h)).toBe(true);
    }
  });
  it('goes to the panel being faced: straight on, across, and nowhere when facing away from them all', () => {
    const { x, y } = mid(5, 0); // the left one, looking west
    expect(G.target(x, y, 5, 0, ...west)).toMatchObject({ row: 6, side: 0 });
    expect(G.target(x, y, 5, 0, -1, 1)).toMatchObject({ row: 6, side: 1 }); // forward and right together
    expect(G.target(x, y, 5, 0, 0, 1)).toMatchObject({ row: 5, side: 1 });
    expect(G.target(x, y, 5, 0, 0, -1)).toBeNull();
    expect(G.target(G.START.x0 + 0.5, 0.6, -1, -1, ...west)).toMatchObject({ row: 0, side: 1 });
    expect(G.target(G.START.x1 - 0.5, 0, -1, -1, ...west)).toBeNull(); // too far back on the deck
  });
});

describe('the glass bridge', () => {
  const ready = () => {
    const p = plaza(), [a, b] = crowd(p, 2);
    p.run(LINE.call + 200); a.follow(); b.follow();
    return { ...p, a, b };
  };

  it('takes only those called up to the cafeteria roof', () => {
    const { arrive } = ready();
    const c = arrive('Chandni', G.BOOTH.x, G.BOOTH.y);
    c.go(G.startSpot(0).x, G.startSpot(0).y, { h: G.START.h }); expect(c.at().h).toBe(0); // not called, no lift
  });

  it('puts out whoever never got up to the deck by the start, and puts them first in line for the next match', () => {
    const p = plaza(), [a, b] = crowd(p, 2);
    p.run(LINE.call + 200); a.follow(); // Bilal's game never took him up
    p.run(G.TIMES.ready + 200);
    expect(a.last('out')).toMatchObject({ id: b.id, why: 'missed' });
    expect(p.games.queue).toEqual([b.id]);
    expect(b.last('drop')).toMatchObject({ why: 'missed', kept: 1 });
    expect(b.ev().filter(m => m.ev === 'warp').length).toBeGreaterThan(3); // told again and again meanwhile
  });

  it('gives up on whoever misses two matches running, so that they do not hold the line up', () => {
    const p = plaza(), [a, b] = crowd(p, 2);
    p.run(LINE.call + 200); a.follow(); p.run(G.TIMES.ready + G.TIMES.play + G.TIMES.results + 500, 500);
    a.follow(); a.go(C.x, C.y); p.run(10000); a.go(C.x, C.y); p.register(a);
    p.run(LINE.call + G.TIMES.ready + 1000);
    expect(b.last('drop')).toMatchObject({ why: 'missed', kept: 0 });
    expect(p.games.queue).not.toContain(b.id);
  });

  it('takes someone whose game answers the call only just before the start, or whose answer is slow to arrive', () => {
    const p = plaza(), [a, b] = crowd(p, 2);
    p.run(LINE.call + 200); a.follow(); p.run(G.TIMES.ready - 400);
    b.go(C.x, C.y); b.follow(); p.run(600); // an old position of theirs still on its way, then the deck
    expect(p.games.cur.phase).toBe('play');
    expect([...p.games.cur.who.values()].map(e => e.st)).toEqual(['in', 'in']);
  });

  it('lets a contestant whose clock is a little ahead be in their first jump at the start', () => {
    const p = plaza(), [a, b] = crowd(p, 2);
    p.run(LINE.call + 200); a.follow(); b.follow(); p.run(G.TIMES.ready - 300);
    a.go(G.START.x0 - 0.5, 0.5, { h: G.START.h + 0.6 }); p.run(400);
    expect(p.games.cur.who.get(a.id).st).toBe('in');
  });

  it('judges every landing, also those that arrive together between two ticks', () => {
    const { later, run, a, games } = ready();
    run(G.TIMES.ready); later(2000);
    for (let row = 0; row < 2; row++) { const c = G.centre(G.panel(row, games.cur.tempered[row])); a.go(c.x, c.y, { h: c.h }); }
    expect(a.ev().filter(m => m.ev === 'safe').map(m => m.row)).toEqual([0, 1]);
  });

  it('breaks the fragile panel under whoever lands on it, and lets the tempered one hold', () => {
    const { later, run, a, b, games } = ready();
    run(G.TIMES.ready);
    const safe = games.cur.tempered[0], fragile = 1 - safe;
    const land = (w, side) => { const c = G.centre(G.panel(0, side)); later(600); w.go(c.x, c.y, { h: c.h }); };
    land(a, fragile); land(b, safe); later(70);
    const ev = a.ev();
    expect(ev).toContainEqual(expect.objectContaining({ ev: 'break', row: 0, side: fragile, id: a.id }));
    expect(ev).toContainEqual(expect.objectContaining({ ev: 'safe', row: 0, side: safe, id: b.id }));
    expect(ev.find(m => m.ev === 'out')).toMatchObject({ id: a.id, why: 'fell' });
    // falling from the bridge to the plaza is allowed for those who were on it
    later(500); a.go(G.centre(G.panel(0, fragile)).x, 0, { h: 6 }); expect(a.at().h).toBeCloseTo(6, 1);
  });

  it('puts out whoever says they stand on glass already broken', () => {
    const { later, run, a, b, games } = ready();
    run(G.TIMES.ready);
    const c = G.centre(G.panel(0, 1 - games.cur.tempered[0]));
    later(600); a.go(c.x, c.y, { h: c.h }); later(100); // breaks under Anika
    later(600); b.go(c.x, c.y, { h: c.h }); later(100); // Bilal's game says he stands where it was
    expect(b.last('out')).toMatchObject({ id: b.id, why: 'fell' });
  });

  it('finishes whoever reaches the far deck, by the panels known to hold', () => {
    const { later, run, a, b, games } = ready();
    run(G.TIMES.ready);
    for (let row = 0; row < G.ROWS; row++) { const c = G.centre(G.panel(row, games.cur.tempered[row])); later(600); a.go(c.x, c.y, { h: c.h }); }
    later(600); a.go(G.FINISH.x1 - 1, 0, { h: G.FINISH.h }); later(100);
    expect(b.last('done')).toMatchObject({ id: a.id, place: 1 });
  });

  it('believes a whole crossing by real jumps, told ten times a second', () => {
    const { later, run, a, games } = ready();
    run(G.TIMES.ready);
    let at = { x: G.START.x0 + 0.4, y: 0.4, h: G.START.h };
    for (let row = 0; row <= G.ROWS; row++) {
      const to = G.landing(at.x, at.y, row, games.cur.tempered[row] ?? 0), l = G.leap(at, to);
      for (let t = 0; t < l.time; t += 0.1) { a.go(...Object.values(G.along(l, t)).slice(0, 2), { h: G.along(l, t).h }); expect(a.at().h).toBeCloseTo(G.along(l, t).h, 1); later(100); }
      a.go(to.x, to.y, { h: to.h }); later(300); at = to;
    }
    expect(a.last('done')).toMatchObject({ id: a.id, place: 1 });
    // the chat hears who won, and nothing else about the match
    run(G.TIMES.play);
    const chat = a.c.sent.filter(d => typeof d === 'string').map(d => JSON.parse(d)).filter(m => m.t === 'chat').map(m => m.text);
    expect(chat.filter(t => !t.includes('wants to play'))).toEqual([`${a.name} won the glass bridge.`]);
  });

  it('never tells anyone which side holds before it is stood on', () => {
    const { run, a } = ready();
    run(G.TIMES.ready + 1000);
    const all = a.c.sent.filter(d => typeof d === 'string').join('\n');
    expect(all).not.toMatch(/tempered/);
    expect(a.ev().filter(m => m.ev === 'safe' || m.ev === 'break')).toEqual([]);
  });

  it('brings everyone left on the decks back down after the match', () => {
    const { run, a, b } = ready();
    run(G.TIMES.ready + G.TIMES.play + 4000, 500);
    for (const w of [a, b]) { const to = w.follow(); expect(to.h).toBe(0); expect(w.at().h).toBe(0); }
  });
});
