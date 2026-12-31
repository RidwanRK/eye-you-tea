// EYE YOU TEA: boot, screens, quality, and the frame loop.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { settings, saveSettings } from './settings.js';
import { PRESETS, lower } from './quality.js';
import { loadTextures, buildMaterials, M } from './materials.js';
import { createSky, createSun, hookMaterial, scheduleCascades } from './sky.js';
import { buildWater } from './ground.js';
import { buildWorld } from './world.js';
import { FreeRoam } from './modes/free-roam.js';
import { Pillion } from './modes/pillion.js';
import { Sitting } from './modes/sitting.js';
import { Petting } from './modes/petting.js';
import { Emotes } from './emote-wheel.js';
import { CLIMB } from './emotes.js';
import { parkedOf } from '../shared/parked.js';
import { Shop } from './shop.js';
import { Fights } from './fights.js';
import { Fallen } from './modes/fallen.js';
import { Collision } from '../shared/collision.js';
import { loadCharacter } from './character.js';
import { loadMotion } from './motion.js';
import { LOOKS, COLOURS, lookOf, dressed } from './looks.js';
import { Motorbike } from './motorbike.js';
import { Bike } from './bike.js';
import { Player } from './player.js';
import { HUD } from './hud.js';
import { Net, cleanName, room } from './net.js';
import { copyState } from '../shared/sim.js';
import { Others, SHIRTS } from './others.js';
import { Chat } from './chat.js';
import { Games } from './games/plaza-games.js';
import { Ambience } from './audio.js';
import { GrassField } from './grass.js';
import { Perf, median } from './perf.js';
import { asset } from './assets.js';
import { runBench, benchRequest } from './bench.js';
import { distToPoly, distToSeg, pointInPoly, isTouchOnly, nextFrame, clamp } from './util.js';
import { groundAt } from './terraces.js';

const $ = id => document.getElementById(id);
const show = (id, on = true) => $(id).classList.toggle('hidden', !on);
const bar = $('bar').firstElementChild, loadTxt = $('loadtxt');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SHORT = { ab1: 'Acad 1', ab2: 'Acad 2', ab3: 'Acad 3', north_hall: 'North Hall', south_hall: 'South Hall', ub_hall: 'UB Hall', mosque: 'Mosque', cafeteria: 'Cafeteria', auditorium: 'Auditorium', admin: 'Admin', students_centre: 'Gym', cds: 'CDS', rocket: 'Rocket', female_hall: 'Female Hall', east_field: 'Field', gate5: 'Five Gates', main_gate: 'Main Gate', courts: 'Courts', tree_park: 'Tree Park' };

