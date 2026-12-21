// Texture loading and the shared material library.
import * as THREE from 'three';
import { drawArt, drawTiles } from './cds-art.js';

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

export async function loadTextures(res, onProgress) {
  const loader = new THREE.TextureLoader();
  const jobs = [];
  for (const [name, tile, kinds] of TEX) for (const k of kinds) jobs.push([`${name}_${k}`, tile, k === 'c']);
  for (const s of SINGLE) jobs.push([s, 1, s !== 'water_n']);
  let done = 0;
  await Promise.all(jobs.map(([key, tile, srgb]) => loadOne(loader, `./tex/${res}/${key}.webp`).then(t => {
    if (textures[key]) { textures[key].dispose(); textures[key].image = t.image; textures[key].needsUpdate = true; }
    else textures[key] = prep(t, tile, srgb);
    onProgress && onProgress(++done / jobs.length);
  })));
}

function loadOne(loader, url, tries = 0) {
  return new Promise((res, rej) => loader.load(url, res, undefined, e => (tries < 2 ? loadOne(loader, url, tries + 1).then(res, rej) : rej(e))))
    .catch(() => { // stand-in after two retries (failure spec 1)
      window.dispatchEvent(new CustomEvent('asset-missing'));
      const d = new THREE.DataTexture(new Uint8Array([180, 120, 100, 255]), 1, 1); d.needsUpdate = true; return d;
    });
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

export function buildMaterials() {
  M.brick = macro(pbr('brick', { normalScale: new THREE.Vector2(0.9, 0.9) }), { amp: 0.07, scale: 0.05, dirt: 0.25 });
  M.band = macro(pbr('brickband'), { amp: 0.06, scale: 0.05, dirt: 0.2 });
  M.brick.color.set(0xf0c4a4); M.band.color.set(0xf0c4a4); // deeper, warmer brick in full sun
  M.pavers = macro(pbr('pavers'), { amp: 0.1, scale: 0.04 });
  M.grass = macro(pbr('grass'), { amp: 0.16, scale: 0.03 });
  M.field = macro(pbr('grass', { color: new THREE.Color(1.08, 1.12, 1.0) }), { amp: 0.08, scale: 0.05 });
  M.concrete = macro(pbr('concrete'), { amp: 0.06, scale: 0.08 });
  M.slab = macro(pbr('concrete', { side: THREE.DoubleSide, color: new THREE.Color(0.9, 0.88, 0.85) }), { amp: 0.05, scale: 0.08 });
  M.roof = macro(pbr('concrete', { color: new THREE.Color(0.42, 0.41, 0.38) }), { amp: 0.15, scale: 0.06 });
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
  M.bark = new THREE.MeshStandardMaterial({ color: 0x6e5d4b, roughness: 0.95, normalMap: textures.trunk_n });
  M.metal = new THREE.MeshStandardMaterial({ color: 0x2e3133, roughness: 0.45, metalness: 0.7 });
  M.lamp = new THREE.MeshStandardMaterial({ color: 0xfff4dc, emissive: 0xfff0d0, emissiveIntensity: 0.25, roughness: 0.3 });
  M.lines = new THREE.MeshStandardMaterial({ color: 0xf2f2ec, roughness: 0.8 });
  M.waterLow = new THREE.MeshStandardMaterial({ color: 0x2a3d36, roughness: 0.06, metalness: 0.0, normalMap: textures.water_n, envMapIntensity: 1.4 });
  M.waterLow.normalScale.set(0.25, 0.25);
  M.render = macro(new THREE.MeshStandardMaterial({ color: 0xb3a998, roughness: 0.9 }), { amp: 0.08, scale: 0.25 });
  M.sign = new THREE.MeshStandardMaterial({ map: signTexture(), roughness: 0.7 });
  M.cream = new THREE.MeshStandardMaterial({ color: 0xd9d0b8, roughness: 0.6 });
  M.redroof = new THREE.MeshStandardMaterial({ color: 0x8c3428, roughness: 0.6, metalness: 0.2 });
  M.sheet = new THREE.MeshStandardMaterial({ color: 0x777a76, roughness: 0.6, metalness: 0.35, side: THREE.DoubleSide });
  M.dome = macro(new THREE.MeshStandardMaterial({ color: 0x9a6244, roughness: 0.85 }), { amp: 0.1, scale: 0.3 });
  M.court = new THREE.MeshStandardMaterial({ color: 0x17544a, roughness: 0.9 });
  M.courtDirt = new THREE.MeshStandardMaterial({ color: 0x7d7360, roughness: 0.95 });
  M.hedge = macro(new THREE.MeshStandardMaterial({ color: 0x35501a, roughness: 0.95 }), { amp: 0.35, scale: 1.4 });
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
  for (const k in M) M[k].name = k;
  return M;
}

export function allMaterials() { return Object.values(M); }
