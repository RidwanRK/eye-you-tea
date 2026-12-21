// EYE YOU TEA: boot, screens, quality, and the frame loop.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { settings, saveSettings } from './settings.js';
import { PRESETS, lower } from './quality.js';
import { loadTextures, buildMaterials, M } from './materials.js';
import { createSky, createSun, hookMaterial } from './sky.js';
import { Batch } from './kit.js';
import { buildGround, buildWater } from './ground.js';
import { buildBuildings } from './buildings.js';
import { buildFans } from './cds.js';
import { buildInteriors } from './interiors.js';
import { buildFeatures, buildLamps } from './features.js';
import { buildVegetation } from './vegetation.js';
import { buildGarden } from './garden.js';
import { Collision } from './collision.js';
import { loadCharacter } from './character.js';
import { Bike } from './bike.js';
import { Player } from './player.js';
import { HUD } from './hud.js';
import { Net, cleanName, room } from './net.js';
import { copyState } from './sim.js';
import { Others, SHIRTS } from './others.js';
import { Cats } from './cats.js';
import { Fish } from './fish.js';
import { Ambience } from './audio.js';
import { GrassField } from './grass.js';
import { distToPoly, distToSeg, pointInPoly, isTouchOnly, nextFrame, clamp } from './util.js';

const $ = id => document.getElementById(id);
const show = (id, on = true) => $(id).classList.toggle('hidden', !on);
const bar = $('bar').firstElementChild, loadTxt = $('loadtxt');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SHORT = { ab1: 'Acad 1', ab2: 'Acad 2', ab3: 'Acad 3', north_hall: 'North Hall', south_hall: 'South Hall', ub_hall: 'UB Hall', mosque: 'Mosque', cafeteria: 'Cafeteria', auditorium: 'Auditorium', admin: 'Admin', students_centre: 'Gym', cds: 'CDS', female_hall: 'Female Hall', east_field: 'Field', gate5: 'Five Gates', main_gate: 'Main Gate', courts: 'Courts', tree_park: 'Tree Park' };

let grass = null, fans, rooms = [], cats, fish;
let renderer, scene, camera, composer, csm, water, vegGroup, data, landmarks, col, player, hud, character, bike, net, others;
let presetName, preset, state = 'loading', flyT = 0, trans = null, hintTimer = 0;
const audio = new Ambience();
const clock = new THREE.Timer();
const fpsWin = { t: 0, n: 0, low: 0 };

function progress(f, txt) { bar.style.width = `${Math.round(f * 100)}%`; if (txt) loadTxt.textContent = txt; }
function message(text) { show('loading', false); show('start', false); $('msgText').textContent = text; show('msg'); }
function toast(text, ms = 3500) { const t = $('toast'); t.textContent = text; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), ms); }

async function fetchJSON(url, tries = 0) {
  try { const r = await fetch(url); if (!r.ok) throw new Error(r.status); return await r.json(); }
  catch (e) { if (tries < 2) return fetchJSON(url, tries + 1); throw e; }
}