let grass = null, fans, rooms = [], cats, fish;
let renderer, scene, camera, composer, csm, water, vegGroup, data, landmarks, col, player, hud, character, bike, cycle, net, others, chat, freeRoam, games, pillion, sitting, emotes, shop, petting, fights;
let presetName, preset, state = 'loading', flyT = 0, trans = null, mode = null, perf, benching = false, frameNo = 0, compiling = 0;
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
  perf = new Perf(renderer, () => ({ preset: presetName, shown: others?.shown.size ?? 0, known: net?.peers.size ?? 0, net: net?.stats, via: net?.via }));
  perf.watch('shadow', renderer.shadowMap);
  renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); if (state === 'play') pause(); toast('Recovering graphics…', 6000); });
  renderer.domElement.addEventListener('webglcontextrestored', () => toast('Graphics recovered'));
  addEventListener('asset-missing', () => toast("Some details didn't load", 5000));

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 1700);

  progress(0.03, 'Loading campus map…');
  [data, landmarks] = await Promise.all([fetchJSON(asset('data/campus.json')), fetchJSON(asset('data/landmarks.json'))]);
  for (const l of landmarks) { l.short = SHORT[l.id]; l.mini = !!SHORT[l.id]; }
  progress(0.1, 'Loading textures…');
  await loadTextures('1k', f => progress(0.1 + f * 0.4));
  buildMaterials(data);
  progress(0.52, 'Building campus…'); await nextFrame();

  const { sky } = createSky(renderer, scene);
  sky.userData.follow = true; scene.userData.sky = sky;
  col = new Collision();
  const world = await buildWorld(data, col, M, { still: reduceMotion, step: async f => { progress(f); await nextFrame(); } });
  ({ fans, rooms, cats, fish, vegetation: vegGroup } = world);
  scene.add(world.batch, world.lamps, fans); for (const r of rooms) scene.add(r.group);
  scene.add(cats.group, fish.group, vegGroup, world.garden);
  progress(0.84, 'Bringing in the student…'); await nextFrame();
  character = await loadCharacter(await loadMotion(asset('models/motion.bin')));
  character.prepare = useSun;
  scene.add(character.root);
  bike = new Motorbike(); cycle = new Bike(bike.mats); scene.add(bike.group, cycle.group); // mine, to choose from

  others = new Others(scene, camera, col, character, bike, useSun);

  buildSurfaceGrid();
  setupQuality();
  if (settings.shirt === null) { settings.shirt = dressed(Math.floor(Math.random() * LOOKS.length), Math.floor(Math.random() * SHIRTS.length)); saveSettings(); }
  await dress();
  hud = new HUD(landmarks, camera, col);
  startNet();
  player = new Player(camera, { col, spawn: data.spawn, rides: data.rides }, character, renderer.domElement, { motorbike: bike, cycle });
  mode = new FreeRoam({ player, hud, audio, toast, $, audioEnv }); // what happens while you play: see src/modes/
  chat = new Chat({ net, others, player, $ });
  freeRoam = mode;
  // the mini-games: the glass bridge over the plaza, penalties, cricket nets and fishing (src/games/)
  games = new Games({ fish, scene, camera, net, player, others, hud, audio, audioEnv, toast, $, col, character, setMode, freeRoam, getMode: () => mode, useSun, wake });
  // riding on the back of someone else's motorbike
  pillion = new Pillion({ net, player, others, hud, audio, audioEnv, toast, $, col, games, setMode, getMode: () => mode, freeRoam });
  freeRoam.g.pillion = games.g.pillion = pillion;
  sitting = new Sitting({ net, player, hud, audio, audioEnv, toast, $, col, games, pillion, setMode, getMode: () => mode, freeRoam });
  freeRoam.g.sitting = games.g.sitting = sitting;
  // petting the campus cats
  petting = new Petting({ cats, player, hud, audio, audioEnv, toast, col, games, pillion, sitting, setMode, getMode: () => mode, freeRoam });
  freeRoam.g.petting = games.g.petting = petting; others.cats = cats;
  // the shopkeepers in the CDS and the Rocket, and the coins won in the mini-games to pay them with
  shop = new Shop({ net, scene, camera, player, others, character, hud, audio, audioEnv, toast, $, games, data, useSun, setMode, getMode: () => mode, freeRoam });
  shop.g.sitting = sitting; freeRoam.g.shop = games.g.shop = shop;
  emotes = new Emotes({ player, sitting, $, setMode, getMode: () => mode, freeRoam });
  // blows, crashes and life
  const fallen = new Fallen({ player, hud, audio, audioEnv, col, sfx: games.sfx, setMode, freeRoam });
  fights = new Fights({ net, player, others, games, shop, emotes, fallen, pillion, col, toast, $, setMode, getMode: () => mode, freeRoam, breakable: [pillion, sitting, petting, shop] });
  shop.g.fights = fights;
  // other explorers to bump into: those near, on the same level, and not in a game alone (it is theirs, and the next to
  // play it stands where they do), nor lying on the ground
  player.crowd = () => { if (games.packed()) return []; const out = []; for (const p of net.peers.values()) if (p.play && p.s && !p.s.solo && !pillion.isPassenger(p.id) && Math.abs(p.s.h - player.sim.h) < 1.2) { if (p.s.down) continue; p.s.id = p.id; out.push(p.s); } return out; };
  net.parked = () => parkedOf(player.sim, data.rides);
  player.onBump = hit => audio.bump(hit);
  character.onStep = speed => audio.step(surfaceAt(player.x, player.y), speed);
  wireUI();
  progress(0.95, 'Preparing graphics…');
  await prepareShaders();
  progress(1, 'Ready');
  await nextFrame();
  show('loading', false); show('start');
  state = 'start';
  useTextures(preset.tex);
  addEventListener('resize', onResize);
  renderer.setAnimationLoop(frame);
  // Keep the game on this computer for the next visit and for playing offline (build/service-worker.js).
  // The worker is registered under the name of this build's code file (which changes whenever anything in the build
  // does), so opening a new version of the game installs the new worker, and its copy of the old version is cleared
  // away. Asking an installed worker to update() did not work reliably in Chrome; a changed address always does.
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    const build = new URL(import.meta.url).pathname.split('/').pop();
    navigator.serviceWorker.register(`./sw.js?build=${encodeURIComponent(build)}`, { updateViaCache: 'none' }).catch(e => console.warn('no offline copy:', e));
  }
  const asked = benchRequest();
  if (asked) runBench(benchGame(), asked);
  else if (settings.quality === 'auto' && !settings.resolved) benchmark();
}

