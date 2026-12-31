// What a face does, on the bones the avatars have in it: blinking, eyes that dart about and settle on people, a mouth that
// speaks what its owner wrote in the chat, and how they feel. Each computer works it out by itself; nothing is sent.
import * as THREE from 'three';
import { clamp, lerp } from './util.js';

const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);

// How far each part of the face goes, in mm: [outwards, up, forwards], on both sides alike (those that start with m: in the middle).
// jaw: how far it opens (radians); lids: how far they close, 1: shut, below 0: wide open
const SHAPES = {
  smile: { mouthcorner: [3.2, 3.4, -2.6], caninus: [1.2, 1.8, 0], cheek: [0.8, 2.6, 1.2], upperlip: [0.8, 0.5, -0.6], mouthbottom: [1, 0.5, -0.8], lids: 0.12 },
  laugh: { mouthcorner: [4.4, 4.6, -3.4], caninus: [1.6, 3, 0.2], cheek: [1.2, 4, 1.8], upperlip: [1, 1.8, -0.8], mupperlip: [0, 1.4, -0.6], mouthbottom: [1.4, 0, -1], outereyebrow: [0, 1, 0], jaw: 0.1, lids: 0.25 },
  pain: { innereyebrow: [-1.6, -2.6, 0.4], mmiddleeyebrow: [0, -2, 0.4], outereyebrow: [0, -1.2, 0], mouthcorner: [2.6, 0.4, -1.4], caninus: [0.6, 2, 0], cheek: [0, 2.4, 0.8], upperlip: [0.6, 1.4, 0], mouthbottom: [1, -1, 0], jaw: 0.05, lids: 0.6 },
  effort: { innereyebrow: [-1.4, -2.2, 0.4], mmiddleeyebrow: [0, -1.8, 0.4], outereyebrow: [0, -0.6, 0], mouthcorner: [1.4, -0.4, -0.8], upperlip: [0.2, 0.6, 0], jaw: 0.02, lids: 0.2 },
  shock: { innereyebrow: [0, 3.6, 0], mmiddleeyebrow: [0, 3, 0], outereyebrow: [0, 3, 0], mouthcorner: [-1, -0.8, 0], jaw: 0.17, lids: -0.22 },
  sad: { innereyebrow: [-0.8, 2.6, 0], mmiddleeyebrow: [0, 1.6, 0], outereyebrow: [0, -1.4, 0], mouthcorner: [0.4, -2.4, -0.4], mbottomlip: [0, 0.8, 0.8], lids: 0.18 },
  out: { mouthcorner: [-0.4, -0.8, 0], jaw: 0.055, lids: 1 },
  puffed: { upperlip: [0, 0.5, 0], mouthcorner: [-0.6, 0, 0.3], jaw: 0.055 },
  // the mouth in speaking
  open: { mouthcorner: [-0.6, -0.4, 0], upperlip: [0, 0.6, 0], jaw: 0.13 },
  wide: { mouthcorner: [1.8, 0.5, -1], upperlip: [0.4, 0.6, 0], mouthbottom: [0.6, 0, 0], jaw: 0.05 },
  round: { mouthcorner: [-4, 0, 2], upperlip: [-1.4, 0.4, 1.8], mupperlip: [0, 0.4, 2], mouthbottom: [-1.4, 0, 1.8], mbottomlip: [0, 0, 2], jaw: 0.06 },
  brows: { innereyebrow: [0, 1.8, 0], mmiddleeyebrow: [0, 1.4, 0], outereyebrow: [0, 1.6, 0] },
};
const MOODS = ['smile', 'laugh', 'pain', 'effort', 'shock', 'sad', 'out', 'puffed'], MOUTH = ['open', 'wide', 'round'];
const RATE = 13; // letters a second

