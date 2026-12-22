// A Cloudflare Durable Object: the leaderboard of one track (board:<track>), in its own SQLite database. Only the race
// server writes to it (server/race.js, at the end of a race), with the times it measured itself. Each device keeps
// its best race and its best lap, under the name it last raced with. Devices are a random id the game keeps in the
// browser: a guest's times, until sign-in (docs/ROADMAP.md) ties them to a person.
import { DurableObject } from 'cloudflare:workers';

export const TOP = 50;

export class Board extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS best (device TEXT PRIMARY KEY, name TEXT NOT NULL, race_ms INTEGER NOT NULL, lap_ms INTEGER NOT NULL, at INTEGER NOT NULL)');
  }
  // list: [{ device, name, raceMs, lapMs }], from server/match.js
  record(list) {
    const now = Date.now();
    for (const r of list) {
      if (typeof r.device !== 'string' || !Number.isFinite(r.raceMs) || !Number.isFinite(r.lapMs)) continue;
      this.sql.exec(`INSERT INTO best (device, name, race_ms, lap_ms, at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(device) DO UPDATE SET name = excluded.name, race_ms = MIN(race_ms, excluded.race_ms), lap_ms = MIN(lap_ms, excluded.lap_ms), at = excluded.at`,
      r.device, String(r.name).slice(0, 40), Math.round(r.raceMs), Math.round(r.lapMs), now);
    }
  }
  // the fastest races and the fastest laps, without the device ids
  top(n = TOP) {
    const k = Math.max(1, Math.min(TOP, n | 0));
    return {
      race: this.sql.exec('SELECT name, race_ms AS ms FROM best ORDER BY race_ms LIMIT ?', k).toArray(),
      lap: this.sql.exec('SELECT name, lap_ms AS ms FROM best ORDER BY lap_ms LIMIT ?', k).toArray(),
    };
  }
}
