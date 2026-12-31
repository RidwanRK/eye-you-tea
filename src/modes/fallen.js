// Knocked down: off the motorbike by a crash, or off one's feet by a blow or by somebody else's motorbike. A game mode (like
// free-roam.js) from the moment you go down until you stand again: a real fall (src/tumble.js), and up again from where you came
// to lie. Whoever is out of life stays there until they wake up at the Medical Centre (src/fights.js).
import { Vector3 } from 'three';
import { Tumble, Faint, follow } from '../tumble.js';
import { angleTo } from '../../shared/math.js';
import { dismount } from '../../shared/sim.js';

const ALL = 511;      // every key of the simulation (shared/sim.js)
const LAID = -1.32;   // rad: how far over a motorbike lies on its side

/** Someone goes down, thrown at vx, vy (map) and up, m/s. Walls stop them, as they do whoever walks. */
export function knockDown(A, col, vx, vy, up, onHit) {
  const T = new Tumble(A, new Vector3(vx, up, -vy), (x, z, y) => col.floor(x, -z, y), onHit);
  T.doll.walls = q => { const [x, y] = col.resolve(q.x.x, -q.x.z, q.r, false, q.x.y - q.r); return x === q.x.x && -y === q.x.z ? null : [x, -y]; };
  return T;
}

/** Someone standing is knocked out by a blow that goes dx, dy over the map: they turn to who hit them, unless that was from behind, and fall on their back. */
export function knockOut(A, col, dx, dy, onHit) {
  const a = A.root.rotation.y, off = Math.hypot(dx, dy) > 0.01 ? angleTo(a, Math.atan2(-dx, dy)) : 0;
  return new Faint(A, a + (Math.abs(off) < 2 ? off : 0), (x, z, y) => col.floor(x, -z, y), (x, z, y) => !col.blocked(x, -z, 0.25, y), onHit);
}

export class Fallen {
  // g: { player, hud, audio, audioEnv, col, sfx, setMode, freeRoam }
  constructor(g) { this.g = g; this.T = null; }
  /** how: { vx, vy, up } as I am thrown, or { blow: [dx, dy] } if it knocks me out where I stand; out: whether I stay down */
  fall(how, out = false) {
    if (this.T && out && this.T.up < 0) { this.T.stay = true; return; } // down already, and now it turns out to be for good
    this.how = how; this.out = out; if (this.T) this.begin(); else this.g.setMode(this);
  }
  enter() { this.g.player.mask = ALL; this.begin(); }
  begin() {
    this.g.player.mount = null;
    const { player: P, col, sfx } = this.g, s = P.sim, { vx, vy, up, blow } = this.how, thud = v => { sfx.thud(1.6 + Math.min(1, v / 8)); sfx.smack(0.7); };
    this.T = blow && !s.ride ? knockOut(P.char, col, ...blow, thud) : knockDown(P.char, col, vx, vy, up, thud);
    this.T.stay = this.out; s.climb = null; s.vx = s.vy = s.vz = 0; s.speed = 0;
    if (s.ride) { dismount(s); s.bike.lean = LAID; }
  }
  /** s since I went down */
  get since() { return this.T ? this.T.t : Infinity; }
  update(dt, real) {
    const { player: P, hud, audio, audioEnv, setMode, freeRoam } = this.g, s = P.sim, T = this.T;
    P.update(real); const more = T.update(Math.min(real, 0.1), s.heading);
    follow(T, P, 0.33);
    P.low = T.down && T.up < 1.2;
    hud.update(P); audio.update(dt, { ...audioEnv(), roll: 0, engine: null });
    if (!more) setMode(freeRoam);
  }
  exit() { const P = this.g.player; P.mask = 0; P.low = false; this.T = null; }
}
