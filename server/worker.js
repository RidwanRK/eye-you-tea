// The Cloudflare Worker: serves the game (dist/), and its multiplayer server.
//   /ws                 a player connecting: to the first public copy of the campus with room (?ch=1, 2, … when
//                       full), or to a private room (?room=name)
//   /admin/…            for moderators, with the ADMIN_TOKEN secret (docs/SERVER.md); off when the secret is not set
//   anything else       the game's files
import { sameSite, isLocal, network } from './guard.js';
export { Channel, Wallet } from './channel.js';

const ROOM = /^[a-z0-9-]{1,24}$/, CHANNELS = 50;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/ws') return connect(request, env, url);
    if (url.pathname.startsWith('/admin/')) return admin(request, env, url);
    return env.ASSETS.fetch(request);
  },
};

// The copies of the campus, placed in Asia-Pacific, near Dhaka.
const channel = (env, name) => env.CHANNELS.get(env.CHANNELS.idFromName(name), { locationHint: 'apac' });
function channelName(url) {
  const room = (url.searchParams.get('room') || '').toLowerCase();
  if (room) return ROOM.test(room) ? `room:${room}` : null;
  const ch = parseInt(url.searchParams.get('ch'), 10) || 1;
  return ch >= 1 && ch <= CHANNELS ? `main-${ch}` : null;
}

async function connect(request, env, url) {
  if (request.headers.get('Upgrade') !== 'websocket') return new Response('expected a WebSocket', { status: 426 });
  const name = channelName(url); if (!name) return new Response('no such room', { status: 404 });
  if (!sameSite(url, request.headers.get('Origin'))) return new Response('not from here', { status: 403 });
  // On one's own computer everyone has the same address, and load tests come from it: not counted.
  const from = isLocal(url.hostname) ? '' : network(request.headers.get('CF-Connecting-IP'));
  if (from && !(await allowed(name.startsWith('room:') ? env.ROOMS_PACE : env.CONNECT_PACE, from))) return new Response('too many connections: try again in a minute', { status: 429 });
  const ask = new Request(request); ask.headers.set('X-Channel', name); ask.headers.set('X-From', from); // the copy of the campus learns its own name, and whose places these are
  return channel(env, name).fetch(ask);
}

// Within the limits in wrangler.jsonc (counted by Cloudflare, for each of its data centres). If they cannot be asked, the
// answer is yes: nobody is kept out of the game by that.
async function allowed(pace, key) { try { return !pace || (await pace.limit({ key })).success; } catch (e) { console.warn('a limit was not checked', e); return true; } }

// ---------------------------------------------------------------- moderators
async function admin(request, env, url) {
  if (!(await allowed(env.ADMIN_PACE, network(request.headers.get('CF-Connecting-IP')) || 'local'))) return new Response('too many tries', { status: 429 });
  if (!env.ADMIN_TOKEN || !(await same(request.headers.get('Authorization') || '', `Bearer ${env.ADMIN_TOKEN}`))) return new Response('not found', { status: 404 });
  const json = v => Response.json(v, { headers: { 'Cache-Control': 'no-store' } }), q = k => url.searchParams.get(k), post = request.method === 'POST';
  const ch = () => { const n = q('channel') || ''; return /^(main-\d{1,2}|room:[a-z0-9-]{1,24})$/.test(n) ? channel(env, n) : null; };
  switch (url.pathname) {
    case '/admin/channels': { // how many are in each public copy of the campus
      const names = Array.from({ length: 10 }, (_, i) => `main-${i + 1}`), sizes = await Promise.all(names.map(n => channel(env, n).size()));
      return json(Object.fromEntries(names.map((n, i) => [n, sizes[i]])));
    }
    case '/admin/players': { const c = ch(); return c ? json(await c.list()) : new Response('which channel?', { status: 400 }); }
    case '/admin/kick': { const c = ch(); if (!post || !c) break; await c.kick(q('id')); return json({ ok: true }); }
    case '/admin/chat': { const c = ch(); return c ? json(await c.chatLog()) : new Response('which channel?', { status: 400 }); }
    case '/admin/mute': { const c = ch(); if (!post || !c) break; return json({ ok: await c.mute(q('id')) }); }
  }
  return new Response('not understood', { status: 400 });
}
async function same(a, b) { // compared in constant time, so the token cannot be guessed a letter at a time
  const [x, y] = await Promise.all([a, b].map(s => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))));
  return crypto.subtle.timingSafeEqual(x, y);
}
