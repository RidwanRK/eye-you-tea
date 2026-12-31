// The other players: a student (and a motorbike or bicycle when they ride) per person, smoothed between messages,
// with a name tag above the head, and what they last said in chat as a bubble over it (for BUBBLE_FOR ms, within
// BUBBLE_RANGE metres). In a mini-game, contestants have their number by their name, greyed once out (badge: set by
// src/games/plaza-games.js). Some are left out while they play a game alone, or while you do, or
// shown in their game by it instead (hide, staged: set by src/games/sports.js).
// Under the name is how much life they have left, once it is not all there (src/fights.js draws their weapons, blows and falls).
// A passenger is drawn on the motorbike their driver is drawn on, mine included (driverOf, myBike: set by
// src/modes/pillion.js).
// The motorbikes and bicycles they have left standing about are drawn too (standing: shared/parked.js); they stop nobody.
import * as THREE from 'three';
import { Motorbike } from './motorbike.js';
import { Bike } from './bike.js';
import { clamp } from './util.js';
import { angleTo } from '../shared/math.js';
import { bikeGround, PARK_LEAN } from '../shared/sim.js';
import { perform, ledge, EMOTES, PET, CLIMB } from './emotes.js';
import { MENU } from '../shared/coins.js';
import { food } from './food.js';
import { holdFood, letGo } from './carry.js';
import { lookOf } from './looks.js';
import { Mount } from './mount.js';
import { M } from './materials.js';

const TAG_RANGE = 70, BUBBLE_RANGE = 40, BUBBLE_FOR = 6000;
// Players further away cost less. Beyond NEAR they are left out of the shading (AO) pass and their limbs move at half
// the rate (a quarter beyond MID); beyond SHADOW they throw no shadow (by then it would be a smudge a few pixels wide in
// the far cascade); beyond FAR they are not drawn at all, only shown on the minimap. Characters off screen are skipped
// by three.js itself (see the bounding spheres in character.js).
const NEAR = 30, SHADOW = 40, MID = 60, FAR = 120;
const LEFT = 90, LINGER = 700; // m within which parked ones are drawn; ms one stays after its owner got on, who is seen doing so a little later
const FACE = 14; // m within which one sees what a face does (src/faces.js)
const NOTICE = 5; // m within which people look at each other
// When choosing whom to draw, someone already drawn counts as this many metres closer, so that a player at the edge
// of the cut does not flicker in and out.
const STICK = 5;
export const SHIRTS = [null, '#e6e2d8', '#3f8f5b', '#d9a53a', '#8e2f3c', '#7a5fb0', '#e07b39', '#2e8f95', '#d982a5'];
export const shirtColor = i => SHIRTS[i % SHIRTS.length] || '#9db7d3';

