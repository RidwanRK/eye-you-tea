// Keeping one's place for the glass bridge when things go wrong (server/games.js, server/room.js): connections that drop,
// pages reloaded, the server restarted, a full copy of the campus; and all of it at once, for a hundred players.
import { describe, it, expect } from 'vitest';
import { Room } from '../server/room.js';
import { Collision } from '../shared/collision.js';
import { encodeStateMessage, PROTOCOL } from '../shared/protocol.js';
import { LINE } from '../shared/games/plaza.js';
import * as G from '../shared/games/glass.js';

const C = G.BOOTH, GATE = { x: 258, y: -68 };
const keyOf = n => `key-${String(n).padStart(20, '0')}`;

// A player as their game behaves: goes where the server puts them, and comes back with the same key.
class Client {
  constructor(w, n, name = `P${n}`) { Object.assign(this, { w, n, name, key: keyOf(n), pos: { x: C.x, y: C.y, h: 0 }, ev: [], id: 0, on: false, closed: null }); this.connect(); }
  connect() {
    const conn = { send: d => { if (this.conn === conn && typeof d === 'string') this.hear(JSON.parse(d)); }, close: (code, why) => { conn.closed = code; if (this.conn === conn) { this.on = false; this.closed = why; } } };
    this.conn = conn; this.on = true; this.id = this.w.room.join(conn, this.key);
    if (this.id === null) { this.on = false; return; }
    this.say({ t: 'hello', v: PROTOCOL, name: this.name, shirt: 1 }); this.here();
  }
  drop() { if (!this.on) return; this.on = false; this.w.room.leave(this.id); }
  say(m) { if (this.on) this.w.room.message(this.id, JSON.stringify(m)); }
  here() { if (this.on) this.w.room.message(this.id, encodeStateMessage({ ...this.pos, a: 0, v: 0, shirt: 1 })); }
  go(x, y, h = 0) { this.pos = { x, y, h }; this.here(); }
  register() { this.say({ t: 'game', g: 'glass', join: 1 }); }
  hear(m) {
    if (m.t !== 'game') return;
    this.ev.push(m);
    if (m.ev === 'warp' && !this.deaf) { this.pos = { x: m.x, y: m.y, h: m.h }; this.row = m.row; this.moved = true; }
  }
  tick() { if (this.moved) { this.moved = false; this.here(); } }
  last(ev) { return this.ev.filter(m => m.ev === ev).at(-1); }
}
function world({ capacity = 100, random = G.rng(5) } = {}) {
  const w = { t: 1_000_000, saved: null, clients: [] };
  const open = () => { w.room = new Room({ col: new Collision(), spawn: GATE, capacity, now: () => w.t, games: { random } }); w.room.games.save = s => { w.saved = structuredClone(s); }; };
  open();
  w.run = (ms, step = 100) => { for (let k = 0; k < ms; k += step) { w.t += step; w.room.tick(); for (const c of w.clients) c.tick(); } };
  w.add = n => { const c = new Client(w, n); w.clients.push(c); return c; };
  w.line = n => { const all = Array.from({ length: n }, (_, i) => w.add(i + 1)); for (const c of all) c.register(); return all; };
  // a new version of the server: every connection cut, nothing kept but what was saved
  w.restart = () => { for (const c of w.clients) c.on = false; open(); w.room.games.restore(w.saved ?? undefined, w.t); };
  return w;
}

