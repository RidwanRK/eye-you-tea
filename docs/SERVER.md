# The game server

Phase 3 of [ROADMAP.md](ROADMAP.md). Multiplayer runs through the game's own server on Cloudflare, in the same Worker as
the site (`wrangler.jsonc`): pushing to `main` publishes both.

## How it works

| Part | File | What it does |
|---|---|---|
| Worker | `server/worker.js` | `/ws`: a player connecting, sent to a copy of the campus. `/admin/…`: moderators. Anything else: the site's files. |
| Channel | `server/channel.js` | A Durable Object: one copy of the campus, holding its players' WebSockets. Runs the tick, 15 times a second while anyone is in it. |
| Room | `server/room.js` | The rules: who is here, what is believed, who sees whom. No Cloudflare in it, so `tests/room.test.js` tests it. |
| Race | `server/race.js`, `server/match.js` | A Durable Object per race (`race:<track>:<n>`), and its rules: lobby, start, the riders moved by the server, gates and laps, results (`tests/match.test.js`). |
| Board | `server/board.js` | A Durable Object per track (`board:<track>`): its leaderboard, in SQLite, written only by the race. |
| Game side | `src/net.js`, `src/net-server.js` | Connects to `/ws`, and falls back to the public relays (`src/net-relays.js`) where there is no server. |
| Shared | `shared/protocol.js`, `shared/collision.js` | The message formats, and the collision world both sides use (`data/collision.json`). |

- **Copies of the campus.** The public campus is `main-1`; when its 100 places are full, the next player is told so and
  goes on to `main-2`, and so on up to `main-50`. `?room=name` in the address is a private copy (its name is not a
  secret: anyone who knows it can come in).
- **What is sent.** Each player says where they are up to 10 times a second while moving, once a second when still
  (16 bytes). The server sends each player, 15 times a second, the 30 players nearest them within 150 m (17 bytes each),
  and every 2 seconds everyone's place, for the map. Names go once, when someone arrives.
- **Chat.** A line goes to everyone in the same copy of the campus, its sender too, as JSON text
  (`{ t: 'chat', text }` in, `{ t: 'chat', id, name, text, time }` out; id 0 is the game itself, for race results).
  Any words are allowed. Only control characters, text-direction tricks and towers of stacked accents are taken out,
  and a line is cut at 140 characters (`cleanText` in `shared/names.js`). One line every 1.5 seconds, five in 10
  seconds. A faster line is refused with `{ t: 'chat-no', why: 'slow' }` and counts as a strike, like a refused move.
  The last 30 lines are kept in memory (not stored) and given to each newcomer in `welcome`.
- **Smooth movement.** The game draws other players 120 ms in the past on the server's clock, between two updates.
- **What the server believes.** Every move is checked: no faster than 21 m/s (a motorbike boosts to 18), not inside a wall,
  trunk or post of the campus, not more than 1.5 m above the ground, not more than 30 messages a second. A refused move
  is ignored; more than 30 refusals in 10 seconds, or a flood of messages, and the player is sent away with the reason.
- **If the server cannot be reached** (over its limits, down, or not there at all, as in `npm run dev`), the game uses
  the public relays instead, as it did before. A player who has been sent away is told why, and does not.

## Races

A race is a second connection, at `/race?track=ring-road&n=1` (`n` = 2, 3, … when one is full), beside the player's
copy of the campus, which stays open so that explorers see the riders go by (with a flag by their names).

- **Lobby.** Up to 12 riders. It starts at once when everyone in it is ready (one alone makes a time trial), or 30 s
  after the first of two or more got ready, with those who are. Someone who joins during a race is in the next one.
