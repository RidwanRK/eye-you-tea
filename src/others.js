// The other players: a student (and a bike when they ride) per person, smoothed between messages,
// with a name tag above the head, and what they last said in chat as a bubble over it (for BUBBLE_FOR ms, within
// BUBBLE_RANGE metres). In a mini-game, contestants have their number by their name, greyed once out (badge: set by
// src/games/plaza-games.js). Some are left out while they play a game alone, or while you do, or
// shown in their game by it instead (hide, staged: set by src/games/sports.js).
// A passenger is drawn on the motorbike their driver is drawn on, mine included (driverOf, myBike: set by
// src/modes/pillion.js).
import * as THREE from 'three';
import { Motorbike } from './motorbike.js';
import { clamp } from './util.js';
import { bikeGround } from '../shared/sim.js';
import { perform, EMOTES, PET } from './emotes.js';
import { MENU } from '../shared/coins.js';
import { food } from './food.js';
import { holdFood } from './carry.js';
import { lookOf } from './looks.js';
import { M } from './materials.js';

const TAG_RANGE = 70, BUBBLE_RANGE = 40, BUBBLE_FOR = 6000;
// Players further away cost less. Beyond NEAR they are left out of the shading (AO) pass and their limbs move at half
// the rate (a quarter beyond MID); beyond SHADOW they throw no shadow (by then it would be a smudge a few pixels wide in
// the far cascade); beyond FAR they are not drawn at all, only shown on the minimap. Characters off screen are skipped
// by three.js itself (see the bounding spheres in character.js).
const NEAR = 30, SHADOW = 40, MID = 60, FAR = 120;
// When choosing whom to draw, someone already drawn counts as this many metres closer, so that a player at the edge
// of the cut does not flicker in and out.
const STICK = 5;
export const SHIRTS = [null, '#e6e2d8', '#3f8f5b', '#d9a53a', '#8e2f3c', '#7a5fb0', '#e07b39', '#2e8f95', '#d982a5'];
export const shirtColor = i => SHIRTS[i % SHIRTS.length] || '#9db7d3';

export class Others {
  constructor(scene, camera, col, character, bike, prepare) {
    Object.assign(this, { camera, col, character, bikeMats: bike.mats, prepare });
    this.group = new THREE.Group(); scene.add(this.group);
    this.shown = new Map(); this.layer = document.getElementById('tags'); this.v = new THREE.Vector3(); this.shirts = new Map();
    this.limit = 24; // how many are drawn at most: set from the quality preset
    this.people = []; this.bikes = []; // students and bikes no longer needed, kept for the next to come along
    this.frame = 0; this.slot = 0;
    this.cats = null; // the campus cats, for those who pet one (main.js)
    this.said = new Map(); this.bubbles = true; // id -> { text, until }: chat lines shown over heads
  }
  say(id, text) { this.said.set(id, { text, until: performance.now() + BUBBLE_FOR }); }
  // The student's body material with the shirt dyed; made once per colour. null for everyone with clothes of their own.
  shirt(i) {
    if (lookOf(i)) return null;
    const k = i % SHIRTS.length; if (!SHIRTS[k]) return null;
    if (!this.shirts.has(k)) { const m = dye(this.character.bodyMaterial, SHIRTS[k]); if (!m) return null; this.shirts.set(k, m); }
    const m = this.shirts.get(k); this.prepare(m); return m;
  }
  add(p) {
    const look = this.character.has(lookOf(p.s.shirt)) ? lookOf(p.s.shirt) : 0, spare = this.people.findIndex(c => c.look === look);
    const c = spare < 0 ? this.character.spawn(null, look) : this.people.splice(spare, 1)[0]; c.wear(this.shirt(p.s.shirt));
    c.standUp(); c.root.rotation.order = 'YXZ'; c.root.visible = true; this.group.add(c.root);
    const tag = document.createElement('div'); tag.className = 'tag'; tag.style.setProperty('--c', shirtColor(p.s.shirt)); this.layer.appendChild(tag);
    const bub = document.createElement('div'), no = document.createElement('span'), nm = document.createElement('span'); bub.className = 'bub'; no.className = 'no'; tag.append(bub, no, nm);
    const o = { p, c, tag, bub, no, nm, bike: null, x: p.s.x, y: p.s.y, h: p.s.h, up: 0, a: p.s.a, v: 0, tall: 2, riding: false, shadow: true, slot: this.slot++, acc: 0, fresh: true, food: 0, meal: null, ate: 0 };
    this.castShadow(o, true); this.shown.set(p.id, o); return o;
  }
  remove(id) {
    const o = this.shown.get(id); if (!o) return;
    this.carry(o, 0); this.group.remove(o.c.root); this.dropBike(o); o.tag.remove(); this.shown.delete(id);
    if (this.people.length < this.limit) this.people.push(o.c); else o.c.dispose();
  }
  // the food in their hand (its number in MENU, 0 for none), in step with their limbs
  carry(o, n, step = 0, limbs = false) {
    if (n !== o.food) {
      o.meal?.removeFromParent(); o.meal = null; o.food = n; o.ate = 0;
      if (MENU[n - 1]) { o.meal = food(MENU[n - 1].look, M.paint); o.meal.visible = false; o.meal.castShadow = o.shadow; o.c.root.add(o.meal); }
    }
    if (o.meal && limbs) { o.ate += step; holdFood(o.c, o.meal, MENU[n - 1], o.ate); o.meal.visible = true; }
  }
  dropBike(o) {
    if (!o.bike) return;
    this.group.remove(o.bike.group); this.bikes.push(o.bike); o.bike = null;
  }
  castShadow(o, on) {
    o.shadow = on;
    o.c.model.traverse(m => { if (m.isMesh) m.castShadow = on; });
    o.bike?.group.traverse(m => { if (m.isMesh) m.castShadow = on; });
  }

