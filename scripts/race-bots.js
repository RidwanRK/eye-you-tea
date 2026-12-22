// Stand-in riders for a race (scripts/bots.js --race <track>): each joins the track's race (/race), says it is ready,
// and from GO rides with the autopilot (shared/autopilot.js), sending its keys step by step as the game does
// (src/player.js raceSteps). It steers by where the race server says it is, so it needs no prediction of its own.
// After the results it gets ready again, until the time is up. Reports what each sends and receives, and the results.
import { newPlayer, mount, TICK } from '../shared/sim.js';
import { Autopilot } from '../shared/autopilot.js';
import { encodeInput, decodeRace, MSG, PROTOCOL } from '../shared/protocol.js';
import { trackById } from '../shared/tracks.js';

const STEP_MS = TICK * 1000;

export function raceBots({ url, track: id, n, seconds, col }) {
  const track = trackById(id); if (!track) { console.error(`no track "${id}"`); process.exit(1); }
  const world = { col, spawn: { x: 0, y: 0, heading: 0 } }, total = { in: 0, out: 0, snaps: 0 };
  const base = url.replace(/\/ws$/, '/race');
  const riders = Array.from({ length: n }, (_, i) => {
    const r = { i, s: newPlayer(world), ap: new Autopilot(track, (i % 4) / 4), go: 0, sent: 0, racing: false, offset: 0, id: 0 };
    const ws = new WebSocket(`${base}?track=${track.id}&n=1`); ws.binaryType = 'arraybuffer'; r.ws = ws;
    const send = d => { if (ws.readyState === 1) { ws.send(d); total.out += typeof d === 'string' ? d.length : d.byteLength; } };
    r.send = send;
    ws.onopen = () => { send(JSON.stringify({ t: 'hello', v: PROTOCOL, name: `Racer ${i + 1}`, shirt: i % 9, device: `racebot${String(i).padStart(9, '0')}` })); send(JSON.stringify({ t: 'ready', on: true })); };
    ws.onmessage = e => {
      total.in += typeof e.data === 'string' ? e.data.length : e.data.byteLength;
      if (typeof e.data !== 'string') {
        const b = new Uint8Array(e.data); if (b[0] !== MSG.RACE) return;
        const m = decodeRace(b); total.snaps++;
        const me = m?.riders.find(x => x.id === r.id);
        if (me) { mount(r.s, me.x, me.y, me.heading); Object.assign(r.s.bike, { v: me.v, steer: me.steer, lean: me.lean, throttle: me.throttle, footDown: me.footDown }); r.s.speed = Math.abs(me.v); }
        return;
      }
      const m = JSON.parse(e.data);
      if (m.t === 'welcome') { r.id = m.id; r.offset = m.time - Date.now(); }
      else if (m.t === 'lobby') {
        const me = m.riders.find(x => x.id === r.id);
        if (m.state === 'countdown' && me?.racing && !r.racing) { const g = track.grid[me.slot]; mount(r.s, g.x, g.y, g.heading); Object.assign(r, { racing: true, go: m.go, sent: 0 }); r.ap.i = -1; }
        if (m.state === 'lobby' && r.racing) { r.racing = false; send(JSON.stringify({ t: 'ready', on: true })); }
      } else if (m.t === 'results' && r.i === 0) console.log('results:', m.list.map(x => `${x.place}. ${x.name} ${x.raceMs === null ? 'DNF' : (x.raceMs / 1000).toFixed(1) + ' s'}`).join(', '));
      else if (m.t === 'bye') console.log(`racer ${i + 1} sent away: ${m.why}`);
    };
    return r;
  });
  const t0 = Date.now(); let last = { ...total }, lastT = t0;
  const drive = setInterval(() => {
    for (const r of riders) {
      if (!r.racing) continue;
      const due = Math.floor((Date.now() + r.offset + 40 - r.go) / STEP_MS);
      if (due <= r.sent) continue;
      const keys = r.ap.keys(r.s);
      r.send(encodeInput(r.sent, Array(due - r.sent).fill(keys))); r.sent = due;
    }
  }, 50);
  const show = setInterval(() => {
    const now = Date.now(), dt = (now - lastT) / 1000;
    console.log(`${Math.round((now - t0) / 1000)}s  each: in ${((total.in - last.in) / dt / n / 1024).toFixed(2)} KB/s, out ${((total.out - last.out) / dt / n / 1024).toFixed(2)} KB/s, snapshots ${((total.snaps - last.snaps) / dt / n).toFixed(1)}/s`);
    last = { ...total }; lastT = now;
  }, 5000);
  return new Promise(done => setTimeout(() => { clearInterval(drive); clearInterval(show); for (const r of riders) r.ws.close(); setTimeout(done, 300); }, seconds * 1000));
}
