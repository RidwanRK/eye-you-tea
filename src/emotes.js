// What a student can do with their body besides walking: emotes (wave, salam, clap, cheer, dance, sit on the ground) and
// sitting on a seat. The same code moves me (src/player.js) and everyone else (src/others.js): what someone is doing
// travels with their state (emote, sit: shared/protocol.js), and each computer works out the movement by itself.
// Some are motion capture (clip: its name in src/motion.js), used by whoever stands; from a chair, and for all the others, a
// pose is worked out. Poses are those of src/games/moves.js: +x is the character's left, in metres from the ground they stand on.
import { STAND, applyPose, applyArms, mix, snapshot, blend } from './games/moves.js';

const BASE = { ...STAND, lpalm: [-1, 0, 0.15], rpalm: [1, 0, 0.15], lalong: [0.1, -1, 0.1], ralong: [-0.1, -1, 0.1] };
const TAU = Math.PI * 2, clamp01 = v => Math.min(1, Math.max(0, v)), ease = v => { v = clamp01(v); return v * v * (3 - 2 * v); };
const SWITCH = 0.28; // s from one pose to the next

// secs: how long it lasts by itself; 0: until you move or do something else. standing: not from a chair.
// right: only the right arm is in it (on a chair the left hand stays on the knee).
// hidden: not on the wheel, done some other way (src/modes/petting.js).
// The order is what travels (1 = the first): add new ones at the end, at most 15.
export const EMOTES = [
  { name: 'Wave', secs: 2.7, right: true, clip: 'wave', pose(t) {
    const s = Math.sin(t * TAU * 1.5);
    return { ...BASE, rhand: [-0.4 - 0.07 * s, 1.6, 0.16], ralong: [-0.4 * s, 1, 0.05], rpalm: [0, 0, 1], relbow: [-0.8, -0.6, -0.1], rcurl: 0.05, head: [0, -0.05, -0.06] };
  } },
  { name: 'Salam', secs: 2.6, right: true, pose(t) { // the right hand raised to the forehead, with a small nod
    const b = ease((t - 0.35) / 0.5) * ease((2.3 - t) / 0.6);
    return { ...BASE, rhand: [-0.2, 1.54 - 0.03 * b, 0.17 + 0.03 * b], ralong: [0.5, 0.8, -0.25], rpalm: [0.55, -0.45, -0.3], relbow: [-0.9, -0.55, 0.15], rcurl: 0.05, bend: 0.06 * b, head: [0.16 * b, 0, 0] };
  } },
  { name: 'Clap', secs: 4, clip: 'clap', pose(t) {
    const x = 0.035 + 0.13 * (0.5 + 0.5 * Math.cos(t * TAU / 0.36)), y = 1.22;
    return { ...BASE, lhand: [x, y, 0.32], rhand: [-x, y, 0.32], lalong: [-0.1, 0.6, 0.8], ralong: [0.1, 0.6, 0.8], lpalm: [-1, 0, 0], rpalm: [1, 0, 0], lelbow: [0.8, -0.8, -0.3], relbow: [-0.8, -0.8, -0.3], lcurl: 0.06, rcurl: 0.06, head: [-0.05, 0, 0] };
  } },
  { name: 'Cheer', secs: 6.1, clip: 'cheer', pose(t) { // jumping, fists in the air
    const s = Math.sin(t * TAU * 1.7), up = 0.13 * Math.max(0, s), low = 0.06 * Math.max(0, -s), f = 0.1 + up, tip = up * 4, y = 1.86 + up - low + 0.05 * s;
    return { ...BASE, hip: [0, up - low, 0], lfoot: [0.13, f, 0, tip, 0], rfoot: [-0.13, f, 0, tip, 0], lhand: [0.27, y, 0.08], rhand: [-0.27, y, 0.08], lalong: [0, 1, 0], ralong: [0, 1, 0], lpalm: [0, 0, 1], rpalm: [0, 0, 1], lelbow: [1, 0, 0.1], relbow: [-1, 0, 0.1], lcurl: 1, rcurl: 1, head: [-0.2, 0, 0] };
  } },
  { name: 'Dance', secs: 0, standing: true, clip: 'dance', pose() { // on the beat of this computer's clock, so that all who dance here do it together
    const t = performance.now() / 1000, s = Math.sin(t * TAU), d = Math.abs(Math.cos(t * TAU)), w = ease(0.5 + 1.6 * Math.sin(t * TAU / 8));
    const low = { lhand: [0.27, 1.17 + 0.12 * s, 0.3], rhand: [-0.27, 1.17 - 0.12 * s, 0.3], lalong: [-0.2, 0.5, 0.8], ralong: [0.2, 0.5, 0.8] };
    const high = { lhand: [0.3 + 0.13 * s, 1.8, 0.1], rhand: [-0.3 + 0.13 * s, 1.8, 0.1], lalong: [0.4 * s, 1, 0.1], ralong: [0.4 * s, 1, 0.1] };
    return { ...BASE, ...mix(low, high, w), hip: [0.07 * s, -0.04 - 0.035 * d, 0], roll: -0.07 * s, turn: 0.22 * s, twist: -0.3 * s, side: 0.1 * s,
      lfoot: [0.16, 0.1 + 0.08 * Math.max(0, -s), 0, 0.5 * Math.max(0, -s), 0.15], rfoot: [-0.16, 0.1 + 0.08 * Math.max(0, s), 0, 0.5 * Math.max(0, s), -0.15],
      lelbow: [0.9, -0.6, -0.3], relbow: [-0.9, -0.6, -0.3], lcurl: 0.6, rcurl: 0.6, head: [0.06 * d, 0.12 * s, 0.06 * s] };
  } },
  { name: 'Sit down', secs: 0, standing: true, low: true, pose(t, hip) { // on the ground, legs crossed
    const b = 0.02 * Math.sin(t * 1.7);
    return { ...BASE, hip: [0, 0.13 - hip, -0.12], lean: -0.06, bend: 0.16 + b, head: [-0.06, 0, 0], lfoot: [-0.13, 0.085, 0.2, 0.5, -0.7], rfoot: [0.13, 0.085, 0.34, 0.5, 0.7], lknee: [1, 0.35, 0.45], rknee: [-1, 0.35, 0.45],
      lhand: [0.27, 0.34, 0.2], rhand: [-0.27, 0.34, 0.2], lpalm: [0, -1, 0], rpalm: [0, -1, 0], lalong: [0.25, -0.15, 1], ralong: [-0.25, -0.15, 1], lelbow: [0.8, 0, -0.7], relbow: [-0.8, 0, -0.7] };
  } },
  { name: 'Pet a cat', secs: 0, standing: true, low: true, hidden: true, pose: petting },
  { name: 'Climb', secs: 0, standing: true, hidden: true, pose: climbing },
];
export const DANCE = 5, SIT = 6, PET = 7, CLIMB = 8; // their numbers

