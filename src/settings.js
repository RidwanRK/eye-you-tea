// Player settings, saved only in this browser (NFR-6).
const KEY = 'eyeyoutea.settings.v1';
const DEFAULTS = { quality: 'auto', resolved: null, sens: 1.0, invertY: false, labels: true, chat: true, bubbles: true, volume: 0.7, muted: false, name: '', shirt: null, bests: {}, guided: false }; // bests: the single-player mini-games' best scores; guided: has been shown what there is to do on campus

export const settings = { ...DEFAULTS };
try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* storage blocked: use defaults */ }
delete settings.device; // kept for the motorbike races' leaderboard, which are gone

export function saveSettings() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ }
}
