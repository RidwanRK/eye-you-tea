// Faces: what light does to skin and eyes, on top of three.js's own material. The head's third texture (scripts/faces.js) says
// what is what: red: skin, green: roughness, blue: the eye.
// Light goes a little way into skin and comes out redder, so that a face does not go dark at a line, as plaster does, but
// through a warm band.
// The avatars came pale, with grey-green eyes and light brown hair. The students of IUT are mostly Bangladeshi: TONE, EYES and
// HAIR make them so, on every part of them alike (HAIR also colours the hair's own material, in src/character.js).
const TONE = 'vec3(0.53, 0.415, 0.34)', EYES = 'vec3(0.13, 0.055, 0.025)';
export const HAIR = [0.34, 0.3, 0.29];
// On the body, skin is told from clothes by its colour.
export function skin(mat) {
  const head = mat.name === 'head';
  mat.userData.macro = shader => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvec3 faceKind = vec3(0.0);')
      .replace('#include <map_fragment>', `#include <map_fragment>
        ${head ? 'faceKind = texture2D(roughnessMap, vRoughnessMapUv).rgb;' : `{ vec3 c = diffuseColor.rgb; float r = max(c.r, 0.001), g = c.g / r, b = c.b / r;
          faceKind.r = smoothstep(0.14, 0.3, c.r) * smoothstep(0.36, 0.42, g) * (1.0 - smoothstep(0.62, 0.68, g)) * smoothstep(0.12, 0.2, b) * (1.0 - smoothstep(0.5, 0.58, b)); }`}
          diffuseColor.rgb = mix(diffuseColor.rgb, pow(diffuseColor.rgb, vec3(1.06, 1.12, 1.14)) * ${TONE}, faceKind.r);
          ${head ? `{ vec2 p = vRoughnessMapUv; float iris = 1.0 - smoothstep(0.018, 0.0215, distance(p, vec2(0.2628, 0.931)));
            float mouth = step(p.x, 0.235) * step(0.58, p.y), hair = (1.0 - faceKind.r) * (1.0 - faceKind.b) * (1.0 - mouth); // the inside of the mouth stays as it is
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(${HAIR.join()}), hair);
            vec3 white = pow(diffuseColor.rgb, vec3(1.3)) * 0.62, brown = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)) * ${EYES} * 1.6;
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(white, brown, iris), faceKind.b); }` : ''}`)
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
