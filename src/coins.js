// My coins, as the game server last told me (server/purse.js): shown here, never decided here, so changing anything in the
// browser changes only what that browser shows. null: not known, as without the server there are none to win or spend.
// They belong to a secret key kept in this browser: whoever has the key has the coins, so it is sent to the server only.
export { MENU, REWARDS } from '../shared/coins.js';

const KEY = 'eyt-wallet';
/** The key of my coins, made up on the first visit. */
export const walletKey = (() => {
  let key = null; try { key = localStorage.getItem(KEY); } catch (e) { /* no storage: coins for this visit only */ }
  if (/^[a-z0-9]{32}$/.test(key || '')) return key;
  key = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
  try { localStorage.setItem(KEY, key); } catch (e) { /* likewise */ }
  return key;
})();

export const wallet = {
  coins: null,
  onChange: null, // (how many came or went): show it (src/shop.js)
  // { coins, change } from the server, or null when the connection to it is lost
  hear(m) { this.coins = Number.isInteger(m?.coins) ? m.coins : null; this.onChange?.(this.coins === null ? 0 : m.change | 0); },
};