/** The mouth for a letter: a shape of SHAPES and how much of it. Letters of other alphabets than ours take turns. */
export function viseme(c) {
  c = c.toLowerCase();
  if (!/\p{L}|\p{M}|\p{N}/u.test(c) || 'mbp'.includes(c)) return [null, 0]; // a pause, or lips together
  if ('a'.includes(c)) return ['open', 1];
  if ('ouwq'.includes(c)) return ['round', 0.9];
  if ('eiy'.includes(c)) return ['wide', 0.9];
  if (c < '\u0100') return ['wide', 0.35];
  return [['open', 0.8], ['wide', 0.6], ['round', 0.6], ['open', 0.35]][c.codePointAt(0) % 4];
}
/** How long (s) someone takes to say a line of chat. */
export const speaking = text => Math.min(6, [...text].length / RATE);

export class Face {
  constructor(A) {
    this.A = A; const head = A.bones.head, eye = A.bones.leye, unit = eye.wp.distanceTo(head.wp) / eye.restPos.length(); // m to a unit of the bones
    // each shape as [[number of the part, which way in its parent's own space]]
    this.parts = []; const nos = new Map(), no = k => { if (!nos.has(k)) { const B = A.bones[k]; nos.set(k, this.parts.length); this.parts.push({ b: B.b, rest: B.restPos, to: new THREE.Vector3() }); } return nos.get(k); };
    const over = B => Object.values(A.bones).find(o => o.b === B.b.parent).restW.clone().invert();
    this.shapes = Object.fromEntries(Object.entries(SHAPES).map(([name, s]) => {
      const list = [];
      for (const [k, v] of Object.entries(s)) if (Array.isArray(v)) for (const [n, sign] of A.bones[k] ? [[k, 1]] : [['l' + k, A.leftSign], ['r' + k, -A.leftSign]]) {
        const B = A.bones[n]; if (B) list.push([no(n), new THREE.Vector3(v[0] * sign, v[1], v[2]).multiplyScalar(0.001 / unit).applyQuaternion(over(B))]);
      }
      return [name, { list, jaw: s.jaw || 0, lids: s.lids || 0, w: 0 }];
    }));
    this.lids = ['l', 'r'].flatMap(k => [['top', -0.72], ['bottom', 0.2]].map(([e, a]) => { const B = A.bones[`${k}eyeblink${e}`]; return B && { b: B.b, at: B.restPos, q: B.rest, eye: A.bones[k + 'eye'].restPos, shut: a, top: e === 'top' }; })).filter(Boolean);
    this.mid = eye.restPos.clone().add(A.bones.reye.restPos).multiplyScalar(0.5); // between the eyes
    this.nature = 0.1 + Math.random() * 0.22; // how much of a smile they go about with
    this.blinkAt = Math.random() * 4; this.shut = 0; this.last = 0; this.moved = false;
    this.dart = [0, 0]; this.dartAt = 0; this.eye = [0, 0];
    this.clear();
  }
  /** Someone else wears this body now, or they are somewhere new. */
  clear() { this.mood = null; this.until = -1; this.text = ''; this.said = 0; this.at = null; for (const s of Object.values(this.shapes)) s.w = 0; }
  /** To be said for as long as it lasts (every frame, say): how they feel, one of MOODS. */
  feel(mood, secs = 0.25) { this.mood = mood; this.until = this.A.t + secs; }
  say(text) { this.text = text.slice(0, 6 * RATE); this.said = this.A.t; }
  get talking() { return !!this.text; }

