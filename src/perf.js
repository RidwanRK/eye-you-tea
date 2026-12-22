// Performance overlay (F3) and the per-frame numbers the benchmark reads: time between frames, CPU and GPU time
// per frame, what the renderer drew, memory and network traffic. While hidden it only reads the clock twice a frame.

// Draw-call and triangle budgets per preset, for the busiest moment of any benchmark station (docs/PERFORMANCE.md).
// Shadow and shading passes are included, because renderer.info counts every pass of a frame. They are the worst
// moment measured at the end of Phase 1 plus about 10 %, without stand-in players, so a change to the world that makes things worse
// shows up. Lower them again whenever an optimisation brings the real numbers down.
export const BUDGET = {
  low:    { calls: 800,  tris: 1.45e6 },
  medium: { calls: 1950, tris: 3.3e6 },
  high:   { calls: 1950, tris: 3.4e6 },
  ultra:  { calls: 2350, tris: 4.5e6 },
};

const KEEP = 600; // frames kept for the overlay (about 10 s)

// Frame times in ms -> {fps, ms, p99, low1}; low1 is the average frame rate of the slowest 1 % of frames.
export function summarise(times) {
  const n = times.length; if (!n) return { fps: 0, ms: 0, p99: 0, low1: 0 };
  const s = Float64Array.from(times).sort(), mean = s.reduce((a, b) => a + b, 0) / n;
  const worst = s.subarray(Math.floor(n * 0.99)), wm = worst.reduce((a, b) => a + b, 0) / worst.length;
  return { fps: 1000 / mean, ms: mean, p99: s[Math.min(n - 1, Math.floor(n * 0.99))], low1: 1000 / wm };
}
// the middle value: one frame stuck behind a shader compile or a driver stall does not move it
export const median = a => { if (!a.length) return NaN; const s = Float64Array.from(a).sort(); return s[s.length >> 1]; };

export class Perf {
  // extra() -> { preset, shown, known, net: { in, out } } from the game
  constructor(renderer, extra) {
    this.renderer = renderer; this.gl = renderer.getContext(); this.extra = extra;
    this.timer = this.gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.pending = []; this.query = null; this.parts = {}; this.stack = [];
    this.frames = []; this.cpu = []; this.gpu = [];
    this.last = 0; this.t0 = 0; this.drawn = 0; this.netAt = 0; this.netIn = 0; this.netOut = 0; this.rate = { in: 0, out: 0 };
    this.on = false; this.rec = null;
    this.el = document.createElement('div'); this.el.id = 'perf'; this.el.className = 'hidden'; document.body.appendChild(this.el);
    addEventListener('keydown', e => { if (e.code === 'F3') { e.preventDefault(); this.toggle(); } });
  }
  toggle(on = !this.on) { this.on = on; this.el.classList.toggle('hidden', !on); }
  get gpuName() {
    const gl = this.gl, ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  }

  // Start keeping every frame's numbers (for the benchmark) until stop() returns them.
  record() { this.rec = { frames: [], cpu: [], gpu: [], calls: [], tris: [], parts: {} }; }

  // Count the draw calls and triangles that obj[method] issues as a named part of the frame (shadow maps, the shading
  // pass). Parts called inside other parts count only towards the innermost, and whatever is left is the main view.
  watch(name, obj, method = 'render') {
    const perf = this, info = this.renderer.info.render, f = obj[method];
    this.parts[name] ??= { calls: 0, tris: 0, runs: 0 };
    obj[method] = function (...a) {
      const c0 = info.calls, t0 = info.triangles, inner = { calls: 0, tris: 0 }; perf.stack.push(inner);
      try { return f.apply(this, a); } finally {
        perf.stack.pop();
        const dc = info.calls - c0, dt = info.triangles - t0, p = perf.parts[name], up = perf.stack[perf.stack.length - 1];
        p.calls += dc - inner.calls; p.tris += dt - inner.tris; if (dc > inner.calls) p.runs++; // a call that drew nothing (no shadow lights in a full-screen pass) is not counted
        if (up) { up.calls += dc; up.tris += dt; }
      }
    };
  }
  stop() { const r = this.rec; this.rec = null; return r; }

