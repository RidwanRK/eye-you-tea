// The Rocket: the round brick shop under a wide metal umbrella roof, in the garden between the halls. Six brick piers make
// six bays: the one in front is where one is served, those on either side of it are open too, with pens and
// notebooks on the counter and files hanging over it, and behind the other three, shuttered, are the shelves. It sells
// stationery, tea and coffee. The shopkeeper inside, and what is sold,
// is src/shop.js. Local metres: the middle of the shop is 0, 0, its front faces +z, and a bay is found by its angle from there.
import * as THREE from 'three';
import { box, cylinder, inward } from './kit.js';
import { paint } from './vehicles.js';

export const FLOOR = 0.3;                                 // the upper of the two round steps it stands on
const COUNTER = FLOOR + 1.0, HEAD = 2.75, R = 2.15, IN = 2.0; // counter, top of the openings, outer and inner radius
const STEPS = [[3.6, 0.16], [3.1, FLOOR]], BAY = Math.PI / 3;
const FRONT = Math.PI * 5 / 6;                            // which way it faces, as a map angle: the path from the road

const TONES = [0x2467b8, 0xe0a92e, 0xb3202f, 0x2f9a4a, 0xe8e4da, 0x7a3b98, 0x1f3a5f, 0xd9702a]; // covers and files

// Where things are on the map: at(r, a) is r metres from the middle, a to the side of the front.
export function rocket({ x, y }) {
  const facing = Math.atan2(Math.cos(FRONT), -Math.sin(FRONT)), at = (r, a = 0) => [x + Math.sin(facing + a) * r, y - Math.cos(facing + a) * r];
  return { at, facing, front: at(2.85), place: at(1.25), counter: at(2.02), board: at(-1.6) };
}

