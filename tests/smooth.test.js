// Drawing other players at an even pace (shared/smooth.js), through a pretend network and a pretend 15 Hz server.
import { describe, it, expect } from 'vitest';
import { Smoother, SEND_MS } from '../shared/smooth.js';

let seed = 3; const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const st = (x, y = 0) => ({ x, y, h: 0, a: 0, v: 0, ride: false, solo: false, steer: 0, lean: 0, thr: 0, foot: 0, shirt: 0 });

// One player who moves as path(t) says, sending every SEND_MS (whenever sends(t) is true), through a server ticking
// every 66.7 ms that passes on their newest state, to us `late(t)` ms later. We draw at 60 fps for `ms`, and get back
// every frame: where they were drawn, and when.
function run({ path, ms = 6000, sends = () => true, late = () => 30 + rand() * 40, smoother = new Smoother() }) {
  const p = Smoother.track(), inbox = [], frames = [];
  let newest = null, sentAt = -1;
  for (let t = 0; t <= ms; t += 1) { // 1 ms steps, all on the server's clock (the pretend clocks agree)
    if (t % SEND_MS === 0 && sends(t)) newest = { t, s: st(...path(t)) };
    if (t % 67 === 0 && newest && newest.t !== sentAt) { sentAt = newest.t; inbox.push({ at: t + late(t), ...newest }); }
    for (let i = 0; i < inbox.length;) if (inbox[i].at <= t) { smoother.add(p, inbox[i].t, inbox[i].s, t); inbox.splice(i, 1); } else i++;
    if (t % 17 === 0) { const rt = smoother.frame(t, t, [p]), s = smoother.draw(p, rt); if (s) frames.push({ t, rt, x: s.x, y: s.y }); }
  }
  return { frames, smoother };
}
const steps = frames => frames.slice(1).map((f, i) => ({ t: f.t, d: Math.hypot(f.x - frames[i].x, f.y - frames[i].y) / ((f.t - frames[i].t) / 1000) }));

describe('drawing others', () => {
  it('draws someone sending 10 times a second, through a server sending 15 times a second, at an even pace', () => {
    const { frames, smoother } = run({ path: t => [5 * t / 1000] }); // 5 m/s east
    const v = steps(frames).filter(s => s.t > 2000).map(s => s.d);
    expect(Math.min(...v)).toBeGreaterThan(4.5); // never stops (it did a third of the time when snapshots carried their tick's time)
    expect(Math.max(...v)).toBeLessThan(5.5);
    expect(smoother.delay).toBeGreaterThan(100); expect(smoother.delay).toBeLessThan(250);
  });

  it('starts someone moving when they did, not sliding off early from where they last stood', () => {
    // standing at 0 (saying so once a second) until 3.05 s, then walking east at 2 m/s
    const path = t => [t < 3050 ? 0 : 2 * (t - 3050) / 1000];
    const { frames } = run({ path, sends: t => t >= 3000 || t % 1000 === 0 });
    const off = frames.find(f => f.x > 0.01); // the first frame drawn away from the spot
    expect(off.rt).toBeGreaterThan(2950); // shown leaving close to when they left, on the time being drawn
  });

  it('carries someone on through a late state and fades the difference, without a jump', () => {
    // their states held back for 400 ms at 3 s, as a lost packet does over TCP; a slow curve, so carrying on is not exact
    const path = t => [3 * Math.sin(t / 2000) * 4, 3 * Math.cos(t / 2000) * 4];
    const { frames } = run({ path, late: t => (t > 3000 && t < 3400 ? 3400 - t + 40 : 40) });
    const v = steps(frames).filter(s => s.t > 2000).map(s => s.d);
    expect(Math.max(...v)).toBeLessThan(6 * 2.5); // 6 m/s: no frame moves them more than 2.5 times as fast
  });

  it('shows a jump (a respawn) as a jump, not as a slide across campus', () => {
    const path = t => [t < 3000 ? 2 * t / 1000 : 100];
    const { frames } = run({ path });
    const between = frames.filter(f => f.x > 8 && f.x < 95);
    expect(between.length).toBe(0);
  });

  it('draws further behind on a worse connection, and closer again once it is better', () => {
    const smoother = new Smoother();
    run({ path: t => [t / 100], ms: 8000, smoother, late: () => 30 + rand() * 300 });
    const bad = smoother.delay;
    // on a good connection, 100 ms between states + up to 67 ms waiting for the server's tick + 30 to 50 ms on the way
    const after = run({ path: t => [t / 100], ms: 12000, smoother: Object.assign(new Smoother(), { delay: bad }), late: () => 30 + rand() * 20 });
    expect(bad).toBeGreaterThan(400);
    expect(after.smoother.delay).toBeLessThan(250);
  });
});
