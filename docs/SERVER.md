# The game server

Phase 3 of [ROADMAP.md](ROADMAP.md). Multiplayer runs through the game's own server on Cloudflare, in the same Worker as
the site (`wrangler.jsonc`): pushing to `main` publishes both.

## How it works

| Part | File | What it does |
|---|---|---|
| Worker | `server/worker.js` | `/ws`: a player connecting, sent to a copy of the campus. `/admin/…`: moderators. Anything else: the site's files. |
| Channel | `server/channel.js` | A Durable Object: one copy of the campus, holding its players' WebSockets. Runs the tick, 15 times a second while anyone is in it. |
| Room | `server/room.js` | The rules: who is here, what is believed, who sees whom. No Cloudflare in it, so `tests/room.test.js` tests it. |
| Games | `server/games.js` | The glass bridge over the plaza, run inside the Room: its line and its matches (`tests/games.test.js`). |
| Game side | `src/net.js`, `src/net-server.js` | Connects to `/ws`. Without a server you play alone; only in `npm run dev` do the public relays (`src/net-relays.js`) stand in. |
| Shared | `shared/protocol.js`, `shared/collision.js` | The message formats, and the collision world both sides use (`data/collision.json`). |

- **Copies of the campus.** The public campus is `main-1`; when its 100 places are full, the next player is told so and
  goes on to `main-2`, and so on up to `main-50`. `?room=name` in the address is a private copy (its name is not a
  secret: anyone who knows it can come in).
- **What is sent.** Each player says where they are 10 times a second while moving, once more when they stop, and once
  a second when still (21 bytes: the state, and the time it was true on their own clock). The server sends each player,
  15 times a second, those of the 30 players nearest them within 150 m who have moved since (20 bytes each: the state,
  and how old it is), every one of those at least every half second, and every 2 seconds everyone's place, for the map.
  Contestants in a mini-game's match come before everyone else in the 30. Names go once, when someone arrives.
- **Chat.** A line goes to everyone in the same copy of the campus, its sender too, as JSON text
  (`{ t: 'chat', text }` in, `{ t: 'chat', id, name, text, time }` out; id 0 is the game itself, for mini-game news).
  Any words are allowed. Only control characters, text-direction tricks and towers of stacked accents are taken out,
  and a line is cut at 140 characters (`cleanText` in `shared/names.js`). One line every 1.5 seconds, five in 10
  seconds. A faster line is refused with `{ t: 'chat-no', why: 'slow' }` and counts as a strike, like a refused move.
  The last 30 lines are kept in memory (not stored) and given to each newcomer in `welcome`.