export function buildRocket(k, batch, col) {
  const { at, facing } = rocket(k), m = new THREE.Matrix4().makeRotationY(facing).setPosition(k.x, 0, -k.y);
  const add = (mat, g) => batch.add(mat, g, m);
  const on = (g, r, a, y, turn = 0) => g.rotateY(a + turn).translate(Math.sin(a) * r, y, Math.cos(a) * r); // r out, facing outwards
  const arc = (r, h, a, y) => cylinder(r, h, 2, true, r, a - BAY / 2, BAY).translate(0, y, 0);              // the wall of one bay
  for (const [r, h] of STEPS) add('concrete', cylinder(r, h, 32, false));
  add('terrazzo', new THREE.CircleGeometry(R - 0.1, 24).rotateX(-Math.PI / 2).translate(0, FLOOR + 0.006, 0));
  add('ceil', new THREE.CircleGeometry(IN, 12).rotateX(Math.PI / 2).translate(0, HEAD + 0.03, 0));
  add('dark', cylinder(R + 0.05, 0.6, 12).translate(0, HEAD, 0)); add('dark', new THREE.RingGeometry(IN - 0.1, R + 0.05, 12).rotateX(Math.PI / 2).translate(0, HEAD, 0));
  add('sheet', cylinder(4.5, 0.75, 32, true, 0.3).translate(0, 3.0, 0));
  add('tube', box(1.2, 0.05, 0.08).translate(0, HEAD - 0.03, 0.2));
  for (let i = 0; i < 6; i++) {
    const a = i * BAY; add('brick', on(box(0.42, HEAD + 0.1 - FLOOR, 0.42), 2.1, a + BAY / 2, (HEAD + 0.1 + FLOOR) / 2));
    if (i > 1 && i < 5) closed(a, i); else open(a);
  }

  // a slab h thick, bent round the wall from r0 to r1, w to each side of a
  function bent(r0, r1, w, h, a, y) {
    const s = new THREE.Shape(), n = 6, to = (r, j) => { const t = a + (j / n * 2 - 1) * w; return [Math.sin(t) * r, -Math.cos(t) * r]; };
    for (let j = 0; j <= n; j++) s[j ? 'lineTo' : 'moveTo'](...to(r0, j)); for (let j = n; j >= 0; j--) s.lineTo(...to(r1, j));
    return new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y, 0);
  }
  function closed(a, i) {
    add('brick', arc(R, 1.45, a, FLOOR)); add('dark', bent(IN, R + 0.07, BAY / 2, 0.12, a, 1.7));
    add('redroof', arc(R - 0.1, 1.0, a, 1.8)); add('ceil', inward(arc(IN, HEAD - FLOOR, a, FLOOR)));
    add('paintIn', paint(on(box(1.62, 1.62, 0.16), 1.66, a, FLOOR + 0.98), 0x7a4425));
    // shelves of notebooks, files and boxes, seen from inside: x along the shelf, z towards the middle
    const put = (hex, w, h, d, x, y, z) => add('paintIn', paint(on(box(w, h, d).translate(x, y, z), 1.58, a, FLOOR + 0.17, Math.PI), hex));
    for (let row = 0; row < 4; row++) {
      const y = row * 0.4; put(0xefe9da, 1.6, 0.025, 0.2, 0, y, 0.1); let x = -0.76, j = i * 7 + row * 3;
      while (x < 0.7) {
        j++; const hex = TONES[(j * 5 + row) % TONES.length];
        if (j % 4 === 3) { for (let q = 0; q < 5; q++) put(TONES[(j + q * 3) % TONES.length], 0.2, 0.03, 0.15, x + 0.1, y + 0.03 + q * 0.032, 0.1); x += 0.23; } // a pile
        else { const n = 3 + j % 3, h = 0.21 + (j * 7 % 4) * 0.025; for (let q = 0; q < n; q++) put(q % 2 ? hex : TONES[(j * 5 + row + 1) % TONES.length], 0.028, h, 0.15, x + 0.015 + q * 0.031, y + 0.0125 + h / 2, 0.1); x += n * 0.031 + 0.02; } // a row
      }
    }
  }
  function open(a) {
    const h = COUNTER - 0.08 - FLOOR, side = a > Math.PI ? a - Math.PI * 2 : a; add('brick', arc(R, h, a, FLOOR)); add('ceil', inward(arc(IN, h, a, FLOOR)));
    add('band', bent(1.62, R + 0.17, BAY / 2 - 0.05, 0.08, a, COUNTER - 0.08)); // the counter
    add('redroof', on(cylinder(0.1, 1.66, 12, false).translate(0, -0.83, 0).rotateZ(Math.PI / 2), 1.86, a, HEAD - 0.11)); // its shutter, rolled up
    if (side) goods(side);
  }
  function goods(a) {
    const put = (hex, g, b, y, r = 1.98) => add('paintIn', paint(on(g, r, b, y), hex));
    for (const [j, d] of [[0, -0.34], [1, -0.22]]) { // pots of pens and pencils
      put([0x2b2d33, 0xb3202f][j], cylinder(0.042, 0.1, 14, false), a + d, COUNTER);
      for (let q = 0; q < 8; q++) { const t = q * 2.4; put(TONES[(q * 3 + j) % TONES.length], cylinder(0.0045, 0.15, 6, false).rotateX(0.16 * Math.cos(t)).rotateZ(-0.16 * Math.sin(t)).translate(Math.sin(t) * 0.022, 0.03, Math.cos(t) * 0.022), a + d, COUNTER); }
    }
    for (const [j, d] of [[0, -0.04], [1, 0.12]]) for (let q = 0; q < 6 + j * 3; q++) put(TONES[(q * 3 + j * 2) % TONES.length], box(0.2, 0.016, 0.26).rotateY(0.1 * Math.sin(q * 2.3)), a + d, COUNTER + 0.008 + q * 0.017); // piles of notebooks
    if (a > 0) { // a flask of tea, and paper cups
      add('steel', on(cylinder(0.065, 0.27, 18, false), 1.98, a + 0.32, COUNTER)); put(0x26262a, cylinder(0.05, 0.05, 18, false), a + 0.32, COUNTER + 0.27); put(0xf4f1ea, cylinder(0.034, 0.2, 14, false, 0.028), a + 0.4, COUNTER, 1.88);
    } else for (let q = 0; q < 3; q++) put(TONES[q * 2], box(0.13, 0.05, 0.09), a + 0.33, COUNTER + 0.025 + q * 0.051); // boxes of erasers
    for (let j = 0; j < 5; j++) { // files, hung by a string
      const b = a + (j - 2) * 0.17; put(0xe8e4da, box(0.006, 0.14, 0.004), b, HEAD - 0.07, 2.04); put(TONES[(j * 2 + (a > 0 ? 1 : 0)) % TONES.length], box(0.21, 0.29, 0.012), b, HEAD - 0.27, 2.04); put(0xf4f1ea, box(0.11, 0.05, 0.015), b, HEAD - 0.22, 2.04);
    }
  }

  const ring = r => Array.from({ length: 24 }, (_, i) => at(r, i * Math.PI / 12).map(v => Math.round(v * 1000) / 1000));
  for (const [r, h] of STEPS) col.addFlat(ring(r), h);
  col.addCircle(k.x, k.y, 2.4);
  col.addOccluders([{ poly: ring(R), h: HEAD + 0.6, group: 'rocket' }]);
}