  // Every frame. far: too far away for more than a blink to be seen
  update(far) {
    const A = this.A, t = A.t, dt = clamp(t - this.last, 0, 0.1), S = this.shapes; this.last = t;
    if (t > this.blinkAt + 0.22) this.blinkAt = t + (Math.random() < 0.15 ? 0.12 : 1.5 + Math.random() * 4.5);
    const blink = clamp(1 - Math.abs(t - this.blinkAt - 0.09) / 0.08, 0, 1);
    if (far) {
      if (this.moved) { this.moved = false; for (const p of this.parts) p.b.position.copy(p.rest); for (const k of ['mjaw', 'leye', 'reye']) A.pose(k, []); }
      this.close(this.mood === 'out' && t < this.until ? 1 : blink, 0); return;
    }
    this.moved = true;
    // how they feel, and what they say
    const mood = t < this.until ? this.mood : A.lastSpeed > 4.5 ? 'puffed' : null, go = (k, to, rate) => { S[k].w = lerp(S[k].w, to, 1 - Math.exp(-dt * rate)); };
    const breath = mood === 'puffed' ? 0.7 + 0.5 * Math.sin(t * 9) : 1;
    for (const k of MOODS) go(k, k === mood ? breath : k === 'smile' && !mood ? this.nature * (this.at ? 2.2 : 0.8 + 0.4 * Math.sin(t * 0.23)) : 0, k === 'shock' || k === 'pain' ? 22 : 7);
    let mouth = null, much = 0;
    if (this.text) {
      const i = Math.floor((t - this.said) * RATE), all = [...this.text]; if (i >= all.length) this.text = ''; else [mouth, much] = viseme(all[i]);
    }
    for (const k of MOUTH) go(k, k === mouth ? much : 0, 20);
    go('brows', this.text ? Math.max(0, Math.sin(t * 2.1) * Math.sin(t * 3.7)) : Math.max(0, Math.sin(t * 0.61) * Math.sin(t * 0.37) - 0.75) * 2, 8);

    let jaw = 0, lids = 0; for (const p of this.parts) p.to.set(0, 0, 0);
    for (const s of Object.values(S)) if (s.w > 0.004) { jaw += s.jaw * s.w; lids += s.lids * s.w; for (const [i, v] of s.list) this.parts[i].to.addScaledVector(v, s.w); }
    for (const p of this.parts) p.b.position.copy(p.rest).add(p.to);
    A.pose('mjaw', [[AX, Math.min(jaw, 0.22)]]); // src/carry.js opens it to eat, after this
    this.look(dt, t);
    this.close(Math.max(blink, Math.min(lids, 1)), this.eye[1]);
  }
  // The eyes: on whoever they look at (at: a place in the world), else ahead of the head as it turns, and never quite still
  look(dt, t) {
    const A = this.A; if (t > this.dartAt) { const w = this.at ? 0.035 : 0.13; this.dartAt = t + 0.35 + Math.random() * (this.at ? 1.2 : 2.6); this.dart = [(Math.random() * 2 - 1) * w, (Math.random() * 2 - 1) * w * 0.4]; }
    let yaw = 0, pitch = 0; const g = A.gaze;
    if (this.at) {
      const H = A.bones.head; _v.copy(this.at); H.b.worldToLocal(_v).sub(this.mid).applyQuaternion(H.restW); // as if the head were at rest
      yaw = Math.atan2(_v.x, _v.z); pitch = Math.atan2(-_v.y, Math.hypot(_v.x, _v.z)); if (Math.abs(yaw) > 0.9) yaw = pitch = 0;
    } else if (g && Math.abs(g[0]) < 2) { yaw = (clamp(g[0], -1.15, 1.15) - A.gazeYaw) * 0.8; pitch = (clamp(g[1], -0.45, 0.5) - A.gazePitch) * 0.8; }
    const k = 1 - Math.exp(-dt * 28), e = this.eye; e[0] = lerp(e[0], clamp(yaw + this.dart[0], -0.45, 0.45), k); e[1] = lerp(e[1], clamp(pitch + this.dart[1], -0.25, 0.3), k);
    for (const s of ['leye', 'reye']) A.pose(s, [[AX, e[1]], [AY, e[0]]]);
  }
  // The lids turn round the middle of the eye; z is the head's own axis from ear to ear. The upper ones go with an eye that looks up or down.
  close(k, pitch) {
    if (!k && !this.shut && !pitch) return; this.shut = k || pitch ? 1 : 0;
    for (const l of this.lids) { _q.setFromAxisAngle(AZ, -l.shut * k + (l.top ? pitch * 0.55 * (1 - Math.max(0, k)) : 0)); l.b.quaternion.copy(l.q).premultiply(_q); l.b.position.copy(l.at).sub(l.eye).applyQuaternion(_q).add(l.eye); }
  }
}
const _v = new THREE.Vector3(), _q = new THREE.Quaternion();
