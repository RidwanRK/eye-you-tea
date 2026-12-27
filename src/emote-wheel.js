// My emotes: which one I am doing, and how I pick it. 1 to 6 does one straight away. G shows them all round a wheel: hold
// it, move the mouse towards one and let go; or tap G and then click, or press its number. Moving ends an emote.
import { EMOTES } from './emotes.js';

const SHOWN = EMOTES.map((e, i) => i + 1).filter(n => !EMOTES[n - 1].hidden); // the numbers of those on the wheel
const TAP = 250, FAR = 22, MOST = 70; // ms; how far the mouse has to go to pick one, and the furthest that counts (px)
const AGAIN = 300; // ms between two emotes, so that others see the same one done twice as two

export class Emotes {
  // g: { player, sitting, $, setMode, getMode, freeRoam }
  constructor(g) {
    this.g = g; this.id = 0; this.left = 0; this.ended = 0; this.open = false; this.pick = 0; this.at = 0; this.x = this.y = 0;
    this.el = g.$('wheel');
    this.buttons = SHOWN.map((id, i) => {
      const b = document.createElement('button'), n = document.createElement('kbd'), a = i / SHOWN.length * Math.PI * 2;
      b.type = 'button'; b.tabIndex = -1; n.textContent = i + 1; b.append(n, EMOTES[id - 1].name);
      b.style.left = `${50 + Math.sin(a) * 38}%`; b.style.top = `${50 - Math.cos(a) * 38}%`;
      b.addEventListener('click', () => { if (this.open) this.choose(i + 1); }); // when the mouse is not captured
      this.el.append(b); return b;
    });
    addEventListener('keyup', e => {
      if (e.code !== 'KeyG' || !this.open) return;
      if (this.pick) this.choose(this.pick); else if (performance.now() - this.at > TAP) this.close();
    });
  }
  // on foot or on a seat, and standing still
  can() {
    const { player: P, sitting, getMode, freeRoam } = this.g;
    return getMode() === sitting || getMode() === freeRoam && !P.riding && P.sim.vz === 0 && !P.held();
  }
  // returns whether the key was used
  key(e) {
    const { sitting, getMode, freeRoam } = this.g; if (e.repeat || getMode() !== freeRoam && getMode() !== sitting) return false;
    const n = /^(Digit|Numpad)[1-9]$/.test(e.code) ? +e.code.slice(-1) : 0;
    if (n && n <= SHOWN.length) { this.choose(n); return true; }
    if (e.code !== 'KeyG') return false;
    if (this.open) this.close(); else if (!this.g.player.riding) this.show();
    return true;
  }
  click() { if (!this.open) return false; if (this.pick) this.choose(this.pick); else this.close(); return true; }
  show() {
    this.open = true; this.at = performance.now(); this.x = this.y = 0; this.aim(0); this.el.classList.add('show');
    this.g.player.grab = (dx, dy) => {
      this.x += dx; this.y += dy; const d = Math.hypot(this.x, this.y); if (d > MOST) { this.x *= MOST / d; this.y *= MOST / d; }
      const n = SHOWN.length; this.aim(d < FAR ? 0 : 1 + (Math.round(Math.atan2(this.x, -this.y) / (Math.PI * 2) * n) + n) % n);
    };
  }
  aim(n) { this.pick = n; this.buttons.forEach((b, i) => b.classList.toggle('on', i + 1 === n)); }
  close() { this.open = false; this.g.player.grab = null; this.el.classList.remove('show'); }

  choose(place) { // 1 for the first on the wheel
    this.close();
    const n = SHOWN[place - 1], e = EMOTES[n - 1], { sitting, setMode, freeRoam } = this.g;
    if (this.id === n) { if (!e.secs) this.stop(); return; } // again: enough of it
    if (!this.can() || performance.now() - this.ended < AGAIN) return;
    if (sitting.on && e.standing) { if (e.low) return; setMode(freeRoam); }
    this.id = n; this.left = e.secs || Infinity;
  }
  stop() { if (this.id) { this.id = 0; this.ended = performance.now(); } }
  // Every frame, before I am drawn: whether it goes on.
  update(dt) {
    const { player, sitting } = this.g;
    if (this.open && player.riding) this.close();
    if (this.id && ((this.left -= dt) <= 0 || !this.can() || sitting.on && EMOTES[this.id - 1].standing)) this.stop();
    player.emote = this.id; player.low = !!this.id && !!EMOTES[this.id - 1].low;
  }
}