// Getting over a low wall or up onto it (shared/sim.js): both hands on its edge, then the feet drawn up under the hips and
// over it. The pose follows from where the edge is, so it needs no clock. edge: [how high it is above the feet, how far ahead].
function climbing(t, hip, edge) {
  const [up, far] = edge || [0, -0.3], tuck = 1 - ease(up / 0.75), past = ease((0.25 - far) / 0.55), hold = 1 - ease((0.05 - far) / 0.3), y = up + 0.07, z = Math.max(0.16, far + 0.12), c = 0.4 * tuck * (1 - 0.35 * past);
  const free = { lhand: [0.42, 0.95, 0.22], rhand: [-0.42, 0.95, 0.22], lpalm: [0, -1, 0.1], rpalm: [0, -1, 0.1], lalong: [0.4, -0.3, 1], ralong: [-0.4, -0.3, 1], lelbow: [0.7, -0.3, -0.7], relbow: [-0.7, -0.3, -0.7], lcurl: 0.25, rcurl: 0.25 };
  const on = { ...free, lhand: [0.24, y, z], rhand: [-0.24, y, z], lalong: [-0.1, 0, 1], ralong: [0.1, 0, 1], lcurl: 0.1, rcurl: 0.1 };
  return { ...BASE, ...mix(free, on, hold), hip: [0, -c, -0.12 * tuck], lean: 0.12 + 0.2 * tuck, bend: 0.3 + 0.35 * tuck * hold, head: [-0.2 - 0.15 * tuck, 0, 0],
    lfoot: [0.13, 0.12 + 0.1 * tuck * past, 0.06 + 0.22 * tuck, 0.35 * (1 - past), 0], rfoot: [-0.13, 0.12 + 0.05 * tuck, -0.04 - 0.16 * tuck, 0.35 + 0.4 * tuck, 0] };
}
// The edge of the low wall ahead of someone climbing it, for that pose: ahead, or behind them once they are on it.
export function ledge(col, x, y, h, a) {
  const dx = Math.sin(a), dy = -Math.cos(a), at = d => { const t = col.topAt(x + dx * d, y + dy * d, h + 1.4); return t !== null && t > h - 0.25 ? t : null; };
  let d = at(0) === null ? 0 : -1; if (d < 0) { d = 0; while (d > -0.6 && at(d) !== null) d -= 0.05; const t = at(d + 0.05); return [Math.max(0, t - h), d]; }
  for (; d < 0.9; d += 0.05) { const t = at(d); if (t !== null) return [Math.max(0, t - h), d]; }
  return null;
}

