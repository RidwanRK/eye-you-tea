// Benchmark: the camera stops at fixed stations through the busiest parts of campus and turns once round at each,
// on one or more quality presets, optionally with stand-in players walking and cycling around it.
//   ?bench                this preset        ?bench=all          Low, Medium, High and Ultra
//   ?bench=low,high       those presets      &bots=24            24 stand-in players
//   &secs=8               seconds measured per station (default 5)
// From the console: await EYT.bench({ presets: ['medium'], bots: 24 })
// Stations name a landmark, not a position: the nearest open paved spot to it is found when the benchmark runs, so
// they keep working as buildings are added or moved.
import { summarise, median, BUDGET } from './perf.js';
import { ORDER, PRESETS } from './quality.js';
import { nextFrame } from './util.js';

export const STATIONS = [
  { name: 'Main gate', at: 'main_gate' },
  { name: 'Courts', at: 'courts' },
  { name: 'Five Gates plaza', at: 'gate5' },
  { name: 'Mosque and ponds', at: 'mosque' },
  { name: 'Cafeteria and CDS', at: 'cafeteria' },
  { name: 'Admin and auditorium', at: 'admin' },
  { name: 'Academic buildings', at: 'ab2' },
  { name: 'North and South Halls', at: 'south_hall' },
  { name: 'Female Hall', at: 'female_hall' },
  { name: 'Whole campus from above', air: true },
];

// What the address asks for, or null.
export function benchRequest() {
  const q = new URLSearchParams(location.search);
  if (!q.has('bench')) return null;
  const want = (q.get('bench') || '').toLowerCase();
  const presets = want === 'all' ? ORDER : want.split(',').filter(p => PRESETS[p]);
  return { presets, bots: Math.min(60, Math.max(0, parseInt(q.get('bots'), 10) || 0)), seconds: Math.min(30, Math.max(2, parseFloat(q.get('secs')) || 5)) };
}

let running = null;

// game: { perf, net, preset, setPreset(name) -> Promise, busy(on), spot(landmarkId) -> {x, y, face} | null,
//         stand(x, y, yaw), look(yaw), air(turn 0..1) -> {x, y}, restore() }
export function runBench(game, opts = {}) {
  if (running) return running;
  running = bench(game, opts).finally(() => { running = null; });
  return running;
}

async function bench(game, { presets = [], bots = 0, seconds = 5, warm = 1.5 } = {}) {
  seconds = Math.max(1, seconds);
  const start = game.preset, list = presets.length ? presets : [start];
  const crowd = bots ? new Bots(game.net, bots) : null;
  game.busy(true);
  const out = {
    version: 1, date: new Date().toISOString(), browser: navigator.userAgent, gpu: game.perf.gpuName,
    window: `${innerWidth}x${innerHeight}`, pixelRatio: devicePixelRatio, cores: navigator.hardwareConcurrency, memoryGB: navigator.deviceMemory ?? null,
    gpuTimer: !!game.perf.timer, bots, secondsPerStation: seconds, presets: {},
  };
  try {
    for (const name of list) {
      await game.setPreset(name);
      const stations = [], all = { frames: [], cpu: [], gpu: [], calls: [], tris: [], parts: {} };
      let first = true;
      for (const st of STATIONS) {
        let spot = null, pose;
        if (st.air) pose = t => game.air(t);
        else {
          spot = game.spot(st.at);
          if (!spot) { console.warn(`benchmark: no open spot near ${st.at}, skipped`); continue; }
          game.stand(spot.x, spot.y, spot.face);
          pose = t => { game.look(spot.face + t * Math.PI * 2); return spot; };
        }
        // the first station of a preset also waits out shader compiling and texture uploads
        const settle = warm + (first ? 2 : 0), total = settle + seconds, t0 = performance.now(); first = false;
        let rec = null;
        for (;;) {
          const t = (performance.now() - t0) / 1000;
          if (t >= total) break;
          const at = pose(Math.max(0, t - settle) / seconds);
          crowd?.update(at);
          if (!rec && t >= settle) { rec = true; game.perf.record(); }
          await nextFrame();
        }
        const r = game.perf.stop();
        for (const k in all) if (k !== 'parts') all[k].push(...r[k]);
        for (const [k, p] of Object.entries(r.parts)) { const a = (all.parts[k] ??= { calls: [], runs: [] }); a.calls.push(...p.calls); a.runs.push(...p.runs); }
        stations.push(row(st.name, r, spot));
      }
      out.presets[name] = { overall: row('All stations', all), stations };
    }
  } finally {
    crowd?.remove();
    game.busy(false);
    await game.setPreset(start);
    game.restore();
  }
  report(out);
  return out;
}

