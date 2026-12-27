// @ts-check
// Who may connect, and how often: small pieces used by the Worker (server/worker.js), the rooms and the wallets.

/** Whether a WebSocket is asked for by a page of this very site. A browser always says which site is asking (Origin), so
 * no other site can use its visitors to fill the campus. A program says what it likes: this is no protection against one.
 * @param {URL} url @param {string | null} origin */
export function sameSite(url, origin) {
  if (origin === null) return true;
  let from; try { from = new URL(origin); } catch (e) { return false; }
  return from.host === url.host || isLocal(url.hostname) && isLocal(from.hostname); // vite's own port, while developing
}
/** @param {string} host */
export const isLocal = host => host === 'localhost' || host === '127.0.0.1' || host === '[::1]';

/** The network an address is counted under: an IPv4 address, or the first half of an IPv6 one, as a home or a phone has
 * all the addresses that begin with it. @param {string | null} ip */
export function network(ip) {
  if (!ip || !ip.includes(':') || ip.includes('.')) return ip || '';
  const [a, b] = ip.toLowerCase().split('::'), head = a ? a.split(':') : [], tail = b ? b.split(':') : [];
  const all = b === undefined ? head : [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail];
  return all.slice(0, 4).map(h => h.replace(/^0+(?=.)/, '')).join(':');
}

/** Something allowed at a pace: up to `max` saved up, one more every `every` ms. @typedef {{ n: number, at: number }} Pace */
/** Whether it is allowed now; it is then used up. @param {Pace} p @param {number} now @param {number} every @param {number} max @param {number} [n] */
export function take(p, now, every, max, n = 1) {
  p.n = Math.min(max, p.n + Math.max(0, now - p.at) / every); p.at = now;
  if (p.n < n) return false;
  p.n -= n; return true;
}

/** 0 up to 1, that nobody can work out from the ones before it, as they could Math.random's: it decides which glass holds
 * and which fish bites. */
export const chance = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
