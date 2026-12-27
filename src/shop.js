// Buying food and tea in the CDS. A shopkeeper stands behind the counter of the West Shop (src/cds.js); walk up and press
// E, pick from the menu, and pay in coins won in the mini-games (src/coins.js). What you buy is put on the counter, then
// you carry it in your hand and eat or drink it as you go. A game mode, like src/modes/sitting.js: while the menu is open
// the number keys buy, and walking off closes it. The game server keeps the coins and does the selling (server/purse.js): this
// asks, and shows what it answers. It sells stones for the glass bridge too (STONE), which are not carried in the hand but
// kept for a match (src/games/glass-mode.js), and buys the fish caught in the pond (src/games/fishing.js): F sells them all. Others see what you carry (food in shared/protocol.js, src/others.js).
import * as THREE from 'three';
import { ccw, clamp } from './util.js';
import { frame } from './cds.js';
import { M } from './materials.js';
import { STONE, MENU, REWARDS, wallet } from './coins.js';
import { PLACES } from '../shared/coins.js';
import { FISH, worthAll } from '../shared/fish.js';
import { food } from './food.js';
import { holdFood, letGo, lasts } from './carry.js';
import { paint } from './vehicles.js';
import { box, cylinder } from './kit.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EMOTES } from './emotes.js';
import { STAND, Worn, applyPose, mix, watch } from './games/moves.js';

const GOODS = [...MENU, { ...STONE, look: 'stone' }]; // as listed: the food, then the stone
const FLOOR = 0.6, COUNTER = FLOOR + 1.0;  // heights in the shop (src/cds.js)
const KEEPER = [3.48, 13.74];              // u, v: in the gap between the glass display and the till
export const FRONT = [5.05, 13.5]; const REACH = PLACES.shop.r; // where customers stand (u, v), and how near to it (m)
const SEEN = 45, SHIRT = 4;                // m from which the keeper is drawn; the colour of their shirt (src/others.js)
const SERVE = 1.4; // s: handing it over
const ANSWER = 6000;                       // ms to wait for the server's answer
const ALL = 255;                           // every key of the simulation (shared/sim.js)
const WALK = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'];
const FULL = `You have ${STONE.max} stones already, and that is all you can carry. Use them on the glass bridge.`;
const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
// leaning a little on the counter, both hands on it
const BEHIND = { ...STAND, bend: 0.12, lhand: [0.17, 1.07, 0.4], rhand: [-0.17, 1.07, 0.4], lpalm: [0, -1, 0], rpalm: [0, -1, 0], lalong: [-0.1, 0, 1], ralong: [0.1, 0, 1], lelbow: [0.9, 0, -0.5], relbow: [-0.9, 0, -0.5], lcurl: 0.1, rcurl: 0.1 };
const HAND_OVER = { ...BEHIND, bend: 0.24, rhand: [-0.1, 1.14, 0.6], rpalm: [0.3, 1, 0], ralong: [0.1, 0, 1], rcurl: 0.3 };

