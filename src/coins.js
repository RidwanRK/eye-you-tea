// My coins, as the game server last told me (server/purse.js): shown here, never decided here, so changing anything in the
// browser changes only what that browser shows. null: not known, as without the server there are none to win or spend.
// The fish I have caught and not sold yet are kept and told by it likewise.
// They belong to a secret key kept in this browser: whoever has the key has the coins, so it is sent to the server only.
export { STONE, MENU, REWARDS } from '../shared/coins.js';
import { ARMS } from '../shared/fight.js';
import { isFish } from '../shared/fish.js';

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
  stones: 0,       // for the glass bridge (STONE)
  fish: [],        // [kind, grams] (shared/fish.js)
  arms: [],        // the weapons I own, by number (ARMS)
  onChange: null, // (how many came or went): show it (src/shop.js)
  // { coins, change, stones? } from the server, or null when the connection to it is lost
  hear(m) { if (!m) this.arms = []; this.coins = Number.isInteger(m?.coins) ? m.coins : null; this.stones = !m ? 0 : Number.isInteger(m.stones) ? m.stones : this.stones; this.onChange?.(this.coins === null ? 0 : m.change | 0); },
  // { list } from the server
  armed(m) { if (Array.isArray(m.list)) { this.arms = m.list.filter(n => ARMS[n - 1]); this.onChange?.(0); } },
  // { bag } from the server
  bagged(m) { if (Array.isArray(m.bag)) { this.fish = m.bag.filter(isFish); this.onChange?.(0); } },
};
