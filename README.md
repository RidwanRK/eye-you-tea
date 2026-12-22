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
| `npm test` | Checks the movement rules, the collision world, the multiplayer encoding and player names |
| `npm run check` | Checks the types of the code shared with the game server (`shared/`) |
| `npm run export:collision` | Writes `data/collision.json` for the game server, as `npm run build` does. Run it after changing the world for `npm test` to pass, and commit the file |
| `npm run serve` | Builds the site and runs it with the game server, as on Cloudflare, at http://localhost:8787 |
| `npm run bots -- --n 20` | Stand-in players for the game server (`docs/SERVER.md`); `--race ring-road` for riders in a race |
| `npm run make:track` | Makes the race tracks in `data/tracks/` from their routes (`scripts/make-track.js`). Run it after changing a route or the world, for `npm test` to pass |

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

## Controls

WASD move · Shift run · Space jump · E get on/off the motorbike · Mouse look · Wheel zoom · Enter or / chat · L labels · N mute · Esc menu · F3 performance overlay

On the motorbike: W throttle · S brake · A/D steer · Shift boost (cruise 9 m/s, boost 18 m/s). It waits by the main
entrance, stays where you leave it (marked on the minimap), and comes back when you respawn.

Racing: F at a start arch, or Race in the menu · R ready (in the lobby) or back to the last gate (in a race) · Q leave
the lobby.

## Multiplayer

Everyone who has the page open is online together: enter a name and you see other players walking and riding, with name tags
and dots on the minimap, and can chat with them (Enter). Add `?room=anything` to the address for a separate room with friends.

**Races** happen on the same campus. Ride up to the start arch on the road east of the ponds and press F, or choose Race
in the menu: you wait in the lobby while you keep exploring, and when everyone is ready (or 30 s after two are) you are
put on the start grid. Three laps of the Ring Road, through every gate in order. The race server moves the riders and
judges the laps, so times are fair, and the best go on the track's leaderboard. Riders bump into each other; explorers
and riders pass through each other, and while you race, everyone else is drawn faded. Alone, a race is a time trial.

Names and positions go through the game's own server (`server/`), which runs in the same Cloudflare Worker as the site.
Each public copy of the campus holds 100 players; when it is full, the next one opens. Each player is sent the 30
players nearest them, 15 times a second, and everyone else as dots on the map. The server checks every move against the
campus's walls and a motorbike's top speed, and moderators can send players away. How it works, what it costs and how to
moderate: `docs/SERVER.md`.

Where the server cannot be reached (in `npm run dev`, or on a host without it), the game falls back to two free public
MQTT relays (broker.emqx.io and broker.hivemq.com, listed at the top of `src/net-relays.js`), and if those are down too it
still works alone.

## Performance

Press F3 for frame time, draw calls and network traffic. Open the game with `?bench` to measure the busiest places on
campus, and `?bench=all&bots=24` for every preset with 24 stand-in players. See `docs/PERFORMANCE.md` for the budgets and
the baseline, and `docs/ROADMAP.md` for the plan to scale up.

## Needs

A laptop or desktop with a browser that supports WebGL2 (Chrome, Edge, Firefox, Safari 15+). Phones are not supported.

## Files

- `index.html` — page and menus
- `src/` — game code (plain ES modules); `src/modes/` — what happens while you play (free roam, or a race); `src/racing.js` — races on top of exploring
- `shared/` — code the game shares with the game server: movement rules, collision, the multiplayer encoding, names, race tracks and laps
- `tests/` — the tests (`npm test`)
- `server/` — the game server, on Cloudflare (`docs/SERVER.md`)
- `scripts/` — `export-collision.js`, `make-track.js`, `bots.js` and `race-bots.js` (see above)
- `build/` — the service worker, made at build time
- `public/` — copied into the build as it is (`_headers`)
- `data/` — campus layout (OpenStreetMap, corrected against satellite imagery), landmark texts, minimap, `collision.json` (made by `npm run export:collision`), and the race tracks in `tracks/` (made by `npm run make:track`)
- `tex/1k`, `tex/2k` — textures generated in code (1k loads first, 2k swaps in on High/Ultra)
- `models/` — the student character (`models/README.md` says how it was made)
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
- Student character: Microsoft Rocketbox avatar library (MIT licence).
- 3D engine: three.js (MIT licence).
- Textures and sounds are generated in code for this project.