// ---------------------------------------------------------------- quality
// Everything made for the previous preset is given back to the graphics card here: before, nothing was, and each
// change of preset left its shadow maps (on Ultra four of 4096 px), shading buffers and pond reflection behind, until a
// laptop sharing its memory with the graphics chip slowed to a crawl.
function setupQuality() {
  if (csm) { csm.remove(); for (const l of csm.lights) l.dispose(); csm.dispose(); }
  csm = createSun(scene, camera, preset);
  for (const m of Object.values(M)) useSun(m);
  for (const r of [character.root, bike.group, cycle.group, others.group, games?.glass.group, games?.sports.group, shop?.group].filter(Boolean)) r.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) useSun(m); });
  for (const m of character.materials()) useSun(m); // people not on screen just now, and clothes nobody is wearing
  if (water) { scene.remove(water); water.material.uniforms?.mirrorSampler?.value.renderTarget?.dispose(); water.geometry.dispose(); water.material.dispose(); }
  water = buildWater(data, preset, M); water.userData.noAO = true; scene.add(water);
  if (grass) { scene.remove(grass.mesh); grass.mesh.geometry.dispose(); grass.mesh.dispose(); grass.mat.dispose(); grass = null; }
  if (presetName === 'ultra') { grass = new GrassField((x, y) => surfaceAt(x, y) === 'grass' && onCampus(x, y) && !inWaterOrBuilding(x, y), (x, y) => groundAt(data, x, y)); useSun(grass.mat); scene.add(grass.mesh); }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * preset.scale);
  others.limit = preset.players;
  scene.fog.density = 0.2 / preset.far + 0.00055;
  const w = innerWidth, h = innerHeight;
  const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: preset.msaa });
  if (composer) { for (const pass of composer.passes) pass.dispose?.(); composer.dispose(); }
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
    // The shading pass draws the scene again for its normals, and three.js would redraw every shadow map with it:
    // twice the shadow work for nothing, as the main view has just drawn them (the pond reflection skips them likewise)
    const aoRender = ao.render.bind(ao);
    ao.render = (...a) => { const sm = renderer.shadowMap, was = sm.autoUpdate; sm.autoUpdate = false; try { return aoRender(...a); } finally { sm.autoUpdate = was; } };
    perf.watch('ao', ao);
    composer.addPass(ao);
  }
  composer.addPass(new OutputPass());
}

// Point a material at the current sun (its shadow cascades). Shaders compiled for the previous sun are thrown away
// first: three.js keeps one per material and setting, and coming back to a setting used before brings back the
// previous sun's values with it. With other players around, that broke every frame after a change of preset (a shirt
// dyed under Low, then worn under Medium). Only the compiled shaders go; the material and its textures stay.
const sunOf = new WeakMap(); // not in userData: cloning a material copies that as JSON (the dyed shirts are clones)
// What happens while you play: free roam, or a mini-game that takes over the keys (src/modes/).
function setMode(m) { if (m === mode) return; mode.exit(); mode = m; mode.enter(); }

// My character as chosen on the start screen.
async function dress() { await character.become(lookOf(settings.shirt)); character.clothe(character, settings.shirt); }

function useSun(m) {
  if (sunOf.get(m) === csm) return;
  sunOf.set(m, csm); m.dispose(); hookMaterial(csm, m);
}

function applyPreset(name, why) {
  if (name === presetName) return Promise.resolve();
  presetName = name; preset = PRESETS[name];
  setupQuality();
  if (why) toast(why);
  return Promise.all([prepareShaders(), useTextures(preset.tex)]);
}

