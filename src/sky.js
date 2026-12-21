// Afternoon sky, sun, cascaded shadows, image-based light and haze.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { CSM } from 'three/addons/csm/CSM.js';

// Fixed early-afternoon winter sun for Dhaka: just west of south, so the fronts of the buildings are lit.
const ELEV = 41, AZIM = 200; // azimuth clockwise from north
export const sunDir = new THREE.Vector3();
{
  const e = THREE.MathUtils.degToRad(ELEV), a = THREE.MathUtils.degToRad(AZIM);
  // map north = -z, east = +x
  sunDir.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).normalize();
}

export function createSky(renderer, scene) {
  const sky = new Sky();
  sky.scale.setScalar(1800);
  const u = sky.material.uniforms;
  u.turbidity.value = 6.5; u.rayleigh.value = 1.6; u.mieCoefficient.value = 0.006; u.mieDirectionalG.value = 0.82;
  u.sunPosition.value.copy(sunDir).multiplyScalar(1000);
  scene.add(sky);

  // Environment light from the sky itself (reflections in glass and water, soft fill).
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const sky2 = new Sky(); sky2.scale.setScalar(4500);
  Object.assign(sky2.material.uniforms.sunPosition.value, u.sunPosition.value);
  for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) sky2.material.uniforms[k].value = u[k].value;
  envScene.add(sky2);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(4000, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x5d6b4a }));
  ground.position.y = -5; envScene.add(ground);
  const env = pmrem.fromScene(envScene, 0.02).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.5;
  pmrem.dispose();

  const hemi = new THREE.HemisphereLight(0xe4e2dc, 0x8a6f58, 0.55);
  scene.add(hemi);
  scene.fog = new THREE.FogExp2(0xc4d0d8, 0.0012);
  return { sky, env, hemi };
}

export function createSun(scene, camera, preset) {
  const csm = new CSM({
    maxFar: preset.shadowFar, cascades: preset.cascades, mode: 'custom', parent: scene,
    // first cascade covers only ~22 m around the camera so the student's shadow stays crisp; the rest grow geometrically
    customSplitsCallback: (n, near, far, breaks) => {
      const first = Math.min(22, far);
      for (let i = 1; i <= n; i++) breaks.push(n === 1 ? 1 : (first * Math.pow(far / first, (i - 1) / (n - 1))) / far);
    },
    shadowMapSize: preset.shadowSize, lightDirection: sunDir.clone().negate(), camera,
    lightIntensity: 3.1, lightNear: 1, lightFar: 2000, lightMargin: 220, shadowBias: -0.00025,
  });
  csm.fade = true;
  for (const l of csm.lights) { l.color.set(0xfff1dc); l.shadow.normalBias = 0.04; }
  return csm;
}

// CSM rewrites onBeforeCompile; keep our own shader tweaks running too.
export function hookMaterial(csm, mat) {
  const mine = mat.userData.macro;
  csm.setupMaterial(mat);
  if (mine) {
    const theirs = mat.onBeforeCompile;
    mat.onBeforeCompile = (s, r) => { theirs.call(mat, s, r); mine(s); };
    mat.customProgramCacheKey = () => mat.name + '_csm_macro';
  }
  mat.needsUpdate = true;
}
