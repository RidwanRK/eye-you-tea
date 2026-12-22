// Ultra only: short grass tufts on the lawns within ~45 m of the player, recycled as they walk.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { textures } from './materials.js';

const CELL = 1.7, R = 26; // grid of (2R+1)^2 tufts
export class GrassField {
  constructor(isLawn, heightAt = () => 0) {
    this.isLawn = isLawn; this.heightAt = heightAt;
    const a = new THREE.PlaneGeometry(0.9, 0.38); a.translate(0, 0.19, 0);
    // each card twice, back to back, so both sides are lit from above (no dark backs)
    const parts = [];
    for (const r of [0, Math.PI / 3, (2 * Math.PI) / 3]) for (const f of [0, Math.PI]) parts.push(a.clone().rotateY(r + f));
    const g = mergeGeometries(parts);
    const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
    this.mat = new THREE.MeshStandardMaterial({ map: textures.tuft, alphaTest: 0.5, side: THREE.FrontSide, roughness: 0.9, color: 0xb8c79a });
    this.N = (2 * R + 1) ** 2;
    this.mesh = new THREE.InstancedMesh(g, this.mat, this.N);
    this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.userData.noAO = true;
    this.ci = null; this.cj = null; this.m = new THREE.Matrix4();
  }
  update(x, y) {
    const ci = Math.round(x / CELL), cj = Math.round(y / CELL);
    if (ci === this.ci && cj === this.cj) return;
    this.ci = ci; this.cj = cj;
    let k = 0;
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
      const gi = ci + i, gj = cj + j;
      const h = Math.sin(gi * 12.9898 + gj * 78.233) * 43758.5453, f = h - Math.floor(h), f2 = (f * 7.13) % 1;
      const px = (gi + f - 0.5) * CELL, py = (gj + f2 - 0.5) * CELL;
      if (!this.isLawn(px, py)) continue;
      const s = 0.7 + f * 0.7;
      this.m.makeRotationY(f2 * 6.28).scale(new THREE.Vector3(s, s * (0.8 + f2 * 0.5), s)).setPosition(px, this.heightAt(px, py), -py);
      this.mesh.setMatrixAt(k++, this.m);
    }
    this.mesh.count = k;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
