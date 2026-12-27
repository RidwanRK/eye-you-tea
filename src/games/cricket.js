// The ball in the cricket nets (src/games/nets.js), and what a shot is worth: no drawing here, so it can be tested
// (tests/cricket.test.js). Everything is in the net's own frame: x across (+ the off side), y up, z along (+ towards the
// batter), metres and seconds.
//
// Runs come only from what can be seen, as in indoor cricket: there are no imagined fielders and no imagined ground.
//   over the top of the nets, any side: 6 · out of the open end, past the bowler: 4 · a side net: 2 well forward (past the second post), else 1
//   bowled, played on, or caught by the bowler, who has to get there: out · anything else: no run
import * as THREE from 'three';

export const G = 9.81, R = 0.036;
export const CAGE = { half: 1.95, end: 7.7, H: 3.1 }; // the net: half its width, half its length, its height (src/sports.js)
const STRIP = { half: 0.95, z0: -7.9, z1: 5.5, y: 0.05 }; // the cement strip lies a little above the grass
const DRAG = 0.0066;  // 0.5 x air density x drag coefficient (about 0.43) x area / mass (0.16 kg), per metre
const LIFT = 0.00045; // sideways push of a spinning ball, per rad/s and m/s
const FRICTION = 0.32, ROLL = { strip: 1.6, grass: 4.2 }; // m/s2 lost while rolling

/** A ball: p, v, and `w` its spin (rad/s) once hit; `drift` its swing in the air (m/s2, until it pitches) and `seam` its
 * sideways step on pitching (m/s). `out`: it has left the net. */
export const newBall = () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), w: new THREE.Vector3(), drift: 0, seam: 0, bounced: false, out: false });
export const copyBall = b => ({ ...b, p: b.p.clone(), v: b.v.clone(), w: b.w.clone() });
export const onStrip = p => Math.abs(p.x) < STRIP.half && p.z > STRIP.z0 && p.z < STRIP.z1;
export const floorAt = p => (onStrip(p) ? STRIP.y : 0);

const _c = new THREE.Vector3();
/** One short step: gravity, drag, swing or spin; off the ground, or rolling on it. Returns how hard it landed (m/s), or 0. */
export function fly(b, h) {
  const { p, v } = b, s = v.length(), k = DRAG * s;
  _c.crossVectors(b.w, v).multiplyScalar(LIFT);
  v.x += (-k * v.x + _c.x + (b.bounced ? 0 : b.drift)) * h; v.y += (-k * v.y + _c.y - G) * h; v.z += (-k * v.z + _c.z) * h;
  p.addScaledVector(v, h);
  const y = floorAt(p) + R; if (p.y >= y || v.y >= 0) return 0;
  p.y = y; const hard = -v.y, flat = Math.hypot(v.x, v.z);
  if (hard < 0.35) { // rolling
    v.y = 0; const lost = (onStrip(p) ? ROLL.strip : ROLL.grass) * h, m = flat > lost ? 1 - lost / flat : 0; v.x *= m; v.z *= m; b.w.multiplyScalar(0.98); return 0;
  }
  const e = onStrip(p) ? Math.max(0.42, 0.62 - 0.012 * hard) : 0.4; // cement is livelier than grass, and a hard fall is deadened more
  const lost = Math.min(FRICTION * (1 + e) * hard, flat * 2 / 7), m = flat > 1e-6 ? 1 - lost / flat : 1; // it skids until it rolls
  v.y = e * hard; v.x *= m; v.z *= m; b.w.multiplyScalar(0.4);
  if (!b.bounced) { b.bounced = true; v.x += b.seam; }
  return hard;
}

