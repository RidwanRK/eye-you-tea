// Racing: from the countdown until you cross the finish line (src/racing.js switches to it and back to free roam).
// The same three methods as free roam (src/modes/free-roam.js). The race server moves you (player.js raceSteps), so
// there is no getting off and no jumping; the race's own screen (place, lap, time) is drawn by racing.js.
export class RaceMode {
  constructor(g) { this.g = g; } // g: { player, hud, audio, $, audioEnv }

  enter() {
    this.g.player.onEvent = null;
    this.g.$('prompt').classList.remove('show'); this.g.$('hint').style.opacity = 0;
  }
  update(dt, real) {
    const { player, hud, audio } = this.g;
    player.update(real);
    hud.update(player, dt);
    audio.update(dt, { ...this.g.audioEnv(), roll: player.speed, engine: { v: player.speed, thr: player.bike.throttle } });
  }
  exit() {}
}
