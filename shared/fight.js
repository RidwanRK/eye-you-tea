// @ts-check
// Life, what one can hit others with, and what a crash does. The game server goes by this (server/fights.js) and is the one
// to say what happens; the game shows it (src/fights.js), and goes by it alone where there is no server.
//
// How the numbers fit together. Everyone has LIFE. It does not come back by itself: food does that, a little with every bite
// (`heals` in shared/coins.js). The dearer a weapon, the less time whoever is hit has to hit back before they are knocked out:
// 25 blows and 12 s with bare fists, 15 and 9 s with the umbrella, 8 and 5 s with the steel scale, 5 and 3 s with the cricket
// bat, 4 and 2 s with the hockey stick. The heavy ones (`fells`) knock people off their feet once, as they take them below
// HALF; whoever has been down cannot be hit until SAFE after they are up again, which is their chance to get away. Weapons are bought once and kept (server/purse.js).
export const LIFE = 100, HALF = LIFE / 2;
export const DOWN = 3900, SAFE = 2500;          // ms on the ground and getting up (src/tumble.js); ms after that
export const OUT = 5500;                        // ms knocked out, before waking up at the Medical Centre
export const NEWCOMER = 8000;                   // ms after coming in, or waking up, that nobody can hit you (unless you hit first)

// key: what it is bought and drawn as (src/weapons.js); harm: life it takes; reach: m between the two; every: ms from one blow to
// the next; at: s into a blow that it lands; fells: can knock them down (knocksDown). What someone holds travels as its number here, from 1
// (WireState.arm): add new ones at the end, at most 7.
/** @typedef {{ key: string, name: string, price: number, harm: number, reach: number, every: number, at: number, fells: boolean }} Arm */
/** @type {Arm} */
export const FISTS = { key: 'fists', name: 'Fists', price: 0, harm: 4, reach: 1.4, every: 520, at: 0.17, fells: false };
/** @type {Arm[]} */
export const ARMS = [
  { key: 'umbrella', name: 'Umbrella', price: 150, harm: 7, reach: 1.75, every: 620, at: 0.24, fells: false },
  { key: 'tsquare', name: 'T-square', price: 240, harm: 9, reach: 1.75, every: 680, at: 0.25, fells: false },
  { key: 'metre', name: 'Steel metre scale', price: 380, harm: 13, reach: 1.9, every: 740, at: 0.26, fells: false },
  { key: 'lathi', name: 'Lathi (bamboo)', price: 320, harm: 11, reach: 2.15, every: 760, at: 0.27, fells: false },
  { key: 'bat', name: 'Cricket bat', price: 600, harm: 20, reach: 1.8, every: 950, at: 0.31, fells: true },
  { key: 'hockey', name: 'Hockey stick', price: 900, harm: 26, reach: 1.95, every: 1050, at: 0.33, fells: true },
];
/** What number n is, 0 being bare hands. @param {number} n @returns {Arm | undefined} */
export const armOf = n => (n === 0 ? FISTS : ARMS[n - 1]);
/** Whether a blow knocks down someone who has this much life. @param {Arm} W @param {number} life @returns {boolean} */
export const knocksDown = (W, life) => W.fells && life >= HALF && life - W.harm < HALF;

// A crash: `v` is how fast it was (m/s): the speed a wall took away, or how fast two came together. A motorbike cruises at 9
// and boosts to 18: a nudge does nothing, head on into a wall at a cruise costs an eighth of one's life, at full boost a third. Being
// run into on foot is a little worse, but no single crash knocks out someone who had all their life.
export const HARD = 7;
/** Life it takes; 0: not hard enough to fall. @param {number} v @param {boolean} [run] on foot, run into by a motorbike @returns {number} */
export const crashHarm = (v, run = false) => (v < HARD ? 0 : Math.round(Math.min(18 * 2, v) * 2.5 * (run ? 1.2 : 1) - (run ? 12 : 10)));

// Furniture is no cover for whoever sits on it: how near to them (m) nothing counts as being in between.
export const SEATED = 0.8;

// In a state it takes four bits (15: all of it); 0 only when knocked out.
/** @param {number} life @returns {number} */
export const level = life => (life <= 0 ? 0 : Math.max(1, Math.round(life / LIFE * 15)));

// In front of the Medical Centre, where those who were knocked out wake up (a: looking away from it), and where their motorbike waits.
export const WAKE = { x: -194, y: 90, h: 0, a: Math.PI / 2, bike: { x: -192, y: 94, a: Math.PI / 2 + 0.4 } };