async function boot() {
  if (isTouchOnly()) return message('EYE YOU TEA needs a laptop or desktop with a keyboard and mouse.');
  const test = document.createElement('canvas').getContext('webgl2');
  if (!test) return message('This browser cannot show 3D graphics (WebGL2). Please open EYE YOU TEA in a current Chrome, Edge, Firefox or Safari 15+ on a laptop or desktop.');
  const checkWidth = () => show('notes', innerWidth < 1024); checkWidth(); addEventListener('resize', checkWidth);

  presetName = settings.quality === 'auto' ? (settings.resolved || 'medium') : settings.quality;
  preset = PRESETS[presetName];

  renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.info.autoReset = false;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * preset.scale);
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  $('view').appendChild(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); if (state === 'play') pause(); toast('Recovering graphics…', 6000); });
  renderer.domElement.addEventListener('webglcontextrestored', () => toast('Graphics recovered'));
  addEventListener('asset-missing', () => toast("Some details didn't load", 5000));

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 1700);

  progress(0.03, 'Loading campus map…');
  [data, landmarks] = await Promise.all([fetchJSON('./data/campus.json'), fetchJSON('./data/landmarks.json')]);
  for (const l of landmarks) { l.short = SHORT[l.id]; l.mini = !!SHORT[l.id]; }
  progress(0.1, 'Loading textures…');
  await loadTextures('1k', f => progress(0.1 + f * 0.4));
  buildMaterials(data);
  progress(0.52, 'Building campus…'); await nextFrame();

  const { sky } = createSky(renderer, scene);
  sky.userData.follow = true; scene.userData.sky = sky;
  col = new Collision();
  const batch = new Batch(100);
  buildGround(data, batch, col); progress(0.58); await nextFrame();
  const occ = buildBuildings(data, batch, col); progress(0.7); await nextFrame();
  col.addOccluders(occ);
  buildFeatures(data, batch, col); progress(0.76); await nextFrame();
  scene.add(batch.build(M));
  scene.add(buildLamps(data, M, col));
  fans = buildFans(data, M, reduceMotion); scene.add(fans);
  rooms = buildInteriors(data, col, M); for (const r of rooms) scene.add(r.group);
  cats = new Cats(data, M, reduceMotion); fish = new Fish(data, M, reduceMotion); scene.add(cats.group, fish.group);
  vegGroup = buildVegetation(data, M, col); scene.add(vegGroup); scene.add(buildGarden(data, M, col));
  progress(0.84, 'Bringing in the student…'); await nextFrame();
  character = await loadCharacter('./models/student.gltf', M);
  scene.add(character.root);
  bike = new Bike(); scene.add(bike.group);

  others = new Others(scene, camera, col, character, bike, m => { csm.setupMaterial(m); m.needsUpdate = true; });

  buildSurfaceGrid();
  setupQuality();
  if (settings.shirt === null) { settings.shirt = Math.floor(Math.random() * SHIRTS.length); saveSettings(); }
  character.wear(others.shirt(settings.shirt));
  hud = new HUD(landmarks, camera, col);
  startNet();
  player = new Player(camera, { col, spawn: data.spawn }, character, renderer.domElement, bike);
  player.onEvent = bikeSays;
  character.onStep = speed => audio.step(surfaceAt(player.x, player.y), speed);
  wireUI();
  progress(1, 'Ready');
  await nextFrame();
  show('loading', false); show('start');
  state = 'start';
  if (presetName !== 'low' && preset.tex === '2k') loadTextures('2k');
  addEventListener('resize', onResize);
  renderer.setAnimationLoop(frame);
  if (settings.quality === 'auto' && !settings.resolved) benchmark();
}

// ---------------------------------------------------------------- quality
function setupQuality() {
  if (csm) { csm.remove(); csm.dispose(); }
  csm = createSun(scene, camera, preset);
  for (const m of Object.values(M)) hookMaterial(csm, m);
  for (const r of [character.root, bike.group, others.group]) r.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) { csm.setupMaterial(m); m.needsUpdate = true; } });
  if (water) { scene.remove(water); water.geometry.dispose(); water.material.dispose(); }
  water = buildWater(data, preset, M); water.userData.noAO = true; scene.add(water);
  if (grass) { scene.remove(grass.mesh); grass = null; }
  if (presetName === 'ultra') { grass = new GrassField((x, y) => surfaceAt(x, y) === 'grass' && onCampus(x, y) && !inWaterOrBuilding(x, y)); csm.setupMaterial(grass.mat); grass.mat.needsUpdate = true; scene.add(grass.mesh); }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * preset.scale);
  scene.fog.density = 0.2 / preset.far + 0.00055;
  const w = innerWidth, h = innerHeight;
  const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: preset.msaa });
  if (composer) composer.dispose();
  composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(w, h);
  composer.addPass(new RenderPass(scene, camera));
  if (preset.ao > 0) {
    const ao = new GTAOPass(scene, camera, w, h);
    ao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: preset.ao < 1 ? 8 : 16 });
    ao.blendIntensity = 0.85;
    if (preset.ao < 1) { const set = ao.setSize.bind(ao); ao.setSize = (a, b) => set(Math.max(1, a >> 1), Math.max(1, b >> 1)); ao.setSize(w, h); }
    // leaf cards would otherwise cast square shading halos: leave them out of the shading pass
    const ov = ao._overrideVisibility.bind(ao);
    ao._overrideVisibility = () => { ov(); scene.traverse(o => { if (o.userData.noAO && o.visible) { o.visible = false; ao._visibilityCache.push(o); } }); };
    composer.addPass(ao);
  }
  composer.addPass(new OutputPass());
}

function applyPreset(name, why) {
  if (name === presetName) return;
  presetName = name; preset = PRESETS[name];
  setupQuality();
  if (preset.tex === '2k') loadTextures('2k'); else loadTextures('1k');
  if (why) toast(why);
}

async function benchmark() {
  const t0 = performance.now(); let n = 0;
  while (performance.now() - t0 < 3000) { await nextFrame(); n++; }
  const fps = n / 3;
  const pick = fps >= 52 ? 'high' : fps >= 30 ? 'medium' : 'low';
  settings.resolved = pick; saveSettings();
  if (settings.quality === 'auto') applyPreset(pick);
}

