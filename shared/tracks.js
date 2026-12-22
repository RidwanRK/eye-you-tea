// @ts-check
// The race tracks (data/tracks/*.json, made by scripts/make-track.js). To add one: write its route file, run
// `npm run make:track`, and list it here. The first is where the Race button sends people when no race is waiting.
import ringRoad from '../data/tracks/ring-road.json' with { type: 'json' };

/** @typedef {import('./race.js').Track} Track */
/** @type {Track[]} */
export const TRACKS = /** @type {any} */ ([ringRoad]);
/** @param {unknown} id @returns {Track | undefined} */
export const trackById = id => TRACKS.find(t => t.id === id);