const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const r1 = v => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10);
function row(station, r, spot) {
  const f = summarise(r.frames);
  return {
    station, at: spot ? [Math.round(spot.x), Math.round(spot.y)] : undefined, frames: r.frames.length,
    fps: r1(f.fps), low1: r1(f.low1), ms: r1(f.ms), p99: r1(f.p99), cpu: r1(median(r.cpu)), gpu: r1(median(r.gpu)),
    calls: Math.round(mean(r.calls) ?? 0), callsMax: Math.max(0, ...r.calls), tris: Math.round(mean(r.tris) ?? 0), trisMax: Math.max(0, ...r.tris),
    // per frame, on average: draw calls of the shadow maps and how often they were drawn, and of the shading pass
    shadowCalls: Math.round(mean(r.parts.shadow?.calls ?? []) ?? 0), shadowRenders: r1(mean(r.parts.shadow?.runs ?? []) ?? 0), aoCalls: Math.round(mean(r.parts.ao?.calls ?? []) ?? 0),
  };
}

// ---------------------------------------------------------------- results
function report(out) {
  const head = `Benchmark ${out.date.slice(0, 16).replace('T', ' ')}  ${out.window} x${out.pixelRatio}  bots ${out.bots}\n${out.gpu}\n`;
  const lines = [head, 'cpu and gpu are medians; calls is the average per frame, split into shadow maps (drawn n times) and shading', '',
    'station                    fps  1%low  cpu ms  gpu ms   calls  shadow  n   ao  calls max  tris M max'];
  for (const [name, p] of Object.entries(out.presets)) {
    const b = BUDGET[name];
    lines.push(`--- ${PRESETS[name].name}`);
    for (const s of [...p.stations, p.overall]) {
      const flag = s.callsMax > b.calls || s.trisMax > b.tris ? '  OVER BUDGET' : '';
      lines.push(`${s.station.padEnd(24)} ${String(s.fps).padStart(5)} ${String(s.low1).padStart(6)} ${String(s.cpu).padStart(7)} ${String(s.gpu ?? 'n/a').padStart(7)} ${String(s.calls).padStart(7)} ${String(s.shadowCalls).padStart(7)} ${String(s.shadowRenders).padStart(2)} ${String(s.aoCalls).padStart(4)} ${String(s.callsMax).padStart(10)} ${(s.trisMax / 1e6).toFixed(2).padStart(11)}${flag}`);
    }
  }
  const text = lines.join('\n');
  console.log(text); console.log(JSON.stringify(out));
  window.EYT && (window.EYT.lastBench = out);

  document.getElementById('benchOut')?.remove();
  const box = document.createElement('div'); box.id = 'benchOut';
  const pre = document.createElement('pre'); pre.textContent = text;
  const copy = document.createElement('button'); copy.textContent = 'Copy results';
  copy.onclick = () => navigator.clipboard?.writeText(JSON.stringify(out, null, 1)).then(() => { copy.textContent = 'Copied'; }, () => { copy.textContent = 'Copy failed: see the console'; });
  const close = document.createElement('button'); close.textContent = 'Close'; close.onclick = () => box.remove();
  box.append(pre, copy, close); document.body.appendChild(box);
}

// ---------------------------------------------------------------- stand-in players
// They are added straight into the peer list, as if messages had arrived, and walk or cycle in circles round the
// camera's focus. Every fourth one rides a bike.
class Bots {
  constructor(net, n) {
    this.net = net; this.list = [];
    for (let i = 0; i < n; i++) {
      // not on campus until their first position is set; "seen" now, so the network code does not drop them as gone
      const p = { id: `zzbot${String(i).padStart(5, '0')}`, q: 0, play: false, name: `Bot ${i + 1}`, s: null, seen: performance.now(), at: 0 };
      this.list.push(p); net.peers.set(p.id, p);
    }
  }
  update(c) {
    const now = performance.now();
    this.list.forEach((p, i) => {
      const ride = i % 4 === 3, v = ride ? 5 : 1.45, r = 3 + ((i * 7) % 26), a = i * 2.4 + (v / r) * now / 1000;
      p.s = { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a), h: 0, a: a + Math.PI, v, ride, steer: ride ? Math.atan(1.06 / r) : 0, lean: ride ? -0.1 : 0, ped: ride ? 1 : 0, foot: 0, shirt: i % 9 };
      p.seen = p.at = now; p.play = true;
      if (!this.net.peers.has(p.id)) this.net.peers.set(p.id, p); // dropped while a preset was loading
    });
  }
  remove() { for (const p of this.list) this.net.peers.delete(p.id); }
}