function watchFps(dt) {
  if (settings.quality !== 'auto' || state !== 'play') return;
  fpsWin.t += dt; fpsWin.n++;
  if (fpsWin.t >= 1) {
    const fps = fpsWin.n / fpsWin.t; fpsWin.t = 0; fpsWin.n = 0;
    fpsWin.low = fps < 25 ? fpsWin.low + 1 : 0;
    if (fpsWin.low >= 5 && presetName !== 'low') {
      fpsWin.low = 0; const q = lower(presetName); settings.resolved = q; saveSettings();
      applyPreset(q, `Running slowly, so quality is now ${PRESETS[q].name}. You can change this in Settings.`);
    }
  } else if (settings.quality !== 'auto') fpsWin.low = 0;
}

// ---------------------------------------------------------------- world queries
let surf = null;
function buildSurfaceGrid() {
  const c = document.createElement('canvas'); c.width = 700; c.height = 560;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000'; g.fillRect(0, 0, 700, 560);
  const tr = ([x, y]) => [x + 330, 260 - y];
  const poly = (ring, col) => { g.beginPath(); ring.forEach((p, i) => { const [a, b] = tr(p); i ? g.lineTo(a, b) : g.moveTo(a, b); }); g.closePath(); g.fillStyle = col; g.fill('evenodd'); };
  for (const p of data.paved) { g.beginPath(); for (const r of [p.outer, ...p.holes]) r.forEach((q, i) => { const [a, b] = tr(q); i ? g.lineTo(a, b) : g.moveTo(a, b); }); g.fillStyle = '#f00'; g.fill('evenodd'); }
  for (const c of data.courts) poly(c.slab, '#f00');
  for (const a of data.aprons) poly(a, '#f00');
  g.strokeStyle = '#f00'; for (const p of data.paths) { g.lineWidth = p.w + 0.6; g.beginPath(); p.pts.forEach((q, i) => { const [a, b] = tr(q); i ? g.lineTo(a, b) : g.moveTo(a, b); }); g.stroke(); }
  for (const b of data.buildings) if (['arcade', 'cafeteria', 'mosque', 'academic', 'admin', 'auditorium', 'student', 'link', 'longshed', 'medical'].includes(b.kind)) poly(b.poly, '#f00');
  surf = g.getImageData(0, 0, 700, 560).data;
}
function surfaceAt(x, y) {
  const i = Math.floor(x + 330), j = Math.floor(260 - y);
  if (!surf || i < 0 || j < 0 || i >= 700 || j >= 560) return 'grass';
  return surf[(j * 700 + i) * 4] > 128 ? 'brick' : 'grass';
}
const onCampus = (x, y) => pointInPoly(x, y, data.boundary);
function inWaterOrBuilding(x, y) {
  for (const w of data.water) if (pointInPoly(x, y, w)) return true;
  return col.blocked(x, y, 0.2);
}
function audioEnv() {
  let pond = Infinity; for (const w of data.water) pond = Math.min(pond, distToPoly(player.x, player.y, w));
  let road = Infinity; for (const r of data.roads) if (r.w > 6) for (let i = 0; i < r.pts.length - 1; i++) road = Math.min(road, distToSeg(player.x, player.y, ...r.pts[i], ...r.pts[i + 1]));
  let trees = 0; for (const t of data.trees) if (Math.abs(t[0] - player.x) < 25 && Math.abs(t[1] - player.y) < 25) trees++;
  for (const t of data.palms) if (Math.abs(t[0] - player.x) < 20 && Math.abs(t[1] - player.y) < 20) trees += 0.5;
  return { pond, road, trees };
}

// ---------------------------------------------------------------- screens and input
function bikeSays(r) {
  if (r === 'on') toast('W pedal · S brake · A D steer · Shift faster · E get off', 5000);
  else if (r === 'fast') toast('Slow down to get off', 1800);
  else if (r === 'blocked') toast('No room to get off here', 1800);
}
let promptOn = false;
function bikePrompt() { if (player.nearBike !== promptOn) { promptOn = player.nearBike; $('prompt').classList.toggle('show', promptOn); } }

