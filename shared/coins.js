// @ts-check
// Coins: won in the mini-games, spent at the shops: in the CDS and the Rocket. The game server keeps everyone's (server/purse.js) and is
// the only one to change them; the game shows what it is told (src/coins.js). Both read the prices and winnings here.
//
// How the numbers fit together. Prices are about what the food costs in taka. An over in the nets or five penalties take
// under a minute and bring in some 10 to 20 coins, so tea is one good turn away and a meal three to six; crossing the
// whole glass bridge (15 panels) pays for most meals at once. Fish are sold at the shop, and pay by how hard they are to
// land (shared/fish.js): an ordinary one some 4 to 20 coins for a minute's fishing, a rare one a meal or more.

/** coins for each goal (penalties), run (cricket nets) and glass panel that holds under you (the glass bridge) */
export const REWARDS = { goal: 5, run: 1, glass: 5 };

// look: the model made for it (src/food.js); inHand: lifted to the mouth, the rest is eaten off the plate.
// heals: life it gives back when all of it is eaten (of the 100 in shared/fight.js), an equal part with every bite: about a coin for
// each, a big plate a little cheaper. Life does not come back in any other way.
// What someone carries travels as its number here, from 1 (WireState.food): add new ones at the end, at most 15.
export const MENU = [
  { name: 'Dudh cha', price: 10, heals: 10, look: 'milkTea', inHand: true },
  { name: 'Rong cha', price: 5, heals: 5, look: 'blackTea', inHand: true },
  { name: 'Chaap rice', price: 60, heals: 55, look: 'chaapRice', inHand: false },
  { name: 'DPS', price: 35, heals: 30, look: 'roll', inHand: true }, // dim, porota, sausage
  { name: 'Khichuri chaap', price: 70, heals: 70, look: 'khichuri', inHand: false },
  { name: 'Chicken fry', price: 50, heals: 45, look: 'chicken', inHand: false },
  { name: 'Meat box', price: 90, heals: 100, look: 'meatBox', inHand: false },
  { name: 'Pasta', price: 65, heals: 60, look: 'pasta', inHand: false },
  { name: 'Coffee', price: 20, heals: 15, look: 'coffee', inHand: true },
  // stationery (kept): carried in the hand for a little while, then put in the bag
  { name: 'Pen', price: 10, look: 'pen', inHand: true, kept: true },
  { name: 'Pencil', price: 8, look: 'pencil', inHand: true, kept: true },
  { name: 'Khata (notebook)', price: 40, look: 'khata', inHand: true, kept: true },
  { name: 'File', price: 25, look: 'file', inHand: true, kept: true },
  { name: 'Scale (ruler)', price: 15, look: 'scale', inHand: true, kept: true },
  { name: 'Calculator', price: 120, look: 'calculator', inHand: true, kept: true },
];

/** In how many bites or sips it is eaten (src/carry.js), and the least time from one to the next, ms, that the server believes. */
export const BITES = { drink: 5, roll: 6, plate: 9 }, CHEW = 3500;
/** @param {{ look: string, inHand: boolean }} it @returns {keyof typeof BITES} */
export const wayOf = it => (it.look === 'roll' ? 'roll' : it.inHand ? 'drink' : 'plate');

// Sold there too: a stone to throw at a panel of the next row on the glass bridge, which shows whether it holds
// (server/games.js). max: how many someone may have at once, and so use in one match: a few guesses less, never a sure way
// across. Dear on purpose, so that they stay rare: more than crossing the whole bridge pays (15 panels). Bought as { t: 'buy', item: 'stone' }.
export const STONE = { name: 'Stone (for glass bridge)', price: 80, max: 3 };

// Where the server lets coins be won and spent: map metres, and how far from there (tests/coins.test.js
// and tests/fishing.test.js hold these
// against the places themselves: src/games/penalties.js, src/games/nets.js, src/shop.js, src/rocket.js).
export const PLACES = {
  penalties: { x: 181.92, y: 1.06, r: 10 },
  nets: { x: 232.89, y: 23.26, r: 10 },
  shop: { x: 134.24, y: 35.76, r: 1.5, h: 0.6 }, // the West Shop in the CDS; h: the height of its floor
  rocket: { x: 53.73, y: 93.99, r: 1.5, h: 0.3 }, // the round shop between the halls (src/rocket.js)
  fishing: { x: 94.95, y: -0.02, r: 3 }, // src/games/fishing.js
};
/** The shops: where, what they sell (places in MENU, in the order of their price list), whether they sell stones and buy fish, and
 * which weapons they have (numbers in ARMS, shared/fight.js, from 1). Those are the dear things: some thirty to two hundred goals. */
export const SHOPS = [
  { at: PLACES.shop, items: [0, 1, 2, 3, 4, 5, 6, 7], stones: true, fish: true, arms: [4, 5, 6] },
  { at: PLACES.rocket, items: [0, 1, 8, 9, 10, 11, 12, 13, 14], stones: false, fish: false, arms: [1, 2, 3] }, // stationery, tea and coffee
];