describe('losing the connection while registered', () => {
  it('keeps your place in line, and your id, when you are back', () => {
    const w = world(), [a, b, c] = w.line(3); w.run(300);
    const id = b.id; b.drop(); w.run(300);
    expect(a.last('queue').q).toEqual([a.id, c.id]); // not shown while away
    w.run(5000); b.connect(); w.run(300);
    expect(b.id).toBe(id);
    expect(b.last('state').q).toEqual([a.id, b.id, c.id]);
    w.run(LINE.call);
    expect(b.last('start').list.map(e => e.id)).toEqual([a.id, b.id, c.id]);
  });

  it('is not called while away, and is first in line for the match after', () => {
    const w = world(), [a, b, c] = w.line(3); w.run(300); a.drop();
    w.run(LINE.call + 300);
    expect(b.last('start').list.map(e => e.id)).toEqual([b.id, c.id]);
    a.connect(); w.run(300);
    expect(w.room.games.queue).toEqual([a.id]);
  });

  it(`gives the place up after ${LINE.grace / 1000} s`, () => {
    const w = world(), [a, b] = w.line(2); w.run(300); a.drop(); w.run(LINE.grace + 500, 500);
    expect(w.room.games.queue).toEqual([b.id]);
    a.connect(); w.run(300); expect(a.last('state').q).toEqual([b.id]);
  });

  it('gives it back while the server still thinks the old connection is alive', () => {
    const w = world(), [a, b] = w.line(2); w.run(300);
    const id = a.id, old = a.conn; a.connect(); w.run(300); // no drop: the old one just went quiet
    expect(a.id).toBe(id); expect(old.closed).toBe(4001);
    expect(w.room.size).toBe(2); expect(w.room.games.queue).toEqual([a.id, b.id]);
  });

  it('lets you back in even when the copy of the campus has filled up meanwhile', () => {
    const w = world({ capacity: 3 }), [a] = w.line(3); w.run(300);
    a.drop(); const d = w.add(9); expect(d.id).toBeGreaterThan(0);
    a.connect(); expect(a.on).toBe(true);
    expect(w.add(10).id).toBe(null);
  });

  it('gives nobody a place without its key', () => {
    const w = world(), [a, b] = w.line(2); w.run(300); a.drop();
    const x = w.add(77); w.run(300);
    expect(x.id).not.toBe(a.id); expect(w.room.games.queue).toEqual([a.id, b.id]);
    expect(JSON.stringify(b.ev)).not.toContain('key-');
  });
});

describe('losing the connection on the bridge', () => {
  const playing = () => { const w = world(), [a, b] = w.line(2); w.run(LINE.call + G.TIMES.ready + 1000); expect(w.room.games.cur.phase).toBe('play'); return { w, a, b, cur: w.room.games.cur }; };
  const row0 = cur => G.centre(G.panel(0, cur.tempered[0]));

  it('goes on where you stood', () => {
    const { w, a, cur } = playing(), c = row0(cur); a.go(c.x, c.y, c.h); w.run(100);
    a.drop(); w.run(5000); expect(cur.who.get(a.id).st).toBe('in');
    a.connect(); w.run(300);
    expect(cur.who.get(a.id)).toMatchObject({ st: 'in', hold: 0 });
    expect(a.last('state').match.panels).toEqual([[0, cur.tempered[0], 'safe']]);
  });

  it('puts you back on your panel if the page was reloaded (which starts at the main gate)', () => {
    const { w, a, cur } = playing(), c = row0(cur); a.go(c.x, c.y, c.h); w.run(100);
    a.drop(); w.run(15000); a.pos = { ...GATE, h: 0 }; a.connect();
    for (let i = 0; i < 20; i++) { w.run(100); a.here(); }
    expect(a.last('warp')).toMatchObject({ row: 0, side: cur.tempered[0] });
    expect(cur.who.get(a.id).st).toBe('in');
    expect(w.room.players.get(a.id).s.x).toBeCloseTo(c.x, 1);
    expect(w.room.players.get(a.id).strikes.length).toBe(0);
  });

  it(`puts you out after ${LINE.back / 1000} s, and then the match need not wait`, () => {
    const { w, a, b, cur } = playing(); a.drop(); b.go(C.x, C.y); w.run(200);
    expect(cur.phase).toBe('play'); w.run(LINE.back + 200, 200);
    expect(cur.who.get(a.id)).toMatchObject({ st: 'out', why: 'left' });
    expect(cur.phase).toBe('results');
  });

  it('never leaves anyone up there once the match is over', () => {
    const { w, a, b, cur } = playing(); a.deaf = true; // the call to come down does not reach them
    w.run(G.TIMES.play + G.TIMES.results + 1000, 500);
    expect(w.room.games.cur).toBe(null); expect(cur.over).toBe(true);
    expect(w.room.players.get(a.id).s.h).toBeGreaterThan(10);
    a.deaf = false; w.run(4000);
    expect(w.room.players.get(a.id).s.h).toBe(0); expect(w.room.players.get(b.id).s.h).toBe(0);
  });
});

