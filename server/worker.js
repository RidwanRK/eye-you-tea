// The Cloudflare Worker: serves the game (dist/), and its multiplayer server.
//   /ws                 a player connecting: to the first public copy of the campus with room (?ch=1, 2, … when
//                       full), or to a private room (?room=name)
//   /race               a rider joining a race: ?track=id&n=1, 2, … (the next when one is full)
//   /races              what is going on at each track, for the start arches on campus
//   /board              a track's leaderboard: ?track=id
//   /admin/…            for moderators, with the ADMIN_TOKEN secret (docs/SERVER.md); off when the secret is not set
//   anything else       the game's files
export { Channel } from './channel.js';
export { Race } from './race.js';
export { Board } from './board.js';
import { TRACKS, trackById } from '../shared/tracks.js';
import { SEATS } from './match.js';

const ROOM = /^[a-z0-9-]{1,24}$/, CHANNELS = 50, RACES = 20;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/ws') return connect(request, env, url);
    if (url.pathname === '/race') return joinRace(request, env, url);
    if (url.pathname === '/races') return races(env);
    if (url.pathname === '/board') return board(env, url);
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
  return channel(env, name).fetch(request);
}

// ---------------------------------------------------------------- races
const race = (env, track, n) => env.RACES.get(env.RACES.idFromName(`race:${track}:${n}`), { locationHint: 'apac' });
async function joinRace(request, env, url) {
  if (request.headers.get('Upgrade') !== 'websocket') return new Response('expected a WebSocket', { status: 426 });
  const track = trackById(url.searchParams.get('track')), n = parseInt(url.searchParams.get('n'), 10) || 1;
  if (!track || n < 1 || n > RACES) return new Response('no such race', { status: 404 });
  return race(env, track.id, n).fetch(request);
}
// The first race of each track, and the second if the first is full. Asked every 10 s by players near an arch.
async function races(env) {
  const out = await Promise.all(TRACKS.map(async t => {
    const first = await race(env, t.id, 1).status();
    const all = first.riders >= SEATS ? [first, await race(env, t.id, 2).status()] : [first];
    return { id: t.id, name: t.name, laps: t.laps, length: t.length, races: all };
  }));
  return Response.json(out, { headers: { 'Cache-Control': 'no-store' } });
}
async function board(env, url) {
  const track = trackById(url.searchParams.get('track')); if (!track) return new Response('no such track', { status: 404 });
  const top = await env.BOARDS.get(env.BOARDS.idFromName(`board:${track.id}`)).top();
  return Response.json({ track: track.id, ...top }, { headers: { 'Cache-Control': 'max-age=15' } });
}

// ---------------------------------------------------------------- moderators
async function admin(request, env, url) {
  if (!env.ADMIN_TOKEN || !(await same(request.headers.get('Authorization') || '', `Bearer ${env.ADMIN_TOKEN}`))) return new Response('not found', { status: 404 });
  const json = v => Response.json(v), q = k => url.searchParams.get(k), post = request.method === 'POST';
  const ch = () => { const n = q('channel') || ''; return /^(main-\d{1,2}|room:[a-z0-9-]{1,24})$/.test(n) ? channel(env, n) : null; };
  switch (url.pathname) {
    case '/admin/channels': { // how many are in each public copy of the campus
      const out = {}; for (let i = 1; i <= 5; i++) out[`main-${i}`] = await channel(env, `main-${i}`).size(); return json(out);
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
