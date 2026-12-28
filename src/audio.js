// Ambient sound made in code: breeze, rustling leaves, birds, pond water, distant traffic,
// and footsteps that change on brick, grass and concrete (FR-12).
import { settings } from './settings.js';
import { clamp } from './util.js';

export class Ambience {
  constructor() { this.ctx = null; this.started = false; this.nextBird = 0; }
  start() {
    if (this.started) return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.connect(ctx.destination);
    this.applyVolume();
    const white = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate), w = white.getChannelData(0);
    for (let i = 0; i < w.length; i++) w[i] = Math.random() * 2 - 1;
    const brown = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate), b = brown.getChannelData(0);
    let last = 0; for (let i = 0; i < b.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }
    this.white = white;
    const loop = (buf, filters, gain) => {
      const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true;
      let node = s; for (const f of filters) { node.connect(f); node = f; }
      const g = ctx.createGain(); g.gain.value = gain; node.connect(g); g.connect(this.master); s.start();
      return g;
    };
    const bq = (type, f, q = 0.7) => { const x = ctx.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; };
    this.wind = loop(brown, [bq('lowpass', 420)], 0.0);
    this.leaves = loop(white, [bq('bandpass', 3200, 0.5)], 0.0);
    this.water = loop(white, [bq('bandpass', 700, 0.9), bq('lowpass', 1600)], 0.0);
    this.water2 = loop(brown, [bq('bandpass', 260, 1.2)], 0.0);
    this.traffic = loop(brown, [bq('lowpass', 160)], 0.0);
    this.roll = loop(white, [bq('bandpass', 620, 0.6), bq('lowpass', 1500)], 0.0); // tyres on the road
    // the motorbike's engine: a buzz and a thump an octave down, through a filter that opens with the throttle
    this.engine = ctx.createGain(); this.engine.gain.value = 0; this.engine.connect(this.master);
    this.engineTone = bq('lowpass', 500, 3); this.engineTone.connect(this.engine);
    this.engineOsc = [['sawtooth', 1, 0.5], ['square', 0.5, 0.35]].map(([type, k, g]) => {
      const o = ctx.createOscillator(), gain = ctx.createGain(); o.type = type; o.frequency.value = 40 * k; gain.gain.value = g;
      o.connect(gain); gain.connect(this.engineTone); o.start(); return { o, k };
    });
    // a cat's purr: low noise in about 26 beats a second
    this.purr = ctx.createGain(); this.purr.gain.value = 0; this.purr.connect(this.master);
    const beat = ctx.createGain(), osc = ctx.createOscillator(), depth = ctx.createGain(); beat.gain.value = 0.5; beat.connect(this.purr);
    osc.type = 'triangle'; osc.frequency.value = this.purrHz = 26; depth.gain.value = 0.5; osc.connect(depth); depth.connect(beat.gain); osc.start(); this.purrOsc = osc;
    for (const [buf, f, g] of [[brown, 130, 1], [white, 330, 0.16]]) { const s = ctx.createBufferSource(), b = bq('bandpass', f, 0.8), v = ctx.createGain(); s.buffer = buf; s.loop = true; v.gain.value = g; s.connect(b); b.connect(v); v.connect(beat); s.start(); }
    this.started = true; this.t = 0;
  }
  applyVolume() { if (this.master) this.master.gain.value = settings.muted ? 0 : settings.volume; }
  suspend() { this.ctx && this.ctx.state === 'running' && this.ctx.suspend(); }
  resume() { this.ctx && this.ctx.state === 'suspended' && this.ctx.resume(); }

  // env: {pond: metres to nearest pond, road: metres to the highway, trees: trees within 25 m, roll: speed on the
  // motorbike in m/s, engine: null on foot, else { v: speed, thr: throttle 0..1 }}
  update(dt, env) {
    if (!this.started) return;
    const ctx = this.ctx, now = ctx.currentTime; this.t += dt;
    const gust = 0.6 + 0.4 * Math.sin(this.t * 0.23) * Math.sin(this.t * 0.071 + 1.3);
    const set = (g, v) => g.gain.setTargetAtTime(v, now, 0.4);
    set(this.wind, 0.05 + 0.05 * gust);
    set(this.leaves, clamp(env.trees / 25, 0, 1) * 0.012 * (0.5 + gust));
    const pw = clamp(1 - (env.pond - 3) / 35, 0, 1);
    set(this.water, 0.018 * pw * (0.7 + 0.3 * Math.sin(this.t * 1.7))); set(this.water2, 0.05 * pw);
    set(this.traffic, 0.13 * clamp(1 - (env.road - 10) / 160, 0, 1));
    set(this.roll, 0.05 * clamp((env.roll || 0) / 18, 0, 1));
    this.motor(env.engine, now);
    if (this.t > this.nextBird) {
      this.bird(clamp(env.trees / 30, 0.2, 1));
      this.nextBird = this.t + (1.2 + Math.random() * 4.5) / (0.4 + clamp(env.trees / 25, 0, 1));
    }
  }
  // near: how close a purring cat is, 0 (none) to 1. It purrs breathing out and, higher and softer, breathing in.
  purrs(near) {
    if (!this.started) return;
    const now = this.ctx.currentTime, k = (now % 2.1) / 2.1, out = k < 0.55, u = out ? k / 0.55 : (k - 0.55) / 0.45;
    this.purr.gain.setTargetAtTime(0.55 * near * near * (out ? 1 : 0.6) * Math.min(1, 6 * u, 6 * (1 - u)), now, 0.04);
    this.purrOsc.frequency.setTargetAtTime(out ? this.purrHz : this.purrHz + 2.5, now, 0.05);
  }
  // Four gears: the note climbs through each and drops at the change, higher with the throttle open.
  motor(e, now) {
    const on = !!e, v = on ? Math.max(0, e.v) : 0, thr = on ? e.thr : 0, tops = [5, 9, 13.5, Infinity];
    const gear = tops.findIndex(t => v < t), lo = gear ? tops[gear - 1] : 0, hi = gear < 3 ? tops[gear] : 20;
    const f = 34 + 42 * clamp((v - lo) / (hi - lo), 0, 1) + 7 * gear + 14 * thr;
    for (const { o, k } of this.engineOsc) o.frequency.setTargetAtTime(f * k, now, 0.06);
    this.engineTone.frequency.setTargetAtTime(380 + 1100 * thr + 20 * v, now, 0.08);
    this.engine.gain.setTargetAtTime(on ? 0.035 + 0.05 * thr : 0, now, 0.15);
  }
  bird(near) {
    const ctx = this.ctx, t0 = ctx.currentTime + 0.02;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const out = ctx.createGain(); out.gain.value = (0.025 + Math.random() * 0.035) * near;
    if (pan) { pan.pan.value = Math.random() * 1.6 - 0.8; out.connect(pan); pan.connect(this.master); } else out.connect(this.master);
    const kind = Math.random();
    const notes = 2 + Math.floor(Math.random() * 5), base = 2400 + Math.random() * 2600;
    for (let i = 0; i < notes; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine';
      const st = t0 + i * (kind < 0.5 ? 0.11 : 0.18), len = kind < 0.5 ? 0.07 : 0.13;
      const f0 = base * (0.85 + Math.random() * 0.3);
      o.frequency.setValueAtTime(f0, st);
      o.frequency.exponentialRampToValueAtTime(f0 * (kind < 0.5 ? 1.35 : 0.7), st + len);
      g.gain.setValueAtTime(0, st); g.gain.linearRampToValueAtTime(1, st + 0.012); g.gain.exponentialRampToValueAtTime(0.001, st + len);
      o.connect(g); g.connect(out); o.start(st); o.stop(st + len + 0.02);
    }
  }
  // A wheel over a speed bump: a dull thump, and a little rattle. hit: how hard, 0 .. 1.
  bump(hit) {
    if (!this.started) return;
    const ctx = this.ctx, t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.32 * hit, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.2);
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), n = ctx.createGain(); s.buffer = this.white; f.type = 'bandpass'; f.frequency.value = 1500;
    n.gain.setValueAtTime(0.09 * hit, t); n.gain.exponentialRampToValueAtTime(0.001, t + 0.08); s.connect(f); f.connect(n); n.connect(this.master); s.start(t, Math.random() * 2, 0.1);
  }
  step(surface, speed) {
    if (!this.started) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = this.white; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f1 = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter(), g = ctx.createGain();
    const loud = clamp(0.35 + speed / 7, 0.35, 1);
    let dur;
    if (surface === 'grass') { f1.type = 'lowpass'; f1.frequency.value = 1300; f2.type = 'highpass'; f2.frequency.value = 200; dur = 0.14; loud * 0.5; }
    else { f1.type = 'bandpass'; f1.frequency.value = surface === 'concrete' ? 1700 : 1150; f1.Q.value = 1.2; f2.type = 'highpass'; f2.frequency.value = 350; dur = 0.075; }
    const peak = (surface === 'grass' ? 0.12 : 0.2) * loud;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + 0.006); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f1); f1.connect(f2); f2.connect(g); g.connect(this.master);
    s.start(t, Math.random() * 2, dur + 0.05);
  }
}
