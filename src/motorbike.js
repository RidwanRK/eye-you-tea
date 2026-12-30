// The motorbike everyone rides: a small road bike made in code, red tank and black seat. How it moves is in sim.js.
// It has what the bicycle (bike.js) offers the rider (character.js ride) and the other players (others.js): the seat,
// the grips, a place for each foot (the pegs; the cranks stay still), roll() and sync(). One material, every vertex
// carrying its own finish, as for the bicycle: 6 meshes (body, two wheels, bars, side stand, the front wheel's upright).
// Bike space: origin on the ground between the wheels, +x = left, +z = forward.
import * as THREE from 'three';
import { Bike, V, tube, boxAt, curve, ring, flat } from './bike.js';
import { Wheel, bumpAt } from './bumps.js';
import { PARK_LEAN } from '../shared/sim.js';

const RW = 0.31; // wheel radius
const REAR = V(0, RW, -0.6), FRONT = V(0, RW, 0.72);
const HEAD0 = V(0, 0.7, 0.5), HEAD1 = V(0, 0.98, 0.4);
const GRIP_IN = V(0.22, 1.04, 0.36), GRIP_OUT = V(0.34, 1.035, 0.33);
const PEG = V(0.17, 0.37, -0.14), PEG2 = V(0.19, 0.45, -0.46); // the rider's foot pegs, and the passenger's

const blob = (sx, sy, sz, p, n = 16) => flat(new THREE.SphereGeometry(1, n, Math.round(n * 0.6)).scale(sx, sy, sz).translate(p.x, p.y, p.z));
const disc = (r, h, p, n = 20) => flat(new THREE.CylinderGeometry(r, r, h, n).rotateZ(Math.PI / 2).translate(p.x, p.y, p.z));

export class Motorbike extends Bike {
  build() {
    this.seat = V(0, 0.93, -0.3); // where the rider's hips go
    this.seat2 = V(0, 0.99, -0.64); // and the passenger's
    this.crank = 0; this.pedalling = 0; this.throttle = 0; // the rider's legs read the crank: it never turns
    const G = this.group;

    // ---- body: tank, seat, tail, engine, frame, exhaust, rear mudguard, number plate
    const body = [blob(0.17, 0.12, 0.27, V(0, 0.9, 0.17)), blob(0.12, 0.07, 0.2, V(0, 0.86, -0.6)).translate(0, 0, 0), boxAt(0.2, 0.08, 0.24, V(0, 0.76, -0.04))];
    body.push(ring(RW + 0.06, 0.03, 1.9, 0.6).scale(1.6, 1, 1).translate(REAR.x, REAR.y, -REAR.z).rotateY(Math.PI)); // rear mudguard
    for (const s of [1, -1]) body.push(boxAt(0.02, 0.16, 0.42, V(s * 0.13, 0.72, -0.18))); // side panels
    const seat = [blob(0.15, 0.055, 0.32, V(0, 0.86, -0.28))];
    const engine = [boxAt(0.26, 0.26, 0.34, V(0, 0.47, 0.04)), disc(0.11, 0.3, V(0, 0.4, -0.06))];
    for (let i = 0; i < 4; i++) engine.push(boxAt(0.3, 0.012, 0.2, V(0, 0.6 + i * 0.03, 0.12 - i * 0.01))); // cylinder fins
    const black = [tube(HEAD0, V(0, 0.62, 0.12), 0.03), tube(HEAD1, V(0, 0.82, -0.2), 0.025), tube(V(0, 0.36, -0.12), V(0, 0.8, -0.42), 0.022)];
    for (const s of [1, -1]) {
      black.push(tube(V(s * 0.09, 0.42, -0.12), V(s * 0.08, REAR.y, REAR.z), 0.022)); // swing arm
      black.push(tube(V(s * 0.08, REAR.y, REAR.z), V(s * 0.1, 0.8, -0.44), 0.02)); // shock absorber
      black.push(tube(PEG.clone().setX(s * 0.1), PEG.clone().setX(s * PEG.x), 0.016, 0.016, 8)); // foot pegs
      black.push(tube(PEG2.clone().setX(s * 0.085), PEG2.clone().setX(s * PEG2.x), 0.014, 0.014, 8));
    }
    const chrome = [tube(V(-0.1, 0.36, 0.14), V(-0.14, 0.34, -0.3), 0.024), tube(V(-0.14, 0.34, -0.3), V(-0.15, 0.42, -0.76), 0.04, 0.045, 14)]; // exhaust
    chrome.push(tube(V(-0.15, 0.42, -0.79), V(-0.15, 0.425, -0.81), 0.03, 0.03, 12));
    for (const s of [1, -1]) chrome.push(tube(V(s * 0.13, 0.55, -0.02), V(s * 0.14, 0.45, -0.02), 0.015));
    const red = [boxAt(0.1, 0.04, 0.02, V(0, 0.82, -0.81))];
    const amber = [blob(0.022, 0.018, 0.02, V(0.1, 0.83, -0.78), 8), blob(0.022, 0.018, 0.02, V(-0.1, 0.83, -0.78), 8)];
    const plate = [boxAt(0.17, 0.11, 0.008, V(0, 0.7, -0.84))];
    this.add(G, { body, seat, engine, black, chrome, red, amber, lens: plate });

    // ---- wheels: fat tyre, cast rim with five spokes, brake disc
    const wheel = front => {
      const g = new THREE.Group(), rim = [ring(RW - 0.075, 0.014), disc(0.05, 0.16, V(0, 0, 0), 14)], chrome = [];
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; rim.push(tube(V(0, 0, 0), V(0, Math.sin(a) * (RW - 0.08), Math.cos(a) * (RW - 0.08)), 0.014, 0.01, 6)); }
      chrome.push(flat(new THREE.TorusGeometry(front ? 0.15 : 0.12, 0.03, 4, 28).scale(1, 1, 0.2).rotateY(Math.PI / 2).translate(0.06, 0, 0)));
      this.add(g, { rubber: [ring(RW - 0.045, 0.045)], black: rim, chrome });
      return g;
    };
    this.rear = wheel(false); this.rear.position.copy(REAR); G.add(this.rear);