export class Others {
  constructor(scene, camera, col, character, bike, prepare) {
    Object.assign(this, { camera, col, character, bikeMats: bike.mats, prepare });
    this.group = new THREE.Group(); scene.add(this.group);
    this.shown = new Map(); this.layer = document.getElementById('tags'); this.v = new THREE.Vector3();
    this.limit = 24; // how many are drawn at most: set from the quality preset
    this.people = []; this.bikes = []; // students and bikes no longer needed, kept for the next to come along
    this.stood = new Map(); // `id|kind` -> { b, v, shadow, gone }: parked ones being drawn
    this.frame = 0; this.slot = 0;
    this.cats = null; // the campus cats, for those who pet one (main.js)
    this.said = new Map(); this.bubbles = true; // id -> { text, until }: chat lines shown over heads
  }
  say(id, text) {
    this.said.set(id, { text, until: performance.now() + BUBBLE_FOR });
    for (const o of this.shown.values()) if ((o.p.chatId ?? o.p.id) === id) o.c.face.say(text);
  }
  shirt(i) { return this.character.shirt(i); } // for the people in the games and the shop
  add(p) {
    const look = this.character.has(lookOf(p.s.shirt)) ? lookOf(p.s.shirt) : 0, spare = this.people.findIndex(c => c.look === look);
    const c = spare < 0 ? this.character.spawn(null, look) : this.people.splice(spare, 1)[0]; this.character.clothe(c, p.s.shirt);
    c.face.clear(); c.gaze = null; c.standUp(); c.root.rotation.order = 'YXZ'; c.root.visible = true; this.group.add(c.root);
    const tag = document.createElement('div'); tag.className = 'tag'; tag.style.setProperty('--c', shirtColor(p.s.shirt)); this.layer.appendChild(tag);
    const bub = document.createElement('div'), no = document.createElement('span'), nm = document.createElement('span'), hp = document.createElement('i'); hp.className = 'hp'; bub.className = 'bub'; no.className = 'no'; tag.append(bub, no, nm, hp);
    const o = { p, c, tag, bub, no, nm, hp, life: 15, posed: false, // life: as in their state; posed: their limbs were moved in this frame
      bike: null, x: p.s.x, y: p.s.y, h: p.s.h, up: 0, a: p.s.a, v: 0, tall: 2, riding: false, shadow: true, shirt: p.s.shirt, slot: this.slot++, acc: 0, fresh: true, food: 0, meal: null, ate: 0,
      sees: null, seeAt: 0, mount: null, trail: [] }; // getting on a motorbike or off it (src/mount.js); where they stood in the last moments, on foot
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
    if (o.meal && limbs) { o.ate += step; holdFood(o.c, o.meal, MENU[n - 1], o.ate); o.meal.visible = true; } else if (limbs) letGo(o.c);
  }
  dropBike(o) {
    if (!o.bike) return;
    this.putAway(o.bike); o.bike = null;
  }
  putAway(b) { b.fold = b.sag = undefined; this.group.remove(b.group); this.bikes.push(b); }
  takeOut(kind, shadow) {
    const i = this.bikes.findIndex(b => b.kind === kind), b = i < 0 ? new (kind === 'cycle' ? Bike : Motorbike)(this.bikeMats) : this.bikes.splice(i, 1)[0];
    b.group.traverse(m => { if (m.isMesh) m.castShadow = shadow; }); this.group.add(b.group); return b;
  }
  // Those they have left somewhere, the nearest if there are many. Not while its owner is still drawn on it, or getting off.
  standing(peers) {
    const cam = this.camera.position, now = performance.now(), want = [];
    for (const p of peers.values()) for (const v of p.parked || []) {
      const kind = v[0] ? 'cycle' : 'motorbike', d = Math.hypot(v[1] - cam.x, v[2] + cam.z), key = `${p.id}|${kind}`;
      if (d < LEFT + (this.stood.has(key) ? STICK : 0) && this.shown.get(p.id)?.bike?.kind !== kind) want.push([d, key, kind, v]);
    }
    want.sort((a, b) => a[0] - b[0]); want.length = Math.min(want.length, this.limit);
    const keep = new Map(want.map(w => [w[1], w]));
    for (const [key, s] of this.stood) {
      if (keep.has(key)) { s.gone = 0; continue; }
      const [id, kind] = key.split('|'), p = peers.get(+id); s.gone ||= now;
      if (!p || p.parked?.some(v => (v[0] ? 'cycle' : 'motorbike') === kind) || this.shown.get(p.id)?.bike?.kind === kind || now - s.gone > LINGER) { this.putAway(s.b); this.stood.delete(key); }
    }
    for (const [d, key, kind, v] of want) {
      let s = this.stood.get(key); const shadow = d < SHADOW;
      if (!s) this.stood.set(key, s = { b: this.takeOut(kind, shadow), v: null, shadow, gone: 0 });
      const b = s.b; b.group.visible = true; b.group.userData.noAO = d > NEAR;
      if (shadow !== s.shadow) { s.shadow = shadow; b.group.traverse(m => { if (m.isMesh) m.castShadow = shadow; }); }
      if (s.v === v) continue;
      s.v = v; const [, x, y, h, a, lean] = v, [gh, pitch] = bikeGround(this.col, x, y, a, h);
      Object.assign(b, { ridden: false, x, y, h: gh, pitch, heading: a, lean, v: 0, steer: 0.22, throttle: 0, footDown: 0, fold: undefined, sag: undefined }); b.sync();
    }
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
    for (const [, p] of list) { const o = this.shown.get(p.id), want = lookOf(p.s.shirt); if (!o) continue; if (o.c.look !== want && this.character.has(want)) this.remove(p.id); else if (o.shirt !== p.s.shirt) { o.shirt = p.s.shirt; this.character.clothe(o.c, o.shirt); o.tag.style.setProperty('--c', shirtColor(o.shirt)); } } // their looks have only now arrived, or they have changed
    this.notice();
    for (const [, p] of list) this.move(this.shown.get(p.id) || this.add(p), dt, tags);
    this.standing(peers);
  }
  // People look at whoever is near and in front of them, for a few seconds at a time, and rather at someone who is speaking.
  // I do so with my eyes only: my head goes where I look.
  notice() {
    const now = performance.now(), cam = this.camera.position, me = this.me ??= { c: this.character, sees: null, seeAt: 0, v: 0 }, all = [me];
    for (const o of this.shown.values()) if (o.c.root.visible) all.push(o);
    for (const o of all) {
      const { c } = o, face = c.face, at = c.root.position; if (o !== me) c.far = at.distanceTo(cam) > FACE;
      if (c.far) { o.sees = face.at = null; if (o !== me) c.gaze = null; continue; }
      if (now > o.seeAt) {
        o.seeAt = now + 1200 + Math.random() * 2600; o.sees = null; let best = Math.random() < 0.25 ? 2 : 0; // now and then at nobody
        for (const q of all) {
          if (q === o || !q.c.root.visible) continue;
          const to = _v.subVectors(q.c.root.position, at), d = to.length(); if (d > NOTICE || d < 0.3 || Math.abs(angleTo(c.root.rotation.y, Math.atan2(to.x, to.z))) > 1.2) continue;
          const w = (q.c.face.talking ? 3 : 1) - d / NOTICE; if (w > best) { best = w; o.sees = q; }
        }
      }
      const q = o.sees; if (q && (!q.c.root.visible || (q !== me && this.shown.get(q.p.id) !== q) || q.c.root.position.distanceTo(at) > NOTICE + 1)) o.sees = null;
      if (!o.sees) { face.at = null; if (o !== me) c.gaze = null; continue; }
      const eyes = face.at = o.eyes ??= new THREE.Vector3(); o.sees.c.bones.head.b.getWorldPosition(eyes).y += 0.09;
      if (o !== me) { const to = _v.subVectors(eyes, c.bones.head.b.getWorldPosition(_w)); to.y -= 0.09; c.gaze = o.v > 2.5 ? null : [angleTo(c.root.rotation.y, Math.atan2(to.x, to.z)) * 0.7, Math.atan2(-to.y, Math.hypot(to.x, to.z)) * 0.6]; }
    }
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
    o.posed = limbs; if (limbs) { o.acc = 0; o.fresh = false; } // a student new here (or passed on from someone who left) is posed at once

    if (o.mount && (d > MID || s.down)) o.mount = null; if (o.mount) o.fresh = true; // every frame
    const driver = this.driverOf?.(p.id), on = driver ? this.myBike(driver) || this.shown.get(driver)?.bike : null; // null too while the driver is still drawn on foot
    if (on) {
      this.dropBike(o); this.carry(o, 0); this.getOn(o, on, d, true); o.x = on.x; o.y = on.y; o.h = on.h; o.a = on.heading; o.up = 0; o.riding = true;
      if (!this.mounting(o, dt, true)) { root.position.copy(on.group.position); root.rotation.copy(on.group.rotation); if (limbs) o.c.pillion(step, on); }
    } else if (s.ride) {
      this.carry(o, 0);
      const kind = s.cycle ? 'cycle' : 'motorbike'; if (o.bike && o.bike.kind !== kind) { this.dropBike(o); o.mount = null; }
      if (!o.bike) { o.bike = this.takeOut(kind, o.shadow); o.bike.group.visible = drawn; }
      const b = o.bike; b.ridden = true; b.x = o.x; b.y = o.y; b.heading = o.a; b.v = o.v;
      const [gh, pitch] = bikeGround(this.col, o.x, o.y, o.a, s.h); b.h = o.h = gh; b.pitch = pitch; // on the ground under its tyres, as their own computer has it
      b.steer += (s.steer - b.steer) * ease(9); b.lean += (s.lean - b.lean) * ease(9); b.throttle += (s.thr - b.throttle) * ease(8); b.footDown += (s.foot - b.footDown) * ease(8);
      this.getOn(o, b, d, false); o.riding = true; b.fold = b.sag = undefined; if (o.mount?.on) o.mount.tilt(-PARK_LEAN, s.lean); b.roll(dt); b.sync();
      if (!this.mounting(o, dt, true)) { root.position.copy(b.group.position); root.rotation.copy(b.group.rotation); if (limbs) o.c.ride(step, b); }
    } else {
      if (o.riding) {
        o.riding = false; const b = o.bike || o.behind; o.trail.length = 0; // their motorbike stays until they are off it
        o.mount = b && !s.down && d < MID ? Mount.start(o.c, b, o, false, !o.bike) : null; o.leant = b.lean; if (!o.mount) o.c.standUp();
      }
      if (o.bike && (!o.mount || o.mount.clear)) this.dropBike(o);
      if (o.bike) { o.bike.v = 0; o.mount.tilt(-PARK_LEAN, o.leant); o.bike.sync(); }
      this.walked(o);
      const seat = s.sit ? this.col.seatAt(s.x, s.y, s.h) : null;
      if (seat) { o.x = seat.x; o.y = seat.y; o.a = seat.a; o.h = this.col.floor(seat.x, seat.y, seat.top); o.v = o.up = 0; }
      o.tall += ((seat ? 1.6 : EMOTES[s.emote - 1]?.low ? 1.25 : 2) - o.tall) * ease(6);
      const off = this.mounting(o, dt, false); if (!off) { root.position.set(o.x, o.h, -o.y); root.rotation.set(0, o.a, 0); }
      if (limbs && !off) { o.c.update(step, o.v < 0.05 ? 0 : o.v, o.up > 0.02); perform(o.c, step, s.emote, seat ? seat.top - o.h : null, s.emote === PET ? this.cats?.stroked(o.x, o.y, o.h, o.a) : s.emote === CLIMB ? ledge(this.col, o.x, o.y, o.h, o.a) : null); }
      this.carry(o, off ? 0 : s.food || 0, step, limbs && !off);
    }
    const at = this.staged?.(p.id); if (at) { root.visible = false; o.x = at.x; o.y = at.y; o.h = at.h || 0; } // their game draws them (src/games/watch.js); the name stays here
    this.label(o, tags && drawn);
  }
  // Someone I saw on foot a moment ago is on motorbike b: they get on from where they stood. What is sent has them there at once, and is
  // smoothed on its way here, so that is a place from a little while back.
  getOn(o, b, d, back) {
    o.behind = back ? b : null; if (o.riding) return;
    const was = o.trail[0]; o.trail.length = 0; o.mount = was && d < MID ? Mount.start(o.c, b, was, true, back) : null;
  }
  walked(o) { const now = performance.now(), T = o.trail; T.push({ x: o.x, y: o.y, h: o.h, a: o.a, at: now }); while (T.length > 1 && now - T[1].at > 150) T.shift(); }
  // Returns whether they were posed by it.
  mounting(o, dt, on) { if (o.mount && (o.mount.on !== on || !o.mount.step(dt, on ? null : o))) { o.mount = null; if (!on) o.c.standUp(); } return !!o.mount; }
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
    const life = o.p.s.life ?? 15; if (life !== o.life) { o.life = life; o.hp.style.width = `${life / 15 * 100}%`; o.hp.classList.toggle('on', life < 15); o.hp.classList.toggle('low', life < 5); } // only once it is not all there
    const said = this.said.get(o.p.chatId ?? o.p.id), say = this.bubbles && said && performance.now() < said.until && d < BUBBLE_RANGE ? said.text : '';
    if (said && !say && performance.now() >= said.until) this.said.delete(o.p.chatId ?? o.p.id);
    if (o.bub.textContent !== say) { o.bub.textContent = say; o.bub.classList.toggle('on', !!say); }
    el.style.transform = `translate(${((v.x * 0.5 + 0.5) * innerWidth).toFixed(1)}px, ${((-v.y * 0.5 + 0.5) * innerHeight).toFixed(1)}px) translate(-50%, -100%) scale(${(1 - Math.min(0.35, d / 160)).toFixed(3)})`;
  }
}
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