describe('a new version of the server', () => {
  it('keeps the whole line, in order', () => {
    const w = world(), all = w.line(15); w.run(1500);
    const ids = all.map(c => c.id);
    w.restart(); for (const c of [...all].reverse()) { w.run(100); c.connect(); }
    expect(all.map(c => c.id)).toEqual(ids);
    expect(w.room.games.queue).toEqual(ids);
    w.run(LINE.call + 500); expect(all[0].last('start').list.length).toBe(G.MAX);
  });

  it('puts those whose match it interrupted first in the line, and nobody new gets their ids', () => {
    const w = world(), all = w.line(13); w.run(LINE.full + G.TIMES.ready + 2000);
    expect(w.room.games.queue.length).toBe(3);
    const g = G.centre(G.panel(3, 0)); all[0].pos = { x: g.x, y: g.y, h: g.h }; // one of them out on the glass
    w.restart(); const x = w.add(50); for (const c of all) c.connect();
    expect(w.room.games.queue).toEqual(all.map(c => c.id));
    expect(all.some(c => c.id === x.id)).toBe(false);
    w.run(5000); for (const c of all) expect(w.room.players.get(c.id).s.h).toBe(0); // down from the bridge
  });
});

// Everything at once. Whoever registers must get to play, whatever happens to their connection, as long as they are never
// away for longer than their place is kept.
describe('a hundred players on bad connections', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) it(`all get to play (${seed})`, () => {
    const r = G.rng(seed * 7919), w = world({ random: G.rng(seed) }), all = w.line(100);
    const played = new Set(), order = []; let drops = 0, restarts = 0, rounds = 0, alone = 0, seen = null;
    for (let k = 0; k < 60 * 60 * 5 && played.size < 100; k++) {
      w.run(200, 200);
      const cur = w.room.games.cur, last = w.room.games.queue;
      // the last one alone in line, as a match needs two: someone who has played goes again with them
      if (!cur && last.length === 1 && played.size === 99) { alone++; const c = all.find(c => c.on && c.id !== last[0] && w.room.players.get(c.id)?.s); if (c) { for (const f of [0.5, 0]) { w.run(8000, 200); c.go(C.x + (GATE.x - C.x) * f, C.y + (GATE.y - C.y) * f); } c.register(); } }
      if (cur && cur !== seen && cur.phase === 'play') { seen = cur; rounds++; for (const e of cur.who.values()) if (e.why !== 'missed') { if (!played.has(e.id)) order.push(e.id); played.add(e.id); } }
      if (cur?.phase === 'play') for (const c of all) { // jump along, a guess now and then
        const e = cur.who.get(c.id); if (!c.on || e?.st !== 'in' || r() > 0.2) continue;
        const row = (e.spot.row ?? -1) + 1; if (row >= G.ROWS) { c.go(G.FINISH.x1 - 1, 0, G.FINISH.h); continue; }
        const known = [0, 1].find(s => cur.panels.get(row * 2 + s) === 'safe'), side = known ?? (r() < 0.5 ? 0 : 1), at = G.centre(G.panel(row, side));
        c.go(at.x, at.y, at.h);
      }
      for (const c of all) {
        const e = cur?.who.get(c.id);
        if (c.on && c.pos.h > 2 && (!e || e.st === 'out')) c.go(c.pos.x, c.pos.y, 0); // fell
        if (c.on && r() < 0.002) { c.drop(); drops++; c.backAt = w.t + 500 + r() * 25000; c.reload = r() < 0.3; }
        else if (!c.on && w.t >= c.backAt) { if (c.reload) c.pos = { ...GATE, h: 0 }; c.connect(); expect(c.on).toBe(true); }
        else if (c.on && k % 5 === 0) c.here(); // still: once a second
      }
      if (restarts < 2 && r() < 0.0015) { restarts++; w.restart(); for (const c of all) { c.backAt = w.t + 500 + r() * 8000; c.reload = false; } }
    }
    expect(played.size).toBe(100);
    expect(drops).toBeGreaterThan(50); expect(alone).toBeLessThan(30);
    expect(all.every(c => c.closed === null || c.closed === 'replaced')).toBe(true); // nobody was sent away
    // fair: apart from those away when called, in about the order they registered
    const late = order.map((id, i) => i - (id - 1)).filter(d => d > 45).length; expect(late).toBeLessThan(10);
    if (seed === 1) console.log(`100 players, ${rounds} matches, ${drops} dropped connections, ${restarts} server restarts: everyone played`);
  }, 120000);
});