    // ---- what turns with the handlebars, built in bike space around the steering axis
    this.pivot = new THREE.Group(); this.pivot.position.copy(HEAD0);
    this.pivot.rotation.x = -Math.atan2(HEAD0.z - HEAD1.z, HEAD1.y - HEAD0.y); this.pivot.updateMatrix(); G.add(this.pivot);
    this.bars = new THREE.Group(); this.pivot.add(this.bars);
    this.toBars = this.pivot.matrix.clone().invert();
    const flip = p => V(-p.x, p.y, p.z);
    const bar = curve([flip(GRIP_OUT), flip(GRIP_IN), V(-0.1, 1.02, 0.38), V(0, 1.01, 0.39), V(0.1, 1.02, 0.38), GRIP_IN, GRIP_OUT], 0.012, 40);
    const forks = [], rub = [], blk = [tube(V(0, 1.0, 0.39), HEAD1, 0.03)], lens = [blob(0.075, 0.075, 0.03, V(0, 0.92, 0.62))];
    blk.push(blob(0.095, 0.095, 0.07, V(0, 0.92, 0.57))); // headlight shell
    const mud = [ring(RW + 0.04, 0.025, 1.6, 0.95).scale(1.5, 1, 1).translate(0, FRONT.y, FRONT.z)];
    for (const s of [1, -1]) {
      const m = q => V(q.x * s, q.y, q.z);
      forks.push(tube(V(s * 0.09, 1.0, 0.4), V(s * 0.09, FRONT.y + 0.05, FRONT.z - 0.02), 0.022));
      blk.push(tube(V(s * 0.09, 0.7, 0.53), V(s * 0.09, FRONT.y + 0.03, FRONT.z - 0.01), 0.03)); // fork legs
      rub.push(tube(m(GRIP_IN), m(GRIP_OUT), 0.018, 0.018, 14));
      blk.push(tube(V(s * 0.2, 1.04, 0.37), V(s * 0.26, 1.2, 0.34), 0.006), blob(0.05, 0.035, 0.01, V(s * 0.27, 1.22, 0.34), 10)); // mirrors
      mud.push(blob(0.02, 0.016, 0.02, V(s * 0.12, 0.93, 0.55), 8)); // indicators
    }
    this.add(this.bars, { chrome: [bar, ...forks], black: blk, rubber: rub, body: [mud[0]], amber: mud.slice(1), lens }, this.toBars);
    this.front = wheel(true); this.front.position.copy(FRONT).applyMatrix4(this.toBars);
    const upright = new THREE.Group(); upright.position.copy(this.front.position); upright.rotation.x = -this.pivot.rotation.x;
    this.front.position.set(0, 0, 0); upright.add(this.front); this.bars.add(upright);

