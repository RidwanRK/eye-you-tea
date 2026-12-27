// Texture loading and the shared material library.
import * as THREE from 'three';
import { asset } from './assets.js';
import { drawArt, drawTiles } from './cds-art.js';
import { foliageTexture } from './trees.js';
import { drawBoards, stainTexture } from './details-art.js';
import { furMaterial } from './cats.js';
import { fishMaterials } from './fish.js';
import {
  parkSign, middleSign, solarSign, busSign, acad3Sign, medSign, medPlate, laundrySign, foldGate, ribs, sheeting, sheetBumps, chainLink, litterTexture, solarCells, nuFacade, cityFacade, carpet, books, planks, magazines, libSign, allah,
  hallSign, mosqueSign, audSign, lakeSign, lattice, mapPicture, mural } from './signs.js';

const TEX = [
  ['brick', 2, ['c', 'n', 'orm']], ['brickband', 2, ['c', 'n', 'orm']], ['pavers', 2, ['c', 'n', 'orm']],
  ['grass', 4, ['c', 'n', 'orm']], ['concrete', 4, ['c', 'n', 'orm']], ['asphalt', 6, ['c', 'n', 'orm']],
  ['ground', 8, ['c', 'n']], ['trunk', 1, ['c', 'n']],
];
const SINGLE = ['frond', 'leaves', 'water_n', 'tuft'];

export const textures = {};
export const M = {};

function prep(t, tile, srgb) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / tile, 1 / tile);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Images are decoded away from the main thread (ImageBitmap) where the browser does that correctly, as three.js's own
// glTF loader decides. With <img>, each texture is decoded only when it is first drawn, on the main thread, and the
// 2k set froze the game for seconds at a time when High was chosen.
const ua = navigator.userAgent;
const safari = /^((?!chrome|android).)*safari/i.test(ua) ? parseInt(ua.match(/Version\/(\d+)/)?.[1] ?? '0', 10) : Infinity;
const firefox = ua.includes('Firefox') ? parseInt(ua.match(/Firefox\/(\d+)\./)?.[1] ?? '0', 10) : Infinity;
const BITMAPS = typeof createImageBitmap !== 'undefined' && safari >= 17 && firefox >= 98;
function textureLoader() {
  if (!BITMAPS) return new THREE.TextureLoader();
  // flipped while decoding, as a bitmap cannot be flipped on upload; colours left exactly as stored (normal maps)
  const bitmaps = new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  return { load: (url, done, progress, fail) => bitmaps.load(url, b => { const t = new THREE.Texture(b); t.flipY = false; t.needsUpdate = true; done(t); }, progress, fail) };
}

export async function loadTextures(res, onProgress) {
  const loader = textureLoader();
  const jobs = [];
  for (const [name, tile, kinds] of TEX) for (const k of kinds) jobs.push([`${name}_${k}`, tile, k === 'c']);
  for (const s of SINGLE) jobs.push([s, 1, s !== 'water_n']);
  // the flags of the OIC members: one sheet, the same at every quality
  const flags = textures.oicFlags ? null : loadOne(loader, asset('data/oic-flags.webp')).then(t => { textures.oicFlags = prep(t, 1, true); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; });
  let done = 0;
  await Promise.all([flags, ...jobs.map(([key, tile, srgb]) => loadOne(loader, asset(`tex/${res}/${key}.webp`)).then(t => {
    if (textures[key]) {
      const old = textures[key].image;
      textures[key].dispose(); textures[key].image = t.image; textures[key].flipY = t.flipY; textures[key].needsUpdate = true;
      old?.close?.(); // a bitmap holds its decoded pixels until closed
    }
    else textures[key] = prep(t, tile, srgb);
    onProgress && onProgress(++done / jobs.length);
  }))]);
}

function loadOne(loader, url, tries = 0) {
  return new Promise((res, rej) => loader.load(url, res, undefined, e => (tries < 2 ? loadOne(loader, url, tries + 1).then(res, rej) : rej(e))))
    .catch(() => { // stand-in after two retries (failure spec 1)
      window.dispatchEvent(new CustomEvent('asset-missing'));
      const d = new THREE.DataTexture(new Uint8Array([180, 120, 100, 255]), 1, 1); d.needsUpdate = true; return d;
    });
}