- **The server moves the riders.** From GO, a rider sends only the keys they press, a few steps at a time
  (`INPUT`, 9 bytes for 3 steps), numbered from GO. The server runs the movement rules (`shared/sim.js`) for everyone
  at 60 steps a second, then the bumps between riders, then decides who went through which gate
  (`shared/race.js`), in order, forwards, between the gate's ends. If a rider's keys for a step have not come, the last
  ones are used again; one is used a step and at most 30 (half a second) wait, so sending faster than the clock gains
  nothing. Nothing a rider's game says about where it is counts, and the position its copy of the campus is told (for
  explorers to see) counts for nothing in the race. The game runs ahead of the server by half the round trip and 90 ms,
  so that its keys arrive before they are needed.
- **What riders are told.** 20 times a second, every motorbike exactly as the server has it (`RACE`, 35 bytes a rider),
  with the number of the rider's own last keys used: their game puts itself there and runs the later keys again
  (`src/player.js` reconcile), easing out any difference instead of jumping. 4 times a second the places, laps and
  times, as JSON. The other riders are drawn 100 ms in the past, as on campus.
- **Results.** The order and times for 12 s, then the lobby again. Each finisher's best race and best lap go to the
  track's leaderboard (`GET /board?track=ring-road`: the 50 fastest of each), under a random id the game keeps in the
  browser: guest times, until sign-in. The winner is announced in the chat of each copy of the campus the riders came
  from.
- **The arches on campus** ask `GET /races` every 10 s while someone is within 60 m: the first race of each track
  (and the second when the first is full).
- **Tracks are data** (`data/tracks/*.json`): a rough route, made into a centre line, gates every 40 m, a start grid and
  an arch by `npm run make:track`. `npm test` rides every track with the autopilot (`shared/autopilot.js`), alone and as
  12, and fails if any lap is not finished.

## Measured (December 2026, a laptop running the server locally)

| | Result |
|---|---|
| One tick with 100 players (`npm test`) | 1.64 ms, of the 66 ms between ticks |
| 20 / 100 / 200 stand-in players, crowded round the main gate | 4.3 / 6.6 / 5.8 KB/s received by each, so it stays flat: no one is sent more than 30 players |
| 200 stand-ins | the first 100 in `main-1`, the other 100 told it was full and moved to `main-2`; none sent away by the checks |
| A browser among 10 stand-ins | sees all 10 by name; the largest step any of them made between two frames was 9 cm (no jumps) |
| Updates received | 11–13 a second instead of 15, locally, with 200 simulated players on the same computer as the server. |
| A race of 12 (`tests/match.test.js` timing, autopilot riders) | 0.12 ms of work every 25 ms tick (0.5 % of the time); each rider is sent 12.4 KB/s and sends 0.15 KB/s |
| A time trial in a browser on `wrangler dev`, 50 s | 3 of 1,000 snapshots corrected the game by more than 1 cm (at most 0.4 m, eased out), each where the server had to step before the rider's keys arrived |
| 4 race bots on `wrangler dev` (`npm run bots -- --race ring-road --n 4`) | a full race of 3 laps, results in finishing order, all four times on the leaderboard, the next race started by itself; 3.5 KB/s received by each |

**On Cloudflare** (22 December 2026, from a laptop in Bangladesh, in a private room with stand-in players):

| | Result |
|---|---|
| Updates received | **15 a second**, stamped exactly 66 ms apart |
| Round trip to the server | 60–75 ms (the first, as the copy of the campus starts up: about 0.8 s) |
| How old an update is when it arrives | usually 27–54 ms; about once every few seconds the network holds them back for up to about 0.36 s, and they then come together |

When updates are held back longer than the 120 ms the game draws others in the past, those players stand still for a
moment and then catch up with a small jump. One remedy was tried and **not kept**: carrying players on along their
last direction through a stall, with the delay following the connection (100–300 ms). Measured against the version
that is live, in turns on the same server, it gave more visible jumps (41 and 52 against 15 and 25 in 15 s), because
carrying on overshoots whenever someone turns, and the correction is bigger than the stall. Players testing it for
real will say whether the jumps are noticeable at all.

## What it costs