    // ---- side stand on the left; its foot meets the ground at the parked lean
    this.stand = new THREE.Group(); this.stand.position.set(0.1, 0.33, -0.08); G.add(this.stand);
    const foot = V(0.2, 0.3 * Math.tan(PARK_LEAN) - 0.33 + 0.008, 0);
    this.add(this.stand, { black: [tube(V(0, 0, 0), foot, 0.012), boxAt(0.05, 0.01, 0.04, foot)] });
    this.cranks = new THREE.Group(); this.pedals = []; // nothing to turn
  }

  // Where a wheel meets the road, z ahead of the middle, on the map.
  under(z) { return [this.x + Math.sin(this.heading) * z, this.y - Math.cos(this.heading) * z]; }
  // hit: how hard the last speed bump was, 0 .. 1, until someone has heard it (player.js)
  roll(dt) {
    this.spin += (this.v * dt) / RW;
    for (const [k, z] of [['back', REAR.z], ['fore', FRONT.z]]) { const w = (this[k] ??= new Wheel()), [x, y] = this.under(z); this.hit = Math.max(this.hit || 0, w.roll(x, y, dt)); }
  }
  sync() {
    // the wheels lifted by speed bumps
    const r = this.ridden ? this.back?.y ?? 0 : bumpAt(...this.under(REAR.z)), f = this.ridden ? this.fore?.y ?? 0 : bumpAt(...this.under(FRONT.z)), base = FRONT.z - REAR.z;
    this.lift = r + ((f - r) * -REAR.z) / base;
    this.group.position.set(this.x, this.h + this.lift - (this.sag || 0), -this.y);
    this.group.rotation.set(this.pitch + Math.atan2(r - f, base), this.heading, this.lean);
    this.bars.rotation.y = this.steer;
    this.front.rotation.x = this.rear.rotation.x = this.spin;
    const up = this.fold ?? (this.ridden ? 1 : 0); this.stand.rotation.set(1.45 * up, 0, -0.4 * up); // folded up while riding; fold: how far, as someone gets on or off (src/mount.js)
  }
  // Where a foot goes, in bike space (sign +1 = left): on its peg.
  pedal(sign, out) { return out.set(sign * PEG.x, PEG.y + 0.02, PEG.z); }
  // The same for a passenger, and where their hands go: the rider's waist.
  peg2(sign, out) { return out.set(sign * PEG2.x, PEG2.y + 0.02, PEG2.z); }
  waist(sign, out) { return out.set(sign * 0.18, 1.08, -0.27); }
  // Middle of a grip, and the way a hand on it points: `along` the fingers, `palm` into the bar.
  grip(sign, at, along, palm) {
    const m = new THREE.Matrix4().makeRotationY(this.steer).premultiply(this.pivot.matrix).multiply(this.toBars);
    const a = V(GRIP_IN.x * sign, GRIP_IN.y, GRIP_IN.z).applyMatrix4(m), b = V(GRIP_OUT.x * sign, GRIP_OUT.y, GRIP_OUT.z).applyMatrix4(m);
    at.lerpVectors(a, b, 0.55);
    const axis = b.sub(a).normalize().multiplyScalar(sign);
    const fwd = V(0, 0, 1).addScaledVector(axis, -axis.z).normalize(), down = new THREE.Vector3().crossVectors(axis, fwd);
    if (down.y > 0) down.negate();
    along.copy(fwd).multiplyScalar(Math.cos(0.5)).addScaledVector(down, Math.sin(0.5));
    palm.copy(down).multiplyScalar(Math.cos(0.5)).addScaledVector(fwd, -Math.sin(0.5));
  }
}
