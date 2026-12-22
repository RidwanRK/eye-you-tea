// Afternoon sky, sun, cascaded shadows, image-based light and haze.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { CSM } from 'three/addons/csm/CSM.js';

// Fixed morning sun: low in the east-south-east, warm, with long shadows. It lights the street gate,
// the front of the Five Fundamentals Gate and the fronts of the halls.
const ELEV = 31, AZIM = 128;
const HAZE = new THREE.Color(0xd9dcd6); // colour of the horizon, shared by sky and fog so they meet without an edge // azimuth clockwise from north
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
  u.turbidity.value = 2.6; u.rayleigh.value = 1.5; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.8;
  u.cloudCoverage.value = 0.36; u.cloudDensity.value = 0.35;
  // grade the physical sky: it is far brighter than the scene, so it burned out to white
  u.haze = { value: HAZE };
  sky.material.fragmentShader = sky.material.fragmentShader.replace('void main() {', 'uniform vec3 haze;\nvoid main() {').replace('gl_FragColor = vec4( texColor, 1.0 );', `
    vec3 sky3 = texColor * 0.66;
    sky3 = max( vec3( 0.0 ), mix( vec3( dot( sky3, vec3( 0.2126, 0.7152, 0.0722 ) ) ), sky3, 1.3 ) );
    float toSun = pow( max( cosTheta, 0.0 ), 5.0 );
    vec3 low = haze + vec3( 0.55, 0.3, 0.06 ) * toSun;
    sky3 = mix( sky3, low, smoothstep( 0.2, 0.0, direction.y ) );
    gl_FragColor = vec4( sky3, 1.0 );`);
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
  scene.environmentIntensity = 0.42;
  pmrem.dispose();

  const hemi = new THREE.HemisphereLight(0xdbe6f5, 0xb08a66, 0.75);
  scene.add(hemi);
  scene.fog = new THREE.FogExp2(HAZE.getHex(), 0.0009);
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
    lightIntensity: 4.0, lightNear: 1, lightFar: 2000, lightMargin: 220, shadowBias: -0.00025,
  });
  csm.fade = true;
  for (const l of csm.lights) { l.color.set(0xffe0b0); l.shadow.normalBias = 0.04; }
  // size the cascades again now that they fade (otherwise that only happened at the first resize), and keep the
  // far ones padded whenever they are sized
  const size = csm.updateFrustums.bind(csm);
  csm.updateFrustums = () => { size(); padFar(csm); };
  csm.updateFrustums();
  return csm;
}

// ---------------------------------------------------------------- drawing the far cascades less often
// The campus and the sun never move, so a far cascade's picture only changes when the view has moved far enough to
// shift it, or when people, bikes and cats move, and at a third of a metre per pixel a shadow one frame old cannot be
// told apart. So the first cascade, with the student's own shadow, is drawn every frame, and the far ones take turns:
// the second on even frames, the others sharing the odd ones, so that every frame does about the same work.
// Each far cascade is a little wider than its slice of the view needs, and is drawn at once when the view has moved
// further than that, so a map a frame or two old still covers everything on screen.
const PAD = 0.04;
function padFar(csm) {
  csm.lights.forEach((l, i) => {
    if (!i) return;
    const c = l.shadow.camera, w = (c.right - c.left) * PAD, h = (c.top - c.bottom) * PAD;
    c.left -= w; c.right += w; c.bottom -= h; c.top += h; c.updateProjectionMatrix();
  });
}
// After csm.update(), every frame. frame: a counter that goes up by one each frame.
export function scheduleCascades(csm, frame) {
  const n = csm.lights.length;
  csm.lights.forEach((l, i) => {
    if (!i) return;
    const s = l.shadow, c = s.camera, at = (l.userData.drawnAt ??= new THREE.Vector3(Infinity, 0, 0));
    const turn = i === 1 ? frame % 2 === 0 : frame % 2 === 1 && (frame >> 1) % (n - 2) === i - 2;
    const moved = at.distanceTo(l.position) > (c.right - c.left) * PAD * 0.5;
    s.autoUpdate = false;
    if (turn || moved) { s.needsUpdate = true; at.copy(l.position); }
  });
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