- **Riding on the back** of someone's motorbike (`shared/pillion.js`, `src/modes/pillion.js`). A player asks with
  `{ t: 'ride', on: id }`; the server checks that the driver is on a motorbike (a bicycle carries one, and is told apart by the seat bit of the state's flags), has (almost) stopped, is within reach and
  has nobody on the back, and tells everyone `{ t: 'ride', id, on }`, or only the one who asked `{ t: 'ride', no: why }`.
  From then on it moves the passenger along with their driver and takes no notice of the passenger's own states, which
  drop to one a second. It ends with `{ t: 'ride', off: 1 }`, when the driver gets off, when either of them leaves, or when
  the passenger's glass bridge match is called; everyone is told `{ t: 'ride', id, on: 0, why }`. Newcomers get
  `{ t: 'rides', list }`. Every game draws the passenger on the motorbike it draws the driver on. Not kept through a
  restart of the server.
- **Sitting and emotes** (`src/modes/sitting.js`, `src/emotes.js`) travel in spare bits of the state's flags byte
  (`shared/protocol.js`), so they add no bytes and no messages: each game works out the movement itself. The campus's seats
  are in `data/collision.json`, written by whatever builds them (`Collision.addSeat`); a player who says they are sitting
  is let into one of those places, where nobody could stand. Two who take the same seat at once see it settled by their
  own games: the one with the higher id gets up. Petting a cat (`src/modes/petting.js`) is an emote too: cats are where the
  clock says, so each game finds the cat in front of the player by itself.
- **Smooth movement.** Every state goes with the time it was true. The server turns a player's clock into its own
  from the quickest of their recent messages, which takes out what the network added on the way up (`when` in
  `server/room.js`). The game draws others a little in the past, between the two states either side of the time drawn
  (`shared/smooth.js`): as far in the past as 97% of states need to arrive in time on that connection (usually
  150–250 ms), reached by drawing up to 10% slower or 5% faster, never by a jump. A state that is late anyway is covered
  by carrying the player on for up to 120 ms, and the difference when it comes fades over about 0.2 s.
- **What the server believes.** Every move is checked: no faster than 21 m/s (a motorbike boosts to 18), not inside a wall,
  trunk or post of the campus, not more than 1.5 m above the ground, not more than 30 text messages a second. A refused move
  is ignored; more than 30 refusals in 10 seconds, or a flood of messages (600 in a second, or over 30 a second for 8
  seconds: a connection that was stuck delivers a lot at once, which is fine), and the player is sent away with the
  reason. Their game then connects again by itself, unless a moderator sent them away.
- **If the server cannot be reached** (over its limits, or down), you play alone after four tries, and the game looks now
  and then whether the server is back. Only `npm run dev`, which has no server, uses the public relays instead. A connection on which
  nothing is heard for 12 s is given up and made again. A player who has been sent away is told why, and does not.

## Security

Whatever a player's computer sends may be made up: anyone can change the game in their own browser. What stands against it
(`tests/security.test.js` tries each of these):

- **Who connects** (`server/worker.js`, `server/guard.js`). Only pages of the site itself, of all websites (`Origin`). At most
  3,000 connections a minute from one address (600 people arriving together make some 2,500, as each full copy they try is one), 60 to private rooms, 30 tries at `/admin` (`ratelimits` in `wrangler.jsonc`, counted
  in each Cloudflare location). One address gets at most 80 of the 100 places in a copy of the campus (`SHARE`), so one
  computer cannot shut everyone else out; it is this many because all of campus Wi-Fi may be one address, whose other players then
  go on to the next copy. A connection from which nothing comes for 6 minutes is let go (`IDLE`).
- **What is passed on.** Only the events the games have, with the numbers they should have (`shared/games/solo.js`), 6 a second
  from each player; a change of name once in 3 s; a message over 1,024 characters sends its sender away.
- **Movement.** The 3 m of leeway is for all of someone's messages together, not for each (`Room.near`). On the glass bridge nobody
  is believed to be past a row whose safe panel nobody knows.
- **Coins and fish** come no faster than one person can win them for each *wallet*, whatever number of tabs and copies of the campus it
  is open in. Which glass holds and which fish bites is drawn from the system's secure random numbers.
- **The page** (`public/_headers`). A Content-Security-Policy lets it run its own code only and talk to its own server only, and no
  other site can show it in a frame. Anything new from elsewhere (a font, analytics) must be added there, or it is blocked.
- **Not covered.** A modified game can still play very well (coins at the pace of someone who never misses), and many
  computers together can still fill copies of the campus. Sign-in would be the answer to both.

## Mini-games

The glass bridge runs inside each copy of the campus (`server/games.js`, called from the Room's tick), not in a Durable
Object of its own, and it adds next to nothing to what the server receives: the costly part of a game is what players
send, and this one is judged from where players already say they are.

- **The line** (`LINE` in `shared/games/plaza.js`). One match at a time. A player registers in the pink circle at the
  booth (`{ t: 'game', g: 'glass', join: 1 }`, or `leave: 1` to leave the line). Once 2 are in line (in private rooms too,
  where the countdown is 5 s: the Worker tells the Channel its name with an `X-Channel` header), the next match is called 20 s later, or 6 s
  once there are enough for a full one (10: fifteen rows break about 7.5 on average). The first in line are taken, and
  the rest wait. While a match is being played the countdown does not start; it runs while the results show. Once
  registered a player can go anywhere: at the call they are warped to the start deck from wherever they are (their
  game gets them off a motorbike first and parks it in front of the cafeteria, wherever it was), and the warp lets that long move through. Only leaving
  the line, or being gone for more than 2 minutes, takes you out of it (*Keeping your place*, below). Registering and leaving are taken at most once every 0.4 s from each player, and the line is sent at most 4
  times a second however many join. The server counts a player 1.5 m outside the circle as in it, as its idea of where
  they are may be a step behind.
- **What is sent.** Events to everyone in the copy of the campus as JSON (`{ t: 'game', g: 'glass', ev, … }`):
  `queue` (the line, when the next match is called, its size), `start` (contestants and their numbers), `out`, `done`,
  `safe`, `break`, `shatter`, `end`. To one player: `warp`, `no` (why a registration was refused), `drop` (they
  left the line themselves, or missed the call). A newcomer gets `state`: the line and any match being played.
- **Keeping your place.** Each game connects with a random key (`/ws?key=…`, kept by the browser tab across a reload).
  When someone registered or playing loses their connection, their place is kept: 2 minutes in line, 30 s in a match.
  Coming back with the same key gives them the same id and place, even if the copy of the campus has filled up, or if
  the server has not noticed yet that the old connection is dead. While they are away the line goes on without them.
  A contestant whose page was reloaded is put back on the panel they stood on. The line is saved in the Durable Object's
  storage (at most once a second), so publishing a new version, which cuts every connection, does not empty it;
  contestants in a match it interrupts are first in line afterwards.
- **In the game.** Registering is asked again every second until the server answers. E or a click never leaves the line:
  X twice does, from anywhere. The call takes a player out of the pause menu, and reaches a tab in the background too
  (its title says so). On new glass the game waits for the server's word, however slow the network.
- **One message, one place.** The status box says how you stand, the prompt what you can press, the big captions only what
  just happened to you. The chat is told only that someone is waiting for others to play (not sent to them:
  `Room.announce(text, skip)`) and who won, the first across.
- **Who is seen.** Contestants still in a match come first in the snapshots, so that a crowd watching from the plaza
  does not push them out of the 30 players each watcher is sent.
- **The match** (`shared/games/glass.js`). When it is called the contestants are moved up to the cafeteria roof deck:
  the server sets a *warp* it will accept once, and tells their game to go there. It is told again every 1.5 s until they are there. Whoever never
  gets there in the 8 s before the start is put first in line for the next match, once. In each of the 15 rows the server picks the panel that holds and keeps it to itself; when a contestant's
  position is on a panel nobody has stood on (or a stone lands on it), it says `safe` or `break` to everyone, and anyone on a panel already
  broken is out. While on the bridge or falling from it, a contestant's moves are checked by the game instead of the
  room's height rule. 150 s a match; then the rest of the glass breaks, and everyone left on the decks is warped back
  down to the plaza.
- **Stones** (`STONE` in `shared/coins.js`). `{ t: 'game', g: 'glass', stone: 1, row, side }` throws one at a panel. The server
  takes it only from a contestant standing in the row before, during the match, at a row nothing is known of; it takes the stone
  from the wallet, tells everyone (`stone`, with where it was thrown from), and 0.9 s later, when it lands, says `safe` or
  `break` as if someone had stood there. The thrower alone hears `nostone` with the reason when it cannot be thrown. If the row
  was found out while the wallet was being asked, the stone is given back.
- **Bots for trying it** (`scripts/game-bots.js`): `npm run game-bots -- --n 8` with `npm run serve` running. They
  walk to the circle by the game's movement rules, register, and jump row by row (a panel known to hold when there is
  one, a guess after a few seconds' nerve otherwise), then line up again. `--room name` for a private room, `--ch 2`
  for another public copy, `--once`, `--quiet`, `--debug`. `--drop 60` and `--stall 40` give them bad connections, and at the
  end it says what became of every registration: 95 bots for 9 minutes with 468 dropped connections (160 of them page
  reloads), 461 hold-backs of 2 to 12 s and one restart of the server lost no place, and none was sent away.
- **Single-player games** (penalties, cricket nets) run in the player's own game, and those within 150 m can watch. The
  game sends a short event for whatever they could not work out themselves: `{ t:'game', g:'sport', k, ev, T, d }`, with
  the game, the event, the player's game clock and a list of numbers (`EVENTS`, `src/games/watch.js`). That is one or two
  a second. The Room checks the form, adds the player's `id` and passes it on; it does not know the games. Those watching
  run the same game half a second behind and never decide a result. One player is shown at each game (T changes to the
  next, `src/games/sports.js`), and nobody else is shown to whoever is playing.

## Coins and the shop

- **Who keeps them.** Each wallet is a small Durable Object of its own (`Wallet` in `server/channel.js`), found by a random
  key the browser makes on the first visit and keeps (`src/coins.js`), so it is the same in every copy of the campus. Only
  the copies of the campus can reach it. A game says whose wallet is its own (`{ t: 'wallet', key }`), never how much is in
  it; it is told (`{ t: 'coins', coins, change }`). The key is never passed on to other players. There are no accounts:
  whoever has the key has the coins, and clearing the site's data loses them.
- **Winning** (`server/purse.js`, `REWARDS` in `shared/coins.js`). Glass panels are judged by the server. Goals and runs are
  worked out in the player's own game, so the server can only check that the result is possible: the player is at the spot
  and in the game, a kick or a hit came before it, it is paid once, and results come no faster than one in 3.5 s (4 at once,
  for a connection that was stuck). A modified game could still claim goals at the pace of someone who never misses. Closing
  that would take running the ball and the keeper on the server.
- **Fishing** (`shared/fish.js`, `src/games/fishing.js`). The server picks the fish for each cast (`{ t: 'fish', next, n }`) and keeps
  what is landed in the wallet (`{ t: 'fish', kept, bag }`), so a game cannot name its own catch. The fight is played on the
  player's computer: the server checks that they are at the spot and in the game, that the fish was hooked first, and that
  there has been time for it (each kind has a least time; up to 60 s are saved up, for a connection that was stuck). A modified
  game could still claim to land every fish it is sent. `{ t: 'sell' }` at the counter in the CDS sells the whole bag.
- **Buying.** `{ t: 'buy', item }`: the server checks that they are at the counter of a shop that sells it (`SHOPS` in `shared/coins.js`: the CDS and the Rocket), takes the price from the wallet, and
  answers with `item`, or `{ t: 'coins', no: why }`. The food in someone's hand travels in the state's flags byte, in place
  of an emote; food they have not bought in the last 15 minutes is taken out before anyone sees it. `item: 'stone'` is a stone
  for the glass bridge, kept in the wallet until it is thrown (`stones`, told with the coins). A weapon is bought by its key
  (`item: 'bat'`, `ARMS` in `shared/fight.js`), once, and kept in the wallet: `{ t: 'arms', list }` tells the game which it owns.

## Life, blows and crashes

`server/fights.js` keeps everyone's life (in memory, and for 15 minutes after they have left, so that loading the page again does not heal) and decides every blow. The messages are at
the top of that file. A state's last byte carries the weapon in hand (3 bits), whether they are on the ground, and their life (4 bits); the
server writes the life in itself, and takes out a weapon that is not theirs.

- **A blow** is two messages: `swing` when it begins, which those within 120 m are told of, and `hit` when it lands. The attacker's
  screen says whom it landed on; the server checks that it had begun, no sooner than that weapon can be swung again, that the two were
  near enough (its reach, and a little for the network), that no wall is in between, and that the other can be hit now.
- **A crash** with somebody counts for no more than the speeds the server saw the two at. A crash into a wall is the rider's own word: a
  modified game could keep quiet about it, and spare itself, but not hurt anyone else with it.
- **Eating** is the only way life comes back. The game sends `eat` with every bite; the server gives a part of what the dish `heals` (`MENU` in
  `shared/coins.js`) if that wallet has bought one in the last 15 minutes and has bites of it left, no faster than one in 3.5 s, and answers with `life`.
- **Knocked out**: 5.5 s later the server sends them to the Medical Centre (`wake`), and lets that one jump through its check on movement.
- What a modified game could still do is aim perfectly: hit whoever is within reach, as fast as the weapon allows.

## Measured (December 2026, a laptop running the server locally)

| | Result |
|---|---|
| One tick with 100 players, and the moves before it (`npm test`) | 1.1 ms, of the 66 ms between ticks (1.64 ms before Phase 5, without the moves) |
| 20 / 100 / 200 stand-in players, crowded round the main gate | 4.3 / 6.6 / 5.8 KB/s received by each, so it stays flat: no one is sent more than 30 players |
| 200 stand-ins | the first 100 in `main-1`, the other 100 told it was full and moved to `main-2`; none sent away by the checks |
| A browser among 10 stand-ins | sees all 10 by name; the largest step any of them made between two frames was 9 cm (no jumps) |
| Updates received | 11–13 a second instead of 15, locally, with 200 simulated players on the same computer as the server. |

**On Cloudflare** (22 December 2026, from a laptop in Bangladesh, in a private room with stand-in players):

| | Result |
|---|---|
| Updates received | **15 a second**, stamped exactly 66 ms apart |
| Round trip to the server | 60–75 ms (the first, as the copy of the campus starts up: about 0.8 s) |
| How old an update is when it arrives | usually 27–54 ms; about once every few seconds the network holds them back for up to about 0.36 s, and they then come together |

## Smoothness and load (Phase 5, 24 December 2026)

**Why others looked as if they lagged, even with two players.** Players said where they were 10 times a second; the
server passed on each player's newest state 15 times a second, stamped with the time of its tick, not the time the
state was true. So one update in three repeated the one before, and the game, drawing between updates, showed every
other player stopping for 66 ms, then going on at 1.5 times their speed, over and over. Network jitter on the way up made
it worse. (This was the "players standing still while moving, a third of frames" once put down to the measure.) Now
each state carries the time it was true, and is drawn at that time (see *Smooth movement* above).

Measured with `npm run bots` (below): 20 stand-ins and 2 watchers in one copy of the campus, 45 s, the same scoring
before and after. *Frozen*: frames in which a stand-in moving at a steady speed is drawn standing still. *Stutter*: how
far the speed it is drawn at strays from its real speed (0 is perfect). *Jumps*: frames moving it more than 3 times as
far as it really went, plus 30 cm.

| Network (each way) | Frozen, before → after | Stutter, before → after | Jumps, before → after |
|---|---|---|---|
| none (the same computer) | 23.8% → **0%** | 0.68 → **0.08** | 2 → 0 |
| 30 ms, with jitter | 36.0% → **0.9%** | 1.04 → **0.17** | 43 → 0 |
| the same, and every connection held back for 0.15–0.45 s every 2–6 s | 51.0% → **2–8%** | 2.02 → **about 0.5** | 364 → about 3 |

The last line is harsher than the network measured from Bangladesh (one hold-back every few seconds, on one
connection): every stand-in's connection and the watcher's each have their own. In the game itself, with two browsers
on one computer and one walking at a steady 1.45 m/s, the other drew it at 0 to 2.31 m/s and frozen in 19% of frames
before, and at 1.33 to 1.53 m/s and never frozen after, about 0.2 s behind.

**A full copy of the campus.** 100 stand-ins and watchers in one copy, 30 ms each way: all connected, none sent away,
4.8 KB/s to each, 1% frozen, no jumps. 130: 100 in `main-1`, 30 told it was full and moved to `main-2`. A profile of the
server under 100 players: two thirds of its one thread busy, most of it the runtime sending (`ws.send`, about 0.25 ms a
message locally), not the game's rules. 10 ticks a second instead of 15 saved a sixth of that, but drew players 25 ms
further behind and froze them twice as often, so it stays at 15.

**The rules alone**, everyone crowded together, two thirds of them moving before each tick (`server/room.js` in Node):

| Players in one copy | 100 | 300 | 500 |
|---|---|---|---|
| before | 4.1 ms a tick | 33.6 ms | 94.8 ms (more than the 66 ms between ticks) |
| after | **1.9 ms** | **7.5 ms** | **14.8 ms** |

The 30 nearest are found in one pass instead of sorting everyone, each state is written once when it arrives instead
of once per player who is sent it, players are sent only when they have moved, and the Durable Object keeps each
socket's player id instead of reading it from the socket for every message. What is sent to each player fell by a
quarter.

**Why a copy of the campus still holds 100, and how 500 can be together.** It is not the server's work any more:
it is what reaches one Durable Object. Each player sends up to 10 messages a second, and Cloudflare advises keeping one
object under about 1,000 requests a second, each incoming WebSocket message counting as one
([limits](https://developers.cloudflare.com/durable-objects/platform/limits/)). 100 players moving is 1,000. So 500
players today are five copies of 100, each as smooth as one. If everyone must see everyone in one copy, the way is
**gateways**: players connect to one of several Durable Objects of about 100 each, which pass all their players'
states to one "world" object 15 times a second in one message (about 10 KB for 500), and get everyone's back the same
way; each gateway then picks each of its players' 30 nearest itself. The world object then hears 75 messages a second,
not 5,000. It is not built: build it when one copy of 100 is often full.

Locally, all the copies of the campus run in one thread of one program (on Cloudflare each has its own), so a load test
on one computer stops being like Cloudflare beyond one copy of 100.

## What it costs

On the free plan, Cloudflare stops what goes over a limit instead of charging, until 00:00 UTC: until then everyone plays
alone. The limits that matter ([Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing)):

- **Messages.** Messages from players count as one request per 20, and the free plan has 100,000 requests a day:
  2 million messages. A player moving all the time sends 36,000 an hour, so that is about **55 hours of play a day**;
  players standing still or on the start screen send far fewer. Messages to players are free.
- **Time.** A copy of the campus with anyone in it runs all the time: 0.125 GB × 3,600 s = 450 GB-s an hour. The free
  plan has 13,000 GB-s a day: about **29 hours of a busy copy a day**.
- **Mini-games** run in the copy of the campus that is busy anyway, and add one message per glass-bridge contestant
  a round; what they send to players is free.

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
curl -H "Authorization: Bearer $T" $S/admin/channels                               # how many are in main-1 … main-10
curl -H "Authorization: Bearer $T" "$S/admin/players?channel=main-1"               # who is in one: id, name, place
curl -X POST -H "Authorization: Bearer $T" "$S/admin/kick?channel=main-1&id=12"    # send someone away
curl -H "Authorization: Bearer $T" "$S/admin/chat?channel=main-1"                  # the last 30 chat lines
curl -X POST -H "Authorization: Bearer $T" "$S/admin/mute?channel=main-1&id=12"    # no more chat from them for a day
```

A muted player is told so, and stays muted for a day in that copy of the campus, though they reload the page. Someone sent away
is kept out of it for 10 minutes. Both go by the keys their browser keeps: someone who clears the site's data is let back in, and
a restart of the server forgets them (but not the mute of someone still connected).

A private room is `channel=room:name`. Without the right token, every `/admin` address answers "not found".

There are no lasting bans yet. Without accounts, a ban that clearing the browser does not undo could only be against the
internet address someone connects from, and on campus Wi-Fi many students share one, so a ban for one of them would be a
ban for all of them. Bans are left for later, with sign-in (Phase 4 of the roadmap).

## On your own computer

- `npm run serve` builds the site and runs it with the server and the Durable Objects, as on Cloudflare, at
  http://localhost:8787. For the moderators' addresses there, put `ADMIN_TOKEN=…` in a file named `.dev.vars` (git
  ignores it).
- `npm run bots -- --n 20` adds 20 stand-in players. They walk, run and cycle by the game's own movement rules on its own
  collision world, so the server's checks treat them like people, and every 5 seconds they report what each sends and
  receives, and how evenly the server's ticks come. Options: `--url ws://localhost:8787/ws` (the default; for the live
  site, `wss://…/ws`), `--room name` (a private room, so as not to fill the public one), `--seconds 60`, `--spread 60`
  (metres from the main gate they start within; 0 puts them all together, the worst case), `--ch 2` (the public copy
  to try first).
- **Load tests** (Phase 5): `--watch 2` adds watchers, who draw the stand-ins as the game does and score it at the end
  (frozen, stutter, jumps, how far behind: see *Smoothness and load*); `--lag 30` adds 30 ms each way, with jitter, and
  `--stall 300` a hold-back of about 0.3 s every few seconds on every connection. For example
  `npm run bots -- --room test --n 98 --watch 2 --lag 30 --seconds 45`. Three things spoil the numbers locally:
  `wrangler dev` restarts the server, dropping everyone, whenever a file of it is saved; its request tracing cannot keep
  up with a load test (start it with `X_LOCAL_EXPLORER=false X_LOCAL_OBSERVABILITY=false`); and one Node process plays
  about 100 stand-ins at most (run one per copy, with `--ch`).

## Still to do

- Run the load test against Cloudflare (`--url wss://…/ws --room test`, one process per 100 stand-ins), and check how
  smooth others look with real players on campus. The 13–16 m steps once seen now and then were not seen again in Phase
  5 (no jumps with 100 stand-ins); a jump that is real (a respawn, a mini-game moving someone) is now shown as a jump,
  not a slide across campus.
- **Gateways**, for more than 100 in one copy of the campus (see *Smoothness and load*), when one copy is often full.
