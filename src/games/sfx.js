// Sounds for the mini-games, made in code like the rest of the game's sound (src/audio.js): through its master volume,
// so the volume setting and mute (N) apply. Nothing plays before the sound has been started by a click.
export class Sfx {
  constructor(audio) { this.audio = audio; this.drone = null; }
  get ctx() { return this.audio.ctx && this.audio.ctx.state === 'running' ? this.audio.ctx : null; }

  // one note: oscillator type, frequency (Hz, or [from, to] for a slide), start (s from now), length, volume
  note(type, f, at, len, vol, out) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type;
    if (Array.isArray(f)) { o.frequency.setValueAtTime(f[0], t); o.frequency.exponentialRampToValueAtTime(f[1], t + len); } else o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.02, len / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g); g.connect(out || this.audio.master); o.start(t); o.stop(t + len + 0.05);
  }
  noise(at, len, vol, lo, hi) { // a burst of filtered noise
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + at, n = Math.ceil(c.sampleRate * len), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = buf; f.type = 'bandpass'; f.frequency.value = (lo + hi) / 2; f.Q.value = (lo + hi) / 2 / (hi - lo);
    g.gain.value = vol; s.connect(f); f.connect(g); g.connect(this.audio.master); s.start(t);
  }

  chime() { this.note('sine', 1318.5, 0, 0.5, 0.08); this.note('sine', 987.8, 0.16, 0.7, 0.07); } // before the announcer speaks
  buzzer(vol = 0.12) { for (const f of [92, 138]) this.note('square', f, 0, 0.75, vol); }       // out
  ding() { this.note('triangle', 1567.98, 0, 0.35, 0.09); this.note('sine', 2093, 0.05, 0.5, 0.05); } // the glass holds, or safe
  go() { this.note('sine', 880, 0, 0.18, 0.1); this.note('sine', 1320, 0.2, 0.4, 0.1); }
  beat(vol = 0.16) { this.note('sine', [70, 42], 0, 0.16, vol); this.note('sine', [64, 40], 0.2, 0.2, vol * 0.8); } // a heartbeat
  creak() { this.note('sawtooth', [210, 160], 0, 0.5, 0.025); this.noise(0, 0.4, 0.05, 1800, 4200); }
  shatter(vol = 0.35) { this.noise(0, 0.9, vol, 2500, 9000); this.noise(0.03, 0.5, vol * 0.6, 900, 2400); for (let i = 0; i < 6; i++) this.note('triangle', 2400 + Math.random() * 3000, 0.05 + Math.random() * 0.4, 0.12, 0.03); }
  // a low drone for as long as a round is on
  droneOn() {
    const c = this.ctx; if (!c || this.drone) return;
    const g = c.createGain(); g.gain.value = 0.0001; g.gain.exponentialRampToValueAtTime(0.03, c.currentTime + 2);
    const os = [55, 82.4, 110.5].map((f, i) => { const o = c.createOscillator(); o.type = i ? 'sine' : 'sawtooth'; o.frequency.value = f; o.connect(g); o.start(); return o; });
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400; g.connect(lp); lp.connect(this.audio.master);
    this.drone = { g, os };
  }
  droneOff() {
    const c = this.ctx, d = this.drone; if (!d) return; this.drone = null;
    if (!c) { for (const o of d.os) o.stop(); return; }
    d.g.gain.cancelScheduledValues(c.currentTime); d.g.gain.setValueAtTime(d.g.gain.value, c.currentTime); d.g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 1.2);
    for (const o of d.os) o.stop(c.currentTime + 1.3);
  }
  kick() { this.note('sine', [160, 50], 0, 0.15, 0.25); this.noise(0, 0.06, 0.12, 400, 1600); }
  // willow on leather: a short hollow knock with a crack on top
  // v: how well it was hit, 0 (a thin edge, or the toe) .. 1 (the middle)
  bat(v = 1) { const f = 1.35 - 0.35 * v; this.note('triangle', [1250 * f, 900 * f], 0, 0.07, 0.06 + 0.12 * v); this.note('sine', [620 * f, 480 * f], 0, 0.06 + 0.08 * v, 0.03 + 0.11 * v); this.noise(0, 0.05, 0.1 + 0.22 * v, 1800, 5200); }
  coin() { this.note('square', 988, 0, 0.09, 0.025); this.note('square', 1319, 0.08, 0.35, 0.025); this.note('sine', 2637, 0.08, 0.3, 0.02); }
  till() { this.noise(0, 0.08, 0.12, 900, 3200); this.note('triangle', 2093, 0.09, 0.5, 0.06); this.note('sine', 3136, 0.09, 0.6, 0.03); for (let i = 0; i < 3; i++) this.note('triangle', 3400 + i * 420, 0.2 + i * 0.07, 0.1, 0.02); }
  whistle() { const c = this.ctx; if (!c) return; for (const [at, len] of [[0, 0.16], [0.22, 0.38]]) { this.note('sine', 3150, at, len, 0.05); this.note('square', 3170, at, len, 0.012); } }
  clang() { for (const [f, v] of [[523, 0.09], [1047, 0.05], [1568, 0.035], [2350, 0.02]]) this.note('sine', f, 0, 1.4, v); this.noise(0, 0.05, 0.15, 2000, 6000); }
  swish() { this.noise(0, 0.5, 0.12, 900, 2800); }
  smack(v = 1) { this.note('sine', [220, 90], 0, 0.1, 0.18 * v); this.noise(0, 0.07, 0.22 * v, 500, 2000); }
  // blows and crashes (src/fights.js): through the air, a flat thing landing, a motorbike running into something
  swing(v = 1) { if (v > 0.02) this.noise(0.05, 0.22, 0.12 * v, 500, 1900); }
  slap(v = 1) { this.noise(0, 0.06, 0.24 * v, 2200, 7000); this.note('triangle', [1700, 1250], 0, 0.12, 0.05 * v); }
  crash(v = 1) { if (v <= 0.02) return; this.noise(0, 0.45, 0.4 * v, 300, 2400); this.noise(0.03, 0.7, 0.14 * v, 2500, 8000); this.note('sine', [110, 40], 0, 0.3, 0.3 * v); for (let i = 0; i < 5; i++) this.note('triangle', 500 + Math.random() * 1400, 0.05 + i * 0.07, 0.14, 0.05 * v); }
  ooh() { this.noise(0, 1.1, 0.05, 250, 700); this.note('sine', [260, 200], 0, 1.0, 0.02); }
  thud(v = 1) { this.note('sine', [130, 60], 0, 0.1, 0.12 * v); this.noise(0, 0.04, 0.08 * v, 300, 1200); }
  clatter() { for (let i = 0; i < 5; i++) this.note('triangle', 700 + Math.random() * 900, i * 0.035, 0.09, 0.06); this.noise(0, 0.25, 0.12, 900, 3000); }
  pad() { this.note('sine', [180, 80], 0, 0.12, 0.14); this.noise(0, 0.08, 0.1, 200, 900); }
  rustle() { const now = this.ctx?.currentTime ?? 0; if (now - (this.lastRustle || 0) < 0.3) return; this.lastRustle = now; this.noise(0, 0.35, 0.06, 1500, 4000); }
  // fishing: a float or a fish meeting the water, the reel, the line
  plop(v = 1) { this.note('sine', [520, 210], 0, 0.09, 0.09 * v); this.note('sine', [300, 640], 0.05, 0.07, 0.05 * v); this.noise(0, 0.12, 0.05 * v, 700, 2400); }
  splash(v = 1) { this.noise(0, 0.5, 0.2 * v, 500, 3200); this.noise(0.08, 0.7, 0.08 * v, 1800, 6000); this.note('sine', [180, 70], 0, 0.14, 0.09 * v); }
  tick(v = 1) { this.note('square', 2300 + Math.random() * 500, 0, 0.012, 0.014 * v); this.noise(0, 0.015, 0.05 * v, 2500, 6000); }
  whirr(len) { for (let i = 0; i < len * 26; i++) this.noise(i / 26, 0.03, 0.05 * (1 - i / (len * 30)), 2600, 5200); }
  snap() { this.noise(0, 0.05, 0.4, 2500, 8000); this.note('triangle', [1900, 300], 0, 0.12, 0.12); this.noise(0.05, 0.4, 0.06, 900, 2600); }
  cheer() { this.noise(0, 1.4, 0.06, 600, 2600); this.note('sine', 660, 0, 0.25, 0.05); this.note('sine', 880, 0.18, 0.35, 0.05); }
}
