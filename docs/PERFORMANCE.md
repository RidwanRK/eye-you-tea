# Performance: measuring, budgets and the baseline

Phase 0 of [ROADMAP.md](ROADMAP.md). Measure before and after every optimisation, and after every change to the world.

## The overlay (F3)

Press **F3** anywhere in the game, on the start screen too. It updates four times a second.

| Line | Meaning |
|---|---|
| `medium 1582x804` | Preset, and the size the 3D view is drawn at in pixels (after the preset's scale) |
| `fps`, `frame`, `1% low` | Over the last 300 frames: average frames per second, average time between frames, and the average frame rate of the slowest 1 % of frames (stutter shows up here) |
| `cpu` | Time spent inside one frame of the game loop: game code plus handing the work to the graphics driver |
| `gpu` | Time the graphics card spends on one frame (`EXT_disjoint_timer_query_webgl2`). Shows `n/a` where the browser does not offer it. If `gpu` is close to `frame`, the graphics card is the limit; if `cpu` is, the code is. |
| `calls` | Draw calls in the frame, against the preset's budget. `OVER` when above it. |
| `tris` | Triangles drawn in the frame, against the budget. |
| `geo`, `tex`, `shaders`, `heap` | Geometries and textures held on the graphics card, compiled shader programs, JavaScript memory (Chrome only) |
| `players` | Other players drawn, and other players known |
| `net` | Multiplayer traffic, bytes per second, both relays together |

`calls` and `tris` count **every pass** of the frame: the main view, each shadow cascade and the shading (GTAO) pass. That is
the real work the graphics card does.

## The benchmark

Open the game with `?bench` in the address. It loads, then moves the camera to ten stations: the main gate, the courts,
the Five Gates plaza, the mosque and ponds, the cafeteria and CDS, the admin building and auditorium, the academic
buildings, the halls, the female hall, and a view of the whole campus from above. At each one it turns the camera once
round, slowly, and measures. Results appear in a box with a **Copy results** button (JSON), and in the console.

| Address | What it does | Time |
|---|---|---|
| `?bench` | The current preset | about 1 minute |
| `?bench=medium` | One preset | about 1 minute |
| `?bench=all` | Low, Medium, High and Ultra | about 5 minutes |
| `&bots=24` | Adds 24 stand-in players walking and cycling round the camera (every fourth on a bike) | |
| `&secs=8` | Seconds measured per station (default 5) | |

From the console: `await EYT.bench({ presets: ['medium'], bots: 24, seconds: 5 })`.

Stations are tied to **landmarks**, not to positions. Each run looks for the nearest open, paved spot to the landmark, so
the stations keep working as buildings are added or moved. A benchmark gets its own multiplayer room, so real players
never change the numbers. Afterwards the game goes back to where it was, at the same preset.

For numbers you can compare:
- Keep the tab in front and leave the mouse and keyboard alone while it runs. A hidden tab pauses the game.
- Plug a laptop in. On battery, many laptops slow the graphics card down.
- Use the same window size each time. Full screen at 1920×1080 is a good default.
- Close other heavy programs. **Draw calls and triangles repeat exactly from run to run**, on any computer. Timings
  don't: in one of the baseline runs, something else on the computer pushed Medium from 90 fps to 13 fps with exactly
  the same draw calls. If the timings look strange, run it again.
- Browsers hold frames to the screen's refresh rate, so `fps` stops at 60 (or 120, 144…). To see the headroom above that,
  look at `cpu` and `gpu`. Or, for testing only, start Chrome with `--disable-gpu-vsync --disable-frame-rate-limit`.

### After a change to the world

Run `?bench=medium` (one minute) before and after, and compare `calls max` and `tris M max` per station with the
latest table below ("After Phase 1"). A station marked `OVER BUDGET` needs looking at before the change ships. New things should be added through
the existing batcher (`Batch` in `src/kit.js`, one draw call per material per 100 m chunk) or as instanced meshes, not as
loose meshes.

## Budgets

Defined in `BUDGET` in `src/perf.js`, per preset, for the busiest moment of any station:

| Preset | Draw calls | Triangles |
|---|---|---|
| Low | 800 | 1.45 M |
| Medium | 1,950 | 3.3 M |
| High | 1,950 | 3.4 M |
| Ultra | 2,350 | 4.5 M |

They are the worst moment measured at the end of Phase 1 plus about 10 %, without stand-in players, so they catch a
change to the world that makes things worse. With stand-in players a run can go over them. Lower them whenever an
optimisation brings the real numbers down. Lower them again whenever an optimisation brings the real numbers down. (Before those fixes they were
2,450, 2,950 and 3,550 calls.)

Frame-rate targets, which depend on the computer: 60 fps on Medium on a mid-range laptop (such as the Radeon 780M below),
and 30 fps or more on Low on older integrated graphics.

## After Phase 1

The end of Phase 1, 22 December 2026, same computer and settings as the baseline. What changed, besides the shadow and
player fixes below: textures decoded off the main thread; shaders compiled ahead, for the buffer the frame really draws
into; graphics memory given back when the preset changes (it leaked before); the bike as 8 meshes instead of 18; the
student as a 426 KB GLB; a first-visit quality choice that measures properly. The roadmap's Phase 1 table has each one
with its own measurement.

**All stations, baseline → now:**

| Preset | fps | 1% low | CPU ms | GPU ms | Draw calls (avg) | of which shadows | Calls, worst moment | Triangles, worst moment |
|---|---|---|---|---|---|---|---|---|
| Low | 189 → **195** | 48 → 58 | 4.1 → 4.6 | 3.1 → 3.0 | 471 → **447** | 254 → 242 | 758 → 730 | 1.31 → 1.31 M |
| Medium | 91 → **102** | 36 → 49 | 11.0 → 9.9 | 11.5 → 9.1 | 1,357 → **791** | 770 → 231 | 2,223 → 1,747 | 3.77 → 3.01 M |
| High | 63 → **73** | 24 → 28 | 15.0 → 12.3 | 15.1 → 12.5 | 1,835 → **941** | 1,218 → 346 | 2,662 → 1,747 | 4.81 → 3.09 M |
| Ultra | 24 → **56** | 1 → 17 | 21.3 → 16.5 | 21.5 → 17.4 | 2,166 → **998** | 1,663 → 413 | 3,217 → 2,103 | 5.84 → 4.07 M |

**With 24 stand-in players** (drawn up to each preset's limit: Low 8, Medium 16, High and Ultra 24):

| Preset | fps | 1% low | CPU ms | GPU ms | Draw calls (avg) |
|---|---|---|---|---|---|
| Low | **194** | 85 | 4.7 | 3.8 | 537 |
| Medium | 40 → **81** | 19 → 51 | 25.2 → 12.3 | 23.1 → 10.7 | 3,038 → 991 |
| High | **59** | 40 | 16.7 | 16.5 | 1,272 |
| Ultra | **48** | 27 | 20.0 | 19.9 | 1,392 |

Every station of every preset now runs at 46 fps or more on this laptop (the baseline had stations at 4 fps on Ultra),
and at 41 fps or more with 24 players around. Low's 1 % low is better with players than without: frame times vary, and
these runs were minutes apart.

**Per station without stand-ins: draw calls / triangles at the worst moment.** Compare against these after a change to
the world.

| Station | Low | Medium | High | Ultra |
|---|---|---|---|---|
| Main gate | 730 / 1.31 M | 1747 / 3.01 M | 1747 / 3.01 M | 2087 / 4.03 M |
| Courts | 708 / 1.30 M | 1609 / 2.94 M | 1608 / 2.94 M | 2103 / 4.07 M |
| Five Gates plaza | 650 / 1.17 M | 1411 / 2.57 M | 1582 / 3.05 M | 1862 / 3.69 M |
| Mosque and ponds | 620 / 1.19 M | 1336 / 2.67 M | 1478 / 3.09 M | 1768 / 3.73 M |
| Cafeteria and CDS | 572 / 1.21 M | 1254 / 2.73 M | 1249 / 2.73 M | 1697 / 3.64 M |
| Admin and auditorium | 577 / 1.20 M | 1265 / 2.74 M | 1263 / 2.73 M | 1601 / 3.45 M |
| Academic buildings | 633 / 1.24 M | 1400 / 2.82 M | 1379 / 2.80 M | 1738 / 3.45 M |
| North and South Halls | 656 / 1.28 M | 1419 / 2.87 M | 1418 / 2.88 M | 1935 / 3.83 M |
| Female Hall | 726 / 1.30 M | 1676 / 2.92 M | 1676 / 2.92 M | 2000 / 3.58 M |
| Whole campus from above | 720 / 1.30 M | 1629 / 2.96 M | 1629 / 2.96 M | 2080 / 4.04 M |

**Known and left:** in the first minute after choosing a preset, 4–6 pauses of 0.1–0.24 s while the last shaders are
made (see the roadmap). Changing preset holds the picture still for 0.3–1 s.

### A second laptop: Intel integrated graphics

The live site, 22 December 2026: Intel Graphics (0x7DD1), Chrome 159 with its normal frame limit (60 Hz), a window of
1280×665 on a screen with a pixel ratio of 1.5, so the 3D view is drawn at about 1920×1000.

| Preset | fps | 1% low | CPU ms | GPU ms | Draw calls (avg) |
|---|---|---|---|---|---|
| Low | **60** (the screen's limit) | 53 | 5.1 | 8.8 | 478 |
| Medium | 47 | 23 | 9.5 | 20.0 | 860 |
| High | 33 | 16 | 10.4 | 30.3 | 1,009 |
| Ultra | 25 | 12 | 11.8 | 38.6 | 1,205 |

- **Low meets its target with room to spare** (30 fps or more on integrated graphics: 60, slowest 1 % at 53).
- The graphics chip is the limit here (GPU time about twice the CPU time), and the high-resolution screen is a large part
  of it: 1.5 × 1.5 = 2.25 times the pixels of an ordinary one.
- Auto judges by the view of the whole campus on Medium: 22.1 ms here, just over the 22 ms line, so it picks **Low**,
  which runs smoothly. It is close: a laptop a little faster gets Medium at about 47 fps. If that proves too slow in
  practice, drawing Medium and below at no more than 1.25 times the screen's resolution on such screens would bring
  Medium to about 60 fps here (about 30 % fewer pixels).

## After the player fixes

Same computer and settings, 22 December 2026. Other players now cost less (`others.js`, `character.js`):
- The student is 3 meshes instead of 7 (one per material), for everyone including you.
- Players off screen are skipped (culling, with a sphere padded for any pose).
- Beyond 30 m: no shading pass, and the limbs move at half rate (a quarter beyond 60 m). Beyond 40 m: no shadow.
  Beyond 120 m: not drawn, only on the minimap.
- Players drawn at most: Low 8, Medium 16, High and Ultra 24 (the nearest; everyone is on the minimap).
- Students and bikes are reused rather than built for every arrival.

Also fixed: changing the preset with other players around could break every frame (see the roadmap).

**24 stand-in players, Medium, old and new code side by side (two rounds each):**

| | Before | After, all 24 drawn | After, Medium's 16 |
|---|---|---|---|
| Draw calls per frame | 1,865–1,927 | 1,246–1,280 | 1,073–1,094 |
| Extra draw calls per player | about 43 | **about 18** | |
| CPU ms per frame (median) | 20.1–20.9 | 14.7–15.6 | 12.2–13.5 |
| GPU ms per frame (median) | 17.2–17.7 | 12.9–13.2 | 11.1–11.8 |

**Every preset with 24 stand-ins** (drawn up to each preset's limit): Low 180 fps, Medium 77, High 55, Ultra 46, with no errors
across the preset changes.

**Per station without stand-ins at that time: draw calls / triangles at the worst moment.**

| Station | Low | Medium | High | Ultra |
|---|---|---|---|---|
| Main gate | 750 / 1.31 M | 1780 / 3.01 M | 1788 / 3.10 M | 2275 / 4.11 M |
| Courts | 717 / 1.30 M | 1619 / 2.94 M | 1619 / 2.94 M | 2137 / 4.07 M |
| Five Gates plaza | 660 / 1.17 M | 1419 / 2.57 M | 1420 / 2.57 M | 1777 / 3.61 M |
| Mosque and ponds | 630 / 1.19 M | 1344 / 2.67 M | 1509 / 3.11 M | 1788 / 3.73 M |
| Cafeteria and CDS | 589 / 1.21 M | 1274 / 2.73 M | 1302 / 2.99 M | 1708 / 3.62 M |
| Admin and auditorium | 597 / 1.20 M | 1299 / 2.72 M | 1304 / 2.73 M | 1825 / 3.71 M |
| Academic buildings | 660 / 1.25 M | 1417 / 2.80 M | 1443 / 2.80 M | 1763 / 3.43 M |
| North and South Halls | 666 / 1.27 M | 1426 / 2.88 M | 1431 / 2.87 M | 1974 / 3.83 M |
| Female Hall | 747 / 1.30 M | 1717 / 2.92 M | 1716 / 2.92 M | 2052 / 3.58 M |
| Whole campus from above | 735 / 1.30 M | 1642 / 2.96 M | 1638 / 2.96 M | 2145 / 3.97 M |

High and Medium share their worst moment at several stations: it is the frame in which the cascade covering the whole
campus is redrawn, and that holds the same things on both.

## After the first Phase 1 fixes

Same computer and settings as the baseline below, 22 December 2026. Two changes, both in the shadows:
1. The shading pass (GTAO) no longer draws the shadow maps a second time (`setupQuality` in `src/main.js`).
2. The far shadow cascades take turns, drawn every other frame (`scheduleCascades` in `src/sky.js`). The near one,
   with the student's own shadow, is still drawn every frame.

The picture is the same: still views compared pixel by pixel show no difference, and nothing is missing from the edges
during fast turns.

**Draw calls (repeatable):**

| Preset | Draw calls per frame (avg) | Worst moment | Triangles, worst moment |
|---|---|---|---|
| Low | 471 → 481 (no change: Low has neither) | 758 → 759 | 1.31 M |
| Medium | 1,357 → **833** (−39 %) | 2,223 → 1,807 | 3.77 → 3.01 M |
| High | 1,835 → **1,039** (−43 %) | 2,662 → 1,998 | 4.81 → 3.51 M |
| Ultra | 2,166 → **1,044** (−52 %) | 3,217 → 2,315 | 5.84 → 4.11 M |
| Medium, 24 stand-in players | 3,038 → **1,877** (−38 %) | 4,094 → 3,026 | 5.36 → 4.10 M |

**Frame rate.** Separate benchmark runs minutes apart drift too much on a laptop to compare, so each change was measured
A/B: on one page at one spot, switching old and new behaviour every 3 seconds for six rounds, and comparing medians.

| Change | Medium | High | Ultra |
|---|---|---|---|
| Shading pass without second shadow draw | 68 → **86 fps** (GPU 14.2 → 9.9 ms) | 49 → **59 fps** (GPU 19.5 → 14.4 ms) | |
| Far cascades in turns (camera turning slowly) | 82 → **95 fps** (GPU 9.5 → 8.6 ms) | 57 → **62 fps** (GPU 14.9 → 12.8 ms) | 40 → **47 fps** (GPU 22.0 → 17.7 ms) |

**Per station at that time: draw calls / triangles at the worst moment.**

| Station | Low | Medium | High | Ultra |
|---|---|---|---|---|
| Main gate | 759 / 1.31 M | 1807 / 3.01 M | 1998 / 3.51 M | 2315 / 4.11 M |
| Courts | 725 / 1.30 M | 1637 / 2.94 M | 1888 / 3.45 M | 1981 / 3.59 M |
| Five Gates plaza | 668 / 1.17 M | 1441 / 2.57 M | 1664 / 3.12 M | 1823 / 3.61 M |
| Mosque and ponds | 638 / 1.20 M | 1365 / 2.67 M | 1524 / 3.23 M | 1831 / 3.75 M |
| Cafeteria and CDS | 598 / 1.21 M | 1314 / 2.74 M | 1581 / 3.32 M | 1752 / 3.63 M |
| Admin and auditorium | 605 / 1.20 M | 1323 / 2.72 M | 1594 / 3.32 M | 1828 / 3.65 M |
| Academic buildings | 668 / 1.25 M | 1444 / 2.80 M | 1732 / 3.38 M | 1817 / 3.49 M |
| North and South Halls | 674 / 1.27 M | 1452 / 2.88 M | 1720 / 3.40 M | 1985 / 3.83 M |
| Female Hall | 754 / 1.30 M | 1737 / 2.92 M | 1736 / 2.92 M | 2076 / 3.58 M |
| Whole campus from above | 747 / 1.30 M | 1668 / 2.96 M | 1889 / 3.45 M | 2185 / 4.05 M |

**Stalls on High and Ultra** (solved later in Phase 1: decoding textures on the main thread, a leak of graphics memory
on every change of preset, and shaders compiled mid-play; see "After Phase 1"). On this laptop, High and Ultra sometimes stall for seconds at a time (single frames of
1–4 s), from the start or after a minute or so, and other runs are smooth throughout. These stalls were there before any
change: the baseline had them on Ultra. A long test on High that alternated the old and the new shadow schedule every 15 s
had them in both. Both presets use the 2k textures and more, bigger shadow maps, and this graphics chip shares system
memory, so memory is the first suspect (see the Phase 1 table in the roadmap). A benchmark run with stalls tells you
nothing about a change: run it again.

When testing by hand, pick a fixed preset in Settings. With quality on Auto, the game lowers the preset by itself after
5 seconds below 25 fps, in the middle of a test. The benchmark turns that off while it runs.

## Baseline

Commit `5745c0c`, 22 December 2026. AMD Radeon 780M integrated graphics,
Chrome 159 without frame limit (`--disable-gpu-vsync --disable-frame-rate-limit`), 3D view 1582×804, 5 s per station.

**All stations together.** fps is the average frame rate; CPU and GPU are medians per frame; draw calls are the average
per frame, with the part that went to shadow maps (and how many times they were drawn each frame) and to the shading
pass; "worst moment" is the highest single frame at any station.

| Preset | fps | 1% low | CPU ms | GPU ms | Draw calls (avg) | of which shadows | Shading (AO) | Calls, worst moment | Triangles, worst moment |
|---|---|---|---|---|---|---|---|---|---|
| Low | 189 | 48 | 4.1 | 3.1 | 471 | 254 (54 %, drawn 1×) | 0 | 758 | 1.31 M |
| Medium | 91 | 36 | 11.0 | 11.5 | 1,357 | 770 (57 %, drawn 2×) | 202 | 2,223 | 3.77 M |
| High | 63 | 24 | 15.0 | 15.1 | 1,835 | 1,218 (66 %, drawn 2×) | 211 | 2,662 | 4.81 M |
| Ultra | 24 (4–52) | 1 | 21.3 | 21.5 | 2,166 | 1,663 (77 %, drawn 2×) | 181 | 3,217 | 5.84 M |
| Medium, 24 stand-in players | 40 | 19 | 25.2 | 23.1 | 3,038 | 1,840 (61 %, drawn 2×) | 430 | 4,094 | 5.36 M |

**Per station: draw calls / triangles at the worst moment.** Compare against these after a change to the world.

| Station | Spot (x, y) | Low | Medium | High | Ultra |
|---|---|---|---|---|---|
| Main gate | 263, -64 | 758 / 1.31 M | 2223 / 3.73 M | 2662 / 4.70 M | 3217 / 5.72 M |
| Courts | 245, -9 | 724 / 1.30 M | 2042 / 3.67 M | 2527 / 4.65 M | 3090 / 5.69 M |
| Five Gates plaza | 93, -52 | 666 / 1.17 M | 1841 / 3.33 M | 2377 / 4.36 M | 2940 / 5.44 M |
| Mosque and ponds | 41, -18 | 638 / 1.19 M | 1781 / 3.45 M | 2340 / 4.51 M | 2790 / 5.56 M |
| Cafeteria and CDS | 53, 21 | 596 / 1.20 M | 1734 / 3.55 M | 2239 / 4.60 M | 2809 / 5.71 M |
| Admin and auditorium | 24, 34 | 603 / 1.20 M | 1749 / 3.55 M | 2272 / 4.62 M | 2763 / 5.64 M |
| Academic buildings | 19, 116 | 660 / 1.24 M | 1897 / 3.61 M | 2417 / 4.60 M | 2940 / 5.69 M |
| North and South Halls | 127, 85 | 674 / 1.28 M | 1863 / 3.66 M | 2426 / 4.76 M | 2939 / 5.84 M |
| Female Hall | -121, -99 | 754 / 1.30 M | 2107 / 3.57 M | 2488 / 4.37 M | 2935 / 5.31 M |
| Whole campus from above | orbit, 175 m out, 46 m up | 747 / 1.30 M | 2065 / 3.77 M | 2610 / 4.81 M | 3088 / 5.74 M |

### What the baseline shows

1. **Shadow maps are most of the work:** 54 % of all draw calls on Low, rising to 77 % on Ultra.
2. **On Medium and above, the shadow maps are drawn twice every frame.** The shading pass (GTAO) draws the scene again
   to get its normals, and three.js redraws every shadow map on each `renderer.render`. A stack trace confirms that
   the second draw comes from `GTAOPass._renderOverride`. Skipping that second draw saves about 385 calls per frame on
   Medium (28 %). This is the first item of Phase 1.
3. **Each other player costs about 70 draw calls and 63,000 triangles per frame** across all passes. With 24 players,
   Medium falls from 91 to 40 fps on this computer. Cheaper distant players (Phase 1) matter as much as any change to the
   world.
4. **Ultra is erratic on integrated graphics:** from 52 fps down to 4 fps, and different at the same spot from run to run.
   Hiding the pond reflection didn't help. The likely cause is graphics memory (four 4096 px shadow maps, 2k
   textures, 4× multisampled half-float buffers, all sharing system memory). Auto quality never picks Ultra, but anyone
   who chooses it on a laptop will have a bad time. To look into in Phase 1.
5. **Low runs at about 190 fps on this laptop**, so there is room to make Low look better, or to give it a little more
   view distance.
6. The first frames after a player appears or the preset changes are slow, because shaders are compiled then. That
   shows in the 1 % lows. Compiling ahead of time (`renderer.compileAsync`) belongs with the player pool in Phase 1.
