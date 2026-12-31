// Multiplayer: who else is on campus. Through the game's own server (net-server.js, server/ on Cloudflare). Where it
// cannot be reached you are alone, and it is looked for again now and then; only in `npm run dev`, which has no server, do
// the free public relays (net-relays.js) stand in for it. They are not in the published game: anyone in the world can
// read, and write, what goes through them. The rest of the game sees the same thing either way:
// `peers`, a map of everyone else, with `play` (on campus), `name` and `s` (where they are, as in shared/protocol.js).
import { cleanName } from '../shared/names.js';
import { ServerLink } from './net-server.js';
import { Relays } from './net-relays.js';
export { cleanName };

// ?room=name gives a private room; local testing never mixes with the live site, and a benchmark (?bench) gets a room
// of its own so that real players do not change its numbers.
const params = new URLSearchParams(location.search);
const wanted = params.has('bench') ? `bench-${Math.random().toString(36).slice(2, 8)}` : (params.get('room') || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24);
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
export const room = (local ? 'dev-' : '') + (wanted || 'main');

const nobody = { via: 'none', connected: false, ready: false, channel: null, update() {}, close() {} }; // the link while there is no server

export class Net {
  // getState() -> null on the landing page, or {name, x, y, h, a, v, ride, solo, steer, lean, thr, foot, shirt}
  constructor(getState) {
    this.peers = new Map(); this.stats = { in: 0, out: 0 }; this.onJoin = this.onLeave = null;
    const hooks = { join: p => this.onJoin?.(p), leave: p => this.onLeave?.(p), notice: text => this.onNotice?.(text),
      chat: l => this.onChat?.(l, false), history: list => this.onHistory?.(list), chatNo: why => this.onChatNo?.(why), game: m => this.onGame?.(m), ride: m => this.onRide?.(m), coins: m => this.onCoins?.(m), fish: m => this.onFish?.(m), fight: m => this.onFight?.(m), arms: m => this.onArms?.(m), keep: () => !!this.keep?.(), parked: () => this.parked?.() };
    this.parked = null; // () -> where I have left my motorbike and bicycle (shared/parked.js)
    this.keep = null; // () -> whether to stay connected with the tab in the background (src/games/plaza-games.js)
    this.onNotice = this.onChat = this.onHistory = this.onChatNo = this.onGame = this.onRide = this.onCoins = this.onFish = this.onFight = this.onArms = null;
    // the server keeps the public copies of the campus apart by itself; a private room keeps its name
    const server = () => new ServerLink(getState, this.peers, this.stats, hooks, wanted, () => {
      console.info(`no game server here: ${import.meta.env.DEV ? 'using the public relays' : 'alone for now'}`);
      this.link = import.meta.env.DEV ? new Relays(getState, this.peers, this.stats, hooks, room) : nobody;
      setTimeout(look, wait); wait = Math.min(300e3, wait * 2);
    });
    // Without the server, look now and then whether the game server can be reached after all, and go over to it. Asked for
    // without a WebSocket, /ws says 426 when it is there, and it costs a copy of the campus nothing.
    let wait = 20e3;
    const look = async () => {
      let there = false; try { there = !new URLSearchParams(location.search).get('server') && (await fetch('/ws', { cache: 'no-store' })).status === 426; } catch (e) { /* offline */ }
      if (!there) { setTimeout(look, wait); wait = Math.min(300e3, wait * 2); return; }
      this.link.close();
      for (const p of this.peers.values()) if (p.play) hooks.leave(p);
      this.peers.clear(); this.link = server();
    };
    this.link = server();
  }
  get via() { return this.link.via; } // 'server', 'none', or 'relays' while developing
  get connected() { return this.link.connected; }
  // the first answers take a moment to come in, so counts are only trusted after that
  get ready() { return this.link.ready; }
  get online() { return this.peers.size + 1; }
  get playing() { let n = 0; for (const p of this.peers.values()) if (p.play) n++; return n; }
  update() { this.link.update(); } // every frame, before the other players are drawn
  // chat goes through the game server only: the relays carry positions and nothing else
  get canChat() { return this.via === 'server' && this.connected; }
  get channel() { return this.via === 'server' ? this.link.channel : null; }
  chat(text) { if (this.canChat) this.link.chat(text); }
  // the mini-games, like chat, need the game server
  game(m) { if (this.canChat) this.link.game(m); }
  // getting on or off the back of someone's motorbike (src/modes/pillion.js)
  ride(m) { if (this.canChat) this.link.ride(m); }
  // buying at the shop: a place in MENU, 'stone', or the key of a weapon (src/shop.js)
  buy(item) { if (this.canChat) this.link.buy(item); }
  // and selling every fish I have there
  sell() { if (this.canChat) this.link.sell(); }
  // blows and crashes (src/fights.js)
  fight(m) { if (this.canChat) this.link.fight(m); }
  // tell the server where I am at once
  sayWhere() { if (this.canChat) this.link.sendState(performance.now(), true); }
  get id() { return this.via === 'server' ? this.link.id : 0; } // my id on the server
  serverNow() { return this.via === 'server' ? this.link.serverNow() : Date.now(); }
}