/** The nets give, take the pace off the ball and let it drop. Returns the side it is in, 'left', 'right' or 'end', or ''. */
export function netting(b, h) {
  const { p, v } = b; if (b.out) return '';
  const side = Math.abs(p.x) - (CAGE.half - R), end = p.z - (CAGE.end - R);
  if (p.y > CAGE.H && (side > 0 || end > 0) || p.z < -CAGE.end && v.z < 0) { b.out = true; return ''; } // over the top, or out of the open end
  const give = (axis, sign, depth) => { // a soft spring, with much lost in it
    v[axis] += (-260 * depth * sign - 15 * v[axis]) * h;
    for (const o of ['x', 'y', 'z']) if (o !== axis) v[o] *= 1 - Math.min(1, 9 * h);
    if (depth > 0.6) p[axis] -= (depth - 0.6) * sign;
  };
  if (side > 0) give('x', Math.sign(p.x), side);
  if (end > 0) give('z', 1, end);
  return end > 0 ? 'end' : side > 0 ? (p.x < 0 ? 'left' : 'right') : '';
}

/** What it is worth, once it leaves the net (b.out) or touches one of them (net): { runs, how }, or null while nothing is settled. */
export function worth(b, net) {
  const { p } = b;
  if (b.out) return p.y > CAGE.H ? { runs: 6, how: 'Over the nets' } : { runs: 4, how: 'Past the bowler' };
  if (net === 'end') return { runs: 0, how: 'Behind the wicket' };
  if (net) return p.z < 1.54 ? { runs: 2, how: 'Side net, well forward' } : p.z < 5.6 ? { runs: 1, how: 'Side net' } : { runs: 0, how: 'Behind the wicket' };
  return null;
}
/** How far from the batter it comes down (m). */
export function carry(ball, from) {
  const b = copyBall(ball); b.out = true;
  for (let t = 0; t < 9; t += 1 / 120) if (fly(b, 1 / 120)) break;
  return Math.hypot(b.p.x - from.x, b.p.z - from.z);
}

// ---------------------------------------------------------------- bat on ball
export const SWEET = 0.55; // metres from between the hands to the middle of the bat
const smooth = x => x * x * (3 - 2 * x);
/** The blow. n: the blade's face, e: across it; at: where on the blade { along, across } (m); vb: the bat's speed there.
 * How much of the closing speed comes back is greatest in the middle and nothing near the toe, the splice and the edges,
 * where the bat gives; an edge also turns the ball aside. Changes b.v and b.w, and returns { sweet, edge }, both 0..1. */
export function strike(b, { n, e, along, across, vb }) {
  const off = (along - SWEET) / 0.17, sweet = Math.exp(-off * off) * Math.exp(-((across / 0.04) ** 2) / 2);
  const edge = smooth(Math.max(0, Math.min(1, (Math.abs(across) - 0.034) / 0.03)));
  const face = n.clone().multiplyScalar(Math.sign(n.dot(b.v.clone().sub(vb))) * -1 || 1).addScaledVector(e, Math.sign(across) * edge * 1.5).normalize();
  const rel = b.v.clone().sub(vb), vn = rel.dot(face); if (vn >= 0) return null;
  const back = -0.18 + 0.42 * sweet - 0.1 * edge; // of the closing speed (the bat is held, and is only seven times the ball's weight)
  const slide = rel.clone().addScaledVector(face, -vn);
  b.w.crossVectors(face, slide).multiplyScalar(0.45 / R * 0.4); // rubbed by the face, it spins
  b.v.copy(vb).addScaledVector(face, -back * vn).addScaledVector(slide, 0.72);
  b.bounced = true; // no more swing or seam
  return { sweet, edge };
}

// ---------------------------------------------------------------- the bowler in the field
const REACH = { react: 0.24, run: 4.4, arm: 0.72, up: 2.25, hold: 19, stop: 13, body: 0.18 }; // s, m/s, m, m, the fastest ball caught or stopped (m/s), and how close one faster still has to come to be taken (m)
/** Can the bowler, at (x, z), get to this ball? The first moment they can: { t, p, kind: 1 caught, 0 fielded }; or, when a
 * fast one comes straight at them, { t, p, kind: -1 }: they get out of its way. Or null. */
