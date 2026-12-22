# EYE YOU TEA

A free-roam 3D tour of the IUT campus (Board Bazar, Gazipur) that runs in the browser.
Fan-made, not affiliated with IUT.

## Run it

You need [Node.js](https://nodejs.org) 20 or newer. Once, in this folder: `npm install`.

| Command | What it does |
|---|---|
| `npm run dev` | Runs the game at http://localhost:5173, reloading as you change files |
| `npm run build` | Makes the site in `dist/`: everything a web host needs, and nothing else |
| `npm run preview` | Serves `dist/` at http://localhost:4173, to try the built site |
| `npm test` | Checks the movement rules, the collision world, the multiplayer encoding and player names |
| `npm run check` | Checks the types of the code shared with the game server (`shared/`) |
| `npm run export:collision` | Writes `data/collision.json` for the game server. **Run it after changing the world**: `npm test` fails until you do |

The built site keeps itself on each player's computer (a service worker): a second visit starts without downloading
anything, and with no connection at all the campus still opens, without other players. three.js is part of the build,
so nothing loads from elsewhere apart from the multiplayer relays.

### Putting it online

- **Cloudflare Pages** (recommended): connect the repository, with build command `npm run build` and output folder
  `dist`. `public/_headers` tells browsers how long to keep each file.
- **Any other static host** (GitHub Pages, Netlify…): run `npm run build` and upload the contents of `dist/`. All links
  are relative, so it works from any folder.

## Controls

WASD move · Shift run · Space jump · E get on/off the bike · Mouse look · Wheel zoom · L labels · N mute · Esc menu · F3 performance overlay

On the bike: W pedal · S brake · A/D steer · Shift faster. It waits by the main entrance, stays where you leave it
(marked on the minimap), and comes back when you respawn.

## Multiplayer

Everyone who has the page open is online together: enter a name and you see other players walking and cycling, with name tags
and dots on the minimap. Add `?room=anything` to the address for a separate room with friends.

There is no server of our own. Names and positions are passed on by two free public MQTT relays (broker.emqx.io and
broker.hivemq.com). They are open to anyone, come with no guarantee, and room names are not secret. If both are down the
game still works alone. The relay list is at the top of `src/net.js`.

## Performance

Press F3 for frame time, draw calls and network traffic. Open the game with `?bench` to measure the busiest places on
campus, and `?bench=all&bots=24` for every preset with 24 stand-in players. See `docs/PERFORMANCE.md` for the budgets and
the baseline, and `docs/ROADMAP.md` for the plan to scale up.

## Needs

A laptop or desktop with a browser that supports WebGL2 (Chrome, Edge, Firefox, Safari 15+). Phones are not supported.

## Files

- `index.html` — page and menus
- `src/` — game code (plain ES modules); `src/modes/` — what happens while you play (free roam; a race later)
- `shared/` — code the game shares with the game server to come: movement rules, collision, the multiplayer encoding, names
- `tests/` — the tests (`npm test`)
- `scripts/` — `export-collision.js` (see above)
- `build/` — the service worker, made at build time
- `public/` — copied into the build as it is (`_headers`)
- `data/` — campus layout (OpenStreetMap, corrected against satellite imagery), landmark texts, minimap, and `collision.json` (made by `npm run export:collision`)
- `tex/1k`, `tex/2k` — textures generated in code (1k loads first, 2k swaps in on High/Ultra)
- `models/` — the student character (`models/README.md` says how it was made)
- `docs/` — the roadmap, and how performance is measured

## Credits

- Map data © OpenStreetMap contributors, available under the Open Database Licence (ODbL).
- Building names, storey counts and campus outline: IUT Students' Guides (2021-22 and 2022-23).
- Building, pond, road and court positions checked against satellite imagery (Esri World Imagery), used as a reference only.
- The mosque, library and laboratory interiors, car sheds, workshops, building site and gate garden: modelled by eye from the same January 2026 video. Sizes are estimates, and the wall painting and signs are redrawn.
- Academic Building-3 and the flats behind it: modelled by eye from two photographs taken from Academic Building-2, with the outline checked against satellite imagery.
- The Medical Centre: front modelled by eye from a photograph taken from the road, with its position checked against satellite imagery. The laundry in its left end follows a 2025 student film (Films by Rafid) inside; its door is a guess.
- The table tennis room, dining hall, auditorium, campus cats and pond fish: modelled by eye from the same film. Room sizes and the parts it does not show are estimates.
- Sports fields and courts, planting, signs, the bank machines under the administrative building, the Female Prayer Room, the Pocket Gate, the footbridge and bus station: modelled by eye from "Everything in IUT Campus" (Films by Rafid on YouTube, filmed 2021 to 2025). Positions and sizes are estimates; signs, flags and emblems are redrawn and simplified.
- The CDS (location, opening hours): IUT Students' Guides 2023 and 2024-25; its rooms modelled by eye from photographs and a video.
- Facades modelled by eye from photographs on Wikimedia Commons (category "Islamic University of Technology"), in IUT publications and The Daily Star, and from recent drone videos of the campus and a walking tour filmed in January 2026 (Fahim Ashab Asif Vlogs on YouTube). No photographs or video frames are included.
- Student character: Microsoft Rocketbox avatar library (MIT licence).
- 3D engine: three.js (MIT licence).
- Textures and sounds are generated in code for this project.