// Compile every material's shaders before they are needed: rooms not yet walked into, the other preset's shadows.
// The browser compiles them side by side without blocking the page where it can (KHR_parallel_shader_compile), and
// the view holds still meanwhile (see frame()), instead of stuttering through them one by one while you play.
// They have to be compiled as the frame draws them: into the composer's buffer (no tone mapping, linear colour), not to
// the screen. Compiled for the screen, they were all the wrong variants, and the real ones were still compiled one by
// one in the middle of play (on Ultra for several seconds).
async function prepareShaders() {
  compiling++;
  try {
    const target = renderer.getRenderTarget();
    renderer.setRenderTarget(composer.readBuffer);
    const done = renderer.compileAsync(scene, camera); // starts compiling at once, for the target set now
    renderer.setRenderTarget(target);
    await done;
  } catch (e) { console.warn('shaders were not compiled ahead', e); } finally { compiling--; }
}
// Swap the texture set only when the resolution changes, one swap at a time so a slow one cannot land last.
let texRes = '1k', texReady = Promise.resolve();
function useTextures(res) {
  if (res !== texRes) { texRes = res; texReady = texReady.then(() => loadTextures(res)); }
  return texReady;
}

// First visit with quality on Auto: the start screen (the whole campus from above, as heavy a view as any) is drawn on
// Medium; once the first frames have settled, 3 s are measured and the preset picked from the time a frame takes.
// Where the browser can time the graphics card, its time counts, as the frame rate stops at the screen's refresh rate
// and would hide the headroom. On a Radeon 780M Medium takes about 11.7 ms there and High about 1.45 times as long, so
// High needs Medium at 10.5 ms or less to keep 60 fps. Ultra is never picked by itself.
async function benchmark() {
  const settled = performance.now() + 1500;
  while (performance.now() < settled || document.hidden || state !== 'start' && state !== 'play') await nextFrame();
  perf.record(); const t0 = performance.now();
  while (performance.now() - t0 < 3000) await nextFrame();
  const r = perf.stop();
  if (!r || r.frames.length < 20) return; // the tab went to the background: try again on the next visit
  const gpu = r.gpu.length >= 10 ? Math.max(median(r.gpu), median(r.cpu)) : null, cost = gpu ?? median(r.frames);
  const pick = gpu !== null ? (cost <= 10.5 ? 'high' : cost <= 22 ? 'medium' : 'low') : (cost <= 19 ? 'high' : cost <= 33 ? 'medium' : 'low');
  settings.resolved = pick; saveSettings();
  if (settings.quality === 'auto' && !benching) applyPreset(pick);
}

