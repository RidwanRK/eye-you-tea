// Several playing the same single-player game: one is shown, the prompt says who else, and T changes to the next
// (src/games/sports.js).
import { describe, it, expect } from 'vitest';
import { Sports } from '../src/games/sports.js';
import { SPOT as KICK, penaltyArea } from '../src/games/penalties.js';
import { netLane } from '../src/games/nets.js';
import { PLACES } from '../shared/coins.js';
import { SPOT as POND, FLOOR, fishingArea } from '../src/games/fishing.js';
import { SPOTS } from '../src/games/circles.js';

// Sports without its models: a stage is only who is on it
function sports() {
  const s = Object.create(Sports.prototype), game = key => ({ key });
  Object.assign(s, { penalties: game('penalties'), nets: game('nets'), fishing: game('fishing'), stages: new Map(), told: new Map(), there: new Map(), picked: new Map() });
  s.games = [[s.penalties, penaltyArea], [s.nets, netLane], [s.fishing, fishingArea]];
  s.g = { player: { x: 0, y: 0, h: 0 }, getMode: () => null };
  s.cast = taken => { s.stages = new Map([...taken].map(([g, p]) => [g, { id: p.id, over: false, player: p.s, hear() {} }])); };
  return s;
}
const T = { code: 'KeyT', repeat: false };
const CASES = [['penalties', KICK, 'set', [2, 3], '2 of 3'], ['nets', PLACES.nets, 'next', [0, 14, 1, 4], '14/1 (4)'], ['fishing', POND, 'set', [3, 40], '3 fish']];

describe.each(CASES)('several at %s', (k, at, ev, d, score) => {
  const setUp = names => {
    const s = sports(), peers = new Map(names.map((name, i) => [i + 1, { id: i + 1, name, play: true, s: { x: at.x, y: at.y, solo: true } }]));
    Object.assign(s.g.player, { x: at.x + 5, y: at.y });
    for (const id of peers.keys()) s.on({ id, k, ev, T: 1, d });
    return { s, peers, shown: () => { const out = s.hidden(peers); return [...peers.keys()].filter(id => !out.has(id)); } };
  };
  it('says who else is playing, with their score, and T changes to them and back', () => {
    const { s, shown } = setUp(['Ana', 'Rafi']);
    expect(shown()).toEqual([1]); expect(s.watchPrompt()).toContain(`Also playing: Rafi, ${score} ·`);
    expect(s.watchKey(T)).toBe(true); expect(shown()).toEqual([2]); expect(shown()).toEqual([2]); expect(s.watchPrompt()).toContain('Ana');
    s.watchKey(T); expect(shown()).toEqual([1]);
  });
  it('goes round everyone', () => {
    const { s, shown } = setUp(['Ana', 'Rafi', 'Mim']), seen = [];
    expect((shown(), s.watchPrompt())).toContain('and 1 more');
    for (let i = 0; i < 4; i++) { seen.push(...shown()); s.watchKey(T); }
    expect(seen).toEqual([1, 2, 3, 1]);
  });
  it('goes back to someone still playing when the one picked stops', () => {
    const { s, peers, shown } = setUp(['Ana', 'Rafi']); shown(); s.watchKey(T); shown();
    peers.get(2).s.solo = false; s.on({ id: 2, k, ev: 'out', T: 2, d: [] });
    shown(); expect(s.stages.get(s[k]).id).toBe(1); expect(s.picked.size).toBe(0); expect(s.watchPrompt()).toBe('');
  });
  it('says nothing, and leaves T alone, when only one plays, the rest have paused, or I am far away', () => {
    const one = setUp(['Ana']); one.shown(); expect(one.s.watchPrompt()).toBe(''); expect(one.s.watchKey(T)).toBe(false);
    const two = setUp(['Ana', 'Rafi']); two.shown(); two.s.g.player.x += 60; expect(two.s.watchKey(T)).toBe(false);
    two.s.g.player.x -= 60; two.s.told.get(2).at -= 5000; expect(two.s.watchPrompt()).toBe('');
  });
  it('says so only near the pink circle, and in it only how to play', () => {
    const { s, shown } = setUp(['Ana', 'Rafi']), c = SPOTS.find(q => q.key === k), P = s.g.player; shown();
    const at = (d, h = 0) => { Object.assign(P, { x: c.x + d, y: c.y, h }); return [s.prompt() !== '', s.watchPrompt() !== '', s.watchKey(T)]; };
    expect(at(c.r + 7)).toEqual([false, false, false]); expect(at(c.r + 5)).toEqual([false, true, true]);
    expect(at(0, k === 'fishing' ? FLOOR : 0)).toEqual([true, false, false]);
  });
  it('shows a name as text, whatever is in it', () => {
    const { s, shown } = setUp(['Ana', '<img src=x>']); shown(); expect(s.watchPrompt()).not.toContain('<img');
  });
});