export function fielding(ball, x, z) {
  const b = copyBall(ball), h = 1 / 240; let fell = false, dodge = null;
  for (let t = 0; t < 3.2; t += h) {
    if (fly(b, h)) fell = true;
    if (netting(b, h) || b.out && (b.p.y > CAGE.H || Math.abs(b.p.x) > CAGE.half || b.p.z < -10.5)) break; // a net has it, or it has gone
    const d = Math.hypot(b.p.x - x, b.p.z - z), s = b.v.length();
    if (!dodge && d < 0.6 && b.p.y < 2) dodge = { t, p: b.p.clone(), kind: -1 };
    if (t < REACH.react || b.p.y > REACH.up || b.p.z > 3.5 || s > (fell ? REACH.stop : REACH.hold) && d > REACH.body) continue;
    if (!fell && b.p.y < 0.2) continue; // too low to get the hands under
    if (d <= REACH.arm + REACH.run * (t - REACH.react)) return { t, p: b.p.clone(), kind: fell ? 0 : 1 };
  }
  return dodge;
}

// ---------------------------------------------------------------- the bowling
const pick = (r, list) => { let a = 0; for (const it of list) if ((a += it.share) > r) return it; return list[list.length - 1]; };
/** What the bowler has: how often, how fast (m/s), where it pitches (z), how much it swings, and how it moves off the pitch. */
export const BALLS = [
  { key: 'length', name: '', share: 0.4, speed: [24, 29], z: [0.6, 3.2], swing: 0.6, seam: 0.45 },
  { key: 'yorker', name: 'Yorker', share: 0.1, speed: [25, 29], z: [4.2, 4.8], swing: 0.5, seam: 0 },
  { key: 'short', name: 'Short ball', share: 0.2, speed: [25, 30], z: [-2.8, -1], swing: 0.2, seam: 0.35 },
  { key: 'slower', name: 'Slower ball', share: 0.12, speed: [17, 19.5], z: [1.2, 3], swing: 0.2, seam: 0.2 },
  { key: 'off', name: 'Off break', share: 0.1, speed: [16, 18.5], z: [1.6, 3.2], swing: 0, seam: 0.2, turn: -1.4 },
  { key: 'leg', name: 'Leg break', share: 0.08, speed: [16, 18.5], z: [1.6, 3.2], swing: 0, seam: 0.2, turn: 1.4 },
];
/** A ball of one of these kinds, from the hand at `from`. rnd: 0..1, as Math.random. */
export function bowl(from, rnd = Math.random, kind = null) {
  const between = (a, b) => a + rnd() * (b - a), about = () => (rnd() + rnd() + rnd() - 1.5) * 2; // about N(0, 1)
  const k = kind ? BALLS.find(it => it.key === kind) : pick(rnd(), BALLS), b = newBall(), speed = between(...k.speed), turn = k.turn || 0;
  b.p.copy(from); b.drift = about() * k.swing; b.seam = turn + about() * k.seam;
  const target = new THREE.Vector3(between(-0.12, 0.3) - turn * 0.2, 0, between(...k.z)); target.y = floorAt(target) + R;
  const aim = target.clone();
  for (let i = 0; i < 4; i++) { // aimed so that it pitches there, drag and swing included
    const d = Math.hypot(aim.x - from.x, aim.z - from.z), T = d / speed;
    b.v.set((aim.x - from.x) / T, (aim.y - from.y + 0.5 * G * T * T) / T, (aim.z - from.z) / T);
    const c = copyBall(b); for (let t = 0; t < 2 && !fly(c, 1 / 480); t += 1 / 480);
    aim.x += target.x - c.p.x; aim.z += target.z - c.p.z;
  }
  return { ball: b, name: k.name, speed: b.v.length() };
}
/** Where it will be when it gets to z (nobody batting): { t, x, y }, or null. */
export function foresee(ball, z) {
  const b = copyBall(ball), h = 1 / 960;
  for (let t = 0; t < 2.5; t += h) { fly(b, h); if (b.p.z >= z) return { t, x: b.p.x, y: b.p.y }; }
  return null;
}