// ---------------------------------------------------------------- other players
const onCampusNow = () => ['enter', 'play', 'pause'].includes(state);
function myState() {
  if (!onCampusNow()) return null;
  const b = bike, still = state === 'pause';
  return { name: settings.name, x: player.x, y: player.y, h: player.h, a: player.heading, v: still ? 0 : player.speed, ride: player.riding, steer: b.steer, lean: b.lean, ped: still ? 0 : b.pedalling, foot: b.footDown, shirt: settings.shirt };
}
function startNet() {
  net = new Net(myState); hud.peers = net.peers;
  const quietUntil = () => performance.now() < (startNet.t || Infinity) + 4000;
  net.onJoin = p => { if (onCampusNow() && !quietUntil()) toast(`${p.name} joined the campus`, 2500); };
  net.onLeave = p => { if (onCampusNow() && !quietUntil()) toast(`${p.name} left`, 2000); };
  setInterval(showOnline, 500); showOnline();
}
function showOnline() {
  const n = net.online, on = net.playing + (onCampusNow() ? 1 : 0), live = net.ready;
  $('online').classList.toggle('live', live);
  $('onlineTxt').textContent = live ? `${n} online now${n === 1 ? ' (just you)' : on ? `, ${on} on campus` : ''}` : net.connected ? 'Counting players…' : 'Connecting to other players…';
  $('who').textContent = live ? (on > 1 ? `${on} on campus` : 'You are alone here') : 'Offline: exploring alone';
  $('who').classList.toggle('live', live);
}

function startGame() {
  settings.name = cleanName($('name').value) || `Student ${100 + Math.floor(Math.random() * 900)}`; saveSettings();
  player.keys.clear(); document.activeElement?.blur?.(); startNet.t = performance.now();
  show('start', false); show('hud');
  audio.start(); audio.resume();
  state = 'enter';
  player.update(0);
  trans = { t: 0, from: camera.position.clone(), fromQ: camera.quaternion.clone() };
  lockPointer();
  hintTimer = 10; $('hint').style.opacity = 1;
}

function lockPointer() {
  const el = renderer.domElement;
  try {
    const p = el.requestPointerLock && el.requestPointerLock();
    if (p && p.catch) p.catch(() => { player.dragLook = true; showLookHint(); });
  } catch (e) { player.dragLook = true; showLookHint(); }
}
function showLookHint() { $('look').textContent = 'Drag with the mouse to look around'; show('look'); setTimeout(() => show('look', false), 4000); }

function pause() {
  if (state !== 'play' && state !== 'enter') return;
  state = 'pause'; player.enabled = false; player.keys.clear(); audio.suspend();
  show('pause'); $('btnResume').focus();
  if (document.pointerLockElement) document.exitPointerLock();
}
function resume() {
  closePanels(); show('pause', false);
  state = 'play'; player.enabled = true; audio.resume(); lockPointer();
}
function closePanels() { for (const id of ['settings', 'controls', 'credits']) show(id, false); }

