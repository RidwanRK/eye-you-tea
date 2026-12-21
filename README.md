# EYE YOU TEA

A free-roam 3D tour of the IUT campus (Board Bazar, Gazipur) that runs in the browser.
Fan-made, not affiliated with IUT.

## Run it

It is a static site: no build step.

- **GitHub Pages:** put these files in a repository, then Settings → Pages → deploy from the main branch, root folder.
- **Netlify:** drag this folder onto app.netlify.com/drop.
- **On your own computer:** run `python -m http.server` in this folder and open http://localhost:8000. Opening index.html directly from disk will not work, because browsers block module scripts from `file://`.

three.js 0.187.0 loads from jsDelivr, so the page needs an internet connection.

## Controls

WASD move · Shift run · Space jump · E get on/off the bike · Mouse look · Wheel zoom · L labels · N mute · Esc menu

On the bike: W pedal · S brake · A/D steer · Shift faster. It waits by the main entrance, stays where you leave it
(marked on the minimap), and comes back when you respawn.

## Multiplayer

Everyone who has the page open is online together: enter a name and you see other players walking and cycling, with name tags
and dots on the minimap. Add `?room=anything` to the address for a separate room with friends.

There is no server of our own. Names and positions are passed on by two free public MQTT relays (broker.emqx.io and
broker.hivemq.com). They are open to anyone, come with no guarantee, and room names are not secret. If both are down the
game still works alone. The relay list is at the top of `src/net.js`.

## Needs

A laptop or desktop with a browser that supports WebGL2 (Chrome, Edge, Firefox, Safari 15+). Phones are not supported.

## Files

- `index.html` — page, menus and import map
- `src/` — game code (plain ES modules)
- `data/` — campus layout (OpenStreetMap, corrected against satellite imagery), landmark texts, minimap
- `tex/1k`, `tex/2k` — textures generated in code (1k loads first, 2k swaps in on High/Ultra)
- `models/` — the student character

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