On the free plan, Cloudflare stops what goes over a limit instead of charging, until 00:00 UTC; the game then falls back to
the public relays by itself. The limits that matter ([Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing)):

- **Messages.** Messages from players count as one request per 20, and the free plan has 100,000 requests a day:
  2 million messages. A player moving all the time sends 36,000 an hour, so that is about **55 hours of play a day**;
  players standing still or on the start screen send far fewer. Messages to players are free.
- **Time.** A copy of the campus with anyone in it runs all the time: 0.125 GB × 3,600 s = 450 GB-s an hour. The free
  plan has 13,000 GB-s a day: about **29 hours of a busy copy a day**. A race counts the same while anyone is in it
  (lobby included), so races and copies of the campus share those hours.
- **Races** send 20 messages a second per rider: a race of 12 riders for 3 minutes is about 43,000 messages, 2,200 of
  the 100,000 requests a day.

On the Workers Paid plan ($5 a month), beyond what it includes, it is $0.15 per million requests and $12.50 per million
GB-s: about $0.0003 for an hour of one player moving, and $0.006 for an hour of a busy copy of the campus. Check
[Cloudflare's pricing page](https://developers.cloudflare.com/durable-objects/platform/pricing) for what the plan includes.
The Worker's dashboard shows the use so far (Workers & Pages → eye-you-tea → Metrics).

## Moderating

Moderators can see who is in a copy of the campus and send someone away. It is off until you give it a password: in the
Cloudflare dashboard, Workers & Pages → eye-you-tea → Settings → Variables and Secrets → Add, type **Secret**, name
`ADMIN_TOKEN`, and a long random value (a password manager can make one). Then, from a terminal (in Windows Terminal,
`curl` works the same), with `T` your token and `S` the site's address:

```
curl -H "Authorization: Bearer $T" $S/admin/channels                               # how many are in main-1 … main-5
curl -H "Authorization: Bearer $T" "$S/admin/players?channel=main-1"               # who is in one: id, name, place
curl -X POST -H "Authorization: Bearer $T" "$S/admin/kick?channel=main-1&id=12"    # send someone away
curl -H "Authorization: Bearer $T" "$S/admin/chat?channel=main-1"                  # the last 30 chat lines
curl -X POST -H "Authorization: Bearer $T" "$S/admin/mute?channel=main-1&id=12"    # no more chat from them this visit
```

A muted player is told so, and stays muted if the server restarts, until they leave.

A private room is `channel=room:name`. Without the right token, every `/admin` address answers "not found".

Someone sent away can come straight back: there are no bans yet. Without accounts, a ban could only be against the
internet address someone connects from, and on campus Wi-Fi many students share one, so a ban for one of them would be a
ban for all of them. Bans are left for later, with sign-in (Phase 4 of the roadmap).

## On your own computer

- `npm run serve` builds the site and runs it with the server and the Durable Objects, as on Cloudflare, at
  http://localhost:8787. For the moderators' addresses there, put `ADMIN_TOKEN=…` in a file named `.dev.vars` (git
  ignores it).
- `npm run bots -- --n 20` adds 20 stand-in players. They walk, run and cycle by the game's own movement rules on its own
  collision world, so the server's checks treat them like people, and every 5 seconds they report what each sends and
  receives. Options: `--url ws://localhost:8787/ws` (the default; for the live site, `wss://…/ws`), `--room name` (a
  private room, so as not to fill the public one), `--seconds 60`, `--spread 60` (metres from the main gate they start
  within; 0 puts them all together, the worst case).

## Still to do

- **Remove the public relays** once the server has run a release without trouble (the roadmap's plan): then a player
  over the limits plays alone rather than through strangers' relays.
- Check how smooth others look, and the costs, with real players on campus. Two things measured but not yet explained,
  the same with either version of the smoothing: now and then a drawn player moves 13–16 m in one frame, and a measure
  of players standing still while moving read about a third of frames (perhaps the measure, not the game).