// Brick laid in herringbone, as on the roads by the Five Fundamentals Gate: bricks of 2 x 1 units, a square of 4 x 4
// units repeating; each brick a shade from the range of the paving's own texture (pavers_c), so that both read as the
// same brick, with darker joints. UVs give the units (see herringbone in data).
function herringbone() {
  const U = 128, S = 4 * U, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  g.fillStyle = 'rgb(92,62,53)'; g.fillRect(0, 0, S, S);
  let k = 7; const r = () => (k = (k * 16807) % 2147483647) / 2147483647;
  const brick = (x, y, w, h) => { const t = r(), j = 3; g.fillStyle = `rgb(${(102 + t * 44 + r() * 6) | 0},${(66 + t * 22 + r() * 5) | 0},${(56 + t * 16 + r() * 5) | 0})`;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) g.fillRect(x * U + ox + j, y * U + oy + j, w * U - 2 * j, h * U - 2 * j); };
  // one brick across and one up the step, repeated along (1, 1) and (2, -2)
  for (let i = -4; i <= 4; i++) for (let n = -4; n <= 4; n++) { const x = i + 2 * n, y = i - 2 * n; if (x < -3 || x > 4 || y < -3 || y > 4) continue; brick(x, y, 2, 1); brick(x + 2, y - 1, 1, 2); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}

