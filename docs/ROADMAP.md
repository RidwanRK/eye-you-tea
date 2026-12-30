# EYE YOU TEA — roadmap for scale, smoothness and multiplayer games

## Context

EYE YOU TEA is now a buildless static three.js site. Multiplayer passes JSON through two free public MQTT relays
(`src/net.js`). Every client publishes to `eyeyoutea/v1/main/<id>` and subscribes to `+`, so each player gets every other
player's messages, up to 8 per second each. That is O(n²) traffic. Above 60 peers the rest are dropped (`MAX_PEERS = 60`).
Nobody checks what clients send, and the public brokers will throttle or drop a busy topic. This works for a few friends.
It will not work for "the whole of IUT", and races can't be run on it fairly, because any client can claim any position
or lap time.

Decisions made: Cloudflare Workers + Durable Objects for the server (free tier now, $5/month paid plan later), Vite as the
build step.

What already holds up well, so we keep it:
- `src/sim.js`: deterministic fixed 1/60 s movement steps with no drawing code. The server can run the same rules.
- `src/collision.js`: a pure 2D grid with no three.js, so it is reusable on the server.
- `src/kit.js` `Batch`: merges geometry per material per 100 m chunk. Lamps, plants, fans and grass are instanced.
- `src/quality.js` presets, the first-run benchmark and the automatic downgrade in `main.js` (`watchFps`).
- Interior rooms are drawn only when the camera is near (`main.js` frame loop).

## Phase 0 — Measure first (do this before any optimising)

**Done (2026-12-22).** F3 overlay (`src/perf.js`), benchmark (`src/bench.js`, `?bench`), budgets and baseline in
[PERFORMANCE.md](PERFORMANCE.md). Its findings are at the top of the Phase 1 table. Measured on two laptops: a Radeon 780M
(mid-range) and Intel integrated graphics on a high-resolution screen, where Low runs at 60 fps.

1. **Performance overlay** (a key such as F3, dev builds only): frame time (average and 1 % low), draw calls, triangles,
   textures and geometries from `renderer.info`, JS heap, number of peers shown, network bytes per second in and out.
   `window.EYT.info()` already reads calls and triangles; extend it.
2. **Scripted benchmark route** using the existing `EYT.go` / `EYT.walk` hooks: a fixed 60 s path through the busiest areas
   (mosque ponds, the halls, the CDS). Record the numbers per preset on one low-end laptop and one mid-range laptop.
3. **Budgets** to hold from then on, for example on Medium: ≤ 400 draw calls, ≤ 1.5 M triangles, 60 fps on a mid laptop,
   and on Low 30 fps or more on integrated graphics. The exact numbers come from the baseline.

## Phase 1 — Rendering and loading fixes on the client

**Done (2026-12-22).** Every item below was measured before it was changed, and checked afterwards: by A/B runs on the
same page, and by comparing pictures pixel by pixel where the look must not change. Numbers are from a laptop with a
Radeon 780M (integrated graphics); details in [PERFORMANCE.md](PERFORMANCE.md).