  update(dt, peers, tags) {
    const cam = this.camera.position, list = [], hide = this.hide?.(peers);
    for (const p of peers.values()) if (p.play && !hide?.has(p.id)) list.push([Math.hypot(p.s.x - cam.x, p.s.y + cam.z) - (this.shown.has(p.id) ? STICK : 0), p]);
    list.sort((a, b) => a[0] - b[0]); list.length = Math.min(list.length, this.limit);
    // passengers after their drivers, whose motorbikes must have been moved; not without them, if there are too many to draw
    const keep = new Set(list.map(([, p]) => p.id)), behind = [];
    for (let i = list.length - 1; i >= 0; i--) {
      const d = this.driverOf?.(list[i][1].id); if (!d) continue;
      const [it] = list.splice(i, 1); if (keep.has(d) || this.myBike(d)) behind.push(it); else keep.delete(it[1].id);
    }
    list.push(...behind);
    for (const id of [...this.shown.keys()]) if (!keep.has(id)) this.remove(id);
    this.frame++;
    for (const [, p] of list) { const o = this.shown.get(p.id), want = lookOf(p.s.shirt); if (o && o.c.look !== want && this.character.has(want)) this.remove(p.id); } // their looks have only now arrived
    for (const [, p] of list) this.move(this.shown.get(p.id) || this.add(p), dt, tags);
  }
  move(o, dt, tags) {
    const { p } = o, s = p.s, age = Math.min(0.35, (performance.now() - p.at) / 1000), ease = k => 1 - Math.exp(-dt * k);
    // aim a little ahead along their heading, to hide the time messages take
    const tx = s.x + Math.sin(s.a) * s.v * age, ty = s.y - Math.cos(s.a) * s.v * age, gap = Math.hypot(tx - o.x, ty - o.y);
    const k = p.smooth || gap > 12 ? 1 : ease(9); // from the server (net-server.js) they are smooth already
    o.x += (tx - o.x) * k; o.y += (ty - o.y) * k;
    // height above the ground is what gets smoothed, so nobody floats on their way down steps
    const up = s.h - this.col.floor(s.x, s.y, s.h); o.up += ((up < 0.06 ? 0 : up) - o.up) * ease(14); o.h = this.col.floor(o.x, o.y, s.h) + o.up;
    o.a += Math.atan2(Math.sin(s.a - o.a), Math.cos(s.a - o.a)) * (p.smooth ? 1 : ease(10)); o.v += (s.v - o.v) * ease(8);

    const cam = this.camera.position, d = Math.hypot(o.x - cam.x, o.y + cam.z), root = o.c.root;
    const drawn = d < FAR;
    root.visible = drawn; if (o.bike) o.bike.group.visible = drawn;
    if (drawn && (d < SHADOW) !== o.shadow) this.castShadow(o, d < SHADOW);
    root.userData.noAO = d > NEAR; if (o.bike) o.bike.group.userData.noAO = d > NEAR;
    // the limbs: every frame close by, else every second or fourth frame, players taking turns so frames even out
    o.acc += dt;
    const every = d < NEAR ? 1 : d < MID ? 2 : 4, limbs = drawn && (o.fresh || (this.frame + o.slot) % every === 0), step = o.acc;
    if (limbs) { o.acc = 0; o.fresh = false; } // a student new here (or passed on from someone who left) is posed at once

    const driver = this.driverOf?.(p.id), on = driver ? this.myBike(driver) || this.shown.get(driver)?.bike : null; // null too while the driver is still drawn on foot
    if (on) {
      this.dropBike(o); this.carry(o, 0); o.x = on.x; o.y = on.y; o.h = on.h; o.a = on.heading; o.up = 0; o.riding = true;
      root.position.copy(on.group.position); root.rotation.copy(on.group.rotation);
      if (limbs) o.c.pillion(step, on);
    } else if (s.ride) {
      this.carry(o, 0);
      if (!o.bike) { o.bike = this.bikes.pop() || new Motorbike(this.bikeMats); o.bike.group.visible = drawn; o.bike.group.traverse(m => { if (m.isMesh) m.castShadow = o.shadow; }); this.group.add(o.bike.group); }
      const b = o.bike; b.ridden = true; b.x = o.x; b.y = o.y; b.heading = o.a; b.v = o.v;
      const [gh, pitch] = bikeGround(this.col, o.x, o.y, o.a, s.h); b.h = o.h = gh; b.pitch = pitch; // on the ground under its tyres, as their own computer has it
      b.steer += (s.steer - b.steer) * ease(9); b.lean += (s.lean - b.lean) * ease(9); b.throttle += (s.thr - b.throttle) * ease(8); b.footDown += (s.foot - b.footDown) * ease(8);
      b.roll(dt); b.sync(); root.position.copy(b.group.position); root.rotation.copy(b.group.rotation); o.riding = true;
      if (limbs) o.c.ride(step, b);
    } else {
      if (o.riding) { o.riding = false; o.c.standUp(); this.dropBike(o); }
      const seat = s.sit ? this.col.seatAt(s.x, s.y, s.h) : null;
      if (seat) { o.x = seat.x; o.y = seat.y; o.a = seat.a; o.h = this.col.floor(seat.x, seat.y, seat.top); o.v = o.up = 0; }
      o.tall += ((seat ? 1.6 : EMOTES[s.emote - 1]?.low ? 1.25 : 2) - o.tall) * ease(6);
      root.position.set(o.x, o.h, -o.y); root.rotation.set(0, o.a, 0);
      if (limbs) { o.c.update(step, o.v < 0.05 ? 0 : o.v, o.up > 0.02); perform(o.c, step, s.emote, seat ? seat.top - o.h : null, s.emote === PET ? this.cats?.stroked(o.x, o.y, o.h, o.a) : null); }
      this.carry(o, s.food || 0, step, limbs);
    }
    const at = this.staged?.(p.id); if (at) { root.visible = false; o.x = at.x; o.y = at.y; o.h = at.h || 0; } // their game draws them (src/games/watch.js); the name stays here
    this.label(o, tags && drawn);
  }
  label(o, on) {
    const el = o.tag, cam = this.camera, v = this.v.set(o.x, o.h + (o.riding ? 2.05 : o.tall), -o.y), d = v.distanceTo(cam.position);
    let show = on && d < TAG_RANGE;
    if (show) { v.project(cam); show = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 && this.col.cameraClear(cam.position.x, -cam.position.z, cam.position.y, o.x, o.y, o.h + 2) > 0.97; }
    el.style.opacity = show ? clamp((TAG_RANGE - d) / 15, 0, 1).toFixed(2) : 0;
    if (!show) return;
    const name = o.p.name, b = this.badge?.(o.p.id) ?? null, no = b ? b.text : '';
    if (o.nm.textContent !== name) o.nm.textContent = name;
    if (o.no.textContent !== no) { o.no.textContent = no; el.classList.toggle('num', !!b); }
    if (el.classList.contains('out') !== !!b?.out) el.classList.toggle('out', !!b?.out);
    const said = this.said.get(o.p.chatId ?? o.p.id), say = this.bubbles && said && performance.now() < said.until && d < BUBBLE_RANGE ? said.text : '';
    if (said && !say && performance.now() >= said.until) this.said.delete(o.p.chatId ?? o.p.id);
    if (o.bub.textContent !== say) { o.bub.textContent = say; o.bub.classList.toggle('on', !!say); }
    el.style.transform = `translate(${((v.x * 0.5 + 0.5) * innerWidth).toFixed(1)}px, ${((-v.y * 0.5 + 0.5) * innerHeight).toFixed(1)}px) translate(-50%, -100%) scale(${(1 - Math.min(0.35, d / 160)).toFixed(3)})`;
  }
}

// Recolour only the light blue shirt pixels of the body texture; skin, trousers and shoes stay as they are.
function dye(base, hex) {
  const img = base.map && base.map.image; if (!img || !img.width) return null;
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const id = g.getImageData(0, 0, c.width, c.height), d = id.data, n = parseInt(hex.slice(1), 16), R = n >> 16, G = (n >> 8) & 255, B = n & 255;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], gr = d[i + 1], b = d[i + 2];
    if (b < 105 || b < r + 6 || b < gr) continue;
    const w = clamp((b - r - 6) / 14, 0, 1), l = (r * 0.3 + gr * 0.59 + b * 0.11) / 176;
    d[i] += (Math.min(255, R * l) - r) * w; d[i + 1] += (Math.min(255, G * l) - gr) * w; d[i + 2] += (Math.min(255, B * l) - b) * w;
  }
  g.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = base.map.colorSpace; t.flipY = base.map.flipY; t.wrapS = base.map.wrapS; t.wrapT = base.map.wrapT; t.anisotropy = base.map.anisotropy; t.channel = base.map.channel;
  const m = base.clone(); m.map = t; m.name = 'body-dyed'; return m;
}
