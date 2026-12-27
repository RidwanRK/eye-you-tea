// The pink circles painted where a mini-game is played: the glass bridge's booth (register there), the penalty spot,
// the cricket nets and the fishing corner (play there). They glow brighter while that game has something going on.
// The minimap draws the same places (src/hud.js, markers).
import * as THREE from 'three';
import { BOOTH } from '../../shared/games/glass.js';
import { SPOT } from './penalties.js';
import { NET_SPOT } from './nets.js';
import { CIRCLE } from './fishing.js';

const PINK = 0xe8467c;
// key, where, and the short name on the minimap
export const SPOTS = [
  { key: 'glass', x: BOOTH.x, y: BOOTH.y, r: BOOTH.r, label: 'Glass bridge' },
  { key: 'penalties', x: SPOT.x, y: SPOT.y, r: 2.5, label: 'Penalties' },
  { key: 'nets', x: NET_SPOT.x, y: NET_SPOT.y, r: NET_SPOT.r, label: 'Nets' },
  { key: 'fishing', ...CIRCLE, label: 'Fishing' }, // h: on the cafeteria's terrace
];

export class Circles {
  constructor(col) {
    this.group = new THREE.Group(); this.t = 0; this.items = [];
    for (const s of SPOTS) {
      const h = Math.max(0, col.floor(s.x, s.y, s.h ?? 0.5)) + 0.05;
      const ring = new THREE.MeshBasicMaterial({ color: PINK, transparent: true, opacity: 0.9, polygonOffset: true, polygonOffsetFactor: -3, depthWrite: false, toneMapped: false });
      const fill = new THREE.MeshBasicMaterial({ color: PINK, transparent: true, opacity: 0.14, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false, toneMapped: false });
      const g = new THREE.Group(); g.position.set(s.x, h, -s.y);
      const r = new THREE.Mesh(new THREE.RingGeometry(s.r - 0.16, s.r, 64).rotateX(-Math.PI / 2), ring);
      const f = new THREE.Mesh(new THREE.CircleGeometry(s.r - 0.16, 48).rotateX(-Math.PI / 2), fill);
      // a second, thin ring that swells out of the circle now and then, so it is seen from across the plaza
      const pulse = new THREE.Mesh(new THREE.RingGeometry(s.r - 0.06, s.r, 64).rotateX(-Math.PI / 2), ring.clone());
      for (const m of [r, f, pulse]) { m.userData.noAO = true; m.renderOrder = 2; g.add(m); }
      this.group.add(g); this.items.push({ s, g, ring, fill, pulse, live: false });
    }
  }
  // live: the keys of the games with something going on (people in line, a match)
  // hidden: the one of the game being played here, if any (its floor is the game's own meanwhile)
  update(dt, live, hidden = null) {
    this.t += dt;
    for (const it of this.items) {
      it.g.visible = it.s.key !== hidden;
      const on = live.has(it.s.key), k = (this.t * (on ? 0.9 : 0.45) + it.s.x * 0.01) % 1;
      it.fill.opacity = on ? 0.2 + 0.08 * Math.sin(this.t * 4) : 0.12;
      it.pulse.scale.setScalar(1 + k * 0.6); it.pulse.material.opacity = (1 - k) * (on ? 0.8 : 0.45);
    }
  }
}