// Stroking a cat with the right hand, from its head along its back, on one knee; the higher it is, the more upright.
// line: three points of its fur, from its head to its hips, in my own space (Cats.stroked in src/cats.js).
const FLOOR_CAT = [[-0.05, 0.27, 0.5], [0, 0.2, 0.6], [0.05, 0.18, 0.72]], STROKE = 1.9;
function petting(t, hip, line) {
  const [a, b, c] = line || FLOOR_CAT, up = ease((b[1] - 0.35) / 0.5), k = ease(t / 0.55), far = Math.hypot(b[0], b[2]);
  const u = (Math.max(0, t - 0.55) % STROKE) / STROKE, down = u < 0.66, v = down ? ease(u / 0.66) : 1 - ease((u - 0.66) / 0.34), lift = down ? 0 : 0.07 * Math.sin((u - 0.66) / 0.34 * Math.PI);
  const p = [0, 1, 2].map(i => { const m = 2 * b[i] - (a[i] + c[i]) / 2; return (1 - v) * (1 - v) * a[i] + 2 * v * (1 - v) * m + v * v * c[i]; }), L = Math.hypot(p[0] + 0.2, p[2]) || 1, fx = (p[0] + 0.2) / L, fz = p[2] / L; // away from my right shoulder
  const kneel = { hip: [0, 0.4 - hip, -0.02], lean: 0.25, bend: 0.66 + 0.4 * (far - 0.6) + 1.7 * Math.max(0, 0.3 - b[1]), twist: 0.22, lfoot: [0.15, 0.1, 0.3, 0, 0.15], rfoot: [-0.13, 0.15, -0.3, 0.75, 0], lknee: [0.3, 0.7, 1], rknee: [-0.25, -0.1, 1], rtoe: -0.6,
    lhand: [0.17, 0.56, 0.3], lpalm: [0, -1, 0.1], lalong: [-0.3, -0.25, 1], lelbow: [0.8, 0.1, -0.6], head: [0.28, 0, 0] };
  const bent = { hip: [0, -0.04, -0.1], lean: 0.14, bend: 0.45 + 1.2 * Math.max(0, far - 0.5) + 0.5 * Math.max(0, 0.9 - b[1]), twist: 0.2, lfoot: [0.13, 0.1, 0.08, 0, 0.1], rfoot: [-0.13, 0.1, -0.1, 0, -0.1], lknee: [0.08, 0.15, 1], rknee: [-0.08, 0.15, 1], rtoe: 0,
    lhand: [0.24, 0.83, 0.12], lpalm: [-1, 0, 0.15], lalong: [0.1, -1, 0.2], lelbow: [0.5, -0.3, -0.8], head: [0.3, 0, 0] };
  const low = { ...BASE, ...mix(kneel, bent, up), rhand: [p[0] - fx * 0.12, p[1] + 0.055 + lift, p[2] - fz * 0.12], rpalm: [0, -1, 0], ralong: [fx, -0.22, fz], relbow: [-0.9, 0.2, -0.4], rcurl: 0.16 };
  return k < 1 ? mix(BASE, low, k) : low;
}

