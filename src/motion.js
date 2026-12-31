// Motion-captured movement (models/motion.bin, made by scripts/motion.js): people recorded walking, running, standing about,
// waving and so on. A pose here is the place of the hips and the turn of every bone of the body; clips are sampled into
// poses and poses mixed. What a character does with them is in src/character.js.
const STILL = 89.52; // cm: how high the hips of the recorded skeleton are when it stands

export class Pose {
  constructor(n) { this.hip = new Float32Array(3); this.q = new Float32Array(n * 4); this.fingers = null; }
  copy(p) { this.hip.set(p.hip); this.q.set(p.q); return this; }
  // towards pose p, w = 0 .. 1
  mix(p, w) {
    if (w <= 0) return this;
    if (w >= 1) return this.copy(p);
    for (let i = 0; i < 3; i++) this.hip[i] += (p.hip[i] - this.hip[i]) * w;
    nlerp(this.q, p.q, w); return this;
  }
}
// each quaternion of a towards that of b, the short way round
function nlerp(a, b, w) {
  for (let i = 0; i < a.length; i += 4) {
    const k = a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2] + a[i + 3] * b[i + 3] < 0 ? -w : w, m = 1 - w;
    const x = a[i] * m + b[i] * k, y = a[i + 1] * m + b[i + 1] * k, z = a[i + 2] * m + b[i + 2] * k, v = a[i + 3] * m + b[i + 3] * k, L = 1 / (Math.hypot(x, y, z, v) || 1);
    a[i] = x * L; a[i + 1] = y * L; a[i + 2] = z * L; a[i + 3] = v * L;
  }
}

export class Motion {
  constructor(buffer) {
    const n = new DataView(buffer).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, n)));
    Object.assign(this, head); this.data = new Int16Array(buffer, 4 + n); this.size = 3 + this.bones.length * 3; this.next = this.pose();
    for (const c of Object.values(this.clips)) c.fingers = Float32Array.from(c.fingers.flat());
  }
  pose() { return new Pose(this.bones.length); }
  // Clip `name` at u (0 .. 1, round and round) into pose `out`; hips in metres from where they are when standing.
  sample(name, u, out) {
    const c = this.clips[name], f = (u - Math.floor(u)) * c.n, i = Math.floor(f) % c.n;
    this.frame(c, i, out); this.frame(c, (i + 1) % c.n, this.next); out.fingers = c.fingers;
    return out.mix(this.next, f - Math.floor(f));
  }
  // A clip that is only part of a recording and is not to go round (`from`: scripts/mixamo.js), at t seconds into the recording.
  moment(name, t, out) { const c = this.clips[name]; return this.sample(name, Math.min(Math.max((t - c.from) / c.secs, 0), (c.n - 1) / c.n), out); }
  frame(c, i, out) {
    const d = this.data, q = out.q; let k = c.at + i * this.size;
    out.hip[0] = d[k++] / 1e4; out.hip[1] = d[k++] / 1e4 - STILL / 100; out.hip[2] = d[k++] / 1e4;
    for (let j = 0; j < q.length; j += 4) {
      const x = d[k++] / 32767, y = d[k++] / 32767, z = d[k++] / 32767;
      q[j] = x; q[j + 1] = y; q[j + 2] = z; q[j + 3] = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z));
    }
  }
}
export async function loadMotion(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return new Motion(await r.arrayBuffer());
}

// ---------------------------------------------------------------- walking and running
// Slowest first. Every one starts as the left heel lands, so any two can be mixed at the same point of their cycle.
const GAITS = { m: ['stroll', 'walk', 'run', 'sprint'], f: ['stroll', 'walkF', 'runF', 'sprint'] };
// The two clips to mix at a speed (m/s), how much of the second, how far one cycle (two steps) goes, and which part of
// the cycle each foot is on the ground.
export function gait(M, who, speed) {
  const G = GAITS[who].map(k => [k, M.clips[k]]); let i = 0;
  while (i < G.length - 2 && speed > G[i + 1][1].speed) i++;
  const [a, A] = G[i], [b, B] = G[i + 1], w = Math.min(1, Math.max(0, (speed - A.speed) / (B.speed - A.speed))), far = c => c.speed * c.secs, mid = (x, y) => x + (y - x) * w;
  const slow = Math.min(1, 0.55 + 0.45 * speed / G[0][1].speed); // slower than the slowest clip: shorter steps, not slow motion
  return { a, b, w, stride: mid(far(A), far(B)) * slow, down: { l: A.down.l.map((x, j) => mid(x, B.down.l[j])), r: A.down.r.map((x, j) => mid(x, B.down.r[j])) } };
}

// What people do while they stand about: mostly breathe and shift their weight, now and then something more.
const REST = { m: ['idle', 'idle2'], f: ['idleF', 'idle'] }, FIDGETS = ['look', 'look2', 'scratch', 'shake', 'stretch', 'face'];
export class Idle {
  constructor(M, who) { this.M = M; this.who = who; this.now = M.pose(); this.old = M.pose(); this.last = ''; this.play(REST[who][0], Math.random()); this.from = null; }
  play(name, u = 0) { this.from = this.clip ? { clip: this.clip, t: this.t } : null; this.clip = name; this.t = u * this.M.clips[name].secs; this.k = 0; this.end = this.M.clips[name].secs * (FIDGETS.includes(name) ? 1 : 1 + u); }
  // back to just standing, for someone who has only now come to a stop
  settle() { if (FIDGETS.includes(this.clip)) this.play(REST[this.who][0], Math.random()); }
  step(dt) {
    this.t += dt; this.k = Math.min(1, this.k + dt / 0.6);
    if (this.from) { this.from.t += dt; if (this.k >= 1) this.from = null; }
    if (this.t > this.end - 0.6) {
      const list = FIDGETS.includes(this.clip) || Math.random() < 0.35 ? REST[this.who] : FIDGETS.filter(f => f !== this.last), next = list[Math.floor(Math.random() * list.length)];
      if (FIDGETS.includes(next)) this.last = next;
      this.play(next);
    }
    const at = x => x.t / this.M.clips[x.clip].secs, p = this.M.sample(this.clip, at(this), this.now);
    if (!this.from) return p;
    const k = this.k * this.k * (3 - 2 * this.k), fingers = p.fingers;
    this.M.sample(this.from.clip, at(this.from), this.old).mix(p, k).fingers = fingers; return this.old;
  }
}
