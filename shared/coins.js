// @ts-check
// Coins: won in the mini-games, spent at the shop in the CDS. The game server keeps everyone's (server/purse.js) and is
// the only one to change them; the game shows what it is told (src/coins.js). Both read the prices and winnings here.
//
// How the numbers fit together. Prices are about what the food costs in taka. An over in the nets or five penalties take
// under a minute and bring in some 10 to 20 coins, so tea is one good turn away and a meal three to six; crossing the
// whole glass bridge (15 panels) pays for most meals at once.

/** coins for each goal (penalties), run (cricket nets) and glass panel that holds under you (the glass bridge) */
export const REWARDS = { goal: 5, run: 1, glass: 5 };

// look: the model made for it (src/food.js); inHand: lifted to the mouth, the rest is eaten off the plate.
// What someone carries travels as its number here, from 1 (WireState.food): add new ones at the end, at most 15.
export const MENU = [
  { name: 'Dudh cha', price: 10, look: 'milkTea', inHand: true },
  { name: 'Rong cha', price: 5, look: 'blackTea', inHand: true },
  { name: 'Chaap rice', price: 60, look: 'chaapRice', inHand: false },
  { name: 'DPS', price: 35, look: 'roll', inHand: true }, // dim, porota, sausage
  { name: 'Khichuri chaap', price: 70, look: 'khichuri', inHand: false },
  { name: 'Chicken fry', price: 50, look: 'chicken', inHand: false },
  { name: 'Meat box', price: 90, look: 'meatBox', inHand: false },
  { name: 'Pasta', price: 65, look: 'pasta', inHand: false },
];

// Where the server lets coins be won and spent: map metres, and how far from there (tests/coins.test.js holds these
// against the places themselves: src/games/penalties.js, src/games/nets.js, src/shop.js).
export const PLACES = {
  penalties: { x: 181.92, y: 1.06, r: 10 },
  nets: { x: 232.89, y: 23.26, r: 10 },
  shop: { x: 134.24, y: 35.76, r: 1.5 },
};