// On a seat `top` metres above the feet: hands on the knees.
function seated(t, hip, top) {
  const y = top + 0.09, b = 0.015 * Math.sin(t * 1.7);
  return { ...BASE, hip: [0, y - hip, -0.05], bend: 0.05 + b, lfoot: [0.12, 0.1, 0.4, 0, 0.1], rfoot: [-0.12, 0.1, 0.38, 0, -0.1], lknee: [0.12, 0.8, 1], rknee: [-0.12, 0.8, 1],
    lhand: [0.14, y + 0.1, 0.27], rhand: [-0.14, y + 0.1, 0.27], lpalm: [0, -1, 0.1], rpalm: [0, -1, 0.1], lalong: [-0.05, -0.2, 1], ralong: [0.05, -0.2, 1], lelbow: [0.6, 0, -0.8], relbow: [-0.6, 0, -0.8] };
}
const ARM = ['hand', 'elbow', 'palm', 'along', 'curl'];

// Every time character A is posed, after their walk (A.update): what they are doing on top of it. emote: 0 for none;
// seat: how high the seat they are on is above their feet, or null; line: the cat being petted (petting above). Poses run into each other, and back into the walk.
let walk = null, last = null;
const putOn = (A, p) => (p.clip ? A.play(p.clip, p.t) : p.seat !== undefined ? A.sit(p.t, p.seat) : p.edge ? climbUp(A, p) : applyPose(A, p));
// The body and legs of the recording, as far on as they are past the edge of the wall: a foot on top of it, then up on both. The
// hands go where this wall's edge is.
function climbUp(A, p) {
  const [up, far] = p.edge; A.scale(0.96 + 0.62 * (1 - clamp01(up / 0.9)) + 0.32 * ease((0.25 - far) / 0.55), up); applyArms(A, p);
}
const FEELS = { Wave: 'smile', Salam: 'smile', Clap: 'smile', Cheer: 'laugh', Dance: 'laugh', 'Pet a cat': 'smile' }; // the face that goes with it (src/faces.js)
export function perform(A, dt, emote = 0, seat = null, line = null) {
  const e = EMOTES[emote - 1]; if (e && FEELS[e.name]) A.face?.feel(FEELS[e.name]);
  const on = !!e || seat !== null, key = on ? `${e ? emote : 0}|${seat}` : '';
  let a = A.act; if (!on && !a) return;
  a ??= A.act = { key: '', t: 0, k: 1, w: 0, from: null, pose: null };
  if (on) {
    if (a.key !== key) { a.from = a.w > 0 ? a.pose : null; a.k = 0; a.t = 0; a.key = key; }
    if (a.from?.clip) a.from.t += dt;
    a.t += dt; a.k = Math.min(1, a.k + dt / SWITCH); a.w = Math.min(1, a.w + dt / SWITCH);
    const hip = A.bones.pelvis.wp.y; let p = e?.clip && seat === null ? { clip: e.clip, t: e.clip === 'dance' ? performance.now() / 1000 : a.t } : e?.pose(a.t, hip, line); // dancing goes by this computer's clock, so that all who dance here do it together
    if (emote === CLIMB && seat === null) p.edge = line || [0, -0.3];
    if (seat !== null && !e) p = { seat, t: a.t };
    else if (seat !== null) { // from a chair: the arms and the head only, as far down as the seat is
      const s = seated(a.t, hip, seat);
      for (const side of e.right ? 'r' : 'lr') { for (const k of ARM) s[side + k] = p[side + k]; const [x, y, z] = p[side + 'hand']; s[side + 'hand'] = [x, y + s.hip[1], z + s.hip[2]]; }
      s.head = p.head; s.bend += p.bend;
      p = s;
    }
    a.pose = p;
    if (a.k >= 1) a.from = null;
  } else { a.key = ''; a.w -= dt / SWITCH; if (a.w <= 0) { A.act = null; return; } }
  if (a.w < 1) walk = snapshot(A, walk || undefined);
  if (a.from) { putOn(A, a.from); last = snapshot(A, last || undefined); }
  putOn(A, a.pose);
  if (a.from) blend(A, last, 1 - ease(a.k));
  if (a.w < 1) blend(A, walk, 1 - ease(a.w));
}
