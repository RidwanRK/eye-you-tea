// A Cloudflare Durable Object: one copy of the campus, holding the WebSockets of the players in it. The rules are in
// server/room.js; this connects them to the sockets and runs the tick, 15 times a second while anyone is here.
// Sockets are accepted with the WebSocket Hibernation API, and each carries its player's id and name, so that if the
// object is restarted, it knows its players again. The line for the glass bridge is kept in the object's storage, as a
// new version of the server cuts every connection: the players come back by themselves, to the places they had.
import { DurableObject } from 'cloudflare:workers';
import { Room, TICK_HZ } from './room.js';
import { winPace, fishPace } from './purse.js';
import { Collision } from '../shared/collision.js';
import { bagged, worthAll } from '../shared/fish.js';
import collisionData from '../data/collision.json';
import campus from '../data/campus.json';

// One player's coins, weapons, stones for the glass bridge and fish not sold yet (server/purse.js), whichever copy of the campus they are in: named by the secret key their browser
// keeps. Nothing but the copies of the campus can reach it, and it never goes below nothing.
export class Wallet extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.n = this.stones = 0; this.fish = []; this.owned = []; ctx.blockConcurrencyWhile(async () => { this.n = (await ctx.storage.get('coins')) || 0; this.stones = (await ctx.storage.get('stones')) || 0; this.fish = (await ctx.storage.get('fish')) || []; this.line = await ctx.storage.get('fishPace'); this.owned = (await ctx.storage.get('arms')) || []; }); }
  coins() { return this.n; }
  async add(n) { return Number.isInteger(n) && n > 0 ? this.keep(this.n + n) : this.n; }
  // likewise, but no faster than one person can: null, and nothing, if it is
  async win(n, now) { const p = winPace(this.wins, now); if (!p) return null; this.wins = p; return this.add(n); }
  async spend(n) { if (!Number.isInteger(n) || n < 0 || n > this.n) return null; return this.keep(this.n - n); }
  // this.n changes at once, so that two orders arriving together cannot both spend it
  async keep(n) { this.n = n; await this.ctx.storage.put('coins', n); return n; }
  all() { return { coins: this.n, stones: this.stones }; }
  async buyStone(price, max) {
    if (this.stones >= max) return 'full';
    if (!Number.isInteger(price) || price < 0 || price > this.n) return 'poor';
    return this.keepAll(this.n - price, this.stones + 1);
  }
  async useStone() { return this.stones > 0 ? this.keepAll(this.n, this.stones - 1) : null; }
  async returnStone() { return this.keepAll(this.n, this.stones + 1); }
  arms() { return this.owned; }
  async buyArm(w, price) {
    if (this.owned.includes(w)) return 'have';
    if (!Number.isInteger(price) || price < 0 || price > this.n) return 'poor';
    const coins = this.n -= price, arms = this.owned = [...this.owned, w]; await this.ctx.storage.put({ coins, arms }); return { coins, arms };
  }
  bag() { return this.fish; }
  async addFish(f, now) {
    const p = fishPace(this.line, now, f); if (!p) return null;
    this.line = p; const fish = this.fish = bagged(this.fish, f); await this.ctx.storage.put({ fish, fishPace: p }); return fish;
  }
  async sellFish() {
    const sold = this.fish; if (!sold.length) return { coins: this.n, sold };
    this.fish = []; this.n += worthAll(sold); const coins = this.n; await this.ctx.storage.put({ coins, fish: [] }); return { coins, sold };
  }
  async keepAll(coins, stones) { this.n = coins; this.stones = stones; await this.ctx.storage.put({ coins, stones }); return { coins, stones }; } // both or neither
}

const col = Collision.fromJSON(collisionData); // what stops people, the same for every copy of the campus