// The name board over the main gate, in English and Bengali.
function signTexture() {
  const c = document.createElement('canvas'); c.width = 1536; c.height = 288;
  const g = c.getContext('2d'); g.fillStyle = '#1d3a30'; g.fillRect(0, 0, 1536, 288);
  g.strokeStyle = '#51675c'; g.lineWidth = 6; g.strokeRect(5, 5, 1526, 278);
  g.fillStyle = '#efe9d6'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '600 96px Georgia, "Times New Roman", serif'; g.fillText('ISLAMIC UNIVERSITY OF TECHNOLOGY', 768, 84, 1480);
  g.font = '700 112px "Nirmala UI", "Noto Sans Bengali", "Bangla Sangam MN", sans-serif'; g.fillText('ইসলামিক ইউনিভার্সিটি অব টেকনোলজী', 768, 204, 1440);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// Knotted sports net, one 5 cm mesh per tile.
function netTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d'); g.fillStyle = '#d8d6cc'; g.fillRect(0, 0, 32, 5); g.fillRect(0, 0, 5, 32);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(20, 20); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// Low-frequency colour variation in world space breaks up texture repetition;
// `dirt` darkens walls near the ground.
function macro(mat, { amp = 0.12, scale = 0.035, dirt = 0 } = {}) {
  mat.userData.macro = (shader) => {
    shader.uniforms.uMacro = { value: new THREE.Vector3(amp, scale, dirt) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMW;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 mwp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          mwp = instanceMatrix * mwp;
        #endif
        vMW = (modelMatrix * mwp).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vMW; uniform vec3 uMacro;
        float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        { vec2 q = vMW.xz * uMacro.y;
          float n = vn(q) * 0.6 + vn(q * 3.1) * 0.3 + vn(q * 9.0) * 0.1;
          diffuseColor.rgb *= 1.0 + uMacro.x * (n * 2.0 - 1.0);
          if (uMacro.z > 0.0) diffuseColor.rgb *= mix(1.0 - uMacro.z, 1.0, smoothstep(0.0, 0.9, vMW.y)); }`);
  };
  mat.onBeforeCompile = (s) => mat.userData.macro(s);
  return mat;
}

// Rooms get no light of their own from the engine: dim the sky's share and add an even glow, stronger near the ceiling.
function indoor(mat) {
  mat.userData.macro = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUp;').replace('#include <project_vertex>', `#include <project_vertex>
      vec4 upp = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        upp = instanceMatrix * upp;
      #endif
      vUp = (modelMatrix * upp).y;`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUp;')
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n#ifdef USE_ENVMAP\n iblIrradiance *= 0.4; radiance *= 0.3;\n#endif')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.985, 0.95) * mix(0.25, 0.38, smoothstep(0.6, 4.2, vUp));');
  };
  mat.onBeforeCompile = s => mat.userData.macro(s);
  return mat;
}

function pbr(name, extra = {}) {
  const m = new THREE.MeshStandardMaterial({
    map: textures[`${name}_c`], normalMap: textures[`${name}_n`] || null,
    roughnessMap: textures[`${name}_orm`] || null, aoMap: textures[`${name}_orm`] || null,
    roughness: 1, metalness: 0, ...extra,
  });
  m.name = name;
  return m;
}

export function buildMaterials(data) {
  M.brick = macro(pbr('brick', { normalScale: new THREE.Vector2(0.9, 0.9) }), { amp: 0.07, scale: 0.05, dirt: 0.25 });
  M.band = macro(pbr('brickband'), { amp: 0.06, scale: 0.05, dirt: 0.2 });
  M.brick.color.set(0xd3a596); M.band.color.set(0xd3a596); // the deep red of the real brick, measured from the 2026 video
  M.pavers = macro(pbr('pavers', { color: new THREE.Color(1.15, 1.32, 1.18) }), { amp: 0.1, scale: 0.04 });
  M.grass = macro(pbr('grass'), { amp: 0.16, scale: 0.03 });
  M.field = macro(pbr('grass', { color: new THREE.Color(1.08, 1.12, 1.0) }), { amp: 0.08, scale: 0.05 });
  M.concrete = macro(pbr('concrete'), { amp: 0.06, scale: 0.08 });
  M.slab = macro(pbr('concrete', { side: THREE.DoubleSide, color: new THREE.Color(0.9, 0.88, 0.85) }), { amp: 0.05, scale: 0.08 });
  M.roof = macro(pbr('concrete', { color: new THREE.Color(0.2, 0.19, 0.175) }), { amp: 0.15, scale: 0.06 });
  M.asphalt = pbr('asphalt');
  M.ground = macro(pbr('ground'), { amp: 0.18, scale: 0.02 });
  M.plaster = macro(new THREE.MeshStandardMaterial({ vertexColors: true, map: textures.concrete_c, normalMap: textures.concrete_n, roughness: 0.92 }), { amp: 0.08, scale: 0.08, dirt: 0.2 });
  M.glass = new THREE.MeshStandardMaterial({ color: 0x1c262b, roughness: 0.08, metalness: 0.0, envMapIntensity: 1.6 });
  M.glassDim = new THREE.MeshStandardMaterial({ color: 0x0f1416, roughness: 0.5, metalness: 0.0 });
  M.dark = new THREE.MeshStandardMaterial({ color: 0x1a1512, roughness: 0.9 });
  M.pondFloor = new THREE.MeshStandardMaterial({ color: 0x23302a, roughness: 1 });
  M.trunk = pbr('trunk', { roughness: 0.9 });
  M.crown = new THREE.MeshStandardMaterial({ color: 0x5d7a3a, roughness: 0.8 });
  M.frond = new THREE.MeshStandardMaterial({ map: textures.frond, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.75 });
  M.leaves = new THREE.MeshStandardMaterial({ map: textures.leaves, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8 });
  M.foliage = new THREE.MeshStandardMaterial({ map: foliageTexture(), vertexColors: true, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.7 });
  M.bark = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, normalMap: textures.trunk_n });
  M.metal = new THREE.MeshStandardMaterial({ color: 0x2e3133, roughness: 0.45, metalness: 0.7 });
  M.lamp = new THREE.MeshStandardMaterial({ color: 0xfff4dc, emissive: 0xfff0d0, emissiveIntensity: 0.25, roughness: 0.3 });
  M.lines = new THREE.MeshStandardMaterial({ color: 0xf2f2ec, roughness: 0.8 });
  M.waterLow = new THREE.MeshStandardMaterial({ color: 0x4c5222, roughness: 0.06, metalness: 0.0, normalMap: textures.water_n, envMapIntensity: 1.4 });
  M.waterLow.normalScale.set(0.25, 0.25);
  M.render = macro(new THREE.MeshStandardMaterial({ color: 0xb3a998, roughness: 0.9 }), { amp: 0.08, scale: 0.25 });
  M.sign = new THREE.MeshStandardMaterial({ map: signTexture(), roughness: 0.7 });
  M.cream = new THREE.MeshStandardMaterial({ color: 0xd9d0b8, roughness: 0.6 });
  M.redroof = new THREE.MeshStandardMaterial({ color: 0x8c3428, roughness: 0.6, metalness: 0.2 });
  M.sheet = new THREE.MeshStandardMaterial({ color: 0x777a76, roughness: 0.6, metalness: 0.35, side: THREE.DoubleSide });
  M.dome = macro(new THREE.MeshStandardMaterial({ color: 0x7a4230, roughness: 0.9 }), { amp: 0.1, scale: 0.3 });
  M.court = macro(new THREE.MeshStandardMaterial({ color: 0x1a6a5a, roughness: 0.85 }), { amp: 0.16, scale: 0.12 });
  M.courtRed = macro(new THREE.MeshStandardMaterial({ color: 0x96203a, roughness: 0.85 }), { amp: 0.12, scale: 0.3 });
  M.path = macro(pbr('concrete', { color: new THREE.Color(0.66, 0.6, 0.5) }), { amp: 0.12, scale: 0.15 });
  M.oldSlab = macro(pbr('concrete', { color: new THREE.Color(0.58, 0.49, 0.42) }), { amp: 0.3, scale: 0.2 });
  M.mesh = new THREE.MeshStandardMaterial({ map: netTexture(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9 });
  M.courtDirt = macro(new THREE.MeshStandardMaterial({ color: 0x9a8c72, roughness: 0.98 }), { amp: 0.22, scale: 0.5 });
  M.courtSlab = macro(pbr('concrete', { color: new THREE.Color(0.6, 0.57, 0.52) }), { amp: 0.16, scale: 0.2 });
  // the plaza: older brick than the roads, blackened in patches
  M.plaza = macro(pbr('pavers', { color: new THREE.Color(0.58, 0.55, 0.47) }), { amp: 0.42, scale: 0.22 });
  { const t = drawBoards(); M.board = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide, color: 0xdcdcdc, roughness: 0.75 }); M.boardIn = indoor(new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, roughness: 0.6 })); M.boardLit = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.55, alphaTest: 0.5, roughness: 0.6 }); }
  M.stain = new THREE.MeshStandardMaterial({ map: stainTexture(), transparent: true, opacity: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: 0.95 });
  M.blossom = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  M.jackfruit = new THREE.MeshStandardMaterial({ color: 0x6f7a2a, roughness: 0.95 });
  M.hedge = macro(new THREE.MeshStandardMaterial({ color: 0x35501a, roughness: 0.95 }), { amp: 0.35, scale: 1.4 });
  M.redleaf = macro(new THREE.MeshStandardMaterial({ color: 0x45141c, roughness: 0.95 }), { amp: 0.4, scale: 2 });
  M.redflower = macro(new THREE.MeshStandardMaterial({ color: 0xb0221f, roughness: 0.95 }), { amp: 0.5, scale: 2.5 });
  M.soil = new THREE.MeshStandardMaterial({ color: 0x5a4531, roughness: 1 });
  M.pole = new THREE.MeshStandardMaterial({ color: 0x51443b, roughness: 0.6, metalness: 0.3 });
  M.oicFlags = new THREE.MeshStandardMaterial({ map: textures.oicFlags, side: THREE.DoubleSide, roughness: 0.85 }); // the back shows each flag reversed, as cloth does
  M.binBlue = new THREE.MeshStandardMaterial({ color: 0x2c5fae, roughness: 0.5 });
  M.herring = new THREE.MeshStandardMaterial({ map: herringbone(), color: new THREE.Color(1.15, 1.32, 1.18), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }); // tinted as the paving is
  M.yellow = new THREE.MeshStandardMaterial({ color: 0xd9a81e, roughness: 0.8 });
  M.booth = new THREE.MeshStandardMaterial({ color: 0x6b1f19, roughness: 0.6 });
  M.wood = new THREE.MeshStandardMaterial({ color: 0x8f4f14, roughness: 0.5 });
  M.woodDark = new THREE.MeshStandardMaterial({ color: 0x6a3509, roughness: 0.55 });
  M.bin = new THREE.MeshStandardMaterial({ color: 0x0f8a63, roughness: 0.5 });
  M.lattice = new THREE.MeshStandardMaterial({ map: lattice(), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.6 });
  for (const [k, t] of [['hallSign', hallSign()], ['mosqueSign', mosqueSign()], ['audSign', audSign()], ['lakeSign', lakeSign()], ['map', mapPicture(data)], ['parkSign', parkSign()], ['middleSign', middleSign()], ['solarSign', solarSign()], ['busSign', busSign()], ['acad3Sign', acad3Sign()], ['medSign', medSign()], ['medPlate', medPlate()], ['laundrySign', laundrySign()], ['mural', mural()]]) M[k] = new THREE.MeshStandardMaterial({ map: t, color: 0xd8d8d8, roughness: 0.75 });
  for (const [k, c] of [['redRib', '#a3231f'], ['yellowRib', '#cdb877'], ['rustRib', '#6d352a'], ['blueRib', '#2a5fa6']]) M[k] = new THREE.MeshStandardMaterial({ map: ribs(c), roughness: 0.6 });
  M.marigold = macro(new THREE.MeshStandardMaterial({ color: 0xc98a12, roughness: 0.95 }), { amp: 0.6, scale: 3 });
  M.litter = macro(new THREE.MeshStandardMaterial({ map: litterTexture(), roughness: 1 }), { amp: 0.25, scale: 0.12 });
  M.earth = macro(pbr('ground', { color: new THREE.Color(1.15, 0.98, 0.8) }), { amp: 0.3, scale: 0.12 });
  M.car = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.15, envMapIntensity: 0.9 });
  M.carGlass = new THREE.MeshStandardMaterial({ color: 0x11171a, roughness: 0.08, envMapIntensity: 1.2 });
  M.tyre = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.95 });
  M.greenDoor = new THREE.MeshStandardMaterial({ color: 0x1c5a3a, roughness: 0.6 });
  M.solar = new THREE.MeshStandardMaterial({ map: solarCells(), roughness: 0.25 });
  M.mirror = new THREE.MeshStandardMaterial({ color: 0xbfc9cc, roughness: 0.15, metalness: 0.6, side: THREE.DoubleSide });
  M.chain = new THREE.MeshStandardMaterial({ map: chainLink(), transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.7 });
  // the cricket practice net's end net, the target board on it, and the tennis court's north fence behind them: their own
  // materials, so that while batting there the game can leave them out, as they stand between its camera and the wicket
  // (src/games/nets.js)
  M.chainEnd = M.chain.clone();
  M.chainSide = M.chain.clone(); // its side nets: while someone bats, nets that give take their place
  M.netTarget = new THREE.MeshStandardMaterial({ color: 0xb4552c, roughness: 0.8 });
  M.plainWhite = new THREE.MeshStandardMaterial({ color: 0xe6e6e2, roughness: 0.85 });
  M.nuFacade = new THREE.MeshStandardMaterial({ map: nuFacade(), roughness: 0.8 });
  M.city = new THREE.MeshStandardMaterial({ map: cityFacade(), vertexColors: true, roughness: 0.85 });
  // Academic Building-3 and the flats behind it
  M.crimson = new THREE.MeshStandardMaterial({ map: sheeting('#a83020'), normalMap: sheetBumps(), roughness: 0.5, metalness: 0.1 });
  M.flashing = new THREE.MeshStandardMaterial({ color: 0xb23a30, roughness: 0.5 });
  M.acadWall = macro(new THREE.MeshStandardMaterial({ color: 0xc6b189, roughness: 0.9 }), { amp: 0.04, scale: 0.12, dirt: 0.12 });
  M.acadTrim = new THREE.MeshStandardMaterial({ color: 0xb5a98e, roughness: 0.8 });
  M.acadDoor = new THREE.MeshStandardMaterial({ color: 0x6b3a1c, roughness: 0.55 });
  M.soffit = new THREE.MeshStandardMaterial({ color: 0xcfc6b2, emissive: 0xcfc2a6, emissiveIntensity: 0.22, roughness: 0.9 });
  M.acadFloor = macro(new THREE.MeshStandardMaterial({ color: 0xbdb6a6, roughness: 0.4 }), { amp: 0.08, scale: 0.4 });
  M.ramp = macro(pbr('concrete', { color: new THREE.Color(0.78, 0.76, 0.73) }), { amp: 0.14, scale: 0.3 });
  M.apron = macro(pbr('concrete', { color: new THREE.Color(0.47, 0.45, 0.41) }), { amp: 0.26, scale: 0.22 });
  M.agedRoof = macro(pbr('concrete', { color: new THREE.Color(0.42, 0.39, 0.34) }), { amp: 0.22, scale: 0.1 });
  M.flatWall = macro(new THREE.MeshStandardMaterial({ color: 0xc3c6c8, roughness: 0.9 }), { amp: 0.05, scale: 0.1 });
  M.bananaLeaf = macro(new THREE.MeshStandardMaterial({ color: 0x5c8a2c, roughness: 0.6, side: THREE.DoubleSide }), { amp: 0.3, scale: 1.2 });
  M.bananaStem = new THREE.MeshStandardMaterial({ color: 0x7c8a4a, roughness: 0.8 });
  M.foldGate = new THREE.MeshStandardMaterial({ map: foldGate(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.6 });
  M.stepTile = new THREE.MeshStandardMaterial({ color: 0xd8d4c6, roughness: 0.35 });
  M.flag = new THREE.MeshStandardMaterial({ color: 0x0c6b45, roughness: 0.8, side: THREE.DoubleSide });
  // the shop: painted things outdoors, and indoor surfaces lit by their own lamps instead of the sky
  M.paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
  M.steel = new THREE.MeshStandardMaterial({ color: 0xaab0b3, roughness: 0.35, metalness: 0.6 });
  M.pane = new THREE.MeshStandardMaterial({ color: 0xa9bcc0, roughness: 0.06, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide });
  M.tube = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf4f8ff, emissiveIntensity: 2.2 });
  M.paintIn = indoor(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }));
  M.ceil = indoor(new THREE.MeshStandardMaterial({ color: 0xf1f1ee, roughness: 0.9 }));
  M.tileWall = indoor(new THREE.MeshStandardMaterial({ map: drawTiles('wall'), roughness: 0.3 }));
  M.terrazzo = indoor(new THREE.MeshStandardMaterial({ map: drawTiles('floor'), roughness: 0.5 }));
  M.art = indoor(new THREE.MeshStandardMaterial({ map: drawArt(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6 }));
  M.roof.shadowSide = THREE.DoubleSide; // flat roofs are single sheets: without this the sun shines through them into the rooms
  // the mosque, the library and the laboratory
  { const c = carpet(); c.repeat.set(1 / 1.25, 1 / 0.8); M.carpet = indoor(new THREE.MeshStandardMaterial({ map: c, roughness: 0.95 })); }
  for (const [k, t, r] of [['books', books(), 0.8], ['woodIn', planks([31, 58, 42], 5, 1.1), 0.45], ['plank', planks([27, 46, 36], 9, 1.3), 0.5], ['magazines', magazines(), 0.6], ['libSign', libSign(), 0.6], ['allah', allah(), 0.8]]) M[k] = indoor(new THREE.MeshStandardMaterial({ map: t, roughness: r }));
  M.brickIn = indoor(pbr('brick', { color: new THREE.Color(0xb08072) }));
  M.glow = new THREE.MeshStandardMaterial({ color: 0xdfeaf2, emissive: 0xdcebf7, emissiveIntensity: 0.75, roughness: 0.4 });
  M.led = new THREE.MeshStandardMaterial({ color: 0x0b3014, emissive: 0x28e05a, emissiveIntensity: 1.6 });
  M.screenIn = new THREE.MeshStandardMaterial({ color: 0x0f2c5c, emissive: 0x2468c8, emissiveIntensity: 0.7, roughness: 0.2 });
  M.hallFloor = indoor(new THREE.MeshStandardMaterial({ map: M.terrazzo.map, color: 0xf0dfbc, roughness: 0.35 }));
  M.fur = furMaterial(); { const f = fishMaterials(); M.fish = f.fish; M.leaper = f.leaper; M.ripple = f.ripple; }
  for (const k in M) M[k].name = k;
  return M;
}

export function allMaterials() { return Object.values(M); }
