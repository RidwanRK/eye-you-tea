// @ts-check
// The fish in the pond by the cafeteria (src/games/fishing.js): what bites, how it fights, and what the shop in the CDS
// pays for it. The game server decides which fish has taken the bait and keeps what is caught (server/purse.js); the game
// plays the fight. The tougher the fish, the more it is worth.

// grams: the smallest and the largest. price: coins for a middling one. near, far: how often it bites close to the wall and
// out in the middle. plump: grams for a fish of 1 cm, times 1000 (its weight grows with the cube of its length).
// The fight (src/games/angling.js): pull 0..1, speed m/s, stamina s, jumps (chance after each run), wild (0..1: how short
// its rests are). bite: what the float does; window: s to strike in.
// secs: the least time in which one can be cast for, hooked and landed. The server takes no fish faster (tests/fishing.test.js).
export const FISH = [
  { name: 'Puti', grams: [40, 150], price: 4, near: 34, far: 7, plump: 14, pull: 0.16, speed: 0.9, stamina: 3, jumps: 0, wild: 0.2, bite: 'peck', window: 1.9, secs: 4 },
  { name: 'Tilapia', grams: [200, 900], price: 8, near: 30, far: 13, plump: 18, pull: 0.36, speed: 1.2, stamina: 5, jumps: 0, wild: 0.3, bite: 'peck', window: 1.8, secs: 5 },
  { name: 'Mrigel', grams: [500, 2200], price: 14, near: 12, far: 20, plump: 11, pull: 0.48, speed: 1.5, stamina: 8, jumps: 0, wild: 0.35, bite: 'lift', window: 1.8, secs: 6 },
  { name: 'Rui', grams: [800, 4500], price: 22, near: 8, far: 22, plump: 12, pull: 0.58, speed: 1.8, stamina: 11, jumps: 0.08, wild: 0.45, bite: 'sink', window: 1.7, secs: 7 },
  { name: 'Shol', grams: [400, 1800], price: 32, near: 11, far: 9, plump: 9, pull: 0.68, speed: 2.4, stamina: 14, jumps: 0.35, wild: 0.65, bite: 'dash', window: 1.5, secs: 8 },
  { name: 'Katla', grams: [1500, 9000], price: 45, near: 2.5, far: 15, plump: 16, pull: 0.8, speed: 1.9, stamina: 20, jumps: 0.05, wild: 0.5, bite: 'lift', window: 1.6, secs: 10 },
  { name: 'Boal', grams: [1500, 8000], price: 65, near: 2, far: 9, plump: 7, pull: 0.9, speed: 2.5, stamina: 25, jumps: 0.15, wild: 0.7, bite: 'dash', window: 1.4, secs: 12 },
  { name: 'Chitol', grams: [1500, 7000], price: 100, near: 0.5, far: 5, plump: 8, pull: 1, speed: 2.7, stamina: 26, jumps: 0.45, wild: 0.85, bite: 'sink', window: 1.3, secs: 14 },
];
export const BAG = 10;              // fish someone may have at once: a new one then takes the place of the cheapest
export const CAST = { min: 4, max: 20 }; // metres from the angler at which the float can land

/** @typedef {[number, number]} Caught a place in FISH, and grams */

/** 0 for the smallest of its kind, 1 for the largest @param {number} sp @param {number} g */
export const sizeOf = (sp, g) => { const [lo, hi] = FISH[sp].grams; return Math.min(1, Math.max(0, (g - lo) / (hi - lo))); };
/** Coins the shop pays @param {number} sp @param {number} g */
export const worth = (sp, g) => Math.round(FISH[sp].price * (0.8 + 0.5 * sizeOf(sp, g)));
/** Length in cm @param {number} sp @param {number} g */
export const lengthOf = (sp, g) => Math.cbrt((g * 1000) / FISH[sp].plump);
/** @param {Caught[]} list */
export const worthAll = list => list.reduce((n, [sp, g]) => n + worth(sp, g), 0);
/** @param {unknown} f @returns {f is Caught} */
export const isFish = f => Array.isArray(f) && f.length === 2 && Number.isInteger(f[0]) && !!FISH[f[0]] && Number.isInteger(f[1]) && f[1] >= FISH[f[0]].grams[0] && f[1] <= FISH[f[0]].grams[1];

/** What takes the bait at this distance; big ones are rarer than small ones. @param {number} dist @param {() => number} [random] @returns {Caught} */
export function bite(dist, random = Math.random) {
  const k = Math.min(1, Math.max(0, (dist - CAST.min) / (CAST.max - CAST.min))) || 0, w = FISH.map(f => f.near + (f.far - f.near) * k);
  let x = random() * w.reduce((a, b) => a + b, 0), sp = 0; while (sp < FISH.length - 1 && (x -= w[sp]) >= 0) sp++;
  const [lo, hi] = FISH[sp].grams; return [sp, Math.round(lo + (hi - lo) * random() ** 1.7)];
}
/** One more in the bag; if it is full, the cheapest goes back. @param {Caught[]} bag @param {Caught} f @returns {Caught[]} */
export function bagged(bag, f) {
  const all = [...bag, f]; if (all.length <= BAG) return all;
  const least = all.reduce((m, q, i) => (worth(...q) < worth(...all[m]) ? i : m), 0); return all.filter((_, i) => i !== least);
}