export class Channel extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const wallet = key => env.WALLETS.get(env.WALLETS.idFromName(key), { locationHint: 'apac' });
    this.room = new Room({ col, spawn: campus.spawn, bank: { coins: k => wallet(k).coins(), add: (k, n) => wallet(k).add(n), win: (k, n, now) => wallet(k).win(n, now), spend: (k, n) => wallet(k).spend(n),
      all: k => wallet(k).all(), buyStone: (k, price, max) => wallet(k).buyStone(price, max), useStone: k => wallet(k).useStone(), returnStone: k => wallet(k).returnStone(),
      bag: k => wallet(k).bag(), addFish: (k, f, now) => wallet(k).addFish(f, now), sellFish: k => wallet(k).sellFish(),
      arms: k => wallet(k).arms(), buyArm: (k, w, price) => wallet(k).buyArm(w, price) } });
    this.timer = null;
    this.ids = new WeakMap(); // socket -> player id, so that a position (most messages) does not read the attachment
    ctx.blockConcurrencyWhile(async () => {
      let line; try { line = await ctx.storage.get('line'); } catch (e) { console.warn('the line was not kept', e); }
      for (const ws of ctx.getWebSockets()) { // back after a restart: the players are still connected
        const was = ws.deserializeAttachment();
        if (was?.id) this.room.adopt(this.conn(ws), was);
      }
      this.room.games.restore(line, Date.now());
      // unconfirmed: messages to the players do not wait for the disk
      this.room.games.save = s => { ctx.storage.put('line', s, { allowUnconfirmed: true }).catch(e => console.warn('the line was not saved', e)); };
      if (this.room.size) this.start();
    });
  }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('expected a WebSocket', { status: 426 });
    // a private room's mini-games start with a single contestant and come round quickly, for trying them out
    const name = request.headers.get('X-Channel') || '';
    if (name.startsWith('room:')) this.room.games.privateRoom(name.slice(5));
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    const key = new URL(request.url).searchParams.get('key') || '';
    const from = request.headers.get('X-From') || ''; // set by the Worker, whatever the player sent
    const id = this.room.join(this.conn(server), key, from);
    if (id !== null) { server.serializeAttachment({ id, from, key: this.room.players.get(id)?.key || '' }); this.ids.set(server, id); this.start(); }
    return new Response(null, { status: 101, webSocket: client });
  }

  conn(ws) {
    return {
      send: data => { try { ws.send(data); } catch (e) { /* closing already */ } },
      // closed by us: whatever still comes from it is no one's, as its player may be back on another connection by then
      close: (code, reason) => { this.ids.set(ws, 0); try { ws.serializeAttachment(null); } catch (e) { /* closed already */ } try { ws.close(code, reason); } catch (e) { /* closed already */ } },
    };
  }

  webSocketMessage(ws, message) {
    let id = this.ids.get(ws);
    if (id === undefined) { id = ws.deserializeAttachment()?.id || 0; this.ids.set(ws, id); } // after a restart
    if (!id) return;
    this.room.message(id, message);
    if (typeof message !== 'string') return; // only text (hello, name, wallet) changes who someone is
    const a = ws.deserializeAttachment(), p = this.room.players.get(id);
    if (a && p && (p.name !== a.name || p.shirt !== a.shirt || p.wallet !== (a.wallet || '') || p.muted !== !!a.muted)) ws.serializeAttachment({ ...a, name: p.name, shirt: p.shirt, wallet: p.wallet, muted: p.muted }); // remembered for a restart
  }
  webSocketClose(ws, code) { this.gone(ws); try { ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye'); } catch (e) { /* closed already */ } }
  webSocketError(ws) { this.gone(ws); }
  gone(ws) {
    const a = ws.deserializeAttachment();
    if (a?.id) this.room.leave(a.id);
    if (!this.room.size) this.stop();
  }

  start() { this.timer ??= setInterval(() => this.room.tick(), 1000 / TICK_HZ); }
  stop() { clearInterval(this.timer); this.timer = null; }

  // for moderators (server/worker.js)
  size() { return this.room.size; }
  list() { return this.room.list(); }
  kick(id) { this.room.remove(Number(id), 'removed by a moderator'); }
  chatLog() { return this.room.chatLog(); }
  announce(text) { this.room.announce(String(text)); } // a line from the game itself, for everyone here
  mute(id) {
    const n = Number(id); if (!this.room.mute(n)) return false;
    for (const ws of this.ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (a?.id === n) ws.serializeAttachment({ ...a, muted: true }); } // still muted after a restart
    return true;
  }
}
