// On the back of someone else's motorbike. Walk up to a rider who has stopped and press E; E again gets off once they
// slow down. The server says who rides with whom (server/room.js) and tells everyone; each game then draws a passenger
// on the motorbike it draws the driver on (src/others.js), so the two never come apart, whatever the network does.
// This keeps that list, and is the game mode (like free-roam.js) you are in while you are the passenger: the driver has
// the keys, you look around. It needs the game server: on the relays (src/net.js) nobody is offered a ride.
import { PILLION } from '../../shared/pillion.js';
import { stepOff } from '../../shared/sim.js';

const ANSWER = 3000; // ms to wait for the server's answer
const LOST = 1.5;    // s without the driver before getting off by myself

export class Pillion {
  // g: { net, player, others, hud, audio, audioEnv, toast, $, col, games, setMode, getMode, freeRoam }
  constructor(g) {
    this.g = g;
    this.rides = new Map(); // passenger's id -> driver's id, everyone here
    this.offAt = new Map(); // passenger's id -> when they got off
    this.driver = 0;        // who I ride with, 0 for nobody
    this.asked = 0; this.lost = 0; this.hint = 0;
    g.net.onRide = m => this.on(m);
    g.others.driverOf = id => this.rides.get(id) || 0;
    g.others.myBike = id => (id === g.net.id && g.player.riding ? g.player.bike : null);
  }
  get aboard() { return this.driver !== 0; }
  name(id) { return this.g.net.peers.get(id)?.name || 'The driver'; }
  taken(id) { for (const d of this.rides.values()) if (d === id) return true; return false; }
  // passengers are no obstacle of their own: the motorbike they are on is (src/main.js). Nor for a moment after getting
  // off, while they are still drawn where it was: they would shove their driver aside.
  isPassenger(id) { return this.rides.has(id) || performance.now() - (this.offAt.get(id) ?? -Infinity) < 1000; }

  // Whose motorbike E would put me on the back of, or null: someone who has stopped within reach, with a free seat, and
  // nearer than my own motorbike or bicycle. A bicycle carries only its rider.
  near() {
    const { net, player, games, getMode, freeRoam } = this.g, s = player.sim;
    if (!net.canChat || getMode() !== freeRoam || player.riding || s.vz !== 0 || games.inCircle() || games.sports.near()) return null;
    const own = player.nearBike; let best = null, d = own ? Math.min(PILLION.reach, Math.hypot(own.x - s.x, own.y - s.y)) : PILLION.reach;
    for (const p of net.peers.values()) {
      if (!p.play || !p.s?.ride || p.s.cycle || p.s.v > PILLION.slow || Math.abs(p.s.h - s.h) > 0.5 || this.taken(p.id)) continue;
      const k = Math.hypot(p.s.x - s.x, p.s.y - s.y); if (k < d) { d = k; best = p; }
    }
    return best;
  }
  // returns whether the key was used
  key(e) {
    if (e.code !== 'KeyE' || e.repeat) return false;
    if (this.aboard) { this.getOff(); return true; }
    if (this.asked && performance.now() - this.asked < ANSWER) return true; // the answer is on its way
    const p = this.near(); if (!p) return false;
    this.asked = performance.now();
    this.g.net.sayWhere(); // so that the server judges me where I stand
    this.g.net.ride({ on: p.id }); return true;
  }
  getOff() {
    const B = this.g.others.shown.get(this.driver)?.bike, { toast, setMode, freeRoam, col } = this.g;
    if (B && Math.abs(B.v) > PILLION.off) return toast('Wait until it slows down to get off', 1800);
    if (B && !stepOff(B, col, true)) return toast('No room to get off here', 1800);
    setMode(freeRoam);
  }

  // ---------------------------------------------------------------- what the server says
  on(m) {
    const { net, toast, player, getMode, setMode, freeRoam } = this.g, me = net.id;
    if (m.t === 'rides') { // everyone's, on coming in; none, when the connection is lost
      this.rides = new Map(Array.isArray(m.list) ? m.list : []); this.asked = 0;
      if (this.aboard && this.rides.get(me) !== this.driver) setMode(freeRoam);
      return;
    }
    if (m.no) {
      this.asked = 0;
      const say = { taken: 'Someone is on the back already.', cycle: 'A bicycle carries only one.', moving: 'They have to stop first.', far: 'Go closer to get on.', gone: 'They have got off.' }[m.no];
      if (say) toast(say, 2500); return;
    }
    if (m.on) {
      this.rides.set(m.id, m.on);
      if (m.on === me) toast(`${this.name(m.id)} is riding with you`, 3000);
      if (m.id !== me) return;
      this.asked = 0;
      if (getMode() !== freeRoam || player.riding) { this.rides.delete(me); net.ride({ off: 1 }); return; } // I have begun something else meanwhile
      this.driver = m.on; this.lost = 0; setMode(this);
      toast(`Riding with ${this.name(m.on)} · E get off when it slows down`, 5000);
      return;
    }
    const driver = this.rides.get(m.id), t = performance.now(); this.rides.delete(m.id);
    for (const [id, at] of this.offAt) if (t - at > 1000) this.offAt.delete(id);
    this.offAt.set(m.id, t);
    if (driver === me && m.why === 'self') toast(`${this.name(m.id)} got off`, 2000);
    if (m.id === me && this.aboard) {
      if (m.why === 'stopped') toast(`${this.name(this.driver)} got off the motorbike`, 2500);
      setMode(freeRoam);
    }
  }

  // ---------------------------------------------------------------- the game mode
  enter() { this.g.player.mask = 0; }
  update(dt) {
    const { player, hud, audio, others } = this.g, B = others.shown.get(this.driver)?.bike;
    hud.update(player);
    audio.update(dt, { ...this.g.audioEnv(), roll: player.speed, engine: B ? { v: Math.abs(B.v), thr: B.throttle } : null });
  }
  // Every frame, paused or not, once the others have been moved: me and the camera, along with the motorbike.
  follow(dt) {
    if (!this.aboard) return;
    const { player, others, setMode, freeRoam } = this.g, B = others.shown.get(this.driver)?.bike;
    if (B) { this.lost = 0; player.carry(B, dt); return; }
    player.updateCamera(dt);
    if ((this.lost += dt) > LOST) setMode(freeRoam);
  }
  // Off, for whatever reason: beside the motorbike, on the right (its driver steps off to the left) if there is room.
  exit() {
    const { net, player, col } = this.g, s = player.sim;
    this.driver = 0;
    if (this.rides.delete(net.id)) net.ride({ off: 1 });
    const [x, y] = stepOff(s, col, true) || [s.x, s.y]; // no room: where the motorbike is there is always enough
    player.setDown(x, y, col.floor(x, y, s.h));
  }
}