function wireUI() {
  $('name').value = settings.name;
  $('startForm').onsubmit = e => { e.preventDefault(); if (state === 'start') startGame(); };
  if (room !== 'main') { $('roomTxt').textContent = `Room: ${room}`; show('roomTxt'); }
  $('btnResume').onclick = resume;
  $('btnRespawn').onclick = () => { player.respawn(); resume(); };
  const open = id => () => { show(id); fillSettings(); const b = $(id).querySelector('button'); b && b.focus(); };
  for (const [b, id] of [['btnSettings', 'settings'], ['btnSettings2', 'settings'], ['btnControls', 'controls'], ['btnControls2', 'controls'], ['btnCredits', 'credits'], ['btnCredits2', 'credits']]) $(b).onclick = open(id);
  document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => { closePanels(); (state === 'pause' ? $('btnResume') : $('btnStart')).focus(); });
  $('setQuality').onchange = e => { settings.quality = e.target.value; saveSettings(); applyPreset(settings.quality === 'auto' ? (settings.resolved || 'medium') : settings.quality); };
  $('setSens').oninput = e => { settings.sens = +e.target.value; saveSettings(); };
  $('setInvert').onchange = e => { settings.invertY = e.target.checked; saveSettings(); };
  $('setLabels').onchange = e => { settings.labels = e.target.checked; saveSettings(); hud.setLabels(settings.labels); };
  $('setVol').oninput = e => { settings.volume = +e.target.value; settings.muted = settings.volume === 0; saveSettings(); audio.applyVolume(); };
  hud.setLabels(settings.labels);
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && state === 'play' && !player.dragLook) pause();
  });
  renderer.domElement.addEventListener('click', () => { if (state === 'play' && !document.pointerLockElement && !player.dragLook) lockPointer(); });
  addEventListener('keydown', e => {
    if (e.code === 'Escape') { if (state === 'play' || state === 'enter') pause(); else if (state === 'pause' && !panelsOpen()) resume(); else closePanels(); }
    if (state !== 'play') return;
    if (e.code === 'KeyE' && !e.repeat) player.use();
    if (e.code === 'KeyL') { settings.labels = !settings.labels; saveSettings(); hud.setLabels(settings.labels); toast(settings.labels ? 'Labels on' : 'Labels off', 1500); }
    if (e.code === 'KeyN') { settings.muted = !settings.muted; saveSettings(); audio.applyVolume(); toast(settings.muted ? 'Sound off' : 'Sound on', 1500); }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
}
const panelsOpen = () => ['settings', 'controls', 'credits'].some(id => !$(id).classList.contains('hidden'));
function fillSettings() {
  $('setQuality').value = settings.quality; $('setSens').value = settings.sens; $('setInvert').checked = settings.invertY;
  $('setLabels').checked = settings.labels; $('setVol').value = settings.muted ? 0 : settings.volume;
}

function onResize() {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
  csm && csm.updateFrustums();
}

// ---------------------------------------------------------------- loop
function flyover(dt) {
  if (!reduceMotion) flyT += dt;
  // a slow drift round the ponds and the mosque, starting with the sun behind the camera
  const a = -0.95 + Math.sin(flyT * 0.03) * 0.75, R = 175;
  camera.position.set(45 + Math.cos(a) * R, 46, -(-15 + Math.sin(a) * R));
  // on wide windows the text sits on the left, so aim left of the mosque to keep it in view on the right
  const side = innerWidth > 900 ? 38 : 0;
  camera.lookAt(45 + Math.sin(a) * side, 20, 15 + Math.cos(a) * side);
}

function frame() {
  renderer.info.reset();
  clock.update();
  // movement follows the real clock even when frames are slow, so a weak computer is not a slow player
  const real = Math.min(clock.getDelta(), 0.25), dt = Math.min(real, 0.05);
  if (state === 'start') flyover(dt);
  else if (state === 'enter') {
    player.updateCamera(dt);
    const to = camera.position.clone(), toQ = camera.quaternion.clone();
    trans.t += real / (reduceMotion ? 0.01 : 2.4);
    const k = clamp(trans.t, 0, 1), e = k * k * (3 - 2 * k);
    camera.position.lerpVectors(trans.from, to, e); camera.quaternion.slerpQuaternions(trans.fromQ, toQ, e);
    hud.update(player, dt);
    if (k >= 1) { state = 'play'; player.enabled = true; }
  } else if (state === 'play') {
    player.update(real);
    hud.update(player, dt);
    bikePrompt();
    audio.update(dt, { ...audioEnv(), roll: player.riding ? player.speed : 0 });
    if (hintTimer > 0 && (hintTimer -= dt) <= 0) $('hint').style.opacity = 0;
    watchFps(dt);
  }
  others.update(dt, net.peers, onCampusNow());
  if (grass && player) grass.update(player.x, player.y);
  fans.userData.turn(dt, camera.position.x, -camera.position.z);
  for (const r of rooms) { // furnished rooms are drawn, and their fans turn, only when you are close by
    r.group.visible = Math.hypot(camera.position.x - r.x, -camera.position.z - r.y) < r.reach && camera.position.y < 25;
    if (r.group.visible && r.spin && !reduceMotion) r.spin(dt);
  }
  cats.update(dt, camera.position, player); fish.update(dt, camera.position, player, state === 'play');
  scene.userData.sky.position.copy(camera.position);
  csm.update();
  composer.render(dt);
}

// small hook used for automated screenshots during development
window.EYT = {
  warp(x, y, heading) { Object.assign(player.sim, { x, y, h: 0, vx: 0, vy: 0, vz: 0, heading: heading ?? player.sim.heading }); player.prev = copyState(player.sim); },
  go(x, y, yaw, pitch = 0.3, dist = 5) { this.warp(x, y, yaw + Math.PI); player.yaw = yaw; player.pitch = pitch; player.dist = player.zoom = player.camDist = dist; state = 'play'; player.enabled = true; show('start', false); show('hud'); player.update(0.016); },
  view(px, py, ph, tx, ty, th) { state = 'shot'; show('start', false); show('hud', false); camera.position.set(px, ph, -py); camera.lookAt(tx, th, -ty); },
  quality: n => applyPreset(n), info: () => ({ preset: presetName, calls: renderer.info.render.calls, tris: renderer.info.render.triangles }),
  walk(code, on = true) { on ? player.keys.add(code) : player.keys.delete(code); player.enabled = true; },
  get player() { return player; }, get bike() { return bike; }, get character() { return character; }, get net() { return net; }, get others() { return others; }, get state() { return state; },
};

boot().catch(e => { console.error(e); message('Something went wrong while building the campus. Please reload the page.'); });
