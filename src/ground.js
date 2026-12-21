// Ground: outside land, campus lawn, brick paving, sports fields, ponds, roads.
import * as THREE from 'three';
import { Water } from 'three/addons/objects/Water.js';
import { shapeFromRing, flatGeometry, ccw, stripRing } from './util.js';
import { box } from './kit.js';
import { textures } from './materials.js';
import { sunDir } from './sky.js';

export function buildGround(data, batch, col) {
  const water = data.water.map(ccw);
  // land outside the campus (a hole where the campus lawn sits)
  const R = 1600;
  const outer = [[-R, -R], [R, -R], [R, R], [-R, R]];
  batch.add('ground', flatGeometry([shapeFromRing(outer, [data.boundary])], -0.04));
  // campus lawn with the ponds cut out
  batch.add('grass', flatGeometry([shapeFromRing(data.boundary, water)], 0));
  // paving
  const paved = data.paved.map(p => shapeFromRing(p.outer, p.holes));
  batch.add('pavers', flatGeometry(paved, 0.02));
  batch.add('apron', flatGeometry(data.aprons.map(r => shapeFromRing(ccw(r))), 0.024)); // concrete in front of the Medical Centre and round to the laundry
  // concrete footpaths (the first runs from the south road past the courts, the others join it)
  data.paths.forEach((p, i) => batch.add('path', flatGeometry([shapeFromRing(ccw(stripRing(p.pts, p.w / 2)))], 0.046 - i * 0.004)));
  // fields
  for (const f of data.fields) batch.add('field', flatGeometry([shapeFromRing(f)], 0.025));
  batch.add('ground', flatGeometry([shapeFromRing(data.bare)], 0.032)); // worn patch on the second field
  fieldLines(data.pitch, batch);
  // roads outside
  for (const r of data.roads) ribbon(r.pts, r.w, 0.0, batch, 'asphalt');

  // ponds: brick edge and floor (the parapets above are in features.js)
  for (const w of water) {
    for (let i = 0; i < w.length; i++) {
      const [ax, ay] = w[i], [bx, by] = w[(i + 1) % w.length];
      const L = Math.hypot(bx - ax, by - ay); if (L < 0.2) continue;
      const ang = Math.atan2(by - ay, bx - ax);
      const wall = box(L, 1.35, 0.3); wall.translate(0, -0.55, 0);
      const m = new THREE.Matrix4().makeRotationY(ang).setPosition((ax + bx) / 2, 0, -(ay + by) / 2);
      batch.add('band', wall, m);
      col.addWall(ax, ay, bx, by, 0.35);
    }
    batch.add('pondFloor', flatGeometry([shapeFromRing(w)], -1.2));
  }
}

export function buildWater(data, preset, M) {
  const shapes = data.water.map(w => shapeFromRing(ccw(w)));
  const g = new THREE.ShapeGeometry(shapes, 1);
  let mesh;
  if (preset.water > 0) {
    mesh = new Water(g, {
      textureWidth: preset.water, textureHeight: preset.water, waterNormals: textures.water_n,
      sunDirection: sunDir.clone(), sunColor: 0xfff2dd, waterColor: 0x666a2a, distortionScale: 0.25, fog: true,
    });
    // still, green pond water: its own colour shows through the reflection at every angle
    mesh.material.fragmentShader = mesh.material.fragmentShader.replace('vec3 outgoingLight = albedo;', 'vec3 outgoingLight = mix( albedo, waterColor * 1.1, 0.6 );');
    mesh.material.uniforms.size.value = 3.0;
    mesh.material.uniforms.alpha.value = 1.0;
  } else {
    // flat-colour pond with sky reflections from the environment map
    mesh = new THREE.Mesh(g, M.waterLow);
    mesh.receiveShadow = true;
  }
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -0.32;
  mesh.name = 'water';
  return mesh;
}

function ribbon(pts, w, y, batch, mat) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const L = Math.hypot(bx - ax, by - ay); if (L < 0.1) continue;
    const g = new THREE.PlaneGeometry(L + w * 0.5, w).rotateX(-Math.PI / 2);
    const uv = g.attributes.uv, p = g.attributes.position;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, p.getX(k), p.getZ(k));
    const m = new THREE.Matrix4().makeRotationY(Math.atan2(by - ay, bx - ax)).setPosition((ax + bx) / 2, y + (i % 2) * 0.002, -(ay + by) / 2);
    batch.add(mat, g, m);
  }
}

// Football pitch markings on the main field, with the cricket wicket worn across its centre.
function fieldLines(p, batch) {
  const W = p.w, Hh = p.h, lw = 0.12, y = 0.035;
  const m = new THREE.Matrix4().makeRotationY(p.rot).setPosition(p.x, y, -p.y);
  if (p.wicket) batch.add('courtDirt', new THREE.PlaneGeometry(20.5, 2.6).rotateX(-Math.PI / 2).translate(0, -0.004, 0), m);
  const line = (x0, z0, x1, z1) => {
    const L = Math.hypot(x1 - x0, z1 - z0);
    const g = new THREE.PlaneGeometry(L + lw, lw).rotateX(-Math.PI / 2).rotateY(-Math.atan2(z1 - z0, x1 - x0));
    g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
    batch.add('lines', g, m);
  };
  const rect = (x0, z0, x1, z1) => { line(x0, z0, x1, z0); line(x1, z0, x1, z1); line(x1, z1, x0, z1); line(x0, z1, x0, z0); };
  rect(-W / 2, -Hh / 2, W / 2, Hh / 2); line(0, -Hh / 2, 0, Hh / 2);
  rect(-W / 2, -20, -W / 2 + 16.5, 20); rect(W / 2 - 16.5, -20, W / 2, 20);
  rect(-W / 2, -9, -W / 2 + 5.5, 9); rect(W / 2 - 5.5, -9, W / 2, 9);
  for (let i = 0; i < 40; i++) {
    const a0 = (i / 40) * Math.PI * 2, a1 = ((i + 1) / 40) * Math.PI * 2;
    line(Math.cos(a0) * 9.15, Math.sin(a0) * 9.15, Math.cos(a1) * 9.15, Math.sin(a1) * 9.15);
  }
  // goals
  for (const s of [-1, 1]) {
    for (const z of [-3.66, 3.66]) { const p = box(0.12, 2.44, 0.12); p.translate(s * W / 2, 1.22 - y, z); batch.add('lines', p, m); }
    const bar = box(0.12, 0.12, 7.44); bar.translate(s * W / 2, 2.44 - y, 0); batch.add('lines', bar, m);
  }
}