| Where | Problem | Outcome |
|---|---|---|
| GTAO pass (`main.js` `setupQuality`) | The shading pass draws the scene again for its normals, and three.js redrew every shadow map with it: all shadow cascades drawn **twice every frame** on Medium and above | **Done.** Shadow maps are switched off during that pass, as three.js's own Water does. Same picture. A/B: Medium 68 → 86 fps, High 49 → 59 fps; draw calls −28 to −34 %. |
| Shadow maps | More than half of all draw calls on every preset; the far cascade covers the whole campus (Medium: 344 calls, the near one 104) | **Done.** The far cascades take turns, drawn every other frame (`scheduleCascades` in `sky.js`); the near one, with the student's own shadow, every frame. Padded 4 % and redrawn at once when the view moves further. Same picture. A/B with the camera turning: shadow calls Medium 439 → 171, High 724 → 309, Ultra 1,011 → 268. Leaving small props out of the far cascades was measured and dropped: their calls come from big merged chunks. |
| Other players (`others.js`, `character.js`) | About 43 draw calls per player per frame; everyone drawn in every pass even behind you; full animation however far away; no limit | **Done.** The student is 3 meshes instead of 7; culling back on with a sphere padded for any pose; distance tiers (beyond 30 m no shading pass and limbs at half rate, beyond 40 m no shadow, beyond 120 m only on the minimap); at most Low 8, Medium 16, High and Ultra 24 drawn. 24 stand-ins on Medium: 43 → 18 calls per player, CPU 20.5 → 15 ms, GPU 17.5 → 13 ms. |
| The bike (`bike.js`) | 18 meshes (8 moving parts × finishes), each drawn in every pass | **Done.** One material whose vertices carry colour, roughness and metalness: 8 meshes, same look. The parked bikes frozen into the campus (`medical.js`) keep one mesh per finish. |
| Students and bikes (`others.js`) | A bike built and thrown away at every mount, a student cloned for every arrival | **Done.** Kept and handed to the next player. |
| Changing preset (`main.js` `useSun`) | **There before Phase 1.** With other players around, a preset change could break every frame (three.js reused a compiled shader together with the previous shadow cascades' values) | **Done.** Shaders compiled for the previous sun are thrown away. A test with 30 players joining, leaving and riding across four preset changes: 300 errors → none. |
| Textures (`materials.js`) | `<img>` textures are decoded on the main thread when first drawn: one cause of the multi-second freezes on High and Ultra (the other is the leak below), and of the freeze on switching to High (up to 6.2 s) | **Done.** Decoded off the main thread (`ImageBitmap`, with three.js's own rule for older Safari and Firefox); pixels within 2 levels of 255 of before. Switching to High: worst frame 6.2 s → 0.8–1.0 s. Two minutes on High: steady at about 60 fps, with a handful of stalls only in the first 15 s (1k and 2k textures alike, so not memory). Two minutes on Ultra, twice: 48–52 fps throughout, with 10 stalls in one run (9 of them in the first 30 s) and none in the other, where before it ranged from 4 to 52 fps. |
| Graphics memory on changing preset (`main.js` `setupQuality`) | **There before Phase 1.** Nothing made for the previous preset was given back: its shadow maps (on Ultra four of 4096 px, about 270 MB), shading buffers, pond reflection and grass stayed on the graphics card. Every Ultra ↔ Medium round trip left 26 more textures behind. That is why High and Ultra stalled late in the benchmark, after several changes, and never on a fresh switch. Auto quality lowering the preset hits it too. | **Done.** Lights, passes, the reflection and the grass are disposed before the new ones are made: the count of textures now stays at 80 (Ultra) and 75 (Medium) however often the preset changes. |
| Shaders (`main.js` `prepareShaders`) | Compiled one by one the first time each thing is seen, mid-game (rooms, other players, a new preset). On the first station after switching to Ultra, dozens in a row at about 170 ms each: 0.2 fps for several seconds | **Done.** All compiled ahead with `renderer.compileAsync`, behind the loading screen and on preset changes, while the view holds still. They are compiled for the composer's buffer the frame draws into: compiled for the screen, three.js makes other variants (tone mapping, sRGB output) and the real ones were still compiled mid-play. First Ultra station: 0.2 → 74 fps. **Left:** 4–6 compiles of 0.1–0.24 s in the first minute on a preset: shadow-pass variants three.js only makes on first use, and the browser's Direct3D layer (ANGLE) finishing shaders on first draw. |
| First-visit quality (`main.js` `benchmark()`) | Measured while still warming up, by frame rate (capped at the screen's refresh rate): on the 780M, which runs Medium at about 90 fps, it picked Low | **Done.** Waits for the first frames to settle, then judges by the median frame time, using the graphics card's own time where the browser can measure it. On fresh profiles: old code Low, Low, Low; new code Medium, Medium, Medium. |
| `models/student.gltf` | 2.64 MB (JSON with the geometry inside, JPG/PNG), 22,092 vertices for 7,364 triangles | **Done.** `models/student.glb`: 426 KB, 4,705 vertices, the same triangles (meshopt, WebP; see `models/README.md`). Same look. |
| Shading pass walking the scene (`main.js`) | It, and three.js's own pass, walk the whole scene every frame | **Measured, left as is:** the scene has 756 objects (the world is merged into chunks), and a walk takes 0.016 ms. |
| Minimap (`hud.js`) | Redrawn every frame | **Measured, left as is:** 0.14 ms a frame. Drawing it less often would save 0.07 ms and make it turn less smoothly than the view. |
| KTX2 textures (`tex/`) | The 2k set takes about 580 MB of graphics memory decoded, the 1k set about 145 MB | **Moved to Phase 2.** The freezes it was meant to fix came from decoding, now fixed. It still saves 4–6× memory and upload time, but needs an encoder (`toktx` or `basisu`) in the build, which Phase 2 sets up. |

Later, beyond Phase 1: drawing the farthest players as flat pictures (impostors), and baking the shadows of buildings,
which never move, into the ground, which would remove most of what the shadow cascades still draw.

## Phase 2 — Build, hosting and code structure

**Done (2026-12-22), except putting the site online**, which needs your Cloudflare account (see 2). Checked with
`npm test` (20 tests), `npm run check`, `npm run build`, and the built site in a browser: it plays, it opens offline,
a new version replaces the old one, and it runs as fast as the development version (Medium: 106 against 107 fps, the
same draw calls).

| # | Item | Outcome |
|---|---|---|
| 1 | **Vite** | **Done.** `npm run dev`, `build`, `preview`. three.js 0.187.0 comes from npm and is built in, no longer loaded from jsDelivr. Every file the game loads gets a fingerprint of its contents in its name (`src/assets.js`), and three.js has a file of its own, which kept the same name through all of Phase 2's code changes, so returning players keep it. Game code: 125 KB, three.js 193 KB (gzipped). |
| 2 | **Cloudflare Pages** | **Ready, not done:** it needs your account. Connect the repository with build command `npm run build` and output folder `dist`; `public/_headers` lets browsers keep fingerprinted files for a year and always checks the page and the service worker. Any static host works too: all links are relative. |
| 3 | **Service worker** | **Done**, written for the game rather than taken from a plugin (`build/service-worker.js`, about 60 lines, no new dependencies). It stores what the game needs to start (4.6 MB: page, code, data, student, 1k textures) and the 2k set when first used; a second visit downloads nothing, and with no connection the campus still opens. The worker is registered under the name of the build's code file: asking an installed worker to `update()` did not work reliably in Chrome (traced step by step: the call never finished), a changed address always installs the new version, and the old version's files are deleted. |
| 4 | **KTX2 textures** | **Measured, not adopted.** Encoded with the Babylon.js encoder, the files came out 2–13× bigger than today's WebP (a 1k normal map 283 KB → 1,090 KB; the 2k set would grow from about 16 MB to about 45 MB), and a 2k normal map takes 23 s to encode. The gain, 4× less graphics memory, matters only on old PCs, which Auto already gives the 1k set (about 145 MB). If old PCs ever run short, a 512 px set for Low costs less in every way. |
| 5 | **`shared/`** | **Done.** `sim.js`, `collision.js`, `math.js`, `names.js` moved (with their git history), plus `protocol.js`: a player's state in 16 bytes (15 until life and weapons came) instead of about 150 of JSON (positions to 1.2 cm, headings to 0.006°), clamped on the way in and out. Type-checked in strict mode (`npm run check`). |
| 6 | **Collision data for the server** | **Done.** `npm run export:collision` builds the campus in Node through the same `src/world.js` the game uses (so the order of building cannot differ) and writes `data/collision.json` (83 KB: 1,036 walls, 1,035 circles, 44 floors, 13 flats). It is identical, byte for byte, to what the game builds in the browser. A test fails when the world has changed and the file has not; it is kept out of the game's own build. |
| 7 | **Game modes** | **Done.** `src/modes/free-roam.js`: what happens while you play (moving, the bike prompt and hints, sound). The screens around play and the campus stay in `main.js`; the glass bridge and the sports games are modes with the same `enter`, `update`, `exit` (`src/games/`). |
| 8 | **Tests** | **Done.** 20 tests (Vitest): the movement rules (speeds, walls, jumping, floors, the bike, exact repeatability), collision (heights, ceilings, the JSON round trip, the file up to date, a 20 s run from the main entrance that never gets stuck), the encoding (precision, clamping, 2,000 random byte strings), names (Bengali joiners kept, direction tricks removed). |

## Phase 3 — Our own multiplayer server (free roam)

**Live (2026-12-22)** at the Cloudflare Worker, with 15 updates a second and a 60–75 ms round trip from Bangladesh. How
it works, what it costs, how to moderate, and what was measured live: [SERVER.md](SERVER.md). 31 tests pass
(`npm test`), 11 of them for the server's rules.

| Plan | Outcome |
|---|---|
| Cloudflare Workers + Durable Objects | **Done.** One Worker serves the site and the server (`wrangler.jsonc`), so a push publishes both. The Hibernation API is used for the sockets; each copy of the campus runs its tick while anyone is in it, and stops when it empties. SQLite-backed objects, as the free plan requires. |
| One object per copy of the campus, ~100 players | **Done.** `main-1`; when full, the next player is told so and goes on to `main-2` (up to 50) rather than to the emptiest: people see each other. `?room=name` is its own copy. With 200 stand-ins, 100 went to each. |
| Binary messages | **Done.** 16 bytes from a player (positions to 1.2 cm), 17 per player to them; names once, as JSON. Since Phase 5, 20 and 19, with the time each state was true. |
| 15–20 updates a second, only the players near you | **Done.** 15 a second, the 30 nearest within 150 m, and everyone on the map every 2 s. Measured: 4.3 / 6.6 / 5.8 KB/s per player with 20 / 100 / 200 players crowded together, flat as planned. One tick for 100 players: 1.64 ms. On Cloudflare: 15.2 updates a second. |
| Drawing others in the past, on the server's clock | **Done, and redone in Phase 5.** Updates were drawn at the times the server sent them, not the times their states were true, so others stopped for 66 ms in every 200 even with two players (the lag players saw). Now each state carries its time, and the delay follows the connection (SERVER.md, *Smoothness and load*). |
| The server checks moves | **Done.** Speed (14 m/s, with leeway), walls and posts (`data/collision.json`), height, message rate; refused moves are ignored, persistent ones send the player away. Moves made by the real movement rules are never refused (200 stand-ins, none sent away). |
| Safety, kick and ban | **Done, without bans.** Size and rate limits, names cleaned, moderators can see who is in a copy of the campus and send someone away (behind a secret token). A player sent away is told why and does not fall back to the relays. **Bans: later** (built, then left out for now). Without accounts a ban can only be against an internet address, and on campus Wi-Fi one address is many students; sign-in (Phase 4) would let a ban touch one person. |
| Relays as a fallback for one release, then removed | **Done on 2026-12-27.** Taken out of the published game: strangers could read and write what went through them. `npm run dev` still uses them (`src/net-relays.js`). |

## Phase 4 — Motorbikes, chat and mini-games

Motorbikes and chat were **done on 2026-12-22**, with motorbike races (a race server per match, tracks, leaderboards).
On **2026-12-23 the races were taken out**: they cost 20 messages a second per rider and a Durable Object per race, and
mini-games that are cheaper to run took their place. If racing comes back, it will be made again.

| Plan | Outcome |
|---|---|
| Chat | **Done.** Everyone in the same copy of the campus: a box at the top left (Enter or /), and bubbles over heads. Any words: only control characters and text-direction tricks are taken out. One line every 1.5 s; the last 30 lines for newcomers; moderators can read and mute. The plaza games announce themselves in it. |
| Motorbikes instead of bicycles | **Done**, everywhere: cruise 9 m/s, boost 18 m/s, grip and lean for those speeds, brakes of 10 m/s², an engine whose note climbs through four gears. A new model (`src/motorbike.js`); the parked bicycles stay as scenery. The wire format carries speeds to 25.5 m/s and a protocol version: an old copy of the game is asked to reload. |
| A bicycle to choose | **Done (2026-12-30)**: beside the motorbike by the campus map, for one person, 6 m/s and 10 with Shift. In a spare combination of the state's flags, so it adds no bytes. |
| Multiplayer mini-games | **Done**: a glass bridge from the cafeteria roof to the auditorium roof (`server/games.js`, `src/games/`). Register in its pink circle (on the minimap too); matches of up to 10 are called once two are in line, one at a time. Run inside each copy of the campus and judged from where players already say they are, so it adds a message per player only to register or leave the line. |
| Single-player mini-games | **Done**: penalties at the central field and an over in the cricket nets, played alone while others on campus can watch; best scores kept in the browser. |
| Riding on the back | **Done (2026-12-24)**: one passenger per motorbike, moved along by the server, so it costs next to no messages (SERVER.md). |
| Emotes and sitting | **Done (2026-12-24)**: six emotes, and the campus's 979 seats, in spare bits of each player's state (SERVER.md). |
| Accounts | **Later**, as planned: Google sign-in for the IUT domain would allow per-person scores, and bans. |

## Phase 5 — Operating it at IUT scale

- **Load-test bots: done locally (2026-12-24)**, against Cloudflare still to do. `npm run bots` plays stand-ins by the
  game's rules, with network delay, jitter and hold-backs, and watchers who draw them as the game does and score how
  smoothly. It found why others looked as if they lagged even with two players, now fixed: frames with a moving player
  drawn frozen went from 24–51% to 0–8%, and in the game itself from 19% to none. The server's rules for 500 crowded
  players went from 95 ms a tick (over the 66 ms there is) to 15 ms. A copy of the campus still holds 100, because of
  what Cloudflare advises one object to receive; 500 are five copies, or one through gateways (designed, not built).
  All in [SERVER.md](SERVER.md), *Smoothness and load*.
- **Monitoring:** Workers analytics and logs, plus client error reporting (Sentry's free tier or a small `/log` endpoint).
- **A staging environment** (a separate Worker and Pages branch) so changes are tested before the whole university
  sees them.
- **Graceful degradation:** if the server is unreachable, the game keeps working alone, as it does now.

## Order of work

Each phase is its own piece of work. Recommended order: 0 → 1 → 2 → 3 → 4 → 5. Phases 1 and 2 can overlap.

## Verification (for each phase when it is done)

- **Phase 0/1:** run the benchmark route before and after on each preset, and compare frame time, draw calls and memory.
  Check that nothing looks different in screenshots taken through the `EYT.view` hook.
- **Phase 2:** `npm run build`, then `npm run preview`. Load with the cache cleared and again with a warm cache, compare
  bytes downloaded and time to start, run the Vitest suite, and check that an offline reload still starts solo play.
- **Phase 3:** run local `wrangler dev` with 2–3 browser tabs and then 200 bots. Bandwidth per client should stay flat as
  bots are added, and server tick time should stay below the tick interval.
- **Phase 4:** play the glass bridge with 2 browsers, one with throttled network (DevTools "Slow 4G"), and bots
  (`npm run game-bots`): the glass should break under the right player.
