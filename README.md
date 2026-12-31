# EYE YOU TEA

A free-roam 3D tour of the IUT campus (Board Bazar, Gazipur) that runs in the browser.
Fan-made, not affiliated with IUT.

## Run it

You need [Node.js](https://nodejs.org) 20 or newer. Once, in this folder: `npm install`.

| Command | What it does |
|---|---|
| `npm run dev` | Runs the game at http://localhost:5173, reloading as you change files |
| `npm run build` | Writes `data/collision.json`, then makes the site in `dist/`: everything a web host needs, and nothing else |
| `npm run preview` | Serves `dist/` at http://localhost:4173, to try the built site |
| `npm test` | Checks the movement rules, the collision world, the multiplayer encoding, player names and the mini-games' rules |
| `npm run check` | Checks the types of the code shared with the game server (`shared/`) |
| `npm run export:collision` | Writes `data/collision.json` for the game server, as `npm run build` does. Run it after changing the world for `npm test` to pass, and commit the file |
| `npm run serve` | Builds the site and runs it with the game server, as on Cloudflare, at http://localhost:8787 |
| `npm run bots -- --n 20` | Stand-in players for the game server (`docs/SERVER.md`) |

The built site keeps itself on each player's computer (a service worker): a second visit starts without downloading
anything, and with no connection at all the campus still opens, without other players. three.js is part of the build,
so nothing loads from elsewhere.

### Putting it online

The game is served by a Cloudflare Worker named `eye-you-tea` (`wrangler.jsonc`), which serves the files in `dist/` and
runs the game server (`server/worker.js`, `docs/SERVER.md`).
`public/_headers` tells browsers how long to keep each file.

- **Automatic**: connect the repository in the Worker's Settings → Builds, with build command `npm run build` and
  deploy command `npx wrangler deploy`. Every push to `main` then goes live.
- **By hand**: `npm run build`, then `npx wrangler deploy`.

The site is not served through GitHub Pages: GitHub Pages would serve the unbuilt source, which browsers cannot run.

The first time someone enters the campus from a browser (or the first time since the pop-up was added), a pop-up shows them what there is to do, on two pages of four, with pictures taken in the game (`data/guide/`, 560 x 315 px; the three buildings 280 x 474 px). Its Start exploring button is on the second page only, so that they see all eight before going in. It can be opened again from the start screen and the pause menu.

## Controls

WASD move · Shift run · Space jump · Space twice vault or climb a low wall · E get on/off the motorbike or bicycle · Mouse look · Left click strike · Wheel change weapon · Enter or / chat · L labels · N mute · Esc menu · F3 performance overlay

On the motorbike: W throttle · S brake · A/D steer · Shift boost (cruise 9 m/s, boost 18 m/s).
On the bicycle: W pedal · S brake · A/D steer · Shift faster (6 m/s, 10 m/s with Shift). It carries one person only.
Both wait side by side by the campus map, down the road from the main gate (`rides` in `data/campus.json`): E gets you on the one
you stand next to. Each stays where you leave it (marked on the minimap, the motorbike red, the bicycle blue-green), and both come back when you respawn.
E next to someone who has stopped their motorbike gets you on the back; E again gets off once it slows down.
E next to a bench or a chair sits you down; E again, or moving, gets you up.
E next to one of the campus cats pets it, and it purrs; E again, or moving, stops.

E at the counter of the West Shop in the CDS, or of the Rocket (the round brick stationery shop in the garden between the halls), opens its menu: 1 to 8 buy (or the arrow keys and E), Q or walking away leaves.

A left click strikes whoever is in front of you; scrolling goes through your bare fists and the weapons you own. The camera stays at a fixed distance. At a shop counter R shows the weapons.

Emotes: 1 wave · 2 salam · 3 clap · 4 cheer · 5 dance · 6 sit on the ground, or hold G, move the mouse towards one and let
go. Moving ends them. The first four work from a chair too.

Mini-games: E (or a click) in the glass bridge's pink circle to register, X twice to leave the line · Space on the glass bridge to jump to the
panel you are facing (it is outlined) · E at the central field's penalty spot or in the cricket net to play, Q to stop. Penalties:
mouse aims, hold Space for power and let go. Nets: Space or click swings, Shift held
as well lofts the shot.

## Multiplayer

Everyone who has the page open is online together: enter a name, pick who you are and one of nine outfits (on the start screen only: to change, reload the page), and you see other players walking and riding, with name tags
and dots on the minimap, and can chat with them (Enter). Add `?room=anything` to the address for a separate room with friends.

**The glass bridge.** Walk into the pink circle at the booth by the cafeteria (it is on the minimap too) and press E
or click to register. Once two have registered, the next match is called 20 seconds later, or 6 seconds after there are
enough for a full one (10), and takes the first in line; the rest wait for the match after. While a match is on, anyone
can watch from the plaza and more can register; the next match starts only once that one is over. The box at the top
says, in one line, how you stand: waiting for more players, when you play, or your place in a long line. Once registered you can go
anywhere on campus, on foot or on the motorbike: you are told a few seconds before your match is called, and at the call
you are taken to the bridge from wherever you are (your motorbike is parked in front of the cafeteria, ready for when you come down), out of the pause menu too. Your
place is kept if your connection drops or you reload the page: for two minutes in line, half a minute in a match.

A **stone** from the shop in the CDS (80 coins, 3 at most) tests the glass without anyone standing on it: during a match, press F
to throw it at the outlined panel of the next row. It rings on glass that holds, which turns green, and smashes glass that
does not; everyone sees which. Stones you have not thrown are kept for another match.

When your match is called you are taken up to a deck on the cafeteria roof. Fifteen rows of two glass panels span the
plaza to the auditorium roof; in each row one panel holds and one breaks. Face a panel and press Space to jump, row by
row, before the time runs out; a jump is ballistic, so where it lands is settled at the push-off. What has been stood on is known to everyone. Contestants get a number by their name; an announcer, a
buzzer and a heartbeat do the rest.

A match needs at least two players, in a private room (`?room=name`) too, where the countdown is 5 seconds. To try
it with others on your own computer,
`npm run serve`, then `npm run game-bots -- --n 8` in another terminal: bots line up and play.

**Penalties** (the central field's north goal) and **cricket nets** (east of the courts) are single-player (others near by can watch) and keep your
best score. The student runs up and strikes the ball; a keeper reads the kick or guesses early and dives, and a save is
the ball meeting its hands or body. In the nets a bowler runs in and bowls, and you bat in helmet and pads: the batter
reads the length (drive, pull or cut) and steps into line, the timing is yours, and where the ball goes comes from where
the bat met it. Runs are for what you see: 6 over the nets, 4 out past the bowler, 2 or 1 for a side net; the only catches
are those the bowler takes (`src/games/cricket.js`). The moves are made from key poses on the student's skeleton (`src/games/moves.js`).

Everyone who plays penalties, the nets or fishing has the game to themselves, on the same spot, so those watching are shown one
player at a time. When more are playing, the prompt near the pink circle says who and their score, and T changes to the next.

**Fishing** (the pink circle in the south-east corner of the cafeteria's terrace, over the pond) is single-player too. E starts it, Q stops. The mouse
aims; hold Space (or the left button) for power and let go to cast. A fish nibbles, then takes the float under: strike with Space
then, not before (the first time too soon is forgiven). In the fight hold Space to reel, and watch the tension: reeling against a run pulls the line into the red, where
it snaps, and a slack line loses the hook. The screen says when to reel and when to let go (`Fight.letGo`). The rod leans against the
fish by itself; leaning it further (mouse, or A and D) tires the fish faster. There are eight kinds, bigger further out, worth more the harder they are to land: puti 4, tilapia 8, mrigel 14, rui 22,
shol 32, katla 45, boal 65, chitol 100 (a little less or more by weight). You can carry ten; F at the shop in the CDS sells them all.
The fish are in `shared/fish.js`, the fight in `src/games/angling.js`.

**Coins and the shop.** Each goal wins 5 coins, each run in the nets 1, and each panel of the glass bridge that holds under
you 5. A shopkeeper behind the West Shop counter in the CDS sells food and tea for them: rong cha 5, dudh cha 10, DPS (dim-porota-sausage, a paratha roll) 35,
chicken fry 50, chaap rice 60, pasta 65, khichuri chaap 70, meat box 90, and a stone for the glass bridge 80. The Rocket sells stationery, tea and coffee: rong cha 5, pencil 8, dudh cha 10, pen 10, scale 15, coffee 20,
file 25, khata 40, calculator 120. Stationery is carried in the hand for 20 seconds and then goes in the bag; it is for show, and is not kept for the next visit. The food you carry in your hand and eat or
drink as you go, with the right hand, and others see it. Prices and winnings are together in `shared/coins.js`. The game server keeps the coins
and does the selling (`server/purse.js`), so they need it: with `npm run dev` alone there are none (`npm run serve` has
it). They belong to a key in your browser: clearing the site's data loses them.

Names and positions go through the game's own server (`server/`), which runs in the same Cloudflare Worker as the site.
Each public copy of the campus holds 100 players; when it is full, the next one opens. Each player is sent the 30
players nearest them, 15 times a second, and everyone else as dots on the map. The server checks every move against the
campus's walls and a motorbike's top speed, and moderators can send players away. How it works, what it costs and how to
moderate: `docs/SERVER.md`.

Where the server cannot be reached the game still works, alone. Only `npm run dev`, which has no server, uses two free public MQTT
relays instead (broker.emqx.io and broker.hivemq.com, listed at the top of `src/net-relays.js`); they are not in the published
game, as anyone can read and write what goes through them.

**Life, blows and crashes.** Everyone has 100 life, shown under the minimap, and under the name of anyone who has lost some. It
does not come back by itself: eating and drinking does that, a part with every bite, so a meal takes about 40 seconds to do all its good.

| Dish | Coins | Life |
|---|---|---|
| Rong cha | 5 | 5 |
| Dudh cha | 10 | 10 |
| Coffee | 20 | 15 |
| DPS | 35 | 30 |
| Chicken fry | 50 | 45 |
| Chaap rice | 60 | 55 |
| Pasta | 65 | 60 |
| Khichuri chaap | 70 | 70 |
| Meat box | 90 | 100 |

Bare fists take 4. The shops sell weapons to carry in the hand, dear, and yours for good (no guns):

| Shop | Weapon | Coins | Life it takes |
|---|---|---|---|
| Rocket | Umbrella | 150 | 7 |
| Rocket | T-square | 240 | 9 |
| Rocket | Steel metre scale | 380 | 13 |
| CDS | Lathi | 320 | 11 |
| CDS | Cricket bat | 600 | 20, and knocks them down as it takes them below half |
| CDS | Hockey stick | 900 | 26, likewise |

On the motorbike or the bicycle, running into a wall, a tree or another player at 7 m/s or more throws you off and costs life, more the faster it
was (an eighth of it at a cruise, a third at full boost); a passenger falls too, and so does someone on foot who is run into. With no life
left you lie there, and wake up at the Medical Centre with all of it and what you rode last beside you; it costs no coins. Nobody can be
hurt by others in a mini-game or on the glass bridge, for 8 seconds after coming in or waking up (unless they strike first), or until 2.5 seconds
after getting up. The numbers are in `shared/fight.js`. Without the game server there is nobody to hit, but walls are as hard.

## Performance

Press F3 for frame time, draw calls and network traffic. Open the game with `?bench` to measure the busiest places on
campus, and `?bench=all&bots=24` for every preset with 24 stand-in players. See `docs/PERFORMANCE.md` for the budgets and
the baseline, and `docs/ROADMAP.md` for the plan to scale up.

## Needs

A laptop or desktop with a browser that supports WebGL2 (Chrome, Edge, Firefox, Safari 15+). Phones are not supported.

## Files

- `index.html` — page and menus
- `src/` — game code (plain ES modules); `src/modes/` — what happens while you play; `src/games/` — the mini-games
- `shared/` — code the game shares with the game server: movement rules, collision, the multiplayer encoding, names, where the mini-games are (`shared/games/`)
- `tests/` — the tests (`npm test`)
- `server/` — the game server, on Cloudflare (`docs/SERVER.md`)
- `scripts/` — `export-collision.js` and `bots.js` (see above)
- `build/` — the service worker, made at build time
- `public/` — copied into the build as it is (`_headers`)
- `data/` — campus layout (OpenStreetMap, corrected against satellite imagery), landmark texts, minimap, `collision.json` (made by `npm run export:collision`)
- `tex/1k`, `tex/2k` — textures generated in code (1k loads first, 2k swaps in on High/Ultra)
- `models/` — the people and their motion capture (`models/README.md` says how they were made; `src/looks.js` lists them, `src/motion.js` and `src/character.js` move them, `src/faces.js` their faces, and `src/skin.js` lights skin and hair)
- `docs/` — the roadmap, and how performance is measured

## Credits

- Map data © OpenStreetMap contributors, available under the Open Database Licence (ODbL).
- Building names, storey counts and campus outline: IUT Students' Guides (2021-22 and 2022-23).
- Building, pond, road and court positions checked against satellite imagery (Esri World Imagery), used as a reference only.
- The mosque, library and laboratory interiors, car sheds, workshops, building site and gate garden: modelled by eye from the same January 2026 video. Sizes are estimates, and the wall painting and signs are redrawn.
- Academic Building-3 and the flats behind it: modelled by eye from two photographs taken from Academic Building-2, with the outline checked against satellite imagery.
- The Medical Centre and the laundry in its south part: the front, the laundry's door, the canopy, the ramp and the forecourt modelled by eye from "Documentary on IUT Hall Life" (Films by Rafid on YouTube), bay widths and heights from a photograph taken from the road, the position checked against satellite imagery. The inside of the laundry follows a 2025 student film (Films by Rafid).
- The table tennis room, dining hall, auditorium, campus cats and pond fish: modelled by eye from the same film. Room sizes and the parts it does not show are estimates.
- Sports fields and courts, planting, signs, the bank machines under the administrative building, the Female Prayer Room, the Pocket Gate, the footbridge and bus station: modelled by eye from "Everything in IUT Campus" (Films by Rafid on YouTube, filmed 2021 to 2025). Positions and sizes are estimates; signs, flags and emblems are redrawn and simplified.
- The CDS (location, opening hours): IUT Students' Guides 2023 and 2024-25; its rooms modelled by eye from photographs and a video.
- Facades modelled by eye from photographs on Wikimedia Commons (category "Islamic University of Technology"), in IUT publications and The Daily Star, and from recent drone videos of the campus and a walking tour filmed in January 2026 (Fahim Ashab Asif Vlogs on YouTube). No photographs or video frames are included.
- The flags of the 57 OIC member states on the main road's flagpoles: the public-domain drawings on Wikimedia Commons, as served by flagcdn.com, put on one sheet by scripts/make-flags.js.
- People and their motion capture: Microsoft Rocketbox avatar library (MIT licence); jumps, blows, climbing, sitting, dancing, being knocked out and getting up, penalty kicks, a goalkeeper's saves, casting a line and losing: Mixamo (Adobe).
- 3D engine: three.js (MIT licence).
- Textures and sounds are generated in code for this project.
