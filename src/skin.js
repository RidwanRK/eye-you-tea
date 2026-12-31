import * as THREE from 'three';

// Faces: what light does to skin and eyes, on top of three.js's own material. The head's third texture (scripts/faces.js) says
// what is what: red: skin, green: roughness, blue: the eye.
// Light goes a little way into skin and comes out redder, so that a face does not go dark at a line, as plaster does, but
// through a warm band.
// The avatars came pale, with grey-green eyes and light brown hair. The students of IUT are mostly Bangladeshi: TONE, EYES and
// HAIR make them so, on every part of them alike (HAIR also colours the hair's own material, below).
const TONE = 'vec3(0.53, 0.415, 0.34)', EYES = 'vec3(0.13, 0.055, 0.025)';
const HAIR = [0.34, 0.3, 0.29];
// On the body, skin is told from clothes by its colour.
export function skin(mat) {
  const head = mat.name === 'head';
  mat.userData.macro = shader => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvec3 faceKind = vec3(0.0); float scalp = 0.0, inside = 0.0;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        ${head ? 'faceKind = texture2D(roughnessMap, vRoughnessMapUv).rgb;' : `{ vec3 c = diffuseColor.rgb; float r = max(c.r, 0.001), g = c.g / r, b = c.b / r;
          faceKind.r = smoothstep(0.14, 0.3, c.r) * smoothstep(0.36, 0.42, g) * (1.0 - smoothstep(0.62, 0.68, g)) * smoothstep(0.12, 0.2, b) * (1.0 - smoothstep(0.5, 0.58, b)); }`}
          diffuseColor.rgb = mix(diffuseColor.rgb, pow(diffuseColor.rgb, vec3(1.06, 1.12, 1.14)) * ${TONE}, faceKind.r);
          ${head ? `{ vec2 p = vRoughnessMapUv; float iris = 1.0 - smoothstep(0.018, 0.0215, distance(p, vec2(0.2628, 0.931)));
            float mouth = step(p.x, 0.235) * step(0.58, p.y), hair = scalp = (1.0 - faceKind.r) * (1.0 - faceKind.b) * (1.0 - mouth); // the inside of the mouth keeps its colour, but little light gets there
            inside = mouth; diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.3, 0.28), inside);
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(${HAIR.join()}), hair);
            vec3 white = pow(diffuseColor.rgb, vec3(1.3)) * 0.62, brown = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)) * ${EYES} * 1.6;
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(white, brown, iris), faceKind.b); }` : ''}`)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n reflectedLight.directSpecular *= 1.0 - 0.8 * max(scalp, inside); reflectedLight.indirectSpecular *= max(1.0 - 0.85 * scalp - 0.9 * inside - 0.45 * faceKind.b, 0.0);') // the hair painted on the head does not shine as skin does, and lids and lashes keep some of the sky off the eyes
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
        void RE_Direct_Skin(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
          RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
          float nl = dot(geometryNormal, directLight.direction); vec3 w = vec3(0.34, 0.12, 0.06) * faceKind.r;
          reflectedLight.directDiffuse += max(saturate((nl + w) / (1.0 + w)) - saturate(nl), 0.0) * directLight.color * BRDF_Lambert(material.diffuseColor);
        }
        #undef RE_Direct
        #define RE_Direct RE_Direct_Skin`);
  };
  mat.onBeforeCompile = s => mat.userData.macro(s);
  return mat;
}

// Hair: cards with locks painted on them. Lit as flat cards they look like plastic, so they take the light as the round of the
// head would, and shine as strands do: in two bands across them, a white one and, further down, one of the hair's own colour.
// A second layer of the same locks, a little further out and turned, fills the gaps and breaks up the outline.
const LAYER = { scale: 1.022, turn: 0.07 };
const lash = (u, v) => u > 0.67 && u < 0.86 && v > 0.62 && v < 0.96; // the woman's eyelashes are on the same texture
export function hair(mat, g) {
  const P = g.attributes.position, N = g.attributes.normal, uv = g.attributes.uv, n = P.count, box = new THREE.Box3().setFromBufferAttribute(P);
  const tall = box.max.y - box.min.y > 0.3, mid = new THREE.Vector3(0, box.max.y - 0.11, (box.max.z + box.min.z) / 2), p = new THREE.Vector3(), q = new THREE.Vector3(), out = new THREE.Vector3();
  const pos = new Float32Array(n * 6), nor = new Float32Array(n * 6), own = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(P, i); q.fromBufferAttribute(N, i).normalize(); own[i] = tall && lash(uv.getX(i), uv.getY(i)) ? 1 : 0;
    if (!own[i]) { out.subVectors(p, mid); if (out.y < 0) out.y *= 0.15; out.normalize(); if (q.dot(out) < 0) q.negate(); q.lerp(out, 0.65).normalize(); }
    p.toArray(pos, i * 3); q.toArray(nor, i * 3);
    p.sub(mid).multiplyScalar(LAYER.scale).applyAxisAngle(UP, tall ? LAYER.turn * 0.5 : LAYER.turn).add(mid).toArray(pos, (n + i) * 3); q.toArray(nor, (n + i) * 3);
  }
  const twice = a => { const b = new THREE.BufferAttribute(new a.array.constructor(n * 2 * a.itemSize), a.itemSize, a.normalized); for (let i = 0; i < n * 2; i++) for (let k = 0; k < a.itemSize; k++) b.array[i * a.itemSize + k] = a.array[(a.offset || 0) + (i % n) * (a.data?.stride || a.itemSize) + k]; return b; };
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.setAttribute(k, twice(g.attributes[k]));
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  const at = Array.from(g.index.array), more = []; for (let i = 0; i < at.length; i += 3) if (!own[at[i]]) more.push(at[i] + n, at[i + 1] + n, at[i + 2] + n);
  g.setIndex(at.concat(more));
  mat.color.setRGB(...HAIR);
  mat.userData.macro = shader => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nfloat strand = 0.0;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        strand = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)) / 0.02; diffuseColor.rgb *= mix(0.75, 1.7, saturate(strand * 0.5)) * (gl_FrontFacing ? 1.0 : 0.6);`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = nonPerturbedNormal = normalize(vNormal);') // the same from behind
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n reflectedLight.indirectSpecular *= 0.2;')
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
        float band(const in vec3 t, const in vec3 h, const in float k) { float c = dot(t, h); return pow(max(1.0 - c * c, 0.0), k); }
        void RE_Direct_Hair(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
          vec3 n = geometryNormal, down = -viewMatrix[1].xyz, t = normalize(down - n * dot(down, n) + vec3(0.001)), h = normalize(directLight.direction + geometryViewDir);
          float nl = dot(n, directLight.direction), lit = saturate((nl + 0.25) / 1.25), s = (strand - 1.0) * 0.12;
          reflectedLight.directDiffuse += lit * directLight.color * BRDF_Lambert(material.diffuseColor);
          reflectedLight.directSpecular += saturate(nl * 1.5 + 0.1) * directLight.color * (0.026 * band(normalize(t + n * (s + 0.08)), h, 90.0) + material.diffuseColor * 1.1 * band(normalize(t + n * (s - 0.12)), h, 22.0)) * saturate(0.3 + strand * 0.6);
        }
        #undef RE_Direct
        #define RE_Direct RE_Direct_Hair`);
  };
  mat.onBeforeCompile = s => mat.userData.macro(s);
  return mat;
}
const UP = new THREE.Vector3(0, 1, 0);
