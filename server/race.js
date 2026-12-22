// A Cloudflare Durable Object: one race on one track (server/match.js has the rules), named race:<track>:<n>. Its
// clock runs every 25 ms from the countdown to the results, and every 250 ms in the lobby, while anyone is here.
// Each socket carries its rider's id, name, device and track, so that after a restart it knows them again (in the
// lobby: a race in progress is lost). When a race ends, the times go to the track's leaderboard (server/board.js) and
// the winner is announced in the chat of each copy of the campus the riders came from.
import { DurableObject } from 'cloudflare:workers';
import { Match } from './match.js';
import { Collision } from '../shared/collision.js';
import { trackById } from '../shared/tracks.js';
import collisionData from '../data/collision.json';

const col = Collision.fromJSON(collisionData);

export class Race extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.match = null; this.timer = null; this.every = 0;
    const back = ctx.getWebSockets().map(ws => [ws, ws.deserializeAttachment()]).filter(([, a]) => a?.id && a.track);
    if (back.length) { this.setup(back[0][1].track); for (const [ws, a] of back) this.match.adopt(this.conn(ws), a); this.match.lobby(); this.pace(); }
  }
  setup(id) {
    if (this.match) return true;
    const track = trackById(id); if (!track) return false;
    this.match = new Match({
      track, col,
      onResults: list => { if (list.length) this.ctx.waitUntil(this.env.BOARDS.get(this.env.BOARDS.idFromName(`board:${track.id}`)).record(list).catch(e => console.error('leaderboard', e))); },
      onAnnounce: (text, channels) => { for (const name of channels) this.ctx.waitUntil(this.env.CHANNELS.get(this.env.CHANNELS.idFromName(name), { locationHint: 'apac' }).announce(text).catch(e => console.error('announce', e))); },
    });
    return true;
  }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('expected a WebSocket', { status: 426 });
    if (!this.setup(new URL(request.url).searchParams.get('track'))) return new Response('no such track', { status: 404 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    const id = this.match.join(this.conn(server));
    if (id !== null) { server.serializeAttachment({ id, track: this.match.track.id }); this.pace(); }
    return new Response(null, { status: 101, webSocket: client });
  }
  conn(ws) {
    return {
      send: data => { try { ws.send(data); } catch (e) { /* closing already */ } },
      close: (code, reason) => { try { ws.close(code, reason); } catch (e) { /* closed already */ } },
    };
  }
  webSocketMessage(ws, message) {
    const a = ws.deserializeAttachment(); if (!a?.id || !this.match) return;
    this.match.message(a.id, message);
    const r = this.match.riders.get(a.id);
    if (r && (r.name !== a.name || r.device !== a.device)) ws.serializeAttachment({ ...a, name: r.name, shirt: r.shirt, device: r.device, channel: r.channel });
    this.pace();
  }
  webSocketClose(ws, code) { this.gone(ws); try { ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye'); } catch (e) { /* closed already */ } }
  webSocketError(ws) { this.gone(ws); }
  gone(ws) { const a = ws.deserializeAttachment(); if (a?.id && this.match) this.match.leave(a.id); this.pace(); }

  // the clock: quick while racing, slow in the lobby, stopped when nobody is here
  pace() {
    const want = !this.match?.size ? 0 : ['countdown', 'racing'].includes(this.match.state) ? 25 : 250;
    if (want === this.every) return;
    clearInterval(this.timer); this.timer = null; this.every = want;
    if (want) this.timer = setInterval(() => { this.match.tick(); this.pace(); }, want);
  }

  // for the arches on campus (server/worker.js /races)
  status() { return this.match ? this.match.status() : { state: 'lobby', riders: 0, ready: 0, racing: 0, lap: 1, laps: 0, seats: 12 }; }
}