export class Shop {
  // g: { net, scene, camera, player, others, character, hud, audio, audioEnv, toast, $, games, data, useSun, setMode, getMode, freeRoam }, sitting (src/modes/sitting.js)
  constructor(g) {
    this.g = g; this.t = 0; this.pick = 0; this.serving = null; this.bag = []; this.eating = 0; this.held = null; this.holding = 0; this.asked = 0; this.greeted = -Infinity; this.ready = false; this.close = false;
    const { at } = frame(ccw(g.data.buildings.find(b => b.kind === 'student').poly)), [x0, y0] = at(0, 0), [x1, y1] = at(1, 0);
    this.front = at(...FRONT); this.place = at(...KEEPER); this.counter = at(4.28, KEEPER[1]); // what is served stands on the customer's side
    this.facing = Math.atan2(x1 - x0, -(y1 - y0)); // east, out of the shop
    this.group = new THREE.Group(); g.scene.add(this.group);
    this.keeper = this.makeKeeper(); this.group.add(this.board(at(4.265, 13.2)));
    this.wireUI();
  }
  makeKeeper() {
    const { character, others, useSun } = this.g, A = character.spawn(others.shirt(SHIRT));
    A.root.rotation.order = 'YXZ'; A.root.position.set(this.place[0], FLOOR, -this.place[1]); A.root.rotation.y = this.facing; this.group.add(A.root);
    M.sheetPaint ??= Object.assign(M.paint.clone(), { side: THREE.DoubleSide, name: 'sheetPaint' }); useSun(M.sheetPaint);
    // a green apron, and a cap
    const wrap = (r1, r2, h, y, arc, hex) => paint(new THREE.CylinderGeometry(r1, r2, h, 18, 1, true, -arc, arc * 2).toNonIndexed().scale(1, 1, 0.86).translate(0, y, 0), hex);
    const apron = mergeGeometries([wrap(0.168, 0.166, 0.2, 1.29, 0.5, 0x0f6a47), wrap(0.172, 0.225, 0.4, 0.99, 1.15, 0x0f6a47), wrap(0.176, 0.178, 0.025, 1.18, 1.15, 0x0a4a32), paint(box(0.07, 0.035, 0.006).translate(0, 1.32, 0.147), 0xf2f2ee)]);
    const head = A.bones.head.wp, cap = mergeGeometries([paint(cylinder(0.098, 0.075, 20, false, 0.088).scale(1, 1, 1.16).translate(0, head.y + 0.125, 0.02), 0xf2f2ee)]);
    const wear = (bone, geo) => { const m = new THREE.Mesh(geo, M.sheetPaint); m.castShadow = m.receiveShadow = true; this.group.add(m); return new Worn(A, bone, m); };
    this.worn = [wear('spine1', apron), wear('head', cap)];
    return A;
  }
  // the price list over the counter
  board([x, y]) {
    const c = document.createElement('canvas'), w = c.width = 1400, h = c.height = 420, k = c.getContext('2d'), font = '"Century Gothic", "Trebuchet MS", system-ui, sans-serif';
    k.fillStyle = '#17352a'; k.fillRect(0, 0, w, h); k.strokeStyle = '#e0b25c'; k.lineWidth = 8; k.strokeRect(8, 8, w - 16, h - 16); k.textBaseline = 'middle';
    GOODS.forEach((it, i) => {
      const left = i < 4 || i === 8 ? 50 : 730, y = 52 + (i === 8 ? 4 : i % 4) * 79;
      k.font = `600 48px ${font}`; k.fillStyle = '#f6f2e6'; k.textAlign = 'left'; k.fillText(it.name, left, y, 480);
      k.fillStyle = '#ffd76a'; k.textAlign = 'right'; k.fillText(it.price, left + 560, y); k.beginPath(); k.arc(left + 592, y - 2, 17, 0, 7); k.fill();
    });
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const mat = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.45, roughness: 0.7 }); this.g.useSun(mat);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.84), mat); m.position.set(x, 3.6, -y); m.rotation.y = this.facing; return m;
  }

  // ---------------------------------------------------------------- the menu and the coins on screen
  wireUI() {
    const { $ } = this.g; this.el = { panel: $('shop'), say: $('shopSay'), list: $('shopList'), coins: $('coins'), n: $('coinCount'), stones: $('stoneCount'), fish: $('fishCount'), sell: $('shopSell'), change: $('coinChange') };
    this.rows = GOODS.map((it, i) => {
      const b = document.createElement('button'), key = document.createElement('kbd'), name = document.createElement('span'), price = document.createElement('b');
      b.type = 'button'; b.tabIndex = -1; key.textContent = i + 1; name.textContent = it.name; price.textContent = it.price; price.className = 'coin'; b.append(key, name, price);
      b.addEventListener('click', () => { if (this.open) this.buy(i); }); // when the mouse is not captured
      this.el.list.append(b); return b;
    });
    $('shopEarn').textContent = `Win coins in the mini-games: ${REWARDS.goal} a goal, ${REWARDS.run} a run, ${REWARDS.glass} a glass panel crossed. Fish from the pond by the cafeteria sell for ${worthAll([[0, FISH[0].grams[0]]])} to ${worthAll([[FISH.length - 1, FISH.at(-1).grams[1]]])}. A stone thrown on the glass bridge shows whether a panel holds; you can have ${STONE.max}.`;
    this.el.sell.addEventListener('click', () => { if (this.open) this.sell(); });
    wallet.onChange = d => this.coinsNow(d); this.coinsNow(0);
    this.g.net.onCoins = m => this.hear(m);
    this.g.net.onFish = m => { wallet.bagged(m); this.g.games.sports.fishing.told(m); };
  }
  coinsNow(change) {
    const { coins, n, change: c } = this.el; n.textContent = wallet.coins ?? '–';
    this.el.coins.title = wallet.coins === null ? 'Coins need the game server' : '';
    this.el.stones.textContent = wallet.stones || ''; this.el.stones.title = wallet.stones ? 'Stones for the glass bridge' : '';
    const fish = wallet.coins === null ? [] : wallet.fish; this.el.fish.textContent = fish.length || ''; this.el.fish.title = fish.length ? 'Fish to sell at the CDS' : '';
    this.el.sell.classList.toggle('hidden', !fish.length); this.el.sell.children[1].textContent = `Sell your fish (${fish.length})`; this.el.sell.children[2].textContent = worthAll(fish);
    this.rows.forEach((b, i) => b.classList.toggle('dear', GOODS[i].price > (wallet.coins ?? 0) || GOODS[i].max <= wallet.stones));
    if (!change) return;
    if (change > 0) this.g.games.sfx.coin();
    c.textContent = change > 0 ? `+${change}` : `−${-change}`; c.className = change > 0 ? 'won' : 'paid';
    coins.classList.remove('bump'); void coins.offsetWidth; coins.classList.add('bump'); // from the start again
  }
  aim(i) { this.pick = (i + GOODS.length) % GOODS.length; this.rows.forEach((b, k) => b.classList.toggle('on', k === this.pick)); if (this.open) this.rows[this.pick].scrollIntoView({ block: 'nearest' }); }
  say(text) { this.el.say.textContent = text; }

  get selling() { return wallet.fish.length > 0; }
  get open() { return this.g.getMode() === this; }
  near() {
    const { player: P, getMode, freeRoam } = this.g, s = P.sim;
    return getMode() === freeRoam && !P.riding && s.vz === 0 && Math.abs(s.h - FLOOR) < 0.3 && Math.hypot(s.x - this.front[0], s.y - this.front[1]) < REACH;
  }
  // returns whether the key was used
  key(e) {
    if (!this.open) { if (e.code !== 'KeyE' || e.repeat || !this.near()) return false; this.g.setMode(this); return true; }
    if (e.repeat) return ['ArrowUp', 'ArrowDown', 'KeyE'].includes(e.code);
    const n = /^(Digit|Numpad)[1-9]$/.test(e.code) ? +e.code.slice(-1) : 0;
    if (n) { if (n <= GOODS.length) this.buy(n - 1); return true; }
    if (e.code === 'ArrowUp' || e.code === 'ArrowDown') { this.aim(this.pick + (e.code === 'ArrowUp' ? -1 : 1)); return true; }
    if (e.code === 'KeyE') { this.buy(this.pick); return true; }
    if (e.code === 'KeyF') { this.sell(); return true; }
    if (e.code === 'KeyQ') { this.g.setMode(this.g.freeRoam); return true; }
    return false;
  }
  buy(i) {
    const it = GOODS[i], stone = it.look === 'stone'; this.aim(i);
    if (this.serving || performance.now() - this.asked < ANSWER) return; // one thing at a time
    if (!this.g.net.canChat) { this.say('The shop needs the game server, which cannot be reached just now.'); return; }
    if (wallet.coins === null) { this.say('One moment, I am still opening the till.'); return; }
    if (stone && wallet.stones >= it.max) { this.say(FULL); return; }
    if (it.price > wallet.coins) { const short = it.price - wallet.coins; this.say(`${stone ? 'A stone' : it.name} is ${it.price}. You need ${short} more coin${short > 1 ? 's' : ''}.`); this.g.games.sfx.buzzer(0.03); return; }
    this.asked = performance.now(); this.g.net.sayWhere(); this.g.net.buy(stone ? 'stone' : i); // sayWhere: so that it judges me where I stand
  }
  sell() {
    if (this.serving || performance.now() - this.asked < ANSWER) return;
    if (!this.g.net.canChat) { this.say('The shop needs the game server, which cannot be reached just now.'); return; }
    if (!wallet.fish.length) { this.say('You have no fish to sell. The pond by the cafeteria is full of them.'); return; }
    this.asked = performance.now(); this.g.net.sayWhere(); this.g.net.sell();
  }
  // what I have for sale, in words: 2 rui, 1 boal
  haul() { const n = new Map(); for (const [sp] of wallet.fish) n.set(sp, (n.get(sp) || 0) + 1); return [...n].sort((a, b) => b[0] - a[0]).map(([sp, k]) => `${k} ${FISH[sp].name.toLowerCase()}`).join(', '); }
  // the server: my coins now, and what I have bought, or why not; null when the connection is lost
  hear(m) {
    if (!m) this.asked = 0;
    if (m?.no) { this.asked = 0; this.say({ poor: 'You do not have enough coins for that.', full: FULL, far: 'Come closer to the counter, please.', busy: 'One thing at a time, please.', nofish: 'You have no fish to sell.' }[m.no] || 'The till is stuck. Nothing was taken: please try again.'); return; }
    if (m?.sold) { this.asked = 0; this.g.games.sfx.till(); this.say(`Fresh from the pond! ${m.sold === 1 ? 'That is' : `All ${m.sold}, that is`} ${m.change} coins for you.`); }
    wallet.hear(m); const it = m?.item === 'stone' ? GOODS.at(-1) : MENU[m?.item]; if (it) { this.asked = 0; this.serve(it); }
  }
  serve(it) {
    this.g.games.sfx.till(); this.say(it.look === 'stone' ? 'Here you are: a stone. On the glass bridge, F throws it at the outlined panel.' : `Here you are: ${it.name.toLowerCase().replace('dps', 'DPS')}. Anything else?`);
    const mesh = food(it.look, M.paint); mesh.position.set(this.counter[0], COUNTER, -this.counter[1]); mesh.rotation.y = this.facing; mesh.visible = false; this.group.add(mesh);
    this.serving = { it, mesh, t: 0 };
  }

  // ---------------------------------------------------------------- the game mode: the menu is open
  enter() {
    const P = this.g.player; P.mask = ALL; this.ready = false; this.greeted = this.t; this.aim(this.pick);
    this.say(wallet.coins !== null && wallet.fish.length ? `Assalamu alaikum! Fish? I will take them: ${this.haul()}.` : wallet.coins ? 'Assalamu alaikum! What will you have?' : wallet.coins === 0 ? 'Assalamu alaikum! No coins yet? Win some in the games first.' : 'Assalamu alaikum! The shop needs the game server: connecting to it.');
    this.el.panel.classList.remove('hidden');
  }
  update(dt, real) {
    const { player: P, hud, audio, audioEnv, setMode, freeRoam } = this.g, s = P.sim;
    const walking = !P.typing && WALK.some(k => P.keys.has(k)); if (!walking) this.ready = true; // keys still down from walking up do not count
    if (walking && this.ready) { setMode(freeRoam); return; }
    const a = Math.atan2(this.place[0] - s.x, s.y - this.place[1]); s.heading += Math.atan2(Math.sin(a - s.heading), Math.cos(a - s.heading)) * (1 - Math.exp(-real * 8)); // turn to the keeper
    P.update(real); hud.update(P); audio.update(dt, { ...audioEnv(), roll: 0, engine: null });
  }
  exit() { this.g.player.mask = 0; this.el.panel.classList.add('hidden'); }

  // ---------------------------------------------------------------- every frame, once everyone has been posed
  tick(dt, playing) {
    const cam = this.g.camera.position, [x, y] = this.place, near = Math.hypot(cam.x - x, cam.z + y) < SEEN;
    this.t += dt; this.group.visible = near;
    if (this.serving && playing) {
      const S = this.serving; S.t += dt; S.mesh.visible = S.t > SERVE * 0.5;
      if (S.t >= SERVE) { this.serving = null; S.mesh.removeFromParent(); if (S.it.look !== 'stone') this.bag.push(S); } // a stone goes in the pocket
    }
    if (near) this.pose(dt);
    this.carry(dt, playing);
  }
  pose(dt) {
    const A = this.keeper, P = this.g.player, d = Math.hypot(P.x - this.place[0], P.y - this.place[1]), close = d < 4.5;
    if (close && !this.close && this.t - this.greeted > 25) this.greeted = this.t; // someone comes up: a wave
    this.close = close; A.t += dt;
    let p = { ...BEHIND, bend: BEHIND.bend + 0.015 * Math.sin(this.t * 1.7), head: [0.08, 0.25 * Math.sin(this.t * 0.35), 0] };
    const g = this.t - this.greeted, wave = EMOTES[0];
    if (g < wave.secs) p = mix(p, { ...wave.pose(g), lhand: BEHIND.lhand, lpalm: BEHIND.lpalm, lalong: BEHIND.lalong, lelbow: BEHIND.lelbow, lcurl: BEHIND.lcurl }, ease(g / 0.35) * ease((wave.secs - g) / 0.35));
    if (this.serving) p = mix(p, HAND_OVER, ease(this.serving.t / (SERVE * 0.45)) * ease((SERVE - this.serving.t) / (SERVE * 0.35)));
    if (close) p = watch(A, p, _v.set(P.x, P.h + 1.55, -P.y), 0.85);
    applyPose(A, p); for (const w of this.worn) w.update();
  }
  // What I bought, in my hand (src/carry.js), until I have finished it. Not while both hands are needed (the motorbike, a
  // game, an emote): then it waits. holding: what others see (its number in MENU, 0 for none).
  carry(dt, playing) {
    const { player: P, getMode, freeRoam, toast } = this.g, m = getMode(), S = this.bag[0];
    const free = S && !P.riding && !P.carried && !P.emote && (m === freeRoam || m === this || m === this.g.sitting);
    this.holding = 0;
    if (this.held && this.held !== S?.mesh) { this.held.removeFromParent(); this.held = null; }
    if (!S && !P.riding && !P.carried && !P.emote) letGo(P.char);
    if (!free) { if (this.held) this.held.visible = false; return; }
    if (!this.held) { this.held = S.mesh; this.eating = 0; P.char.root.add(S.mesh); }
    S.mesh.visible = true; if (playing) this.eating += dt;
    if (this.eating >= lasts(S.it)) { this.bag.shift(); this.held = null; S.mesh.removeFromParent(); toast(`You finished your ${S.it.name.toLowerCase().replace('dps', 'DPS')}`, 2500); return; }
    holdFood(P.char, S.mesh, S.it, this.eating); this.holding = MENU.indexOf(S.it) + 1;
  }
}
const _v = new THREE.Vector3();