function watchFps(dt) {
  if (settings.quality !== 'auto' || state !== 'play' || benching) return;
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
  { const [a, b] = tr([data.kiosk.x, data.kiosk.y]); g.beginPath(); g.arc(a, b, 3.6, 0, 7); g.fill(); } // the steps round the Rocket
  g.strokeStyle = '#f00'; for (const p of data.paths) { g.lineWidth = p.w + 0.6; g.beginPath(); p.pts.forEach((q, i) => { const [a, b] = tr(q); i ? g.lineTo(a, b) : g.moveTo(a, b); }); g.stroke(); }
  for (const t of data.terraces) poly(t.ring, t.top === 'grass' ? '#000' : '#f00'); // the raised promenade and apron are paved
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

// The nearest open spot to a landmark where someone could stand: outside buildings and ponds, clear of walls, at
// ground level, paved if possible. Searched in rings, so it follows the world as it changes.
function openSpotNear(id) {
  const l = landmarks.find(m => m.id === id); if (!l) return null;
  const free = (x, y) => onCampus(x, y) && !data.water.some(w => pointInPoly(x, y, w)) && !data.buildings.some(b => b.poly && pointInPoly(x, y, b.poly)) && !col.blocked(x, y, 0.8) && col.floor(x, y, 0.5) < 0.05;
  for (const paved of [true, false]) for (let r = 6; r <= 80; r += 2) for (let k = 0; k < 36; k++) {
    const a = (k / 36) * Math.PI * 2, x = l.x + Math.cos(a) * r, y = l.y + Math.sin(a) * r;
    if ((!paved || surfaceAt(x, y) === 'brick') && free(x, y)) return { x, y, face: Math.atan2(-(l.x - x), l.y - y) }; // face: the camera turned towards the landmark
  }
  return null;
}

// ---------------------------------------------------------------- screens and input

// ---------------------------------------------------------------- other players
const onCampusNow = () => ['enter', 'play', 'pause'].includes(state);
function myState() {
  if (!onCampusNow()) return null;
  const b = player.bike, still = state === 'pause';
  return { name: settings.name, x: player.x, y: player.y, h: player.h, a: player.heading, v: still ? 0 : player.speed, ride: player.riding, cycle: player.riding && b.kind === 'cycle', solo: !!games?.sports.playing(), steer: b.steer, lean: b.lean, thr: still ? 0 : b.throttle, foot: b.footDown, shirt: settings.shirt, aboard: !!pillion?.aboard, sit: !!sitting?.on, emote: player.sim.climb ? CLIMB : player.emote, food: shop?.holding || 0, arm: fights?.inHand || 0, down: !!fights?.down };
}
function startNet() {
  net = new Net(myState); hud.peers = net.peers;
  const quietUntil = () => performance.now() < (startNet.t || Infinity) + 4000;
  net.onJoin = p => { if (onCampusNow() && !quietUntil() && !games?.playing()) toast(`${p.name} joined the campus`, 2500); };
  net.onLeave = p => { if (onCampusNow() && !quietUntil() && !games?.playing()) toast(`${p.name} left`, 2000); };
  net.onNotice = text => toast(text, 8000);
  setInterval(showOnline, 500); showOnline();
}
function showOnline() {
  const n = net.online, on = net.playing + (onCampusNow() ? 1 : 0), live = net.ready;
  $('online').classList.toggle('live', live);
  $('onlineTxt').textContent = live ? `${n} online now${n === 1 ? ' (just you)' : on ? `, ${on} on campus` : ''}` : net.connected ? 'Counting players…' : 'Connecting to other players…';
  $('who').textContent = live ? (on > 1 ? `${on} on campus` : 'You are alone here') : 'Offline: exploring alone';
  $('who').classList.toggle('live', live);
}

// What there is to do on campus. Every browser gets it once, between the start screen and the campus (settings.guided),
// those that played before there was one too; after that it is in both menus. entering: its button goes on into the campus,
// and is on the second page only, so that nobody goes in before seeing both.
let guideEntering = false;
function openGuide(entering) {
  guideEntering = entering;
  show('guide'); show('btnGuideGo', entering); show('btnGuideClose', !entering);
  turnGuide(0); $(entering ? 'btnGuideNext' : 'btnGuideClose').focus({ preventScroll: true });
}
// Its two pages: the arrow at the side, or the arrow keys, go from one to the other.
function turnGuide(page) {
  const had = [$('btnGuidePrev'), $('btnGuideNext'), $('btnGuideGo')].includes(document.activeElement);
  if (page === 1 && !settings.guided) { settings.guided = true; saveSettings(); } // seen it all: closing it on the first page does not count
  $('guide').querySelectorAll('ul').forEach((ul, i) => ul.classList.toggle('off', i !== page));
  show('btnGuidePrev', page === 1); show('btnGuideNext', page === 0); $('guidePage').textContent = `Page ${page + 1} of 2`;
  $('btnGuideGo').classList.toggle('off', page === 0);
  $('guide').querySelector('.box').scrollTop = 0; if (had) $(!page ? 'btnGuideNext' : guideEntering ? 'btnGuideGo' : 'btnGuidePrev').focus({ preventScroll: true });
}

function startGame() {
  closePanels();
  settings.name = cleanName($('name').value) || `Student ${100 + Math.floor(Math.random() * 900)}`; saveSettings();
  player.keys.clear(); document.activeElement?.blur?.(); startNet.t = performance.now();
  show('start', false); show('hud');
  audio.start(); audio.resume();
  state = 'enter';
  player.update(0);
  trans = { t: 0, from: camera.position.clone(), fromQ: camera.quaternion.clone() };
  lockPointer();
  mode.enter();
  toast('Your motorbike and bicycle are parked by the campus map, down the road', 7000);
}

// Asks the browser for the mouse. Browsers turn that down for a second or so after Esc has let go of it, and without a
// recent click or key press: so it is asked for again for a while (lockFailed), and by the next click or key. Until it is
// granted, dragging looks around; that is also what is left where the mouse cannot be captured at all.
let lockUntil = 0, lockTimer = 0, lockWorks = false; // ask again until then (ms), the next asking, whether it has ever been granted
function lockPointer() { lockUntil = performance.now() + 2500; askLock(); }
function askLock() {
  clearTimeout(lockTimer);
  if (document.pointerLockElement || (state !== 'play' && state !== 'enter')) return;
  const el = renderer.domElement;
  if (!el.requestPointerLock) { lockUntil = 0; lockFailed(); return; }
  try { el.requestPointerLock()?.catch?.(() => {}); } catch { lockFailed(); } // a refusal also comes as pointerlockerror
}
function lockFailed() {
  if (document.pointerLockElement || (state !== 'play' && state !== 'enter')) return;
  const first = !player.dragLook; player.dragLook = true;
  clearTimeout(lockTimer);
  if (performance.now() < lockUntil) lockTimer = setTimeout(askLock, 250);
  else if (lockWorks) { $('look').textContent = 'Click to look around'; show('look'); setTimeout(() => show('look', false), 4000); }
  if (first && !lockWorks) showLookHint();
}
function showLookHint() { $('look').textContent = 'Drag with the mouse to look around'; show('look'); setTimeout(() => show('look', false), 4000); }

function pause() {
  if (state !== 'play' && state !== 'enter') return;
  chat.close(); emotes.close(); state = 'pause'; player.enabled = false; player.keys.clear(); audio.suspend();
  show('pause'); $('btnResume').focus();
  if (document.pointerLockElement) document.exitPointerLock();
}
function resume() {
  closePanels(); show('pause', false);
  state = 'play'; player.enabled = true; audio.resume(); lockPointer();
}
// back into play from the pause menu, by the game itself (a match of the glass bridge has been called). The browser gives
// the mouse only to a click, so that is left for the next one.
function wake() {
  if (state !== 'pause' || document.hidden) return;
  closePanels(); show('pause', false); state = 'play'; player.enabled = true; audio.resume();
  if (!player.dragLook) { $('look').textContent = 'Click to look around'; show('look'); setTimeout(() => show('look', false), 4000); }
}
const PANELS = ['guide', 'settings', 'controls', 'credits'];
function closePanels() { for (const id of PANELS) show(id, false); }

// Who to be, a face each, and under them the outfits of that one: on the start screen only, not once you are on campus.
function picker(box) {
  const choice = (into, name, title, image, at, shirt) => {
    const el = document.createElement('label'), r = Object.assign(document.createElement('input'), { type: 'radio', name: `${box.id}-${name}` }), pic = document.createElement('span');
    r.setAttribute('aria-label', title); el.title = title; pic.style.backgroundImage = `url("${asset(image)}")`; pic.style.backgroundPosition = at;
    r.onchange = () => { settings.shirt = shirt(); saveSettings(); dress(); step(); };
    el.append(r, pic); into.append(el); return r;
  };
  const across = (i, n) => `${i / (n - 1) * 100}%`, faces = LOOKS.map((l, i) => choice(box, 'look', l.name, 'models/faces.webp', `${across(i, LOOKS.length)} 0`, () => dressed(i, settings.shirt)));
  const rows = LOOKS.map((l, i) => { const row = document.createElement('div'); row.className = 'outfits'; box.append(row); return { row, all: l.outfits.map((o, k) => choice(row, `outfit${i}`, o.name, 'models/outfits.webp', `${across(k, COLOURS)} ${across(i, LOOKS.length)}`, () => dressed(i, k))) }; });
  const step = () => { const look = lookOf(settings.shirt); faces[look].checked = true; rows.forEach(({ row, all }, i) => { row.style.display = i === look ? '' : 'none'; all[settings.shirt % COLOURS].checked = true; }); };
  step();
}

function wireUI() {
  $('name').value = settings.name;
  picker($('looks'));
  $('startForm').onsubmit = e => { e.preventDefault(); if (state !== 'start') return; if (settings.guided) startGame(); else openGuide(true); };
  $('btnGuideGo').onclick = () => { if (state === 'start') startGame(); };
  $('btnGuidePrev').onclick = () => turnGuide(0); $('btnGuideNext').onclick = () => turnGuide(1);
  $('btnGuide').onclick = $('btnGuide2').onclick = () => openGuide(false);
  if (room !== 'main') { $('roomTxt').textContent = `Room: ${room}`; show('roomTxt'); }
  $('btnResume').onclick = resume;
  $('btnRespawn').onclick = () => { if (fights.out) { resume(); return; } if (mode !== freeRoam) { player.mask = 0; setMode(freeRoam); } player.respawn(); resume(); };
  const open = id => () => { show(id); fillSettings(); const b = $(id).querySelector('button'); b && b.focus(); };
  for (const [b, id] of [['btnSettings', 'settings'], ['btnSettings2', 'settings'], ['btnControls', 'controls'], ['btnControls2', 'controls'], ['btnCredits', 'credits'], ['btnCredits2', 'credits']]) $(b).onclick = open(id);
  document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => { closePanels(); (state === 'pause' ? $('btnResume') : $('btnStart')).focus(); });
  $('setQuality').onchange = e => { settings.quality = e.target.value; saveSettings(); applyPreset(settings.quality === 'auto' ? (settings.resolved || 'medium') : settings.quality); };
  $('setSens').oninput = e => { settings.sens = +e.target.value; saveSettings(); };
  $('setInvert').onchange = e => { settings.invertY = e.target.checked; saveSettings(); };
  $('setLabels').onchange = e => { settings.labels = e.target.checked; saveSettings(); hud.setLabels(settings.labels); };
  $('setChat').onchange = e => { settings.chat = e.target.checked; saveSettings(); chat.apply(); };
  $('setBubbles').onchange = e => { settings.bubbles = e.target.checked; saveSettings(); chat.apply(); };
  $('setVol').oninput = e => { settings.volume = +e.target.value; settings.muted = settings.volume === 0; saveSettings(); audio.applyVolume(); };
  hud.setLabels(settings.labels);
  document.addEventListener('pointerlockerror', lockFailed);
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement) {
      clearTimeout(lockTimer); lockWorks = true; player.dragLook = false; show('look', false);
      if (state !== 'play' && state !== 'enter') document.exitPointerLock(); // granted after the menu was opened again
      return;
    }
    // Esc in the chat box also lets go of the mouse: that closes the box, and is no reason to pause
    if (state === 'play' && !player.dragLook) { if (chat.typing || performance.now() - chat.closedAt < 400) chat.close(); else pause(); }
  });
  // a left click in a mini-game's pink circle registers for it (or leaves its line), and strikes elsewhere, while the mouse is captured
  renderer.domElement.addEventListener('mousedown', e => { if (e.button === 0 && state === 'play' && document.pointerLockElement && !emotes.click() && !games.click()) fights.strike(); });
  let downAt = [0, 0]; renderer.domElement.addEventListener('mousedown', e => { downAt = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('click', e => {
    if (state !== 'play' || document.pointerLockElement) return;
    if (player.dragLook && !lockWorks && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) < 5) fights.strike(); // where the mouse cannot be captured: a click that is not a drag
    lockPointer();
  });
  renderer.domElement.addEventListener('wheel', e => { if (state !== 'play') return; e.preventDefault(); if (!chat.typing) fights.scroll(e); }, { passive: false }); // the weapon in my hand
  addEventListener('keydown', e => {
    if (e.code === 'Escape') { if (state === 'play' || state === 'enter') pause(); else if (state === 'pause' && !panelsOpen()) resume(); else closePanels(); }
    if (['ArrowLeft', 'ArrowRight'].includes(e.code) && !$('guide').classList.contains('hidden')) turnGuide(e.code === 'ArrowRight' ? 1 : 0);
    if (state !== 'play') return;
    if (lockWorks && !document.pointerLockElement && !e.repeat && !chat.typing && e.code !== 'Escape') lockPointer(); // back from the menu with Esc: any key takes the mouse again
    if (['Enter', 'NumpadEnter', 'Slash'].includes(e.code) && !e.repeat) { e.preventDefault(); chat.open(); return; } // kept out of the box: it opens empty
    if (shop.key(e) || emotes.key(e) || pillion.key(e) || petting.key(e) || sitting.key(e) || games.key(e)) return;
    if (e.code === 'KeyE' && !e.repeat) player.use();
    if (e.code === 'Space' && !e.repeat) player.space();
    if (e.code === 'KeyL') { settings.labels = !settings.labels; saveSettings(); hud.setLabels(settings.labels); toast(settings.labels ? 'Labels on' : 'Labels off', 1500); }
    if (e.code === 'KeyN') { settings.muted = !settings.muted; saveSettings(); audio.applyVolume(); toast(settings.muted ? 'Sound off' : 'Sound on', 1500); }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
}
const panelsOpen = () => PANELS.some(id => !$(id).classList.contains('hidden'));
function fillSettings() {
  $('setQuality').value = settings.quality; $('setSens').value = settings.sens; $('setInvert').checked = settings.invertY;
  $('setLabels').checked = settings.labels; $('setChat').checked = settings.chat; $('setBubbles').checked = settings.bubbles; $('setVol').value = settings.muted ? 0 : settings.volume;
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
  if (compiling) return; // shaders are being compiled side by side: hold the picture still rather than stutter
  perf.begin();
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
    hud.update(player);
    if (k >= 1) { state = 'play'; player.enabled = true; }
  } else if (state === 'play') {
    emotes.update(real); mode.update(dt, real);
    watchFps(dt);
  }
  net.update();
  others.update(dt, net.peers, onCampusNow());
  pillion?.follow(dt); // on the back of a motorbike that has just been moved
  games?.update(dt, real);
  shop?.tick(dt, state === 'play'); fights?.tick(dt, state === 'play');
  chat?.update();
  if (grass && player) grass.update(player.x, player.y);
  fans.userData.turn(dt, camera.position.x, -camera.position.z);
  for (const r of rooms) { // furnished rooms are drawn, and their fans turn, only when you are close by
    r.group.visible = Math.hypot(camera.position.x - r.x, -camera.position.z - r.y) < r.reach && camera.position.y < 25;
    if (r.group.visible && r.spin && !reduceMotion) r.spin(dt);
  }
  cats.update(dt, camera.position, player); audio.purrs(cats.purring); fish.update(dt, camera.position, player, state === 'play');
  scene.userData.sky.position.copy(camera.position);
  csm.update(); scheduleCascades(csm, frameNo++);
  composer.render(dt);
  perf.end();
}

// what the benchmark (bench.js) may do to the game
function benchGame() {
  const from = state, at = copyState(player.sim), view = ['yaw', 'pitch', 'dist', 'zoom', 'camDist'].map(k => [k, player[k]]);
  return {
    perf, net, get preset() { return presetName; }, setPreset: applyPreset, busy(on) { benching = on; }, spot: openSpotNear,
    stand(x, y, yaw) { window.EYT.go(x, y, yaw, 0.3, 5); },
    look(yaw) { player.yaw = yaw; },
    air(t) { // the start screen's view, but all the way round
      state = 'shot'; show('start', false); show('hud', false);
      const a = t * Math.PI * 2, c = { x: 45, y: 15 };
      camera.position.set(c.x + Math.cos(a) * 175, 46, -(c.y + Math.sin(a) * 175)); camera.lookAt(c.x, 10, -c.y);
      return c;
    },
    restore() { // back where the benchmark found the student, camera and screen
      Object.assign(player.sim, at); player.prev = copyState(at); for (const [k, v] of view) player[k] = v;
      if (from === 'start') { state = 'start'; player.enabled = false; show('hud', false); show('start'); }
      else { state = 'play'; player.update(0); show('hud'); show('start', false); }
    },
  };
}

// small hook used for automated screenshots during development
window.EYT = {
  warp(x, y, heading) { Object.assign(player.sim, { climb: null, x, y, h: 0, vx: 0, vy: 0, vz: 0, heading: heading ?? player.sim.heading }); player.prev = copyState(player.sim); },
  go(x, y, yaw, pitch = 0.3, dist = 5) { this.warp(x, y, yaw + Math.PI); player.yaw = yaw; player.pitch = pitch; player.dist = player.zoom = player.camDist = dist; state = 'play'; player.enabled = true; show('start', false); show('hud'); player.update(0.016); },
  view(px, py, ph, tx, ty, th) { state = 'shot'; show('start', false); show('hud', false); camera.position.set(px, ph, -py); camera.lookAt(tx, th, -ty); },
  quality: n => applyPreset(n), info: () => ({ preset: presetName, calls: renderer.info.render.calls, tris: renderer.info.render.triangles }),
  bench: opts => runBench(benchGame(), opts), get perf() { return perf; }, spot: id => openSpotNear(id),
  collision: () => { // compared with data/collision.json by the tests' browser check: the world, without the glass bridge's panels (only the game has those)
    const j = col.toJSON(), glass = new Set(games?.glass.panels.map(it => it.ring)); j.flats = j.flats.filter(f => !glass.has(f.ring)); return j;
  },
  walk(code, on = true) { on ? player.keys.add(code) : player.keys.delete(code); player.enabled = true; },
  get games() { return games; }, get pillion() { return pillion; }, get sitting() { return sitting; }, get emotes() { return emotes; }, get shop() { return shop; }, get petting() { return petting; }, get fights() { return fights; }, get mode() { return mode; }, get cats() { return cats; }, get audio() { return audio; }, get col() { return col; },
  get player() { return player; }, get bike() { return player.bike; }, get character() { return character; }, get net() { return net; }, get others() { return others; }, get state() { return state; },
};

boot().catch(e => { console.error(e); message('Something went wrong while building the campus. Please reload the page.'); });
