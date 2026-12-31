import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Face, viseme, speaking } from '../src/faces.js';

// a head with the bones that matter here, each at its place (m) and turned some way of its own
function someone() {
  const at = { head: [0, 0, 0], mjaw: [0, 0.03, 0.017], mbottomlip: [0, 0.019, 0.12], leye: [0.031, 0.096, 0.084], reye: [-0.031, 0.096, 0.084], lmouthcorner: [0.027, 0.024, 0.11], rmouthcorner: [-0.027, 0.024, 0.11], leyeblinktop: [0.033, 0.102, 0.099], reyeblinktop: [-0.033, 0.102, 0.099] };
  const bones = {}, root = new THREE.Group(), turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 0.5, 1.2));
  for (const [k, p] of Object.entries(at)) {
    const b = new THREE.Bone(), up = k === 'head' ? root : bones[k === 'mbottomlip' ? 'mjaw' : 'head'].b; root.add(b); b.position.set(...p); b.quaternion.copy(turn); up.attach(b); root.updateMatrixWorld(true);
    bones[k] = { b, rest: b.quaternion.clone(), restPos: b.position.clone(), restW: turn.clone(), wp: new THREE.Vector3(...p) };
  }
  const A = { bones, leftSign: 1, t: 0, lastSpeed: 0, gaze: null, gazeYaw: 0, gazePitch: 0, posed: {}, pose(k, r) { this.posed[k] = r; } };
  A.face = new Face(A); A.face.nature = 0; A.face.blinkAt = 1e9; A.face.dartAt = 1e9;
  const run = (secs, each) => { for (let i = 0; i < secs * 60; i++) { A.t += 1 / 60; each?.(); A.face.update(false); root.updateMatrixWorld(true); } };
  const moved = k => bones[k].b.getWorldPosition(new THREE.Vector3()).sub(bones[k].wp).multiplyScalar(1000); // mm
  return { A, run, moved };
}

describe('a face', () => {
  it('smiles with both corners of the mouth out and up, and goes back', () => {
    const { A, run, moved } = someone(); run(1, () => A.face.feel('smile'));
    const l = moved('lmouthcorner'), r = moved('rmouthcorner');
    expect(l.x).toBeGreaterThan(2); expect(l.y).toBeGreaterThan(2); expect(r.x).toBeCloseTo(-l.x, 3); expect(r.y).toBeCloseTo(l.y, 3);
    run(2); expect(moved('lmouthcorner').length()).toBeLessThan(0.1);
  });
  it('speaks for as long as the line is, and then shuts its mouth', () => {
    const { A, run } = someone(), jaw = () => A.posed.mjaw[0][1]; A.face.say('salaam, are you all ready'); let most = 0;
    run(1, () => { most = Math.max(most, jaw?.call && A.posed.mjaw ? jaw() : 0); }); expect(most).toBeGreaterThan(0.05); expect(A.face.talking).toBe(true);
    run(speaking('salaam, are you all ready')); expect(A.face.talking).toBe(false); expect(jaw()).toBeLessThan(0.01);
  });
  it('turns its eyes to what it looks at, up to a point', () => {
    const { A, run } = someone(), eye = () => A.posed.leye.map(r => r[1]);
    A.face.at = new THREE.Vector3(0.5, 0.096, 2); run(1); expect(eye()[1]).toBeCloseTo(Math.atan2(0.5, 2 - 0.084), 1); expect(eye()[0]).toBeCloseTo(0, 2);
    A.face.at = new THREE.Vector3(0, -0.5, 2); run(1); expect(eye()[0]).toBeGreaterThan(0.2); // down
    A.face.at = new THREE.Vector3(0, 0, -3); run(1); expect(Math.abs(eye()[1])).toBeLessThan(0.05); // behind them
  });
  it('is at rest when nobody is near enough to see it', () => {
    const { A, run, moved } = someone(); run(1, () => A.face.feel('laugh')); A.face.update(true); A.bones.head.b.updateMatrixWorld(true);
    expect(moved('lmouthcorner').length()).toBeLessThan(1e-3); expect(A.posed.mjaw).toEqual([]);
  });
});
describe('the mouth for a letter', () => {
  it('is shut for m, b and p and between words', () => { for (const c of 'mbpMBP ,.!') expect(viseme(c)[0]).toBe(null); });
  it('moves for Bangla too', () => { expect([...'কেমন আছো'].filter(c => viseme(c)[0]).length).toBeGreaterThan(5); });
});