  begin() {
    const now = performance.now();
    if (this.last) this.push('frames', now - this.last);
    this.last = now; this.t0 = now;
    for (const p of Object.values(this.parts)) p.calls = p.tris = p.runs = 0;
    this.readGpu();
    // results come back a few frames late: while several are still out, skip timing this frame
    if (this.timer && (this.on || this.rec) && !this.query && this.pending.length < 4) {
      this.query = this.gl.createQuery(); this.gl.beginQuery(this.timer.TIME_ELAPSED_EXT, this.query);
    }
  }
  end() {
    const now = performance.now(), info = this.renderer.info.render;
    this.push('cpu', now - this.t0);
    if (this.query) { this.gl.endQuery(this.timer.TIME_ELAPSED_EXT); this.pending.push(this.query); this.query = null; }
    this.calls = info.calls; this.tris = info.triangles;
    if (this.rec) {
      this.rec.calls.push(info.calls); this.rec.tris.push(info.triangles);
      for (const [k, p] of Object.entries(this.parts)) { const a = (this.rec.parts[k] ??= { calls: [], runs: [] }); a.calls.push(p.calls); a.runs.push(p.runs); }
    }
    if (this.on && now - this.drawn > 250) { this.drawn = now; this.draw(now); }
  }
  push(k, v) { const a = this[k]; a.push(v); if (a.length > KEEP) a.shift(); if (this.rec) this.rec[k].push(v); }
  // GPU times arrive a few frames late; a "disjoint" (GPU reset, power change) spoils those in flight
  readGpu() {
    const gl = this.gl;
    if (!this.pending.length) return;
    if (gl.getParameter(this.timer.GPU_DISJOINT_EXT)) { for (const q of this.pending) gl.deleteQuery(q); this.pending = []; return; }
    while (this.pending.length && gl.getQueryParameter(this.pending[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = this.pending.shift(); this.push('gpu', gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q);
    }
  }

  draw(now) {
    const x = this.extra(), r = this.renderer, f = summarise(this.frames.slice(-300)), b = BUDGET[x.preset] || BUDGET.medium;
    if (x.net) {
      const dt = (now - this.netAt) / 1000;
      if (this.netAt && dt > 0.9) { this.rate = { in: (x.net.in - this.netIn) / dt, out: (x.net.out - this.netOut) / dt }; }
      if (!this.netAt || dt > 0.9) { this.netAt = now; this.netIn = x.net.in; this.netOut = x.net.out; }
    }
    const over = (v, lim) => (v > lim ? ' OVER' : '');
    const heap = performance.memory ? `${(performance.memory.usedJSHeapSize / 1048576).toFixed(0)} MB` : 'n/a';
    const gpu = this.timer && this.gpu.length ? `${median(this.gpu.slice(-60)).toFixed(1)} ms` : 'n/a';
    const P = this.parts, own = Object.values(P).reduce((n, p) => n + p.calls, 0);
    const split = P.shadow ? `  main ${this.calls - own} · shadows ${P.shadow.calls} in ${P.shadow.runs} renders${P.ao?.runs ? ` · ao ${P.ao.calls}` : ''}` : '';
    const canvas = r.domElement;
    this.el.textContent = [
      `${x.preset}  ${canvas.width}x${canvas.height}`,
      `fps ${f.fps.toFixed(0).padStart(4)}   frame ${f.ms.toFixed(1)} ms   1% low ${f.low1.toFixed(0)}`,
      `cpu ${median(this.cpu.slice(-60)).toFixed(1)} ms   gpu ${gpu}   (medians)`,
      `calls ${this.calls} / ${b.calls}${over(this.calls, b.calls)}`,
      split.trimStart(),
      `tris  ${(this.tris / 1e6).toFixed(2)} M / ${(b.tris / 1e6).toFixed(1)} M${over(this.tris, b.tris)}`,
      `geo ${r.info.memory.geometries}  tex ${r.info.memory.textures}  shaders ${r.info.programs?.length ?? '?'}  heap ${heap}`,
      `players ${x.shown} drawn / ${x.known} known`,
      `net in ${(this.rate.in / 1024).toFixed(1)} KB/s  out ${(this.rate.out / 1024).toFixed(1)} KB/s  via ${x.via ?? '?'}`,
    ].join('\n');
  }
}
