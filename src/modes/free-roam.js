// Free roam: walk and cycle anywhere on campus, alone or with whoever else is on. A game mode decides what happens while
// you play; the campus, the other players and the screens around play (loading, start, pause: main.js) stay the same
// whatever the mode. The glass bridge and the sports games (src/games/) are other modes with the same three methods:
//   enter()             play begins in this mode
//   update(dt, real)    every frame while playing; dt is capped at 50 ms for smoothing, real is the time that passed
//   exit()              play in this mode ends
// g: what a mode may use, from main.js: { player, hud, audio, toast, $, audioEnv }, pillion (pillion.js) , sitting (sitting.js), petting (petting.js) and shop (src/shop.js)
export class FreeRoam {
  constructor(g) { this.g = g; this.prompt = ''; this.hint = 0; }

  enter() {
    this.on = true; this.g.player.onEvent = e => this.bikeSays(e);
    this.hint = 10; this.g.$('hint').style.opacity = 1; // the controls, at the bottom, for the first ten seconds
  }

  update(dt, real) {
    const { player, hud, audio, $ } = this.g;
    player.update(real); if (!this.on) return; // that was a crash: another mode has taken over (src/modes/fallen.js)
    hud.update(player);
    const rider = this.g.pillion?.near(), cat = this.g.petting?.near(), near = player.nearBike, text = this.g.shop?.here()?.offer() || (rider ? `Ride with ${rider.name}` : cat ? 'Pet the cat' : this.g.sitting?.near() ? 'Sit down' : near ? `Ride the ${near.kind === 'cycle' ? 'bicycle' : 'motorbike'}` : '');
    if (text !== this.prompt) { this.prompt = text; if (text) $('promptTxt').textContent = text; $('prompt').classList.toggle('show', !!text); }
    const cycle = player.sim.bike.kind === 'cycle'; // no engine: only its tyres are heard
    audio.update(dt, { ...this.g.audioEnv(), roll: player.riding ? player.speed * (cycle ? 2 : 1) : 0, engine: player.riding && !cycle && !player.mount?.busy ? { v: player.speed, thr: player.bike.throttle } : null });
    if (this.hint > 0 && (this.hint -= dt) <= 0) $('hint').style.opacity = 0;
  }

  exit() {
    this.on = false; this.g.player.onEvent = null;
    this.prompt = ''; this.g.$('prompt').classList.remove('show');
  }

  bikeSays(r) {
    const { toast, player } = this.g;
    if (r === 'on') toast(player.sim.bike.kind === 'cycle' ? 'W pedal · S brake · A D steer · Shift faster · E get off' : 'W throttle · S brake · A D steer · Shift boost · E get off', 5000);
    else if (r === 'fast') toast('Slow down to get off', 1800);
    else if (r === 'blocked') toast('No room to get off here', 1800);
  }
}
